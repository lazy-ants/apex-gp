// Tests of the braking boards (web/boards.js) on made-up circuits.
import assert from "node:assert/strict";
import { brakingBoards } from "../web/boards.js";

const STEP = 5;
// 200 points (1 km) with bends given as [first point, points, signed radius].
const road = (...bends) => { const k = Array(200).fill(0); for (const [at, len, R] of bends) for (let j = 0; j < len; j++) k[(at + j) % 200] = 1 / R; return k; };

assert.deepEqual(brakingBoards(road([100, 10, 40]), STEP), [
  { i: 80, metres: 100, dir: "left", side: -1 },
  { i: 90, metres: 50, dir: "left", side: -1 },
], "a left bend has its boards 100 m and 50 m before it, on the right");
assert.deepEqual(brakingBoards(road([100, 10, -40]), STEP).map(b => [b.dir, b.side]), [["right", 1], ["right", 1]], "a right bend has them on the left");
assert.deepEqual(brakingBoards(road([10, 10, 40]), STEP).map(b => b.i), [190, 0], "boards go back over the start line");
assert.deepEqual(brakingBoards(road([100, 10, 150]), STEP), [], "a sweeper taken flat out has none");
assert.deepEqual(brakingBoards(road([100, 10, 40], [125, 10, -40]), STEP).map(b => [b.i, b.metres, b.dir]),
  [[80, 100, "left"], [90, 50, "left"], [115, 50, "right"]], "75 m after a bend there is room for the 50 m board only");
assert.deepEqual(brakingBoards(road([100, 10, 40], [110, 10, -40]), STEP).map(b => b.dir), ["left", "left"], "the second half of a chicane has none");
assert.deepEqual(brakingBoards([], STEP), []);
assert.deepEqual(brakingBoards(Array(200).fill(0), STEP), []);

console.log("boards test passed");
