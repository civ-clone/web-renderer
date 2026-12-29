// The sea's surface on the 3D map (docs/3d-renderer.md §4.4, plan 1.4): one surface at height 0, drawn over the land
//  wherever the land is below it, coloured by how deep the water is there, clear at the shore and deep blue out at
//  sea, with foam where it meets the land, the sky in it at a low angle, and the sun's glint.
//
// How deep the water is comes from the land's own heights: each chunk, as it's built, writes its points' heights into a
//  texture the size of the ground (`Ground`), which the surface reads where it's drawn. The texture repeats as the
//  world does, so the surface needs no copies: it's one square of water as wide as the camera sees, under the camera.
// The same texture says which points are on tiles never seen: the sea runs on there, and cloud covers them (§4.5), a
//  soft layer just over the low land round them (a hill or mountain beside them may stand through it), thinning out
//  over the tiles seen beside them, broken up by noise that repeats as the world does. A tile seen once its chunk's
//  been laid clears its cloud over half a second (`Water#clear`), as the cloud has a channel of its own; the water's
//  there at once.
//
// At the sea's edge, its foam and the water clear over the land just under it are each a band about as wide however
//  gently the land falls away under the water (`SHORE`, #1508): by about how far from the shore each point is, its
//  depth over how steeply the land falls there, read from the same texture a point either side.
//
// A lake (`terrain/lakes.ts`) is the same surface, but its water is a river's (`riverMaterial.ts`), lighter where it's
//  shallow and darker and greener where it's deep, with less foam and a wider clear band at its shore, as still water
//  has (`LAKE`): by how much of each point's water is a lake's, which the texture holds too, so the two blend.
//
// It moves (#1365): waves run across it with the wind (`wind.ts`), long swell out at sea and shorter chop nearer the
//  land, as its normals rather than its surface, so it stays at height 0 for all that stands on it, picks and meets
//  it (`SEA_WAVES`); and waves break on the shore, their foam washing back out and fading (`SURF`). A lake has only the
//  chop, and less of it; a river's mouth neither, as its water runs on into the sea's. Where less motion's asked for,
//  they stay as they are (`Water#move`).

import {
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  RGBAFormat,
  RepeatWrapping,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { ChunkMesh } from './terrain/chunks';
import { glslNumber, smooth } from './terrain/cover';
import { RIVER_WATER, latticeOf } from './riverMaterial';
import { WIND } from './wind';

/**
 * How the land's points lie on the ground: how many across and down, how far apart, and whether it wraps down, and
 *  across, as it does unless it's said not to (#2451).
 */
export type Ground = {
  columns: number;
  rows: number;
  spacingU: number;
  spacingV: number;
  wrapsV: boolean;
  wrapsU?: boolean;
};

/**
 * The order what's see-through is drawn in, all of it after everything solid: the sea, then the grid's lines
 *  (`grid.ts`), then the square under the pointer lit (`highlight.ts`), then smog over the land, then the cloud, then
 *  smoke rising from a city or burst in battle, then what stands over units and cities (`markers/drawMarker.ts`). The sea and the cloud
 *  are each one plane across the world, which three.js can only order by this: it orders what's see-through by it,
 *  then by how far each thing's middle is, which says nothing for a plane that size. The lines, the light and smog are
 *  never under the sea's surface, so after it is always right: drawn before it, the sea would be painted over them.
 *  The light's after the lines, so it's drawn over the line at a square's edge on every chunk alike, not over some and
 *  under others as the camera moves. They can be over the cloud on high land, but the cloud's after them, as it's
 *  under them on low land, which is more often; and the light's never on a square never seen, nor the lines but a step
 *  past the edge of what has been. Smoke rises well over the cloud's plane, so where they meet on the screen the
 *  smoke's nearer: drawn before it, the cloud would paint over its tops. A fire's flames are drawn before the cloud,
 *  then their solid cores' depth (`FIRE_DEPTH_ORDER`), so the cloud and smoke behind a fire are hidden by it and what's
 *  in front of it still veils it (`plume.ts`).
 */
export const SEA_ORDER = 1,
  // Units' models (`markers/drawMarker.ts`), solid: after the land and what's laid on it, so each marks only what's seen of it
  //  (`overNames`), not what the land or a tree drawn after it then hides.
  MODEL_ORDER = 0.5,
  // What swims in the sea (`afloat.ts`), after it, so it isn't hidden under it, and before the grid's lines, which are
  //  drawn over it as over the sea.
  AFLOAT_ORDER = 1.1,
  // Foam on the sea (`foamMaterial`, wakes and fish's rings), seen through, over it and what swims in it.
  FOAM_ORDER = 1.15,
  GRID_ORDER = 1.2,
  // Borders (`borders.ts`, #1975): over the grid's lines and under the square lit, which says more of the moment.
  BORDER_ORDER = 1.22,
  // The names of the map's landmarks (`landmarkNames.ts`, #2124), written on the ground: over the borders, as they
  //  are over the land, and under the square lit.
  NAME_ORDER = 1.23,
  HIGHLIGHT_ORDER = 1.25,
  SMOG_ORDER = 1.5,
  FIRE_ORDER = 1.9,
  FIRE_DEPTH_ORDER = 1.95,
  CLOUD_ORDER = 2,
  SMOKE_ORDER = 2.6;

/**
 * The sea's edge (#1508), in world units, by about how far a point is from the shore (`fromShore`), not by how deep it
 *  is alone, which on a gently shelving shore (a swamp's, say) spread both far out: foam, wholly to `foamNear` from
 *  the shore and none by `foamFar`, as much as `foamShare` of the water's colour; and the water clear over the land to
 *  `clearTo`, and clearer still over land within `clearUnder` of the surface (half clear at half that), so it's seldom
 *  drawn over land as near as that. The land's taken to fall away under the water no more gently than `level` (a tangent), so where it's
 *  level, a shelf, it's far from the shore, however shallow. Where a river runs into the sea or a lake, its foam's gone
 *  from across the river's mouth, as the river's water runs on into it, and comes back smoothly past its banks
 *  (`ChunkMesh#mouth`). Nor's the water clearer there than it ever is, so the land just under it doesn't show between
 *  the river's water and the sea's, but only over the river's water, by how much of the mouth a point is to the power
 *  `mouthOpaque`: all of it across the river's water, falling to under a twentieth half way to where the foam's all
 *  back, so past the banks the water's as clear at the shore as anywhere.
 */
export const SHORE = {
  foamNear: 0.02,
  foamFar: 0.06,
  foamShare: 0.6,
  clearTo: 0.03,
  clearUnder: 0.001,
  level: 0.02,
  mouthOpaque: 8,
} as const;

/**
 * A lake's water, where it's different from the sea's (`SHORE`): as much as `foamShare` of its colour foam at the
 *  shore, as it's still; clear over the land to `clearTo` from it; and a river's colour (`RIVER_WATER`), its banks' at
 *  the shore, wholly its middle's by `deep` deep.
 */
export const LAKE = {
  foamShare: 0.15,
  clearTo: 0.06,
  deep: 0.04,
} as const;

/** `sea`'s, `lake` of the way to `lakes` (a lake's, `LAKE`), as the shader mixes them. */
const byLake = (sea: number, lakes: number, lake: number): number =>
  sea + (lakes - sea) * lake;

/** About how far from the shore water `depth` deep is, where the land under it falls away `falls` a unit. */
export const fromShore = (depth: number, falls: number): number =>
  Math.max(0, depth) / Math.max(SHORE.level, falls);

/**
 * How much foam there is in the sea `depth` deep (more than 0: it's drawn nowhere else), where the land under it falls
 *  away `falls` a unit, `lake` of its water is a lake's, and `mouth` of it a river's mouth (`ChunkMesh#mouth`). A
 *  river's own foam is `terrain/ribbons.ts`'s `foamAt`.
 */
export const shoreFoam = (
  depth: number,
  falls: number,
  lake = 0,
  mouth = 0
): number =>
  (1 - smooth(SHORE.foamNear, SHORE.foamFar, fromShore(depth, falls))) *
  byLake(SHORE.foamShare, LAKE.foamShare, lake) *
  (1 - mouth);

/**
 * How much of the land under the sea `depth` deep (more than 0) shows through it there, where the land falls away
 *  `falls` a unit, `lake` of its water is a lake's, and `mouth` of it a river's mouth: from 0.06, as little as ever
 *  shows, to 1, all of it. None more than that over a river's water at its mouth, as it runs on into the sea's, so the
 *  land just under it doesn't show between them, but as clear as anywhere a little past its banks
 *  (`SHORE.mouthOpaque`).
 */
export const shoreClear = (
  depth: number,
  falls: number,
  lake = 0,
  mouth = 0
): number => {
  const shown =
    smooth(
      0,
      byLake(SHORE.clearTo, LAKE.clearTo, lake),
      fromShore(depth, falls)
    ) *
    smooth(0, SHORE.clearUnder, depth) *
    0.94;

  return 1 - (shown + (0.94 - shown) * mouth ** SHORE.mouthOpaque);
};

/** The sun's direction, towards it, and its colour, for the sea's glint. */
export type SunUniforms = {
  sunDirection: { value: Vector3 };
  sunColour: { value: Color };
};

/** The sun the sea's glint is from, until `Water#follow` moves it. */
export const SUN = {
  direction: new Vector3(0.5, 0.7, 0.4).normalize(),
  colour: new Color('#fff0d8'),
};

/**
 * The waves on the sea (#1365), each a ridge running across it: how long it is crest to crest (`length`), in world
 *  units; how steeply its sides slope at the most, as a tangent (`slope`); how far it's turned from the way the wind
 *  blows (`turn`, radians); and how long one takes to pass (`period`, seconds), longer the longer it is, as in deep
 *  water. The first are swell, out at sea, as much of it as `swell` says of a point (`seaSlope`); the rest, chop, over
 *  all the sea and lakes alike. Each fits a whole number of times across and down the world (`waveVectors`), so it's
 *  the same at every copy of it.
 */
export const SEA_WAVES = {
  waves: [
    { length: 1.9, slope: 0.07, turn: 0, period: 7.5 },
    { length: 1.1, slope: 0.06, turn: 0.45, period: 5.8 },
    { length: 0.47, slope: 0.07, turn: -0.35, period: 3.8 },
    { length: 0.23, slope: 0.06, turn: 0.8, period: 2.7 },
    { length: 0.11, slope: 0.05, turn: -0.95, period: 1.9 },
  ],
  // How many of the waves are swell, which stays out where it's deep (`swellDeep` deep, all of it).
  swells: 2,
  swellDeep: 0.06,
  // A lake's waves, of the sea's chop, and none of its swell.
  lakeShare: 0.35,
  // How much lighter a wave's side is turned towards the sun, and darker turned away, for each of its slope towards
  //  it: seen from above, as the map mostly is, the sky's barely in it to show them.
  shade: 2.5,
} as const;

/**
 * The waves breaking on the shore (#1365): each comes in from `reach` from the shore (`fromShore`) over `arrive` of
 *  its pass of `period` seconds, slowing as it comes (to the power `slowing`), a low ridge lighter by up to `swell`,
 *  about `swellWide` across, rising out of the water over the first `rises` of its pass;
 *  from `breaks` from the shore it breaks, its crest white as it comes in, sharp in front (`ahead`) and trailing foam
 *  behind (`behind`, from the first, where it starts to break, to the second, at the shore). Then, for the rest of
 *  its pass, its foam washes back out from the shore, as far as `wash`, its edge as soft as the breaking wave's trail
 *  was at the shore and growing softer (to `blur`), and breaking up into the water as it goes (`dissolve`), fading
 *  away; so the wave's foam runs on into the wash with no gap. As much as `share` of the
 *  water's colour foam at the most. Each stretch of the shore breaks its own moment, as much as `stagger` of a pass
 *  apart, by a noise about `cells` to a unit, so they don't all come in at once; the foam's broken up by one `fine`
 *  times finer. The foam along the shore reaches a little further out and back as each washes in (`run`, of its
 *  reach). None on a lake, nor where a lake's water is a point away (`lakeNear`: some from the first share of it,
 *  none from the second; the shader's `nearLake`), so a swamp's pool, only a few of the ground's points across, has
 *  none to its rim, while a sea's shore with a lake a tile inland keeps nearly all of it.
 */
export const SURF = {
  reach: 0.3,
  period: 5.5,
  arrive: 0.6,
  slowing: 1.6,
  swell: 0.18,
  swellWide: 0.045,
  rises: 0.15,
  breaks: 0.16,
  ahead: 0.008,
  behind: [0.02, 0.05],
  wash: 0.14,
  blur: 0.07,
  dissolve: 0.7,
  share: 0.6,
  stagger: 0.8,
  cells: 2.5,
  fine: 8,
  lakeNear: [0.12, 0.3],
  run: 0.25,
} as const;

/**
 * The waves' ridges across a world repeating every `period` (null the way it doesn't repeat): each wave's
 *  (`SEA_WAVES`) vector, the way it runs and how many times it repeats a unit times a whole turn, fitted to a whole
 *  number of waves across the world each way it repeats, so a wave meets itself where the world does.
 */
export const waveVectors = (period: {
  u: number | null;
  v: number | null;
}): [number, number][] =>
  SEA_WAVES.waves.map(({ length, turn }) => {
    const way = WIND.towards + turn,
      across = (Math.cos(way) * Math.PI * 2) / length,
      down = (Math.sin(way) * Math.PI * 2) / length,
      fitted = (wave: number, span: number): number =>
        (Math.round((wave * span) / (Math.PI * 2)) * Math.PI * 2) / span;

    return [
      period.u === null ? across : fitted(across, period.u),
      period.v === null ? down : fitted(down, period.v),
    ];
  });

/**
 * How far through its pass each wave is `seconds` in by the clock, as a whole turn's share (0 to 1), and the surf's;
 *  or, where it's not `moving`, as they all are at the start, still.
 */
export const seaPhases = (
  seconds: number,
  moving: boolean
): { waves: number[]; surf: number } => ({
  waves: SEA_WAVES.waves.map(({ period }) =>
    moving ? (seconds / period) % 1 : 0
  ),
  surf: moving ? (seconds / SURF.period) % 1 : 0,
});

/**
 * How the sea's surface slopes at (`u`, `v`), across and down, with its waves `vectors` (`waveVectors`) as far through
 *  their passes as `phases` say (`seaPhases`): as much of the swell as `swell` and of the chop as `chop`, from 0 to 1.
 */
export const seaSlope = (
  u: number,
  v: number,
  vectors: readonly (readonly [number, number])[],
  phases: readonly number[],
  swell: number,
  chop: number
): [number, number] => {
  let across = 0,
    down = 0;

  SEA_WAVES.waves.forEach(({ slope }, index) => {
    const [ku, kv] = vectors[index]!,
      size = Math.hypot(ku, kv);

    if (size === 0) {
      return;
    }

    const share = index < SEA_WAVES.swells ? swell : chop,
      along =
        Math.cos(ku * u + kv * v - (phases[index] ?? 0) * Math.PI * 2) *
        slope *
        share;

    across += (along * ku) / size;
    down += (along * kv) / size;
  });

  return [across, down];
};

/**
 * The surf (`SURF`) `fromShore` from the shore (`fromShore`), `cycle` through its wave's pass there (0 to 1, the surf's
 *  phase, `seaPhases`, and its stretch of the shore's stagger), with `fine` its fine noise there (0 to 1), where
 *  `nearLake` of the way it is to a lake's water (the shader's, by `SURF.lakeNear`) and `mouth` of it a river's mouth,
 *  which have none: how much foam there is, at the most
 *  `SURF.share`, and how much lighter the water is where a wave's coming in, not yet breaking.
 */
export const surfAt = (
  fromShore: number,
  cycle: number,
  fine: number,
  nearLake = 0,
  mouth = 0
): { foam: number; swell: number } => {
  const kept = (1 - nearLake) * (1 - mouth),
    t = ((cycle % 1) + 1) % 1;

  if (t < SURF.arrive) {
    // Coming in: its crest's way from the shore, and how far it's broken.
    const crest = SURF.reach * (1 - t / SURF.arrive) ** SURF.slowing,
      breaking = 1 - smooth(0, SURF.breaks, crest),
      behind = SURF.behind[0] + (SURF.behind[1] - SURF.behind[0]) * breaking,
      off = fromShore - crest,
      ridge = Math.exp(-((off / (off < 0 ? SURF.ahead : behind)) ** 2)),
      rise = Math.exp(-((off / SURF.swellWide) ** 2));

    return {
      foam:
        ridge * breaking ** 1.5 * smooth(0.15, 0.45, fine) * SURF.share * kept,
      swell:
        rise * (1 - breaking) * smooth(0, SURF.rises, t) * SURF.swell * kept,
    };
  }

  // Washing back out, spreading, breaking up and fading as it goes.
  const out = (t - SURF.arrive) / (1 - SURF.arrive),
    edge = SURF.wash * Math.sqrt(out),
    blur = SURF.behind[1] + (SURF.blur - SURF.behind[1]) * out,
    holes = out * SURF.dissolve,
    past = Math.max(0, fromShore - edge) / blur;

  return {
    foam:
      Math.exp(-(past ** 2)) *
      (1 - out) ** 1.5 *
      smooth(0.15 + holes, 0.45 + holes, fine) *
      SURF.share *
      kept,
    swell: 0,
  };
};

/** The sun's glint in still water: how sharp it is, and how much of the sun's colour it adds at its brightest. */
export const GLINT = { sharpness: 300, strength: 0.5 };

// Clear and green-blue at the shore, deep blue out at sea, as linear colours: the shallow what swims in it is tinted
//  towards, seen through it (`afloat.ts`).
export const SHALLOW = new Color('#3f8a8c');
const DEEP = new Color('#173a52'),
  FOAM = new Color('#e8eeee');

/**
 * The cloud at a pole of a world that doesn't wrap over it (`Clouds`), past which it's all cloud: its bank comes on
 *  from as far short of the pole as `from` to `to` (world units, less than none being on the world's side of it), in
 *  and out as it billows, and is whole `feather` further on. So it hangs over the edge of the world as a bank of cloud
 *  does, not along it like a ruled line; it's whole by the pole itself, where the land ends, with its edge's reach
 *  (`CLOUD_EDGE`) to come; and it's clear of where a unit stands on the pole's own row, half a tile from it.
 */
export const CLOUD_PAST = { from: -0.45, to: -0.15, feather: 0.15 } as const;

/**
 * How far past a pole of a world that doesn't wrap over it the sea runs on, in world units: under the cloud there,
 *  which is whole by the pole wherever it's seen from, as the cloud reads the ground where the line of sight comes
 *  down to it, as the sea's drawn; so this is to spare, for a cloud that's thin over the pole as it billows.
 */
export const PAST_EDGE = 0.75;

/**
 * The sea past a pole, where there's no land to read: `depth` deep, shelving to that from the pole's own row within
 *  `shelf` (world units).
 */
export const OPEN_SEA = { depth: 0.3, shelf: 0.12 } as const;

/**
 * How round the cloud's bank and the sea under it go at a corner of a world with edges both ways, in world units: the
 *  radius the two edges' lines past the world meet in. Less than half a tile, so the cloud's no nearer the middle of
 *  the corner's own tile, where a unit stands, than of any other at an edge.
 */
export const EDGE_CORNER = 0.45;

// How far past an edge of the world a point on the ground is, for the sea's shader and the cloud's, which have how far
//  the ground runs (`extent`) and which ways it wraps: less than none inside the world, by how far short of its
//  nearest edge; counting only the ways it doesn't wrap, and round a corner where it wraps neither way.
const pastEdgesGlsl = /* glsl */ `
float pastEdges(vec2 point) {
  vec2 past = max(-point, point - extent) + ${glslNumber(EDGE_CORNER)};

  if (wrapsU) {
    past.x = -1000.0;
  }

  if (wrapsV) {
    past.y = -1000.0;
  }

  return length(max(past, 0.0)) + min(max(past.x, past.y), 0.0) - ${glslNumber(
    EDGE_CORNER
  )};
}

// Where the land's points are read for \`uv\`: the edge's own row or column past an edge of a world that doesn't wrap
//  that way, not the far edge's, which the texture of a world that wraps would give there.
vec2 heldIn(vec2 uv) {
  vec2 held = clamp(uv, 0.5 / size, 1.0 - 0.5 / size);

  return vec2(wrapsU ? uv.x : held.x, wrapsV ? uv.y : held.y);
}
`;

const vertexShader = /* glsl */ `
#include <common>
#include <fog_pars_vertex>

varying vec3 vWorld;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec4 mvPosition = viewMatrix * world;

  vWorld = world.xyz;
  gl_Position = projectionMatrix * mvPosition;

  #include <fog_vertex>
}
`;

const fragmentShader = /* glsl */ `
#include <common>
#include <fog_pars_fragment>

uniform sampler2D ground;
uniform vec2 cell;
uniform vec2 size;
uniform vec3 shallow;
uniform vec3 deep;
uniform vec3 foam;
uniform vec3 lakeShallow;
uniform vec3 lakeDeep;
uniform vec3 sky;
uniform vec3 sunDirection;
uniform vec3 sunColour;
// How far the ground runs across and down, and whether it wraps each way.
uniform vec2 extent;
uniform bool wrapsU;
uniform bool wrapsV;
// The waves (\`SEA_WAVES\`): each one's vector (\`waveVectors\`), and how far through its pass it is (\`seaPhases\`); and
//  the surf's, and its noise's lattice (\`latticeOf\`).
uniform vec2 seaWaves[${SEA_WAVES.waves.length}];
uniform float seaPhases[${SEA_WAVES.waves.length}];
uniform float surfPhase;
uniform vec4 surfLattice;

varying vec3 vWorld;

// Value noise, from a hash of the lattice's corners, repeating as the world does where it has a whole number of cells
//  (none down a world that doesn't repeat down).
float surfHash(vec2 point) {
  // Without \`sin\`, which some GPUs give poorly so far out as a world's lattice reaches.
  vec3 mixed = fract(point.xyx * 0.1031);

  mixed += dot(mixed, mixed.yzx + 33.33);

  return fract((mixed.x + mixed.y) * mixed.z);
}

// How much of something that repeats \`perPixel\` times a pixel is drawn: all of it where each repeat's 4 pixels or
//  more, none where it's 2 or fewer, as finer it'd shimmer and sparkle, zoomed out or towards the horizon.
float unresolved(float perPixel) {
  return 1.0 - smoothstep(0.25, 0.5, perPixel);
}

// The surf's noise (\`SURF.cells\`), \`finer\` times finer (a whole number, so it still repeats as the world does).
float surfNoise(vec2 point, float finer) {
  vec2 scaled = point * surfLattice.xy * finer,
    corner = floor(scaled),
    along = fract(scaled),
    eased = along * along * (3.0 - 2.0 * along),
    cells = max(surfLattice.zw * finer, vec2(1.0)),
    first = vec2(surfLattice.z > 0.0 ? mod(corner.x, cells.x) : corner.x,
      surfLattice.w > 0.0 ? mod(corner.y, cells.y) : corner.y),
    next = vec2(surfLattice.z > 0.0 ? mod(corner.x + 1.0, cells.x) : corner.x + 1.0,
      surfLattice.w > 0.0 ? mod(corner.y + 1.0, cells.y) : corner.y + 1.0);

  return mix(
    mix(surfHash(first), surfHash(vec2(next.x, first.y)), eased.x),
    mix(surfHash(vec2(first.x, next.y)), surfHash(next), eased.x),
    eased.y
  );
}

${pastEdgesGlsl}

// The land's points at \`uv\`. Past an edge the world isn't drawn past, a pole or a side, there are none: it's open
//  sea there (\`OPEN_SEA\`), shelving to it from the edge's own row or column (\`heldIn\`) within \`OPEN_SEA.shelf\`, so
//  land at the edge has a shore, not sky under the cloud's edge.
vec4 groundAt(vec2 uv) {
  if (wrapsU && wrapsV) {
    return texture2D(ground, uv);
  }

  // Where the point is on the ground, a texel's middle being a point of the land's.
  return mix(
    texture2D(ground, heldIn(uv)),
    vec4(-${glslNumber(OPEN_SEA.depth)}, 0.0, 1.0, 0.0),
    smoothstep(0.0, ${glslNumber(
      OPEN_SEA.shelf
    )}, pastEdges((uv * size - 0.5) * cell))
  );
}

void main() {
  // Past the edges of a world that doesn't wrap that way, there's no land under the sea to read: it runs on, as open
  //  sea (\`groundAt\`), only as far as the cloud there can be thin (\`PAST_EDGE\`), so the cloud's edge has the sea
  //  under it and not the sky.
  if (pastEdges(vWorld.xz) > ${glslNumber(PAST_EDGE)}) {
    discard;
  }

  // The land's height here, from its points, each a texel's middle.
  vec2 uv = (vWorld.xz / cell + 0.5) / size;
  vec4 here = groundAt(uv);
  float depth = -here.r;

  // How much of a river's mouth this is (\`NEVER_SEEN\`): where a river runs into the sea or a lake, there's no foam
  //  across its mouth, as its water runs on into the sea's.
  float mouth = clamp(-here.g, 0.0, 1.0);

  // The land is above the water here: none to draw. Where it's never been seen too, the sea runs on under the cloud's
  //  edge, as its floor does (\`UNDER_CLOUD\`), so it doesn't end at a line where the cloud's thin (#1725).
  if (depth <= 0.0) {
    discard;
  }

  // How steeply the land under the water falls away here, from its heights a point either side (\`SHORE\`), and so
  //  about how far from the shore this is.
  vec2 texel = 1.0 / size;
  vec4 west = groundAt(uv - vec2(texel.x, 0.0)),
    east = groundAt(uv + vec2(texel.x, 0.0)),
    north = groundAt(uv - vec2(0.0, texel.y)),
    south = groundAt(uv + vec2(0.0, texel.y));
  float falls = length(vec2(west.r - east.r, north.r - south.r) / (2.0 * cell));
  float fromShore = depth / max(${glslNumber(SHORE.level)}, falls);

  // How much of the water here is a lake's, in a river's colours (\`LAKE\`); and whether there's a lake's water here or a
  //  point away (\`SURF.lakeNear\`), as a swamp's pool, only a few points across, reads as less of one between them
  //  than it is, and gets no surf all the same.
  float lake = here.a,
    nearLake = smoothstep(${glslNumber(SURF.lakeNear[0])}, ${glslNumber(
  SURF.lakeNear[1]
)}, max(here.a, max(max(west.a, east.a), max(north.a, south.a))));

  // The waves' slope here (\`seaSlope\`): the swell where it's deep, the chop all over, less of it on a lake, and
  //  neither across a river's mouth.
  float swell = smoothstep(0.0, ${glslNumber(
    SEA_WAVES.swellDeep
  )}, depth) * (1.0 - lake) * (1.0 - mouth),
    chop = mix(1.0, ${glslNumber(SEA_WAVES.lakeShare)}, lake) * (1.0 - mouth);
  vec2 slope = vec2(0.0);

${SEA_WAVES.waves
  .map(
    ({ slope }, index) => `  if (length(seaWaves[${index}]) > 0.0) {
    slope += normalize(seaWaves[${index}]) * cos(dot(seaWaves[${index}], vWorld.xz) - seaPhases[${index}] * 6.2831853) *
      ${glslNumber(slope)} * ${
      index < SEA_WAVES.swells ? 'swell' : 'chop'
    } * unresolved(fwidth(dot(seaWaves[${index}], vWorld.xz)) / 6.2831853);
  }`
  )
  .join('\n')}

  vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));

  vec3 toEye = normalize(cameraPosition - vWorld);
  vec3 colour = mix(
    mix(shallow, deep, smoothstep(0.0, 0.12, depth)),
    mix(lakeShallow, lakeDeep, smoothstep(0.0, ${glslNumber(
      LAKE.deep
    )}, depth)),
    lake
  );

  // Each wave's side lit as it's turned towards the sun or away (\`SEA_WAVES.shade\`).
  //  At most half again as light or dark, so it doesn't wash out with the sun low.
  colour *= 1.0 + clamp(${glslNumber(
    SEA_WAVES.shade
  )} * (dot(normal, sunDirection) - sunDirection.y), -0.5, 0.5);

  // The sky in the water, more at a low angle (Fresnel), and the sun's glint.
  float fresnel = pow(1.0 - clamp(dot(toEye, normal), 0.0, 1.0), 5.0);
  colour = mix(colour, sky, 0.12 + fresnel * 0.5);

  vec3 halfway = normalize(sunDirection + toEye);
  colour += sunColour * pow(max(dot(halfway, normal), 0.0), ${glslNumber(
    GLINT.sharpness
  )}) * ${glslNumber(GLINT.strength)};

  // How far through its wave's pass this stretch of the shore is (\`surfAt\`): the surf's phase, and its stretch's
  //  stagger.
  float cycle = fract(surfPhase + surfNoise(vWorld.xz, 1.0) * ${glslNumber(
    SURF.stagger
  )}),
    fine = surfNoise(vWorld.xz, ${glslNumber(SURF.fine)}),
    kept = (1.0 - nearLake) * (1.0 - mouth),
    surfFoam = 0.0;

  // Foam along the shore, and the water clear over the land just under it (\`shoreFoam\`, \`shoreClear\`): the foam
  //  reaching a little further out and back as each wave washes in (\`SURF.run\`); not a lake's, which has no surf.
  float breathing = 1.0 + ${glslNumber(
    SURF.run
  )} * (1.0 - nearLake) * (0.5 - 0.5 * cos(cycle * 6.2831853));

  colour = mix(colour, foam, (1.0 - smoothstep(${glslNumber(
    SHORE.foamNear
  )}, ${glslNumber(SHORE.foamFar)}, fromShore / breathing)) * mix(${glslNumber(
  SHORE.foamShare
)}, ${glslNumber(LAKE.foamShare)}, lake) * (1.0 - mouth));

  // The waves breaking on the shore (\`surfAt\`): coming in, a low ridge, then breaking white as it nears the shore.
  if (cycle < ${glslNumber(SURF.arrive)}) {
    float crest = ${glslNumber(SURF.reach)} * pow(1.0 - cycle / ${glslNumber(
  SURF.arrive
)}, ${glslNumber(SURF.slowing)}),
      breaking = 1.0 - smoothstep(0.0, ${glslNumber(SURF.breaks)}, crest),
      behind = mix(${glslNumber(SURF.behind[0])}, ${glslNumber(
  SURF.behind[1]
)}, breaking),
      off = fromShore - crest,
      spread = off / (off < 0.0 ? ${glslNumber(SURF.ahead)} : behind),
      ridge = exp(-spread * spread),
      rise = off / ${glslNumber(SURF.swellWide)};

    surfFoam = ridge * pow(breaking, 1.5) * smoothstep(0.15, 0.45, fine);
    colour *= 1.0 + exp(-rise * rise) * (1.0 - breaking) * smoothstep(0.0, ${glslNumber(
      SURF.rises
    )}, cycle) * ${glslNumber(SURF.swell)} * kept;
  } else {
    // Then washing back out, spreading, breaking up and fading as it goes.
    float out_ = (cycle - ${glslNumber(SURF.arrive)}) / ${glslNumber(
  1 - SURF.arrive
)},
      edge = ${glslNumber(SURF.wash)} * sqrt(out_),
      blur = mix(${glslNumber(SURF.behind[1])}, ${glslNumber(SURF.blur)}, out_),
      holes = out_ * ${glslNumber(SURF.dissolve)},
      past = max(0.0, fromShore - edge) / blur;

    surfFoam = exp(-past * past) * pow(1.0 - out_, 1.5) * smoothstep(0.15 + holes, 0.45 + holes, fine);
  }

  // Gone where it'd be finer than a few pixels, as the waves are (\`unresolved\`); and white over the land just under
  //  the water too, rather than seen through as the water is.
  float foamed = surfFoam * ${glslNumber(
    SURF.share
  )} * kept * unresolved(fwidth(fromShore) / ${glslNumber(SURF.wash)});

  colour = mix(colour, foam, foamed);

  gl_FragColor = vec4(colour, max(foamed, mix(smoothstep(0.0, mix(${glslNumber(
    SHORE.clearTo
  )}, ${glslNumber(
  LAKE.clearTo
)}, lake), fromShore) * smoothstep(0.0, ${glslNumber(
  SHORE.clearUnder
)}, depth) * 0.94, 0.94, pow(mouth, ${glslNumber(SHORE.mouthOpaque)}))));

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** How long a square's cloud takes to clear once it's seen, in seconds (§4.5): at once under reduced motion. */
export const CLOUD_CLEARING = 0.5;

/**
 * How many points clearing at once are sent each on its own (`Water#clear`), at most: more, as when much of the world is
 *  seen at once, and the whole texture's sent instead. About 64 squares' worth.
 */
export const WHOLE_FROM = 4096;

// What the texture holds of each point, in turn: its height; `UNSEEN` on a square never seen, and otherwise less than
//  none, by how much of a river's mouth it is (`ChunkMesh#mouth`), as there's none where it's never been seen; its
//  cloud; and how much of its water is a lake's.
const HEIGHT = 0,
  NEVER_SEEN = 1,
  CLOUD = 2,
  LAKE_SHARE = 3,
  CHANNELS = 4;

/**
 * What the texture holds on a point never seen (`NEVER_SEEN`): so
 *  much more than a mouth's most (-1) that, filtered between the two, it's still never seen to within a sixtieth of
 *  the way from the seen point, where 1 and 0 used to meet a hundredth of the way along. 1 against -1 would read 0
 *  half way.
 */
export const UNSEEN = 64;

/** The sea's surface, and the land's heights it reads. */
export class Water {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  #ground: Ground;
  #heights: Uint16Array;
  // Whether a chunk has been laid over each point yet, as only then does a square seen clear its cloud rather than have
  //  none.
  #laid: Uint8Array;
  #texture: DataTexture;
  // The points whose cloud is clearing, by their place in the texture: how much there was when it began, and when it
  //  began, in seconds, once it has (the first `clear` after they're seen).
  #clearing = new Map<number, { from: number; start: number | null }>();
  // Whether the whole texture's to be sent again, as a chunk's changed it: till it has been, the points clearing
  //  needn't be sent on their own.
  #whole = true;

  constructor(ground: Ground, sky: Color) {
    this.#ground = ground;
    // Half floats, which every WebGL2 can filter: at sea level, -0.2 to about 1.2, they're good to a thousandth. Four a point:
    //  its height; whether it's never been seen, which nothing has been yet; how much cloud is
    //  over it, the same but as it clears; and how much of its water is a lake's (`GroundSample#lake`).
    this.#heights = new Uint16Array(ground.columns * ground.rows * CHANNELS);
    this.#laid = new Uint8Array(ground.columns * ground.rows);

    for (let at = 0; at < this.#heights.length; at += CHANNELS) {
      this.#heights[at + HEIGHT] = DataUtils.toHalfFloat(0);
      this.#heights[at + NEVER_SEEN] = DataUtils.toHalfFloat(UNSEEN);
      this.#heights[at + CLOUD] = DataUtils.toHalfFloat(1);
      this.#heights[at + LAKE_SHARE] = DataUtils.toHalfFloat(0);
    }

    this.#texture = new DataTexture(
      this.#heights,
      ground.columns,
      ground.rows,
      RGBAFormat,
      HalfFloatType
    );
    // Sent: what changes next can be sent on its own.
    this.#texture.onUpdate = (): void => {
      this.#whole = false;
    };
    this.#texture.wrapS =
      ground.wrapsU === false ? ClampToEdgeWrapping : RepeatWrapping;
    this.#texture.wrapT = ground.wrapsV ? RepeatWrapping : ClampToEdgeWrapping;
    this.#texture.magFilter = LinearFilter;
    this.#texture.minFilter = LinearFilter;
    this.#texture.needsUpdate = true;

    const material = new ShaderMaterial({
      uniforms: UniformsUtils.merge([
        UniformsLib.fog,
        {
          ground: { value: null },
          cell: { value: new Vector2() },
          size: { value: new Vector2() },
          shallow: { value: SHALLOW.clone() },
          deep: { value: DEEP.clone() },
          foam: { value: FOAM.clone() },
          lakeShallow: { value: new Color(RIVER_WATER.shallow) },
          lakeDeep: { value: new Color(RIVER_WATER.deep) },
          sky: { value: sky.clone() },
          sunDirection: { value: SUN.direction.clone() },
          sunColour: { value: SUN.colour.clone() },
          extent: { value: new Vector2() },
          wrapsU: { value: true },
          wrapsV: { value: false },
          seaWaves: { value: [] },
          seaPhases: { value: SEA_WAVES.waves.map(() => 0) },
          surfPhase: { value: 0 },
          surfLattice: { value: new Vector4() },
        },
      ]),
      vertexShader,
      fragmentShader,
      fog: true,
      transparent: true,
      depthWrite: false,
    });

    material.uniforms['ground']!.value = this.#texture;
    material.uniforms['cell']!.value.set(ground.spacingU, ground.spacingV);
    material.uniforms['size']!.value.set(ground.columns, ground.rows);
    material.uniforms['extent']!.value.set(
      ground.columns * ground.spacingU,
      ground.rows * ground.spacingV
    );
    material.uniforms['wrapsU']!.value = ground.wrapsU !== false;
    material.uniforms['wrapsV']!.value = ground.wrapsV;

    // Its waves, and its surf's breaks, fitted to the world, the same at every copy of it.
    const period = {
      u: ground.wrapsU === false ? null : ground.columns * ground.spacingU,
      v: ground.wrapsV ? ground.rows * ground.spacingV : null,
    };

    material.uniforms['seaWaves']!.value = waveVectors(period).map(
      ([u, v]) => new Vector2(u, v)
    );
    material.uniforms['surfLattice']!.value.set(
      ...latticeOf(period, SURF.cells)
    );

    this.mesh = new Mesh(new PlaneGeometry(1, 1), material);
    this.mesh.rotation.x = -Math.PI / 2;
    // Over the land, drawn after it as everything solid is, and before the smog and the cloud.
    this.mesh.renderOrder = SEA_ORDER;
  }

  /**
   * The chunk at its corner (`u`, `v`): its points' heights written into the ground the surface reads, which are
   *  never seen, and how much of each one's water is a lake's. A point seen since its chunk was last laid has its water at once, and its cloud clears (`clear`).
   */
  setChunk(mesh: ChunkMesh): void {
    const { columns, rows, spacingU, spacingV } = this.#ground,
      firstColumn = Math.round(mesh.u / spacingU),
      firstRow = Math.round(mesh.v / spacingV),
      points = mesh.positions.length / 3;

    for (let point = 0; point < points; point++) {
      const column =
          firstColumn + Math.round((mesh.positions[point * 3] ?? 0) / spacingU),
        row =
          firstRow +
          Math.round((mesh.positions[point * 3 + 2] ?? 0) / spacingV);

      if (column >= 0 && column < columns && row >= 0 && row < rows) {
        const place = row * columns + column,
          at = place * CHANNELS,
          unseen = mesh.unseen[point] ?? 0,
          cloud = this.#channel(at + CLOUD);

        this.#heights[at + HEIGHT] = DataUtils.toHalfFloat(
          mesh.positions[point * 3 + 1] ?? 0
        );
        this.#heights[at + NEVER_SEEN] = DataUtils.toHalfFloat(
          unseen > 0 ? unseen * UNSEEN : -(mesh.mouth[point] ?? 0) / 255
        );
        this.#heights[at + LAKE_SHARE] = DataUtils.toHalfFloat(
          (mesh.lake[point] ?? 0) / 255
        );

        // Seen, where its cloud's been drawn: it clears from there, if it isn't already. Otherwise, as it is.
        if (unseen === 0 && cloud > 0 && this.#laid[place] === 1) {
          if (!this.#clearing.has(place)) {
            this.#clearing.set(place, { from: cloud, start: null });
          }
        } else {
          this.#clearing.delete(place);
          this.#heights[at + CLOUD] = DataUtils.toHalfFloat(unseen);
        }

        this.#laid[place] = 1;
      }
    }

    // The whole texture sent again, rather than the points that have changed.
    this.#texture.clearUpdateRanges();
    this.#texture.needsUpdate = true;
    this.#whole = true;
  }

  /**
   * The cloud over the points seen since their chunks were laid cleared as far as it has `now`, in seconds, over
   *  `seconds` from the first time it's asked after they're seen (at once for none). Says whether any still clears.
   */
  clear(now: number, seconds: number): boolean {
    if (this.#clearing.size === 0) {
      return false;
    }

    // The whole texture sent rather than each point: where what was asked last time was never sent (the context lost
    //  meanwhile, and made again empty), or where so much clears at once that one upload is cheaper.
    if (
      this.#texture.updateRanges.length > 0 ||
      this.#clearing.size > WHOLE_FROM
    ) {
      this.#texture.clearUpdateRanges();
      this.#whole = true;
    }

    this.#clearing.forEach((clearing, place) => {
      if (clearing.start === null) {
        clearing.start = now;
      }

      const gone = seconds > 0 ? (now - clearing.start) / seconds : 1,
        at = place * CHANNELS + CLOUD;

      this.#heights[at] = DataUtils.toHalfFloat(
        gone >= 1 ? 0 : clearing.from * (1 - gone)
      );

      // Only the point that's changed sent, where the whole texture isn't to be (each point is its 4 channels).
      if (!this.#whole) {
        this.#texture.addUpdateRange(place * CHANNELS, CHANNELS);
      }

      if (gone >= 1) {
        this.#clearing.delete(place);
      }
    });

    this.#texture.needsUpdate = true;

    return this.#clearing.size > 0;
  }

  #channel(at: number): number {
    return DataUtils.fromHalfFloat(this.#heights[at] ?? 0);
  }

  /** The land's height the surface reads at the ground's point `column` across and `row` down. */
  height(column: number, row: number): number {
    return this.#channel(
      (row * this.#ground.columns + column) * CHANNELS + HEIGHT
    );
  }

  /** Whether the ground's point `column` across and `row` down is on a tile never seen. */
  unseen(column: number, row: number): boolean {
    return (
      this.#channel(
        (row * this.#ground.columns + column) * CHANNELS + NEVER_SEEN
      ) > 0.5
    );
  }

  /**
   * How much of a river's mouth the ground's point `column` across and `row` down is, as the surface reads it, from 0
   *  to 1 (`ChunkMesh#mouth`): none on a square never seen.
   */
  mouth(column: number, row: number): number {
    return Math.max(
      0,
      -this.#channel(
        (row * this.#ground.columns + column) * CHANNELS + NEVER_SEEN
      )
    );
  }

  /** How much cloud is over the ground's point `column` across and `row` down, as the cloud reads it: 1 to none. */
  cloud(column: number, row: number): number {
    return this.#channel(
      (row * this.#ground.columns + column) * CHANNELS + CLOUD
    );
  }

  /** The texture the land's heights, unseen points and cloud are in, for the cloud. */
  texture(): DataTexture {
    return this.#texture;
  }

  /** The sun the sea's glint is from, as its uniforms, which `follow` moves: for a river's water where it's the sea's. */
  sun(): SunUniforms {
    const uniforms = this.mesh.material.uniforms;

    return {
      sunDirection: uniforms['sunDirection'] as SunUniforms['sunDirection'],
      sunColour: uniforms['sunColour'] as SunUniforms['sunColour'],
    };
  }

  /**
   * Whether it's drawn past the poles: only on a world that wraps over them, and not where the player has stopped the
   *  map at them.
   */
  pastThePoles(shown: boolean): void {
    this.mesh.material.uniforms['wrapsV']!.value = this.#ground.wrapsV && shown;
  }

  /** The surface under the camera, round (`u`, `v`), `across` wide, and the sun's direction for its glint. */
  follow(u: number, v: number, across: number, sun: Vector3): void {
    this.mesh.position.set(u, 0, v);
    this.mesh.scale.set(across, across, 1);
    this.mesh.material.uniforms['sunDirection']!.value.copy(sun).normalize();
  }

  /**
   * Its waves and surf as they've moved by `seconds` in by the clock (`seaPhases`); or, where it's not `moving` (less
   *  motion asked for), still, as at the start.
   */
  move(seconds: number, moving: boolean): void {
    const { waves, surf } = seaPhases(seconds, moving),
      uniforms = this.mesh.material.uniforms;

    (uniforms['seaPhases']!.value as number[]).splice(
      0,
      waves.length,
      ...waves
    );
    uniforms['surfPhase']!.value = surf;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.#texture.dispose();
  }
}

export default Water;

/**
 * The cloud's billows, about how many of each size to a unit: each a whole number of them round the world.
 */
const CLOUD_PUFFS = { broad: 1.3, middling: 3.1, fine: 7.3 } as const;

/**
 * The cloud's edge: how far it spreads over the tiles seen beside it (`reach`, world units), short of where a unit
 *  stands on them; and how much of the ground round a point has never been seen where there's none of it, and where
 *  it's whole, each more or less by as much as half of `billows`, as it billows.
 */
export const CLOUD_EDGE = {
  reach: 0.3,
  none: 0.22,
  whole: 0.82,
  billows: 0.45,
} as const;

const cloudFragmentShader = /* glsl */ `
#include <common>
#include <fog_pars_fragment>

uniform sampler2D ground;
uniform vec2 cell;
uniform vec2 size;
// How far the ground runs across and down, and whether it wraps each way.
uniform vec2 extent;
uniform bool wrapsU;
uniform bool wrapsV;

varying vec3 vWorld;

// Value noise, from a hash of the lattice's corners.
float lattice(vec2 point) {
  return fract(sin(dot(point, vec2(127.1, 311.7))) * 43758.5453);
}

// Noise that repeats as the world does: \`cells\` lattice cells across and down it, taken round at its edges, so the
//  cloud looks the same wherever the camera crosses the world's wrap. The way the world doesn't wrap, the lattice
//  isn't taken round, so the cloud past one edge isn't the far edge's over again (#2451).
float noise(vec2 point, vec2 cells) {
  vec2 corner = floor(point),
    along = fract(point),
    eased = along * along * (3.0 - 2.0 * along),
    round = mod(corner, cells),
    roundNext = mod(corner + 1.0, cells),
    first = vec2(wrapsU ? round.x : corner.x, wrapsV ? round.y : corner.y),
    next = vec2(
      wrapsU ? roundNext.x : corner.x + 1.0,
      wrapsV ? roundNext.y : corner.y + 1.0
    );

  return mix(
    mix(lattice(first), lattice(vec2(next.x, first.y)), eased.x),
    mix(lattice(vec2(first.x, next.y)), lattice(next), eased.x),
    eased.y
  );
}

${pastEdgesGlsl}

// How much cloud's over the ground at a point, as it clears. Past the edges of a world that doesn't wrap that way, its
//  poles (#2483) and its sides (#2451), there's nothing to see, so the cloud carries on past the edge of the map as it
//  does over country never seen: all of it from \`begins\` past the edge, which is short of it and which the cloud's
//  billows take in and out (\`CLOUD_PAST\`), coming on over its feather from what's over the edge's own row or column
//  (\`heldIn\`). So there's no line along the edge, and the cloud's is a bank of cloud's, as it is anywhere it thins
//  out over the tiles seen beside it.
float unseenAt(vec2 point, float begins) {
  vec2 uv = (point / cell + 0.5) / size;

  if (wrapsU && wrapsV) {
    return texture2D(ground, uv).b;
  }

  return mix(
    texture2D(ground, heldIn(uv)).b,
    1.0,
    smoothstep(0.0, ${glslNumber(
      CLOUD_PAST.feather
    )}, pastEdges(point) - begins)
  );
}

void main() {
  // Over what's never been seen as it looks from here: where the line of sight through the cloud comes down to the
  //  ground, not straight under it, so however low the camera is, it lies over all that's never been seen and no more.
  vec3 sight = cameraPosition - vWorld;
  vec2 point = vWorld.xz - sight.xz * vWorld.y / max(sight.y, 0.001);

  // Its billows, in three sizes; the largest carries its edge in and out too, so it doesn't follow the tiles'.
  vec2 broad = max(vec2(1.0), floor(extent * ${glslNumber(
    CLOUD_PUFFS.broad
  )} + 0.5)),
    middling = max(vec2(1.0), floor(extent * ${glslNumber(
      CLOUD_PUFFS.middling
    )} + 0.5)),
    fine = max(vec2(1.0), floor(extent * ${glslNumber(
      CLOUD_PUFFS.fine
    )} + 0.5));
  float billow = noise(vWorld.xz / extent * broad, broad),
    puff = billow * 0.5 + noise(vWorld.xz / extent * middling, middling) * 0.3 +
      noise(vWorld.xz / extent * fine, fine) * 0.2;

  // How much of the ground round there has never been seen: there, and on two rings round it, so it thins out smoothly
  //  over the tiles seen beside it.
  float begins = mix(${glslNumber(CLOUD_PAST.from)}, ${glslNumber(
  CLOUD_PAST.to
)}, clamp(billow * 1.8 - 0.4, 0.0, 1.0)),
    unseen = unseenAt(point, begins) * 0.12;

  for (int i = 0; i < 8; i++) {
    float angle = (float(i) + 0.25) * 0.7853982;
    vec2 way = vec2(cos(angle), sin(angle)) * ${glslNumber(CLOUD_EDGE.reach)};

    unseen += (unseenAt(point + way, begins) +
      unseenAt(point + vec2(way.x - way.y, way.x + way.y) * 0.36, begins)) * 0.055;
  }

  // All of it well short of where the land under it ends (\`UNDER_CLOUD.flatFrom\`), so nothing's given away; and
  //  none past the rings.
  float alpha = smoothstep(${glslNumber(CLOUD_EDGE.none)}, ${glslNumber(
  CLOUD_EDGE.whole
)}, unseen + (puff - 0.5) * ${glslNumber(
  CLOUD_EDGE.billows
)} * smoothstep(0.0, 0.2, unseen) * (1.0 - smoothstep(0.75, 0.95, unseen)));

  if (alpha <= 0.0) {
    discard;
  }

  gl_FragColor = vec4(mix(vec3(0.62, 0.67, 0.74), vec3(0.94, 0.95, 0.97), puff), alpha);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** How high the cloud over the squares never seen floats, in world units: over the land round them. */
export const CLOUD_HEIGHT = 0.18;

/** The cloud over the squares never seen (§4.5), reading where they are from the water's texture. */
export class Clouds {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  // Whether the world wraps over the poles.
  #wrapsV: boolean;

  constructor(texture: DataTexture, ground: Ground) {
    this.#wrapsV = ground.wrapsV;

    const material = new ShaderMaterial({
      uniforms: UniformsUtils.merge([
        UniformsLib.fog,
        {
          ground: { value: null },
          cell: { value: new Vector2() },
          size: { value: new Vector2() },
          extent: { value: new Vector2() },
          wrapsU: { value: true },
          wrapsV: { value: false },
        },
      ]),
      vertexShader,
      fragmentShader: cloudFragmentShader,
      fog: true,
      transparent: true,
      depthWrite: false,
    });

    material.uniforms['ground']!.value = texture;
    material.uniforms['cell']!.value.set(ground.spacingU, ground.spacingV);
    material.uniforms['size']!.value.set(ground.columns, ground.rows);
    material.uniforms['extent']!.value.set(
      ground.columns * ground.spacingU,
      ground.rows * ground.spacingV
    );
    material.uniforms['wrapsU']!.value = ground.wrapsU !== false;
    material.uniforms['wrapsV']!.value = ground.wrapsV;

    this.mesh = new Mesh(new PlaneGeometry(1, 1), material);
    this.mesh.rotation.x = -Math.PI / 2;
    // Over the land and the sea, drawn after them and the smog.
    this.mesh.renderOrder = CLOUD_ORDER;
  }

  /**
   * Whether the world's drawn past the poles, under the cloud: only on a world that wraps over them, and not where the
   *  map's stopped there. Where it isn't, the cloud is whole past them.
   */
  pastThePoles(shown: boolean): void {
    this.mesh.material.uniforms['wrapsV']!.value = this.#wrapsV && shown;
  }

  /** The cloud under the camera, round (`u`, `v`), `across` wide. */
  follow(u: number, v: number, across: number): void {
    this.mesh.position.set(u, CLOUD_HEIGHT, v);
    this.mesh.scale.set(across, across, 1);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
