// Which units idle (plan 2.2): those near the camera, with it close in, on the screen or nearly. Further off, or with
//  it drawn back, the motion's too small to see, and each stack idling costs a frame's time (its figures drawn one by
//  one, with skeletons of their own), so they stand as their models do. Those idling go on a little further, and a
//  little further off the screen, so one at an edge doesn't swap back and forth.

import { Orbit } from './camera/orbit';

/**
 * Units idle with the camera this close or closer, and stand still again once it's drawn back past the second, so a
 *  zoom at the edge doesn't swap them back and forth.
 */
export const IDLE_DISTANCE = 12,
  IDLE_DISTANCE_OUT = 14;

/** How far from the camera's focus units idle, in the camera's distances, and how much further those idling go on. */
export const IDLE_REACH = 1.6,
  IDLE_REACH_OUT = 2;

/**
 * How far in from the screen's edges a square's middle is to start idling, in squares, and to go on, as the view
 *  says what's on the screen: a little off it, so one coming into sight is already idling.
 */
export const IDLE_MARGIN = -1,
  IDLE_MARGIN_OUT = -2;

/**
 * The frames drawn only for units idling are this far apart, at least, in ms: about 30 a second, not every one the
 *  screen shows, with a little to spare, so they don't fall to 20 on a 60 Hz screen.
 */
export const IDLE_FRAME = 1000 / 30 - 4;

/**
 * Of the squares (`x,y`) marked with a unit, those whose units idle with the camera at `orbit`: within its reach of its
 *  focus, the short way round a world that repeats every `period`, each square's middle where `centre` says, and on
 *  the screen as `seen` says, `margin` squares in from its edges. Those in `was` idle now, and go on further.
 */
export const idleSquares = (
  squares: Iterable<string>,
  { distance, focus }: Pick<Orbit, 'distance' | 'focus'>,
  centre: (x: number, y: number) => readonly [number, number],
  period: { u: number | null; v: number | null },
  was: ReadonlySet<string>,
  seen: (x: number, y: number, margin: number) => boolean
): Set<string> => {
  const idling = new Set<string>();

  if (distance > (was.size > 0 ? IDLE_DISTANCE_OUT : IDLE_DISTANCE)) {
    return idling;
  }

  const apart = (value: number, from: number, span: number | null): number =>
    span === null
      ? value - from
      : value - from - span * Math.round((value - from) / span);

  for (const key of squares) {
    const [x, y] = key.split(',').map(Number) as [number, number],
      [u, v] = centre(x, y),
      on = was.has(key);

    if (
      Math.hypot(apart(u, focus[0], period.u), apart(v, focus[1], period.v)) <=
        distance * (on ? IDLE_REACH_OUT : IDLE_REACH) &&
      seen(x, y, on ? IDLE_MARGIN_OUT : IDLE_MARGIN)
    ) {
      idling.add(key);
    }
  }

  return idling;
};

/**
 * How many of the beasts drawn on specials by sets' models idle at once, at most, the nearest the camera's focus: each
 *  is a skeleton of its own, and a herd's several, where a stack's figures are one unit's.
 */
export const SPECIAL_IDLERS = 24;

/**
 * Of the beasts drawn on specials (`points`, each where it stands, by a key of its own), those that idle with the
 *  camera at `orbit`, as a unit's stack would on their squares (`idleSquares`, each square where `tileAt` says): the
 *  nearest its focus first, `SPECIAL_IDLERS` at most, those in `was` before the rest, so one idling isn't put back for
 *  one just come as near.
 */
export const idlePoints = (
  points: Iterable<readonly [string, readonly [number, number]]>,
  orbit: Pick<Orbit, 'distance' | 'focus'>,
  tileAt: (u: number, v: number) => readonly [number, number],
  period: { u: number | null; v: number | null },
  was: ReadonlySet<string>,
  seen: (x: number, y: number, margin: number) => boolean
): Set<string> => {
  const near: [string, number, boolean][] = [],
    { distance, focus } = orbit;

  if (distance > (was.size > 0 ? IDLE_DISTANCE_OUT : IDLE_DISTANCE)) {
    return new Set();
  }

  const apart = (value: number, from: number, span: number | null): number =>
    span === null
      ? value - from
      : value - from - span * Math.round((value - from) / span);

  for (const [key, [u, v]] of points) {
    const on = was.has(key),
      far = Math.hypot(
        apart(u, focus[0], period.u),
        apart(v, focus[1], period.v)
      );

    // Its square asked after only within reach: there may be every beast on the map.
    if (far > distance * (on ? IDLE_REACH_OUT : IDLE_REACH)) {
      continue;
    }

    const [x, y] = tileAt(u, v);

    if (seen(x, y, on ? IDLE_MARGIN_OUT : IDLE_MARGIN)) {
      near.push([key, far, on]);
    }
  }

  return new Set(
    near
      .sort(([, a, wasA], [, b, wasB]) => Number(wasB) - Number(wasA) || a - b)
      .slice(0, SPECIAL_IDLERS)
      .map(([key]) => key)
  );
};

/**
 * The beasts a chunk laid at `u`, `v` draws on its specials with a model's `matrices` (`plantMatrices`, 16 numbers
 *  each, in the order they're drawn), each by a key of its own that's the same however often the chunk's laid again
 *  while it stands there, whatever order they're drawn in: the model's id and where it stands on the land. Each with
 *  where it stands and which of the matrices it's drawn with.
 */
export const beastsLaid = (
  id: string,
  matrices: Float32Array,
  [u, v]: readonly [number, number]
): Map<string, { at: [number, number]; index: number }> => {
  const beasts = new Map<string, { at: [number, number]; index: number }>();

  for (let index = 0; index < matrices.length / 16; index++) {
    const at: [number, number] = [
      u + matrices[index * 16 + 12]!,
      v + matrices[index * 16 + 14]!,
    ];

    beasts.set(`${id} ${at[0].toFixed(3)},${at[1].toFixed(3)}`, { at, index });
  }

  return beasts;
};

/** How many stacks start idling at once, at most: each is drawn afresh, with skeletons of its own. */
export const IDLE_SWAPS = 4;

/**
 * What changes as the stacks on the squares `keys` are asked to idle, with those on `idling` idling now: those to
 *  `stand`, no longer asked; and those to `start`, of those asked that `can` idle, `IDLE_SWAPS` at most, and whether
 *  any are `waiting` to, next time. One `fading` is left as it is, either way: its own materials are on what's drawn.
 */
export const idleChanges = (
  keys: ReadonlySet<string>,
  idling: ReadonlySet<string>,
  can: (key: string) => boolean,
  fading: (key: string) => boolean
): { stand: string[]; start: string[]; waiting: boolean } => {
  const stand = [...idling].filter((key) => !keys.has(key) && !fading(key)),
    ready = [...keys].filter(
      (key) => !idling.has(key) && !fading(key) && can(key)
    );

  return {
    stand,
    start: ready.slice(0, IDLE_SWAPS),
    waiting: ready.length > IDLE_SWAPS,
  };
};

export default idleSquares;
