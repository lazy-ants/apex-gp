// Personal records, kept in the browser: the best lap of every circuit and car (with
// the ghost to race against) and the five fastest valid laps. Nothing leaves the device.
const KEY = "apex-gp-records-v1";
const TOP = 5;

export const recordKey = (track, car) => `${track}|${car}`;

export function loadAll(storage) {
  try {
    const raw = JSON.parse(storage.getItem(KEY) || "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    // Whatever is stored may have been edited or damaged: keep only what is well formed.
    const all = {};
    for (const [k, rec] of Object.entries(raw)) {
      if (!rec || typeof rec !== "object") continue;
      const laps = Array.isArray(rec.laps) ? rec.laps.filter(l => l && Number.isFinite(l.t) && l.t > 0) : [];
      const b = rec.best;
      const best = b && Number.isFinite(b.time) && b.time > 0 && Array.isArray(b.trace) && Array.isArray(b.poses) ? b : undefined;
      all[k] = { laps, ...(best ? { best, at: rec.at } : {}) };
    }
    return all;
  } catch { return {}; }
}

function write(storage, all) {
  try { storage.setItem(KEY, JSON.stringify(all)); return true; } catch { return false; } // storage full or blocked
}

// A valid lap: keeps the five fastest, newest first on ties.
export function addLap(storage, track, car, time, now = Date.now()) {
  if (!(time > 0) || !Number.isFinite(time)) return null;
  const all = loadAll(storage), k = recordKey(track, car);
  const rec = all[k] || { laps: [] };
  rec.laps = [...(rec.laps || []), { t: time, at: now }].sort((a, b) => a.t - b.t || b.at - a.at).slice(0, TOP);
  all[k] = rec;
  write(storage, all);
  return rec;
}

// A new best lap with its ghost. Only a faster lap replaces what is stored.
export function saveBest(storage, track, car, best, now = Date.now()) {
  if (!best || !(best.time > 0)) return false;
  const all = loadAll(storage), k = recordKey(track, car);
  const rec = all[k] || { laps: [] };
  if (rec.best && rec.best.time <= best.time) return false;
  rec.best = best; rec.at = now;
  all[k] = rec;
  return write(storage, all);
}

export const bestOf = (storage, track, car) => (loadAll(storage)[recordKey(track, car)] || {}).best || null;
export const lapsOf = (storage, track, car) => (loadAll(storage)[recordKey(track, car)] || {}).laps || [];

// Rows for the records list: every circuit and car that has a time, fastest first per circuit.
export function summary(storage, tracks, cars) {
  const all = loadAll(storage), rows = [];
  for (const t of tracks) {
    for (const c of cars) {
      const rec = all[recordKey(t.id, c.id)];
      const time = rec && rec.best ? rec.best.time : rec && rec.laps && rec.laps[0] ? rec.laps[0].t : 0;
      if (time > 0) rows.push({ track: t.name, trackId: t.id, car: c.name, carId: c.id, time });
    }
  }
  return rows;
}

export function fmtTime(t) {
  const ms = Math.round(t * 1000), m = Math.floor(ms / 60000);
  return `${m}:${((ms - m * 60000) / 1000).toFixed(3).padStart(6, "0")}`;
}

// The ghost cannot be bumped: when it is closer than this to the car (metres) it would only
// clip through it, so it is not drawn.
export const GHOST_HIDE_DIST = 0.5;
export const ghostVisible = (gx, gz, px, pz) => Math.hypot(gx - px, gz - pz) >= GHOST_HIDE_DIST;
