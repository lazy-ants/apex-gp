// Fits a circuit (x, y pairs in metres, y pointing north) into a w x h picture with a margin
// on every side, keeping the shape and centring it. Returns the scale and the two mappings.
// No browser is needed, so it is tested in Node.
export function fitPoints(points, w, h, pad) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < points.length; i += 2) {
    x0 = Math.min(x0, points[i]); x1 = Math.max(x1, points[i]);
    y0 = Math.min(y0, points[i + 1]); y1 = Math.max(y1, points[i + 1]);
  }
  if (!isFinite(x0)) return { s: 1, X: x => w / 2 + x, Y: y => h / 2 - y };
  const dx = Math.max(x1 - x0, 1e-6), dy = Math.max(y1 - y0, 1e-6);
  const s = Math.min((w - 2 * pad) / dx, (h - 2 * pad) / dy);
  const ox = (w - dx * s) / 2 - x0 * s, oy = (h + dy * s) / 2 + y0 * s;
  return { s, X: x => ox + x * s, Y: y => oy - y * s };
}
