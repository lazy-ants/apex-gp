// The shape of the ramps: it must be the one the simulation drives over.
import assert from "node:assert/strict";
import { along, rampCuts, rampHeight } from "../web/jumps.js";

const jump = { lip: 500, length: 18, height: 0.8, back: 3 };
assert.equal(rampHeight(jump, -1), 0);
assert.equal(rampHeight(jump, 0), 0);
assert.ok(Math.abs(rampHeight(jump, 9) - 0.2) < 1e-9, "half way up it is a quarter of the height");
assert.equal(rampHeight(jump, 18), 0.8, "highest at the lip");
assert.ok(Math.abs(rampHeight(jump, 19.5) - 0.4) < 1e-9, "half way down");
assert.equal(rampHeight(jump, 21), 0);

const cuts = rampCuts(jump);
assert.equal(cuts[0], 0);
assert.ok(Math.abs(cuts.at(-1) - 21) < 1e-9);
assert.ok(cuts.includes(18), "the lip is a cut, so it stays sharp");
for (let i = 1; i < cuts.length; i++) assert.ok(cuts[i] > cuts[i - 1], "in order");

// A square circuit of four points, 10 m apart.
const pts = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
const tan = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
assert.deepEqual(along(pts, tan, 10, 0), { x: 0, y: 0, tx: 1, ty: 0 });
assert.equal(along(pts, tan, 10, 5).x, 5);
assert.equal(along(pts, tan, 10, 35).y, 5, "the last side leads back to the start");
assert.deepEqual(along(pts, tan, 10, 45), along(pts, tan, 10, 5), "a lap further is the same place");
assert.deepEqual(along(pts, tan, 10, -5), along(pts, tan, 10, 35), "and so is a place before the line");
console.log("ramps: ok");
