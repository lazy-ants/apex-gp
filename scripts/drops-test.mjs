// The lens drops: no rain no drops, a cap on their number, they age away and dry up fast when the rain stops.
import assert from "node:assert/strict";
import { Drops, MAX_DROPS } from "../web/drops.js";

const seeded = () => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

{
  const d = new Drops(seeded());
  for (let i = 0; i < 600; i++) d.step(1 / 60, false, 50);
  assert.equal(d.list.length, 0, "no rain, no drops");
}
{
  const d = new Drops(seeded());
  for (let i = 0; i < 60 * 8; i++) d.step(1 / 60, true, 40);
  assert.ok(d.list.length > 0, "rain makes drops");
  assert.ok(d.list.length <= MAX_DROPS, "the number of drops is capped");
  for (const x of d.list) assert.ok(x.x > -0.05 && x.y < 1.05 && x.r > 0, "drops stay on the glass");
}
{
  assert.ok(Drops.rate(true, 70) > Drops.rate(true, 0), "more drops at speed");
  const d = new Drops(seeded());
  for (let i = 0; i < 60 * 5; i++) d.step(1 / 60, true, 30);
  const n = d.list.length;
  for (let i = 0; i < 60 * 3; i++) d.step(1 / 60, false, 30);
  assert.ok(d.list.length < n, "the drops dry up when the rain stops");
  for (let i = 0; i < 60 * 10; i++) d.step(1 / 60, false, 30);
  assert.equal(d.list.length, 0);
}
{
  const d = { age: 0, life: 4 };
  assert.equal(Drops.alpha(d), 0, "a new drop starts invisible");
  assert.ok(Drops.alpha({ age: 0.5, life: 4 }) > Drops.alpha({ age: 3.9, life: 4 }), "and fades out at the end");
}
console.log("drops test passed");
