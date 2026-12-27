// Basic accessibility of the page markup: every button has a name a screen reader can say, the drawing
// canvases are hidden from it (the map is described), and the overlays are labelled dialogs.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "web");
const html = readFileSync(join(root, "index.html"), "utf8");
const main = readFileSync(join(root, "main.js"), "utf8");

for (const [, attrs, text] of html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)) {
  const named = /aria-label="[^"]+"/.test(attrs) || /[A-Za-z]{3,}/.test(text.replace(/<[^>]+>/g, ""));
  assert.ok(named, `a button without a readable name: <button${attrs}>${text}</button>`);
}
for (const [, attrs] of html.matchAll(/<canvas([^>]*)>/g)) {
  assert.ok(/aria-hidden="true"/.test(attrs) || (/role="img"/.test(attrs) && /aria-label="[^"]+"/.test(attrs)), `a canvas that is neither hidden nor described: <canvas${attrs}>`);
}
for (const [, attrs] of html.matchAll(/<div class="overlay"([^>]*)>/g)) {
  assert.ok(/role="(alert)?dialog"/.test(attrs) && /aria-modal="true"/.test(attrs) && /aria-label="[^"]+"/.test(attrs), `an overlay that is not a labelled dialog: ${attrs}`);
}
// The chips built by the menu say which one is selected.
assert.ok(/aria-pressed/.test(main), "the menu chips set aria-pressed");
console.log("a11y test passed");
