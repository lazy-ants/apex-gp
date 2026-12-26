// The car, built from primitives: a tub with a tapered nose, side pods, an
// engine cover with a fin, a halo, front and rear wings (the rear flap opens for
// the drag reduction system), four wheels and the small details that sell it.
import * as THREE from "./vendor/three.min.js";

export const LIVERIES = [
  { name: "Signal red", body: 0xd8161e, accent: 0xf4f4f4, helmet: 0xffd60a },
  { name: "Silver and teal", body: 0xc9ced6, accent: 0x00b3a4, helmet: 0x00b3a4 },
  { name: "Night blue", body: 0x1b3a8f, accent: 0xffb000, helmet: 0xffb000 },
  { name: "Papaya", body: 0xff7a00, accent: 0x1c1c1c, helmet: 0xffffff },
  { name: "Racing green", body: 0x0b6b4a, accent: 0xd9c27a, helmet: 0xd9c27a },
];

function wheelFace(color) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#101010"; g.beginPath(); g.arc(128, 128, 128, 0, 7); g.fill();
  g.strokeStyle = color; g.lineWidth = 9; g.beginPath(); g.arc(128, 128, 112, 0, 7); g.stroke();
  g.fillStyle = "#2b2d32"; g.beginPath(); g.arc(128, 128, 88, 0, 7); g.fill();
  g.fillStyle = "#c8ccd3"; g.beginPath(); g.arc(128, 128, 74, 0, 7); g.fill();
  g.fillStyle = "#15171b";
  for (let i = 0; i < 10; i++) {
    g.save(); g.translate(128, 128); g.rotate((i / 10) * Math.PI * 2);
    g.beginPath(); g.moveTo(14, -10); g.lineTo(70, -18); g.lineTo(70, 18); g.lineTo(14, 10); g.closePath(); g.fill(); g.restore();
  }
  g.fillStyle = "#8b8f98"; g.beginPath(); g.arc(128, 128, 16, 0, 7); g.fill();
  g.fillStyle = "#e11"; g.beginPath(); g.arc(128, 128, 6, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}


// A smooth body made from cross sections along the car (front to back). Each
// section is a rounded box: x, half width, bottom, top, centre offset and how
// boxy it is (2 is an ellipse, 4 nearly a rectangle).
function loft(sections, around = 20) {
  const pos = [], idx = [];
  const rows = sections.length;
  for (const sct of sections) {
    const [x, w, yb, yt, cz = 0, n = 2.6] = sct;
    for (let a = 0; a < around; a++) {
      const t = (a / around) * Math.PI * 2;
      const c = Math.cos(t), sn = Math.sin(t);
      const px = Math.sign(c) * Math.pow(Math.abs(c), 2 / n), py = Math.sign(sn) * Math.pow(Math.abs(sn), 2 / n);
      pos.push(x, (yb + yt) / 2 + py * (yt - yb) / 2, cz + px * w);
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let a = 0; a < around; a++) {
      const a0 = r * around + a, a1 = r * around + (a + 1) % around, b0 = (r + 1) * around + a, b1 = (r + 1) * around + (a + 1) % around;
      idx.push(a0, a1, b0, a1, b1, b0);
    }
  }
  // End caps.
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

export class CarModel {
  constructor(livery = 0) {
    this.root = new THREE.Group();   // placed on the ground, turned to the heading
    this.body = new THREE.Group();   // pitches and rolls on its springs
    this.root.add(this.body);
    this.paint = new THREE.MeshPhysicalMaterial({ color: 0xd8161e, roughness: 0.28, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 });
    this.accent = new THREE.MeshPhysicalMaterial({ color: 0xf4f4f4, roughness: 0.3, metalness: 0.2, clearcoat: 1 });
    this.carbon = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.42, metalness: 0.45 });
    this.helmetMat = new THREE.MeshPhysicalMaterial({ color: 0xffd60a, roughness: 0.25, clearcoat: 1 });
    this.brakeLight = new THREE.MeshBasicMaterial({ color: 0x4a0000 });
    this.wheels = [];
    this.build();
    this.setLivery(livery);
  }

  mesh(geo, mat, x = 0, y = 0, z = 0, parent = this.body) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  build() {
    const { paint, accent, carbon } = this;
    // Floor and diffuser.
    this.mesh(new THREE.BoxGeometry(4.5, 0.06, 1.55), carbon, -0.1, 0.1, 0);
    const diff = this.mesh(new THREE.BoxGeometry(0.9, 0.05, 1.3), carbon, -2.35, 0.2, 0); diff.rotation.z = 0.28;
    // The main body: nose, tub and engine cover as one smooth shape.
    this.mesh(loft([
      [2.95, 0.035, 0.14, 0.2, 0, 2.2], [2.55, 0.08, 0.14, 0.26, 0, 2.4], [1.9, 0.15, 0.15, 0.36, 0, 2.6],
      [1.2, 0.24, 0.16, 0.5, 0, 2.8], [0.6, 0.32, 0.17, 0.63, 0, 3.0], [0.0, 0.36, 0.18, 0.62, 0, 3.2],
      [-0.7, 0.34, 0.2, 0.7, 0, 3.0], [-1.4, 0.24, 0.22, 0.72, 0, 2.8], [-2.0, 0.14, 0.26, 0.64, 0, 2.5], [-2.55, 0.07, 0.34, 0.54, 0, 2.2],
    ]), paint);
    // Livery stripe along the nose and cover.
    this.mesh(loft([[2.6, 0.03, 0.255, 0.262, 0, 2], [1.9, 0.045, 0.355, 0.362, 0, 2], [1.2, 0.05, 0.495, 0.502, 0, 2], [0.6, 0.05, 0.625, 0.632, 0, 2]], 10), accent);
    this.mesh(loft([[-0.7, 0.05, 0.695, 0.703, 0, 2], [-1.4, 0.05, 0.715, 0.723, 0, 2], [-2.0, 0.04, 0.635, 0.643, 0, 2]], 10), accent);
    // Side pods: wide at the inlets, then pulled in tight round the gearbox.
    for (const s of [-1, 1]) {
      this.mesh(loft([
        [0.75, 0.1, 0.17, 0.42, s * 0.5, 2.6], [0.35, 0.2, 0.15, 0.5, s * 0.6, 3.0], [-0.4, 0.25, 0.15, 0.5, s * 0.62, 3.0],
        [-1.1, 0.2, 0.17, 0.44, s * 0.5, 2.8], [-1.8, 0.1, 0.2, 0.36, s * 0.32, 2.5], [-2.2, 0.05, 0.23, 0.3, s * 0.2, 2.2],
      ]), paint);
      const inlet = this.mesh(new THREE.BoxGeometry(0.05, 0.22, 0.32), carbon, 0.72, 0.3, s * 0.5);
      inlet.rotation.y = s * 0.1;
      this.mesh(new THREE.BoxGeometry(0.16, 0.025, 0.46), accent, 0.7, 0.43, s * 0.52);
      // Bargeboards in front of the sidepod.
      const barge = this.mesh(new THREE.BoxGeometry(0.5, 0.3, 0.02), carbon, 0.85, 0.27, s * 0.82); barge.rotation.y = s * 0.35;
    }
    // Airbox above the driver and the shark fin.
    this.mesh(loft([[0.0, 0.1, 0.58, 0.92, 0, 2.6], [-0.35, 0.12, 0.62, 0.98, 0, 2.6], [-0.7, 0.08, 0.66, 0.84, 0, 2.4]], 16), paint);
    this.mesh(new THREE.BoxGeometry(1.2, 0.3, 0.025), accent, -1.6, 0.85, 0);
    // Cockpit: helmet and halo.
    const helmet = this.mesh(new THREE.SphereGeometry(0.15, 20, 14), this.helmetMat, 0.28, 0.78, 0);
    const visor = this.mesh(new THREE.SphereGeometry(0.155, 20, 8, -0.3, 1.1, 1.25, 0.5), new THREE.MeshStandardMaterial({ color: 0x0a0d12, roughness: 0.1, metalness: 0.8 }), 0.28, 0.78, 0);
    visor.rotation.y = Math.PI / 2 - 0.6;
    const halo = this.mesh(new THREE.TorusGeometry(0.36, 0.022, 8, 28, Math.PI), carbon, 0.55, 0.76, 0);
    halo.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    halo.scale.set(1.05, 1.0, 1);
    const pillar = this.mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.55, 8), carbon, 0.98, 0.7, 0);
    pillar.rotation.z = 1.2;
    // Front wing: two planes and end plates.
    this.mesh(new THREE.BoxGeometry(0.62, 0.035, 2.1), carbon, 2.55, 0.1, 0);
    const flap = this.mesh(new THREE.BoxGeometry(0.34, 0.03, 2.0), paint, 2.4, 0.19, 0); flap.rotation.z = 0.14;
    const flap2 = this.mesh(new THREE.BoxGeometry(0.28, 0.03, 1.9), accent, 2.34, 0.28, 0); flap2.rotation.z = 0.22;
    for (const s of [-1, 1]) {
      this.mesh(new THREE.BoxGeometry(0.85, 0.3, 0.03), paint, 2.45, 0.2, s * 1.05);
      this.mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.25, 6), carbon, 2.3, 0.2, s * 0.15);
    }
    // Rear wing: the lower plane is fixed, the upper flap tilts open with DRS.
    this.mesh(new THREE.BoxGeometry(0.58, 0.04, 1.6), carbon, -2.55, 0.86, 0).rotation.z = 0.1;
    this.flapPivot = new THREE.Group();
    this.flapPivot.position.set(-2.38, 1.1, 0);
    this.body.add(this.flapPivot);
    const flapMesh = this.mesh(new THREE.BoxGeometry(0.34, 0.035, 1.6), paint, -0.18, 0, 0, this.flapPivot);
    flapMesh.rotation.z = 0.05;
    for (const s of [-1, 1]) {
      this.mesh(new THREE.BoxGeometry(0.7, 0.42, 0.03), paint, -2.5, 0.98, s * 0.82);
      this.mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 6), carbon, -2.3, 0.6, s * 0.1);
    }
    this.mesh(new THREE.BoxGeometry(0.4, 0.03, 1.3), carbon, -2.6, 0.38, 0);
    // Rear and rain light, and the exhaust where a flame can pop.
    this.mesh(new THREE.BoxGeometry(0.05, 0.14, 0.34), this.brakeLight, -3.0, 0.72, 0);
    this.exhaust = this.mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.3, 12), new THREE.MeshStandardMaterial({ color: 0x9a9fa8, metalness: 0.9, roughness: 0.3 }), -2.45, 0.55, 0);
    this.exhaust.rotation.z = Math.PI / 2;
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.9, 10), new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.flame.rotation.z = Math.PI / 2; this.flame.position.set(-3.1, 0.55, 0); this.flame.visible = false;
    this.body.add(this.flame);
    // Wheels, with the suspension arms that reach them.
    const front = { r: 0.36, w: 0.4, x: 1.5, z: 0.95 }, rear = { r: 0.39, w: 0.54, x: -1.62, z: 0.95 };
    for (const [spec, steer] of [[front, true], [rear, false]]) {
      for (const s of [-1, 1]) this.wheel(spec, s, steer);
    }
  }

  wheel(spec, side, steers) {
    const face = this.faceTex || (this.faceTex = [wheelFace("#d6252b"), wheelFace("#f2b705")]);
    const group = new THREE.Group();            // steers
    group.position.set(spec.x, spec.r, side * spec.z);
    const spin = new THREE.Group();              // spins
    group.add(spin);
    const tyre = new THREE.CylinderGeometry(spec.r, spec.r, spec.w, 36);
    const m = new THREE.Mesh(tyre, [
      new THREE.MeshStandardMaterial({ color: 0x131313, roughness: 0.92 }),
      new THREE.MeshStandardMaterial({ map: face[steers ? 0 : 1], roughness: 0.6, metalness: 0.2 }),
      new THREE.MeshStandardMaterial({ map: face[steers ? 0 : 1], roughness: 0.6, metalness: 0.2 }),
    ]);
    m.rotation.x = Math.PI / 2; m.castShadow = true;
    spin.add(m);
    this.body.parent.add(group); // wheels follow the root, not the rocking body
    this.wheels.push({ group, spin, steers, side, r: spec.r });
    // Arms from the tub to the hub.
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, spec.z - 0.3, 6), this.carbon);
    arm.rotation.x = Math.PI / 2; arm.position.set(spec.x, spec.r + 0.05, side * (spec.z + 0.3) / 2); arm.castShadow = true;
    this.body.add(arm);
    const arm2 = arm.clone(); arm2.position.y -= 0.15; arm2.position.x += 0.08; this.body.add(arm2);
  }

  setLivery(i) {
    const l = LIVERIES[((i % LIVERIES.length) + LIVERIES.length) % LIVERIES.length];
    this.paint.color.setHex(l.body); this.accent.color.setHex(l.accent); this.helmetMat.color.setHex(l.helmet);
    this.livery = i;
  }

  // Poses the car from a simulation view.
  update(view, dt) {
    const c = view;
    this.root.rotation.y = c.heading;
    this.body.rotation.z = THREE.MathUtils.clamp(c.accX * 0.0035, -0.06, 0.05);
    this.body.rotation.x = THREE.MathUtils.clamp(c.accY * 0.0016, -0.07, 0.07);
    this.body.position.y = Math.min(c.speed * 0.0006, 0.045) * -1 + 0.03 * Math.sin(performance.now() / 45) * Math.min(c.surface, 2) * Math.min(c.speed / 60, 1);
    for (const w of this.wheels) {
      w.spin.rotation.z -= (c.vx / w.r) * dt;
      w.group.rotation.y = w.steers ? c.delta : 0;
    }
    this.flapPivot.rotation.z = THREE.MathUtils.lerp(this.flapPivot.rotation.z, c.drs ? 0.62 : 0.0, Math.min(dt * 14, 1));
    this.brakeLight.color.setHex(c.brake > 0.05 ? 0xff1a1a : 0x4a0000);
  }
}
