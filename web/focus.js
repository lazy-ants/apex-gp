// Which control of a dialog gets the focus when it opens: the main button (the one styled
// as the primary action) if there is one that can be used, else the first usable button.
export const MAIN = "button.go:not([hidden]):not([disabled])";
export const ANY = "button:not([hidden]):not([disabled])";

export function focusTarget(overlay) {
  return overlay.querySelector(MAIN) || overlay.querySelector(ANY);
}
