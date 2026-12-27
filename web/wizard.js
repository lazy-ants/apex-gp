// The start screen as a row of steps, driven by the keyboard alone: left and right change the
// value of the row, Enter goes on to the next row and, from the last row of a step, to the next step (the last step starts the race), Escape or
// Backspace goes back, and up and down move between the rows of a step: up goes forward (to the next row,
// and past the last row to the next step), down goes back.
// No browser is needed, so the rules are tested in Node.
export const STEPS = [
  { id: "track", label: "Track", rows: 1 },
  { id: "car", label: "Car", rows: 2 },                                      // the car, its paint,
  { id: "rivals", label: "Rivals", rows: 1 },
  { id: "pace", label: "Pace", rows: 1, skip: ctx => ctx.rivals === 0 }, // no rivals, no pace to set
  { id: "laps", label: "Laps", rows: 1 },
  { id: "look", label: "Look", rows: 2 },                                  // light, quality
  { id: "start", label: "Start", rows: 1 },
];

export const visibleSteps = ctx => STEPS.filter(s => !(s.skip && s.skip(ctx)));

export const firstStep = () => ({ step: STEPS[0].id, row: 0 });

// Moves to a step by its id, for a click on its tab. A step that is hidden at the moment is refused.
export function jump(state, id, ctx) {
  return visibleSteps(ctx).some(s => s.id === id) ? { step: id, row: 0 } : state;
}

// state: { step, row }. Returns { state, action }; action is null, { type: "change", step, row, dir }
// or { type: "start" }.
export function wizardKey(state, key, ctx) {
  const steps = visibleSteps(ctx);
  let i = steps.findIndex(s => s.id === state.step);
  if (i < 0) { i = 0; state = { step: steps[0].id, row: 0 }; }
  const cur = steps[i];
  const go = to => ({ state: { step: steps[to].id, row: 0 }, action: null });
  const same = { state, action: null };
  switch (key) {
    case "Enter":
      if (state.row < cur.rows - 1) return { state: { ...state, row: state.row + 1 }, action: null }; // Car, then Paint, then on
      return i === steps.length - 1 ? { state, action: { type: "start" } } : go(i + 1);
    case "Escape": case "Backspace":
      return i === 0 ? same : go(i - 1);
    case "ArrowLeft": case "ArrowRight":
      if (cur.id === "start") return same;
      return { state, action: { type: "change", step: cur.id, row: state.row, dir: key === "ArrowRight" ? 1 : -1 } };
    case "ArrowUp": // forward: the next row, then the next step
      if (state.row < cur.rows - 1) return { state: { ...state, row: state.row + 1 }, action: null };
      return i < steps.length - 1 ? go(i + 1) : same;
    case "ArrowDown": // back: the previous row, then the previous step
      if (state.row > 0) return { state: { ...state, row: state.row - 1 }, action: null };
      return i > 0 ? go(i - 1) : same;
    default:
      return same;
  }
}
