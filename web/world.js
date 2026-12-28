// The world around the circuit: ground, road, kerbs, barriers, stands, the
// start gantry, trees, hills and the sky. Everything is built in code.
import * as THREE from "./vendor/three.min.js";
import { BOARD_DISTANCES, brakingBoards } from "./boards.js";
import { along, rampCuts, rampHeight } from "./jumps.js";
import { surface, loadSky, peekSky } from "./assets.js";
import { scatter, PROP_HEIGHTS } from "./props.js";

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

// A small seeded random generator, so the scenery is the same on every visit.
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const kindHeight = k => (k < 2 ? 15 : 12);
const kindAspect = k => (k < 2 ? 0.62 : 1.0);

export const TIMES = {
  day: { envI: 0.9, fogK: 0.95, bgI: 1, name: "Day", top: 0x2f78d6, horizon: 0xcfe6f7, ground: 0x4f8a3c, fog: 0xcfe6f7, fogFar: 5200, sun: 0xfff1d8, sunI: 3.1, sunPos: [0.45, 0.8, 0.35], hemiSky: 0xbfd9ff, hemiGround: 0x4b5a3a, hemiI: 1.15, exposure: 0.82, lamps: 0, lights: false },
  golden: { envI: 1.0, fogK: 1.0, bgI: 1, name: "Golden hour", top: 0x3d5a9e, horizon: 0xffb86b, ground: 0x4a7a35, fog: 0xf2b684, fogFar: 4200, sun: 0xffa24a, sunI: 3.4, sunPos: [0.9, 0.22, 0.25], hemiSky: 0xffc89a, hemiGround: 0x3d4a2c, hemiI: 0.95, exposure: 1.0, lamps: 0.3, lights: false },
  rain: { envI: 0.45, fogK: 0.62, bgI: 0.5, name: "Rain", skyFrom: "day", rain: true, top: 0x59636e, horizon: 0x9aa4ab, ground: 0x3d5a35, fog: 0x8d979d, fogNear: 10, fogFar: 460, sun: 0xdfe6ee, sunI: 0.55, sunPos: [0.3, 0.8, 0.3], hemiSky: 0x9aa7b4, hemiGround: 0x38442f, hemiI: 1.0, exposure: 0.92, lamps: 0.2, lights: false },
  night: { envI: 0.22, fogK: 0.25, bgI: 0.16, name: "Night", top: 0x04081a, horizon: 0x1a2650, ground: 0x142318, fog: 0x0b1230, fogFar: 2600, sun: 0x7f9bff, sunI: 0.22, sunPos: [-0.4, 0.7, 0.3], hemiSky: 0x2a3a78, hemiGround: 0x0b1410, hemiI: 0.45, exposure: 0.95, lamps: 1, lights: true },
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
    this.buildTape();
    this.standSpans = [];
    if (!this.tv.gravel) this.buildStands(); // no grandstands in the forest
    this.buildGantry();
    this.buildTrees();
    if (this.tv.gravel) { this.buildUndergrowth(); this.buildRoadsidePosts(); }
    this.buildBrakingBoards();
    this.buildJumps();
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

  // The painted textures never change, so they are drawn once and shared by every
  // scene. Rebuilding a circuit then costs almost nothing.
  buildTextures() {
    if (!World.sharedTextures) {
      const holder = {};
      World.prototype.drawTextures.call(holder);
      for (const t of Object.values(holder)) t.userData.shared = true;
      World.sharedTextures = holder;
    }
    Object.assign(this, World.sharedTextures);
  }

  drawTextures() {
    const r = rng(7);
    // The white edge lines and the dark line the tyres lay down, on a see-through background.
    this.texMarks = canvasTexture(256, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const grad = g.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0.2, "rgba(0,0,0,0)"); grad.addColorStop(0.5, "rgba(0,0,0,0.32)"); grad.addColorStop(0.8, "rgba(0,0,0,0)");
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(244,244,240,0.92)";
      g.fillRect(w * 0.006, 0, w * 0.014, h); g.fillRect(w * 0.98, 0, w * 0.014, h);
    });
    this.texKerb = canvasTexture(64, 128, (g, w, h) => {
      g.fillStyle = "#d9262b"; g.fillRect(0, 0, w, h / 2);
      g.fillStyle = "#f4f4f4"; g.fillRect(0, h / 2, w, h / 2);
    });
    this.texMown = canvasTexture(64, 256, (g, w, h) => {
      g.fillStyle = "#58953f"; g.fillRect(0, 0, w, h / 2);
      g.fillStyle = "#4d8838"; g.fillRect(0, h / 2, w, h / 2);
      for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(30,70,20,${r() * 0.18})`; g.fillRect(r() * w, r() * h, 1, 3); }
    });
    // The barrier: a concrete wall with a band of advertising boards along the top.
    this.texWall = canvasTexture(1024, 256, (g, w, h) => {
      const ad = 104;
      const grad = g.createLinearGradient(0, ad, 0, h);
      grad.addColorStop(0, "#a4a49f"); grad.addColorStop(1, "#7d7d79");
      g.fillStyle = grad; g.fillRect(0, ad, w, h - ad);
      for (let i = 0; i < 9000; i++) { const v = 90 + r() * 90 | 0; g.fillStyle = `rgba(${v},${v},${v - 4},${0.12 + r() * 0.2})`; g.fillRect(r() * w, ad + r() * (h - ad), 1 + r() * 2, 1 + r() * 2); }
      g.fillStyle = "rgba(30,30,28,0.55)";
      for (let x = 0; x < w; x += 256) g.fillRect(x, ad, 3, h - ad);                       // joints between the slabs
      g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(0, h - 30, w, 30);                       // dirt at the foot
      for (let i = 0; i < 14; i++) {                                                         // rubber from cars that touched it
        g.fillStyle = `rgba(10,10,10,${0.1 + r() * 0.25})`;
        g.beginPath(); g.ellipse(r() * w, ad + 30 + r() * (h - ad - 50), 24 + r() * 70, 3 + r() * 6, 0, 0, 7); g.fill();
      }
      const bands = [["#d9262b", "APEX GP"], ["#f4f4f4", "FULL SEND"], ["#1768c9", "BOX BOX"], ["#f2b705", "GRIP"], ["#12a150", "SLIPSTREAM"], ["#f4f4f4", "APEX GP"]];
      const bw = w / bands.length;
      bands.forEach(([c, t], i) => {
        g.fillStyle = c; g.fillRect(i * bw, 0, bw, ad);
        g.fillStyle = c === "#f4f4f4" || c === "#f2b705" ? "#111" : "#fff";
        g.font = "bold 50px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText(t, i * bw + bw / 2, ad / 2 + 3);
      });
      g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(0, ad - 5, w, 5);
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
    const rep = [1800, 1800], soil = this.tv.gravel ? "forest-ground" : "grass";
    const grass = new THREE.MeshStandardMaterial({ map: surface(`${soil}-diff`, { colour: true, repeat: rep }), normalMap: surface(`${soil}-nor_gl`, { repeat: rep }), roughnessMap: surface(`${soil}-rough`, { repeat: rep }), roughness: 1, color: this.tv.gravel ? 0x8a8478 : 0x6f7b58 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), grass);
    m.rotation.x = -Math.PI / 2; m.position.set(this.bounds.cx, -0.06, -this.bounds.cy); m.receiveShadow = true;
    this.ground = m; this.scene.add(m);
    this.groundMat = m.material;
  }

  buildRoad() {
    const n = this.pts.length, hw = this.tv.halfWidth, wall = this.tv.wall, kerb = this.tv.kerb;
    // Photographic asphalt, a tile about two metres across, with the white lines and the
    // rubbered-in racing line laid over it as a transparent decal.
    const kind = this.tv.gravel ? "gravel-road" : "asphalt", rr = this.tv.gravel ? [5, 5] : [6, 6];
    const asphalt = new THREE.MeshStandardMaterial({
      map: surface(`${kind}-diff`, { colour: true, repeat: rr }), normalMap: surface(`${kind}-nor_gl`, { repeat: rr }),
      roughnessMap: surface(`${kind}-rough`, { repeat: rr }), roughness: 1, metalness: 0, color: this.tv.gravel ? 0xc8c2b8 : 0xb0b0b0,
    });
    const road = new THREE.Mesh(this.ribbon(0, n, -hw, hw, 0.02, 1 / 12), asphalt);
    const marks = new THREE.Mesh(this.ribbon(0, n, -hw, hw, 0.028, 1 / 12),
      new THREE.MeshStandardMaterial({ map: this.texMarks, transparent: true, depthWrite: false, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    marks.receiveShadow = true; if (!this.tv.gravel) this.scene.add(marks); // no white lines on a gravel stage
    road.receiveShadow = true; this.scene.add(road);
    this.road = road;
    if (this.tv.gravel) this.buildRuts();
    // Mown run-off on both sides, from the kerb to the barrier.
    for (const [a, b] of [[hw + kerb, wall - 0.3], [-(wall - 0.3), -(hw + kerb)]]) {
      this.runoffMat ??= this.tv.gravel
        ? new THREE.MeshStandardMaterial({ map: surface("forest-ground-diff", { colour: true, repeat: [3, 3] }), normalMap: surface("forest-ground-nor_gl", { repeat: [3, 3] }), roughnessMap: surface("forest-ground-rough", { repeat: [3, 3] }), roughness: 1, color: 0x8a8478 })
        : new THREE.MeshStandardMaterial({ map: this.texMown, roughness: 1 });
      const m = new THREE.Mesh(this.ribbon(0, n, a, b, 0.012, 1 / 40), this.runoffMat);
      m.receiveShadow = true; this.scene.add(m);
    }
    // The start and finish line.
    const line = new THREE.Mesh(new THREE.PlaneGeometry(2.2, hw * 2), new THREE.MeshStandardMaterial({ map: this.texChequer, roughness: 0.7 }));
    line.rotation.order = "YXZ";
    line.rotation.set(-Math.PI / 2, Math.atan2(this.tan[0].y, this.tan[0].x), 0);
    line.position.copy(toScene(this.pts[0].x, this.pts[0].y, 0.035));
    line.receiveShadow = true; this.scene.add(line);
  }

  // Yellow and black chevron posts on the outside of every bend and white posts with a red
  // reflector band along both edges of a gravel stage.
  buildRoadsidePosts() {
    const n = this.pts.length, hw = this.tv.halfWidth, kappa = this.tv.kappa, step = this.tv.step;
    const chevron = canvasTexture(32, 128, (g, w, h) => {
      g.fillStyle = "#f2b81c"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#16130e";
      for (let y = -w; y < h + w; y += 32) { g.beginPath(); g.moveTo(0, y + 16); g.lineTo(w, y); g.lineTo(w, y + 16); g.lineTo(0, y + 32); g.fill(); }
    });
    const marker = canvasTexture(16, 64, (g, w, h) => {
      g.fillStyle = "#ecebe4"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#c8261f"; g.fillRect(0, h * 0.25, w, h * 0.22);
      g.fillStyle = "#16130e"; g.fillRect(0, h * 0.9, w, h * 0.1);
    });
    const kinds = [
      { tex: chevron, w: 0.3, h: 1.5, spots: [] },
      { tex: marker, w: 0.14, h: 1.1, spots: [] },
    ];
    let lastChevron = -99, lastMarker = -99;
    for (let i = 0; i < n; i++) {
      const s = i * step;
      if (Math.abs(kappa[i]) > 0.0035 && s - lastChevron >= 14) {
        lastChevron = s;
        kinds[0].spots.push([i, -Math.sign(kappa[i]) * (hw + 1.2)]); // outside of the bend
      }
      if (s - lastMarker >= 36) {
        lastMarker = s;
        kinds[1].spots.push([i, hw + 0.9], [i, -(hw + 0.9)]);
      }
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    for (const k of kinds) {
      if (!k.spots.length) continue;
      const geo = new THREE.BoxGeometry(k.w, k.h, k.w);
      geo.translate(0, k.h / 2, 0);
      const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map: k.tex, roughness: 0.6 }), k.spots.length);
      k.spots.forEach(([i, side], j) => {
        const p = this.edge(i, side, 0);
        m.compose(p, q.setFromAxisAngle(up, -Math.atan2(this.tan[i].y, this.tan[i].x)), one);
        mesh.setMatrixAt(j, m);
      });
      mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
  }

  // The ramps: a painted wedge across the road, solid at the sides and the back, with a sign ahead of it.
  buildJumps() {
    const jumps = this.tv.jumps || [];
    if (!jumps.length) return;
    const hw = this.tv.halfWidth, BASE = 0.032;
    const at = (s, side, h) => { const p = along(this.pts, this.tan, this.tv.step, s); return toScene(p.x - p.ty * side, p.y + p.tx * side, h); };
    const sheet = (rows, vs) => {              // rows of [left point, right point], drawn from both sides
      const pos = [], uv = [], idx = [];
      rows.forEach(([a, b], i) => { pos.push(a.x, a.y, a.z, b.x, b.y, b.z); uv.push(0, vs[i], 1, vs[i]); });
      for (let k = 0; k < rows.length - 1; k++) idx.push(2 * k + 1, 2 * k + 3, 2 * k, 2 * k, 2 * k + 3, 2 * k + 2);
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      return g;
    };
    const deck = canvasTexture(512, 512, (g, w, h) => {
      g.fillStyle = "#34373d"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "rgba(255,255,255,0.05)"; g.lineWidth = 2;
      for (let y = 8; y < h; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.strokeStyle = "#e8b21a"; g.lineWidth = 30; g.lineJoin = "miter";
      for (const y of [150, 270, 390]) for (const x of [w * 0.25, w * 0.75]) { g.beginPath(); g.moveTo(x - 80, y + 45); g.lineTo(x, y - 35); g.lineTo(x + 80, y + 45); g.stroke(); }
      for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? "#e9e9e4" : "#c8201c"; g.fillRect(i * w / 16, 0, w / 16, 40); } // the lip
    }, false);
    const wall = canvasTexture(128, 64, (g, w, h) => {
      g.fillStyle = "#e9e9e4"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#c8201c"; g.fillRect(0, 0, w / 2, h);
    });
    const deckMat = new THREE.MeshStandardMaterial({ map: deck, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const wallMat = new THREE.MeshStandardMaterial({ map: wall, color: 0xc0c0c0, roughness: 0.8, side: THREE.DoubleSide });
    const add = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = true; this.scene.add(o); };
    for (const j of jumps) {
      const foot = j.lip - j.length, cuts = rampCuts(j), up = cuts.filter(x => x <= j.length), down = cuts.filter(x => x >= j.length);
      const row = x => [at(foot + x, hw, BASE + rampHeight(j, x)), at(foot + x, -hw, BASE + rampHeight(j, x))];
      add(sheet(up.map(row), up.map(x => x / j.length)), deckMat);
      add(sheet(down.map(row), down.map(() => 0.5)), wallMat);
      for (const side of [hw, -hw]) add(sheet(cuts.map(x => [at(foot + x, side, 0), at(foot + x, side, BASE + rampHeight(j, x))]).map(r => side > 0 ? r : r.reverse()), cuts.map(x => x / 2)), wallMat);
    }
    // The sign, 90 m ahead on both sides: a car flying off a ramp on yellow.
    const sign = canvasTexture(256, 192, (g, w, h) => {
      g.fillStyle = "#e8b21a"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "#14161c"; g.lineWidth = 12; g.strokeRect(8, 8, w - 16, h - 16);
      g.fillStyle = "#14161c";
      g.beginPath(); g.moveTo(34, 128); g.quadraticCurveTo(96, 124, 128, 86); g.lineTo(128, 128); g.fill();
      g.save(); g.translate(178, 62); g.rotate(-0.28);
      g.fillRect(-36, -6, 72, 14); g.fillRect(-18, -20, 34, 16);
      for (const x of [-20, 22]) { g.beginPath(); g.arc(x, 11, 9, 0, 7); g.fill(); }
      g.restore();
      g.textAlign = "center"; g.textBaseline = "middle"; g.font = "900 40px system-ui, sans-serif"; g.fillText("JUMP", w / 2, 156);
    }, false);
    const signMat = new THREE.MeshStandardMaterial({ map: sign, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 0.22, color: 0xb4b4b4, roughness: 1, envMapIntensity: 0.4 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x3a3f49, roughness: 0.6 });
    const off = hw + (this.tv.gravel ? 2.2 : 3.2);
    for (const j of jumps) for (const side of [off, -off]) {
      const s = j.lip - j.length - 90, p = along(this.pts, this.tan, this.tv.step, s), post = new THREE.Group();
      const part = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; post.add(o); };
      part(new THREE.PlaneGeometry(2.8, 2.1), signMat, 0, 1.85, 0);
      part(new THREE.BoxGeometry(2.8, 2.1, 0.06), steel, 0, 1.85, -0.04);
      for (const x of [-1, 1]) part(new THREE.BoxGeometry(0.09, 0.8, 0.09), steel, x, 0.4, -0.04);
      post.position.copy(at(s, side, 0)); post.rotation.y = Math.atan2(-p.tx, p.ty);
      this.scene.add(post);
    }
  }

  // The 100 m and 50 m boards before every bend that needs braking, with an arrow the way it goes.
  buildBrakingBoards() {
    const W = 3.4, H = 2.6, LEGS = 0.8;
    const face = (metres, dir) => canvasTexture(256, 192, (g, w, h) => {
      g.fillStyle = "#f7f7f2"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "#d11a12"; g.lineWidth = 14; g.strokeRect(7, 7, w - 14, h - 14);
      g.fillStyle = "#14161c"; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "900 104px system-ui, sans-serif"; g.fillText(String(metres), w / 2, 68);
      g.save(); g.translate(w / 2, 142); if (dir === "left") g.scale(-1, 1);
      g.fillStyle = "#d11a12"; g.fillRect(-62, -10, 84, 20);
      g.beginPath(); g.moveTo(16, -30); g.lineTo(66, 0); g.lineTo(16, 30); g.fill();
      g.restore();
    }, false);
    const boards = brakingBoards(this.tv.kappa, this.tv.step);
    if (!boards.length) return;
    const off = this.tv.halfWidth + (this.tv.gravel ? 2.2 : 3.2); // past the kerb and well before the barrier
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    const place = (geo, mat, list) => {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((b, j) => {
        const t = this.tan[b.i];
        m.compose(this.edge(b.i, b.side * off, 0), q.setFromAxisAngle(up, Math.atan2(-t.x, t.y)), one); // facing the cars that come
        mesh.setMatrixAt(j, m);
      });
      mesh.frustumCulled = false; mesh.castShadow = true;
      this.scene.add(mesh);
    };
    const steel = new THREE.MeshStandardMaterial({ color: 0x3a3f49, roughness: 0.6 });
    place(new THREE.BoxGeometry(W, H, 0.06).translate(0, LEGS + H / 2, -0.04), steel, boards);
    for (const x of [-1.2, 1.2]) place(new THREE.BoxGeometry(0.09, LEGS, 0.09).translate(x, LEGS / 2, -0.04), steel, boards);
    for (const metres of BOARD_DISTANCES) for (const dir of ["left", "right"]) {
      const list = boards.filter(b => b.metres === metres && b.dir === dir);
      if (!list.length) continue;
      const map = face(metres, dir);
      // Matt and a little grey: a bright white sheet floods the glow at night and the figures drown in it.
      const mat = new THREE.MeshStandardMaterial({ map, color: 0xb4b4b4, roughness: 1, envMapIntensity: 0.4 });
      place(new THREE.PlaneGeometry(W, H).translate(0, LEGS + H / 2, 0), mat, list);
    }
  }

  // Wheel ruts and glossy puddles laid over the gravel as a transparent decal, 60 m of pattern repeated.
  buildRuts() {
    const n = this.pts.length, hw = this.tv.halfWidth;
    const tex = canvasTexture(256, 1024, (g, w, h) => {
      const r = rng(77);
      g.clearRect(0, 0, w, h);
      // Two ruts that wander a little, darker where the ground is churned.
      for (const u0 of [0.31, 0.69]) {
        let ph = r() * 6;
        for (let y = 0; y < h; y += 4) {
          ph += (r() - 0.5) * 0.25;
          const x = (u0 + Math.sin(y / 90 + ph) * 0.025) * w;
          const grad = g.createLinearGradient(x - 20, 0, x + 20, 0);
          grad.addColorStop(0, "rgba(20,18,14,0)"); grad.addColorStop(0.5, "rgba(20,18,14,0.42)"); grad.addColorStop(1, "rgba(20,18,14,0)");
          g.fillStyle = grad; g.fillRect(x - 20, y, 40, 4);
        }
      }
      // Puddles in the ruts and a few across the road: dark, hard-edged.
      for (let i = 0; i < 11; i++) {
        const u = r() < 0.7 ? (r() < 0.5 ? 0.31 : 0.69) + (r() - 0.5) * 0.06 : 0.2 + r() * 0.6;
        const cx = u * w, cy = r() * h, rx = 12 + r() * 20, ry = 34 + r() * 70;
        for (const wrap of [-h, 0, h]) {
          g.fillStyle = "rgba(24,28,32,0.88)";
          g.beginPath(); g.ellipse(cx, cy + wrap, rx, ry, 0, 0, 7); g.fill();
        }
      }
    });
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData.shared = false;
    this.rutMat = new THREE.MeshStandardMaterial({
      map: tex, transparent: true, depthWrite: false, roughness: 0.06, metalness: 0, envMapIntensity: 2.6,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const m = new THREE.Mesh(this.ribbon(0, n, -hw, hw, 0.026, 1 / 60), this.rutMat);
    m.receiveShadow = true; this.scene.add(m);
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
      const sharp = !this.tv.gravel && Math.abs(kappa[i]) > 0.0038;
      if (sharp && start < 0) start = Math.max(0, i - 4);
      if (!sharp && start >= 0) flush(Math.min(n, i + 4));
    }
    if (start >= 0) flush(n);
  }

  buildBarriers() {
    const n = this.pts.length, wall = this.tv.wall;
    this.texWall.repeat.set(1, 1);
    // On a gravel stage the barrier is an earth bank; elsewhere a concrete wall with advertising boards.
    const mat = this.tv.gravel
      ? new THREE.MeshStandardMaterial({ map: surface("forest-ground-diff", { colour: true, repeat: [1, 1] }), roughnessMap: surface("forest-ground-rough"), roughness: 1, color: 0x8a8478, side: THREE.DoubleSide })
      : new THREE.MeshStandardMaterial({ map: this.texWall, roughness: 0.6, side: THREE.DoubleSide }); // seen from behind it is still a wall
    const topMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.8 });
    for (const side of [1, -1]) {
      const pos = [], uv = [], idx = [];
      const H = 1.3;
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

  // Red and white tape on posts, just behind the barrier on both sides, as along a rally stage.
  buildTape() {
    const n = this.pts.length, wall = this.tv.wall, off = wall + 2.2;
    const tex = canvasTexture(64, 16, (g, w, h) => {
      g.fillStyle = "#f4f4f4"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#d9262b"; for (let x = -8; x < w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 16, 0); g.lineTo(x + 8, h); g.lineTo(x - 8, h); g.fill(); }
    });
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide });
    for (const side of [1, -1]) {
      const pos = [], uv = [], idx = [];
      for (let k = 0; k <= n; k++) {
        const lo = this.edge(k, side * off, 0.85), hi = this.edge(k, side * off, 1.1), u = k * this.tv.step / 2;
        pos.push(lo.x, lo.y, lo.z, hi.x, hi.y, hi.z); uv.push(u, 0, u, 1);
      }
      for (let k = 0; k < n; k++) { const a = 2 * k; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      this.scene.add(new THREE.Mesh(g, mat));
    }
    // A post every ten metres or so.
    const per = Math.max(1, Math.round(10 / this.tv.step));
    const postGeo = new THREE.CylinderGeometry(0.03, 0.04, 1.3, 5); postGeo.translate(0, 0.65, 0);
    const posts = new THREE.InstancedMesh(postGeo, new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 1 }), Math.ceil(n / per) * 2);
    const m = new THREE.Matrix4(); let c = 0;
    for (const side of [1, -1]) for (let k = 0; k < n; k += per) { const e = this.edge(k, side * off, 0); m.makeTranslation(e.x, e.y, e.z); posts.setMatrixAt(c++, m); }
    posts.count = c; posts.frustumCulled = false; this.scene.add(posts);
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
    const stands = [[200, -1, 190], [520, -1, 120], [L - 130, -1, 90, 14, 6], [L * 0.62, 1, 110, 14, 6]];
    this.standSpans = stands.map(([s, side, len]) => [side, s - len / 2 - 12, s + len / 2 + 12]); // kept clear of trees
    for (const s of stands) this.stand(...s);
  }

  buildGantry() {
    // The posts stand behind the barrier: the car cannot reach them, so it never drives through one.
    const W = this.tv.wall + 1;
    const g = new THREE.Group();
    const p = this.pts[0], t = this.tan[0];
    g.position.copy(toScene(p.x, p.y, 0));
    g.rotation.y = Math.atan2(t.y, t.x);
    const steel = new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.5, metalness: 0.5 });
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.7, 8.4, 0.7), steel);
      post.position.set(0, 4.2, s * W); post.castShadow = true; g.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.6, W * 2 + 1.4), steel);
    beam.position.set(0, 8.2, 0); beam.castShadow = true; g.add(beam);
    const bannerTex = canvasTexture(1024, 128, (c, w, h) => {
        c.fillStyle = "#101319"; c.fillRect(0, 0, w, h);
        c.fillStyle = "#fff"; c.font = "900 80px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText("APEX  GP", w / 2, h / 2 + 4);
        c.fillStyle = "#d9262b"; c.fillRect(0, h - 10, w, 10);
      }, true);
    bannerTex.repeat.set(Math.max(1, Math.round((W * 2 + 1.4) / 12.8)), 1); // the lettering keeps its proportions on the wide beam
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(W * 2 + 1.4, 1.6), new THREE.MeshBasicMaterial({ map: bannerTex }));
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
    World.spots ??= new Map();
    const spotKey = `${Math.round(this.tv.length)}:${n}`;
    let cached = World.spots.get(spotKey);
    const pines = cached ? cached.pines : [], broad = cached ? cached.broad : [];
    for (let tries = 0; !cached && pines.length + broad.length < 1500 && tries < 14000; tries++) {
      const base = this.pts[(r() * n) | 0], a = r() * Math.PI * 2, d = clear + Math.pow(r(), 1.8) * 520;
      const x = base.x + Math.cos(a) * d, y = base.y + Math.sin(a) * d;
      let ok = true;
      for (let i = 0; i < n; i += 2) { if (Math.hypot(this.pts[i].x - x, this.pts[i].y - y) < clear) { ok = false; break; } }
      if (!ok) continue;
      const spot = [x, y, 0.7 + r() * 0.9, r()];
      (r() < 0.62 ? pines : broad).push(spot);
    }
    // A wall of forest along the road, a few metres behind the barrier, except where the
    // grandstands are. Mostly conifers, and taller than the scattered ones.
    for (let tries = 0; !cached && tries < 9000 && pines.length + broad.length < 1500 + 3200; tries++) {
      const i = (r() * n) | 0, side = r() < 0.5 ? 1 : -1, off = wall + 5 + Math.pow(r(), 1.5) * 38;
      const s = i * this.tv.step;
      if ((this.standSpans || []).some(([sd, a, b]) => sd === side && s > a && s < b)) continue;
      const p = this.pts[i], t = this.tan[i];
      const x = p.x - t.y * off * side, y = p.y + t.x * off * side;
      let ok = true;
      for (let j = 0; j < n; j += 3) { if (Math.hypot(this.pts[j].x - x, this.pts[j].y - y) < wall + 3.5) { ok = false; break; } }
      if (!ok) continue;
      (r() < 0.8 ? pines : broad).push([x, y, 1.1 + r() * 0.8, r()]);
    }
    if (!cached) World.spots.set(spotKey, { pines, broad });
    if (this.tv.gravel) this.buildTrunks(pines);
    // Trees are two crossed, upright pictures each, drawn once on a canvas: conifers
    // and broad-leaved trees in a few shades. Cheap enough for thousands of them.
    const sprites = [this.treeSprite(0, 41), this.treeSprite(0, 42), this.treeSprite(1, 43), this.treeSprite(1, 44)];
    const quad = new THREE.BufferGeometry();
    const P = [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0, 0, 0, -0.5, 0, 0, 0.5, 0, 1, 0.5, 0, 1, -0.5];
    quad.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    quad.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
    quad.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0], 3));
    quad.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    const all = pines.map(t => [...t, 0]).concat(broad.map(t => [...t, 2]));
    this.treeMats = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    sprites.forEach((tex, k) => {
      const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1, metalness: 0 });
      this.treeMats.push(mat);
      const mine = all.filter((t, i) => (t[4] + (i % 2)) === k);
      if (!mine.length) return;
      const mesh = new THREE.InstancedMesh(quad, mat, mine.length);
      mine.forEach(([x, y, sc, v], i) => {
        const h = (kindHeight(k) * sc) * (0.85 + v * 0.5);
        m.compose(toScene(x, y, 0), q.setFromAxisAngle(up, v * 40), new THREE.Vector3(h * kindAspect(k), h, h * kindAspect(k)));
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, col.setHSL(0.02 * (v - 0.5), 0.0, 0.82 + 0.3 * v));
      });
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    });
  }

  // Real trunks, with a photographed bark, for the conifers closest to the road of a forest stage;
  // the painted trees stand behind and above them.
  buildTrunks(pines) {
    const n = this.pts.length, near = this.tv.wall + 24;
    const mine = pines.filter(([x, y]) => {
      for (let j = 0; j < n; j += 2) if (Math.hypot(this.pts[j].x - x, this.pts[j].y - y) < near) return true;
      return false;
    });
    if (!mine.length) return;
    const geo = new THREE.CylinderGeometry(0.16, 0.34, 1, 10, 1, true);
    geo.translate(0, 0.5, 0);
    const rep = [3, 6];
    const mat = new THREE.MeshStandardMaterial({
      map: surface("pine-bark-diff", { colour: true, repeat: rep }), normalMap: surface("pine-bark-nor_gl", { repeat: rep }),
      roughnessMap: surface("pine-bark-rough", { repeat: rep }), roughness: 1, color: 0xd2baa4,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, mine.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    mine.forEach(([x, y, sc, v], i) => {
      const h = 9 + 7 * v * sc, w = 1.0 + 0.6 * sc;
      m.compose(toScene(x, y, 0), q.identity(), s.set(w, h, w));
      mesh.setMatrixAt(i, m);
    });
    mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  // Ferns, shrubs and mossy rocks between the barrier and the trees of a forest stage.
  buildUndergrowth() {
    const r = rng(23), n = this.pts.length, wall = this.tv.wall;
    const spots = { fern_02: [], shrub_04: [], rock_moss_set_01: [] };
    const want = { fern_02: 900, shrub_04: 260, rock_moss_set_01: 40 };
    for (const [name, count] of Object.entries(want)) {
      for (let tries = 0; spots[name].length < count && tries < count * 8; tries++) {
        const i = (r() * n) | 0, side = r() < 0.5 ? 1 : -1, off = this.tv.halfWidth + 3.4 + Math.pow(r(), 1.2) * (wall - this.tv.halfWidth - 4.2); // clear of the road and its edge
        const p = this.pts[i], t = this.tan[i];
        const x = p.x - t.y * off * side, y = p.y + t.x * off * side;
        let ok = true;
        for (let j = 0; j < n; j += 3) { if (Math.hypot(this.pts[j].x - x, this.pts[j].y - y) < this.tv.halfWidth + 3) { ok = false; break; } }
        if (ok) spots[name].push([x, -y, 0.7 + r() * 0.7, r()]);
      }
    }
    // The models arrive a moment after the scene: a failure leaves the forest without them.
    const hs = PROP_HEIGHTS;
    for (const name in spots) {
      scatter(this.scene, name, hs[name], spots[name]).catch(e => console.warn(`prop ${name}:`, e.message));
    }
  }

  // One tree picture, 256 by 384 pixels, see-through around the leaves.
  treeSprite(kind, seed) {
    World.sprites ??= new Map();
    const key = `${kind}:${seed}`;
    if (World.sprites.has(key)) return World.sprites.get(key);
    const r = rng(seed);
    const t = canvasTexture(256, 384, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const leaf = (x, y, rad, hue, l) => {
        g.fillStyle = `hsl(${hue},${34 + r() * 18}%,${l}%)`;
        g.beginPath(); g.ellipse(x, y, rad, rad * 0.8, r() * 3, 0, 7); g.fill();
      };
      if (kind === 0) {
        g.fillStyle = "#3a2a1c"; g.fillRect(w / 2 - 5, h - 60, 10, 60);
        // Tiers of needles: wide at the bottom, narrow at the top, lit from the left.
        for (let tier = 0; tier < 9; tier++) {
          const y = h - 50 - tier * 34, half = 112 - tier * 11;
          for (let i = 0; i < 260; i++) {
            const k = r(), x = w / 2 + (k * 2 - 1) * half * (1 - (r() * 0.35)), yy = y - r() * 50 + Math.abs(k * 2 - 1) * 26;
            const lit = (1 - k) * 8 + r() * 10;
            leaf(x, yy, 4 + r() * 6, 108 + r() * 22, 12 + lit);
          }
        }
      } else {
        g.fillStyle = "#4a3624"; g.fillRect(w / 2 - 7, h - 170, 14, 170);
        g.lineWidth = 6; g.strokeStyle = "#4a3624";
        for (const dx of [-50, 0, 50]) { g.beginPath(); g.moveTo(w / 2, h - 150); g.lineTo(w / 2 + dx, h - 215); g.stroke(); }
        for (let i = 0; i < 1500; i++) {
          const a = r() * 6.283, d = Math.sqrt(r()) * 112, x = w / 2 + Math.cos(a) * d * 1.05, y = 170 + Math.sin(a) * d * 0.9;
          const lit = (1 - (x / w)) * 14 + (1 - y / 280) * 10 + r() * 10;
          leaf(x, y, 5 + r() * 9, 78 + r() * 40, 14 + lit);
        }
      }
    });
    t.userData.shared = true;
    World.sprites.set(key, t);
    return t;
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
    this.sunDirection = (this.sunDirection || new THREE.Vector3()).set(...t.sunPos).normalize();
    this.sun.color.setHex(t.sun); this.sun.intensity = t.sunI;
    this.hemi.color.setHex(t.hemiSky); this.hemi.groundColor.setHex(t.hemiGround); this.hemi.intensity = t.hemiI;
    this.scene.fog.color.setHex(t.fog); this.scene.fog.near = t.fogNear || 300; this.scene.fog.far = t.fogFar;
    // Mist between the trunks of the forest stage: the trees fade into it after a couple of hundred metres.
    if (this.tv.gravel) { this.scene.fog.near = Math.min(this.scene.fog.near, 8); this.scene.fog.far = Math.min(this.scene.fog.far, t.rain ? 230 : 650); }
    this.groundMat.color.setHex(name === "night" ? 0x1b2218 : this.tv.gravel ? 0x8a8478 : 0x6f7b58);
    this.treeMats.forEach(m => m.color.setHex(name === "night" ? 0x2a4636 : 0xffffff));
    this.lampHeads.material.color.setHex(t.lamps > 0.5 ? 0xffe6b0 : 0x6b6558);
    this.lampLight.intensity = t.lamps > 0.5 ? 900 : 0;
    this.renderer.toneMappingExposure = t.exposure;
    this.nightMode = t.lights;
    this.setWet(!!t.rain);
    this.rainOn = !!t.rain;
    this.applySky(name);
  }

  // A wet road is darker and glossy, the grass and trees darker too.
  setWet(on) {
    const m = this.road && this.road.material;
    if (m) {
      m.roughness = on ? 0.42 : 1; m.envMapIntensity = on ? 2.2 : 1;
      m.color.setHex(this.tv.gravel ? (on ? 0x8d8c88 : 0xc8c2b8) : on ? 0x6c6f72 : 0xb0b0b0);
    }
    if (this.rutMat) this.rutMat.opacity = on ? 1 : 0.4; // puddles shrink to damp patches when dry
    if (this.runoffMat) this.runoffMat.color.setHex(on ? 0x6f7d68 : this.tv.gravel ? 0x8a8478 : 0xffffff);
    if (this.groundMat && this.timeName !== "night") this.groundMat.color.setHex(on ? 0x3f4a36 : this.tv.gravel ? 0x8a8478 : 0x6f7b58);
  }

  // The photographic sky: background, reflections, the direction of the sun and the
  // haze colour all come from one panorama. Until it has loaded (or if it cannot be
  // loaded) the painted sky stays.
  applySky(name) {
    const apply = r => {
      if (this.timeName !== name || this.disposed) return;
      // Rain: a flat grey overcast drawn by the painted sky; only the lighting comes from the panorama.
      this.sky.visible = !!TIMES[name].rain;
      this.scene.background = TIMES[name].rain ? null : r.background;
      this.scene.environment = r.env;
      this.scene.environmentIntensity = TIMES[name].envI;
      this.scene.backgroundIntensity = TIMES[name].bgI;
      this.sunDirection.copy(r.sunDir);
      this.scene.fog.color.copy(r.haze).multiplyScalar(TIMES[name].fogK);
      if (TIMES[name].rain) this.scene.fog.color.lerp(new THREE.Color(0x8d979d), 0.65);
      this.hemi.intensity = TIMES[name].hemiI * 0.3;
    };
    const skyName = TIMES[name].skyFrom || name; // the rain uses the overcast-looking day panorama, darkened
    const have = peekSky(skyName);
    if (have) { apply(have); return; }
    this.sky.visible = true;
    this.scene.background = null; this.scene.environment = null;
    loadSky(skyName, this.renderer).then(apply).catch(e => console.warn("sky panorama not loaded:", e));
  }

  follow(pos) {
    const snap = 1; // snap the shadow box to whole metres so the shadows do not shimmer
    const x = Math.round(pos.x / snap) * snap, z = Math.round(pos.z / snap) * snap;
    this.sun.target.position.set(x, 0, z);
    this.sun.position.set(x + this.sunDirection.x * 150, this.sunDirection.y * 150, z + this.sunDirection.z * 150);
    this.sun.target.updateMatrixWorld();
    this.lampLight.position.set(pos.x, 14, pos.z);
    this.sky.position.copy(pos);
  }

  // The size of the shadow map: smaller is faster.
  setShadowSize(n) {
    if (this.sun.shadow.mapSize.x === n) return;
    this.sun.shadow.mapSize.set(n, n);
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
  }

  // Frees the GPU memory of this circuit before another one replaces it.
  dispose() {
    this.disposed = true;
    if (this.sun.shadow.map) this.sun.shadow.map.dispose();
    const seen = new Set();
    this.scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      for (const m of [].concat(o.material || [])) {
        if (seen.has(m)) continue;
        seen.add(m);
        for (const k in m) if (m[k] && m[k].isTexture && !m[k].userData.shared) m[k].dispose();
        m.dispose();
      }
    });
    // The panoramas and the surface textures are shared by every scene: keep them.
    this.scene.background = null; this.scene.environment = null;
    this.scene.clear();
  }
}
