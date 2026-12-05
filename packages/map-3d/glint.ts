// A glint over what's yet to be found (#1513, docs/3d-renderer.md §5.4): a small star of light over a ruin, where a
//  goody hut is till it's entered, so the eye's caught by it at play's zoom among the trees, rocks and specials round
//  it. Now and then it flashes, bigger and brighter, each ruin out of step with the others; where less motion's asked
//  for, it shines steadily, a little less brightly, so it's still seen. Laid in the overlay with the plants that sway,
//  marked as a glint rather than a plant (`Layer#glinting`), and drawn by the overlay's shaders
//  (`overlayMaterial.ts`), moved by the wind's uniforms (`wind.ts`'s `blow`).

/** The glint (`glintNow` in `GLINT_GLSL`). */
export const GLINT = {
  // How long between its flashes, in seconds.
  cycle: 2.6,
  // How sharp a flash is: the higher, the shorter it is of the cycle.
  sharp: 14,
  // How bright it is between flashes, and at a flash's height, of its colour, glowing whatever lights it; and steady,
  //  where less motion's asked for.
  low: 0.35,
  high: 2.2,
  still: 0.9,
  // How big it's drawn between flashes, and at a flash's height, of how it's laid.
  small: 0.55,
  large: 1.5,
} as const;

/** The marker in a point's sway (`OverlayMesh#sway`) for a glint's point, where a plant's has how tall it is. */
export const GLINT_MARK = -1;

/** The phase a glint's at, `seconds` in by the clock; or, where it's not `moving` (less motion asked for), still. */
export const glintPhase = (seconds: number, moving: boolean): number =>
  moving ? (seconds / GLINT.cycle) % 1 : -1;

const glslNumber = (value: number): string =>
  Number.isInteger(value) ? `${value}.0` : `${value}`;

/**
 * The glint in a vertex shader: its uniform, the phase (`glintPhase`), and `glintNow(own)`, how bright a glint is now
 *  and how big, of how it's laid, by `own`, a place of its own that's the same however the world's drawn (for its
 *  step).
 */
export const GLINT_GLSL = `uniform float glintPhase;
vec2 glintNow(vec2 own) {
  if (glintPhase < 0.0) {
    return vec2(${glslNumber(GLINT.still)}, 1.0);
  }

  float glintStep = fract(sin(dot(own, vec2(39.3468, 11.135))) * 43758.5453);
  float glintFlash = pow(0.5 + 0.5 * sin(6.2831853 * (glintPhase + glintStep)), ${glslNumber(
    GLINT.sharp
  )});

  return vec2(
    mix(${glslNumber(GLINT.low)}, ${glslNumber(GLINT.high)}, glintFlash),
    mix(${glslNumber(GLINT.small)}, ${glslNumber(GLINT.large)}, glintFlash)
  );
}
`;
