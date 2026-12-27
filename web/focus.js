// Which control of a dialog gets the focus when it opens: the main button (the one styled
// as the primary action) if there is one that can be used, else the first usable button.
export const MAIN = "button.go:not([hidden]):not([disabled])";
export const ANY = "button:not([hidden]):not([disabled])";

export function focusTarget(overlay) {
  return overlay.querySelector(MAIN) || overlay.querySelector(ANY);
}

// Tab inside a dialog goes round its buttons instead of leaving for the page behind it.
// `items` are the focusable controls in order, `current` the one that has the focus now.
export function tabWithin(items, current, backwards) {
  if (!items.length) return null;
  const i = items.indexOf(current);
  if (i < 0) return backwards ? items[items.length - 1] : items[0];
  return items[(i + (backwards ? items.length - 1 : 1)) % items.length];
}
