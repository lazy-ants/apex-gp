// The car: a modern mid-engined sports coupe built in code. The body is a few
// lofted shapes with a clear-coated metallic paint, tinted glass, LED head and
// tail lights, a rear wing, twin exhausts and alloy wheels with brake discs and
// calipers behind the spokes. Reflections come from the sky panorama.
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

// A wheel seen from the side: tyre sidewall, alloy with ten spokes, and the slotted
// brake disc with its caliper showing between the spokes.
function wheelFace(caliper) {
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
    g.fillStyle = grad; g.beginPath(); g.moveTo(34, -15 + rot); g.lineTo(194, -24); g.lineTo(194, 24); g.lineTo(34, 15 - rot); g.closePath(); g.fill();
    g.restore();
  };
  for (let i = 0; i < 10; i++) spoke((i / 10) * Math.PI * 2, 0);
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
  super: { sx: 1.0, sy: 0.88, sz: 1.06, wing: true },
};

const FRONT = { x: 1.32, r: 0.35, w: 0.28, z: 0.82 };
const REAR = { x: -1.38, r: 0.36, w: 0.32, z: 0.82 };

export class CarModel {
  constructor(livery = 0, kind = "gt") {
    this.kindId = CAR_KINDS[kind] ? kind : "gt";
    const k = this.kind = CAR_KINDS[this.kindId];
    this.front = { ...FRONT, x: FRONT.x * k.sx, z: FRONT.z * k.sz };
    this.rear = { ...REAR, x: REAR.x * k.sx, z: REAR.z * k.sz };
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
    this.build();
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
    // The inside, for the driver's-eye camera: dashboard and a steering wheel.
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
    for (const [spec, steer] of [[this.front, true], [this.rear, false]]) {
      for (const s of [-1, 1]) this.wheel(spec, s, steer);
    }
  }

  wheel(spec, side, steers) {
    const face = this.faceTex || (this.faceTex = wheelFace("#d6252b"));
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
