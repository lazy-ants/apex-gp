import assert from "node:assert/strict";
import { standingsRows } from "../web/standings.js";

const fmt = t => `${t.toFixed(3)}s`;
const names = { rear: "Rear-engine Sport", ev: "Electric Sedan" };
const rows = standingsRows([
  { id: "ev", player: false, finished: true, time: 100.5 },
  { id: "player", player: true, finished: true, time: 101.25 },
  { id: "rear", player: false, finished: false, time: 0 },
  { id: "zzz", player: false, finished: false, time: 0 },
], names, fmt);

assert.deepEqual(rows.map(r => r.place), [1, 2, 3, 4]);
assert.deepEqual(rows.map(r => r.name), ["Electric Sedan", "You", "Rear-engine Sport", "zzz"], "names come from the car list, the player is You, an unknown id is shown as it is");
assert.equal(rows[0].gap, "", "the winner has no gap");
assert.equal(rows[1].gap, "+0.750", "the gap to the winner");
assert.equal(rows[1].player, true);
assert.equal(rows[2].time, "on the road");
assert.equal(rows[2].gap, "", "no gap for a car that has not finished");
assert.deepEqual(standingsRows([], names, fmt), [], "no rivals, no table");
console.log("standings test passed");
