// Loads and caches the photographic assets: sky panoramas and surface textures.
// Everything is cached for the life of the page, so changing the light or the
// track never loads or processes anything twice.
import * as THREE from "./vendor/three.min.js";
import { HDRLoader, DataUtils } from "./vendor/three.min.js";

const skyCache = new Map();
const texCache = new Map();
const textureLoader = new THREE.TextureLoader();

// Fetches and decodes pictures ahead of time, so that the first scene which uses them does not wait for
// the network. A picture that fails to load is skipped: the scene asks for it again when it needs it.
export function preloadImages(urls, onEach = () => {}) {
  return Promise.all(urls.map(async url => {
    try { const img = new Image(); img.src = url; await img.decode(); } catch { /* skipped */ }
    onEach();
  }));
}
export const SURFACE_URLS = ["asphalt", "grass", "gravel-road", "forest-ground", "pine-bark"].flatMap(n => ["diff", "nor_gl", "rough"].map(k => `assets/${n}-${k}.jpg`));

// A repeating surface texture, shared by every scene.
export function surface(name, { colour = false, repeat = [1, 1] } = {}) {
  const key = name + (colour ? ":c" : "");
  if (!texCache.has(key)) {
    const t = textureLoader.load(`assets/${name}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    t.repeat.set(...repeat);
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    t.userData.shared = true;
    texCache.set(key, t);
  }
  return texCache.get(key);
}

// What the renderer needs from a panorama: the picture, light for the paint and
// the road, the direction of the sun and the colour of the haze at the horizon.
// The prefiltered reflections live in render targets, which a lost graphics context does not
// bring back: forget the panoramas so that the next scene prepares them again.
export function resetSkies() { skyCache.clear(); }

export function peekSky(name) { return skyCache.get(name)?.result ?? null; }

export function loadSky(name, renderer) {
  if (!skyCache.has(name)) {
    const entry = { result: null };
    entry.promise = new HDRLoader().loadAsync(`assets/sky-${name}.hdr`).then(async tex => {
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.userData.shared = true;
      const info = analyse(tex);
      // Prefiltering the panorama for reflections takes a moment: let a frame go by first.
      await new Promise(r => requestAnimationFrame(r));
      const pm = new THREE.PMREMGenerator(renderer);
      const env = pm.fromEquirectangular(tex).texture;
      env.userData.shared = true;
      pm.dispose();
      entry.result = { background: tex, env, ...info };
      return entry.result;
    });
    entry.promise.catch(() => skyCache.delete(name)); // a failed download can be tried again
    skyCache.set(name, entry);
  }
  return skyCache.get(name).promise;
}

// Finds the sun (the brightest spot) and the colour of the air at the horizon.
export function analyse(tex) {
  const { data, width: w, height: h } = tex.image;
  const half = data instanceof Uint16Array;
  const val = i => (half ? DataUtils.fromHalfFloat(data[i]) : data[i]);
  let best = -1, br = 0, bc = 0;
  for (let r = 0; r < h / 2; r++) {
    for (let c = 0; c < w; c++) {
      const i = (r * w + c) * 4;
      const l = val(i) + val(i + 1) + val(i + 2);
      if (l > best) { best = l; br = r; bc = c; }
    }
  }
  // Row 0 is the top of the picture, the zenith.
  const el = (0.5 - (br + 0.5) / h) * Math.PI, az = ((bc + 0.5) / w - 0.5) * 2 * Math.PI;
  const sun = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();
  const band = Math.max(2, Math.round(h * 5 / 180)), mid = h / 2;
  let r = 0, g = 0, b = 0, n = 0;
  for (let row = Math.floor(mid - band); row < mid; row++) {
    for (let c = 0; c < w; c += 4) {
      const i = (row * w + c) * 4;
      r += Math.min(val(i), 2); g += Math.min(val(i + 1), 2); b += Math.min(val(i + 2), 2); n++;
    }
  }
  return { sunDir: sun, haze: new THREE.Color(r / n, g / n, b / n), sunStrength: best / 3 };
}
