// The world around the circuit: ground, road, kerbs, barriers, stands, the
// start gantry, trees, hills and the sky. Everything is built in code.
import * as THREE from "./vendor/three.min.js";

// Simulation metres (x east, y north) to scene metres (x east, z south).
export const toScene = (x, y, h = 0) => new THREE.Vector3(x, h, -y);

function canvasTexture(w, h, draw, repeat = true) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Turns a greyscale height picture into a tangent space normal map, wrapping at
// the edges so it tiles. Used to give asphalt and grass a surface the light
// can catch.
export function normalMapFrom(source, strength = 2, repeat = true) {
  const w = source.width, h = source.height;
  const src = source.getContext("2d").getImageData(0, 0, w, h).data;
  const out = document.createElement("canvas");
  out.width = w; out.height = h;
  const g = out.getContext("2d"), img = g.createImageData(w, h);
  const hAt = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (hAt(x + 1, y) - hAt(x - 1, y)) * strength, dy = (hAt(x, y + 1) - hAt(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1), o = (y * w + x) * 4;
      img.data[o] = (-dx / len * 0.5 + 0.5) * 255; img.data[o + 1] = (dy / len * 0.5 + 0.5) * 255; img.data[o + 2] = (1 / len * 0.5 + 0.5) * 255; img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(out);
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function heightCanvas(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  return c;
}

// A small seeded random generator, so the scenery is the same on every visit.
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export const TIMES = {
  day: { name: "Day", top: 0x2f78d6, horizon: 0xcfe6f7, ground: 0x4f8a3c, fog: 0xcfe6f7, fogFar: 5200, sun: 0xfff1d8, sunI: 3.1, sunPos: [0.45, 0.8, 0.35], hemiSky: 0xbfd9ff, hemiGround: 0x4b5a3a, hemiI: 1.15, exposure: 0.95, lamps: 0, lights: false },
  golden: { name: "Golden hour", top: 0x3d5a9e, horizon: 0xffb86b, ground: 0x4a7a35, fog: 0xf2b684, fogFar: 4200, sun: 0xffa24a, sunI: 3.4, sunPos: [0.9, 0.22, 0.25], hemiSky: 0xffc89a, hemiGround: 0x3d4a2c, hemiI: 0.95, exposure: 1.0, lamps: 0.3, lights: false },
  night: { name: "Night", top: 0x04081a, horizon: 0x1a2650, ground: 0x142318, fog: 0x0b1230, fogFar: 2600, sun: 0x7f9bff, sunI: 0.55, sunPos: [-0.4, 0.7, 0.3], hemiSky: 0x2a3a78, hemiGround: 0x0b1410, hemiI: 0.75, exposure: 1.1, lamps: 1, lights: true },
};

export class World {
  constructor(renderer, tv) {
    this.renderer = renderer;
    this.tv = tv;
    this.scene = new THREE.Scene();
    this.pts = [];
    for (let i = 0; i < tv.points.length; i += 2) this.pts.push({ x: tv.points[i], y: tv.points[i + 1] });
    const n = this.pts.length;
    this.tan = this.pts.map((p, i) => {
      const a = this.pts[(i + n - 1) % n], b = this.pts[(i + 1) % n];
      const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
      return { x: dx / l, y: dy / l };
    });
    this.S = this.pts.map((_, i) => i * tv.step);
    // Where the circuit sits: the scenery is laid out around its bounding box, so
    // every circuit gets its own forest, ground and ring of hills.
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of this.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    this.bounds = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, r: Math.hypot(x1 - x0, y1 - y0) / 2 };
    this.sky = null;
    this.buildTextures();
    this.buildGround();
    this.buildRoad();
    this.buildKerbs();
    this.buildBarriers();
    this.buildStands();
    this.buildGantry();
    this.buildTrees();
    this.buildHills();
    this.buildLamps();
    this.buildSky();
    this.timeName = "";
    this.setTime("golden");
  }

  // A point beside the centre line: along is the index, side is metres to the left.
  edge(i, side, h = 0) {
    const n = this.pts.length;
    const p = this.pts[((i % n) + n) % n], t = this.tan[((i % n) + n) % n];
    return toScene(p.x - t.y * side, p.y + t.x * side, h);
  }

  // A strip between two offsets from the centre line, from index a to b.
  ribbon(a, b, offA, offB, h, vPerMetre, flip = false) {
    const pos = [], uv = [], idx = [];
    const n = this.pts.length;
    for (let k = a; k <= b; k++) {
      const v = (k - a) * this.tv.step * vPerMetre;
      const p = this.edge(k, offA, h), q = this.edge(k, offB, h);
      pos.push(p.x, p.y, p.z, q.x, q.y, q.z);
      uv.push(0, v, 1, v);
    }
    for (let k = 0; k < b - a; k++) {
      const r0 = 2 * k, l0 = 2 * k + 1, r1 = 2 * k + 2, l1 = 2 * k + 3;
      // offA is the right edge when offA < offB.
      if (!flip) idx.push(r0, r1, l0, l0, r1, l1);
      else idx.push(r0, l0, r1, l0, l1, r1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  buildTextures() {
    const r = rng(7);
    this.texAsphalt = canvasTexture(512, 512, (g, w, h) => {
      g.fillStyle = "#34363b"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 26000; i++) {
        const v = 40 + r() * 50 | 0;
        g.fillStyle = `rgba(${v},${v},${v + 4},${0.25 + r() * 0.4})`;
        g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
      }
      // The darker, rubbered-in line the cars run on, and the white lines at the edges.
      const grad = g.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0.2, "rgba(0,0,0,0)"); grad.addColorStop(0.5, "rgba(0,0,0,0.22)"); grad.addColorStop(0.8, "rgba(0,0,0,0)");
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      g.fillStyle = "#f2f2ee";
      g.fillRect(w * 0.006, 0, w * 0.014, h);
      g.fillRect(w * 0.98, 0, w * 0.014, h);
    });
    // Surface detail: tiny stones in the asphalt (rougher where the tyres have not
    // been, smoother and shinier on the rubbered line) and blades in the grass.
    const stones = heightCanvas(512, 512, (g, w, h) => {
      g.fillStyle = "#808080"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 60000; i++) {
        const v = 90 + r() * 120 | 0, s = 0.6 + r() * 1.4;
        g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.arc(r() * w, r() * h, s, 0, 7); g.fill();
      }
    });
    this.normAsphalt = normalMapFrom(stones, 2.2);
    this.normAsphalt.repeat.set(5, 12);
    const rough = heightCanvas(256, 256, (g, w, h) => {
      g.fillStyle = "#e6e6e6"; g.fillRect(0, 0, w, h);
      const grad = g.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0.18, "rgba(0,0,0,0)"); grad.addColorStop(0.5, "rgba(0,0,0,0.42)"); grad.addColorStop(0.82, "rgba(0,0,0,0)");
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 3000; i++) { const v = 150 + r() * 90 | 0; g.fillStyle = `rgba(${v},${v},${v},0.35)`; g.fillRect(r() * w, r() * h, 2, 2); }
    });
    this.roughAsphalt = new THREE.CanvasTexture(rough);
    const blades = heightCanvas(256, 256, (g, w, h) => {
      g.fillStyle = "#707070"; g.fillRect(0, 0, w, h);
      g.lineWidth = 1.2;
      for (let i = 0; i < 5000; i++) {
        const v = 100 + r() * 130 | 0, x = r() * w, y = r() * h;
        g.strokeStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y + 3 + r() * 5); g.stroke();
      }
    });
    this.normGrass = normalMapFrom(blades, 2.4);
    this.texKerb = canvasTexture(64, 128, (g, w, h) => {
      g.fillStyle = "#d9262b"; g.fillRect(0, 0, w, h / 2);
      g.fillStyle = "#f4f4f4"; g.fillRect(0, h / 2, w, h / 2);
    });
    this.texMown = canvasTexture(64, 256, (g, w, h) => {
      g.fillStyle = "#58953f"; g.fillRect(0, 0, w, h / 2);
      g.fillStyle = "#4d8838"; g.fillRect(0, h / 2, w, h / 2);
      for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(30,70,20,${r() * 0.18})`; g.fillRect(r() * w, r() * h, 1, 3); }
    });
    this.texGrass = canvasTexture(512, 512, (g, w, h) => {
      g.fillStyle = "#3f7a31"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) {
        const l = 26 + r() * 22 | 0;
        g.fillStyle = `hsla(${95 + r() * 25},${40 + r() * 20}%,${l}%,${0.25 + r() * 0.35})`;
        g.fillRect(r() * w, r() * h, 2 + r() * 5, 2 + r() * 5);
      }
    });
    this.texWall = canvasTexture(1024, 128, (g, w, h) => {
      const bands = [["#d9262b", "APEX GP"], ["#f4f4f4", "FULL SEND"], ["#1768c9", "BOX BOX"], ["#f2b705", "GRIP"], ["#12a150", "SLIPSTREAM"], ["#f4f4f4", "APEX GP"]];
      const bw = w / bands.length;
      bands.forEach(([c, t], i) => {
        g.fillStyle = c; g.fillRect(i * bw, 0, bw, h);
        g.fillStyle = c === "#f4f4f4" || c === "#f2b705" ? "#111" : "#fff";
        g.font = "bold 54px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText(t, i * bw + bw / 2, h / 2 + 3);
      });
      g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(0, h - 14, w, 14);
    });
    this.texCrowd = canvasTexture(256, 64, (g, w, h) => {
      g.fillStyle = "#3a3f4a"; g.fillRect(0, 0, w, h);
      const cols = ["#d9262b", "#f4f4f4", "#1768c9", "#f2b705", "#12a150", "#ff7a1a", "#9b59b6", "#222"];
      for (let i = 0; i < 1800; i++) { g.fillStyle = cols[r() * cols.length | 0]; g.fillRect(r() * w, r() * h, 2.5, 3.5); }
    });
    this.texChequer = canvasTexture(32, 216, (g) => {
      for (let y = 0; y < 27; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? "#f6f6f6" : "#16181d"; g.fillRect(x * 8, y * 8, 8, 8); }
    }, false);
  }

  buildGround() {
    const t = this.texGrass; t.repeat.set(120, 120); this.normGrass.repeat.set(900, 900);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshStandardMaterial({ map: t, normalMap: this.normGrass, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 1 }));
    m.rotation.x = -Math.PI / 2; m.position.set(this.bounds.cx, -0.06, -this.bounds.cy); m.receiveShadow = true;
    this.ground = m; this.scene.add(m);
    this.groundMat = m.material;
  }

  buildRoad() {
    const n = this.pts.length, hw = this.tv.halfWidth, wall = this.tv.wall, kerb = this.tv.kerb;
    this.texAsphalt.repeat.set(1, 1);
    const road = new THREE.Mesh(this.ribbon(0, n, -hw, hw, 0.02, 1 / 12),
      new THREE.MeshStandardMaterial({ map: this.texAsphalt, normalMap: this.normAsphalt, normalScale: new THREE.Vector2(0.22, 0.22), roughnessMap: this.roughAsphalt, roughness: 1, metalness: 0 }));
    road.receiveShadow = true; this.scene.add(road);
    this.road = road;
    // Mown run-off on both sides, from the kerb to the barrier.
    for (const [a, b] of [[hw + kerb, wall - 0.3], [-(wall - 0.3), -(hw + kerb)]]) {
      const m = new THREE.Mesh(this.ribbon(0, n, a, b, 0.012, 1 / 40), new THREE.MeshStandardMaterial({ map: this.texMown, roughness: 1 }));
      m.receiveShadow = true; this.scene.add(m);
    }
    // The start and finish line.
    const line = new THREE.Mesh(new THREE.PlaneGeometry(2.2, hw * 2), new THREE.MeshStandardMaterial({ map: this.texChequer, roughness: 0.7 }));
    line.rotation.order = "YXZ";
    line.rotation.set(-Math.PI / 2, Math.atan2(this.tan[0].y, this.tan[0].x), 0);
    line.position.copy(toScene(this.pts[0].x, this.pts[0].y, 0.035));
    line.receiveShadow = true; this.scene.add(line);
  }

  buildKerbs() {
    const n = this.pts.length, hw = this.tv.halfWidth, kerb = this.tv.kerb;
    const kappa = this.tv.kappa;
    const mat = new THREE.MeshStandardMaterial({ map: this.texKerb, roughness: 0.7 });
    let start = -1;
    const flush = end => {
      if (start < 0 || end - start < 6) { start = -1; return; }
      for (const [a, b] of [[hw, hw + kerb], [-hw - kerb, -hw]]) {
        const m = new THREE.Mesh(this.ribbon(start, end, a, b, 0.045, 1 / 1.4), mat);
        m.receiveShadow = true; this.scene.add(m);
      }
      start = -1;
    };
    for (let i = 0; i < n; i++) {
      const sharp = Math.abs(kappa[i]) > 0.0038;
      if (sharp && start < 0) start = Math.max(0, i - 4);
      if (!sharp && start >= 0) flush(Math.min(n, i + 4));
    }
    if (start >= 0) flush(n);
  }

  buildBarriers() {
    const n = this.pts.length, wall = this.tv.wall;
    this.texWall.repeat.set(1, 1);
    const mat = new THREE.MeshStandardMaterial({ map: this.texWall, roughness: 0.6 });
    const topMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.8 });
    for (const side of [1, -1]) {
      const pos = [], uv = [], idx = [];
      const H = 1.25;
      for (let k = 0; k <= n; k++) {
        // Seen from the road, the right-hand wall runs right to left: flip it so the ads read correctly.
        const u = (k * this.tv.step / 24) * (side > 0 ? 1 : -1);
        const lo = this.edge(k, side * wall, 0), hi = this.edge(k, side * wall, H);
        pos.push(lo.x, lo.y, lo.z, hi.x, hi.y, hi.z);
        uv.push(u, 0, u, 1);
      }
      for (let k = 0; k < n; k++) {
        const a = 2 * k, b = 2 * k + 1, c = 2 * k + 2, d = 2 * k + 3;
        if (side > 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; this.scene.add(m);
      const cap = new THREE.Mesh(this.ribbon(0, n, side * wall - 0.15, side * wall + 0.15, 1.27, 0.1), topMat);
      this.scene.add(cap);
    }
  }

  // A grandstand beside the track. Side is +1 on the left and -1 on the right;
  // the rows rise away from the road.
  stand(s, side, length, depth = 16, rows = 7) {
    const i = Math.round(s / this.tv.step) % this.pts.length;
    const p = this.pts[i], t = this.tan[i];
    const g = new THREE.Group();
    const off = side * (this.tv.wall + 3);
    g.position.copy(toScene(p.x - t.y * off, p.y + t.x * off, 0));
    g.rotation.y = Math.atan2(t.y, t.x); // local +x is the direction of travel and local +z is to the right
    const step = 0.55, run = depth / rows, away = -side; // local z of "away from the road"
    const steel = new THREE.MeshStandardMaterial({ color: 0x8b929d, roughness: 0.6, metalness: 0.3 });
    const concrete = new THREE.MeshStandardMaterial({ color: 0x59606c, roughness: 0.9 });
    const crowd = new THREE.MeshStandardMaterial({ map: this.texCrowd.clone(), roughness: 0.9 });
    crowd.map.needsUpdate = true; crowd.map.repeat.set(length / 14, 1);
    for (let r = 0; r < rows; r++) {
      const h = step * (r + 1);
      const m = new THREE.Mesh(new THREE.BoxGeometry(length, h, run), [concrete, concrete, concrete, concrete, crowd, crowd]);
      m.position.set(0, h / 2, away * (r + 0.5) * run);
      m.castShadow = true; m.receiveShadow = true; g.add(m);
    }
    const top = step * rows + 4;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(length + 2, 0.3, depth * 0.85), new THREE.MeshStandardMaterial({ color: 0xe9edf2, roughness: 0.5 }));
    roof.position.set(0, top, away * depth * 0.55);
    roof.castShadow = true; g.add(roof);
    for (let k = -2; k <= 2; k++) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, top, 8), steel);
      post.position.set(k * length / 4.2, top / 2, away * depth * 0.95);
      g.add(post);
    }
    this.scene.add(g);
  }

  buildStands() {
    const L = this.tv.length;
    this.stand(200, -1, 190);
    this.stand(520, -1, 120);
    this.stand(L - 130, -1, 90, 14, 6);
    this.stand(L * 0.62, 1, 110, 14, 6);
  }

  buildGantry() {
    const hw = this.tv.halfWidth;
    const g = new THREE.Group();
    const p = this.pts[0], t = this.tan[0];
    g.position.copy(toScene(p.x, p.y, 0));
    g.rotation.y = Math.atan2(t.y, t.x);
    const steel = new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.5, metalness: 0.5 });
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.7, 8.4, 0.7), steel);
      post.position.set(0, 4.2, s * (hw + 2.2)); post.castShadow = true; g.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.6, (hw + 2.2) * 2 + 1.4), steel);
    beam.position.set(0, 8.2, 0); beam.castShadow = true; g.add(beam);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry((hw + 2.2) * 2 + 1.4, 1.6), new THREE.MeshBasicMaterial({
      map: canvasTexture(1024, 128, (c, w, h) => {
        c.fillStyle = "#101319"; c.fillRect(0, 0, w, h);
        c.fillStyle = "#fff"; c.font = "900 80px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText("APEX  GP", w / 2, h / 2 + 4);
        c.fillStyle = "#d9262b"; c.fillRect(0, h - 10, w, 10);
      }, false) }));
    panel.position.set(-0.71, 8.2, 0); panel.rotation.y = -Math.PI / 2; g.add(panel);
    const panel2 = panel.clone(); panel2.position.x = 0.71; panel2.rotation.y = Math.PI / 2; g.add(panel2);
    // Five pods of lights, each with a lit and an unlit state.
    this.lightMats = [];
    for (let k = 0; k < 5; k++) {
      const m = new THREE.MeshBasicMaterial({ color: 0x2a0606 });
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.3, 24), m);
      pod.rotation.z = Math.PI / 2;
      pod.position.set(1.0, 7.45, (k - 2) * 1.5);
      g.add(pod);
      this.lightMats.push(m);
    }
    this.gantry = g;
    this.scene.add(g);
  }

  setLights(n) {
    this.lightMats.forEach((m, i) => m.color.setHex(i < n ? 0xff2218 : 0x2a0606));
  }

  buildTrees() {
    const r = rng(11);
    const n = this.pts.length, wall = this.tv.wall, clear = wall + 14;
    // Trees are scattered around the road, thick near it and thinning out.
    const pines = [], broad = [];
    for (let tries = 0; pines.length + broad.length < 2400 && tries < 14000; tries++) {
      const base = this.pts[(r() * n) | 0], a = r() * Math.PI * 2, d = clear + Math.pow(r(), 1.8) * 520;
      const x = base.x + Math.cos(a) * d, y = base.y + Math.sin(a) * d;
      let ok = true;
      for (let i = 0; i < n; i += 2) { if (Math.hypot(this.pts[i].x - x, this.pts[i].y - y) < clear) { ok = false; break; } }
      if (!ok) continue;
      const spot = [x, y, 0.7 + r() * 0.9, r()];
      (r() < 0.62 ? pines : broad).push(spot);
    }
    const trunkG = new THREE.CylinderGeometry(0.25, 0.4, 3, 6); trunkG.translate(0, 1.5, 0);
    const coneG = new THREE.ConeGeometry(2.4, 6, 7); coneG.translate(0, 5.2, 0);
    const coneG2 = new THREE.ConeGeometry(1.8, 5, 7); coneG2.translate(0, 8.2, 0);
    const blobG = new THREE.IcosahedronGeometry(3.1, 1); blobG.scale(1, 0.85, 1); blobG.translate(0, 6.2, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b3f2a, roughness: 1 });
    const mk = (g, mat, list) => new THREE.InstancedMesh(g, mat, Math.max(1, list.length));
    const pineMat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
    const broadMat = new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true });
    const meshes = { tp: mk(trunkG, trunkMat, pines), c1: mk(coneG, pineMat, pines), c2: mk(coneG2, pineMat, pines), tb: mk(trunkG, trunkMat, broad), bl: mk(blobG, broadMat, broad) };
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
    const place = (list, set, tint) => list.forEach(([x, y, sc, v], i) => {
      m.compose(toScene(x, y, 0), q.setFromAxisAngle(up, v * 6), new THREE.Vector3(sc, sc * (0.9 + v * 0.4), sc));
      set.forEach(o => o.setMatrixAt(i, m));
      tint(c, v, i);
      set.filter(o => o !== meshes.tp && o !== meshes.tb).forEach(o => o.setColorAt(i, c));
    });
    place(pines, [meshes.tp, meshes.c1, meshes.c2], (col, v) => col.setHSL(0.3 + v * 0.05, 0.42, 0.17 + v * 0.08));
    // Broad-leaved trees: mostly green, a few turning for autumn.
    place(broad, [meshes.tb, meshes.bl], (col, v) => v > 0.88 ? col.setHSL(0.07 + v * 0.05, 0.62, 0.34) : col.setHSL(0.22 + v * 0.08, 0.45, 0.22 + v * 0.1));
    for (const o of Object.values(meshes)) { o.castShadow = true; o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; this.scene.add(o); }
    this.treeMats = [pineMat, broadMat];
  }

  buildHills() {
    const r = rng(23);
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x3d5b4a, roughness: 1, flatShading: true });
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2 + r() * 0.1, d = this.bounds.r + 1500 + r() * 900, h = 160 + r() * 380;
      const m = new THREE.Mesh(new THREE.ConeGeometry(300 + r() * 420, h, 6 + (r() * 3 | 0)), mat);
      m.position.set(this.bounds.cx + Math.cos(a) * d, h / 2 - 8, -this.bounds.cy + Math.sin(a) * d);
      m.rotation.y = r() * 3;
      g.add(m);
    }
    this.hills = g; this.hillMat = mat;
    this.scene.add(g);
  }

  buildLamps() {
    // Light poles along the main straight and at the corners, lit at night.
    const n = this.pts.length;
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffe6b0 });
    const pole = new THREE.CylinderGeometry(0.12, 0.16, 11, 8); pole.translate(0, 5.5, 0);
    const head = new THREE.BoxGeometry(2.2, 0.25, 0.6); head.translate(0, 11, 0);
    const count = Math.floor(n / 20);
    const poles = new THREE.InstancedMesh(pole, new THREE.MeshStandardMaterial({ color: 0x555b66, roughness: 0.6, metalness: 0.5 }), count * 2);
    const heads = new THREE.InstancedMesh(head, glowMat, count * 2);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    let k = 0;
    for (let i = 0; i < count; i++) {
      for (const side of [1, -1]) {
        const idx = i * 20, t = this.tan[idx];
        const pos = this.edge(idx, side * (this.tv.wall + 1.5), 0);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(t.y, t.x));
        m.compose(pos, q, new THREE.Vector3(1, 1, 1));
        poles.setMatrixAt(k, m); heads.setMatrixAt(k, m); k++;
      }
    }
    this.lamps = new THREE.Group(); this.lamps.add(poles, heads); this.lampHeads = heads;
    this.scene.add(this.lamps);
    // A pool of light that follows the car at night.
    this.lampLight = new THREE.PointLight(0xffd9a0, 0, 140, 1.6);
    this.scene.add(this.lampLight);
  }

  buildSky() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunColor: { value: new THREE.Color() }, night: { value: 0 } },
      vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `varying vec3 vDir; uniform vec3 top, horizon, sunDir, sunColor; uniform float night;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        void main(){
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 c = mix(horizon, top, pow(h, 0.55));
          float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
          c += sunColor * (pow(s, 900.0) * 3.0 + pow(s, 24.0) * 0.45 + pow(s, 4.0) * 0.18);
          if (night > 0.0) { vec2 g = floor(vDir.xz / max(vDir.y, 0.12) * 60.0); float st = step(0.9965, hash(g)) * smoothstep(0.1, 0.4, vDir.y); c += vec3(st) * night; }
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(6000, 32, 16), mat);
    this.sky.renderOrder = -1;
    this.scene.add(this.sky);
    this.skyMat = mat;
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 400;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    this.scene.add(this.hemi);
    this.scene.fog = new THREE.Fog(0xffffff, 300, 3000);
  }

  setTime(name) {
    const t = TIMES[name]; if (!t) return;
    this.timeName = name;
    const u = this.skyMat.uniforms;
    u.top.value.setHex(t.top); u.horizon.value.setHex(t.horizon); u.sunColor.value.setHex(t.sun);
    u.sunDir.value.set(...t.sunPos); u.night.value = name === "night" ? 1 : 0;
    this.sunDirection = new THREE.Vector3(...t.sunPos).normalize();
    this.sun.color.setHex(t.sun); this.sun.intensity = t.sunI;
    this.hemi.color.setHex(t.hemiSky); this.hemi.groundColor.setHex(t.hemiGround); this.hemi.intensity = t.hemiI;
    this.scene.fog.color.setHex(t.fog); this.scene.fog.far = t.fogFar;
    this.groundMat.color.setHex(name === "night" ? 0x20301f : 0xffffff);
    this.hillMat.color.setHex(name === "night" ? 0x0e1830 : name === "golden" ? 0x6a5a58 : 0x4d6d5d);
    this.treeMats.forEach(m => m.color.setHex(name === "night" ? 0x2a4636 : 0xffffff));
    this.lampHeads.material.color.setHex(t.lamps > 0.5 ? 0xffe6b0 : 0x6b6558);
    this.lampLight.intensity = t.lamps > 0.5 ? 900 : 0;
    this.renderer.toneMappingExposure = t.exposure;
    this.nightMode = t.lights;
    // Reflections for the paint come from this sky.
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 24, 12), this.skyMat.clone()));
    const pm = new THREE.PMREMGenerator(this.renderer);
    if (this.envTarget) this.envTarget.dispose();
    this.envTarget = pm.fromScene(envScene, 0.02);
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = name === "night" ? 0.35 : 0.9;
    pm.dispose();
  }

  // Keep the sun's shadow box and the lamp glow over the car.
  follow(pos) {
    const snap = 1; // snap the shadow box to whole metres so the shadows do not shimmer
    const x = Math.round(pos.x / snap) * snap, z = Math.round(pos.z / snap) * snap;
    this.sun.target.position.set(x, 0, z);
    this.sun.position.set(x + this.sunDirection.x * 150, this.sunDirection.y * 150, z + this.sunDirection.z * 150);
    this.sun.target.updateMatrixWorld();
    this.lampLight.position.set(pos.x, 14, pos.z);
    this.sky.position.copy(pos);
  }

  // Frees the GPU memory of this circuit before another one replaces it.
  dispose() {
    const seen = new Set();
    this.scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      for (const m of [].concat(o.material || [])) {
        if (seen.has(m)) continue;
        seen.add(m);
        for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose();
        m.dispose();
      }
    });
    if (this.envTarget) this.envTarget.dispose();
    this.scene.clear();
  }
}
