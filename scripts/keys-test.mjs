// The keyboard rules, with plain objects in place of browser events.
import assert from "node:assert/strict";
import { keyName, HeldKeys } from "../web/keys.js";

const ev = (key, code) => ({ key, code });

// The letters the game uses, on the Russian and the Ukrainian layout.
for (const [latin, ru, uk] of [["w", "ц", "ц"], ["a", "ф", "ф"], ["s", "ы", "і"], ["d", "в", "в"], ["x", "ч", "ч"], ["p", "з", "з"], ["r", "к", "к"], ["c", "с", "с"], ["t", "е", "е"], ["l", "д", "д"], ["m", "ь", "ь"], ["f", "а", "а"]]) {
  const code = `Key${latin.toUpperCase()}`;
  for (const k of [latin, latin.toUpperCase(), ru, uk, ru.toUpperCase()]) assert.equal(keyName(ev(k, code)), latin, `${k} at ${code}`);
}
// A Latin layout keeps its own letters: the key at the place of Q types A on AZERTY.
assert.equal(keyName(ev("a", "KeyQ")), "a");
for (const k of ["ArrowUp", "Shift", "Enter", " ", "Escape", "1"]) assert.equal(keyName(ev(k, "")), k);
assert.equal(keyName(ev("Dead", "KeyN")), "Dead", "a dead key is not a letter");
assert.equal(keyName({ key: "w" }), "w", "an event without a code");

const held = new HeldKeys();
held.press(ev("W", "KeyW"));
assert.ok(held.has("w"));
held.release(ev("ц", "KeyW"));
assert.ok(!held.has("w"), "released although the layout changed in between");
held.press(ev("Shift", "ShiftLeft")); held.press(ev("Shift", "ShiftRight")); held.release(ev("Shift", "ShiftLeft"));
assert.ok(held.has("Shift"), "the other Shift is still down");
held.clear();
assert.ok(!held.has("Shift"));
console.log("keys test passed");
