// Every THREE.<Name> the page scripts use must be exported by the trimmed
// three.js bundle. A missing class only fails in the browser, when the scene is
// built, so check it here.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";

const web = join(dirname(fileURLToPath(import.meta.url)), "..", "web");
const THREE = await import(pathToFileURL(join(web, "vendor", "three.min.js")).href);
const used = new Set();
for (const f of readdirSync(web).filter(f => f.endsWith(".js"))) {
  for (const m of readFileSync(join(web, f), "utf8").matchAll(/THREE\.([A-Za-z0-9_]+)/g)) used.add(m[1]);
}
const missing = [...used].filter(n => !(n in THREE));
assert.deepEqual(missing, [], `three.js classes used but not in web/vendor/three.min.js: ${missing.join(", ")}`);
// Named imports (not THREE.<Name>) in the page scripts.
for (const n of ["HDRLoader", "GLTFLoader", "DataUtils"]) assert.ok(n in THREE, `${n} is missing from web/vendor/three.min.js`);
console.log(`vendor check passed (${used.size} names)`);
