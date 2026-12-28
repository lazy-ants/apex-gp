// The car models without a browser: a blank canvas stands in for the wheel texture. Every kind
// must build, and each sculpted body (the rear-engine sport, the electric sedan and the electric
// GT) must be a sane, closed, right-way-out body of the right size with its wheels under its arches.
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
  for (const field of ["flame", "stripes", "wing", "shell"]) assert.ok(car[field], `${kind}: has ${field}`);
  assert.ok(!car.cockpit && !car.setCockpit, `${kind}: there is no driver's-eye view any more`);
  assert.equal(car.wing.visible, CAR_KINDS[kind].wing, `${kind}: wing`);
  for (const m of meshesOf(car.root)) {
    for (const name of ["position", "normal"]) {
      const a = m.geometry.attributes[name].array;
      for (let i = 0; i < a.length; i++) assert.ok(Number.isFinite(a[i]), `${kind}: a ${name} is not a number`);
    }
  }
}
assert.equal(new CarModel(0, "no such car").kindId, "gt", "an unknown kind falls back to the coupe");

// ---- the sculpted bodies ----
// What each must measure: length, width and height in metres, where the axles are, and how far
// out the flank is between the axles.
const BODIES = {
  rear: { length: [4.3, 4.6], width: [1.8, 2.0], height: [1.25, 1.36], front: 1.22, back: -1.23, flank: 0.86, pipes: true },
  ev: { length: [4.9, 5.05], width: [1.92, 2.0], height: [1.40, 1.46], front: 1.48, back: -1.48, flank: 0.94, pipes: false },
  evgt: { length: [4.72, 4.88], width: [1.88, 1.96], height: [1.41, 1.47], front: 1.42, back: -1.48, flank: 0.92, pipes: false },
};
const within = (v, [lo, hi]) => v > lo && v < hi;
// The box round some meshes, measured in the car's own space.
const boxOf = meshes => {
  const b = { min: new THREE.Vector3(Infinity, Infinity, Infinity), max: new THREE.Vector3(-Infinity, -Infinity, -Infinity) }, v = new THREE.Vector3();
  for (const m of meshes) {
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(m.matrixWorld); b.min.min(v); b.max.max(v); }
  }
  return b;
};
const report = [];

for (const [kind, want] of Object.entries(BODIES)) {
  const car = new CarModel(0, kind), tag = `${kind}: `;
  assert.ok(Math.abs(car.front.x - want.front) < 0.02 && Math.abs(car.rear.x - want.back) < 0.02, tag + "the axles are where the body's arches are");
  assert.ok(car.rear.w > car.front.w && car.rear.r >= car.front.r, tag + "wider tyres at the back");
  for (const spec of [car.front, car.rear]) assert.ok(within(spec.z, [0.77, 0.85]), tag + "the track");
  assert.equal(car.wing.visible, false);

  car.root.updateMatrixWorld(true);
  const all = meshesOf(car.root), shell = meshesOf(car.shell);
  const tris = all.reduce((n, m) => n + trisOf(m), 0);
  assert.ok(tris < 60000, tag + `light enough for a phone: ${tris} triangles`);
  assert.ok(all.length < 75, tag + `few enough draw calls: ${all.length} meshes`);
  report.push(`${kind} ${tris} triangles in ${all.length} meshes`);

  const skin = shell.filter(m => m.material === car.paint).sort((a, b) => trisOf(b) - trisOf(a))[0];
  assert.ok(skin && trisOf(skin) > 10000, tag + "the body is one painted skin");
  for (const [name, mat] of [["brake light", car.brakeLight], ["head lamp", car.headLamp], ["glass", car.glass]]) {
    assert.ok(shell.some(m => m.material === mat), tag + `the ${name} material is on the car`);
  }

  // Size, and clear of the road.
  skin.geometry.computeBoundingBox();
  const box = skin.geometry.boundingBox;
  assert.ok(within(box.max.x - box.min.x, want.length), tag + `length ${(box.max.x - box.min.x).toFixed(3)}`);
  assert.ok(within(box.max.z - box.min.z, want.width), tag + `width ${(box.max.z - box.min.z).toFixed(3)}`);
  assert.ok(within(box.max.y, want.height), tag + `height ${box.max.y.toFixed(3)}`);
  assert.ok(box.min.y > 0.12, tag + "ground clearance");
  assert.ok(Math.abs(box.max.z + box.min.z) < 1e-6, tag + "the two sides mirror each other");
  assert.ok(box.max.x > car.front.x + car.front.r + 0.3 && box.min.x < car.rear.x - car.rear.r - 0.3, tag + "the body overhangs both axles");

  // The skin faces outwards: the roof looks up, the flanks look sideways, the ends look away.
  const pos = skin.geometry.attributes.position, nor = skin.geometry.attributes.normal;
  const seen = { roof: 0, left: 0, right: 0, nose: 0, tail: 0 }, ends = { nose: 0, tail: 0 };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (y > box.max.y - 0.025) { seen.roof++; assert.ok(nor.getY(i) > 0.7, tag + "the roof faces up"); }
    if (Math.abs(z) > want.flank && Math.abs(x) < 0.6) { seen[z > 0 ? "left" : "right"]++; assert.ok(nor.getZ(i) * Math.sign(z) > 0.7, tag + "a flank faces out"); }
    if (x > box.max.x - 0.02 && Math.abs(z) < 0.3) { seen.nose++; ends.nose += nor.getX(i); }
    if (x < box.min.x + 0.012 && Math.abs(z) < 0.3) { seen.tail++; ends.tail -= nor.getX(i); }
  }
  for (const [where, n] of Object.entries(seen)) assert.ok(n > 0, tag + `found the ${where}`);
  for (const [where, sum] of Object.entries(ends)) assert.ok(sum / seen[where] > 0.5, tag + `the ${where} faces away from the car`);

  // The wheels sit in open arches: no part of the painted skin passes through a tyre, and the
  // fender closes over the top of each one.
  for (const spec of [car.front, car.rear]) {
    let over = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = Math.abs(pos.getZ(i));
      const inTyre = Math.hypot(x - spec.x, y - spec.r) < spec.r && Math.abs(z - spec.z) < spec.w / 2;
      assert.ok(!inTyre, tag + `the body cuts through a tyre at ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`);
      if (Math.abs(x - spec.x) < 0.1 && y > 2 * spec.r && Math.abs(z - spec.z) < spec.w / 2) over++;
    }
    assert.ok(over > 0, tag + "a fender covers the tyre");
    assert.ok(spec.z + spec.w / 2 < box.max.z + 0.005, tag + "the tyres stay inside the body");
  }
  // Each wheel is a tyre on the road with a brake disc and a caliper inside it.
  for (const w of car.wheels) {
    const b = boxOf(meshesOf(w.group));
    assert.ok(Math.abs(b.min.y) < 0.005 && Math.abs(b.max.y - 2 * w.r) < 0.005, tag + "a wheel stands on the road and is as tall as its tyre");
    assert.ok(meshesOf(w.spin).length >= 4 && meshesOf(w.group).length > meshesOf(w.spin).length, tag + "tyre, rim, disc and a caliper that does not spin");
  }

  // The lights: lamps at the front, and at the back a bar across the tail that answers the brakes.
  const lit = mat => boxOf(shell.filter(m => m.material === mat));
  assert.ok(lit(car.headLamp).min.x > car.front.x + 0.3, tag + "the head lamps are on the nose");
  assert.ok(lit(car.brakeLight).max.x < car.rear.x - 0.5, tag + "the tail lights are on the tail");
  assert.ok(lit(car.brakeLight).max.z - lit(car.brakeLight).min.z > 1.5, tag + "the tail light runs from side to side");
  if (!want.pipes) assert.equal(meshesOf(car.flame).length, 0, tag + "an electric car has no exhaust flame");

  // Paint, stripes and brake lights answer the game.
  car.setLivery(2);
  assert.equal(car.paint.color.getHex(), LIVERIES[2].body);
  assert.equal(car.stripes.visible, LIVERIES[2].stripe);
  assert.ok(meshesOf(car.stripes).length > 0, tag + "this body has its own stripes");
  car.setLivery(0);
  assert.equal(car.stripes.visible, false);
  const view = { heading: 0, accX: 0, accY: 0, surface: 0, speed: 30, vx: 30, delta: 0.1, brake: 0 };
  assert.ok(!car.shadow, tag + "a car that is only placed (a ghost) has no patch of shade");
  car.update(view, 0.016);
  assert.ok(car.shadow && car.shadow.parent === car.root, tag + "a driven car has a patch of shade under it");
  const idle = car.brakeLight.emissiveIntensity, day = car.headLamp.emissiveIntensity;
  car.update({ ...view, brake: 1 }, 0.016);
  assert.ok(car.brakeLight.emissiveIntensity > idle * 3, tag + "the tail lights flare under braking");
  car.lights = [{ intensity: 1800 }];
  car.update(view, 0.016);
  assert.ok(car.headLamp.emissiveIntensity > day * 2, tag + "the head lamps burn brighter at night");
}

// The rear-engine sport has a coupe's silhouette, not a saloon's: the roof is highest over the driver and
// falls in one line to the tail, the cabin is much narrower than the body, and the rear fenders swell out.
{
  const car = new CarModel(0, "rear"), painted = meshesOf(car.shell).filter(m => m.material === car.paint);
  const skin = painted.sort((a, b) => trisOf(b) - trisOf(a))[0].geometry.attributes.position;
  const span = (x0, x1, pick, keep = () => true) => {
    let best = 0;
    for (let i = 0; i < skin.count; i++) if (skin.getX(i) >= x0 && skin.getX(i) <= x1 && keep(skin.getY(i))) best = Math.max(best, pick(i));
    return best;
  };
  const top = x => span(x - 0.05, x + 0.05, i => skin.getY(i));
  const line = [-0.2, -0.6, -1.0, -1.4, -1.8].map(top);
  assert.ok(top(-0.2) > top(0.5) + 0.15, "rear: the windscreen is well behind the front axle");
  for (let i = 1; i < line.length; i++) assert.ok(line[i] < line[i - 1], "rear: the roof falls all the way to the tail");
  const width = (x, keep) => span(x - 0.1, x + 0.1, i => Math.abs(skin.getZ(i)), keep);
  assert.ok(width(-1.23) > width(0.2) + 0.07, "rear: the rear fenders stand out over the doors");
  assert.ok(width(-0.2, y => y > 1.05) < width(-0.2) - 0.18, "rear: the cabin leans in from the waist");
}

// The two electric cars are different bodies, not one body twice.
const sedan = new CarModel(0, "ev"), gt = new CarModel(0, "evgt");
assert.ok(CAR_KINDS.ev.sx === 1 && CAR_KINDS.evgt.sx === 1 && CAR_KINDS.ev.sy === 1 && CAR_KINDS.evgt.sz === 1, "neither is a stretched coupe");
assert.notEqual(CAR_KINDS.ev.wheel, CAR_KINDS.evgt.wheel, "they wear different wheels");
assert.ok(sedan.front.x - sedan.rear.x > gt.front.x - gt.rear.x + 0.04, "the sedan has the longer wheelbase");
const lampOf = c => { c.root.updateMatrixWorld(true); return boxOf(meshesOf(c.shell).filter(m => m.material === c.headLamp)); };
assert.ok(lampOf(sedan).min.y > lampOf(gt).max.y, "the sedan's lamps sit high, the GT's light blade low on a sharper nose");

// The cars are invented: no real maker, model or badge is named anywhere in the model's source.
const source = readFileSync(fileURLToPath(new URL("../web/car.js", import.meta.url)), "utf8").toLowerCase();
const forbidden = ["porsche", "carrera", "stuttgart", "gt3", "911", "tesla", "model s", "plaid", "byd", "seal", "yangwang", "taycan", "xiaomi", "su7", "lucid", "ludicrous"];
for (const word of forbidden) assert.ok(!source.includes(word), `the source names "${word}"`);
assert.ok(!/\bhan\b/.test(source), 'the source names "han"');

console.log(`car test passed (${report.join("; ")})`);
