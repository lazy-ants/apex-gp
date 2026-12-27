// Photographed 3D props for the forest stage: ferns, shrubs and mossy rocks.
// Each is a small glTF model (CC0, see assets/CREDITS.md) loaded once and drawn
// as instances, so a few hundred of them cost a handful of draw calls.
import * as THREE from "./vendor/three.min.js";
import { GLTFLoader } from "./vendor/three.min.js";

// The height in metres each model is scaled to, and a way to fetch them all before the first scene.
export const PROP_HEIGHTS = { fern_02: 1.4, shrub_04: 2.2, rock_moss_set_01: 0.9 };
export const preloadProps = () => Promise.all(Object.entries(PROP_HEIGHTS).map(([name, h]) => loadProp(name, h)));

const loader = new GLTFLoader();
const cache = new Map();

// The meshes of a model with their own transform baked in, scaled so the model is `height` metres tall.
export function loadProp(name, height) {
  if (!cache.has(name)) {
    cache.set(name, loader.loadAsync(`assets/props/${name}/${name}.gltf`).then(gltf => {
      gltf.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const k = height / Math.max(box.max.y - box.min.y, 1e-3);
      const parts = [];
      gltf.scene.traverse(o => {
        if (!o.isMesh) return;
        const g = o.geometry.clone();
        g.applyMatrix4(new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(0, -box.min.y, 0)).multiply(o.matrixWorld));
        const m = o.material;
        for (const key in m) if (m[key] && m[key].isTexture) m[key].userData.shared = true;
        if (m.alphaTest > 0) m.side = THREE.DoubleSide;
        parts.push({ geometry: g, material: m });
      });
      return parts;
    }));
  }
  return cache.get(name);
}

// Scatters `spots` ([x, z, scale, turn]) of one model into the scene.
export async function scatter(scene, name, height, spots) {
  if (!spots.length) return;
  const parts = await loadProp(name, height);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3();
  for (const { geometry, material } of parts) {
    const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
    spots.forEach(([x, z, sc, turn], i) => {
      m.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, turn * 6.283), s.set(sc, sc, sc));
      mesh.setMatrixAt(i, m);
    });
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}
