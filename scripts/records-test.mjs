// The records module without a browser: a fake storage stands in for localStorage.
import assert from "node:assert/strict";
import { addLap, ghostVisible, bestOf, fmtTime, lapsOf, loadAll, recordKey, saveBest, summary } from "../web/records.js";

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
assert.equal(fmtTime(59.9996), "1:00.000", "rounding carries into the minute instead of printing 0:60.000");
assert.equal(fmtTime(119.9999), "2:00.000");

// Damaged or hand-edited records are cleaned, not trusted.
const dirty = fake();
dirty.setItem("apex-gp-records-v1", JSON.stringify({
  "a|b": { laps: "nope", best: { time: "x" } },
  "c|d": { laps: [{ t: 90, at: 1 }, { t: "bad" }, null], best: { time: 90, trace: [0], poses: [0] } },
  "e|f": 5,
}));
const cleaned = loadAll(dirty);
assert.deepEqual(cleaned["a|b"], { laps: [] });
assert.deepEqual(cleaned["c|d"].laps, [{ t: 90, at: 1 }]);
assert.equal(cleaned["c|d"].best.time, 90);
assert.equal("e|f" in cleaned, false);
assert.doesNotThrow(() => addLap(dirty, "a", "b", 80), "adding a lap to a damaged record works");

// A full storage must not throw into the game.
const full = { getItem: () => null, setItem: () => { throw new Error("quota"); } };
assert.equal(saveBest(full, "monza", "gt", best(90)), false);
// The ghost is not drawn while it is within half a metre of the car.
assert.equal(ghostVisible(0, 0, 0.3, 0.2), false, "inside half a metre");
assert.equal(ghostVisible(0, 0, 0.5, 0), true, "exactly half a metre is still drawn");
assert.equal(ghostVisible(10, 0, 0, 0), true, "far away");
console.log("records test passed");
