// The sun's shadows drawn only over what the camera sees (docs/3d-renderer.md §9.3, plan 6.1, #1424): its shadow
//  map's box, from the sun, was as wide either way as the camera's twice and a bit its distance from its focus, far
//  more than it sees, so it drew the land, its plants, units and towns far off the screen into the map, a frame's
//  most draw calls and triangles. Its sides are now fitted round what the camera sees of the land and what stands on
//  it; its depth, along the sun's light, stays as it was, so what's between the sun and the land still casts its
//  shadow, and the map's bias, a share of that depth, means what it did. One box, the first step to 6.1's cascades.
//
// Pure, given three.js's cameras as they're placed: the scene's, and the sun's shadow camera, aimed as three.js aims it
//  (`LightShadow#updateMatrices`).

import {
  BufferGeometry,
  Camera,
  Frustum,
  PerspectiveCamera,
  Vector3,
} from 'three';

// The narrowest a box is drawn, across or up: past it, what's seen is all outside the box it was.
const MINIMUM = 1e-3;

/** A shadow box's sides, in its camera's own frame: across (`left`, `right`) and up (`bottom`, `top`). */
export type ShadowSides = {
  left: number;
  right: number;
  bottom: number;
  top: number;
};

// The corners of what the camera sees, at its near plane and `depth` from it, in the world: in the order of a box's
//  corners, the near four and then the far four, each four bottom left, bottom right, top right, top left.
const cornersOf = (camera: PerspectiveCamera, depth: number): Vector3[] => {
  const tan = Math.tan(((camera.fov * Math.PI) / 180) * 0.5) / camera.zoom;

  return [camera.near, depth].flatMap((away) => {
    const up = away * tan,
      across = up * camera.aspect;

    return [
      [-across, -up],
      [across, -up],
      [across, up],
      [-across, up],
    ].map(([x, y]) =>
      new Vector3(x, y, -away).applyMatrix4(camera.matrixWorld)
    );
  });
};

// A box's twelve edges, by its corners (`cornersOf`).
const EDGES: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
  [4, 5],
  [5, 6],
  [6, 7],
  [7, 4],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

/**
 * The points round what `camera` sees as far as `depth` from it (the haze, past which nothing shows) between the
 *  heights `low` and `high` (the land, and what stands on it): where the edges of what it sees cross them, and those of
 *  its corners between them. All it sees between them is inside them.
 */
export const seenBetween = (
  camera: PerspectiveCamera,
  depth: number,
  low: number,
  high: number
): Vector3[] => {
  const corners = cornersOf(camera, depth),
    within = (point: Vector3): boolean =>
      point.y >= low - 1e-9 && point.y <= high + 1e-9;

  return [
    ...corners.filter(within),
    ...EDGES.flatMap(([a, b]) => {
      const from = corners[a]!,
        to = corners[b]!,
        rise = to.y - from.y;

      if (Math.abs(rise) < 1e-12) {
        return [];
      }

      return [low, high].flatMap((level) => {
        const along = (level - from.y) / rise;

        return along > 0 && along < 1 ? [from.clone().lerp(to, along)] : [];
      });
    }),
  ];
};

/**
 * The sides of the sun's shadow box, `shadow` (its camera, aimed at the sun's target, its matrices worked out),
 *  fitted round what `camera` sees as far as `depth` between the heights `low` and `high` (`seenBetween`): but never
 *  wider than `reach` either way, as it was.
 */
export const shadowSides = (
  camera: PerspectiveCamera,
  shadow: Camera,
  depth: number,
  low: number,
  high: number,
  reach: number
): ShadowSides => {
  const seen = seenBetween(camera, depth, low, high).map((point) =>
    point.applyMatrix4(shadow.matrixWorldInverse)
  );

  const clamp = (value: number): number =>
      Math.max(-reach, Math.min(reach, value)),
    sides = {
      left: clamp(Math.min(...seen.map(({ x }) => x))),
      right: clamp(Math.max(...seen.map(({ x }) => x))),
      bottom: clamp(Math.min(...seen.map(({ y }) => y))),
      top: clamp(Math.max(...seen.map(({ y }) => y))),
    };

  // Seeing nothing between them, or nothing within `reach`: as it was.
  return !(sides.right - sides.left > MINIMUM) ||
    !(sides.top - sides.bottom > MINIMUM)
    ? { left: -reach, right: reach, bottom: -reach, top: reach }
    : sides;
};

/**
 * How low and how high the land in `geometries` goes, its chunks' bounds worked out where they haven't been: sea
 *  level both, with none.
 */
export const heightsOf = (
  geometries: Iterable<BufferGeometry>
): [number, number] => {
  let low = 0,
    high = 0;

  for (const geometry of geometries) {
    if (geometry.boundingBox === null) {
      geometry.computeBoundingBox();
    }

    const box = geometry.boundingBox;

    if (box !== null && !box.isEmpty()) {
      low = Math.min(low, box.min.y);
      high = Math.max(high, box.max.y);
    }
  }

  return [low, high];
};

/**
 * How far from what the camera sees something can be and still shade it, in world units: the sun's light comes down
 *  from `sun` (where it is from what it lights), and both what casts and what's shaded are between `low` and `high`,
 *  so it's as far as the light goes in coming down from one to the other.
 */
export const shadeReach = (
  low: number,
  high: number,
  sun: readonly [number, number, number]
): number => (Math.max(0, high - low) * Math.hypot(...sun)) / sun[1];

/**
 * What `seen` takes in and everything within `by` of it, into `widened`: each of its sides moved out by that much.
 *  What's wholly outside it is further than `by` from all that's seen, so with `shadeReach` it shades none of it.
 */
export const widenedBy = (
  seen: Frustum,
  by: number,
  widened = new Frustum()
): Frustum => {
  widened.copy(seen);
  widened.planes.forEach((plane) => {
    plane.constant += by;
  });

  return widened;
};

/**
 * How much bigger each size a steadied box can be is than the last (`steadySides`): the box is up to that much bigger
 *  than what it's fitted round, and its shadows that much less sharp, for staying the same size as the view moves.
 */
export const SIZE_STEP = 2 ** (1 / 8);

// How many texels wider than what it's fitted round a steadied box is at the least: room to move it onto whole texels.
const SPARE_TEXELS = 4;

/**
 * A shadow box's `sides` steadied, for a map `texels` across and up, drawn from a camera `at` so far across and up in
 *  its own frame, in the world's units: fitted afresh as the view moves, the box's size and place change a little
 *  every frame, each texel then covers other land than it did, and every shadow's edge crawls. So each way, its size
 *  is the next of a set of sizes up (`SIZE_STEP`), the same until the view's changed that much, and its sides are on
 *  whole texels of that size, counted from the world's origin, so a texel covers the same land wherever the box has
 *  moved to. Never more than `most` across or up, but for the room to move it (the box it's kept within, which
 *  changes only with the camera's distance), and it still takes in all that `sides` did.
 */
export const steadySides = (
  sides: ShadowSides,
  at: readonly [number, number],
  texels: number,
  most: number
): ShadowSides => {
  const spare = 1 + SPARE_TEXELS / texels,
    steady = (low: number, high: number, from: number): [number, number] => {
      const wanted = Math.max(high - low, MINIMUM) * spare,
        size = Math.min(
          SIZE_STEP ** Math.ceil(Math.log(wanted) / Math.log(SIZE_STEP)),
          Math.max(most * spare, wanted)
        ),
        texel = size / texels,
        // Round the middle of what's wanted, then down onto a whole texel, in the world.
        placed =
          Math.floor((from + (low + high - size) / 2) / texel) * texel - from;

      return [placed, placed + size];
    },
    [left, right] = steady(sides.left, sides.right, at[0]),
    [bottom, top] = steady(sides.bottom, sides.top, at[1]);

  return { left, right, bottom, top };
};

export default shadowSides;

/**
 * How tall, in world units, the things whose shadows are left out when small are taken to stand at the least, a tree
 *  or a unit; and the page's pixels one stands on the screen at the least for its shadow to be cast.
 */
export const SHADOW_TALL = 0.3,
  SHADOW_PIXELS = 8;

/**
 * Whether something `depth` into the view is big enough on the screen for its shadow to be worth casting: `focal` is
 *  the page's pixels a thing one unit tall stands, one unit deep, and `tall` how tall it stands, where that's more
 *  than `SHADOW_TALL`. A shadow a few pixels long isn't seen, and costs as much to draw as any other.
 */
export const shadowSeen = (
  depth: number,
  focal: number,
  tall = SHADOW_TALL
): boolean =>
  depth <= 0 || (Math.max(tall, SHADOW_TALL) * focal) / depth >= SHADOW_PIXELS;

/** The page's pixels a figure `SHADOW_TALL` high stands on the screen at the least for a marker's models to be drawn. */
export const MODEL_PIXELS = 6;

/**
 * Whether a marker's models `depth` into the view, or a special's `tall` high laid on the land, are big enough on the
 *  screen to be worth drawing, `focal` as `shadowSeen` has it: smaller, a unit is told by what stands over it, its flag and its label, which are as big on
 *  the screen however far off, and its figures are a few pixels under them.
 */
export const modelSeen = (
  depth: number,
  focal: number,
  tall = SHADOW_TALL
): boolean =>
  depth <= 0 || (Math.max(tall, SHADOW_TALL) * focal) / depth >= MODEL_PIXELS;
