// Pace notes: the next bend of the road as a direction, a severity from 1 (hairpin) to 5
// (a fast sweeper) and a distance, worked out from the circuit's curvature. No browser
// needed, so it is tested in Node.
const START = 1 / 160;   // curvature at which a bend begins (radius 160 m)
const END = 1 / 230;     // and at which it has ended
const LIMITS = [28, 45, 70, 100]; // smallest radius, in metres, of severity 1, 2, 3, 4

export const severityOf = radius => { const i = LIMITS.findIndex(l => radius <= l); return i < 0 ? 5 : i + 1; };

// kappa: curvature every `step` metres around a closed circuit, positive when the road
// bends left. s: where the car is, in metres. Returns null when there is no bend within
// `ahead` metres, otherwise { dir: "left" | "right", severity, distance, length }.
export function nextBend(kappa, step, s, ahead = 260) {
  const n = kappa.length;
  if (!n || !(step > 0)) return null;
  const at = i => kappa[((i % n) + n) % n];
  const first = Math.floor(s / step);
  const reach = Math.min(n, Math.ceil(ahead / step));
  let begin = -1;
  for (let k = 0; k <= reach; k++) if (Math.abs(at(first + k)) >= START) { begin = k; break; }
  if (begin < 0) return null;
  let peak = 0, end = begin;
  for (let k = begin; k < n; k++) {
    const v = at(first + k);
    // A bend ends where the curvature falls away (or changes direction).
    if (Math.abs(v) < END || (peak && Math.sign(v) !== Math.sign(peak))) break;
    if (Math.abs(v) > Math.abs(peak)) peak = v;
    end = k;
  }
  return {
    dir: peak > 0 ? "left" : "right",
    severity: severityOf(1 / Math.abs(peak)),
    distance: Math.max(0, begin * step - (s - first * step)),
    length: (end - begin + 1) * step,
  };
}
