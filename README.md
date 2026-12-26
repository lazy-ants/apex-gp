# Apex GP

A 3D open-wheel racing game that runs in the browser. One circuit, one car, one rule: beat your own ghost.

**Play it:** https://lazy-ants.github.io/apex-gp/

![Apex GP at golden hour](docs/screenshot.jpg)

The car is invented. There are no real teams, drivers or brands. The physics is an arcade simulation: it behaves like a high-downforce racing car, but it is not a licensed or calibrated model of any real one.

## How to play

Pick the number of laps, the light (day, golden hour, night) and a livery, then start. Five red lights come on one by one and go out after a random hold. Move before they go out and you get a five second penalty.

The lap is void if all four wheels leave the white line. Cut a corner like that and the lap time is deleted. The best valid lap becomes your ghost, and the bar under the lap timer shows live whether you are ahead or behind it.

| Control | Keyboard | Touch |
| --- | --- | --- |
| Steer | ← → or A D | on-screen arrows |
| Throttle / brake | ↑ ↓ or W S | GAS / BRAKE |
| Rear wing (DRS) | Space | DRS |
| Camera, light, pause, restart | C, T, P, R | buttons |
| Sound, full screen | M, F | buttons |

A game pad works too. On a phone the game wants landscape orientation.

## The driving model

The rules live in Go (`internal/sim`) and run in the browser as WebAssembly. The page only draws and plays sound.

- A single-track (bicycle) car with a front and a rear axle, stepped at 240 Hz.
- Tyres with a friction circle, load-sensitive cornering stiffness and weight transfer, so braking loads the front axle and acceleration loads the rear.
- Downforce and drag grow with the square of speed. The rear wing (DRS) cuts both, but only on a straight with the throttle down and no steering.
- An eight-speed gearbox with shift points, engine revs and a traction control that can be assisted or not.
- Tyre wear: grip falls by up to a quarter over a long race.
- A closed Catmull-Rom circuit of about 3.7 km with kerbs, run-off and barriers. The track is projected onto the car's position every step to give lateral offset, sector and lap.
- Races are deterministic for a given seed and step size, which is what the tests rely on.
- A built-in driver (pure pursuit plus a braking-limited speed plan) laps in about a minute. It paces the tests and powers a demo mode: open the page with `#autopilot` after the address.

## How it is built

| Part | What it does |
| --- | --- |
| `internal/sim` | Track, car, driver, race rules. Plain Go, no browser. |
| `cmd/wasm` | Exports `newRace`, `track`, `begin`, `step` and friends to JavaScript. |
| `web/` | Three.js scene (`world.js`, `car.js`, `fx.js`), Web Audio synth (`sound.js`), HUD and input (`main.js`). |
| `web/vendor` | A tree-shaken build of Three.js, see `web/vendor/README.md`. |

Everything is procedural: textures are drawn on canvas, the car and the grandstands are built from code, and the engine note is synthesised. There are no image or audio assets to download.

## Run it locally

You need Go 1.26 and Node 20.

```sh
make web      # builds dist/ with versioned file URLs
make serve    # http://localhost:8080
make test     # go vet and go test -race
make smoke    # loads the built wasm in Node and drives a short race
```

## Tests

The Go tests check the physics against things a driver would notice: 0 to 100 km/h in about two to three seconds, a top speed between 320 and 365 km/h, braking distances, cornering grip, that DRS opens and closes at the right moments, that the barrier stops the car, that lap and sector times add up, that a cut voids the lap, and that races are repeatable. CI also builds the WebAssembly module and runs a Node smoke test against it.

## License

MIT © Lazy Ants
