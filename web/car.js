// The car: a modern mid-engined sports coupe built in code. The body is a few
// lofted shapes with a clear-coated metallic paint, tinted glass, LED head and
// tail lights, a rear wing, twin exhausts and alloy wheels with brake discs and
// calipers behind the spokes. Reflections come from the sky panorama.
// Three cars have sculpted bodies of their own (see Sculpt): the rear-engine sport, the
// electric sedan and the electric GT.
import * as THREE from "./vendor/three.min.js";

export const LIVERIES = [
  { name: "Rosso", body: 0xa80d16, accent: 0x15171a, stripe: false },
  { name: "Silver", body: 0xaeb4bd, accent: 0x15171a, stripe: false },
  { name: "Midnight blue", body: 0x0d2350, accent: 0xe9edf4, stripe: true },
  { name: "Papaya", body: 0xf06a00, accent: 0x15171a, stripe: true },
  { name: "British green", body: 0x0b4331, accent: 0xd9c27a, stripe: false },
  { name: "Pearl white", body: 0xe9ebee, accent: 0xc9141c, stripe: true },
  { name: "Rally blue", body: 0x1f56d6, accent: 0xffd21a, stripe: true },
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

// The two electric four-doors. Body rows as for the rear-engine sport; cabin rows are x, half
// width at the waist, the roof and how square it is. The rest says where things go: the ends
// of the body, the windscreen, glass roof and rear window (from, to, how far round the roof
// they reach), the side glass (from, to, where it starts to taper, how far up it goes), the
// pillar between the doors, the door edges, the bonnet's shut line and the lip on the tail.
const SALOONS = {
  // The electric sedan: a big liftback with a blunt smooth nose and one long fall of roof and
  // glass to a high tail.
  sedan: {
    rows: [
      [2.41, 0.15, 0.33, 0.45, 0.53, 2.6, 2.8, 0], [2.405, 0.36, 0.285, 0.45, 0.585, 2.7, 3, 0],
      [2.395, 0.54, 0.25, 0.45, 0.625, 2.8, 3.2, 0], [2.375, 0.68, 0.225, 0.45, 0.665, 3.0, 3.4, 0],
      [2.33, 0.80, 0.205, 0.45, 0.71, 3.4, 3.6, 0], [2.23, 0.89, 0.185, 0.46, 0.76, 4.0, 4, 0.005],
      [2.08, 0.935, 0.17, 0.47, 0.805, 4.6, 4.5, 0.015], [1.85, 0.96, 0.16, 0.48, 0.845, 5.2, 5, 0.02],
      [1.48, 0.97, 0.155, 0.49, 0.885, 5.6, 5, 0.02], [1.10, 0.965, 0.155, 0.50, 0.92, 5.6, 5, 0.012],
      [0.70, 0.96, 0.155, 0.52, 0.96, 5, 5, 0], [-0.30, 0.96, 0.155, 0.54, 1.0, 5, 5, 0],
      [-0.95, 0.965, 0.16, 0.56, 1.01, 5, 5, 0], [-1.48, 0.975, 0.17, 0.58, 1.02, 5, 5, 0],
      [-1.95, 0.96, 0.185, 0.60, 1.02, 4.6, 4.5, 0], [-2.25, 0.915, 0.21, 0.62, 1.01, 3.8, 4, 0],
      [-2.42, 0.84, 0.24, 0.62, 0.98, 3.2, 3.6, 0], [-2.50, 0.70, 0.27, 0.62, 0.94, 3, 3.4, 0],
      [-2.535, 0.52, 0.30, 0.62, 0.91, 3, 3.2, 0], [-2.555, 0.32, 0.34, 0.62, 0.87, 2.8, 3, 0],
      [-2.565, 0.13, 0.42, 0.62, 0.77, 2.6, 2.8, 0],
    ],
    cabin: [
      [1.24, 0.80, 0.875, 3.4], [1.05, 0.84, 0.99, 3.4], [0.80, 0.86, 1.13, 3.4], [0.55, 0.87, 1.26, 3.4], [0.30, 0.87, 1.36, 3.4],
      [0.05, 0.87, 1.415, 3.4], [-0.25, 0.87, 1.435, 3.4], [-0.60, 0.865, 1.42, 3.4], [-1.0, 0.855, 1.37, 3.4], [-1.4, 0.835, 1.285, 3.4],
      [-1.8, 0.80, 1.185, 3.4], [-2.1, 0.76, 1.10, 3.4], [-2.3, 0.71, 1.03, 3.4], [-2.42, 0.66, 0.96, 3.4],
    ],
    z1: 0.45, z2: 0.75, flare: 0.25,
    screen: [1.16, 0.36, 0.93], roof: [0.30, -0.74, 1.0], back: [-0.80, -2.02, 0.95],
    glass: [0.98, -1.66, -0.95, 0.80], pillar: -0.16, doors: [0.92, -0.16, -0.96], mirror: 0.84,
    bonnet: [2.12, 0.64], lip: { from: -2.2, tip: -2.5, hold: -2.38, sweep: 0.14, rise: 0.035, half: 0.8 },
  },
  // The electric GT: lower in the nose, with fenders that stand above a long bonnet, and a
  // coupe's roof that ends on a short boot lid.
  gt: {
    rows: [
      [2.34, 0.12, 0.31, 0.41, 0.49, 2.6, 2.8, 0], [2.335, 0.30, 0.27, 0.41, 0.53, 2.7, 3, 0],
      [2.325, 0.47, 0.24, 0.41, 0.565, 2.8, 3.2, 0], [2.30, 0.62, 0.215, 0.41, 0.60, 3.0, 3.4, 0],
      [2.25, 0.75, 0.195, 0.42, 0.65, 3.4, 3.6, 0.01], [2.15, 0.85, 0.18, 0.43, 0.705, 4.0, 4, 0.03],
      [2.0, 0.905, 0.17, 0.44, 0.755, 4.6, 4.5, 0.045], [1.78, 0.935, 0.16, 0.45, 0.80, 5.2, 5, 0.05],
      [1.42, 0.95, 0.155, 0.47, 0.85, 5.6, 5, 0.05], [1.10, 0.945, 0.155, 0.49, 0.895, 5.6, 5, 0.03],
      [0.70, 0.94, 0.155, 0.51, 0.95, 5, 5, 0], [-0.30, 0.94, 0.155, 0.53, 0.99, 5, 5, 0],
      [-0.95, 0.95, 0.16, 0.55, 1.01, 5, 5, 0], [-1.48, 0.96, 0.17, 0.57, 1.03, 5, 5, 0],
      [-1.9, 0.945, 0.185, 0.59, 1.035, 4.6, 4.5, 0], [-2.16, 0.90, 0.21, 0.60, 1.03, 3.8, 4, 0],
      [-2.32, 0.83, 0.24, 0.60, 1.0, 3.2, 3.6, 0], [-2.40, 0.70, 0.27, 0.60, 0.96, 3, 3.4, 0],
      [-2.435, 0.52, 0.30, 0.60, 0.93, 3, 3.2, 0], [-2.452, 0.32, 0.34, 0.60, 0.89, 2.8, 3, 0],
      [-2.46, 0.13, 0.42, 0.60, 0.78, 2.6, 2.8, 0],
    ],
    cabin: [
      [1.14, 0.78, 0.835, 3.2], [0.96, 0.82, 0.955, 3.2], [0.70, 0.845, 1.11, 3.2], [0.45, 0.85, 1.25, 3.2], [0.20, 0.85, 1.36, 3.2],
      [-0.05, 0.85, 1.425, 3.2], [-0.30, 0.85, 1.445, 3.2], [-0.65, 0.845, 1.425, 3.2], [-1.05, 0.83, 1.36, 3.2], [-1.45, 0.80, 1.25, 3.2],
      [-1.75, 0.765, 1.14, 3.2], [-1.98, 0.73, 1.05, 3.2], [-2.14, 0.69, 0.98, 3.2],
    ],
    z1: 0.40, z2: 0.64, flare: 0.35,
    screen: [1.06, 0.28, 0.93], roof: [0.22, -0.82, 1.02], back: [-0.88, -1.9, 0.97],
    glass: [0.90, -1.58, -0.75, 0.82], pillar: -0.18, doors: [0.86, -0.18, -0.96], mirror: 0.76,
    bonnet: [2.05, 0.58], lip: { from: -2.1, tip: -2.4, hold: -2.27, sweep: 0.12, rise: 0.05, half: 0.8 },
  },
};
for (const S of Object.values(SALOONS)) {
  const body = sections(["w", "yb", "yc", "yt", "nt", "nb", "d"], S.rows), cabin = sections(["w", "yt", "nt"], S.cabin);
  S.body = x => { const s = body(x); s.z1 = S.z1; s.z2 = S.z2; return s; };
  S.cabinAt = x => { const s = cabin(x); s.yc = 0.76; s.yb = 0.46; s.nb = 2; s.d = 0; return s; };
  S.nose = S.rows[0][0]; S.tail = S.rows[S.rows.length - 1][0];
}

// A wheel seen from the side: the rim and its spokes, drawn on a clear background so that
// the brake disc and the caliper behind show through the gaps. Three designs: plain spokes,
// a flat aero cover with slots, and five twin spokes.
function wheelFace(style = "spoke", spokes = 10, wide = 1) {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d"), m = 256, TAU = Math.PI * 2;
  const disc = (r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(m, m, r, 0, TAU); g.fill(); };
  const ringOf = (r, width, stroke) => { g.strokeStyle = stroke; g.lineWidth = width; g.beginPath(); g.arc(m, m, r, 0, TAU); g.stroke(); };
  const silver = (y0, y1, a = "#e6e9ed", b = "#8a8f97") => { const grad = g.createLinearGradient(0, y0, 0, y1); grad.addColorStop(0, a); grad.addColorStop(1, b); return grad; };
  const bar = (angle, r0, r1, w0, w1, fill) => {
    g.save(); g.translate(m, m); g.rotate(angle);
    g.fillStyle = fill; g.beginPath(); g.moveTo(r0, -w0); g.lineTo(r1, -w1); g.lineTo(r1, w1); g.lineTo(r0, w0); g.closePath(); g.fill();
    g.restore();
  };
  if (style === "aero") {
    // A nearly closed cover: a gunmetal dish with five swept slots near the rim.
    disc(238, "#7d838b");
    ringOf(236, 12, "#aab0b8"); ringOf(226, 3, "#1c1e21");
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      bar(a + 0.33, 60, 222, 3, 3, "#4a4f56");              // the seam between two petals
      g.save(); g.translate(m, m); g.rotate(a);
      g.globalCompositeOperation = "destination-out";       // the slot is a hole in the cover
      g.beginPath(); g.arc(0, 0, 206, -0.30, 0.20); g.arc(0, 0, 128, 0.04, -0.20, true); g.closePath(); g.fill();
      g.restore();
      g.save(); g.translate(m, m); g.rotate(a);
      g.strokeStyle = "#a9afb7"; g.lineWidth = 4;
      g.beginPath(); g.arc(0, 0, 210, -0.33, 0.22); g.stroke();
      g.restore();
    }
    disc(58, "#5d636b"); ringOf(58, 4, "#a9afb7"); disc(20, "#30343a");
  } else {
    ringOf(238, 20, "#c9cdd4"); ringOf(249, 3, "#2a2c30"); ringOf(227, 3, "#6f757d");
    if (style === "twin") {
      // Five pairs of slim spokes, bright on the face and dark down the sides.
      for (let i = 0; i < 5; i++) {
        for (const d of [-0.2, 0.2]) {
          const a = (i / 5) * TAU + d;
          bar(a - d * 0.55, 40, 230, 15, 11, "#1b1d20");
          bar(a - d * 0.55, 40, 230, 9, 6.5, silver(-10, 10));
        }
      }
      disc(50, "#1b1d20"); disc(42, "#c4c8ce"); disc(18, "#2a2d31");
    } else {
      for (let i = 0; i < spokes; i++) bar((i / spokes) * TAU, 30, 230, 15 * wide, 24 * wide, silver(-20, 20));
      disc(46, "#cfd3d9"); disc(25, "#262a2f"); disc(9, "#c9cdd4");
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// The rubber: one strip of sidewall, tread and sidewall again, repeated round the tyre. The
// tread has four grooves and slanted cuts, the sidewalls a few raised rings and ribs.
function tyreSkin() {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#151516"; g.fillRect(0, 0, 128, 256);
  for (const [y0, y1] of [[0, 70], [186, 256]]) {              // the sidewalls
    g.fillStyle = "#1b1b1d"; g.fillRect(0, y0, 128, y1 - y0);
    g.fillStyle = "#262628";
    for (const y of [y0 + 10, y0 + 14, y1 - 22]) g.fillRect(0, y, 128, 2);
    g.fillStyle = "#2c2c2f";
    for (let x = 0; x < 128; x += 16) g.fillRect(x, y0 + 30, 9, 12);
  }
  g.fillStyle = "#1e1e20"; g.fillRect(0, 70, 128, 116);        // the tread
  g.fillStyle = "#070708";
  for (const y of [92, 116, 138, 162]) g.fillRect(0, y, 128, 5);
  g.strokeStyle = "#0b0b0c"; g.lineWidth = 3;
  for (let x = -16; x < 144; x += 21) {
    g.beginPath(); g.moveTo(x, 72); g.lineTo(x + 12, 92); g.stroke();
    g.beginPath(); g.moveTo(x + 12, 167); g.lineTo(x, 185); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.wrapS = THREE.RepeatWrapping; t.repeat.set(14, 1);
  return t;
}

// A soft dark patch for the road under the car.
function shadowBlob() {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 64;
  const g = c.getContext("2d");
  // Only the blurred shadow of the rectangle lands on the picture: the rectangle itself is off it.
  g.shadowColor = "#000"; g.shadowBlur = 14; g.shadowOffsetX = 400; g.fillStyle = "#000";
  g.fillRect(24 - 400, 18, 80, 28);
  return new THREE.CanvasTexture(c);
}

// A shape turned about the z axis from a profile of [radius, z] points, facing away from the
// left of the profile's direction of travel. u runs round it and v along the profile.
function turned(profile, seg = 44) {
  const pos = [], nor = [], uv = [], idx = [], n = profile.length, len = [0];
  for (let i = 1; i < n; i++) len.push(len[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
  for (let i = 0; i < n; i++) {
    const a = profile[Math.max(i - 1, 0)], b = profile[Math.min(i + 1, n - 1)];
    const dr = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dr, dz) || 1;
    for (let j = 0; j <= seg; j++) {
      const t = (j / seg) * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t);
      pos.push(profile[i][0] * cs, profile[i][0] * sn, profile[i][1]);
      nor.push(dz / l * cs, dz / l * sn, -dr / l);
      uv.push(j / seg, len[i] / len[n - 1]);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// A flat disc facing +z with a picture spread over it.
function discGeo(r, seg = 40) {
  const pos = [0, 0, 0], nor = [0, 0, 1], uv = [0.5, 0.5], idx = [];
  for (let j = 0; j <= seg; j++) {
    const t = (j / seg) * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t);
    pos.push(r * cs, r * sn, 0); nor.push(0, 0, 1); uv.push(0.5 + cs / 2, 0.5 + sn / 2);
    if (j) idx.push(0, j, j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// The cars in the menu share one body style, stretched to suit: a short, tall hatch, a long and
// heavy muscle car, a low and wide supercar. Wheels are placed to match, and only cars with a
// big wing carry one.
export const CAR_KINDS = {
  gt: { sx: 1, sy: 1, sz: 1, wing: true },
  hatch: { sx: 0.82, sy: 1.14, sz: 0.95, wing: false },
  muscle: { sx: 1.06, sy: 1.04, sz: 1.06, wing: false },
  // The two electric cars are four-door bodies of their own (buildSaloon), on long wheelbases.
  ev: {
    sx: 1, sy: 1, sz: 1, wing: false, body: "saloon", shape: "sedan", caliper: "#c8141c", wheel: "aero",
    front: { x: 1.48, r: 0.36, w: 0.28, z: 0.825 }, rear: { x: -1.48, r: 0.36, w: 0.30, z: 0.82 },
  },
  evgt: {
    sx: 1, sy: 1, sz: 1, wing: false, body: "saloon", shape: "gt", caliper: "#2f6fe0", wheel: "twin",
    front: { x: 1.42, r: 0.35, w: 0.265, z: 0.815 }, rear: { x: -1.48, r: 0.35, w: 0.285, z: 0.81 },
  },
  super: { sx: 1.0, sy: 0.88, sz: 1.06, wing: true },
  // The rally car: the hatch body on a raised suspension with bigger wheels, a roof scoop, a bar of
  // driving lamps on the nose and a coat of mud (buildRally).
  rally: {
    sx: 0.86, sy: 1.16, sz: 0.97, wing: true, rally: true, lift: 0.11, caliper: "#e0b21c", spokes: 6, wheel: "spoke",
    front: { x: 1.17, r: 0.385, w: 0.27, z: 0.79 }, rear: { x: -1.22, r: 0.385, w: 0.27, z: 0.79 },
  },
  // The rear-engine sport has a body of its own (buildRearEngine): a short nose, a long heavy
  // tail, and wider tyres at the back where the weight is.
  rear: {
    sx: 1, sy: 1, sz: 1, wing: false, body: "rearEngine", caliper: "#e0b21c", spokes: 5, wheel: "spoke",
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
    this.paint = new THREE.MeshPhysicalMaterial({ color: 0xa80d16, metalness: 0.6, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04 });
    this.accent = new THREE.MeshStandardMaterial({ color: 0x15171a, metalness: 0.3, roughness: 0.45 });
    this.carbon = new THREE.MeshStandardMaterial({ color: 0x0d0e10, metalness: 0.4, roughness: 0.38 });
    this.glass = new THREE.MeshPhysicalMaterial({ color: 0x070c12, metalness: 0.88, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.35 });
    this.dash = new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.9, metalness: 0 });
    this.chrome = new THREE.MeshStandardMaterial({ color: 0xb9bdc4, metalness: 1, roughness: 0.18 });
    this.headLamp = new THREE.MeshStandardMaterial({ color: 0xf2f6ff, emissive: 0xdfe9ff, emissiveIntensity: 0.9, roughness: 0.2 });
    this.brakeLight = new THREE.MeshStandardMaterial({ color: 0x300000, emissive: 0xff0a0a, emissiveIntensity: 0.25, roughness: 0.3 });
    this.wheels = [];
    if (k.body === "rearEngine") this.buildRearEngine(); else if (k.body === "saloon") this.buildSaloon(SALOONS[k.shape]); else this.build();
    if (k.rally) this.buildRally();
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

  // The extras of a rally car: a roof scoop, driving lamps on the nose, mud on the sills and
  // rear, and a raised ride.
  buildRally() {
    const { carbon, accent } = this;
    this.shell.position.y = this.kind.lift;
    const mud = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 1, metalness: 0 });
    this.mesh(new THREE.BoxGeometry(0.62, 0.07, 0.42), carbon, -0.05, 1.215, 0);
    this.mesh(new THREE.BoxGeometry(0.22, 0.1, 0.34), accent, 0.2, 1.235, 0);
    // A bar of four driving lamps on the bonnet.
    this.mesh(new THREE.BoxGeometry(0.07, 0.09, 1.04), carbon, 1.96, 0.6, 0);
    for (const z of [-0.39, -0.13, 0.13, 0.39]) {
      const lamp = this.mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 20), this.headLamp, 2.0, 0.64, z);
      lamp.rotation.z = Math.PI / 2;
      this.mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 20), carbon, 1.97, 0.64, z).rotation.z = Math.PI / 2;
    }
    // Mud: spray along the sills and over the tail and the lower doors.
    for (const s of [-1, 1]) {
      this.mesh(new THREE.BoxGeometry(2.4, 0.2, 0.04), mud, -0.05, 0.3, s * 0.935);
      this.mesh(new THREE.BoxGeometry(1.0, 0.16, 0.04), mud, -1.5, 0.52, s * 0.93);
    }
    this.mesh(new THREE.BoxGeometry(0.05, 0.26, 1.3), mud, -2.2, 0.42, 0);
    // Mud flaps behind the rear wheels.
    for (const s of [-1, 1]) this.mesh(new THREE.BoxGeometry(0.02, 0.2, 0.32), carbon, this.rear.x - this.rear.r - 0.12, 0.2, s * 0.79);
  }

  // The skin of a sculpted body, nose to tail, with the wheel arches cut out of it, a rolled
  // lip round each arch and the dark of the wheel well behind. Returns the arches.
  sculptSkin(sc, ROWS, body, well, inner, flare = 1, drop = 0.36, under = 0.7, gap = 1.05) {
    const PI = Math.PI;
    // The skin, nose to tail, closed to a point at both ends. The wheel arches are holes in it.
    const xs = [];
    for (let k = 0; k < ROWS.length - 1; k++) {
      const a = ROWS[k][0], b = ROWS[k + 1][0], n = Math.ceil((a - b) / 0.035);
      for (let i = 0; i < n; i++) xs.push(mix(a, b, i / n));
    }
    xs.push(ROWS[ROWS.length - 1][0]);
    const arches = [this.front, this.rear].map((w, i) => ({ x: w.x, y: w.r, cut: w.r + 0.06, r: w.r, inner: inner[i] }));
    const AROUND = 64, rows = xs.map(x => body(x));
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
      return t > -PI + under && t < -under ? "carbon" : "paint";   // the underside is left dark
    }, true);

    for (const s of [-1, 1]) {
      for (const a of arches) {
        // The flare: a rolled lip that follows the arch and stands proud of the fender.
        const lip = [[0.04, -0.014], [0.032, 0.008], [0.012, 0.019], [-0.008, 0.019], [-0.018, 0.008], [-0.018, -0.1]];
        sc.grid(41, lip.length, (i, j) => {
          const th = mix(-drop, PI + drop, i / 40), r0 = a.r + 0.05, dr = lip[j][0], r = r0 + dr, rz = r0 + Math.max(dr, 0);
          // How proud the lip stands, and its inner edge dies away at the two ends.
          const dz = lip[j][1] * (lip[j][1] > 0 ? flare : ease(0, 0.12, i / 40) * ease(1, 0.88, i / 40));
          const z = sideZ(body(a.x + rz * Math.cos(th)), a.y + rz * Math.sin(th));
          return [a.x + r * Math.cos(th), a.y + r * Math.sin(th), s * (z + dz)];
        }, "paint");
        // The dark of the wheel well behind it.
        const len = sideZ(body(a.x), a.y + a.cut) - 0.02 - (a.inner - 0.06);
        const liner = this.mesh(new THREE.CylinderGeometry(a.cut, a.cut, len, 30, 1, false, gap, 2 * PI - 2 * gap), well, a.x, a.y, s * (a.inner - 0.06 + len / 2));
        liner.rotation.x = PI / 2; liner.castShadow = false;
      }
    }
    return arches;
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

    this.sculptSkin(sc, RE_BODY_ROWS, reBody, well, [0.55, 0.52]);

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

  // The electric four-doors, drawn from a table in SALOONS. Both are smooth bodies with a
  // glass roof, flush handles, a light bar across the tail and a diffuser with no exhausts;
  // the sedan has a closed nose with slim lamps, the GT a light blade over split lamps.
  buildSaloon(S) {
    const { paint, carbon } = this, gt = S === SALOONS.gt;
    const metal = new THREE.MeshStandardMaterial({ color: 0xb4b8be, metalness: 1, roughness: 0.3 });
    const well = new THREE.MeshStandardMaterial({ color: 0x040405, roughness: 0.95, side: THREE.BackSide });
    const sc = new Sculpt(), PI = Math.PI, body = S.body, cabin = S.cabinAt;
    const C = (x, t) => ring(cabin(x), t);
    const flip = (p, s) => { p[2] *= s; return p; };
    const trim = gt ? "carbon" : "metal";

    this.sculptSkin(sc, S.rows, body, well, [0.55, 0.55], S.flare, 0.42, PI / 2, 1.25);   // painted all round: the sills are laid on

    // The cabin: one shell from the foot of the windscreen to the tail, with the glass laid on it.
    const cx = [], c0 = S.cabin[0][0], c1 = S.cabin[S.cabin.length - 1][0];
    for (let x = c0; x > c1 - 0.001; x -= 0.05) cx.push(Math.max(x, c1));
    const foot = cx.map(x => sideAt(cabin(x), 0.82));     // its lower edge stays inside the body
    sc.grid(cx.length, 45, (i, j) => C(cx[i], mix(foot[i], PI - foot[i], j / 44)), "paint");
    const over = ([x0, x1, a], nu, key = "glass", off = 0.005) => sc.lay((u, v) => C(mix(x0, x1, u), mix(a, PI - a, v)), nu, 21, key, off);
    over(S.screen, 14); over(S.roof, 16); over(S.back, 18);
    // Dark headers between the panes, so that the roof reads as one sweep of glass.
    over([S.screen[1] + 0.004, S.roof[0] - 0.004, S.roof[2]], 2, "carbon", 0.004);
    over([S.roof[1] + 0.004, S.back[0] - 0.004, S.roof[2]], 2, "carbon", 0.004);

    // The belt: the height at which the cabin comes out of the body.
    const seam = x => {
      const b = body(x), c = cabin(x);
      let lo = c.yc, hi = Math.min(b.yt, c.yt);
      for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (sideZ(b, m) > sideZ(c, m)) lo = m; else hi = m; }
      return lo;
    };
    const [g0, g1, taper, top] = S.glass;
    for (const s of [-1, 1]) {
      const side = (x, v) => {                   // the side glass runs from the belt up to the roof rail
        const sec = cabin(x), t0 = sideAt(sec, seam(x) + 0.028), t1 = Math.max(t0, mix(t0, top, 1 - ease(taper, g1, x)));
        return flip(ring(sec, mix(t0, t1, v)), s);
      };
      sc.lay((u, v) => side(mix(g0, g1, u), v), 54, 7, "glass", 0.005);
      sc.lay((u, v) => side(mix(S.pillar + 0.035, S.pillar - 0.035, u), v), 2, 7, "carbon", 0.009);   // the pillar between the doors
      sc.lay((u, v) => side(mix(g0, g1, u), mix(-0.09, 0.0, v)), 54, 2, trim, 0.007);                 // a strip along the belt
      sc.lay((u, v) => side(mix(g0 - 0.02, g1, u), mix(1.0, 1.07, v)), 54, 2, trim, 0.007);           // and one over the glass
    }

    // The lip on the tail: the lid kicks up at its edge and dies away into the fenders.
    const L = S.lip;
    const deck = (x, z) => {
      const xc = Math.max(x, L.hold), b = body(xc), c = cabin(xc), az = Math.abs(z);
      return Math.max(ring(b, topAt(b, az))[1], az < c.w && xc > c1 ? ring(c, topAt(c, az))[1] : 0);
    };
    const lipRise = z => L.rise * (1 - Math.pow(Math.abs(z) / L.half, 3));
    const lipTip = z => L.tip + L.sweep * Math.pow(Math.abs(z) / L.half, 2.5);
    const lipTop = (u, z) => { const x = mix(L.from, lipTip(z), u); return [x, deck(x, z) - 0.012 + lipRise(z) * Math.pow(u, 1.8), z]; };
    sc.grid(9, 41, (i, j) => lipTop(i / 8, mix(-L.half, L.half, j / 40)), "paint");
    sc.grid(2, 41, (i, j) => { const p = lipTop(1, mix(-L.half, L.half, j / 40)); return i ? [p[0] + 0.04, p[1] - lipRise(p[2]) - 0.03, p[2]] : p; }, "paint");

    // Where the nose and the tail are at a given height and distance from the middle.
    const inside = (sec, y, z) => (y > sec.yc ? z < sec.w && ring(sec, topAt(sec, z))[1] > y : sideZ(sec, y) > z);
    const end = (y, z, front) => {
      let lo = front ? S.nose - 0.9 : S.tail, hi = front ? S.nose : S.tail + 0.9;
      for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (inside(body(m), y, Math.abs(z)) === front) lo = m; else hi = m; }
      return [front ? lo : hi, y, z];
    };
    // A patch on the nose or the tail between two heights, which may change across the car.
    const at = (f, z) => (typeof f === "function" ? f(Math.abs(z)) : f);
    const patch = (front, y0, y1, z0, z1, key, off = 0.004) => sc.lay((u, v) => {
      const z = mix(z0, z1, u);
      return end(mix(at(y0, z), at(y1, z), v), z, front);
    }, Math.max(5, Math.ceil(Math.abs(z1 - z0) * 45)), 5, key, off, 0.03);

    // The nose.
    if (gt) {
      const hang = z => 0.085 * ease(0.46, 0.84, z);
      patch(true, 0.584, 0.626, -0.87, 0.87, "carbon");                 // a light blade from fender to fender
      patch(true, 0.598, 0.612, -0.85, 0.85, "head", 0.007);
      for (const s of [-1, 1]) {
        patch(true, z => 0.584 - hang(z), 0.59, s * 0.46, s * 0.87, "carbon");            // the lamps proper hang below its ends
        patch(true, z => 0.578 - hang(z) * 0.72, 0.572, s * 0.60, s * 0.84, "head", 0.007);
        patch(true, 0.26, z => 0.30 + 0.16 * ease(0.60, 0.84, z), s * 0.60, s * 0.85, "carbon"); // an air curtain at each corner
      }
      patch(true, 0.25, 0.385, -0.46, 0.46, "carbon");                   // the intake
      patch(true, 0.312, 0.324, -0.42, 0.42, "paint", 0.007);
    } else {
      const tilt = z => 0.022 * ease(0.47, 0.92, z);
      for (const s of [-1, 1]) {
        patch(true, z => 0.664 + tilt(z), z => 0.712 + tilt(z) * 1.3, s * 0.47, s * 0.92, "carbon");   // slim lamps high on the corners
        patch(true, z => 0.678 + tilt(z), z => 0.700 + tilt(z) * 1.3, s * 0.50, s * 0.90, "head", 0.007);
        patch(true, 0.285, z => 0.31 + 0.12 * ease(0.70, 0.87, z), s * 0.70, s * 0.875, "carbon");   // an air curtain at each corner
      }
      patch(true, 0.25, 0.33, -0.56, 0.56, "carbon");                    // no grille: only a slot low down
      patch(true, 0.287, 0.295, -0.52, 0.52, trim, 0.007);
    }
    sc.grid(49, 5, (i, j) => {                                           // the lip under the bumper
      const z = mix(-0.88, 0.88, i / 48), x = end(0.245, z, true)[0], [dx, y] = [[-0.03, 0.245], [0.002, 0.212], [0.016, 0.196], [0.016, 0.186], [-0.08, 0.186]][j];
      return [x + dx, y, z];
    }, "carbon");

    // The sides: door lines, flush handles that are no more than a groove, and mirrors.
    const flank = (x, y, s) => [x, y, s * sideZ(body(x), y)];
    for (const s of [-1, 1]) {
      sc.lay((u, v) => flank(mix(this.front.x - 0.47, this.rear.x + 0.47, u), mix(0.166, 0.252, v), s), 40, 4, "carbon", 0.004);   // the sill
      for (const x0 of S.doors) sc.lay((u, v) => flank(x0 + (v - 0.5) * 0.008, mix(0.27, seam(x0) - 0.005, u), s), 18, 2, "carbon", 0.002);
      sc.lay((u, v) => flank(mix(S.doors[0], S.doors[2], u), mix(0.266, 0.274, v), s), 24, 2, "carbon", 0.002);
      for (const x0 of [S.doors[1] + 0.16, S.doors[2] + 0.14]) {
        const y = seam(x0) - 0.1;
        sc.lay((u, v) => flank(mix(x0, x0 + 0.2, u), mix(y - 0.013, y + 0.013, v), s), 4, 2, "carbon", 0.002);
        sc.lay((u, v) => flank(mix(x0 + 0.006, x0 + 0.194, u), mix(y - 0.008, y + 0.008, v), s), 4, 2, gt ? "paint" : "metal", 0.004);
      }
      const mx = S.mirror, my = seam(mx) + 0.085, mz = sideZ(cabin(mx), my) + 0.125;
      this.mesh(new THREE.SphereGeometry(1, 18, 12), paint, mx, my, s * mz).scale.set(0.105, 0.04, 0.072);
      this.mesh(new THREE.SphereGeometry(1, 14, 10), this.glass, mx - 0.05, my, s * mz).scale.set(0.05, 0.031, 0.06);
      this.bar([mx + 0.03, my - 0.04, s * (mz - 0.16)], [mx + 0.01, my - 0.015, s * (mz - 0.04)], 0.03, carbon);
    }
    // The bonnet's shut line.
    const [bx, bz] = S.bonnet;
    for (const s of [-1, 1]) sc.lay((u, v) => { const x = mix(bx, S.screen[0] + 0.1, u), sec = body(x); return flip(ring(sec, topAt(sec, bz + (v - 0.5) * 0.008)), s); }, 26, 2, "carbon", 0.002);
    sc.lay((u, v) => { const x = bx + (u - 0.5) * 0.008, sec = body(x); return ring(sec, mix(topAt(sec, bz), PI - topAt(sec, bz), v)); }, 2, 24, "carbon", 0.002);

    // The tail: a light bar from side to side, a recess for the plate and a diffuser. No pipes.
    if (gt) {
      const hook = z => 0.075 * ease(0.60, 0.89, z);                     // the bar turns down at its ends
      patch(false, z => 0.878 - hook(z), 0.934, -0.89, 0.89, "carbon");
      patch(false, z => 0.897 - hook(z) * 0.85, 0.915, -0.87, 0.87, "brake", 0.007);
      for (const s of [-1, 1]) {
        patch(false, 0.36, z => 0.40 + 0.17 * ease(0.70, 0.86, z), s * 0.70, s * 0.865, "carbon");
        patch(false, 0.445, 0.46, s * 0.40, s * 0.66, "brake", 0.006);
      }
      patch(false, 0.56, 0.67, -0.26, 0.26, "carbon");
      patch(false, 0.30, 0.42, -0.68, 0.68, "carbon");
    } else {
      patch(false, 0.842, 0.906, -0.91, 0.91, "carbon");
      patch(false, 0.864, 0.884, -0.60, 0.60, "brake", 0.007);
      for (const s of [-1, 1]) {
        patch(false, 0.852, 0.896, s * 0.58, s * 0.895, "brake", 0.007);
        patch(false, 0.415, 0.432, s * 0.56, s * 0.8, "brake", 0.006);
      }
      patch(false, 0.906, 0.916, -0.5, 0.5, trim, 0.006);
      patch(false, 0.52, 0.63, -0.26, 0.26, "carbon");
      patch(false, 0.29, 0.39, -0.66, 0.66, "carbon");
    }
    for (let k = -3; k <= 3; k++) patch(false, gt ? 0.31 : 0.30, gt ? 0.41 : 0.38, k * 0.17 - 0.007, k * 0.17 + 0.007, "paint", 0.007);   // the diffuser's fins

    // Nothing burns in an electric car: the flame the game asks for is an empty place.
    this.flame = new THREE.Group();
    this.flame.visible = false;
    this.shell.add(this.flame);
    this.flameT = 0;

    // Twin stripes over the bonnet for the liveries that have them (the roof is glass).
    this.stripes = new THREE.Group();
    this.shell.add(this.stripes);
    const st = new Sculpt();
    for (const s of [-1, 1]) st.lay((u, v) => { const sec = body(mix(S.nose - 0.1, S.screen[0] + 0.12, u)); return flip(ring(sec, topAt(sec, mix(0.08, 0.24, v))), s); }, 26, 3, "accent", 0.003);
    const mats = { paint, carbon, glass: this.glass, metal, head: this.headLamp, brake: this.brakeLight, accent: this.accent };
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

  // The materials the four wheels share.
  wheelKit() {
    if (this.kit) return this.kit;
    const k = this.kind, style = k.wheel || "spoke";
    return this.kit = {
      tyre: new THREE.MeshStandardMaterial({ map: tyreSkin(), roughness: 0.9, metalness: 0 }),
      face: new THREE.MeshStandardMaterial({ map: wheelFace(style, k.spokes || 10, k.spokes === 5 ? 2.1 : 1), alphaTest: 0.5, roughness: style === "aero" ? 0.45 : 0.32, metalness: style === "aero" ? 0.45 : 0.7 }),
      barrel: new THREE.MeshStandardMaterial({ color: 0x24272b, roughness: 0.55, metalness: 0.7, side: THREE.BackSide }),
      disc: new THREE.MeshStandardMaterial({ color: 0x8d9299, roughness: 0.38, metalness: 0.95 }),
      hat: new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.6, metalness: 0.6 }),
      caliper: new THREE.MeshStandardMaterial({ color: new THREE.Color(k.caliper || "#d6252b"), roughness: 0.4, metalness: 0.3 }),
    };
  }

  // A wheel: a tyre with rounded shoulders, the rim's barrel, a brake disc that turns with it
  // and a caliper that does not, and the face of the rim in front of them.
  wheel(spec, side, steers) {
    const kit = this.wheelKit(), { r, w } = spec, rim = r * 0.735, h = w / 2, PI = Math.PI;
    const group = new THREE.Group();            // steers
    group.position.set(spec.x, r, side * spec.z);
    const spin = new THREE.Group();              // spins
    group.add(spin);
    const add = (geo, mat, parent, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.z = side * z; parent.add(m); return m; };
    const tyre = add(turned([
      [rim - 0.012, -h + 0.03], [rim, -h + 0.012], [rim + 0.02, -h + 0.002], [r - 0.045, -h], [r - 0.02, -h + 0.008], [r - 0.006, -h + 0.028], [r, -h + 0.06],
      [r, h - 0.06], [r - 0.006, h - 0.028], [r - 0.02, h - 0.008], [r - 0.045, h], [rim + 0.02, h - 0.002], [rim, h - 0.012], [rim - 0.012, h - 0.03],
    ]), kit.tyre, spin);
    tyre.castShadow = true;
    add(new THREE.CylinderGeometry(rim, rim, w - 0.04, 28, 1, true), kit.barrel, spin).rotation.x = PI / 2;
    add(new THREE.CylinderGeometry(rim * 0.8, rim * 0.8, 0.028, 32), kit.disc, spin, h - 0.085).rotation.x = PI / 2;
    add(new THREE.CylinderGeometry(rim * 0.42, rim * 0.42, 0.06, 20), kit.hat, spin, h - 0.07).rotation.x = PI / 2;
    add(discGeo(rim + 0.012), kit.face, spin, h - 0.016).rotation.y = side > 0 ? 0 : PI;
    add(discGeo(rim), kit.hat, spin, -h + 0.03).rotation.y = side > 0 ? PI : 0;   // the back of the wheel
    // The caliper grips the disc on the side away from the nose at the front, towards it at the back.
    const at = steers ? PI - 0.35 : 0.35, arc = 1.05;
    add(new THREE.TorusGeometry(rim * 0.66, rim * 0.14, 6, 10, arc), kit.caliper, group, h - 0.078).rotation.z = at - arc / 2;
    this.body.parent.add(group); // wheels follow the root, not the rocking body
    this.wheels.push({ group, spin, steers, side, r });
  }

  // A soft patch of shade on the road under the car, on top of the shadow the sun casts. It is
  // laid the first time the car is posed, so a ghost that is only placed has none.
  addShadow() {
    const k = this.kind, x0 = (this.rear.x - 0.95) * (k.body ? 1 : 0.9), x1 = (this.front.x + 0.95) * (k.body ? 1 : 0.9);
    const z1 = Math.max(this.front.z + this.front.w / 2, this.rear.z + this.rear.w / 2);
    const mat = new THREE.MeshBasicMaterial({ map: shadowBlob(), transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    // The picture has a soft margin round the dark patch: 20 of 128 points along and 16 of 64 across.
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry((x1 - x0 + 0.3) * 128 / 88, (2 * z1 + 0.3) * 64 / 32), mat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.set((x0 + x1) / 2, 0.012, 0);
    this.shadow.renderOrder = 1;
    this.root.add(this.shadow);
  }

  // The driver's-eye camera sits inside the car: show only the dashboard and wheel, so
  // pillars, mirrors and the roof do not fill the screen.
  setCockpit(on) {
    this.shell.visible = !on; this.cockpit.visible = on;
    for (const w of this.wheels) w.group.visible = !on;
    if (this.shadow) this.shadow.visible = !on;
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
    if (!this.shadow) this.addShadow();
    // The lamps burn brighter when the headlights are on (the game switches them for the night).
    this.headLamp.emissiveIntensity = this.lights && this.lights[0] && this.lights[0].intensity > 0 ? 2.8 : 0.9;
    const braking = c.brake > 0.05;
    this.brakeLight.emissiveIntensity = braking ? 3.2 : 0.35;
    this.brakeLight.color.setHex(braking ? 0xff1a1a : 0x300000);
  }
}
