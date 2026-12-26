// Tests of the pace notes (web/notes.js) on made-up circuits.
import assert from "node:assert/strict";
import { nextBend, severityOf } from "../web/notes.js";

const STEP = 10;
// 100 points (1 km): straight, then a left bend of radius R over 12 points, then straight.
const road = (R, sign = 1, at = 30, len = 12) => Array.from({ length: 100 }, (_, i) => (i >= at && i < at + len ? sign / R : 0));

assert.deepEqual([20, 28, 29, 45, 60, 70, 90, 100, 101, 400].map(severityOf), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5], "severity by radius");

let b = nextBend(road(40), STEP, 0);
assert.equal(b, null, "a bend 300 m away is beyond the default look-ahead of 260 m");
b = nextBend(road(40), STEP, 100);
assert.equal(b.dir, "left");
assert.equal(b.severity, 2);
assert.equal(b.distance, 200);
assert.equal(b.length, 120);

b = nextBend(road(40, -1), STEP, 150);
assert.equal(b.dir, "right", "negative curvature is a right-hand bend");
assert.equal(b.distance, 150);

assert.equal(nextBend(road(20), STEP, 200).severity, 1, "a hairpin is a 1");
assert.equal(nextBend(road(95), STEP, 200).severity, 4);
assert.equal(nextBend(road(150), STEP, 200).severity, 5, "a fast sweeper is a 5");
assert.equal(nextBend(road(400), STEP, 200), null, "a nearly straight kink is not a bend");

// Inside the bend the distance is zero; after it the next one is announced.
assert.equal(nextBend(road(40), STEP, 340).distance, 0);
assert.equal(nextBend(road(40), STEP, 500), null);

// The circuit is a loop: a bend just after the line is seen from the end of the lap.
b = nextBend(road(40, 1, 3), STEP, 980);
assert.equal(b.dir, "left");
assert.equal(Math.round(b.distance), 50, "the bend is 50 m ahead, across the finish line");

// A bend that turns into one the other way is two bends.
const esses = Array.from({ length: 100 }, (_, i) => (i >= 20 && i < 28 ? 1 / 50 : i >= 28 && i < 36 ? -1 / 50 : 0));
b = nextBend(esses, STEP, 100);
assert.equal(b.dir, "left");
assert.equal(b.length, 80, "the first bend ends where the road turns the other way");

assert.equal(nextBend([], STEP, 0), null);
assert.equal(nextBend([0.01], 0, 0), null);
console.log("notes test passed");
