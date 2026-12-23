import test from "node:test";
import assert from "node:assert/strict";
import { buckets, runsBucket, predictionPoints, predictionWindow } from "../src/domain/predictions.mjs";

test("bucket boundaries and all nine scoring outcomes", () => {
    assert.deepEqual([0,5,6,10,11,99].map(runsBucket), ["0-5","0-5","6-10","6-10","11+","11+"]);
    const matrix = [[10,3,0],[3,10,3],[0,3,10]];
    buckets.forEach((prediction, i) => buckets.forEach((actual, j) => assert.equal(predictionPoints(prediction, actual), matrix[i][j])));
    assert.throws(() => runsBucket(-1)); assert.throws(() => predictionPoints("bad", "0-5"));
});
test("prediction eligibility closes on the first attempt, including an illegal ball", () => {
    const match = { public_id: "demo", status: "live", max_overs: 5 };
    assert.equal(predictionWindow(match).over, 1);
    const state = { innings: 3, maxOvers: 5, legalBalls: 0, attemptsInOver: 1 };
    assert.equal(predictionWindow({ ...match, game_state: state }).over, 2);
    assert.equal(predictionWindow({ ...match, game_state: { ...state, legalBalls: 6, attemptsInOver: 0 } }).over, 2);
    assert.equal(predictionWindow({ ...match, game_state: { ...state, legalBalls: 24 } }), null);
    assert.equal(predictionWindow({ ...match, status: "completed" }), null);
});
