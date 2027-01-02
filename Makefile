# Build the playable page into dist/. Needs Go only.
GO ?= go

.PHONY: web test smoke serve clean

web:
	rm -rf dist && mkdir -p dist
	cp web/index.html web/*.js web/manifest.webmanifest dist/
	cp -r web/icons web/vendor web/assets dist/
	cp "$$($(GO) env GOROOT)/lib/wasm/wasm_exec.js" dist/
	GOOS=js GOARCH=wasm $(GO) build -trimpath -ldflags="-s -w" -o dist/game.wasm ./cmd/wasm
	@# Version every file URL with a checksum. Browsers keep files for ten minutes on GitHub Pages and a
	@# reload only revalidates the page, so without this a phone could run an old script on a new page.
	@V=$$(cat dist/*.js dist/game.wasm dist/vendor/three.min.js | cksum | cut -d' ' -f1); \
	for f in dist/*.js; do \
	  sed -E -e "s#(from \"\./[A-Za-z0-9_/.-]+\.js)\"#\1?v=$$V\"#g" -e "s#fetch\(\"game.wasm\"\)#fetch(\"game.wasm?v=$$V\")#g" $$f > $$f.tmp && mv $$f.tmp $$f; \
	done; \
	sed -E -e "s#src=\"wasm_exec.js\"#src=\"wasm_exec.js?v=$$V\"#" -e "s#src=\"main.js\"#src=\"main.js?v=$$V\"#" -e "s#build dev#build $$V#" dist/index.html > dist/index.html.tmp && mv dist/index.html.tmp dist/index.html

test:
	$(GO) vet ./...
	$(GO) test -race ./...

# Plays a few frames of the built wasm in Node. Needs Node 18 or newer.
smoke: web
	node scripts/check-vendor.mjs
	node scripts/smoke.mjs
	node scripts/sound-test.mjs
	node scripts/records-test.mjs
	node scripts/notes-test.mjs
	node scripts/boards-test.mjs
	node scripts/jumps-test.mjs
	node scripts/drops-test.mjs
	node scripts/a11y-test.mjs
	node scripts/focus-test.mjs
	node scripts/keys-test.mjs
	node scripts/motion-test.mjs
	node scripts/standings-test.mjs
	node scripts/loop-test.mjs
	node scripts/bendicon-test.mjs
	node scripts/wizard-test.mjs
	node scripts/trackmap-test.mjs
	node scripts/car-test.mjs

serve: web
	cd dist && python3 -m http.server 8080

clean:
	rm -rf dist
