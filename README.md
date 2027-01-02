# Apex GP

A 3D track-day game that runs in the browser. Three cars, five circuits, one rule: beat your own ghost.

**Play it:** https://lazy-ants.github.io/apex-gp/

![Apex GP at golden hour](docs/track-parco-reale.jpg)

The cars are invented. There are no real teams, drivers or brands, and the circuits carry made-up names. The physics is an arcade simulation: the default car is a 1450 kg, 385 kW rear-engined coupe with a seven-speed gearbox that does 0 to 100 km/h in about three seconds and tops out near 310 km/h. None of them is a licensed or calibrated model of any real car.

## Tracks

Three circuits are drawn after real autodromes; the original circuit and the gravel stage are fictional. The layouts are hand-drawn and simplified: the order of the corners, the long straights and the overall shape follow the real places, but exact radii, run-off and elevation do not. They are not survey data and not licensed.

| Track | After | Length | Character |
| --- | --- | --- | --- |
| Parco Reale | Monza | 5.0 km | A very long start straight, chicanes, fast sweeps and a big final corner. Flat out most of the way. |
| Forêt Rapide | Spa-Francorchamps | 6.6 km | A hairpin right after the line, a long straight, a hairpin and a double-apex left, a long run through the forest. |
| Colina Verde | Interlagos | 4.5 km | Anti-clockwise, an S after the line, a long back straight and a run of left-handers. |
| Apex Park | none | 3.7 km | The original circuit: a hairpin, a sweeping right and a chicane. |
| Pine Stage | none | 2.8 km | A narrow gravel road through a forest, with about a fifth less grip than tarmac. |

Each visit starts on a random track. Pick another in the menu, or open the page with `?track=spa` (`monza`, `spa`, `interlagos`, `apex`, `pine`).

| | | |
| --- | --- | --- |
| ![Parco Reale](docs/track-parco-reale.jpg) | ![Forêt Rapide](docs/track-foret-rapide.jpg) | ![Colina Verde](docs/track-colina-verde.jpg) |

## Cars and records

Three invented cars: a rear-engine sports coupe (the default: huge traction, a light nose, a tail that swings on lift-off), a heavy electric sedan with hypercar acceleration, and a balanced electric GT. The two electric cars are all-wheel drive with one speed (the HUD shows D), a motor hum and inverter whine instead of an engine note, and the strongest launches in the game. Each has its own physics, sculpted body (wheels with brake discs and calipers, a contact shadow, glowing lamps at night) and synthesised sound. Car and maker names are deliberately not used: the cars are classes of car, not copies of particular models. The older GT coupe, hot hatch, muscle car and supercar presets are kept only as extremes for the physics tests.

Your best lap on every circuit and car is saved in the browser (local storage, nothing is sent anywhere), together with the five fastest valid laps. The record's ghost races with you next time and the bar at the top shows how far ahead or behind it you are. The menu lists every record you have set.

## How to play

The intro, the pause screen and the results use a shallow depth of field (the car sharp, the world melting away); while racing only a hint of it remains. Both switch off with the low graphics qualities. The conifers nearest the road of the forest stage have real trunks with a photographed pine bark. With the system setting "reduce motion" the camera does not shake and the speed lines and edge blur are off (`scripts/motion-test.mjs`). Tab goes round the buttons of an open dialog and does not leave it. When a dialog opens, the focus moves to its main button (Enter starts, resumes or restarts) and returns afterwards, checked by `scripts/focus-test.mjs`. The menus are labelled for screen readers (named buttons, dialog roles, the selected chip is announced), checked by `scripts/a11y-test.mjs`. If the browser takes the graphics context away (a driver reset), the race pauses with a notice and the scene is rebuilt when the context comes back. The forest stage has mist between the trunks, so the trees fade out a couple of hundred metres ahead in the rain. The picture has a colour grade: richer colour, cool shadows against warm highlights, and some contrast. The fifth circuit, Pine Stage, is a narrow gravel road through a forest, with yellow and black chevron posts on the outside of every bend, white reflector posts, wheel ruts and glossy puddles that reflect the sky, real 3D ferns, shrubs and mossy rocks along the verge: photographed gravel and forest-floor textures, no kerbs, white lines or grandstands, and about a fifth less grip than tarmac. In the rain, drops gather on the camera lens, more of them the faster you go, and big ones run down. After the finish nobody stops on the line: the cars drive on along the circuit, easing from race speed to a cruising pace, while the results come up. The ghost is hidden while it is closer than half a metre to your car. The results show the whole field in the order of the finish with the times and the gaps to the winner (`scripts/standings-test.mjs`). The rival pace (Easy, Normal, Hard) sets how much of the grip they dare to use. Up to three computer-driven rivals share the circuit (menu: Rivals). They start in front of you, drive different cars of the menu on their own lanes, brake earlier in the rain, and bump into you rather than through you; the top left shows your place and the minimap shows them as yellow dots. Behind the barrier there is a thick wall of forest (kept clear of the grandstands) and red and white tape on posts, as along a rally stage. While racing, the top of the screen shows pace notes: an icon of the next bend (the sharper the bend, the bigger the turn it draws, red for the hard ones) and the distance, worked out from the curvature of the circuit (`scripts/bendicon-test.mjs`). Beside the road, 100 m and 50 m before every bend that needs braking, stands a board with the distance and an arrow the way the bend goes (`scripts/boards-test.mjs`). Every circuit has ramps on its straights, announced by a yellow sign 90 m ahead. Taken fast they throw the car into the air for about a second: nothing in the air steers, drives or brakes it, so it lands the way it took off, and the next bend is not far. The rivals and the ghost jump too. The ramps end at the white lines, so the kerb is a way round them (`internal/sim/jump_test.go`, `scripts/jumps-test.mjs`). Each visit starts on a random circuit. Everything the start screen can switch to (the panoramas of every light, the textures and models of the forest, a model of every car with its ghost and rivals) is loaded once before the screen becomes usable, so changing the car or the track afterwards is instant. The start screen goes through the setup in steps (track, car, rivals, rival pace, laps, look, start), each with its own tab, and the track comes with a map and the car with a studio view where you also pick its paint. With the keyboard: left and right change the value, Enter goes to the next row and then the next step (and starts the race on the last), Escape or Backspace goes back, up goes forward (to the next row and then the next step) and down goes back (`scripts/wizard-test.mjs`). With a finger or the mouse use the tabs and the Back and Next buttons. On the pause screen left and right change the track and up and down change the car (a change made while paused restarts the race when you resume). The light is day, golden hour, night, or rain (grey sky, fog, streaks of rain, a glossy dark road, rain on the soundtrack, and a road with a third less grip, so braking zones start earlier). Quality is on Auto by default: it starts at the top and steps down by itself if the frame rate cannot be held. Five red lights come on one by one and go out after a random hold. Move before they go out and you get a five second penalty.

There are no track-limit rules: every lap counts, whether or not you touched the barrier. After your first lap the best lap so far becomes your ghost ("GHOST ON"), and the bar under the lap timer shows live whether you are ahead or behind it. The ghost is saved as the record for the next visit.

| Control | Keyboard | Touch |
| --- | --- | --- |
| Steer | ← → or A D | on-screen arrows |
| Throttle / brake | ↑ and W, ↓ and S | green and red pedals |
| Brake only | Space | |
| Reverse | hold ↓ or S at a standstill (Space never reverses) | hold the red pedal |
| Handbrake (starts a drift) | Shift or X | (P) |
| Camera (chase, far), light, pause, restart | C, T, P, R | buttons |
| Sound, full screen | M, F | buttons |
| Back to the menu (change track, car, settings) | P, then "Back to the menu" | ⏸, then "Back to the menu" |

The letter keys work by their place on the keyboard on layouts without Latin letters, such as Cyrillic (`scripts/keys-test.mjs`).

On a gamepad: left stick steers, right trigger is the throttle, left trigger or A brakes, B is the handbrake, Start pauses and resumes.

A game pad works too. On a phone the game wants landscape orientation.

## The driving model

The rules live in Go (`internal/sim`) and run in the browser as WebAssembly. The page only draws and plays sound.

- A single-track (bicycle) car with a front and a rear axle, stepped at 240 Hz.
- Tyres with a friction circle, load-sensitive cornering stiffness and weight transfer, so braking loads the front axle and acceleration loads the rear.
- Downforce and drag grow with the square of speed. The coupe has a fixed rear wing; the open-wheel parameter set the first tests were written against is kept as a test extreme.
- A steering help for the player: with the wheel turned the engine is held back so that the tyres keep most of their grip for the bend, and the yaw damping follows the turn the wheel asks for until the tail starts to slide.
- A gearbox with shift points (seven gears in the coupe, one speed in the electric cars), engine revs and a traction control that can be assisted or not.
- Reverse: hold the back key (↓ or S) for a third of a second at a standstill and the car backs up (to 43 km/h). The space bar only brakes and never reverses. Releasing the key stops the car; the throttle brakes it first. The brake pedal always wins over the throttle.
- A stability assist for the human driver: the brakes ease off while the wheel is turned, so braking in a corner still turns the car, and the front wheels steer into a big slide by themselves. The built-in driver does not use it.
- Drifting: the handbrake takes most of the rear grip. A slide over about ten degrees at more than 36 km/h scores points, the multiplier grows every two seconds, and a straight spell or a wall ends it (a wall banks nothing).
- Tyre wear: grip falls by up to a quarter over a long race.
- Five closed Catmull-Rom circuits, from 2.8 to 6.6 km, with run-off and barriers, and kerbs on the four tarmac ones. The track is projected onto the car's position every step to give lateral offset, sector and lap.
- Races are deterministic for a given seed and step size, which is what the tests rely on.
- A built-in driver (pure pursuit plus a braking-limited speed plan) laps in about a minute. It paces the tests and powers a demo mode: open the page with `#autopilot` after the address.

## How it is built

| Part | What it does |
| --- | --- |
| `internal/sim` | Track, car, driver, race rules. Plain Go, no browser. |
| `cmd/wasm` | Exports `newRace`, `cars`, `circuits`, `track`, `begin`, `step`, `bestLap`, `loadBestLap` and friends to JavaScript. |
| `web/` | Three.js scene (`world.js`, `car.js`, `fx.js`), Web Audio synth (`sound.js`), saved records (`records.js`), HUD and input (`main.js`). |
| `web/vendor` | A tree-shaken build of Three.js, see `web/vendor/README.md`. |

The picture is drawn through a post-processing chain: the scene is rendered to a floating point buffer, the bright parts are blurred into a four-level bloom, and a last pass adds speed blur towards the edges, a little lens colour fringing, film tone mapping, a vignette and grain. Asphalt and grass carry normal and roughness maps, the rubbered racing line is smoother and shinier than the rest, and the sun, shadows and sky change with the light you pick. If the browser cannot render to floating point targets the game falls back to plain rendering.

The cars, grandstands, trees and billboards are built from code and the engine note is synthesised. The skies and the road and grass surfaces are CC0 photographs (see Credits), a few hundred kilobytes in all; there is no audio to download.

## Run it locally

You need Go 1.26 and Node 20.

```sh
make web      # builds dist/ with versioned file URLs
make serve    # http://localhost:8080
make test     # go vet and go test -race
make smoke    # checks the trimmed three.js bundle, then loads the built wasm in Node and drives a short race
```

## Tests

The Go tests check the physics against things a driver would notice: 0 to 100 km/h and top speed for every car, braking distances, cornering grip, that the brakes ease off at the end of a stop, reverse gear, the stability assist, drifts and drift scoring, escaping from the grass, that the open-wheel test car still opens and closes its DRS at the right moments, saved records (and that damaged ones are refused), a fuzz test of random inputs in every car on every circuit, that the barrier stops the car, that lap and sector times add up, that leaving the track does not void a lap, that a wet road lengthens braking and the built-in driver still laps it, that the whole body of the car (not just its centre) stops at the barrier, and that races are repeatable. Every circuit is checked to be a closed loop with drivable corners and no stretch of road that comes within barrier distance of another, and the built-in driver must finish a valid lap on each. CI also builds the WebAssembly module, checks that the trimmed three.js has every class the page uses, and runs Node tests of the built game, of the synthesised engine loops and of the records.

## Credits

The sky panoramas and the asphalt and grass textures are CC0 assets from [Poly Haven](https://polyhaven.com) (Greg Zaal, Jarod Guest, Dimitrios Savva, Charlotte Baglioni); the list is in `web/assets/CREDITS.md`. The panorama also supplies the reflections on the car, the direction of the sun and the colour of the haze, so the light always matches the sky.

## License

MIT © Lazy Ants
