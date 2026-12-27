// Whether the simulation should be stepped this frame. After the chequered flag the race is over
// (`running` is false) but the cars must roll on along the circuit, not freeze on the line, so
// the simulation goes on in the "finished" phase until the player leaves for the menu or a new race.
export function simActive({ started, running, paused, portrait, phase }) {
  if (!started || paused || portrait) return false;
  return running || phase === "finished";
}
