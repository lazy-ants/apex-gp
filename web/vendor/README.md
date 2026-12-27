# Vendored three.js

`three.min.js` is three.js 0.188.0 (MIT, see `three.LICENSE.txt`), reduced with esbuild to the
classes the game uses, plus `DataUtils`, the `HDRLoader` example loader for the HDR skies and the `GLTFLoader` for the forest props.

Rebuild it with `scripts/build-vendor.sh` after using a new `THREE.<Name>` in `web/*.js`.
`node scripts/check-vendor.mjs` (also run in CI) fails if a class the page uses is missing.
