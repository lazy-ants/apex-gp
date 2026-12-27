#!/usr/bin/env bash
# Rebuilds web/vendor/three.min.js: three.js reduced to the classes the page uses,
# plus the HDR and glTF loaders. Run it after using a new THREE.<Name> in web/*.js, then
# run `node scripts/check-vendor.mjs`.
set -euo pipefail
VERSION=0.188.0
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
npm pack "three@$VERSION" --silent >/dev/null
tar xzf "three-$VERSION.tgz"
names=$(grep -ohE "THREE\.[A-Za-z0-9]+" "$root"/web/*.js | sort -u | sed 's/THREE\.//' | tr '\n' ',' | sed 's/,$//; s/,/, /g')
cat > entry.js <<EOF
export { $names, DataUtils } from "./package/build/three.module.js";
export { HDRLoader } from "./package/examples/jsm/loaders/HDRLoader.js";
export { GLTFLoader } from "./package/examples/jsm/loaders/GLTFLoader.js";
EOF
npx --yes esbuild@0.25 entry.js --bundle --minify --format=esm --alias:three=./package/build/three.module.js --outfile="$root/web/vendor/three.min.js"
