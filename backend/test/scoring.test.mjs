import test from "node:test";
import assert from "node:assert/strict";
import { initialState, applyDelivery, generateDelivery, scoreSnapshot } from "../src/domain/scoring.mjs";

const start = (options = {}) => initialState({
    batters: Array.from({ length: 11 }, (_, i) => i + 1),
    bowlers: [12, 13, 14, 15, 16], maxOvers: 5, ...options
});
const ball = (state, values = {}) => applyDelivery(state, {
    seq: state.seq + 1, batterRuns: 0, extras: 0, extraType: null,
    wicket: false, wicketType: null, ...values
});

test("extras, free hits and strike changes preserve legal-ball and player accounting", () => {
    const original = start();
    let result = ball(original, { extraType: "no-ball", extras: 1, batterRuns: 1 });
    assert.equal(original.runs, 0);
    assert.equal(result.state.runs, 2);
    assert.equal(result.state.legalBalls, 0);
    assert.equal(result.state.striker, 1);
    assert.equal(result.batting.balls, 0);
    assert.equal(result.state.freeHit, true);
    result = ball(result.state, { extraType: "wide", extras: 1 });
    assert.equal(result.state.freeHit, true);
    assert.equal(result.delivery, 2);
    assert.throws(() => ball(result.state, { wicket: true, wicketType: "caught" }));
    result = ball(result.state, { extraType: "leg-bye", extras: 3 });
    assert.equal(result.bowling.runs, 0);
    assert.equal(result.batting.runs, 0);
    assert.equal(result.batting.balls, 1);
    assert.equal(result.state.freeHit, false);
    assert.equal(result.state.striker, 0);
    assert.equal(result.state.legalBalls, 1);
    assert.deepEqual(scoreSnapshot(result.state), { runs: 6, wickets: 0, legalBalls: 1, overs: "0.1", runRate: 36 });
});

test("six legal balls switch ends and bowler; illegal sixth attempts do not end the over", () => {
    let state = start();
    for (let i = 0; i < 5; i++) state = ball(state).state;
    const wide = ball(state, { extraType: "wide", extras: 1 });
    assert.equal(wide.overComplete, false);
    assert.equal(wide.state.striker, 0);
    const sixth = ball(wide.state);
    assert.equal(sixth.delivery, 7);
    assert.equal(sixth.overComplete, true);
    assert.equal(sixth.state.striker, 1);
    const next = ball(sixth.state);
    assert.equal(next.over, 2);
    assert.equal(next.delivery, 1);
    assert.notEqual(next.bowlerId, sixth.bowlerId);
});

test("all out, format limit and a chase reached on an extra each end an innings", () => {
    let state = start();
    for (let i = 0; i < 10; i++) state = ball(state, { wicket: true, wicketType: "bowled" }).state;
    assert.equal(state.finished, true);
    assert.equal(state.nextBatter, 11);
    assert.throws(() => ball(state), /finished/);
    state = start({ maxOvers: 1 });
    for (let i = 0; i < 6; i++) state = ball(state).state;
    assert.equal(state.finished, true);
    state = ball(start({ target: 1 }), { extraType: "wide", extras: 1 }).state;
    assert.equal(state.finished, true);
    assert.equal(state.legalBalls, 0);
});

test("invalid scoring combinations and repeated sequences are rejected", () => {
    const state = start();
    for (const values of [
        { seq: 0 }, { batterRuns: -1 }, { batterRuns: 7 }, { extras: 1 },
        { extraType: "wide", extras: 1, batterRuns: 1 },
        { extraType: "bye", extras: 0 }, { wicket: true, wicketType: "run out" },
        { extraType: "no-ball", extras: 1, wicket: true, wicketType: "caught" }
    ]) assert.throws(() => ball(state, values));
});

test("1000 seeded deliveries maintain totals and resume identically from serialized state", () => {
    let state = start(), seed = 20261223, seq = 0;
    for (let i = 0; i < 1000; i++) {
        if (state.finished) state = start({ seq });
        const generated = generateDelivery(seed, state);
        assert.deepEqual(generated, generateDelivery(seed, JSON.parse(JSON.stringify(state))));
        const result = applyDelivery(state, generated.input);
        assert.equal(result.state.runs, state.runs + generated.input.batterRuns + generated.input.extras);
        assert.equal(result.state.legalBalls, state.legalBalls + Number(result.isLegal));
        assert.ok(result.state.wickets <= 10 && result.state.legalBalls <= 30);
        assert.equal(result.state.seq, ++seq);
        state = result.state;
        seed = generated.rngState;
    }
});
