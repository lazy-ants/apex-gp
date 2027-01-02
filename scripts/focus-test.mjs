// The dialog focus rule, with a fake dialog that answers selector queries from a table.
import assert from "node:assert/strict";
import { focusTarget, MAIN, ANY } from "../web/focus.js";

const dialog = table => ({ querySelector: sel => table[sel] ?? null });
const main = { id: "go" }, other = { id: "link" };

assert.equal(focusTarget(dialog({ [MAIN]: main, [ANY]: other })), main, "the main button wins");
assert.equal(focusTarget(dialog({ [ANY]: other })), other, "without a main button, the first usable one");
assert.equal(focusTarget(dialog({})), null, "a dialog with no buttons gets nothing");
// The selectors skip hidden and disabled buttons, as the menu's Start button is disabled while it loads.
assert.ok(MAIN.includes(":not([disabled])") && MAIN.includes(":not([hidden])"), "a disabled or hidden main button is skipped");
assert.ok(ANY.includes(":not([disabled])") && ANY.includes(":not([hidden])"));
console.log("focus test passed");

// Tab goes round the dialog.
{
  const { tabWithin } = await import("../web/focus.js");
  const [a, b, c] = [{ n: "a" }, { n: "b" }, { n: "c" }];
  assert.equal(tabWithin([a, b, c], a, false), b);
  assert.equal(tabWithin([a, b, c], c, false), a, "after the last comes the first");
  assert.equal(tabWithin([a, b, c], a, true), c, "Shift+Tab from the first goes to the last");
  assert.equal(tabWithin([a, b, c], { n: "outside" }, false), a, "from outside the dialog it enters at the start");
  assert.equal(tabWithin([a, b, c], { n: "outside" }, true), c);
  assert.equal(tabWithin([a], a, false), a, "a single button keeps the focus");
  assert.equal(tabWithin([], a, false), null, "no buttons, nothing to do");
  console.log("tab test passed");
}

// Enter and Space press the focused button of an open dialog, and nothing else.
{
  const { pressesButton } = await import("../web/focus.js");
  const el = (tagName, inDialog) => ({ tagName, closest: sel => (sel === ".overlay:not([hidden])" && inDialog ? {} : null) });
  assert.equal(pressesButton(el("BUTTON", true)), true);
  assert.equal(pressesButton(el("BUTTON", false)), false, "a button outside an open dialog leaves Space to the brake");
  assert.equal(pressesButton(el("BODY", true)), false);
  assert.equal(pressesButton(null), false);
  console.log("button keys test passed");
}
