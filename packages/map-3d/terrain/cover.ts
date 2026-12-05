// What covers the land beyond its surfaces (docs/3d-renderer.md §4.3), by where it lies, not what its squares are:
//  - bare rock where the ground is steep, its texture laid from the side it faces, so it stretches less down a
//    mountain's steepest sides (and a little more on slopes of about 18° to 45°, or 55° facing a corner, where it's
//    blended);
//  - snow high up, lower towards the poles, where the ground's level enough to hold it;
//  - wet ground (darker, shinier, whatever its surface) at the waterline, where the land comes down to water: a band
//    along the water's edge, about as wide however gently the land rises from it, not all of a low shore (#1508).
// Pure: each is a share from 0 to 1, as the land's shader works it out at every point it draws (`landMaterial.ts`),
//  from the same numbers (`coverGlsl`), so the tests can say where each lies.

/** The numbers each cover's worked out from. */
export const COVER = {
  // Rock from where the ground's normal tilts below `rockFrom` upright (about 14° from level), wholly rock by `rockTo`
  //  (about 28°).
  rockFrom: 0.97,
  rockTo: 0.88,
  // On ground that isn't rock already (its surface's), only steeper: from about 28°, wholly by about 40°, so a hill's
  //  grassy, but its steepest; mixed by how much of its surface is rock (#1511).
  softFrom: 0.88,
  softTo: 0.766,
  // An ice sheet's snow (#1366) is never rock: less from `iceFrom` of the ground, none from `iceTo`, its steep faces
  //  bare ice instead (`iceFace`), so a cliff where the sheet meets the sea or the tundra, half snow, is ice too.
  iceFrom: 0.02,
  iceTo: 0.3,
  // Rock's texture is laid from above, from the east or west, and from the north or south, each weighed by how
  //  squarely the ground faces it: by how far the normal's part along it is over `rockFaces`, to the power of
  //  `rockSharp`. So ground tilted less than about 17°, gentler than nearly all rock, is laid from above alone, as the
  //  other surfaces are, and a mountain's steep side mostly from the side it faces.
  rockFaces: 0.3,
  rockSharp: 4,
  // Snow from this height at the equator, and at the poles; whole a little above. A mountain's top is mostly 0.75 to
  //  0.95 high, about 0.85, up to about 1.05 in a massif, so fewer peaks are capped near the equator, and nearly all
  //  from halfway to the poles, a little fewer than before mountains rose (#1391).
  snowAtEquator: 0.86,
  snowAtPoles: 0.56,
  snowDeepens: 0.08,
  // Snow lies on ground more upright than `snowSlips` (about 53° from level), wholly by `snowHolds` (about 37°), as a
  //  peak's top is steep.
  snowSlips: 0.6,
  snowHolds: 0.8,
  // Wet where water squares are this share of what the ground's blended from, wholly by the second; up to this height
  //  over the sea.
  wetFrom: 0.1,
  wetTo: 0.4,
  wetUpTo: 0.03,
  // And within about this far of the waterline, wholly within the first, in world units (`fromWater`): so on a low,
  //  gentle shore, only along the water's edge. How far's its height over how steeply it rises, but no less steeply
  //  than `wetLevel` (the tangent of its slope), so level ground just over the water isn't wet all over.
  wetNear: 0.02,
  wetFar: 0.06,
  wetLevel: 0.02,
  // Wet ground's roughness, smoother than dry, and how much of its surface's bumps it smooths away, so it shines as a
  //  sheen rather than glinting off every bump, as wet grass would sparkle at a lower roughness.
  wetRoughness: 0.5,
  wetSmooths: 0.5,
} as const;

/** From 0 below `from` to 1 above `to`, smoothly: GLSL's `smoothstep`. */
export const smooth = (from: number, to: number, value: number): number => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));

  return t * t * (3 - 2 * t);
};

/**
 * How far a point is from the equator (0) to the poles (1), from how far down the ground it is (`v`), on a ground
 *  `extent` from pole to pole: the same at every copy of the world, a period above or below.
 */
export const latitudeOf = (v: number, extent: number): number => {
  const down = ((v % extent) + extent) % extent;

  return Math.min(1, Math.abs((2 * down) / extent - 1));
};

/**
 * How much of the ground is bare rock, by how upright its normal is (its `y`, 1 on level ground), where `rocky` of its
 *  surface is rock already and `sandy` sand, or snow, as an ice sheet's is: none where it's mostly sand or snow, as a
 *  dune's steep side is still sand and an ice sheet's cliff is ice (`iceFace`, #1366), but a mountain's foot beside a
 *  desert, half sand, as rocky as ever.
 */
export const rockness = (
  upright: number,
  rocky = 1,
  sandy = 0,
  snowy = 0
): number =>
  (1 -
    smooth(
      COVER.softTo + (COVER.rockTo - COVER.softTo) * rocky,
      COVER.softFrom + (COVER.rockFrom - COVER.softFrom) * rocky,
      upright
    )) *
  (1 - smooth(0.5, 1, sandy)) *
  (1 - smooth(COVER.iceFrom, COVER.iceTo, snowy));

/** The colour of an ice sheet's steep faces (`iceFace`): the blue of ice seen through, not snow lying on it. */
export const ICE_FACE = '#9cc3d5';

/**
 * How much of the ground is an ice sheet's bare ice, by how upright its normal is (its `y`), where `snowy` of its
 *  surface is snow (an ice sheet's, #1366): where it's as steep as land that isn't rock would be bare rock
 *  (`COVER.softFrom` to `softTo`), as much as the ground's mostly snow, so its cliffs at the sea are ice.
 */
export const iceFace = (upright: number, snowy: number): number =>
  (1 - smooth(COVER.softTo, COVER.softFrom, upright)) *
  smooth(COVER.iceFrom, COVER.iceTo, snowy);

/**
 * How much of rock's texture is laid from the east or west, from above, and from the north or south, at ground whose
 *  normal is `normal` (east, up and south, of length 1): from 0 to 1, adding up to 1.
 */
export const rockFacing = (
  normal: [number, number, number]
): [number, number, number] => {
  const weights = normal.map(
      (part) => Math.max(0, Math.abs(part) - COVER.rockFaces) ** COVER.rockSharp
    ) as [number, number, number],
    total = weights[0] + weights[1] + weights[2];

  return weights.map((weight) => weight / total) as [number, number, number];
};

/**
 * How much of the ground is snow, by its height, how upright its normal is, and how far it is from the equator (0)
 *  to the poles (1).
 */
export const snowiness = (
  height: number,
  upright: number,
  latitude: number
): number => {
  const line =
    COVER.snowAtEquator + (COVER.snowAtPoles - COVER.snowAtEquator) * latitude;

  return (
    smooth(line, line + COVER.snowDeepens, height) *
    smooth(COVER.snowSlips, COVER.snowHolds, upright)
  );
};

/**
 * About how far ground `height` over the sea, whose normal is `upright` (its `y`), is from the waterline, in world
 *  units: its height over how steeply it rises, as though it rose as steeply all the way from the water.
 */
export const fromWater = (height: number, upright: number): number =>
  Math.max(0, height) /
  Math.max(
    COVER.wetLevel,
    Math.sqrt(Math.max(0, 1 - upright * upright)) / Math.max(upright, 1e-6)
  );

/**
 * How wet the ground is, by its height, how much of what it's blended from is water squares (`shore`), and how far
 *  it is from the waterline by how upright its normal is (`fromWater`).
 */
export const wetness = (
  height: number,
  shore: number,
  upright: number
): number =>
  smooth(COVER.wetFrom, COVER.wetTo, shore) *
  (1 - smooth(0, COVER.wetUpTo, height)) *
  (1 - smooth(COVER.wetNear, COVER.wetFar, fromWater(height, upright)));

/** A number as GLSL has it: a float, with its point. */
export const glslNumber = (value: number): string =>
  Number.isInteger(value) ? `${value}.0` : `${value}`;

/** The same, in GLSL, for the land's shader. */
export const coverGlsl = `
float coverLatitude(float v, float extent) {
  float down = mod(v, extent);

  return min(1.0, abs(2.0 * down / extent - 1.0));
}

float coverRock(float upright, float rocky, float sandy, float snowy) {
  return (1.0 - smoothstep(
    mix(${glslNumber(COVER.softTo)}, ${glslNumber(COVER.rockTo)}, rocky),
    mix(${glslNumber(COVER.softFrom)}, ${glslNumber(COVER.rockFrom)}, rocky),
    upright
  )) * (1.0 - smoothstep(0.5, 1.0, sandy)) * (1.0 - smoothstep(${glslNumber(
    COVER.iceFrom
  )}, ${glslNumber(COVER.iceTo)}, snowy));
}

float coverIce(float upright, float snowy) {
  return (1.0 - smoothstep(${glslNumber(COVER.softTo)}, ${glslNumber(
  COVER.softFrom
)}, upright)) * smoothstep(${glslNumber(COVER.iceFrom)}, ${glslNumber(
  COVER.iceTo
)}, snowy);
}

vec3 coverRockFacing(vec3 normal) {
  vec3 weights = pow(max(abs(normal) - ${glslNumber(
    COVER.rockFaces
  )}, 0.0), vec3(${glslNumber(COVER.rockSharp)}));

  return weights / (weights.x + weights.y + weights.z);
}

float coverSnow(float height, float upright, float latitude) {
  float line = ${glslNumber(COVER.snowAtEquator)} + (${glslNumber(
  COVER.snowAtPoles
)} - ${glslNumber(COVER.snowAtEquator)}) * latitude;

  return smoothstep(line, line + ${glslNumber(
    COVER.snowDeepens
  )}, height) * smoothstep(${glslNumber(COVER.snowSlips)}, ${glslNumber(
  COVER.snowHolds
)}, upright);
}

float coverWet(float height, float shore, float upright) {
  float rises = sqrt(max(0.0, 1.0 - upright * upright)) / max(upright, 1e-6);
  float fromWater = max(0.0, height) / max(${glslNumber(
    COVER.wetLevel
  )}, rises);

  return smoothstep(${glslNumber(COVER.wetFrom)}, ${glslNumber(
  COVER.wetTo
)}, shore) * (1.0 - smoothstep(0.0, ${glslNumber(
  COVER.wetUpTo
)}, height)) * (1.0 - smoothstep(${glslNumber(COVER.wetNear)}, ${glslNumber(
  COVER.wetFar
)}, fromWater));
}
`;

export default coverGlsl;
