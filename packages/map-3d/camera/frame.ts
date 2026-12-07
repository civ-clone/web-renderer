// The camera brought round to show some of the land in a part of the screen (#1444): a city and the squares it may
//  work, in the opening its screen leaves onto the map. Pure: the view says what to show and where, and moves there.

import {
  DISTANCE_MAX,
  DISTANCE_MIN,
  GroundPoint,
  Orbit,
  ScenePoint,
  groundAt,
  toScreen,
} from './orbit';

/** A box on the screen, as `toScreen` gives its points: -1 to 1 across and up. */
export type ScreenBox = {
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly top: number;
};

/** How steeply the camera looks down at what it frames, at least: steep enough that the far squares aren't slivers. */
export const FRAME_PITCH = (65 * Math.PI) / 180;

/** How much of the box what's framed fills, across or up, whichever it fills first: the rest is left round it. */
export const FRAME_FILL = 0.94;

/**
 * A box in the page's pixels (`rect`, from the canvas's own top left corner) as the screen has it, for a canvas `width`
 *  by `height`.
 */
export const screenBox = (
  rect: { left: number; top: number; width: number; height: number },
  width: number,
  height: number
): ScreenBox => ({
  left: (rect.left / width) * 2 - 1,
  right: ((rect.left + rect.width) / width) * 2 - 1,
  bottom: 1 - ((rect.top + rect.height) / height) * 2,
  top: 1 - (rect.top / height) * 2,
});

// The box round `points` as `orbit` shows them, or nothing where one is behind the camera.
const shown = (
  orbit: Orbit,
  height: number,
  points: readonly ScenePoint[],
  aspect: number
): ScreenBox | null => {
  const box = {
    left: Infinity,
    right: -Infinity,
    bottom: Infinity,
    top: -Infinity,
  };

  for (const point of points) {
    const at = toScreen(orbit, height, point, aspect);

    if (at === null) {
      return null;
    }

    box.left = Math.min(box.left, at[0]);
    box.right = Math.max(box.right, at[0]);
    box.bottom = Math.min(box.bottom, at[1]);
    box.top = Math.max(box.top, at[1]);
  }

  return box;
};

/**
 * `orbit` moved to show all of `points` in `box`, as large as they'll go there (`FRAME_FILL`) and in its middle: turned
 *  as it was, looking down at least as steeply as `FRAME_PITCH`, on a screen `aspect` times as wide as it's tall.
 *  `heightAt` is the height the camera looks at over a point on the ground, as the view follows the land.
 *
 *  Found by steps, each drawing back or in until they fill the box, then across until they're in its middle, as
 *  either changes the other a little under a camera that looks along the ground.
 */
export const framed = (
  orbit: Orbit,
  points: readonly ScenePoint[],
  box: ScreenBox,
  aspect: number,
  heightAt: (focus: GroundPoint) => number
): Orbit => {
  if (points.length === 0) {
    return orbit;
  }

  const across = (box.right - box.left) * FRAME_FILL,
    up = (box.top - box.bottom) * FRAME_FILL,
    middle: [number, number] = [
      (box.left + box.right) / 2,
      (box.bottom + box.top) / 2,
    ];

  if (!(across > 0) || !(up > 0)) {
    return orbit;
  }

  let next: Orbit = {
    ...orbit,
    pitch: Math.max(orbit.pitch, FRAME_PITCH),
    focus: [
      points.reduce((sum, [u]) => sum + u, 0) / points.length,
      points.reduce((sum, [, , v]) => sum + v, 0) / points.length,
    ],
  };

  for (let step = 0; step < 16; step++) {
    const height = heightAt(next.focus),
      before = shown(next, height, points, aspect);

    // Some of it behind the camera: further back.
    if (before === null) {
      next = { ...next, distance: Math.min(DISTANCE_MAX, next.distance * 2) };

      continue;
    }

    next = {
      ...next,
      distance: Math.min(
        DISTANCE_MAX,
        Math.max(
          DISTANCE_MIN,
          next.distance *
            Math.max(
              (before.right - before.left) / across,
              (before.top - before.bottom) / up
            )
        )
      ),
    };

    const after = shown(next, height, points, aspect);

    if (after === null) {
      continue;
    }

    // The ground under their middle, and under the box's: the camera moves by what's between them.
    const theirs = groundAt(
        next,
        height,
        [(after.left + after.right) / 2, (after.bottom + after.top) / 2],
        aspect
      ),
      wanted = groundAt(next, height, middle, aspect);

    if (theirs === null || wanted === null) {
      break;
    }

    next = {
      ...next,
      focus: [
        next.focus[0] + theirs[0] - wanted[0],
        next.focus[1] + theirs[1] - wanted[1],
      ],
    };
  }

  return next;
};

export default framed;
