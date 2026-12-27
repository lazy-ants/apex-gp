import assert from "node:assert/strict";
import { motionScale } from "../web/motion.js";

assert.deepEqual(motionScale(false), { shake: 1, speedLines: 1, speedBlur: 1 }, "full effects by default");
assert.deepEqual(motionScale(true), { shake: 0, speedLines: 0, speedBlur: 0 }, "calm picture when the system asks for reduced motion");
for (const v of Object.values(motionScale(true))) assert.equal(v, 0);
console.log("motion test passed");
