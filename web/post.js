// Post-processing: the scene is drawn into a floating point buffer, the bright
// parts are blurred into a bloom, and one final pass adds speed blur, a little
// lens colour fringing, film tone mapping and grain. If the browser cannot
// render to floating point targets the game falls back to drawing straight to
// the screen.
import * as THREE from "./vendor/three.min.js";

const VERT = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const BRIGHT = `
varying vec2 vUv; uniform sampler2D tex; uniform float threshold;
void main() {
  vec3 c = min(texture2D(tex, vUv).rgb, vec3(4.0)); // keep one blazing pixel (the sun, the moon) from flooding the glow
  float l = max(c.r, max(c.g, c.b));
  float k = clamp((l - threshold) / max(l, 1e-4), 0.0, 1.0);
  gl_FragColor = vec4(c * k * k, 1.0);
}`;

const BLUR = `
varying vec2 vUv; uniform sampler2D tex; uniform vec2 dir;
void main() {
  vec3 s = texture2D(tex, vUv).rgb * 0.2270270270;
  s += (texture2D(tex, vUv + dir * 1.3846153846).rgb + texture2D(tex, vUv - dir * 1.3846153846).rgb) * 0.3162162162;
  s += (texture2D(tex, vUv + dir * 3.2307692308).rgb + texture2D(tex, vUv - dir * 3.2307692308).rgb) * 0.0702702703;
  gl_FragColor = vec4(s, 1.0);
}`;

const FINAL = `
varying vec2 vUv;
uniform sampler2D scene, bloom0, bloom1, bloom2, bloom3;
uniform float grade, exposure, bloomAmount, blur, time, grain, aspect, dof, focusR;
uniform vec2 focus;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 d = vUv - vec2(0.5, 0.47);
  float r = length(d * vec2(aspect, 1.0));
  // Speed blur: samples along the line to the vanishing point, stronger at the edges.
  vec3 col = vec3(0.0);
  float amount = blur * smoothstep(0.12, 0.8, r);
  // Colour fringing grows towards the corners.
  vec2 ca = d * 0.004 * r;
  if (amount < 0.0004) {
    // No speed blur (standing still, the menu, slow driving): one tap instead of eight, the same picture.
    col = vec3(texture2D(scene, vUv + ca).r, texture2D(scene, vUv).g, texture2D(scene, vUv - ca).b);
  } else {
    const int N = 8;
    for (int i = 0; i < N; i++) {
      float t = float(i) / float(N - 1);
      vec2 uv = vUv - d * amount * t;
      col += vec3(texture2D(scene, uv + ca).r, texture2D(scene, uv).g, texture2D(scene, uv - ca).b);
    }
    col /= float(N);
  }
  // Depth of field: the car stays sharp and everything away from it melts into a soft blur.
  // A golden-angle spiral of samples gives round, even bokeh.
  if (dof > 0.001) {
    float away = smoothstep(focusR, focusR + 0.4, length((vUv - focus) * vec2(aspect, 1.0)));
    float rad = dof * away;
    if (rad > 0.0004) {
      vec3 acc = col; float wsum = 1.0;
      for (int i = 1; i <= 16; i++) {
        float fi = float(i);
        float ang = fi * 2.39996323, rr = sqrt(fi / 16.0) * rad;
        vec2 o = vec2(cos(ang) / aspect, sin(ang)) * rr;
        vec3 s = texture2D(scene, vUv + o).rgb;
        float w = 1.0 + max(max(s.r, s.g), s.b) * 0.6; // bright spots bloom into discs
        acc += s * w; wsum += w;
      }
      col = mix(col, acc / wsum, smoothstep(0.0004, 0.002, rad));
    }
  }
  vec3 b = texture2D(bloom0, vUv).rgb * 0.5 + texture2D(bloom1, vUv).rgb * 0.8 + texture2D(bloom2, vUv).rgb * 1.0 + texture2D(bloom3, vUv).rgb * 1.2;
  col += b * bloomAmount;
  col *= exposure;
  col = aces(col);
  // Colour grade: richer colour (muted tones gain the most), cool shadows against warm highlights
  // and a gentle S-curve for contrast, so the picture is not flat and grey.
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float chroma = max(max(col.r, col.g), col.b) - min(min(col.r, col.g), col.b);
  col = mix(vec3(luma), col, 1.0 + grade * (0.55 + 0.9 * (1.0 - smoothstep(0.0, 0.5, chroma))));
  col *= mix(vec3(0.96, 1.0, 1.05), vec3(1.07, 1.0, 0.9), smoothstep(0.1, 0.75, luma)) * grade + (1.0 - grade);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.45 * grade);
  // Vignette and grain are applied after tone mapping, as a lens and film would.
  col *= 1.0 - 0.38 * smoothstep(0.45, 1.05, r);
  col += (hash(vUv * 1000.0 + time) - 0.5) * grain;
  gl_FragColor = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0);
}`;

export class Post {
  constructor(renderer) {
    this.renderer = renderer;
    this.enabled = false;
    this.useFx = true; // the quality setting can switch the effects off
    this.bloomAmount = 0.4;
    this.threshold = 1.25;
    try {
      this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
      this.quad.frustumCulled = false;
      this.scene = new THREE.Scene();
      this.scene.add(this.quad);
      const mat = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
      this.bright = mat(BRIGHT, { tex: { value: null }, threshold: { value: this.threshold } });
      this.blurMat = mat(BLUR, { tex: { value: null }, dir: { value: new THREE.Vector2() } });
      this.final = mat(FINAL, {
        scene: { value: null }, bloom0: { value: null }, bloom1: { value: null }, bloom2: { value: null }, bloom3: { value: null },
        grade: { value: 0.65 }, exposure: { value: 1 }, bloomAmount: { value: this.bloomAmount }, blur: { value: 0 }, time: { value: 0 }, grain: { value: 0.016 }, aspect: { value: 1 }, dof: { value: 0 }, focusR: { value: 0.18 }, focus: { value: new THREE.Vector2(0.5, 0.5) },
      });
      this.enabled = renderer.capabilities.isWebGL2 !== false;
    } catch (e) {
      console.warn("post-processing is off:", e);
    }
    this.targets = null;
  }

  target(w, h, samples = 0) {
    return new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: samples > 0, samples });
  }

  // w, h are the size of the drawing buffer in device pixels.
  setSize(w, h) {
    if (!this.enabled) return;
    if (this.targets && this.size && this.size[0] === w && this.size[1] === h && this.useFx) return; // nothing changed
    if (this.targets) { this.targets.scene.dispose(); this.targets.bright.dispose(); this.targets.a.forEach(t => t.dispose()); this.targets.b.forEach(t => t.dispose()); }
    this.targets = null;
    this.size = [w, h];
    if (!this.useFx) return; // the low quality levels draw straight to the screen: no buffers to pay for
    const sizes = [1, 2, 3, 4].map(i => [Math.max(2, w >> i), Math.max(2, h >> i)]);
    this.targets = {
      scene: this.target(w, h, 4),
      bright: this.target(sizes[0][0], sizes[0][1]),
      a: sizes.map(([x, y]) => this.target(x, y)),
      b: sizes.map(([x, y]) => this.target(x, y)),
    };
    this.final.uniforms.aspect.value = w / h;
  }

  pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  // speed is in m/s; it drives the blur at the edges of the picture.
  render(scene, camera, { speed = 0, time = 0, dof = 0, focus = null, focusR = 0.18 } = {}) {
    const r = this.renderer;
    if (!this.enabled || !this.useFx || !this.targets) { r.setRenderTarget(null); r.render(scene, camera); return; }
    const T = this.targets;
    const tone = r.toneMapping;
    r.toneMapping = THREE.NoToneMapping;
    r.setRenderTarget(T.scene);
    r.render(scene, camera);
    r.toneMapping = tone;

    this.bright.uniforms.tex.value = T.scene.texture;
    this.pass(this.bright, T.bright);
    let src = T.bright;
    for (let i = 0; i < 4; i++) {
      const w = T.a[i].width, h = T.a[i].height;
      this.blurMat.uniforms.tex.value = src.texture; this.blurMat.uniforms.dir.value.set(1 / w, 0);
      this.pass(this.blurMat, T.a[i]);
      this.blurMat.uniforms.tex.value = T.a[i].texture; this.blurMat.uniforms.dir.value.set(0, 1 / h);
      this.pass(this.blurMat, T.b[i]);
      src = T.b[i];
    }
    const u = this.final.uniforms;
    u.scene.value = T.scene.texture;
    u.bloom0.value = T.b[0].texture; u.bloom1.value = T.b[1].texture; u.bloom2.value = T.b[2].texture; u.bloom3.value = T.b[3].texture;
    u.exposure.value = r.toneMappingExposure;
    u.blur.value = Math.min(0.045, Math.max(0, speed - 45) / 5000);
    u.time.value = time % 100;
    u.dof.value = dof; u.focusR.value = focusR; if (focus) u.focus.value.set(focus[0], focus[1]);
    this.pass(this.final, null);
  }
}
