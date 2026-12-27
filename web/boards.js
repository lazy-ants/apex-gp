// Braking boards: where the 100 m and 50 m signs of a circuit stand and which way the bend after them
// goes. Worked out from the curvature, with no browser needed, so it is tested in Node.
import { nextBend } from "./notes.js";

export const BOARD_DISTANCES = [100, 50];
const FLAT_OUT = 5; // a sweeper of this severity needs no braking, so it gets no boards

// kappa: curvature every `step` metres around a closed circuit, positive when the road bends left.
// Returns [{ i, metres, dir, side }]: the point of the circuit, the number on the board, the direction of
// the bend, and the side of the road it stands on (1 left, -1 right): the outside of the bend, where a
// driver looks while braking.
export function brakingBoards(kappa, step) {
  const n = kappa.length, boards = [];
  if (!n || !(step > 0)) return boards;
  for (let i = 0; i < n; i++) {
    const bend = nextBend(kappa, step, i * step, step);
    const before = nextBend(kappa, step, ((i - 1 + n) % n) * step, 0);
    if (!bend || bend.distance > 0 || before || bend.severity >= FLAT_OUT) continue; // i is where a bend begins
    for (const metres of BOARD_DISTANCES) {
      const back = Math.round(metres / step);
      if (back >= n) continue;
      const at = (i - back + n) % n;
      // Within another bend the board would announce the wrong corner, so it is left out.
      const next = nextBend(kappa, step, at * step, metres + step);
      if (!next || Math.abs(next.distance - metres) > step) continue;
      boards.push({ i: at, metres, dir: bend.dir, side: bend.dir === "left" ? -1 : 1 });
    }
  }
  return boards;
}
