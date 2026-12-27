import assert from "node:assert/strict";
import { fitPoints } from "../web/trackmap.js";

// A wide loop: 400 m by 100 m, in a 800 x 450 picture with a 40 px margin.
const pts = [0, 0, 400, 0, 400, 100, 0, 100];
const f = fitPoints(pts, 800, 450, 40);
assert.ok(Math.abs(f.s - 1.8) < 1e-9, "the width decides the scale: 720 px for 400 m");
for (let i = 0; i < pts.length; i += 2) {
  const x = f.X(pts[i]), y = f.Y(pts[i + 1]);
  assert.ok(x >= 40 - 1e-9 && x <= 760 + 1e-9 && y >= 40 - 1e-9 && y <= 410 + 1e-9, `point ${i / 2} stays inside the margin: ${x}, ${y}`);
}
assert.ok(Math.abs(f.X(0) - 40) < 1e-9 && Math.abs(f.X(400) - 760) < 1e-9, "fills the width");
assert.ok(Math.abs((f.Y(0) + f.Y(100)) / 2 - 225) < 1e-9, "centred vertically");
assert.ok(f.Y(100) < f.Y(0), "north is up: a larger y is higher on the picture");

// A tall loop is limited by its height instead, and stays centred sideways.
const t = fitPoints([0, 0, 100, 0, 100, 600, 0, 600], 800, 450, 20);
assert.ok(Math.abs(t.s - (410 / 600)) < 1e-9);
assert.ok(Math.abs((t.X(0) + t.X(100)) / 2 - 400) < 1e-9);

// Nothing to draw, or a single point, does not break.
assert.equal(fitPoints([], 800, 450, 40).s, 1);
const one = fitPoints([5, 5], 800, 450, 40);
assert.ok(Number.isFinite(one.X(5)) && Number.isFinite(one.Y(5)));
console.log("track map test passed");
