// The car: a modern mid-engined sports coupe built in code. The body is a few
// lofted shapes with a clear-coated metallic paint, tinted glass, LED head and
// tail lights, a rear wing, twin exhausts and alloy wheels with brake discs and
// calipers behind the spokes. Reflections come from the sky panorama.
// One car, the rear-engine sport, has a sculpted body of its own (see Sculpt).
import * as THREE from "./vendor/three.min.js";

export const LIVERIES = [
  { name: "Rosso", body: 0xa80d16, accent: 0x15171a, stripe: false },
  { name: "Silver", body: 0xaeb4bd, accent: 0x15171a, stripe: false },
  { name: "Midnight blue", body: 0x0d2350, accent: 0xe9edf4, stripe: true },
  { name: "Papaya", body: 0xf06a00, accent: 0x15171a, stripe: true },
  { name: "British green", body: 0x0b4331, accent: 0xd9c27a, stripe: false },
  { name: "Pearl white", body: 0xe9ebee, accent: 0xc9141c, stripe: true },
];

// A smooth shape made from cross sections along the car (front to back). Each
// section is a rounded box: x, half width, bottom, top, centre offset and how
// boxy it is (2 is an ellipse, 4 nearly a rectangle).
function loft(sections, around = 28) {
  const pos = [], idx = [];
  for (const [x, w, yb, yt, cz = 0, n = 2.6] of sections) {
    for (let a = 0; a < around; a++) {
      const t = (a / around) * Math.PI * 2;
      const c = Math.cos(t), s = Math.sin(t);
      pos.push(x, (yb + yt) / 2 + Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * (yt - yb) / 2, cz + Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * w);
    }
  }
  const rows = sections.length;
  for (let r = 0; r < rows - 1; r++) {
    for (let a = 0; a < around; a++) {
      const a0 = r * around + a, a1 = r * around + (a + 1) % around, b0 = (r + 1) * around + a, b1 = (r + 1) * around + (a + 1) % around;
      idx.push(a0, a1, b0, a1, b1, b0);
    }
  }
  for (const [row, flip] of [[0, true], [rows - 1, false]]) {
    const [x, , yb, yt, cz] = sections[row];
    const c = pos.length / 3; pos.push(x, (yb + yt) / 2, cz || 0);
    for (let a = 0; a < around; a++) {
      const i0 = row * around + a, i1 = row * around + (a + 1) % around;
      idx.push(c, flip ? i1 : i0, flip ? i0 : i1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---- Sculpted bodies ----------------------------------------------------------
// The rear-engine sport is not a stretched copy of the coupe: its skin is drawn from a table
// of cross sections, with wheel arches cut out of it and the details laid on the surface.

const mix = (a, b, t) => a + (b - a) * t;
const ease = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

// A smooth curve through points that never overshoots them (a monotone cubic).
function curve(xs, ys) {
  const n = xs.length, h = [], d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) { h.push(xs[i + 1] - xs[i]); d.push((ys[i + 1] - ys[i]) / h[i]); }
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) { m[i] = 0; continue; }
    const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1];
    m[i] = (a + b) / (a / d[i - 1] + b / d[i]);
  }
  return x => {
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const t = Math.min(Math.max((x - xs[i]) / h[i], 0), 1), t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (3 * t2 - 2 * t3) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1];
  };
}

// Cross sections along the car: rows of [x, ...values], read back as a section at any x.
function sections(names, rows) {
  const asc = [...rows].sort((a, b) => a[0] - b[0]), xs = asc.map(r => r[0]);
  const fs = names.map((_, k) => curve(xs, asc.map(r => r[k + 1])));
  return x => { const s = { x }; names.forEach((name, k) => { s[name] = fs[k](x); }); return s; };
}

// A point on a section's outline. t is the angle around it: 0 is the widest point on the left,
// a quarter turn is the top. The outline is a rounded box (w wide, from yb up to yt, widest at
// yc, nt and nb say how square the top and bottom are) with a hollow of depth d pressed into
// the middle of the top, which leaves the fenders standing above the bonnet.
function ring(sec, t) {
  const c = Math.cos(t), s = Math.sin(t), up = s >= 0;
  const n = up ? sec.nt : sec.nb, h = up ? sec.yt - sec.yc : sec.yc - sec.yb;
  const r = Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(s), n), -1 / n);
  const z = sec.w * r * c;
  let y = sec.yc + h * r * s;
  if (up && sec.d) y -= sec.d * (1 - ease(sec.z1, sec.z2, Math.abs(z))) * ease(0, 0.5, r * s);
  return [sec.x, y, z];
}

// How far out the side of a section is at a given height.
function sideZ(sec, y) {
  const up = y >= sec.yc, n = up ? sec.nt : sec.nb, h = up ? sec.yt - sec.yc : sec.yc - sec.yb;
  const k = Math.abs(y - sec.yc) / h;
  return k >= 1 ? 0 : sec.w * Math.pow(1 - Math.pow(k, n), 1 / n);
}

// The angle at which the top of a section is z from the middle.
function topAt(sec, z) {
  let lo = 0, hi = Math.PI / 2;
  for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (ring(sec, m)[2] > z) lo = m; else hi = m; }
  return lo;
}

// The angle at which the side of a section is at height y.
function sideAt(sec, y) {
  let lo = -1.5, hi = 0.85;
  for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (ring(sec, m)[1] < y) lo = m; else hi = m; }
  return lo;
}

// Collects surfaces by material and turns each material's share into one mesh, so that a body
// with dozens of panels and trims costs a handful of draw calls.
class Sculpt {
  constructor() { this.parts = new Map(); }

  // A sheet of nu by nv points. pick names the material of every cell, or returns nothing to
  // leave a hole. The sheet is turned to face away from the middle of the car.
  grid(nu, nv, fn, pick, wrap = false) {
    const P = [];
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) P.push(fn(i, j));
    const cells = [], cols = wrap ? nv : nv - 1;
    let vote = 0;
    for (let i = 0; i < nu - 1; i++) {
      for (let j = 0; j < cols; j++) {
        const ia = i * nv + j, ib = i * nv + (j + 1) % nv, ic = ia + nv, id = ib + nv;
        const a = P[ia], b = P[ib], c = P[ic], d = P[id];
        const m = [(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4];
        const u = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
        vote += (u[1] * v[2] - u[2] * v[1]) * (m[0] * 0.25) + (u[2] * v[0] - u[0] * v[2]) * (m[1] - 0.5) + (u[0] * v[1] - u[1] * v[0]) * m[2];
        const key = typeof pick === "function" ? pick(i, j, m) : pick;
        if (key) cells.push([key, ia, ib, ic, id]);
      }
    }
    const seen = new Map();
    for (const [key, ...q] of cells) {
      let part = this.parts.get(key);
      if (!part) this.parts.set(key, part = { pos: [], idx: [] });
      const [a, b, c, d] = q.map(i => {
        const k = key + i;
        if (!seen.has(k)) { seen.set(k, part.pos.length / 3); part.pos.push(P[i][0], P[i][1], P[i][2]); }
        return seen.get(k);
      });
      if (vote >= 0) part.idx.push(a, b, c, b, d, c); else part.idx.push(a, c, b, b, c, d);
    }
  }

  // A sheet laid on a surface: fn(u, v) is the surface for u and v from 0 to 1, and the sheet
  // floats off above it (off may vary across the sheet), far enough not to flicker. e is the
  // step used to find which way the surface faces: a long step rounds off a crease.
  lay(fn, nu, nv, key, off = 0.004, e = 2e-3) {
    const hold = x => Math.min(Math.max(x, 0.03), 0.97);
    this.grid(nu, nv, (i, j) => {
      const u = i / (nu - 1), v = j / (nv - 1), p = fn(u, v), hu = hold(u), hv = hold(v);
      const a = fn(hu - e, hv), b = fn(hu + e, hv), c = fn(hu, hv - e), d = fn(hu, hv + e);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz);
      if (len < 1e-12) return p;
      const o = (typeof off === "function" ? off(u, v) : off) / len * (nx * p[0] * 0.25 + ny * (p[1] - 0.5) + nz * p[2] < 0 ? -1 : 1);
      return [p[0] + nx * o, p[1] + ny * o, p[2] + nz * o];
    }, key);
  }

  // One mesh for each material.
  meshes(materials, parent) {
    for (const [key, part] of this.parts) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(part.pos, 3));
      g.setIndex(part.idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, materials[key]);
      m.castShadow = true; m.receiveShadow = true;
      parent.add(m);
    }
  }
}

// The rear-engine sport's body: x, half width, bottom, widest height, top of the fenders, how
// square the top and the bottom are, and how far the bonnet or engine deck sits below the fenders.
const RE_BODY_ROWS = [
  [2.182, 0.15, 0.31, 0.39, 0.45, 2.6, 2.6, 0], [2.178, 0.34, 0.29, 0.41, 0.54, 2.7, 2.6, 0],
  [2.17, 0.52, 0.27, 0.42, 0.585, 2.8, 2.6, 0], [2.155, 0.64, 0.25, 0.42, 0.625, 3.0, 2.8, 0],
  [2.11, 0.77, 0.225, 0.42, 0.675, 3.4, 3.2, 0.03], [2.02, 0.865, 0.195, 0.42, 0.722, 4.0, 3.8, 0.065],
  [1.88, 0.905, 0.175, 0.43, 0.76, 4.6, 4.5, 0.085], [1.68, 0.93, 0.16, 0.44, 0.785, 5.4, 5, 0.09],
  [1.30, 0.94, 0.155, 0.46, 0.81, 6, 5, 0.09], [0.98, 0.93, 0.155, 0.47, 0.84, 5.5, 5, 0.055],
  [0.60, 0.915, 0.155, 0.48, 0.875, 5, 5, 0], [-0.30, 0.915, 0.155, 0.49, 0.885, 5, 5, 0],
  [-0.85, 0.95, 0.16, 0.50, 0.89, 5, 5, 0.01], [-1.34, 0.985, 0.17, 0.52, 0.895, 5, 5, 0.03],
  [-1.75, 0.975, 0.19, 0.53, 0.885, 4.5, 4.5, 0.03], [-2.02, 0.93, 0.23, 0.54, 0.865, 3.6, 3.6, 0.02],
  [-2.17, 0.85, 0.28, 0.54, 0.825, 3, 3, 0], [-2.24, 0.70, 0.33, 0.54, 0.775, 3, 3, 0],
  [-2.265, 0.52, 0.365, 0.54, 0.745, 3, 3, 0], [-2.277, 0.32, 0.41, 0.54, 0.71, 2.8, 2.8, 0],
  [-2.282, 0.13, 0.47, 0.54, 0.64, 2.6, 2.6, 0],
];
const RE_BODY = sections(["w", "yb", "yc", "yt", "nt", "nb", "d"], RE_BODY_ROWS);
// Its cabin, from the foot of the windscreen to the tail of the fastback: x, half width at the
// waist, the waist, the roof and how square the roof is.
const RE_CABIN = sections(["w", "yc", "yt", "nt"], [
  [1.08, 0.76, 0.70, 0.775, 3], [0.88, 0.785, 0.70, 0.93, 3], [0.63, 0.795, 0.70, 1.10, 3], [0.43, 0.80, 0.70, 1.225, 3],
  [0.20, 0.80, 0.70, 1.30, 3], [-0.10, 0.80, 0.70, 1.325, 3], [-0.45, 0.795, 0.70, 1.30, 3], [-0.80, 0.785, 0.70, 1.24, 3],
  [-1.15, 0.765, 0.71, 1.155, 3], [-1.50, 0.73, 0.72, 1.055, 3], [-1.80, 0.69, 0.73, 0.96, 3], [-2.0, 0.65, 0.73, 0.89, 3], [-2.2, 0.58, 0.72, 0.79, 3],
]);
const reBody = x => { const s = RE_BODY(x); s.z1 = 0.40; s.z2 = 0.66; return s; };
const reCabin = x => { const s = RE_CABIN(x); s.yb = s.yc - 0.3; s.nb = 2; s.d = 0; return s; };

// A wheel seen from the side: tyre sidewall, alloy with ten spokes, and the slotted
// brake disc with its caliper showing between the spokes.
function wheelFace(caliper, spokes = 10, wide = 1) {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d"), m = 256;
  g.fillStyle = "#0e0e0f"; g.beginPath(); g.arc(m, m, m, 0, 7); g.fill();
  g.strokeStyle = "#1b1b1d"; g.lineWidth = 3;
  for (const r of [236, 226]) { g.beginPath(); g.arc(m, m, r, 0, 7); g.stroke(); }
  g.fillStyle = "#c9cdd4"; g.beginPath(); g.arc(m, m, 200, 0, 7); g.fill();            // rim lip
  g.fillStyle = "#16181b"; g.beginPath(); g.arc(m, m, 186, 0, 7); g.fill();            // barrel in shadow
  g.fillStyle = "#9aa0a8"; g.beginPath(); g.arc(m, m, 140, 0, 7); g.fill();            // brake disc
  g.strokeStyle = "#5b6068"; g.lineWidth = 2;
  for (let i = 0; i < 36; i++) { g.beginPath(); g.moveTo(m + Math.cos(i / 36 * 6.283) * 96, m + Math.sin(i / 36 * 6.283) * 96); g.lineTo(m + Math.cos(i / 36 * 6.283) * 138, m + Math.sin(i / 36 * 6.283) * 138); g.stroke(); }
  g.fillStyle = caliper;                                                                // caliper
  g.beginPath(); g.arc(m, m, 150, -0.55, 0.55); g.arc(m, m, 92, 0.55, -0.55, true); g.closePath(); g.fill();
  const spoke = (a, rot) => {
    g.save(); g.translate(m, m); g.rotate(a);
    const grad = g.createLinearGradient(0, -20, 0, 20); grad.addColorStop(0, "#e3e6ea"); grad.addColorStop(1, "#8d9299");
    g.fillStyle = grad; g.beginPath(); g.moveTo(34, (-15 + rot) * wide); g.lineTo(194, -24 * wide); g.lineTo(194, 24 * wide); g.lineTo(34, (15 - rot) * wide); g.closePath(); g.fill();
    g.restore();
  };
  for (let i = 0; i < spokes; i++) spoke((i / spokes) * Math.PI * 2, 0);
  g.fillStyle = "#cfd3d9"; g.beginPath(); g.arc(m, m, 44, 0, 7); g.fill();
  g.fillStyle = "#262a2f"; g.beginPath(); g.arc(m, m, 24, 0, 7); g.fill();
  g.fillStyle = "#c9cdd4"; g.beginPath(); g.arc(m, m, 9, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// The cars in the menu share one body style, stretched to suit: a short, tall hatch, a long and
// heavy muscle car, a low and wide supercar. Wheels are placed to match, and only cars with a
// big wing carry one.
export const CAR_KINDS = {
  gt: { sx: 1, sy: 1, sz: 1, wing: true },
  hatch: { sx: 0.82, sy: 1.14, sz: 0.95, wing: false },
  muscle: { sx: 1.06, sy: 1.04, sz: 1.06, wing: false },
  ev: { sx: 1.12, sy: 1.1, sz: 1.04, wing: false },
  evgt: { sx: 1.05, sy: 1.0, sz: 1.04, wing: false },
  super: { sx: 1.0, sy: 0.88, sz: 1.06, wing: true },
  // The rear-engine sport has a body of its own (buildRearEngine): a short nose, a long heavy
  // tail, and wider tyres at the back where the weight is.
  rear: {
    sx: 1, sy: 1, sz: 1, wing: false, body: "rearEngine", caliper: "#e0b21c", spokes: 5,
    front: { x: 1.30, r: 0.34, w: 0.27, z: 0.775 }, rear: { x: -1.34, r: 0.355, w: 0.34, z: 0.795 },
  },
};

const FRONT = { x: 1.32, r: 0.35, w: 0.28, z: 0.82 };
const REAR = { x: -1.38, r: 0.36, w: 0.32, z: 0.82 };

export class CarModel {
  constructor(livery = 0, kind = "gt") {
    this.kindId = CAR_KINDS[kind] ? kind : "gt";
    const k = this.kind = CAR_KINDS[this.kindId];
    this.front = k.front ? { ...k.front } : { ...FRONT, x: FRONT.x * k.sx, z: FRONT.z * k.sz };
    this.rear = k.rear ? { ...k.rear } : { ...REAR, x: REAR.x * k.sx, z: REAR.z * k.sz };
    this.root = new THREE.Group();   // placed on the ground, turned to the heading
    this.body = new THREE.Group();   // pitches and rolls on its springs
    this.root.add(this.body);
    this.shell = new THREE.Group();  // everything seen from outside
    this.cockpit = new THREE.Group(); // what the driver sees: dashboard and wheel
    this.cockpit.visible = false;
    this.body.add(this.shell, this.cockpit);
    this.shell.scale.set(k.sx, k.sy, k.sz);
    this.wing = new THREE.Group();
    this.shell.add(this.wing);
    this.wing.visible = k.wing;
    this.paint = new THREE.MeshPhysicalMaterial({ color: 0xa80d16, metalness: 0.55, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.03 });
    this.accent = new THREE.MeshStandardMaterial({ color: 0x15171a, metalness: 0.3, roughness: 0.45 });
    this.carbon = new THREE.MeshStandardMaterial({ color: 0x0d0e10, metalness: 0.4, roughness: 0.38 });
    this.glass = new THREE.MeshPhysicalMaterial({ color: 0x06090d, metalness: 0.9, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02 });
    this.dash = new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.9, metalness: 0 });
    this.chrome = new THREE.MeshStandardMaterial({ color: 0xb9bdc4, metalness: 1, roughness: 0.18 });
    this.headLamp = new THREE.MeshStandardMaterial({ color: 0xf2f6ff, emissive: 0xdfe9ff, emissiveIntensity: 0.9, roughness: 0.2 });
    this.brakeLight = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff0a0a, emissiveIntensity: 0.25, roughness: 0.3 });
    this.wheels = [];
    if (k.body === "rearEngine") this.buildRearEngine(); else this.build();
    this.buildCockpit();
    this.buildWheels();
    this.setLivery(livery);
  }

  mesh(geo, mat, x = 0, y = 0, z = 0, parent = this.shell) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  // A thin bar between two points, for pillars and struts.
  bar(a, b, t, mat, parent) {
    const d = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)), len = d.length();
    const m = this.mesh(new THREE.BoxGeometry(len, t, t), mat, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, parent);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize());
    return m;
  }

  build() {
    const { paint, accent, carbon, glass, chrome } = this;
    // Lower body: a long low nose, a wide shoulder and tall rear haunches.
    this.mesh(loft([
      [2.28, 0.50, 0.24, 0.44, 0, 2.6], [2.12, 0.72, 0.19, 0.55, 0, 2.8], [1.75, 0.84, 0.17, 0.66, 0, 3.0],
      [1.2, 0.86, 0.16, 0.72, 0, 3.2], [0.5, 0.88, 0.16, 0.74, 0, 3.4], [-0.4, 0.90, 0.17, 0.78, 0, 3.4],
      [-1.2, 0.92, 0.19, 0.86, 0, 3.2], [-1.85, 0.88, 0.24, 0.90, 0, 3.0], [-2.22, 0.74, 0.32, 0.84, 0, 2.7],
    ]), paint);
    // Wheel arches: the fenders stand a little proud of the body over each wheel.
    for (const s of [-1, 1]) {
      for (const [w, rear] of [[this.front, false], [this.rear, true]]) {
        this.mesh(loft([
          [w.x + 0.62, 0.10, 0.50, 0.70, s * 0.79, 2.4], [w.x + 0.3, 0.16, 0.50, 0.80, s * 0.79, 3],
          [w.x - 0.3, 0.16, 0.50, 0.80 + (rear ? 0.04 : 0), s * 0.79, 3], [w.x - 0.62, 0.10, 0.50, 0.72, s * 0.79, 2.4],
        ], 18), paint);
        // The dark of the arch above the tyre.
        this.mesh(new THREE.CylinderGeometry(w.r + 0.07, w.r + 0.07, 0.30, 28), carbon, w.x, w.r, s * 0.69).rotation.x = Math.PI / 2;
      }
      // Side skirts and mirrors.
      this.mesh(new THREE.BoxGeometry(2.2, 0.06, 0.05), carbon, -0.05, 0.2, s * 0.93);
      const mirror = this.mesh(new THREE.BoxGeometry(0.16, 0.09, 0.07), accent, 0.62, 0.98, s * 0.95);
      this.mesh(new THREE.BoxGeometry(0.03, 0.03, 0.14), carbon, 0.62, 0.92, s * 0.88);
      mirror.rotation.y = s * 0.2;
      // Air intakes behind the doors.
      this.mesh(new THREE.BoxGeometry(0.5, 0.2, 0.04), carbon, -0.9, 0.55, s * 0.9);
    }
    // Glasshouse: a low, long-tailed cabin with a steep screen.
    this.mesh(loft([
      [0.86, 0.76, 0.72, 0.78, 0, 3.4], [0.45, 0.72, 0.73, 1.10, 0, 3.0], [0.0, 0.70, 0.74, 1.20, 0, 3.0],
      [-0.55, 0.70, 0.75, 1.20, 0, 3.0], [-1.1, 0.74, 0.78, 1.06, 0, 3.0], [-1.65, 0.80, 0.82, 0.93, 0, 3.2],
    ]), glass);
    this.mesh(loft([[0.28, 0.62, 1.168, 1.20, 0, 3.4], [-0.55, 0.62, 1.195, 1.225, 0, 3.4], [-1.0, 0.64, 1.09, 1.12, 0, 3.4]], 20), paint);
    this.bar([0.86, 0.76, 0.69], [0.30, 1.15, 0.62], 0.06, carbon); this.bar([0.86, 0.76, -0.69], [0.30, 1.15, -0.62], 0.06, carbon);
    this.bar([-1.0, 1.07, 0.62], [-1.68, 0.90, 0.74], 0.12, paint); this.bar([-1.0, 1.07, -0.62], [-1.68, 0.90, -0.74], 0.12, paint);
    // Front: splitter, grille, lamps.
    this.mesh(new THREE.BoxGeometry(0.5, 0.04, 1.62), carbon, 2.12, 0.17, 0);
    this.mesh(new THREE.BoxGeometry(0.05, 0.13, 0.9), carbon, 2.22, 0.34, 0);
    this.mesh(new THREE.BoxGeometry(0.04, 0.06, 0.34), carbon, 2.15, 0.28, 0.68).rotation.y = 0.2;
    this.mesh(new THREE.BoxGeometry(0.04, 0.06, 0.34), carbon, 2.15, 0.28, -0.68).rotation.y = -0.2;
    for (const s of [-1, 1]) {
      const lamp = this.mesh(new THREE.BoxGeometry(0.28, 0.045, 0.40), this.headLamp, 2.0, 0.55, s * 0.58);
      lamp.rotation.set(0, s * -0.3, 0.12);
      this.mesh(new THREE.BoxGeometry(0.3, 0.014, 0.42), carbon, 2.0, 0.575, s * 0.58).rotation.set(0, s * -0.3, 0.12);
    }
    // Rear: diffuser, tail light bar, wing on two struts, twin exhausts.
    this.mesh(new THREE.BoxGeometry(0.5, 0.05, 1.3), carbon, -2.1, 0.3, 0).rotation.z = 0.25;
    this.mesh(new THREE.BoxGeometry(0.05, 0.08, 1.46), this.brakeLight, -2.2, 0.8, 0);
    for (const s of [-1, 1]) {
      this.mesh(new THREE.BoxGeometry(0.06, 0.07, 0.3), this.brakeLight, -2.17, 0.76, s * 0.66);
      this.bar([-1.95, 0.86, s * 0.34], [-2.02, 1.12, s * 0.34], 0.045, carbon, this.wing);
      this.mesh(new THREE.BoxGeometry(0.22, 0.17, 0.025), carbon, -2.04, 1.15, s * 0.82, this.wing);                // endplates
      const pipe = this.mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.2, 18), chrome, -2.2, 0.38, s * 0.38);
      pipe.rotation.z = Math.PI / 2;
    }
    this.mesh(new THREE.BoxGeometry(0.34, 0.035, 1.64), carbon, -2.05, 1.14, 0, this.wing).rotation.z = 0.08;
    // Cars without the big wing get a small lip on the boot lid.
    const lip = this.mesh(new THREE.BoxGeometry(0.22, 0.035, 1.3), paint, -1.98, 0.93, 0); lip.rotation.z = 0.15; lip.visible = !this.kind.wing;
    // The tips of the exhausts glow when the driver lifts.
    this.flame = this.mesh(new THREE.ConeGeometry(0.1, 0.55, 10), new THREE.MeshBasicMaterial({ color: 0xff9a2e }), -2.52, 0.38, 0.38);
    this.flame.rotation.z = Math.PI / 2; this.flame.visible = false; this.flame.castShadow = false;
    this.flameT = 0;
    // Racing stripes down the middle for the liveries that have them.
    this.stripes = new THREE.Group();
    this.shell.add(this.stripes);
    this.mesh(loft([[2.1, 0.12, 0.575, 0.585, 0, 2], [1.2, 0.14, 0.725, 0.735, 0, 2], [0.88, 0.14, 0.775, 0.785, 0, 2]], 12), accent, 0, 0, 0, this.stripes);
    this.mesh(loft([[0.2, 0.14, 1.195, 1.205, 0, 2], [-0.6, 0.14, 1.22, 1.23, 0, 2], [-1.0, 0.14, 1.12, 1.13, 0, 2]], 12), accent, 0, 0, 0, this.stripes);
    this.mesh(loft([[-1.1, 0.14, 0.9, 0.91, 0, 2], [-1.9, 0.14, 0.92, 0.93, 0, 2], [-2.15, 0.14, 0.86, 0.87, 0, 2]], 12), accent, 0, 0, 0, this.stripes);
  }

  // The rear-engine sport: a classic coupe with its engine behind the back axle. Round lamps
  // stand on the front fenders above a low bonnet, the roof falls in one line to a ducktail,
  // and the rear fenders swell out over the wide tyres.
  buildRearEngine() {
    const { paint, carbon, chrome } = this;
    const metal = new THREE.MeshStandardMaterial({ color: 0xa9adb3, metalness: 1, roughness: 0.42 });
    const amber = new THREE.MeshStandardMaterial({ color: 0xff9a1f, emissive: 0xff7a00, emissiveIntensity: 0.7, roughness: 0.35 });
    const well = new THREE.MeshStandardMaterial({ color: 0x040405, roughness: 0.95, side: THREE.BackSide });
    const sc = new Sculpt(), PI = Math.PI;
    const B = (x, t) => ring(reBody(x), t), C = (x, t) => ring(reCabin(x), t);
    const flip = (p, s) => { p[2] *= s; return p; };

    // The skin, nose to tail, closed to a point at both ends. The wheel arches are holes in it.
    const xs = [];
    for (let k = 0; k < RE_BODY_ROWS.length - 1; k++) {
      const a = RE_BODY_ROWS[k][0], b = RE_BODY_ROWS[k + 1][0], n = Math.ceil((a - b) / 0.035);
      for (let i = 0; i < n; i++) xs.push(mix(a, b, i / n));
    }
    xs.push(RE_BODY_ROWS[RE_BODY_ROWS.length - 1][0]);
    const arches = [this.front, this.rear].map((w, i) => ({ x: w.x, y: w.r, cut: w.r + 0.06, r: w.r, inner: i ? 0.52 : 0.55 }));
    const AROUND = 64, rows = xs.map(x => reBody(x));
    sc.grid(xs.length + 2, AROUND, (i, j) => {
      if (i === 0 || i === xs.length + 1) { const s = rows[i ? xs.length - 1 : 0]; return [s.x, (s.yb + s.yt) / 2, 0]; }
      const p = ring(rows[i - 1], -PI + (j / AROUND) * 2 * PI);
      for (const a of arches) {                  // pull the points next to an arch onto its edge
        const dist = Math.hypot(p[0] - a.x, p[1] - a.y);
        if (Math.abs(p[2]) > a.inner && Math.abs(dist - a.cut) < 0.017) { p[0] = a.x + (p[0] - a.x) * a.cut / dist; p[1] = a.y + (p[1] - a.y) * a.cut / dist; }
      }
      return p;
    }, (i, j, m) => {
      for (const a of arches) if (Math.abs(m[2]) > a.inner && Math.hypot(m[0] - a.x, m[1] - a.y) < a.cut) return null;
      const t = -PI + ((j + 0.5) / AROUND) * 2 * PI;
      return t > -PI + 0.7 && t < -0.7 ? "carbon" : "paint";   // the underside is left dark
    }, true);

    for (const s of [-1, 1]) {
      for (const a of arches) {
        // The flare: a rolled lip that follows the arch and stands proud of the fender.
        const lip = [[0.04, -0.014], [0.032, 0.008], [0.012, 0.019], [-0.008, 0.019], [-0.018, 0.008], [-0.018, -0.1]];
        sc.grid(41, lip.length, (i, j) => {
          const th = mix(-0.36, PI + 0.36, i / 40), r0 = a.r + 0.05, [dr, dz] = lip[j], r = r0 + dr, rz = r0 + Math.max(dr, 0);
          const z = sideZ(reBody(a.x + rz * Math.cos(th)), a.y + rz * Math.sin(th));
          return [a.x + r * Math.cos(th), a.y + r * Math.sin(th), s * (z + dz)];
        }, "paint");
        // The dark of the wheel well behind it.
        const len = sideZ(reBody(a.x), a.y + a.cut) - 0.02 - (a.inner - 0.06);
        const liner = this.mesh(new THREE.CylinderGeometry(a.cut, a.cut, len, 30, 1, false, 1.05, 2 * PI - 2.1), well, a.x, a.y, s * (a.inner - 0.06 + len / 2));
        liner.rotation.x = PI / 2; liner.castShadow = false;
      }
    }

    // The cabin: one shell from the windscreen to the fastback, with the glass laid on it.
    const cx = [];
    for (let x = 1.08; x > -2.201; x -= 0.05) cx.push(x);
    const foot = cx.map(x => sideAt(reCabin(x), 0.80));   // its lower edge stays inside the body, above the wheel wells
    sc.grid(cx.length, 45, (i, j) => C(cx[i], mix(foot[i], PI - foot[i], j / 44)), "paint");
    const BELT = 0.875;
    sc.lay((u, v) => C(mix(1.0, 0.44, u), mix(0.93, PI - 0.93, v)), 12, 21, "glass", 0.005);           // windscreen
    sc.lay((u, v) => C(mix(-0.62, -1.44, u), mix(0.92 + 0.05 * u, PI - 0.92 - 0.05 * u, v)), 14, 19, "glass", 0.005); // rear window
    for (const s of [-1, 1]) {
      const side = (x, v, top = 0.80) => {       // the side glass runs from the belt up to the roof rail
        const sec = reCabin(x), t0 = sideAt(sec, BELT), t1 = Math.max(t0, mix(t0, top, 1 - ease(-0.5, -1.24, x)));
        return flip(ring(sec, mix(t0, t1, v)), s);
      };
      sc.lay((u, v) => side(mix(0.88, -1.24, u), v), 44, 7, "glass", 0.005);
      sc.lay((u, v) => side(mix(-0.335, -0.395, u), v, 0.84), 2, 7, "carbon", 0.009);                   // the pillar behind the door
      sc.lay((u, v) => side(mix(0.88, -1.26, u), mix(-0.14, 0.0, v)), 44, 2, "metal", 0.007);            // a bright strip along the belt
    }

    // The engine lid under the rear window: a dark grille with slats across it.
    sc.lay((u, v) => C(mix(-1.52, -1.82, u), mix(PI / 2 - 0.5, PI / 2 + 0.5, v)), 6, 13, "carbon", 0.003);
    for (let k = 0; k < 7; k++) {
      const x0 = -1.532 - k * 0.041;
      sc.lay((u, v) => C(x0 - 0.03 * u, mix(PI / 2 - 0.48, PI / 2 + 0.48, v)), 2, 13, "paint", u => 0.003 + 0.013 * u);
    }

    // The ducktail: the tail of the lid kicks up into a lip that dies away into the fenders.
    const deck = (x, z) => {
      const xc = Math.max(x, -2.06), b = reBody(xc), c = reCabin(xc), az = Math.abs(z);
      return Math.max(ring(b, topAt(b, az))[1], az < c.w ? ring(c, topAt(c, az))[1] : 0);
    };
    const TAIL = 0.74, tailRise = z => 0.095 * (1 - Math.pow(Math.abs(z) / TAIL, 3));
    const tailTip = z => -2.19 + 0.16 * Math.pow(Math.abs(z) / TAIL, 2.5);
    const tailTop = (u, z) => { const x = mix(-1.78, tailTip(z), u); return [x, deck(x, z) - 0.012 + tailRise(z) * Math.pow(u, 1.8), z]; };
    sc.grid(9, 41, (i, j) => tailTop(i / 8, mix(-TAIL, TAIL, j / 40)), "paint");
    sc.grid(2, 41, (i, j) => { const p = tailTop(1, mix(-TAIL, TAIL, j / 40)); return i ? [p[0] + 0.05, p[1] - tailRise(p[2]) - 0.04, p[2]] : p; }, "paint");

    // Where the nose and the tail are at a given height and distance from the middle.
    const end = (y, z, front) => {
      let lo = front ? 1.7 : -2.282, hi = front ? 2.182 : -1.7;
      for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if ((sideZ(reBody(m), y) > Math.abs(z)) === front) lo = m; else hi = m; }
      return [front ? lo : hi, y, z];
    };
    const band = (front, y0, y1, z0, z1) => (u, v) => end(mix(y0, y1, v), mix(z0, z1, u), front);

    // The nose: a slim intake with two bright slats, turn signals, a lip under the bumper.
    sc.lay(band(true, 0.325, 0.42, -0.60, 0.60), 33, 4, "carbon", 0.003, 0.03);
    for (const y of [0.354, 0.386]) sc.lay(band(true, y, y + 0.009, -0.54, 0.54), 33, 2, "metal", 0.008, 0.03);
    for (const s of [-1, 1]) sc.lay(band(true, 0.47, 0.495, s * 0.42, s * 0.76), 12, 2, "amber", 0.004, 0.03);
    sc.grid(49, 5, (i, j) => {
      const z = mix(-0.88, 0.88, i / 48), x = end(0.245, z, true)[0], [dx, y] = [[-0.03, 0.245], [0.002, 0.212], [0.016, 0.196], [0.016, 0.186], [-0.08, 0.186]][j];
      return [x + dx, y, z];
    }, "carbon");

    // The lamps: an oval lens in a bright rim, leaning back on the front of each fender.
    for (const s of [-1, 1]) {
      const pod = new THREE.Group();
      pod.position.set(1.95, 0.69, s * 0.665); pod.rotation.z = 0.9;
      this.shell.add(pod);
      this.mesh(new THREE.SphereGeometry(1, 28, 16), paint, -0.12, 0, 0, pod).scale.set(0.17, 0.142, 0.128);
      this.mesh(new THREE.SphereGeometry(1, 28, 14), chrome, 0.02, 0, 0, pod).scale.set(0.036, 0.126, 0.112);
      this.mesh(new THREE.SphereGeometry(1, 24, 12), this.headLamp, 0.034, 0, 0, pod).scale.set(0.03, 0.082, 0.073);
      for (const [r, tube, mat, x] of [[1, 0.1, chrome, 0.03], [0.68, 0.05, carbon, 0.044]]) {
        const rim = this.mesh(new THREE.TorusGeometry(r, tube, 8, 36), mat, x, 0, 0, pod);
        rim.rotation.y = PI / 2; rim.scale.set(0.116, 0.13, 0.104);
      }
    }

    // The sides: door lines, handles, mirrors and a bare metal sill.
    for (const s of [-1, 1]) {
      const onSide = (x, t) => flip(B(x, t), s);
      for (const x0 of [0.80, -0.36]) {
        sc.lay((u, v) => { const x = x0 + (v - 0.5) * 0.009, sec = reBody(x); return flip(ring(sec, mix(-0.52, topAt(sec, 0.815), u)), s); }, 16, 2, "carbon", 0.002);
      }
      sc.lay((u, v) => onSide(mix(0.80, -0.36, u), mix(-0.526, -0.512, v)), 20, 2, "carbon", 0.002);
      sc.lay((u, v) => onSide(mix(0.86, -0.90, u), mix(-0.67, -0.585, v)), 30, 3, "metal", 0.005);
      const hy = 0.745, hz = sideZ(reBody(-0.2), hy);
      this.mesh(new THREE.BoxGeometry(0.15, 0.024, 0.022), chrome, -0.2, hy, s * (hz + 0.006));
      this.mesh(new THREE.SphereGeometry(1, 18, 12), paint, 0.63, 0.915, s * 0.925).scale.set(0.08, 0.05, 0.078);
      this.mesh(new THREE.SphereGeometry(1, 14, 10), chrome, 0.588, 0.915, s * 0.925).scale.set(0.045, 0.04, 0.066);
      this.bar([0.65, 0.865, s * 0.79], [0.635, 0.905, s * 0.88], 0.032, carbon);
    }
    // The bonnet's shut line.
    for (const s of [-1, 1]) sc.lay((u, v) => { const x = mix(2.02, 1.0, u), sec = reBody(x); return flip(ring(sec, topAt(sec, 0.52 + (v - 0.5) * 0.008)), s); }, 24, 2, "carbon", 0.002);
    sc.lay((u, v) => { const x = 2.02 + (u - 0.5) * 0.008, sec = reBody(x); return ring(sec, mix(topAt(sec, 0.52), PI - topAt(sec, 0.52), v)); }, 2, 20, "carbon", 0.002);

    // The tail: a light bar from fender to fender with a round lamp at each end, a recess for
    // the plate, a dark valance and the two exhaust tips.
    sc.lay(band(false, 0.60, 0.676, -0.86, 0.86), 49, 3, "carbon", 0.003, 0.03);
    sc.lay(band(false, 0.622, 0.654, -0.84, 0.84), 49, 2, "brake", 0.007, 0.03);
    sc.lay(band(false, 0.455, 0.57, -0.27, 0.27), 13, 5, "carbon", 0.003, 0.03);
    sc.lay(band(false, 0.47, 0.555, -0.25, 0.25), 13, 5, "metal", 0.006, 0.03);
    for (const s of [-1, 1]) {
      const p = end(0.638, s * 0.70, false), q = end(0.638, s * 0.74, false);
      const out = new THREE.Vector3(q[2] - p[2], 0, p[0] - q[0]).multiplyScalar(-s).normalize();
      const lamp = this.mesh(new THREE.SphereGeometry(1, 20, 12), this.brakeLight, p[0], p[1], p[2]);
      lamp.scale.set(0.016, 0.058, 0.058); lamp.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), out);
      const bezel = this.mesh(new THREE.TorusGeometry(0.06, 0.008, 6, 28), chrome, p[0], p[1], p[2]);
      bezel.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), out);
      const pipe = this.mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.16, 20), chrome, -2.235, 0.345, s * 0.31);
      pipe.rotation.z = PI / 2;
      this.mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.164, 16), this.dash, -2.235, 0.345, s * 0.31).rotation.z = PI / 2;
    }
    this.flame = this.mesh(new THREE.ConeGeometry(0.1, 0.55, 10), new THREE.MeshBasicMaterial({ color: 0xff9a2e }), -2.58, 0.345, 0.31);
    this.flame.rotation.z = PI / 2; this.flame.visible = false; this.flame.castShadow = false;
    this.flameT = 0;

    // Twin racing stripes over the bonnet and the roof for the liveries that have them.
    this.stripes = new THREE.Group();
    this.shell.add(this.stripes);
    const st = new Sculpt();
    for (const s of [-1, 1]) {
      const stripe = (at, x0, x1) => st.lay((u, v) => { const sec = at(mix(x0, x1, u)); return flip(ring(sec, topAt(sec, mix(0.06, 0.2, v))), s); }, 24, 3, "accent", 0.003);
      stripe(reBody, 2.12, 1.0); stripe(reCabin, 0.42, -0.6);
    }
    const mats = { paint, carbon, glass: this.glass, metal, amber, brake: this.brakeLight, accent: this.accent };
    sc.meshes(mats, this.shell);
    st.meshes(mats, this.stripes);
  }

  // The inside, for the driver's-eye camera: dashboard and a steering wheel.
  buildCockpit() {
    this.mesh(new THREE.BoxGeometry(0.5, 0.1, 1.2), this.dash, 0.62, 0.76, 0, this.cockpit);
    const column = new THREE.Group();           // sets the angle of the wheel
    column.position.set(0.66, 0.9, -0.34);
    column.rotation.z = 0.5;
    this.cockpit.add(column);
    this.steering = new THREE.Group();          // turns with the steering
    this.steering.rotation.y = Math.PI / 2;
    column.add(this.steering);
    this.mesh(new THREE.TorusGeometry(0.14, 0.016, 10, 30), this.dash, 0, 0, 0, this.steering).castShadow = false;
    this.mesh(new THREE.BoxGeometry(0.22, 0.016, 0.016), this.dash, 0, 0, 0, this.steering).castShadow = false;
  }

  buildWheels() {
    for (const [spec, steer] of [[this.front, true], [this.rear, false]]) {
      for (const s of [-1, 1]) this.wheel(spec, s, steer);
    }
  }

  wheel(spec, side, steers) {
    const face = this.faceTex || (this.faceTex = wheelFace(this.kind.caliper || "#d6252b", this.kind.spokes || 10, this.kind.spokes === 5 ? 2.1 : 1));
    const group = new THREE.Group();            // steers
    group.position.set(spec.x, spec.r, side * spec.z);
    const spin = new THREE.Group();              // spins
    group.add(spin);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(spec.r, spec.r, spec.w, 40), [
      new THREE.MeshStandardMaterial({ color: 0x101011, roughness: 0.92 }),
      new THREE.MeshStandardMaterial({ map: face, roughness: 0.55, metalness: 0.45 }),
      new THREE.MeshStandardMaterial({ map: face, roughness: 0.55, metalness: 0.45 }),
    ]);
    m.rotation.x = Math.PI / 2; m.castShadow = true;
    spin.add(m);
    this.body.parent.add(group); // wheels follow the root, not the rocking body
    this.wheels.push({ group, spin, steers, side, r: spec.r });
  }

  // The driver's-eye camera sits inside the car: show only the dashboard and wheel, so
  // pillars, mirrors and the roof do not fill the screen.
  setCockpit(on) {
    this.shell.visible = !on; this.cockpit.visible = on;
    for (const w of this.wheels) w.group.visible = !on;
  }

  setLivery(i) {
    const l = LIVERIES[((i % LIVERIES.length) + LIVERIES.length) % LIVERIES.length];
    this.paint.color.setHex(l.body); this.accent.color.setHex(l.accent);
    this.stripes.visible = l.stripe;
    this.livery = i;
  }

  // Poses the car from a simulation view.
  update(view, dt) {
    const c = view;
    this.root.rotation.y = c.heading;
    this.body.rotation.z = THREE.MathUtils.clamp(c.accX * 0.0045, -0.05, 0.04);
    this.body.rotation.x = THREE.MathUtils.clamp(c.accY * 0.0042, -0.07, 0.07);
    this.body.position.y = 0.025 * Math.sin(performance.now() / 45) * Math.min(c.surface, 2) * Math.min(c.speed / 60, 1);
    for (const w of this.wheels) {
      w.spin.rotation.z -= (c.vx / w.r) * dt;
      w.group.rotation.y = w.steers ? c.delta : 0;
    }
    this.steering.rotation.z = -c.delta * 7;
    const braking = c.brake > 0.05;
    this.brakeLight.emissiveIntensity = braking ? 3.2 : 0.35;
    this.brakeLight.color.setHex(braking ? 0xff1a1a : 0x300000);
  }
}
