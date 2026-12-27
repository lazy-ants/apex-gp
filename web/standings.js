// The results table of a race with rivals: one row per car in the order of the finish, with the
// race time, and for the others the gap to the winner. Cars still on the road say so.
export function standingsRows(standings, names, fmt) {
  const winner = standings.find(s => s.finished);
  return standings.map((s, i) => ({
    place: i + 1,
    name: s.player ? "You" : (names[s.id] || s.id),
    player: !!s.player,
    time: s.finished ? fmt(s.time) : "on the road",
    gap: s.finished && winner && s !== winner ? `+${(s.time - winner.time).toFixed(3)}` : "",
  }));
}
