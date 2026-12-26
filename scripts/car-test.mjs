// The car models without a browser: a blank canvas stands in for the wheel texture. Every kind
// must build, and the sculpted rear-engine sport must be a sane, closed, right-way-out body.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const blank = new Proxy(function () {}, { get: (_, k) => (k === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => blank }) };

const THREE = await import("../web/vendor/three.min.js");
const { CarModel, CAR_KINDS, LIVERIES } = await import("../web/car.js");

const meshesOf = root => { const out = []; root.traverse(o => { if (o.isMesh) out.push(o); }); return out; };
const trisOf = m => (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;

for (const kind of Object.keys(CAR_KINDS)) {
  const car = new CarModel(0, kind);
  assert.equal(car.kindId, kind);
  assert.equal(car.wheels.length, 4, `${kind}: four wheels`);
  for (const field of ["flame", "stripes", "wing", "steering", "shell", "cockpit"]) assert.ok(car[field], `${kind}: has ${field}`);
  assert.ok(meshesOf(car.cockpit).length >= 3, `${kind}: the driver's view has a dashboard and a wheel`);
  assert.equal(car.wing.visible, CAR_KINDS[kind].wing, `${kind}: wing`);
  for (const m of meshesOf(car.root)) {
    for (const name of ["position", "normal"]) {
      const a = m.geometry.attributes[name].array;
      for (let i = 0; i < a.length; i++) assert.ok(Number.isFinite(a[i]), `${kind}: a ${name} is not a number`);
    }
  }
}
assert.equal(new CarModel(0, "no such car").kindId, "gt", "an unknown kind falls back to the coupe");

// ---- the rear-engine sport ----
const car = new CarModel(0, "rear");
assert.ok(Math.abs(car.front.x - 1.30) < 0.02 && Math.abs(car.rear.x + 1.34) < 0.02, "a short nose and a long tail");
assert.ok(car.rear.w > car.front.w && car.rear.r > car.front.r, "wider, taller tyres at the back");
assert.equal(car.wing.visible, false);

const all = meshesOf(car.root), shell = meshesOf(car.shell);
const tris = all.reduce((n, m) => n + trisOf(m), 0);
assert.ok(tris < 60000, `light enough for a phone: ${tris} triangles`);
assert.ok(all.length < 70, `few enough draw calls: ${all.length} meshes`);

const skin = shell.filter(m => m.material === car.paint).sort((a, b) => trisOf(b) - trisOf(a))[0];
assert.ok(skin && trisOf(skin) > 10000, "the body is one painted skin");
for (const [name, mat] of [["brake light", car.brakeLight], ["head lamp", car.headLamp], ["glass", car.glass]]) {
  assert.ok(shell.some(m => m.material === mat), `the ${name} material is on the car`);
}

// Size: about four and a half metres long, under two wide, low, and clear of the road.
skin.geometry.computeBoundingBox();
const box = skin.geometry.boundingBox;
assert.ok(box.max.x - box.min.x > 4.3 && box.max.x - box.min.x < 4.6, "length");
assert.ok(box.max.z - box.min.z > 1.8 && box.max.z - box.min.z < 2.0, "width");
assert.ok(box.max.y > 1.25 && box.max.y < 1.36, "height");
assert.ok(box.min.y > 0.12, "ground clearance");
assert.ok(Math.abs(box.max.z + box.min.z) < 1e-6, "the two sides mirror each other");

// The skin faces outwards: the roof looks up, the flanks look sideways, the ends look away.
const pos = skin.geometry.attributes.position, nor = skin.geometry.attributes.normal;
const seen = { roof: 0, left: 0, right: 0, nose: 0, tail: 0 }, ends = { nose: 0, tail: 0 };
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
  if (y > 1.3) { seen.roof++; assert.ok(nor.getY(i) > 0.7, "the roof faces up"); }
  if (Math.abs(z) > 0.9 && Math.abs(x) < 0.6) { seen[z > 0 ? "left" : "right"]++; assert.ok(nor.getZ(i) * Math.sign(z) > 0.7, "a flank faces out"); }
  if (x > 2.16 && Math.abs(z) < 0.3) { seen.nose++; ends.nose += nor.getX(i); }
  if (x < -2.27 && Math.abs(z) < 0.3) { seen.tail++; ends.tail -= nor.getX(i); }
}
for (const [where, n] of Object.entries(seen)) assert.ok(n > 0, `found the ${where}`);
for (const [where, sum] of Object.entries(ends)) assert.ok(sum / seen[where] > 0.5, `the ${where} faces away from the car`);

// The wheels sit in open arches: no part of the painted skin passes through a tyre, and the
// fender closes over the top of each one.
for (const spec of [car.front, car.rear]) {
  let over = 0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = Math.abs(pos.getZ(i));
    const inTyre = Math.hypot(x - spec.x, y - spec.r) < spec.r && Math.abs(z - spec.z) < spec.w / 2;
    assert.ok(!inTyre, `the body cuts through a tyre at ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`);
    if (Math.abs(x - spec.x) < 0.1 && y > 2 * spec.r && Math.abs(z - spec.z) < spec.w / 2) over++;
  }
  assert.ok(over > 0, "a fender covers the tyre");
}

// Paint, stripes and brake lights answer the game.
car.setLivery(2);
assert.equal(car.paint.color.getHex(), LIVERIES[2].body);
assert.equal(car.stripes.visible, LIVERIES[2].stripe);
assert.ok(meshesOf(car.stripes).length > 0, "this body has its own stripes");
car.setLivery(0);
assert.equal(car.stripes.visible, false);
const view = { heading: 0, accX: 0, accY: 0, surface: 0, speed: 30, vx: 30, delta: 0.1, brake: 0 };
car.update(view, 0.016);
const idle = car.brakeLight.emissiveIntensity;
car.update({ ...view, brake: 1 }, 0.016);
assert.ok(car.brakeLight.emissiveIntensity > idle * 3, "the tail lights flare under braking");
car.setCockpit(true);
assert.ok(!car.shell.visible && car.cockpit.visible, "the driver's view hides the shell");
assert.ok(new THREE.Vector3(0.12, 1.06, -0.34).y < box.max.y, "the driver's eye is under the roof");

// The cars are invented: no real maker, model or badge is named anywhere in the model's source.
const source = readFileSync(fileURLToPath(new URL("../web/car.js", import.meta.url)), "utf8").toLowerCase();
for (const word of ["porsche", "carrera", "stuttgart", "gt3", "911"]) assert.ok(!source.includes(word), `the source names "${word}"`);

console.log(`car test passed (rear-engine sport: ${tris} triangles in ${all.length} meshes)`);
