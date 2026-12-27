// How much of the motion effects to play. With "reduce motion" switched on in the system, the
// camera does not shake, there are no speed lines and the edges of the picture do not blur
// when going fast: the game stays the same, only the movement of the picture is calmer.
export function motionScale(reduced) {
  return reduced ? { shake: 0, speedLines: 0, speedBlur: 0 } : { shake: 1, speedLines: 1, speedBlur: 1 };
}
