// Particles: tyre smoke, dust, sparks and exhaust flames. Two point clouds, one
// with normal blending and one additive, updated on the CPU.
import * as THREE from "./vendor/three.min.js";

const VERT = `
attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
varying float vAlpha; varying vec3 vColor;
uniform float uScale;
void main(){
  vAlpha = aAlpha; vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
varying float vAlpha; varying vec3 vColor;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.05, d) * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor, a);
}`;

class Cloud {
  constructor(max, additive) {
    this.max = max;
    this.p = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.color = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max).fill(1);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
    this.a0 = new Float32Array(max);
    this.grav = new Float32Array(max); this.drag = new Float32Array(max);
    this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aColor", new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 600 } },
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
  }

  emit(x, y, z, vx, vy, vz, life, s0, s1, a0, r, g, b, grav = 0, drag = 0.5) {
    const i = this.next; this.next = (this.next + 1) % this.max;
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3);
    this.life[i] = this.maxLife[i] = life;
    this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = a0;
    this.color.set([r, g, b], i * 3);
    this.grav[i] = grav; this.drag[i] = drag;
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const k = 1 - Math.max(this.life[i], 0) / this.maxLife[i];
      const d = Math.exp(-this.drag[i] * dt);
      const j = i * 3;
      this.v[j] *= d; this.v[j + 1] = this.v[j + 1] * d - this.grav[i] * dt; this.v[j + 2] *= d;
      this.p[j] += this.v[j] * dt; this.p[j + 1] += this.v[j + 1] * dt; this.p[j + 2] += this.v[j + 2] * dt;
      if (this.p[j + 1] < 0.02 && this.grav[i] > 0) { this.p[j + 1] = 0.02; this.v[j + 1] *= -0.3; }
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * k;
      this.alpha[i] = this.a0[i] * (1 - k) * (1 - k * 0.3) * Math.min(k * 12, 1);
    }
    for (const a of ["position", "aSize", "aAlpha", "aColor"]) this.geo.attributes[a].needsUpdate = true;
  }
}

// Dark marks the tyres leave on the tarmac when they slide or lock. A ring of
// flat quads laid on the road, the oldest replaced first.
export class Skids {
  constructor(scene, max = 2600) {
    const g = new THREE.PlaneGeometry(0.3, 1.0);
    g.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: true });
    this.mesh = new THREE.InstancedMesh(g, mat, max);
    this.mesh.frustumCulled = false;
    this.max = max; this.next = 0;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.up = new THREE.Vector3(0, 1, 0);
    this.hide = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, this.hide);
    scene.add(this.mesh);
    this.last = [null, null, null, null];
  }

  // One mark under wheel w at x, z, pointing along the direction of travel (angle in the scene).
  add(w, x, z, angle, strength) {
    const l = this.last[w];
    if (l && Math.hypot(x - l.x, z - l.z) < 0.6) return;
    const len = l ? Math.min(Math.hypot(x - l.x, z - l.z), 1.6) : 0.6;
    this.last[w] = { x, z };
    this.q.setFromAxisAngle(this.up, angle);
    this.m.compose(new THREE.Vector3(x, 0.034, z), this.q, new THREE.Vector3(1, 1, len * 1.15));
    this.mesh.setMatrixAt(this.next, this.m);
    this.next = (this.next + 1) % this.max;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  // The wheel is not marking any more: the next mark starts a new line.
  lift(w) { this.last[w] = null; }

  clear() {
    for (let i = 0; i < this.max; i++) this.mesh.setMatrixAt(i, this.hide);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.last.fill(null); this.next = 0;
  }
}

// Dust and pollen drifting in the air around the camera. Near ones are far out of focus, so
// they swell into soft discs with a bright rim, like the bokeh of a fast lens.
const MOTE_VERT = `
attribute float aSize; attribute float aAlpha;
varying float vAlpha; varying float vBokeh;
uniform float uScale;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dist = max(-mv.z, 0.1);
  float px = min(aSize * uScale / dist, 140.0);
  gl_PointSize = px;
  vBokeh = clamp((px - 6.0) / 50.0, 0.0, 1.0);
  vAlpha = aAlpha * smoothstep(0.6, 2.5, dist) * (1.0 - smoothstep(13.0, 17.0, dist)) / (1.0 + px * 0.006);
  gl_Position = projectionMatrix * mv;
}`;
const MOTE_FRAG = `
varying float vAlpha; varying float vBokeh;
uniform vec3 uColor;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float soft = smoothstep(1.0, 0.0, d);
  float disc = smoothstep(1.0, 0.92, d) * (0.45 + 0.55 * smoothstep(0.55, 0.95, d));
  float a = mix(soft, disc, vBokeh) * vAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, a);
}`;

class Motes {
  constructor(scene, count = 150) {
    this.n = count; this.box = 8;
    this.p = new Float32Array(count * 3); this.size = new Float32Array(count); this.alpha = new Float32Array(count);
    this.seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.p[i * 3] = (Math.random() - 0.5) * 2 * this.box; this.p[i * 3 + 1] = 0.3 + Math.random() * 4.5; this.p[i * 3 + 2] = (Math.random() - 0.5) * 2 * this.box;
      this.size[i] = 0.03 + Math.random() * Math.random() * 0.34;
      this.alpha[i] = 0.6 + Math.random() * 0.9; this.seed[i] = Math.random() * 100;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uScale: { value: 600 }, uColor: { value: new THREE.Color(1, 0.88, 0.65) } },
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.visible = true;
    scene.add(this.points);
  }

  // Keeps the motes in a box that follows the camera; each one wanders a little on its own.
  update(cam, dt, time, night) {
    this.points.visible = this.visible;
    if (!this.visible) return;
    const out = this.geo.attributes.position.array, B = this.box, W = 2 * B;
    for (let i = 0; i < this.n; i++) {
      const s = this.seed[i];
      this.p[i * 3] += (0.35 + Math.sin(time * 0.3 + s) * 0.25) * dt;
      this.p[i * 3 + 1] += Math.sin(time * 0.5 + s * 1.7) * 0.12 * dt;
      this.p[i * 3 + 2] += Math.cos(time * 0.27 + s * 0.6) * 0.2 * dt;
      // wrap around the camera so there are always motes close to the lens
      for (const k of [0, 2]) {
        const c = k === 0 ? cam.x : cam.z;
        let v = this.p[i * 3 + k] - c;
        v = ((v + B) % W + W) % W - B;
        this.p[i * 3 + k] = c + v;
        out[i * 3 + k] = c + v;
      }
      out[i * 3 + 1] = Math.max(0.15, this.p[i * 3 + 1]);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.mat.uniforms.uColor.value.set(night ? 0.7 : 1, night ? 0.78 : 0.88, night ? 1 : 0.65);
  }
}

// Rain: streaks that fall in a box around the camera. The whole motion is computed in the
// vertex shader from the time, so the CPU does nothing per frame but set two uniforms.
const RAIN_VERT = `
attribute vec3 aBase; attribute float aEnd;
uniform vec3 uCam; uniform float uTime; uniform vec3 uVel; uniform float uAlpha;
varying float vAlpha;
void main(){
  vec3 p = aBase + uVel * uTime;
  p.x = mod(p.x - uCam.x + 16.0, 32.0) - 16.0 + uCam.x;
  p.z = mod(p.z - uCam.z + 16.0, 32.0) - 16.0 + uCam.z;
  p.y = mod(p.y, 20.0);
  p -= uVel * 0.03 * aEnd;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float dist = -mv.z;
  vAlpha = uAlpha * (1.0 - aEnd * 0.85) * smoothstep(0.5, 3.0, dist) * (1.0 - smoothstep(14.0, 24.0, dist));
  gl_Position = projectionMatrix * mv;
}`;
const RAIN_FRAG = `varying float vAlpha; void main(){ if (vAlpha < 0.01) discard; gl_FragColor = vec4(0.78, 0.84, 0.9, vAlpha); }`;

class Rain {
  constructor(scene, count = 1600) {
    const base = new Float32Array(count * 6), end = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 32, y = Math.random() * 20, z = (Math.random() - 0.5) * 32;
      base.set([x, y, z, x, y, z], i * 6);
      end[i * 2] = 0; end[i * 2 + 1] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 6), 3));
    g.setAttribute("aBase", new THREE.BufferAttribute(base, 3));
    g.setAttribute("aEnd", new THREE.BufferAttribute(end, 1));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG, transparent: true, depthWrite: false,
      uniforms: { uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uVel: { value: new THREE.Vector3(-2.5, -24, 1.5) }, uAlpha: { value: 0.5 } },
    });
    this.lines = new THREE.LineSegments(g, this.mat);
    this.lines.frustumCulled = false; this.lines.visible = false;
    scene.add(this.lines);
  }

  update(cam, time, on, night) {
    this.lines.visible = on;
    if (!on) return;
    const u = this.mat.uniforms;
    u.uCam.value.copy(cam); u.uTime.value = time % 1000;
    u.uAlpha.value = night ? 0.3 : 0.5;
  }
}

export class Effects {
  constructor(scene) {
    this.skids = new Skids(scene);
    this.smoke = new Cloud(1400, false);
    this.glow = new Cloud(700, true);
    scene.add(this.smoke.points, this.glow.points);
    this.motes = new Motes(scene);
    this.rain = new Rain(scene);
  }

  resize(heightPx) {
    const s = heightPx * 0.9;
    this.smoke.mat.uniforms.uScale.value = s;
    this.glow.mat.uniforms.uScale.value = s;
    this.motes.mat.uniforms.uScale.value = s;
  }

  // Smoke from a tyre. Amount is 0..1.
  tyreSmoke(x, y, z, vx, vz, amount, dust) {
    const r = Math.random;
    const col = dust ? [0.55, 0.45, 0.32] : [0.86, 0.86, 0.88];
    this.smoke.emit(x + (r() - 0.5) * 0.3, y + 0.15, z + (r() - 0.5) * 0.3,
      vx * 0.25 + (r() - 0.5) * 1.5, 0.8 + r() * 1.6, vz * 0.25 + (r() - 0.5) * 1.5,
      0.9 + r() * 0.9, 0.9 + amount, 3 + amount * 3, (dust ? 0.45 : 0.28) * (0.4 + amount * 0.6), col[0], col[1], col[2], -0.2, 1.2);
  }

  sparks(x, y, z, vx, vz, count, power = 1) {
    const r = Math.random;
    for (let i = 0; i < count; i++) {
      const a = 8 + r() * 14 * power;
      this.glow.emit(x, y + 0.1, z, vx * 0.3 + (r() - 0.5) * a, 1 + r() * 5 * power, vz * 0.3 + (r() - 0.5) * a,
        0.25 + r() * 0.45, 0.28, 0.06, 1, 1, 0.65 + r() * 0.25, 0.2, 9.8, 0.8);
    }
  }

  flame(x, y, z, vx, vz) {
    const r = Math.random;
    this.glow.emit(x, y, z, vx * 0.5 + (r() - 0.5) * 2, (r() - 0.3) * 1.5, vz * 0.5 + (r() - 0.5) * 2,
      0.18 + r() * 0.12, 0.7, 0.1, 0.9, 1, 0.55, 0.1, 0, 3);
  }

  update(dt) { this.smoke.update(dt); this.glow.update(dt); }
}
