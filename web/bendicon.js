// The pace-note icon of a bend: the road coming up from the bottom, then an arc that turns by an
// angle that matches the severity (1 is a hairpin, 5 a fast sweeper), with an arrowhead at the end.
// It returns SVG markup in a 64 x 64 box; no browser is needed, so it is tested in Node.
export const TURN_DEGREES = { 1: 150, 2: 110, 3: 80, 4: 52, 5: 30 };

export function bendIcon(dir, severity) {
  const sev = Math.min(5, Math.max(1, Math.round(severity) || 5));
  const turn = TURN_DEGREES[sev] * Math.PI / 180;
  const r = sev === 1 ? 10 : 12;
  const sign = dir === "right" ? -1 : 1;            // mirror the drawing for a right-hand bend
  const X = x => +(32 + sign * (x - 32)).toFixed(2);
  const cx = 32 - r / 2, cy = 38;                     // the centre of the arc, in a left-hand drawing
  const arcAt = phi => [cx + r * Math.cos(phi), cy - r * Math.sin(phi)];
  const [sx, sy] = arcAt(0), [ex, ey] = arcAt(turn);
  const hx = -Math.sin(turn), hy = -Math.cos(turn);   // the heading at the end of the arc
  const tail = 6;                                      // a short straight after the arc
  const bx = ex + hx * tail, by = ey + hy * tail;
  const head = 9, wing = 6.5;                          // the arrowhead: a tip and two corners
  const tipX = bx + hx * head, tipY = by + hy * head;
  const nx = -hy, ny = hx;
  const road = `M ${X(sx)} 60 L ${X(sx)} ${sy.toFixed(2)} A ${r} ${r} 0 ${turn > Math.PI ? 1 : 0} ${sign > 0 ? 0 : 1} ${X(ex)} ${ey.toFixed(2)} L ${X(bx)} ${by.toFixed(2)}`;
  const arrow = `${X(tipX)},${tipY.toFixed(2)} ${X(bx + nx * wing)},${(by + ny * wing).toFixed(2)} ${X(bx - nx * wing)},${(by - ny * wing).toFixed(2)}`;
  return `<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">` +
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="${road}" stroke="#0a0d14" stroke-opacity=".55" stroke-width="10"/>` +
    `<path d="${road}" stroke="currentColor" stroke-width="5.5"/></g>` +
    `<polygon points="${arrow}" fill="currentColor" stroke="#0a0d14" stroke-opacity=".55" stroke-width="2.5" stroke-linejoin="round" paint-order="stroke"/></svg>`;
}
