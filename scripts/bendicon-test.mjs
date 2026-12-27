import assert from "node:assert/strict";
import { bendIcon, TURN_DEGREES } from "../web/bendicon.js";

// A sharper bend turns through a larger angle.
const angles = [1, 2, 3, 4, 5].map(s => TURN_DEGREES[s]);
assert.deepEqual([...angles].sort((a, b) => b - a), angles, "severity 1 turns the most, 5 the least");
assert.ok(angles[0] > 120 && angles[4] < 45, "a hairpin is a U-turn, a sweeper nearly straight");

for (const sev of [1, 2, 3, 4, 5]) {
  const left = bendIcon("left", sev), right = bendIcon("right", sev);
  for (const svg of [left, right]) {
    assert.match(svg, /^<svg viewBox="0 0 64 64"/, "a 64 x 64 drawing");
    assert.equal((svg.match(/<path /g) || []).length, 2, "an outline and the road");
    assert.equal((svg.match(/<polygon /g) || []).length, 1, "one arrowhead");
    assert.ok(!/NaN|undefined/.test(svg), `severity ${sev}: no broken numbers`);
    // Every coordinate stays inside the box, so nothing is cut off.
    for (const m of svg.matchAll(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)(?=[ "L])/g)) {
      const [x, y] = [Number(m[1]), Number(m[2])];
      assert.ok(x >= -1 && x <= 65 && y >= -1 && y <= 65, `severity ${sev}: point ${x},${y} is inside the box`);
    }
  }
  assert.notEqual(left, right, "right is the mirror image of left");
  assert.ok(right.includes(`A ${sev === 1 ? 10 : 12} ${sev === 1 ? 10 : 12}`), "an arc of the right radius");
}
assert.equal(bendIcon("left", 99), bendIcon("left", 5), "an out-of-range severity is clamped");
assert.equal(bendIcon("left", 0), bendIcon("left", 5), "a missing severity counts as a gentle bend");
console.log("bend icon test passed");
