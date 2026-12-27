import assert from "node:assert/strict";
import { STEPS, visibleSteps, firstStep, jump, wizardKey } from "../web/wizard.js";

const ctx = { rivals: 3 };
const press = (state, keys, c = ctx) => keys.reduce((s, k) => { const r = wizardKey(s.state, k, c); return { state: r.state, action: r.action, seen: [...s.seen, r.action] }; }, { state, action: null, seen: [] });

assert.deepEqual(STEPS.map(s => s.id), ["track", "car", "rivals", "pace", "laps", "look", "start"]);
assert.deepEqual(firstStep(), { step: "track", row: 0 });

// Enter walks the whole way, step by step, and the last Enter starts the race.
let r = press(firstStep(), ["Enter", "Enter"]);
assert.deepEqual(r.state, { step: "car", row: 1 }, "Enter on the car goes to the paint, not past it");
r = press(r.state, ["Enter"]);
assert.deepEqual(r.state, { step: "rivals", row: 0 }, "Enter on the last row of a step goes to the next step");
r = press(firstStep(), ["Enter", "Enter", "Enter", "Enter", "Enter", "Enter", "Enter", "Enter"]);
assert.equal(r.state.step, "start", "eight Enters (two steps have two rows) reach the last step");
assert.equal(r.action, null);
r = press(r.state, ["Enter"]);
assert.deepEqual(r.action, { type: "start" }, "Enter on the last step starts the race");

// Escape and Backspace go back; the first step stays where it is.
r = press({ step: "laps", row: 0 }, ["Escape", "Backspace"]);
assert.equal(r.state.step, "rivals");
r = press(firstStep(), ["Escape", "Backspace"]);
assert.equal(r.state.step, "track", "nothing before the first step");

// Left and right change the value of the step and do not move.
r = wizardKey({ step: "car", row: 0 }, "ArrowRight", ctx);
assert.deepEqual(r.action, { type: "change", step: "car", row: 0, dir: 1 });
assert.deepEqual(r.state, { step: "car", row: 0 });
assert.deepEqual(wizardKey({ step: "track", row: 0 }, "ArrowLeft", ctx).action, { type: "change", step: "track", row: 0, dir: -1 });
assert.equal(wizardKey({ step: "start", row: 0 }, "ArrowLeft", ctx).action, null, "nothing to change on the last step");

// The car step has two rows (the car, its paint) and the look step two (light, quality): up goes forward
// through the rows and on to the next step, down goes back.
r = press({ step: "car", row: 0 }, ["ArrowUp", "ArrowRight"]);
assert.deepEqual(r.state, { step: "car", row: 1 });
assert.deepEqual(r.action, { type: "change", step: "car", row: 1, dir: 1 }, "the change belongs to the row in focus");
r = press({ step: "car", row: 0 }, ["ArrowUp", "ArrowUp"]);
assert.deepEqual(r.state, { step: "rivals", row: 0 }, "up past the paint goes to the next step");
r = press({ step: "look", row: 0 }, ["ArrowUp", "ArrowUp"]);
assert.deepEqual(r.state, { step: "start", row: 0 }, "up past the last row goes to the next step");
r = press({ step: "look", row: 0 }, ["ArrowDown"]);
assert.deepEqual(r.state, { step: "laps", row: 0 }, "down from the first row goes to the previous step");
r = press({ step: "rivals", row: 0 }, ["ArrowDown"]);
assert.deepEqual(r.state, { step: "car", row: 0 }, "and arrives at the first row of that step");

// Without rivals there is no pace to choose, and the step is skipped both ways.
const none = { rivals: 0 };
assert.deepEqual(visibleSteps(none).map(s => s.id), ["track", "car", "rivals", "laps", "look", "start"]);
assert.equal(wizardKey({ step: "rivals", row: 0 }, "Enter", none).state.step, "laps");
assert.equal(wizardKey({ step: "laps", row: 0 }, "Escape", none).state.step, "rivals");
assert.equal(wizardKey({ step: "pace", row: 0 }, "Enter", none).state.step, "car", "a hidden step in the state falls back to the first");
assert.deepEqual(jump(firstStep(), "pace", none), firstStep(), "a tab for a hidden step does nothing");
assert.deepEqual(jump(firstStep(), "laps", ctx), { step: "laps", row: 0 });

// Other keys change nothing.
assert.deepEqual(wizardKey({ step: "car", row: 0 }, "x", ctx), { state: { step: "car", row: 0 }, action: null });
console.log("wizard test passed");
