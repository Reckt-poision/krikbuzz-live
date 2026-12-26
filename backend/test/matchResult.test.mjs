import test from "node:test";
import assert from "node:assert/strict";
import { calculateMatchResult } from "../src/services/matchResult.mjs";
import pool from "../src/config/db.mjs";
import { getMatchResult } from "../src/controllers/matchResultController.mjs";
import { getMatches, updateMatchStatus } from "../src/controllers/matchController.mjs";
import { publicMatch } from "../src/services/publicMatch.mjs";

const match = { id: 7, team1_id: 1, team2_id: 2, match_type: "T10", status: "completed", winner_team_id: 2 };
const first = { id: 8, match_id: 7, innings_number: 1, batting_team_id: 1, bowling_team_id: 2, total_runs: 100, wickets: 4, legal_balls: 60 };
const second = { id: 9, match_id: 7, innings_number: 2, batting_team_id: 2, bowling_team_id: 1, total_runs: 90, wickets: 7, legal_balls: 60 };

test("requires one completed innings for each team in the correct order", () => {
    const invalid = [
        [], [first], [first, first], [first, second, second],
        [{ ...first, legal_balls: 59 }, second],
        [first, { ...second, legal_balls: 59 }],
        [first, { ...second, batting_team_id: 1 }],
        [first, { ...second, bowling_team_id: 3 }],
        [first, { ...second, total_runs: null }],
        [first, { ...second, wickets: 11 }],
        [first, { ...second, legal_balls: 61 }]
    ];
    for (const innings of invalid) {
        assert.equal(calculateMatchResult(match, innings).available, false);
        assert.equal(calculateMatchResult(match, innings).winner_team_id, null);
    }
});

test("derives wins from scores rather than a stale stored winner", () => {
    assert.deepEqual(calculateMatchResult(match, [second, first]), {
        available: true, winner_team_id: 1, message: "Won by 10 runs"
    });
    assert.deepEqual(calculateMatchResult(match, [first, { ...second, total_runs: 101, legal_balls: 42 }]), {
        available: true, winner_team_id: 2, message: "Won by 3 wickets"
    });
    assert.equal(calculateMatchResult(match, [first, { ...second, wickets: 10, legal_balls: 42 }]).winner_team_id, 1);
});

test("a level score is a tie only once the chase ends", () => {
    assert.equal(calculateMatchResult(match, [first, { ...second, total_runs: 100, legal_balls: 59 }]).available, false);
    assert.deepEqual(calculateMatchResult(match, [first, { ...second, total_runs: 100 }]), {
        available: true, winner_team_id: null, message: "Match tied"
    });
});

test("custom shorter formats use their own limit without enabling Test results", () => {
    assert.equal(calculateMatchResult({ ...match, max_overs: 5 }, [
        { ...first, legal_balls: 30 }, { ...second, legal_balls: 30 }
    ]).available, true);
    for (const max_overs of [0, -1, 11, 1.5, "bad"]) {
        assert.equal(calculateMatchResult({ ...match, max_overs }, [first, second]).available, false);
    }
    assert.equal(calculateMatchResult({ ...match, match_type: "TEST", max_overs: 5 }, [first, second]).available, false);
});

test("public match detail withholds an unverified winner and picks the latest innings", () => {
    assert.equal(publicMatch(match, [first]).winner_team_id, null);
    const detail = publicMatch(match, [second, first]);
    assert.equal(detail.winner_team_id, 1);
    assert.equal(detail.score.runs, second.total_runs);
});

test("supports T10, T20 and ODI ball limits and withholds unsupported Test results", () => {
    for (const [match_type, limit] of [["T10", 60], ["T20", 120], ["ODI", 300]]) {
        assert.equal(calculateMatchResult({ ...match, match_type }, [
            { ...first, legal_balls: String(limit) }, { ...second, legal_balls: limit }
        ]).available, true);
        assert.equal(calculateMatchResult({ ...match, match_type }, [
            { ...first, legal_balls: limit - 1 }, { ...second, legal_balls: limit }
        ]).available, false);
    }
    assert.equal(calculateMatchResult({ ...match, match_type: "TEST" }, [first, second]).available, false);
});

// Stub only the database boundary; exercise the real HTTP handlers and payloads.
async function request(t, handler, rows, body = {}, params = { id: 7, match_id: 7 }) {
    const calls = [];
    t.mock.method(pool, "query", async (sql, values) => {
        calls.push({ sql, values });
        assert.ok(rows.length, "unexpected database query");
        return { rows: rows.shift() };
    });
    const res = {
        statusCode: 200,
        headers: {},
        set(name,value) { this.headers[name.toLowerCase()]=value;return this; },
        status(code) { this.statusCode = code; return this; },
        json(payload) { this.body = payload; return this; }
    };
    await handler({ params, body }, res);
    assert.equal(rows.length, 0, "expected database queries were not made");
    return { ...res, calls };
}

test("result endpoint masks a stored winner for a one-innings completed match", async t => {
    const res = await request(t, getMatchResult, [[match], [first]]);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.match.winner_team_id, null);
    assert.equal(res.body.result_available, false);
    assert.deepEqual(res.body.innings, [first]);
});

test("result endpoint withholds unfinished results", async t => {
    const res = await request(t, getMatchResult, [[{ ...match, status: "live" }]]);
    assert.equal(res.body.match.winner_team_id, null);
    assert.equal(res.body.result_available, false);
});

test("result endpoint corrects stale winners using the scores", async t => {
    const res = await request(t, getMatchResult, [[match], [first, second]]);
    assert.equal(res.body.match.winner_team_id, 1);
    assert.equal(res.body.result_available, true);
});

test("match list also masks a stale winner for missing innings", async t => {
    const res = await request(t, getMatches, [[match], [first]]);
    assert.equal(res.body[0].winner_team_id, null);
    assert.equal(res.headers['cache-control'],'no-store');
});

test("status endpoint rejects completing a one-innings match", async t => {
    const res = await request(t, updateMatchStatus, [[match], [first]], { status: "completed", winner_team_id: 2 });
    assert.equal(res.statusCode, 400);
    assert.equal(res.calls.length, 2);
});

test("status endpoint rejects a supplied winner that contradicts the scores", async t => {
    const res = await request(t, updateMatchStatus, [[match], [first, second]], { status: "completed", winner_team_id: 2 });
    assert.equal(res.statusCode, 400);
});

test("status endpoint calculates a winner without requiring a supplied ID", async t => {
    const res = await request(t, updateMatchStatus, [[match], [first, second], [{ ...match, winner_team_id: 1 }]], { status: "completed" });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.calls.at(-1).values, ["completed", 1, 7]);
});

test("status endpoint permits a completed tie without a winner", async t => {
    const res = await request(t, updateMatchStatus, [[match], [first, { ...second, total_runs: 100 }], [{ ...match, winner_team_id: null }]], { status: "completed", winner_team_id: null });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.calls.at(-1).values, ["completed", null, 7]);
});

test("status endpoint reports a missing match before checking innings", async t => {
    const res = await request(t, updateMatchStatus, [[]], { status: "completed" });
    assert.equal(res.statusCode, 404);
});
