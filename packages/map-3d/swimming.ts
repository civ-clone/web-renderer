// How a set's fish swim near the camera (#1510): each swims a loop through where it's laid, or where it is, each dipping under the surface now and then and leaping clear of it. Pure, and by the
//  clock, as walks are (`walks.ts`): where each is, `seconds` after it began swimming, from where it's laid. Where it
//  begins, it's exactly as it's laid, so the swap from the still model to the swimming one doesn't show.

import { FoamShape, WAKE_LIFT, WakeLook, WakePoint, agedFoam } from './wakes';

/** How a fish swims, in world units and seconds. */
export const SWIM = {
  // How fast along its way.
  speed: 0.04,
  // How much its way draws in off its circle, as a share of it, and about how often: in, so it's never further out
  //  than it's laid, and keeps to the room it's laid in.
  breathe: 0.2,
  breatheEvery: 7,
  // How wide a fish apart's loop is, the widest of these its room allows, from where it's laid round its middle; with
  //  room for none, it stays as it's laid.
  loops: [0.07, 0.055, 0.04, 0.03, 0.022] as readonly number[],
  // One with room for none swims where it is (`centre` where it's laid): turning as far as `wander` either way and
  //  drifting as far as `drift` back and forth, each about as often as `wanderEvery`.
  wander: 0.35,
  drift: 0.01,
  wanderEvery: 6,
  // How far under the surface it dips, at most, and about how often.
  dip: 0.025,
  dipEvery: 9,
  // How long a dip eases in and out round a leap, so it's at the surface as it leaps.
  calm: 1,
};

/**
 * A leap clear of the water: as high as `height`, for `time`, along its way `boost` times faster at its height than it
 *  swims, smoothly from and to it. Its front raised as far as `pitch` as it leaves the water and lowered as far as it
 *  comes back, turning over smoothly between, and raised and lowered again over `turn` before and after, under the
 *  water. A shoal's fish each leap as often as one another (`every`, from the least to the most, the shoal's own), each
 *  its own while into it, the first after `first` at least.
 */
export const LEAP = {
  height: 0.05,
  time: 0.8,
  boost: 2,
  pitch: 1,
  turn: 0.4,
  every: [9, 17] as const,
  first: 2,
  // Where a leaper's laid on its leap, as the share of it gone, rising: so it's laid as it's drawn, leaping.
  laid: 0.3,
};

// Smoothly from 0 to 1 as `t` goes from 0 to 1.
const smooth = (t: number): number => {
  const clamped = Math.max(0, Math.min(1, t));

  return clamped * clamped * (3 - 2 * clamped);
};

// A seeded fraction from 0 to 1, the `n`th for `seed`.
const fraction = (seed: number, n: number): number => {
  let h = Math.imul(seed ^ Math.imul(n + 1, 0x9e3779b1), 0x85ebca6b);

  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;

  return (h >>> 0) / 4294967296;
};

/** How high over the surface a leap is, `u` of it gone (from 0 to 1): a smooth hump, flat where it leaves and lands. */
export const leapHeight = (u: number): number =>
  u <= 0 || u >= 1 ? 0 : LEAP.height * Math.sin(Math.PI * u) ** 2;

/**
 * How far a leaping fish's front's raised, in radians, `u` of its leap gone (less than 0 before it, more than 1 after):
 *  up to `LEAP.pitch` over `LEAP.turn` before it, under the water; turning over through the leap, level at its height;
 *  and down to level again over as long after it.
 */
export const leapPitch = (u: number): number => {
  const turn = LEAP.turn / LEAP.time;

  return (
    LEAP.pitch *
    (u < 0
      ? smooth((u + turn) / turn)
      : u <= 1
      ? Math.cos(Math.PI * u)
      : smooth((u - 1) / turn) - 1)
  );
};

// How far further along its way a leap's taken it than swimming would, `u` of it gone, in its time: its speed's sum.
const leapGone = (u: number): number => {
  const clamped = Math.max(0, Math.min(1, u));

  return (
    LEAP.boost *
    LEAP.time *
    (clamped / 2 - Math.sin(2 * Math.PI * clamped) / (4 * Math.PI))
  );
};

/** Where a leaper's laid, still: `LEAP.laid` into its leap, rising. How high over the surface, and how far its front's raised. */
export const leapLaid = (): { above: number; raised: number } => ({
  above: leapHeight(LEAP.laid),
  raised: leapPitch(LEAP.laid),
});

/**
 * A fish swimming: where it's laid (`u`, its surface's height, `v`), how it faces there (as the overlay lays it, its
 *  front along (sin, cos) of it), what it swims round (the middle of its own loop, or where it's laid), whether it's
 *  laid leaping, a number of its own and its shoal's: a shoal's fish leap as often as one another, so none gains on
 *  another by more than a leap takes it.
 */
export type Swimmer = {
  home: readonly [number, number, number];
  facing: number;
  centre: readonly [number, number];
  leaping: boolean;
  seed: number;
  shoal: number;
  // How far under the surface it may dip, where the water's too shallow for `SWIM.dip`.
  dip?: number;
  // How much of its pitch it turns through, as it dips and as it leaps (1, all of it), where the water's too shallow
  //  for its nose or its tail to tip all the way without touching the bottom.
  pitch?: number;
};

/** Where a fish is, how it faces and how far its front's raised, as the overlay lays it. */
export type SwimPose = {
  at: [number, number, number];
  facing: number;
  raised: number;
};

/**
 * Its leaps: the share of the one it's nearest gone at `t` (less than 0 before it, more than 1 after), how many it's
 *  made before that one, and when that one begins.
 */
export const leapsAt = (
  { leaping, seed, shoal }: Swimmer,
  t: number
): { u: number; before: number; began: number; every: number } => {
  const every =
      LEAP.every[0] + (LEAP.every[1] - LEAP.every[0]) * fraction(shoal, 1),
    first = leaping
      ? -LEAP.laid * LEAP.time
      : LEAP.first + (every - LEAP.first) * fraction(seed, 2),
    // The nearest's the one under way or last over until halfway to the next.
    count = Math.max(0, Math.floor((t - first - LEAP.time / 2) / every + 0.5)),
    began = first + count * every;

  return { u: (t - began) / LEAP.time, before: count, began, every };
};

// How far along its way it's gone at `t`, by its leaps' bursts and all.
const gone = (swimmer: Swimmer, t: number): number => {
  const { u, before } = leapsAt(swimmer, t);

  return SWIM.speed * (t + before * leapGone(1) + leapGone(u));
};

// How far under the surface it's dipped at `t`, as a height (0 or under): from the surface, where it begins, each as
//  often as its own, eased back to the surface round a leap.
const dipAt = (swimmer: Swimmer, t: number): number => {
  const { u } = leapsAt(swimmer, t),
    // How far from its nearest leap it is, either way, in seconds.
    apart = u < 0 ? -u * LEAP.time : Math.max(0, (u - 1) * LEAP.time);

  return (
    (-(swimmer.dip ?? SWIM.dip) *
      smooth((apart - LEAP.turn) / SWIM.calm) *
      (1 -
        Math.cos(
          (2 * Math.PI * t) /
            (SWIM.dipEvery * (0.7 + 0.6 * fraction(swimmer.seed, 3)))
        ))) /
    2
  );
};

// Where on its way it is at `t`, round its centre, (`u`, `v`): as far out as it's laid, swelling a little.
// Whether it swims where it is, with no room for a loop (`SWIM.wander`): what it swims round is where it's laid.
const inPlace = ({ home: [hu, , hv], centre: [cu, cv] }: Swimmer): boolean =>
  Math.hypot(hu - cu, hv - cv) < 1e-6;

// How far it's turned (`SWIM.wander`) and drifted (`SWIM.drift`) from how and where it's laid, at `t`, swimming where
//  it is: from none, where it begins, each as often as its own.
const wanderAt = (swimmer: Swimmer, t: number): [number, number] => {
  const every = SWIM.wanderEvery * (0.7 + 0.6 * fraction(swimmer.seed, 5));

  return [
    SWIM.wander * Math.sin((2 * Math.PI * t) / every),
    SWIM.drift * Math.sin((2 * Math.PI * t) / (every * 1.6)),
  ];
};

// How far along its way it's gone where it begins (`gone` at 0): worked out once for each fish, as it's asked for every
//  time it's posed, and its foam's points each are.
const gonesAtStart = new WeakMap<Swimmer, number>();

const goneAtStart = (swimmer: Swimmer): number => {
  let at = gonesAtStart.get(swimmer);

  if (at === undefined) {
    at = gone(swimmer, 0);
    gonesAtStart.set(swimmer, at);
  }

  return at;
};

const placeAt = (swimmer: Swimmer, t: number): [number, number] => {
  if (inPlace(swimmer)) {
    const [, drift] = wanderAt(swimmer, t);

    return [
      swimmer.home[0] + Math.sin(swimmer.facing) * drift,
      swimmer.home[2] + Math.cos(swimmer.facing) * drift,
    ];
  }

  const [hu, , hv] = swimmer.home,
    [cu, cv] = swimmer.centre,
    radius = Math.max(Math.hypot(hu - cu, hv - cv), 1e-6),
    start = Math.atan2(hv - cv, hu - cu),
    // Which way round: the way it faces, its front along (sin, cos) of it, the way round (-sin, cos) of where it is.
    way = Math.cos(start + swimmer.facing) >= 0 ? 1 : -1,
    // From where it's laid, however far into a leap it's laid.
    angle = start + (way * (gone(swimmer, t) - goneAtStart(swimmer))) / radius,
    out =
      radius *
      (1 -
        (SWIM.breathe *
          (1 -
            Math.cos(
              (2 * Math.PI * t) /
                (SWIM.breatheEvery * (0.7 + 0.6 * fraction(swimmer.seed, 4)))
            ))) /
          2);

  return [cu + Math.cos(angle) * out, cv + Math.sin(angle) * out];
};

// Its way's own facing at `t`, and its front's raise as it dips, by where it is either side of then.
const headingAt = (swimmer: Swimmer, t: number): [number, number] => {
  const step = 1 / 120,
    [au, av] = placeAt(swimmer, t - step),
    [bu, bv] = placeAt(swimmer, t + step),
    rise = dipAt(swimmer, t + step) - dipAt(swimmer, t - step);

  // Swimming where it is, it faces its own way, turned as it wanders, as though swimming as fast as ever.
  if (inPlace(swimmer)) {
    return [
      swimmer.facing + wanderAt(swimmer, t)[0],
      Math.atan2(rise, SWIM.speed * step * 2),
    ];
  }

  return [
    Math.atan2(bu - au, bv - av),
    Math.atan2(rise, Math.hypot(bu - au, bv - av)),
  ];
};

/**
 * The middle of a loop `radius` wide through `home` (`u`, `v`), along the way a fish laid there `facing` faces (its
 *  front along (sin, cos) of it), on its left (`left`) or its right.
 */
export const loopCentre = (
  [u, v]: readonly [number, number],
  facing: number,
  radius: number,
  left: boolean
): [number, number] => {
  const side = left ? 1 : -1;

  return [
    u - Math.cos(facing) * radius * side,
    v + Math.sin(facing) * radius * side,
  ];
};

/**
 * How far from where it's laid a fish swimming may go, at most, each way across, and how high: its loop's width, and
 *  its leap. What's drawn of it reaches this much further than what's laid, so it's never left out of the view.
 */
export const SWIM_REACH = Math.max(...SWIM.loops) * 2 + LEAP.height;

/**
 * Where `swimmer` is `seconds` after it began swimming: as it's laid at 0, and from there as far as its way's gone, as
 *  it's turned, risen and fallen since.
 */
export const swimPose = (swimmer: Swimmer, seconds: number): SwimPose => {
  const [facing, dip] = headingAt(swimmer, seconds),
    start = startOf(swimmer),
    laid = swimmer.leaping ? leapLaid() : { above: 0, raised: 0 },
    pitch = swimmer.pitch ?? 1,
    // As it's laid at 0; a leaper's laid pitch, beyond as much of it as it turns through, eased away as its first leap
    //  ends, so it's never left tipped.
    offset =
      (laid.raised - pitch * start.raised) *
      (swimmer.leaping
        ? 1 - smooth(seconds / ((1 - LEAP.laid) * LEAP.time))
        : 1);

  return {
    at: swimAt(swimmer, seconds),
    facing: swimmer.facing + facing - start.facing,
    raised: pitch * raiseAt(swimmer, seconds, dip) + offset,
  };
};

// How high it is over the surface at `t` on its way, leaping or dipping.
const heightAt = (swimmer: Swimmer, t: number): number =>
  leapHeight(leapsAt(swimmer, t).u) + dipAt(swimmer, t);

// How far its front's raised at `t` on its way, leaping, and as it dips (`dip`).
const raiseAt = (swimmer: Swimmer, t: number, dip: number): number =>
  leapPitch(leapsAt(swimmer, t).u) + dip;

// Where its way begins, at 0, from which it's posed (`swimPose`, `swimAt`): worked out once for each fish.
const starts = new WeakMap<
  Swimmer,
  { place: [number, number]; height: number; facing: number; raised: number }
>();

const startOf = (swimmer: Swimmer) => {
  let start = starts.get(swimmer);

  if (start === undefined) {
    const [facing, dip] = headingAt(swimmer, 0);

    start = {
      place: placeAt(swimmer, 0),
      height: heightAt(swimmer, 0),
      facing,
      raised: raiseAt(swimmer, 0, dip),
    };
    starts.set(swimmer, start);
  }

  return start;
};

/** Where `swimmer` is `seconds` after it began swimming, as `swimPose` has it, alone: (`u`, height, `v`). */
export const swimAt = (
  swimmer: Swimmer,
  seconds: number
): [number, number, number] => {
  const [u, v] = placeAt(swimmer, seconds),
    {
      place: [u0, v0],
      height,
    } = startOf(swimmer),
    above = swimmer.leaping ? leapLaid().above : 0;

  return [
    swimmer.home[0] + u - u0,
    swimmer.home[1] + above + heightAt(swimmer, seconds) - height,
    swimmer.home[2] + v - v0,
  ];
};

/**
 * A fish's trail of foam behind it at the surface, as a ship's wake (`wakeShape`), small: its points `every` seconds
 *  apart along where it's been, as long as `life` lasts, but where it was further under the surface or over it than
 *  `surface`.
 */
export const SWIM_FOAM: WakeLook & { every: number; surface: number } = {
  spread: { start: 0.008, by: 0.03, over: 0.1 },
  width: 0.012,
  life: 2000,
  every: 0.06,
  surface: 0.008,
};

/**
 * A ring of foam where a fish leaves the water, leaping, and where it comes back into it: spreading from `from` across
 *  to `to`, quickly and then slower, `width` wide at first, spreading wider and fading away as it goes (`agedFoam`),
 *  over `life` ms; round in `sides`.
 */
export const SWIM_RING = {
  from: 0.015,
  to: 0.09,
  width: 0.012,
  life: 1800,
  sides: 20,
};

/**
 * Where `swimmer`'s trail of foam is, `seconds` after it began swimming (`SWIM_FOAM`): each run of it at the surface,
 *  its points newest first, where on the ground (`u`, `v`) and how long ago it was there, in ms; none before it began.
 */
export const swimTrails = (
  swimmer: Swimmer,
  seconds: number
): WakePoint[][] => {
  const runs: WakePoint[][] = [];
  let run: WakePoint[] = [];

  for (
    let step = 0;
    step * SWIM_FOAM.every <= SWIM_FOAM.life / 1000 &&
    seconds - step * SWIM_FOAM.every >= 0;
    step++
  ) {
    const back = step * SWIM_FOAM.every,
      [u, height, v] = swimAt(swimmer, seconds - back);

    if (Math.abs(height - swimmer.home[1]) <= SWIM_FOAM.surface) {
      run.push({ at: [u, v], age: back * 1000 });
    } else if (run.length > 0) {
      runs.push(run);
      run = [];
    }
  }

  runs.push(run);

  return runs.filter((each) => each.length > 1);
};

/**
 * Where `swimmer`'s rings of foam are, `seconds` after it began swimming (`SWIM_RING`): where it left the water and
 *  where it came back into it, leaping, as long as they last, since it began, and how long ago, in ms.
 */
export const swimRings = (
  swimmer: Swimmer,
  seconds: number
): { at: [number, number]; age: number }[] => {
  const { began, before, every } = leapsAt(swimmer, seconds);

  return (before > 0 ? [began - every, began] : [began])
    .flatMap((leap) => [leap, leap + LEAP.time])
    .filter(
      (time) =>
        time >= 0 && time <= seconds && seconds - time < SWIM_RING.life / 1000
    )
    .map((time) => {
      const [u, , v] = swimAt(swimmer, time);

      return { at: [u, v], age: (seconds - time) * 1000 };
    });
};

/**
 * The foam of a ring `age` ms old (`SWIM_RING`), as triangles (`FoamShape`): from its middle, `WAKE_LIFT` up, as a
 *  wake's; nothing once it's faded away.
 */
export const ringShape = (age: number): FoamShape => {
  const life = Math.min(1, age / SWIM_RING.life),
    radius =
      SWIM_RING.from + (SWIM_RING.to - SWIM_RING.from) * (1 - (1 - life) ** 2),
    { width, left } = agedFoam(SWIM_RING.width, life),
    corners: number[] = [],
    looks: number[] = [];

  if (left <= 0) {
    return { corners, looks };
  }

  const at = (k: number, out: number): [number, number] => {
    const angle = (k / SWIM_RING.sides) * Math.PI * 2;

    return [Math.cos(angle) * out, Math.sin(angle) * out];
  };

  for (let k = 0; k < SWIM_RING.sides; k++) {
    const a = at(k, radius - width / 2),
      b = at(k, radius + width / 2),
      c = at(k + 1, radius - width / 2),
      d = at(k + 1, radius + width / 2);

    (
      [
        [a, -1],
        [c, -1],
        [b, 1],
        [b, 1],
        [c, -1],
        [d, 1],
      ] as const
    ).forEach(([[x, z], across]) => {
      corners.push(x, WAKE_LIFT, z);
      looks.push(across, left);
    });
  }

  return { corners, looks };
};
