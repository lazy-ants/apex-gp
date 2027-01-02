// The keyboard: which key an event means, and which keys are down.

// The name of a key as the game knows it. Letters are in lower case. On a layout without Latin letters
// (Cyrillic, Greek, ...) the letter is the one printed at the same place of a Latin keyboard, so WASD and
// the shortcuts work without switching the layout. A Latin layout such as AZERTY keeps its own letters.
export function keyName(e) {
  if (/^[a-z]$/i.test(e.key)) return e.key.toLowerCase();
  const letter = /^Key([A-Z])$/.exec(e.code || "");
  return letter && e.key.length === 1 ? letter[1].toLowerCase() : e.key;
}

// The keys that are down, by their place on the keyboard: a key that is released is found again even when
// Shift or the layout has changed what it types, and of two Shift keys one can stay down.
export class HeldKeys {
  #down = new Map();
  press(e) { this.#down.set(e.code || e.key, keyName(e)); }
  release(e) { this.#down.delete(e.code || e.key); }
  has(name) { return [...this.#down.values()].includes(name); }
  clear() { this.#down.clear(); }
}
