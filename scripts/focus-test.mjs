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
