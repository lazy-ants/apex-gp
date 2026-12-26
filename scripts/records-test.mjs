// The records module without a browser: a fake storage stands in for localStorage.
import assert from "node:assert/strict";
import { addLap, bestOf, fmtTime, lapsOf, loadAll, recordKey, saveBest, summary } from "../web/records.js";

const fake = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), raw: m }; };
const best = t => ({ time: t, trace: [0, t], poses: [0, 0, 0] });

let s = fake();
assert.deepEqual(loadAll(s), {}, "empty storage has no records");
s.setItem("apex-gp-records-v1", "{not json");
assert.deepEqual(loadAll(s), {}, "damaged storage is ignored, not a crash");
s.setItem("apex-gp-records-v1", "[1,2]");
assert.deepEqual(loadAll(s), {}, "the wrong shape is ignored");

s = fake();
assert.equal(saveBest(s, "monza", "gt", best(100)), true);
assert.equal(saveBest(s, "monza", "gt", best(101)), false, "a slower lap does not replace the record");
assert.equal(saveBest(s, "monza", "gt", best(99.5)), true, "a faster lap does");
assert.equal(bestOf(s, "monza", "gt").time, 99.5);
assert.equal(bestOf(s, "monza", "hatch"), null, "records are per car");
assert.equal(bestOf(s, "spa", "gt"), null, "and per circuit");
assert.equal(saveBest(s, "monza", "gt", null), false);
assert.equal(saveBest(s, "monza", "gt", { time: NaN }), false);

for (const t of [105, 101, 99.5, 130, 100, 98, 120]) addLap(s, "monza", "gt", t, 1000 + t);
assert.deepEqual(lapsOf(s, "monza", "gt").map(l => l.t), [98, 99.5, 100, 101, 105], "the five fastest laps, fastest first");
assert.equal(addLap(s, "monza", "gt", -3), null, "nonsense laps are not kept");
assert.equal(bestOf(s, "monza", "gt").time, 99.5, "adding laps leaves the ghost alone");

const rows = summary(s, [{ id: "monza", name: "Parco Reale" }, { id: "spa", name: "Forêt Rapide" }], [{ id: "gt", name: "GT Coupe" }, { id: "hatch", name: "Hot Hatch" }]);
assert.deepEqual(rows.map(r => [r.track, r.car, r.time]), [["Parco Reale", "GT Coupe", 99.5]]);
assert.equal(recordKey("a", "b"), "a|b");
assert.equal(fmtTime(83.0456), "1:23.046");
assert.equal(fmtTime(59.9), "0:59.900");

// A full storage must not throw into the game.
const full = { getItem: () => null, setItem: () => { throw new Error("quota"); } };
assert.equal(saveBest(full, "monza", "gt", best(90)), false);
console.log("records test passed");
