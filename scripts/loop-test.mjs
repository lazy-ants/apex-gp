import assert from "node:assert/strict";
import { simActive } from "../web/loop.js";

const base = { started: true, running: true, paused: false, portrait: false, phase: "racing" };
assert.equal(simActive(base), true, "a race in progress is stepped");
assert.equal(simActive({ ...base, running: false, phase: "finished" }), true, "after the flag the cars keep rolling instead of stopping dead");
assert.equal(simActive({ ...base, running: false, phase: "racing" }), false, "a stopped race is not stepped");
assert.equal(simActive({ ...base, started: false }), false, "nothing runs on the menu");
assert.equal(simActive({ ...base, paused: true }), false, "pause stops everything");
assert.equal(simActive({ ...base, running: false, phase: "finished", paused: true }), false);
assert.equal(simActive({ ...base, portrait: true }), false, "an upright phone waits for landscape");
console.log("loop test passed");
