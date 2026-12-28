// The ramps on the road as plain geometry, without the renderer. The simulation gives every ramp its
// lip (metres along the circuit), the length of the way up, the height, and the length of the way down.

// Height of the ramp at x metres from its foot: ever steeper up to the lip, then straight down.
export function rampHeight(jump, x) {
  if (x <= 0 || x >= jump.length + jump.back) return 0;
  if (x <= jump.length) return jump.height * (x / jump.length) ** 2;
  return jump.height * (1 - (x - jump.length) / jump.back);
}

// The distances from the foot at which the ramp is cut into strips; the lip is always one of them.
export function rampCuts(jump, up = 12, down = 3) {
  const cuts = [];
  for (let i = 0; i <= up; i++) cuts.push(jump.length * i / up);
  for (let i = 1; i <= down; i++) cuts.push(jump.length + jump.back * i / down);
  return cuts;
}

// The centre line at a distance along the circuit: the point and the direction of travel.
export function along(pts, tan, step, s) {
  const n = pts.length, x = (((s / step) % n) + n) % n, i = Math.floor(x) % n, j = (i + 1) % n, f = x - Math.floor(x);
  const tx = tan[i].x + (tan[j].x - tan[i].x) * f, ty = tan[i].y + (tan[j].y - tan[i].y) * f, len = Math.hypot(tx, ty);
  return { x: pts[i].x + (pts[j].x - pts[i].x) * f, y: pts[i].y + (pts[j].y - pts[i].y) * f, tx: tx / len, ty: ty / len };
}
