import * as THREE from "./vendor/three.min.js";
import { World, TIMES, toScene } from "./world.js";
import { nextBend } from "./notes.js";
import { CarModel, LIVERIES } from "./car.js";
import { Effects } from "./fx.js";
import { Sound } from "./sound.js";
import { Post } from "./post.js";
import { Drops } from "./drops.js";
import { focusTarget, tabWithin, ANY } from "./focus.js";
import { motionScale } from "./motion.js";
import { standingsRows } from "./standings.js";
import { simActive } from "./loop.js";
import { bendIcon } from "./bendicon.js";
import { fitPoints } from "./trackmap.js";
import { visibleSteps, firstStep, jump, wizardKey } from "./wizard.js";
import { loadSky, resetSkies, preloadImages, SURFACE_URLS } from "./assets.js";
import { preloadProps } from "./props.js";
import { addLap, ghostVisible, bestOf, fmtTime, lapsOf, saveBest, summary } from "./records.js";

const $ = id => document.getElementById(id);
// Storage can be blocked (some private modes) or full: the game must run either way.
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, String(v)); } catch { /* not saved */ } },
};
const storage = { getItem: k => store.get(k), setItem: (k, v) => store.set(k, v) };
const pick = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);
const touchUI = matchMedia("(pointer: coarse)").matches;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
let motion = motionScale(reduceMotion.matches);
reduceMotion.addEventListener("change", () => { motion = motionScale(reduceMotion.matches); });
const portrait = matchMedia("(pointer: coarse) and (orientation: portrait)");
const fmt = t => (t > 0 ? fmtTime(t) : "--");
let hadRecord = false;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

const settings = {
  laps: pick(+store.get("apex-gp-laps"), [1, 3, 5], 3),
  time: store.get("apex-gp-time") || "golden",
  car: store.get("apex-gp-car") || "gt",
  pace: pick(+store.get("apex-gp-pace"), [0, 1, 2], 1),
  rivals: store.get("apex-gp-rivals") === null ? 3 : pick(+store.get("apex-gp-rivals"), [0, 1, 3], 3),
  livery: Math.max(0, Math.min(+store.get("apex-gp-livery") | 0, LIVERIES.length - 1)),
  quality: store.get("apex-gp-quality") || "auto",
  track: store.get("apex-gp-track") || "monza",
};
let circuitList = [];

// Keyboard and screen reader users: when a dialog opens, the focus moves to its main button, and
// goes back to where it was when the dialog closes.
{
  const before = new Map();
  const watch = new MutationObserver(list => {
    for (const rec of list) {
      const el = rec.target;
      if (!el.classList.contains("overlay")) continue;
      if (!el.hidden) {
        if (!before.has(el)) before.set(el, document.activeElement);
        // After the frame, so that the button is visible and enabled when it gets the focus.
        requestAnimationFrame(() => { if (!el.hidden) focusTarget(el)?.focus({ preventScroll: true }); });
      } else if (before.has(el)) {
        const back = before.get(el); before.delete(el);
        if (back && back.isConnected && !back.hidden && typeof back.focus === "function") back.focus({ preventScroll: true });
      }
    }
  });
  document.querySelectorAll(".overlay").forEach(o => watch.observe(o, { attributes: true, attributeFilter: ["hidden"] }));
}

// ---- the page and the renderer ---------------------------------------------
const canvas = $("view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// The browser may take the graphics context away (a driver reset, too many tabs). Stop drawing,
// pause the race, and carry on when it comes back: three.js re-uploads everything by itself.
let contextLost = false;
canvas.addEventListener("webglcontextlost", e => {
  e.preventDefault(); // without this the context is never restored
  contextLost = true;
  if (typeof pause === "function") pause();
  $("lost").hidden = false;
});
canvas.addEventListener("webglcontextrestored", () => {
  contextLost = false; $("lost").hidden = true;
  resetSkies();
  if (world) buildScene(); // the reflections and the shadow maps are made again with the scene
});
const post = new Post(renderer);
const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 9000);
let W = 0, H = 0;
// Quality levels. "Auto" starts at the top and steps down when the frame rate
// cannot keep up, so a slow machine settles on something smooth instead of stuttering.
const QUALITY = [
  { name: "High", ratio: 1.5, fx: true, shadow: 2048 }, // 1.5 is as sharp as it needs to be: 2 costs almost twice the pixels
  { name: "Medium", ratio: 1.25, fx: false, shadow: 1024 },
  { name: "Low", ratio: 1, fx: false, shadow: 1024 },
];
if (settings.quality !== "auto" && !QUALITY[+settings.quality]) settings.quality = "auto"; // a saved level that no longer exists
let qLevel = 0, qAuto = true, frameMs = 16.7, qTimer = 0, qBad = 0, qHold = 0;
function applyQuality() {
  const q = QUALITY[qLevel];
  post.useFx = q.fx;
  if (world) world.setShadowSize(q.shadow);
  resize();
}
function pixelRatio() { return Math.min(devicePixelRatio || 1, touchUI ? Math.min(QUALITY[qLevel].ratio, 1.5) : QUALITY[qLevel].ratio); }
function resize() {
  // The size is read from the box the canvas is actually shown in, so the picture and its camera cannot disagree
  // about the shape (Safari reports the window size late after a rotation and when its toolbars move).
  const box = canvas.getBoundingClientRect();
  W = Math.round(box.width) || innerWidth; H = Math.round(box.height) || innerHeight;
  if (!started && !$("menu").hidden && !$("trackMap").closest(".step").hidden) requestAnimationFrame(() => drawTrackMap());
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(W, H, false);
  const ds = renderer.getDrawingBufferSize(new THREE.Vector2());
  post.setSize(ds.x, ds.y);
  camera.aspect = W / H; camera.updateProjectionMatrix();
  const lines = $("lines"); lines.width = W; lines.height = H;
  const dropsCanvas = $("drops"); dropsCanvas.width = W; dropsCanvas.height = H;
  if (fx) fx.resize(H * renderer.getPixelRatio());
}

// ---- state --------------------------------------------------------------------
let carList = [];
let world = null, tv = null, car = null, ghost = null, fx = null;
let miniBounds = null;
const sound = new Sound();
let cur = null, prev = null, running = false, paused = false, started = false;
let seed = 1;
const keys = new Set();
const pad = { left: false, right: false, gas: false, brake: false, hb: false };
let camMode = 0, camHeading = 0, camPos = new THREE.Vector3(), shake = 0, introT = 0, msgTimer = 0;
let lapTimes = [], bestEver = 0;
let dofNow = 0; const focusPoint = new THREE.Vector3();
let acc = 0, last = 0, prevThrottle = 0, fullThrottleAt = -9;
const smokeAcc = [0, 0, 0, 0];

// ---- loading the game ---------------------------------------------------------
async function boot() {
  const go = new Go();
  const wasm = await WebAssembly.instantiateStreaming(fetch("game.wasm"), go.importObject).catch(async () => {
    const buf = await (await fetch("game.wasm")).arrayBuffer();
    return WebAssembly.instantiate(buf, go.importObject);
  });
  const ready = new Promise(r => { window.onGameReady = r; });
  go.run(wasm.instance);
  await ready;
  circuitList = JSON.parse(window.circuits());
  carList = JSON.parse(window.cars());
  if (!carList.some(c => c.id === settings.car)) settings.car = carList[0].id;
  sound.setCar(settings.car);
  if (!circuitList.some(c => c.id === settings.track)) settings.track = circuitList[0].id;
  const fromHash = new URLSearchParams(location.search).get("track");
  // A new visit starts on a random circuit, unless the address asks for one.
  settings.track = circuitList.some(c => c.id === fromHash) ? fromHash : circuitList[Math.floor(Math.random() * circuitList.length)].id;
  newRaceNow();
  car = pooledCar(settings.car, settings.livery);
  addHeadlights();
  ghost = pooledGhost(settings.car);
  qAuto = settings.quality === "auto"; qLevel = qAuto ? 0 : Math.min(+settings.quality || 0, QUALITY.length - 1);
  post.useFx = QUALITY[qLevel].fx;
  buildScene();
  resize();
  buildMenu();
  await preloadEverything(p => { $("go").textContent = `Loading ${Math.round(p * 100)}%`; });
  const go_ = $("go"); go_.disabled = false; go_.textContent = "Next ▸"; if (location.hash === "#autopilot") wiz = { step: "start", row: 0 }; renderWizard(); go_.focus({ preventScroll: true });
  requestAnimationFrame(frame);
}

// The scene belongs to one circuit, so a new circuit means a new scene. The car,
// the ghost and the effects move over to it.
function buildScene() {
  if (world) {
    car.root.removeFromParent(); ghost.root.removeFromParent();
    for (const r of rivalModels) world.scene.remove(r.root); // the models are kept for the next scene
    world.dispose();
  }
  miniBounds = null;
  world = new World(renderer, tv);
  world.setShadowSize(QUALITY[qLevel].shadow);
  (studioOn ? studio : world.scene).add(car.root); world.scene.add(ghost.root);
  rivalModels = []; syncRivals();
  fx = new Effects(world.scene);
  world.setTime(settings.time);
  applyNight();
}

// Everything the menu can switch to is loaded once, before the start screen is usable: the panoramas
// of every light, the textures and models of the forest, the pictures, and a model of every car (the
// player's, the ghost's and the rivals'). After that changing the track, the car or the light only moves
// things around.
async function preloadEverything(report) {
  const skies = [...new Set(Object.keys(TIMES).map(n => TIMES[n].skyFrom || n))];
  const jobs = [
    ...skies.map(name => () => loadSky(name, renderer)),
    () => preloadImages(SURFACE_URLS),
    () => preloadProps(),
    ...carList.flatMap(c => [() => pooledCar(c.id, settings.livery), () => pooledGhost(c.id), ...[0, 1, 2].map(i => () => pooledRival(i, c.id))]),
  ];
  let done = 0;
  for (const job of jobs) {
    try { await job(); } catch (e) { console.warn("preload:", e); }
    report(++done / jobs.length);
    await new Promise(r => setTimeout(r)); // let the page breathe between two jobs
  }
}

// A wet road: the physics and the sound follow the Rain light.
function applyWeather() {
  const wet = !!(TIMES[settings.time] && TIMES[settings.time].rain);
  if (window.setWet) window.setWet(wet);
  sound.setRain(wet);
}
function newRaceNow() {
  seed = Math.floor(Math.random() * 2 ** 32);
  window.newRace(seed, settings.laps, settings.track, settings.car, settings.rivals, settings.pace);
  applyWeather();
  window.autopilot(location.hash === "#autopilot"); // a demo mode: the built-in driver races
  tv = JSON.parse(window.track());
  // The saved record of this circuit and car becomes the lap to beat, and its ghost races with you.
  const saved = bestOf(storage, settings.track, settings.car);
  hadRecord = !!saved && window.loadBestLap(JSON.stringify(saved));
  prev = cur = JSON.parse(window.step(0, 0, 0, 0, false));
  syncRivals();
  lapTimes = []; bestEver = hadRecord ? saved.time : 0;
  if ($("recordNote")) showRecords();
}

// The computer-driven cars: one model each, rebuilt whenever a new race is made.
let rivalModels = [];
function syncRivals() {
  if (!world || !cur) return;
  for (const r of rivalModels) world.scene.remove(r.root);
  rivalModels = (cur.rivals || []).map((rv, i) => {
    const model = pooledRival(i, rv.id);
    world.scene.add(model.root);
    return model;
  });
}
let camLift = 0; // how far a jump has raised the camera
function updateRivals(a, dt) {
  const list = cur.rivals || [], was = prev.rivals || [];
  rivalModels.forEach((model, i) => {
    const q = list[i]; if (!q) return;
    const p = was[i] || q, x = p.x + (q.x - p.x) * a, y = p.y + (q.y - p.y) * a;
    const pos = toScene(x, y, 0);
    model.root.position.set(pos.x, p.z + (q.z - p.z) * a, pos.z);
    model.update({ clear: q.clear, pitch: q.pitch, heading: p.h + wrap(q.h - p.h) * a, accX: 0, accY: 0, surface: 0, speed: q.speed, vx: q.speed, delta: q.delta, brake: q.brake }, dt);
  });
}

// Models are built once and reused, so switching cars costs nothing after the start.
const modelPool = new Map();
function pooled(key, make) { if (!modelPool.has(key)) modelPool.set(key, make()); return modelPool.get(key); }
function pooledCar(kind, livery) {
  const m = pooled(`me:${kind}`, () => new CarModel(livery, kind));
  if (m.livery !== livery) m.setLivery(livery);
  return m;
}
function pooledRival(slot, kind) {
  const livery = (slot * 3 + 2 + (settings.livery === (slot * 3 + 2) % LIVERIES.length ? 1 : 0)) % LIVERIES.length;
  const m = pooled(`rival${slot}:${kind}`, () => new CarModel(livery, kind));
  if (m.livery !== livery) m.setLivery(livery);
  return m;
}
function pooledGhost(kind) {
  return pooled(`ghost:${kind}`, () => {
    const g = new CarModel(0, kind);
    const mat = new THREE.MeshBasicMaterial({ color: 0x55e0ff, transparent: true, opacity: 0.32, depthWrite: false });
    g.root.traverse(o => { if (o.isMesh) { o.material = mat; o.castShadow = false; o.receiveShadow = false; } });
    g.root.visible = false;
    return g;
  });
}

function addHeadlights() {
  if (car.lights && car.lights.length) return; // a model that was used before keeps its lamps
  car.lights = [];
  for (const s of [-1, 1]) {
    const l = new THREE.SpotLight(0xfff2d4, 0, 170, 0.42, 0.55, 1.4);
    l.position.set(2.3, 0.4, s * 0.35);
    const tg = new THREE.Object3D(); tg.position.set(40, -0.5, s * 0.2);
    car.root.add(l, tg); l.target = tg; car.lights.push(l);
  }
}

// ---- menu ---------------------------------------------------------------------
function chips(host, items, selected, onPick) {
  host.innerHTML = "";
  items.forEach(([value, label]) => {
    const b = document.createElement("button");
    b.className = "chip" + (value === selected ? " sel" : ""); b.textContent = label; b.setAttribute("aria-pressed", String(value === selected));
    b.onclick = () => { onPick(value); chips(host, items, value, onPick); };
    host.appendChild(b);
  });
}
// Track and car can be changed from the start screen and from the pause screen, by mouse or
// with the arrow keys. During a race the change starts the race again.
let choicesChanged = false;
// A new circuit means a new scene, which costs a moment: while the player runs through the tracks it is built
// once, for the one they stop on. Starting or resuming a race builds it first if it is still due.
let sceneTimer = 0;
function scheduleScene() { clearTimeout(sceneTimer); sceneTimer = setTimeout(flushScene, 250); }
function flushScene() { if (sceneTimer) { clearTimeout(sceneTimer); sceneTimer = 0; buildScene(); } }
const isGravel = id => !!(circuitList.find(c => c.id === id) || {}).gravel;
function chooseTrack(v) {
  if (v === settings.track) return;
  settings.track = v;
  newRaceNow(); scheduleScene(); showTrackNote();
  if (started) choicesChanged = true; // the race starts again when the pause screen is closed
  refreshChoices();
}
function chooseCar(v) {
  if (v === settings.car) return;
  settings.car = v; store.set("apex-gp-car", v); swapCar();
  if (started) choicesChanged = true; // the race starts again when the pause screen is closed
  refreshChoices();
}
const cycle = (list, id, d) => list[(list.findIndex(x => x.id === id) + d + list.length) % list.length].id;
function refreshChoices() {
  chips($("trackChoices"), circuitList.map(c => [c.id, c.name]), settings.track, chooseTrack);
  chips($("carChoices"), carList.map(c => [c.id, c.name]), settings.car, chooseCar);
  const tn = (circuitList.find(c => c.id === settings.track) || {}).name, cn = (carList.find(c => c.id === settings.car) || {}).name;
  $("pauseTrack").textContent = tn; $("pauseCar").textContent = cn;
  showRecords();
}
// The values of the settings, each with the code that applies a change. The start screen steps and the
// chips both go through these.
const RIVALS = [[0, "None"], [1, "1 rival"], [3, "3 rivals"]], PACES = [[0, "Easy"], [1, "Normal"], [2, "Hard"]], LAPS = [[1, "1 lap"], [3, "3 laps"], [5, "5 laps"]];
const setRivals = v => { settings.rivals = v; store.set("apex-gp-rivals", v); newRaceNow(); };
const setPace = v => { settings.pace = v; store.set("apex-gp-pace", v); newRaceNow(); };
const setLaps = v => { settings.laps = v; store.set("apex-gp-laps", v); newRaceNow(); };
const setTime = v => { settings.time = v; store.set("apex-gp-time", v); world.setTime(v); applyWeather(); applyNight(); };
const setQuality = v => {
  settings.quality = v; store.set("apex-gp-quality", v);
  qAuto = v === "auto"; qLevel = qAuto ? 0 : +v; qBad = 0; applyQuality();
};
const setLivery = v => { settings.livery = v; store.set("apex-gp-livery", v); car.setLivery(v); };
const TIME_LIST = () => Object.entries(TIMES).map(([k, t]) => [k, t.name]);
const QUALITY_LIST = () => [["auto", "Auto"], ...QUALITY.map((q, i) => [String(i), q.name])];
const LIVERY_LIST = () => LIVERIES.map((l, i) => [i, l.name]);
function buildMenu() {
  chips($("trackChoices"), circuitList.map(c => [c.id, c.name]), settings.track, chooseTrack);
  showTrackNote();
  chips($("carChoices"), carList.map(c => [c.id, c.name]), settings.car, chooseCar);
  showCarNote();
  showRecords();
  chips($("rivalChoices"), RIVALS, settings.rivals, v => { setRivals(v); renderWizard(); });
  chips($("paceChoices"), PACES, settings.pace, setPace);
  chips($("lapChoices"), LAPS, settings.laps, setLaps);
  chips($("timeChoices"), TIME_LIST(), settings.time, setTime);
  chips($("qualityChoices"), QUALITY_LIST(), settings.quality, setQuality);
  chips($("liveryChoices"), LIVERY_LIST(), settings.livery, setLivery);
  applyNight();
  renderWizard();
}

// ---- the start screen as steps -----------------------------------------------------------------
// Track, car, rivals, pace, laps, look, start: Enter goes on, Escape goes back, the arrows change the
// value (rules in wizard.js). The tabs, Back and Next work by mouse and touch.
let wiz = firstStep();
const wizCtx = () => ({ rivals: settings.rivals });
const stepHost = { track: "trackChoices", car: "carChoices", rivals: "rivalChoices", pace: "paceChoices", laps: "lapChoices" };
function nextValue(list, current, dir) {
  const i = Math.max(0, list.findIndex(([v]) => String(v) === String(current)));
  return list[(i + dir + list.length) % list.length][0];
}
function applyChange(a) {
  const pickFrom = (list, current, set) => { const v = nextValue(list, current, a.dir); set(v); return v; };
  if (a.step === "track") chooseTrack(nextValue(circuitList.map(c => [c.id]), settings.track, a.dir));
  else if (a.step === "car") { if (a.row === 0) chooseCar(nextValue(carList.map(c => [c.id]), settings.car, a.dir)); else pickFrom(LIVERY_LIST(), settings.livery, setLivery); }
  else if (a.step === "rivals") pickFrom(RIVALS, settings.rivals, setRivals);
  else if (a.step === "pace") pickFrom(PACES, settings.pace, setPace);
  else if (a.step === "laps") pickFrom(LAPS, settings.laps, setLaps);
  else if (a.step === "look") {
    if (a.row === 0) pickFrom(TIME_LIST(), settings.time, setTime);
    else pickFrom(QUALITY_LIST(), settings.quality, setQuality);
  }
  buildMenu();
}
function renderWizard() {
  const ctx = wizCtx(), steps = visibleSteps(ctx);
  if (!steps.some(s => s.id === wiz.step)) wiz = firstStep();
  const at = steps.findIndex(s => s.id === wiz.step);
  const tabs = $("steps");
  tabs.innerHTML = "";
  steps.forEach((s, i) => {
    const b = document.createElement("button");
    b.className = "tab" + (i === at ? " sel" : i < at ? " done" : "");
    b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(i === at)); b.setAttribute("aria-controls", `step-${s.id}`);
    b.textContent = s.label;
    b.onclick = () => { wiz = jump(wiz, s.id, wizCtx()); renderWizard(); };
    tabs.appendChild(b);
  });
  for (const sec of document.querySelectorAll("#menu .step")) sec.hidden = sec.dataset.step !== wiz.step;
  document.querySelectorAll("#menu .steprow").forEach(r => r.classList.toggle("kf", r.closest(".step").dataset.step === wiz.step && +r.dataset.row === wiz.row));
  setStudio(wiz.step === "car");
  $("rowHint").hidden = document.querySelectorAll(`#menu .step[data-step="${wiz.step}"] .steprow`).length < 2; // only a step with two rows has rows to move between
  if (wiz.step === "track") drawTrackMap(); // its box has a size only now that the step is shown
  const sel = tabs.children[at]; if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: "nearest", inline: "center" });
  const last = at === steps.length - 1;
  $("stepBack").hidden = at === 0;
  if (!$("go").disabled || $("go").textContent !== "Loading…") $("go").textContent = last ? "Start the race" : "Next ▸";
  if (last) {
    const n = (list, v) => (list.find(([x]) => String(x) === String(v)) || [0, ""])[1];
    const tn = (circuitList.find(c => c.id === settings.track) || {}).name, cn = (carList.find(c => c.id === settings.car) || {}).name;
    $("summary").innerHTML = [["Track", tn], ["Car", cn], ["Rivals", settings.rivals ? `${n(RIVALS, settings.rivals)}, ${n(PACES, settings.pace).toLowerCase()} pace` : "None"], ["Laps", n(LAPS, settings.laps)], ["Light", n(TIME_LIST(), settings.time)]]
      .map(([k, v]) => `<li>${k}: <b>${v || "-"}</b></li>`).join("");
  }
}
function wizardPress(key) {
  const r = wizardKey(wiz, key, wizCtx());
  wiz = r.state;
  if (r.action && r.action.type === "start") { if (!$("go").disabled) startRace(); return; }
  if (r.action && r.action.type === "change") { applyChange(r.action); return; }
  renderWizard();
}
$("stepBack").onclick = () => wizardPress("Escape");
// The map of the selected track: the road with its start line and the direction of the race.
function drawTrackMap(info) {
  const cv = $("trackMap"), g = cv.getContext("2d");
  // The bitmap takes the shape of the box it is shown in, so nothing is cropped or stretched on a phone.
  const dpr = Math.min(devicePixelRatio || 1, 2), bw = Math.round(cv.clientWidth * dpr) || 800, bh = Math.round(cv.clientHeight * dpr) || 450;
  if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
  const w = cv.width, h = cv.height, u = Math.min(w, h) / 450; // u scales the line widths with the box
  g.clearRect(0, 0, w, h);
  const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, "#161c2b"); bg.addColorStop(1, "#0f131e");
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const pts = tv && tv.points;
  if (!pts || pts.length < 6) return;
  const f = fitPoints(pts, w, h, 56 * u);
  const path = () => { g.beginPath(); for (let i = 0; i < pts.length; i += 2) g[i ? "lineTo" : "moveTo"](f.X(pts[i]), f.Y(pts[i + 1])); g.closePath(); };
  g.lineJoin = "round"; g.lineCap = "round";
  const road = tv.gravel ? "#d2b48c" : "#e9ecf4";
  path(); g.strokeStyle = "#000"; g.globalAlpha = 0.55; g.lineWidth = 20 * u; g.stroke(); g.globalAlpha = 1;
  path(); g.strokeStyle = road; g.lineWidth = 12 * u; g.stroke();
  // The start line across the road, and a chevron for the direction of the race a little further on.
  const X = i => f.X(pts[2 * i]), Y = i => f.Y(pts[2 * i + 1]), n = pts.length / 2;
  const dx = X(1) - X(0), dy = Y(1) - Y(0), len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
  g.strokeStyle = "#e10600"; g.lineWidth = 5; g.beginPath(); g.moveTo(X(0) + nx * 14, Y(0) + ny * 14); g.lineTo(X(0) - nx * 14, Y(0) - ny * 14); g.stroke();
  const k = Math.min(n - 2, Math.max(2, Math.round(n * 0.02))), ax = X(k), ay = Y(k), bx = X(k + 1) - ax, by = Y(k + 1) - ay, bl = Math.hypot(bx, by) || 1, ux = bx / bl, uy = by / bl;
  g.fillStyle = "#e10600"; g.beginPath(); g.moveTo(ax + ux * 14, ay + uy * 14); g.lineTo(ax - ux * 8 - uy * 10, ay - uy * 8 + ux * 10); g.lineTo(ax - ux * 8 + uy * 10, ay - uy * 8 - ux * 10); g.closePath(); g.fill();
}
const carInfo = () => carList.find(x => x.id === settings.car) || {};
function showCarNote() {
  const c = carList.find(x => x.id === settings.car);
  $("carName").textContent = c ? c.name : "";
  $("carNote").textContent = c ? `${c.blurb} ${c.electric ? "One speed." : c.gears + " gears."}` : "";
}
// A new car means new physics and a new body: restart the race with it and swap in its model.
function swapCar() {
  newRaceNow();
  car.root.removeFromParent(); ghost.root.removeFromParent();
  sound.setCar(settings.car);
  car = pooledCar(settings.car, settings.livery);
  ghost = pooledGhost(settings.car);
  addHeadlights();
  (studioOn ? studio : world.scene).add(car.root); world.scene.add(ghost.root);
  applyNight();
  showCarNote();
}
function showTrackNote() {
  const c = circuitList.find(x => x.id === settings.track);
  $("trackName").textContent = c ? c.name : ""; drawTrackMap(c);
  $("trackNote").textContent = `${(tv.length / 1000).toFixed(1)} km` + (c && c.inspired ? ` · drawn after ${c.inspired}, simplified` : " · the original fictional circuit");
}
function applyNight() { for (const l of car.lights) l.intensity = world.nightMode ? 1800 : 0; }

function startRace() {
  flushScene();
  setStudio(false);
  sound.start();
  if (touchUI) { lockLandscape(); if (canFull && !isFull()) toggleFull(); }
  $("menu").hidden = true; $("results").hidden = true; $("hud").hidden = false;
  window.begin(); started = true; running = true; paused = false;
  acc = 0; last = performance.now();
}
function restart() {
  if (!started) return;
  flushScene();
  clearTimeout(finishTimer); // a results panel still on its way must not cover the new race
  $("laptime").classList.remove("bad"); $("msg").classList.remove("show"); shake = 0; prevThrottle = 0;
  $("results").hidden = true; $("pause").hidden = true;
  newRaceNow(); fx.smoke.life.fill(0); fx.glow.life.fill(0); fx.skids.clear();
  world.setLights(0); window.begin(); running = true; paused = false; acc = 0; last = performance.now();
  $("hud").hidden = false;
}

// Letters are stored in lower case, so releasing Shift before a letter does not leave it stuck.
function keyName(k) { return k.length === 1 ? k.toLowerCase() : k; }

// ---- input -----------------------------------------------------------------------
function readInput() {
  let steer = 0, thr = 0, brk = 0, hb = false, rev = false;
  if (keys.has("ArrowLeft") || keys.has("a") || keys.has("A") || pad.left) steer += 1;
  if (keys.has("ArrowRight") || keys.has("d") || keys.has("D") || pad.right) steer -= 1;
  if (keys.has("ArrowUp") || keys.has("w") || keys.has("W") || pad.gas) thr = 1;
  if (keys.has("Shift") || keys.has("x") || pad.hb) hb = true;
  // The space bar only brakes. "Back" brakes and, once the car has stopped, reverses.
  if (keys.has(" ")) brk = 1;
  if (keys.has("ArrowDown") || keys.has("s") || keys.has("S") || pad.brake) { brk = 1; rev = true; }
  const gp = (navigator.getGamepads && [...navigator.getGamepads()].find(Boolean)) || null;
  if (gp) {
    const ax = gp.axes[0] || 0;
    if (Math.abs(ax) > 0.08) steer = -ax;
    const rt = gp.buttons[7] ? gp.buttons[7].value : 0, lt = gp.buttons[6] ? gp.buttons[6].value : 0;
    if (rt > 0.05) thr = Math.max(thr, rt);
    if (lt > 0.05) brk = Math.max(brk, lt);
    if (gp.buttons[0] && gp.buttons[0].pressed) brk = 1;
    if (gp.buttons[1] && gp.buttons[1].pressed) hb = true;
    if (gp.buttons[4] && gp.buttons[4].pressed) { brk = 1; rev = true; } // left bumper: back
  }
  return [clamp(steer, -1, 1), thr, brk, hb, rev];
}
// The Start button (9) pauses and resumes, like P. It is read here, every frame, because
// the race input is not read while the game is paused.
let startHeld = false;
function pollGamepadMenu() {
  const gp = (navigator.getGamepads && [...navigator.getGamepads()].find(Boolean)) || null;
  const down = !!(gp && gp.buttons[9] && gp.buttons[9].pressed);
  if (down && !startHeld && world && car) { paused ? resume() : pause(); }
  startHeld = down;
}
addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; // browser shortcuts such as Cmd+F or Cmd+L are not game keys
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(e.key)) e.preventDefault();
  if (e.key === "Tab") { // inside an open dialog the focus stays in it
    const open = [...document.querySelectorAll(".overlay")].find(o => !o.hidden);
    if (open) {
      const next = tabWithin([...open.querySelectorAll(ANY)], document.activeElement, e.shiftKey);
      if (next) { e.preventDefault(); next.focus({ preventScroll: true }); }
    }
    return;
  }
  const kn = keyName(e.key);
  // On the start screen the keys walk through the steps. Enter is left to a focused chip or tab, which it presses.
  if (!started && !$("menu").hidden && circuitList.length) {
    const a = document.activeElement, free = !a || a === document.body || a.id === "go" || a.id === "stepBack";
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Escape", "Backspace"].includes(e.key) || (e.key === "Enter" && free)) {
      e.preventDefault();
      if (!e.repeat) wizardPress(e.key);
      return;
    }
  }
  // On the pause screen the arrows pick the track (left, right) and the car (up, down).
  if (paused && circuitList.length) {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d) {
      if (!e.repeat) { if (d[0]) chooseTrack(cycle(circuitList, settings.track, d[0])); else chooseCar(cycle(carList, settings.car, d[1])); }
      return;
    }
  }
  if (e.repeat) { keys.add(kn); return; }
  keys.add(kn);
  const k = e.key.toLowerCase();
  if (e.key === "Enter" && paused) resume();
  else if (k === "r") restart();
  else if (k === "c") camMode = (camMode + 1) % 2;
  else if (!world || !car) return;
  else if (k === "t") cycleTime();
  else if (k === "l") { settings.livery = (settings.livery + 1) % LIVERIES.length; car.setLivery(settings.livery); store.set("apex-gp-livery", settings.livery); }
  else if (k === "m") setMuted(!sound.muted);
  else if (k === "f") toggleFull();
  else if (k === "p" || e.key === "Escape") { paused ? resume() : pause(); }
});
addEventListener("keyup", e => keys.delete(keyName(e.key)));
addEventListener("blur", () => keys.clear());
function cycleTime() {
  const names = Object.keys(TIMES);
  settings.time = names[(names.indexOf(settings.time) + 1) % names.length];
  store.set("apex-gp-time", settings.time);
  world.setTime(settings.time); applyWeather(); applyNight();
}
function hold(id, key) {
  const el = $(id);
  const set = v => { pad[key] = v; el.classList.toggle("on", v); };
  el.addEventListener("pointerdown", e => { e.preventDefault(); el.setPointerCapture(e.pointerId); set(true); sound.start(); });
  for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(t, () => set(false));
  el.addEventListener("contextmenu", e => e.preventDefault());
}
hold("left", "left"); hold("right", "right"); hold("gas", "gas"); hold("brake", "brake"); hold("hbBtn", "hb"); 
$("camBtn").addEventListener("click", () => { camMode = (camMode + 1) % 2; });
$("pauseBtn").addEventListener("click", () => pause());
const muteBtn = $("muteBtn");
function setMuted(m) { sound.setMuted(m); muteBtn.textContent = m ? "🔇" : "🔊"; }
muteBtn.addEventListener("click", () => setMuted(!sound.muted));
muteBtn.textContent = sound.muted ? "🔇" : "🔊";

// ---- pause, full screen and landscape ----------------------------------------------
function pause() { if (!running || paused) return; refreshChoices(); paused = true; for (const k in pad) pad[k] = false; keys.clear(); $("pause").hidden = false; }
function resume() {
  if (choicesChanged) { choicesChanged = false; restart(); return; }
  paused = false; $("pause").hidden = true; last = performance.now(); sound.start(); }
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
addEventListener("blur", pause);
addEventListener("pagehide", pause);
$("resume").onclick = resume;
const root = document.documentElement;
const canFull = !!(root.requestFullscreen || root.webkitRequestFullscreen);
const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
function toggleFull() {
  if (isFull()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
  const req = root.requestFullscreen || root.webkitRequestFullscreen;
  if (req) Promise.resolve(req.call(root)).then(lockLandscape).catch(() => {});
}
function lockLandscape() { try { screen.orientation.lock("landscape").catch(() => {}); } catch { /* not supported */ } }
const fsButton = $("fsBtn");
if (canFull) fsButton.classList.add("can");
fsButton.addEventListener("click", toggleFull);
document.addEventListener("fullscreenchange", () => { fsButton.textContent = isFull() ? "✕" : "⛶"; });
if (/iPhone|iPod/.test(navigator.userAgent) && !canFull && !navigator.standalone) {
  $("iosBtn").hidden = false;
  $("iosBtn").onclick = () => { $("iosHelp").hidden = false; };
  $("iosClose").onclick = () => { $("iosHelp").hidden = true; };
}
$("go").onclick = () => wizardPress("Enter");
$("again").onclick = restart;
// Back to the start screen to change track, car or settings. The record's ghost is reloaded with the new race.
function toMenu() {
  clearTimeout(finishTimer); choicesChanged = false;
  $("pause").hidden = true; $("results").hidden = true; $("hud").hidden = true; $("menu").hidden = false;
  started = false; running = false; paused = false;
  for (const k in pad) pad[k] = false; keys.clear();
  newRaceNow(); fx.smoke.life.fill(0); fx.glow.life.fill(0); fx.skids.clear();
  world.setLights(0);
  showRecords();
  wiz = firstStep(); renderWizard();
}
$("pauseMenu").onclick = toMenu; $("resultsMenu").onclick = toMenu; $("pauseRestart").onclick = restart;
for (const [id, fn] of [["trackPrev", () => chooseTrack(cycle(circuitList, settings.track, -1))], ["trackNext", () => chooseTrack(cycle(circuitList, settings.track, 1))], ["carPrev", () => chooseCar(cycle(carList, settings.car, -1))], ["carNext", () => chooseCar(cycle(carList, settings.car, 1))]]) $(id).onclick = fn;
addEventListener("resize", resize);

// ---- the car studio -----------------------------------------------------------------------------
// On the Car step the car stands alone on a plain floor and turns slowly, so its paint is judged without a
// circuit behind it. The card moves to the left and the car is shown in the free part on the right.
const studio = new THREE.Scene();
studio.background = new THREE.Color(0x0c0f17);
studio.fog = new THREE.Fog(0x0c0f17, 8, 15);
{
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 0.02, 64), new THREE.MeshStandardMaterial({ color: 0x232b3d, roughness: 0.5, metalness: 0.1 }));
  floor.position.y = -0.01;
  const key = new THREE.DirectionalLight(0xffffff, 5.5); key.position.set(4, 6, 3);
  const rim = new THREE.DirectionalLight(0xb4c8ff, 2.4); rim.position.set(-5, 3, -4);
  studio.add(floor, new THREE.HemisphereLight(0xdfe8ff, 0x2a3040, 2.2), key, rim);
}
let studioOn = false, studioT = 0;
function setStudio(on) {
  if (on === studioOn || !world || !car) return;
  studioOn = on;
  car.root.removeFromParent();
  (on ? studio : world.scene).add(car.root);
  $("menu").classList.toggle("studio", on);
  if (!on) { camera.clearViewOffset(); camera.zoom = 1; camera.updateProjectionMatrix(); } // the studio's framing must not leak into the race
}
function studioCamera(dt) {
  studioT += dt;
  studio.environment = world.scene.environment; // the reflections of the sky the player chose
  car.root.position.set(0, 0, 0); car.root.rotation.y = studioT * 0.45;
  camera.fov = 34; camera.position.set(7.4, 1.8, 4.0); camera.lookAt(0, 0.6, 0);
  const card = $("menu").querySelector(".card"), wide = W > 760, shift = wide ? card.offsetWidth / 2 + 10 : 0; // keep the car out from under the card
  camera.zoom = wide ? clamp((W - card.offsetWidth - 20) / Math.max(0.58 * W, 0.9 * H), 0.4, 1) : 1; // and small enough for the room that is left
  camera.setViewOffset(W, H, -shift, 0, W, H);
  camera.updateProjectionMatrix();
}

// ---- the camera --------------------------------------------------------------------
const UP = new THREE.Vector3(0, 1, 0);
function updateCamera(dt, c, alpha) {
  const pos = toScene(c.x, c.y, 0);
  const fwd = new THREE.Vector3(Math.cos(c.heading), 0, -Math.sin(c.heading));
  const speedK = clamp(c.speed / 95, 0, 1);
  let fov = 60 + speedK * 20;
  if (!started || cur.phase === "ready") {
    introT += dt;
    const a = introT * 0.35 + 0.8;
    camera.position.set(pos.x + Math.cos(a) * 8.5, 2.1 + Math.sin(introT * 0.5) * 0.4, pos.z + Math.sin(a) * 8.5);
    camera.lookAt(pos.x, 0.55, pos.z);
    camHeading = c.heading; camPos.copy(camera.position);
    fov = 50;
  } else {
    camHeading += wrap(c.heading + clamp(c.vy / Math.max(c.vx, 20), -0.3, 0.3) * 0.6 - camHeading) * (1 - Math.exp(-dt * 6.5));
    const cf = new THREE.Vector3(Math.cos(camHeading), 0, -Math.sin(camHeading));
    const far = camMode === 1;
    camLift += (c.z * 0.8 - camLift) * (1 - Math.exp(-dt * 6)); // the camera goes up with the car, a little behind it
    const dist = (far ? 11 : 5.6) + speedK * (far ? 2.5 : 1.6);
    const h = (far ? 4.2 : 1.9) + speedK * 0.4;
    const target = pos.clone().addScaledVector(cf, -dist); target.y = h + camLift;
    camera.position.lerp(target, 1 - Math.exp(-dt * 14));
    camera.up.set(0, 1, 0);
    const look = pos.clone().addScaledVector(fwd, far ? 9 : 7.5); look.y = (far ? 0.8 : 1.0) + camLift;
    camera.lookAt(look);
    if (far) fov -= 6;
  }
  shake = Math.max(shake - dt * 4, 0);
  const sh = (shake * 0.35 + speedK * 0.012 + (c.surface === 1 ? 0.05 : c.surface === 2 ? 0.12 : 0) * Math.min(c.speed / 40, 1)) * motion.shake;
  camera.position.x += (Math.random() - 0.5) * sh; camera.position.y += (Math.random() - 0.5) * sh * 0.6; camera.position.z += (Math.random() - 0.5) * sh;
  camera.fov += (fov - camera.fov) * (1 - Math.exp(-dt * 6));
  camera.updateProjectionMatrix();
  return pos;
}

// ---- effects from the view ------------------------------------------------------------
function emitEffects(dt, c) {
  const pos = toScene(c.x, c.y, 0);
  const f = new THREE.Vector3(Math.cos(c.heading), 0, -Math.sin(c.heading));
  const r = new THREE.Vector3(Math.sin(c.heading), 0, Math.cos(c.heading));
  const vel = f.clone().multiplyScalar(c.vx).addScaledVector(r.clone().multiplyScalar(-1), c.vy);
  const fa = car.front, ra = car.rear;
  const wheels = [[fa.x, -fa.z], [fa.x, fa.z], [ra.x, -ra.z], [ra.x, ra.z]].map(([x, z]) => pos.clone().addScaledVector(f, x).addScaledVector(r, z));
  const slip = Math.max(Math.abs(c.slipF), Math.abs(c.slipR));
  const smoke = clamp((slip - 0.1) * 6, 0, 1) * Math.min(c.speed / 30, 1);
  for (let i = 0; i < 4; i++) {
    const rear = i >= 2;
    if (c.z > 0.03) { fx.skids.lift(i); smokeAcc[i] = 0; continue; } // on a ramp or in the air
    let amount = smoke * (rear ? 1 : 0.7) + (rear ? c.spin * 0.8 : c.lock * 0.9);
    const dust = c.surface === 2 && c.speed > 8;
    if (dust) amount = Math.max(amount, clamp(c.speed / 60, 0.2, 1) * 0.8);
    smokeAcc[i] += amount * dt * 40;
    while (smokeAcc[i] >= 1) { smokeAcc[i]--; fx.tyreSmoke(wheels[i].x, 0, wheels[i].z, vel.x, vel.z, Math.min(amount, 1), dust); }
    // Rubber on the road wherever a tyre is working hard on the tarmac.
    if (amount > 0.22 && c.surface !== 2 && c.speed > 6) fx.skids.add(i, wheels[i].x, wheels[i].z, Math.atan2(vel.x, vel.z), amount);
    else fx.skids.lift(i);
    if (amount <= 0.001) smokeAcc[i] = 0;
  }
  // Sparks off the kerbs at speed and from the floor in a hard corner.
  if (c.surface === 1 && c.speed > 45 && Math.random() < dt * 14) fx.sparks(wheels[2].x, 0.05, wheels[2].z, vel.x, vel.z, 3, 0.6);
  if (c.speed > 70 && Math.abs(c.accY) > 38 && Math.random() < dt * 40) {
    const w = c.accY > 0 ? wheels[3] : wheels[2];
    fx.sparks(w.x, 0.04, w.z, vel.x, vel.z, 2, 0.7);
  }
  // A flame from the exhaust when the driver lifts.
  const lift = performance.now() - fullThrottleAt < 300 && c.throttle < 0.25 && c.rpm > 5500 && c.speed > 35 && !carInfo().electric;
  if (lift) { car.flame.visible = true; car.flameT = 0.09; }
  if (car.flameT > 0) { car.flameT -= dt; fx.flame(pos.x - f.x * 2.75, 0.4 + c.z, pos.z - f.z * 2.75, vel.x, vel.z); if (car.flameT <= 0) car.flame.visible = false; }
  if (c.throttle > 0.6) fullThrottleAt = performance.now();
  prevThrottle = c.throttle;
  // Tail lights and brake discs glow harder in the dusk.
}

// ---- events and messages -----------------------------------------------------------------
function message(text, kind = "", ms = 2200) {
  const m = $("msg"); m.textContent = text; m.className = "show " + kind;
  clearTimeout(msgTimer); msgTimer = setTimeout(() => { m.className = ""; }, ms);
}
function handle(e, c) {
  sound.event(e);
  switch (e.kind) {
    case "go": message("LIGHTS OUT", "lights", 1400); break;
    case "jump": message("JUMP START  +5s", "bad", 2600); break;
    case "land":
      shake = Math.max(shake, Math.min(0.7, e.value * 0.5));
      message(`AIR  ${e.value.toFixed(1)} s`, "good", 1300);
      if (world) { const p = toScene(c.x, c.y, 0); for (let i = 0; i < 10; i++) fx.tyreSmoke(p.x + (Math.random() - 0.5) * 3, 0.3, p.z + (Math.random() - 0.5) * 3, 0, 0, 0.8, !!tv.gravel); fx.sparks(p.x, 0.08, p.z, 0, 0, 10, 0.8); }
      break;
    case "bump": shake = Math.min(0.6, e.value / 40); if (world) { const p = toScene(c.x, c.y, 0); fx.sparks(p.x, 0.5, p.z, 0, 0, 8, 0.8); }; break;
    case "wall": shake = Math.min(1, e.value / 35); if (world) { const p = toScene(c.x, c.y, 0); fx.sparks(p.x, 0.5, p.z, 0, 0, 30, 1.5); }; break;
    case "drift": message(`DRIFT  +${e.value}`, "good", 1800); break;
    case "best": {
      const more = lapTimes.length + 1 < settings.laps; // the ghost of this lap races the next one
      message(`${hadRecord ? "NEW RECORD" : "NEW BEST LAP"}  ${fmt(e.value)}${more ? "  ·  GHOST ON" : ""}`, "good", 2600); bestEver = e.value;
      const lap = window.bestLap();
      if (lap && saveBest(storage, settings.track, settings.car, JSON.parse(lap))) hadRecord = true;
      break;
    }
    case "lap": addLap(storage, settings.track, settings.car, e.value); lapTimes.push(e.value); break;
    case "finish": finish(); break;
  }
}
// The five fastest valid laps on this circuit with this car, kept between visits.
function topLapsHtml() {
  const laps = lapsOf(storage, settings.track, settings.car);
  if (!laps.length) return "";
  const rows = laps.map((l, i) => `<tr><td>${i + 1}</td><td class="${i === 0 ? "bestlap" : ""}">${fmt(l.t)}</td></tr>`).join("");
  return `<table class="toplist"><tr><th colspan="2">Your fastest laps here</th></tr>${rows}</table>`;
}
// The record under the menu, and the list of every record set so far.
function showRecords() {
  const rec = bestOf(storage, settings.track, settings.car);
  $("recordNote").textContent = rec ? `Your record: ${fmt(rec.time)}. Its ghost races with you.` : "No record yet: set a lap and its ghost will race with you next time.";
  const rows = summary(storage, circuitList, carList);
  $("recordList").innerHTML = rows.length
    ? `<table class="toplist">${rows.map(r => `<tr><td>${r.track}</td><td>${r.car}</td><td>${fmt(r.time)}</td></tr>`).join("")}</table>`
    : "Nothing yet.";
}
let finishTimer = 0;
function finish() {
  running = false;
  clearTimeout(finishTimer);
  finishTimer = setTimeout(() => {
    const total = cur.total;
    let rows = "";
    lapTimes.forEach((t, i) => {
      const best = Math.abs(t - cur.best) < 1e-9;
      rows += `<tr><td>Lap ${i + 1}</td><td class="${best ? "bestlap" : ""}">${fmt(t)}</td></tr>`;
    });
    $("resultBody").innerHTML = `<table><tr><th>Lap</th><th>Time</th></tr>${rows}${cur.penalty ? `<tr><td>Jump start</td><td>+${cur.penalty.toFixed(0)}.000</td></tr>` : ""}<tr><td><b>Race</b></td><td><b>${fmt(total)}</b></td></tr></table>${cur.field > 1 ? `<p>You finished <b>P${cur.position}</b> of ${cur.field}</p><div id="standings"></div>` : ""}<p>Best lap <b style="color:#c58bff">${fmt(cur.best)}</b></p>${topLapsHtml()}`;
    standingsShown = "";
    $("results").hidden = false;
  }, 1800);
}

// ---- the HUD ------------------------------------------------------------------------------
const leds = $("leds");
for (let i = 0; i < 15; i++) { const d = document.createElement("i"); d.className = i < 5 ? "g" : i < 10 ? "r" : "b"; leds.appendChild(d); }
const ledEls = [...leds.children];
const lightEls = [...$("lights").children];
const sectorEls = [...$("sectors").children];
const mini = $("minimap"), mctx = mini.getContext("2d");
function drawMinimap(c, g, others = []) {
  const w = mini.width, h = mini.height;
  mctx.clearRect(0, 0, w, h);
  if (!miniBounds) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < tv.points.length; i += 2) { x0 = Math.min(x0, tv.points[i]); x1 = Math.max(x1, tv.points[i]); y0 = Math.min(y0, tv.points[i + 1]); y1 = Math.max(y1, tv.points[i + 1]); }
    const s = Math.min((w - 36) / (x1 - x0), (h - 36) / (y1 - y0));
    miniBounds = { s, ox: (w - (x1 - x0) * s) / 2 - x0 * s, oy: (h + (y1 - y0) * s) / 2 + y0 * s };
  }
  const { s, ox, oy } = miniBounds;
  const X = x => ox + x * s, Y = y => oy - y * s;
  mctx.lineJoin = "round"; mctx.lineCap = "round";
  const path = () => { mctx.beginPath(); for (let i = 0; i < tv.points.length; i += 2) mctx[i ? "lineTo" : "moveTo"](X(tv.points[i]), Y(tv.points[i + 1])); mctx.closePath(); };
  path(); mctx.strokeStyle = "#000a"; mctx.lineWidth = 12; mctx.stroke();
  path(); mctx.strokeStyle = "#e9ecf4"; mctx.lineWidth = 7; mctx.stroke();
  mctx.fillStyle = "#e10600"; mctx.fillRect(X(tv.points[0]) - 8, Y(tv.points[1]) - 2, 16, 4);
  for (const o of others) { mctx.fillStyle = "#ffd166"; mctx.beginPath(); mctx.arc(X(o.x), Y(o.y), 6, 0, 7); mctx.fill(); }
  if (g) { mctx.fillStyle = "#55e0ff"; mctx.beginPath(); mctx.arc(X(g.X), Y(g.Y), 7, 0, 7); mctx.fill(); }
  mctx.save(); mctx.translate(X(c.x), Y(c.y)); mctx.rotate(-c.heading);
  mctx.fillStyle = "#e10600"; mctx.strokeStyle = "#fff"; mctx.lineWidth = 3;
  mctx.beginPath(); mctx.moveTo(11, 0); mctx.lineTo(-8, 8); mctx.lineTo(-8, -8); mctx.closePath(); mctx.fill(); mctx.stroke(); mctx.restore();
}
let menuTick = 0; // on the start screen the picture behind the card is drawn every other frame
let lastHud = "", noteIcon = "";
// The next bend, as a pace note: an arrow, a severity (1 is a hairpin) and the distance.
function updateNote(v) {
  const el = $("note");
  const b = v.phase === "racing" && !v.car.reverse && tv.kappa ? nextBend(tv.kappa, tv.step, v.progress * tv.length) : null;
  if (!b || (b.severity === 5 && b.distance > 140)) { el.hidden = true; return; }
  el.hidden = false;
  el.className = b.severity <= 2 ? "hard" : b.severity === 3 ? "mid" : "";
  const icon = `${b.dir}${b.severity}`;
  if (icon !== noteIcon) { noteIcon = icon; $("noteArrow").innerHTML = bendIcon(b.dir, b.severity); }
  $("noteDist").textContent = b.distance < 15 ? "" : `${Math.round(b.distance / 10) * 10} m`;
}
// The table of the whole field in the results, refreshed while cars are still crossing the line.
let standingsShown = "";
function renderStandings(v) {
  const host = $("resultBody").querySelector("#standings"); // made with the results, only when there are rivals
  if (!host || !v.standings) return;
  const key = JSON.stringify(v.standings);
  if (key === standingsShown) return;
  standingsShown = key;
  const names = Object.fromEntries(carList.map(c => [c.id, c.name]));
  host.innerHTML = `<table class="standings">${standingsRows(v.standings, names, fmt).map(r =>
    `<tr${r.player ? ' class="you"' : ""}><td>${r.place}</td><td>${r.name}</td><td>${r.time}</td><td>${r.gap}</td></tr>`).join("")}</table>`;
}
function updateHud(v) {
  updateNote(v);
  $("place").hidden = !(v.field > 1 && v.phase !== "ready");
  $("place").textContent = `P${v.position}/${v.field}`;
  const c = v.car;
  const kmh = Math.round(c.speed * 3.6);
  $("kmh").textContent = kmh;
  $("gear").textContent = c.reverse ? "R" : c.speed < 1 && v.phase !== "racing" ? "N" : carInfo().electric ? "D" : c.gear;
  $("drift").classList.toggle("on", v.drift > 0);
  if (v.drift > 0) { $("driftPts").textContent = v.drift; $("driftMul").textContent = v.driftMul > 1 ? `×${v.driftMul}` : ""; }
  const lit = Math.round(clamp((c.rpm - (carInfo().rpmLow || 3600)) / ((carInfo().rpmHigh || 7600) - (carInfo().rpmLow || 3600)), 0, 1) * 15);
  ledEls.forEach((el, i) => el.classList.toggle("on", i < lit));
  const wear = 1 - c.wear;
  const t = $("tyre").firstElementChild; t.style.width = `${Math.max(wear * 100, 2)}%`; t.style.background = wear > 0.6 ? "#2fd26b" : wear > 0.35 ? "#f4c20d" : "#ff3b30";
  $("lapno").textContent = `${Math.min(v.lap, v.laps)}/${v.laps}`;
  $("laptime").textContent = v.phase === "racing" || v.phase === "finished" ? fmt(v.lapTime) : "0:00.000";
  $("last").textContent = fmt(v.last); $("best").textContent = fmt(v.best);
  sectorEls.forEach((el, i) => {
    let cls = "";
    if (i < v.sector) cls = v.bestSectors[i] > 0 && v.sectors[i] <= v.bestSectors[i] + 1e-9 ? "good" : v.bestSectors[i] > 0 ? "slow" : "good";
    else if (i === v.sector && v.phase === "racing") cls = "cur";
    el.className = cls;
  });
  const d = $("deltanum"), fill = $("deltafill");
  if (v.hasDelta) {
    const x = clamp(v.delta / 2, -1, 1) * 50;
    fill.style.left = x < 0 ? `${50 + x}%` : "50%"; fill.style.width = `${Math.abs(x)}%`; fill.style.background = v.delta <= 0 ? "#2fd26b" : "#ff3b30";
    d.textContent = (v.delta > 0 ? "+" : "−") + Math.abs(v.delta).toFixed(3); d.style.color = v.delta <= 0 ? "#2fd26b" : "#ff6b60";
  } else { fill.style.width = "0"; d.textContent = ""; }
  lightEls.forEach((el, i) => el.classList.toggle("on", i < v.lights));
  $("lights").classList.toggle("show", v.lights > 0);
  drawMinimap(c, v.ghost ? { X: v.ghost.x, Y: v.ghost.y } : null, v.rivals || []);
}
const dropsCtx = $("drops").getContext("2d");
const lensDrops = new Drops();
const linesCtx = $("lines").getContext("2d");
function speedLines(c, t) {
  const w = $("lines").width, h = $("lines").height;
  linesCtx.clearRect(0, 0, w, h);
  const k = clamp((c.speed - 55) / 40, 0, 1) * motion.speedLines;
  if (k <= 0.02) return;
  linesCtx.lineWidth = 2; linesCtx.strokeStyle = `rgba(255,255,255,${0.16 * k})`;
  const cx = w / 2, cy = h * 0.52, R = Math.hypot(w, h) / 2;
  for (let i = 0; i < 38; i++) {
    const a = (i * 2.399 + Math.floor(t * 18) * 0.37 * (i % 3)) % (Math.PI * 2);
    const r0 = R * (0.52 + ((i * 53) % 17) / 60), r1 = r0 + R * (0.12 + k * 0.28);
    linesCtx.beginPath(); linesCtx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.8); linesCtx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.8); linesCtx.stroke();
  }
}

// ---- the loop ---------------------------------------------------------------------------------
const FIXED = 1 / 60;
function frame(now) {
  requestAnimationFrame(frame);
  pollGamepadMenu();
  if (!world || contextLost) return;
  { const b = canvas.getBoundingClientRect(); if (Math.round(b.width) !== W || Math.round(b.height) !== H) resize(); }
  const dt = Math.min((now - last) / 1000 || 0, 0.1); last = now;
  const active = simActive({ started, running, paused, portrait: portrait.matches, phase: cur && cur.phase });
  if (active) {
    acc += dt;
    let n = 0;
    const [steer, thr, brk, hb, rev] = readInput();
    while (acc >= FIXED && n++ < 6) {
      prev = cur;
      cur = JSON.parse(window.step(FIXED, steer, thr, brk, hb, rev));
      acc -= FIXED;
      for (const e of cur.events || []) handle(e, cur.car);
    }
    if (n >= 6) acc = 0;
  } else if (!started) {
    // Idle on the grid for the menu's camera.
    cur = JSON.parse(window.step(0, 0, 0, 0, false)); prev = cur;
  }
  const a = active ? acc / FIXED : 1;
  const c = lerpCar(prev.car, cur.car, a);
  car.update(c, dt);
  const pos = toScene(c.x, c.y, 0);
  car.root.position.set(pos.x, c.z, pos.z);
  world.setLights(cur.lights);
  world.follow(pos);
  updateRivals(a, dt);
  if (cur.ghost) {
    const gp = toScene(cur.ghost.x, cur.ghost.y, 0);
    ghost.root.visible = ghostVisible(gp.x, gp.z, pos.x, pos.z); // hidden while it would clip through the car
    ghost.root.position.set(gp.x, cur.ghost.z || 0, gp.z); ghost.root.rotation.y = cur.ghost.h;
  } else ghost.root.visible = false;
  if (active) emitEffects(dt, c);
  if (!paused) fx.update(dt);
  if (studioOn) studioCamera(dt); else updateCamera(dt, c, a);
  // A shallow depth of field in the intro and on the pause and results screens, a hint of it
  // while racing; the car is the point of focus.
  const cinematic = !started || cur.phase === "ready" || paused || !$("results").hidden;
  dofNow += ((cinematic ? 0.011 : 0.0016) - dofNow) * (1 - Math.exp(-dt * 3));
  focusPoint.set(pos.x, 0.7 + c.z, pos.z).project(camera);
  fx.rain.update(camera.position, now / 1000, !!world.rainOn, world.nightMode);
  menuTick ^= 1; // the hint of depth of field while racing is not worth sixteen more taps per pixel, so it is off below 0.004
  if (started || paused || menuTick) post.render(studioOn ? studio : world.scene, camera, { speed: c.speed * motion.speedBlur, time: now / 1000, dof: post.useFx && !studioOn && dofNow > 0.004 ? dofNow : 0, focus: [focusPoint.x * 0.5 + 0.5, focusPoint.y * 0.5 + 0.5], focusR: cinematic ? 0.14 : 0.3 });
  if (post.useFx) {
    lensDrops.step(Math.min(dt, 0.1), !!world.rainOn && !paused, c.speed);
    lensDrops.draw(dropsCtx, $("drops").width, $("drops").height);
  }
  watchFrameRate(now, active);
  if (started && !paused) { updateHud(cur); speedLines(c, now / 1000); }
  if (!$("results").hidden) renderStandings(cur);
  sound.update(c, active && cur.phase !== "ready");
}
// Steps the quality down when the machine cannot hold the frame rate. It looks at a
// smoothed frame time, needs several slow checks in a row, and never steps back up
// on its own once it has stepped down (that would flicker between two settings).
let lastFrameAt = 0, framesSeen = 0;
function watchFrameRate(now, active) {
  const ms = now - lastFrameAt; lastFrameAt = now;
  if (!qAuto || !active || ms > 250 || document.hidden) { qTimer = 0; return; }
  if (++framesSeen < 90) return; // let the scene warm up: shaders compile on the first frames
  frameMs += (ms - frameMs) * 0.05;
  qTimer += ms / 1000;
  if (qTimer < 2) return;
  qTimer = 0;
  qBad = frameMs > 26 ? qBad + 1 : 0;
  if (qBad >= 2 && qLevel < QUALITY.length - 1) { qLevel++; qBad = 0; framesSeen = 30; frameMs = 16.7; applyQuality(); }
}

function lerpCar(p, q, a) {
  if (a >= 1 || !p) return q;
  const o = { ...q };
  o.x = p.x + (q.x - p.x) * a; o.y = p.y + (q.y - p.y) * a;
  o.heading = p.heading + wrap(q.heading - p.heading) * a;
  for (const k of ["z", "clear", "pitch"]) o[k] = p[k] + (q[k] - p[k]) * a;
  return o;
}
boot().catch(err => { console.error(err); $("go").textContent = "Could not load the game"; });

// The page is a game, not a document: pinching and double-tapping must not zoom it (Safari ignores the viewport
// flags and touch-action for these).
for (const t of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(t, e => e.preventDefault());
document.addEventListener("touchmove", e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
