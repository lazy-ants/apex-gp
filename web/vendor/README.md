# Vendored three.js

`three.min.js` is three.js 0.188.0 (MIT, see `three.LICENSE.txt`), reduced to the
classes the game uses with esbuild:

```sh
npm pack three@0.188.0 && tar xzf three-0.188.0.tgz
# entry.js: export { <the names listed by  grep -ohE "THREE\.[A-Za-z0-9]+" web/*.js> } from "./package/build/three.module.js";
npx esbuild entry.js --bundle --minify --format=esm --outfile=web/vendor/three.min.js
```

If a new class is needed, add it to the entry and bundle again.
