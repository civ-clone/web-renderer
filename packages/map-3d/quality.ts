// How much the 3D map draws (docs/3d-renderer.md §9.4), as the player chose it in Options: everything, or less, for a
//  machine that can't keep up. With no three.js, so it's tested without a canvas.

import { Quality } from '@civ-clone/ui-client/lib/map3dOptions';

/** What a quality draws. */
export type QualityLevel = {
  /**
   * How many of the canvas's pixels are drawn to each of the page's: so many, or for none, as many as the screen has
   *  (`pixelRatioFor`).
   */
  scale: number | null;
  /** How many texels across the sun's shadow map is, or 0 for no shadows. */
  shadowMap: number;
  /** The share of the plants a set's models draw that's drawn at the most. */
  plants: number;
  /** Whether the plants sway in the wind. */
  wind: boolean;
};

/** The most of a screen's pixels drawn to each of the page's: a phone's three aren't told from two. */
export const MOST_PIXELS = 2;

/** What each quality draws. */
export const QUALITY_LEVELS: Readonly<Record<Quality, QualityLevel>> = {
  low: { scale: 0.75, shadowMap: 0, plants: 0.25, wind: false },
  medium: { scale: 1, shadowMap: 1024, plants: 0.6, wind: true },
  high: { scale: null, shadowMap: 2048, plants: 1, wind: true },
};

/**
 * How many of the canvas's pixels `quality` draws to each of the page's, on a screen with `device` of its own to each:
 *  its own scale, or the screen's, to `MOST_PIXELS` at the most, and never more than the screen's.
 */
export const pixelRatioFor = (quality: Quality, device: number): number => {
  const screen = Math.min(
    MOST_PIXELS,
    Number.isFinite(device) && device > 0 ? device : 1
  );

  // Never more than the screen has, as a page zoomed out has under one to each of its own.
  return Math.min(QUALITY_LEVELS[quality].scale ?? screen, screen);
};

/**
 * How the first game's measuring goes (`nextTrial`): the frames a second under which less is drawn, how much faster
 *  the least has to be than everything for less to be worth drawing, how long each is drawn for, in milliseconds,
 *  before it's timed and while it is; and how long after the last a frame is late, which has it timed again, as the
 *  page was probably out of sight, until so many have been, when it's that slow.
 */
export const MEASURING = {
  least: 45,
  gain: 1.15,
  warmUp: 500,
  timed: 1500,
  late: 1000,
  lateFrames: 3,
} as const;

/**
 * The frames a second that frames `intervals` milliseconds apart come at: by the middle one, so a frame or two held up
 *  by something else doesn't count. None for no frames.
 */
export const framesPerSecond = (intervals: readonly number[]): number => {
  const sorted = intervals
    .filter((interval) => Number.isFinite(interval) && interval > 0)
    .sort((a, b) => a - b);

  if (sorted.length === 0) {
    return 0;
  }

  const middle = sorted.length >> 1,
    median =
      sorted.length % 2 === 1
        ? sorted[middle]!
        : (sorted[middle - 1]! + sorted[middle]!) / 2;

  return 1000 / median;
};

/** What's timed in the first game: each quality, and everything a second time (`again`). */
export type Trial = Quality | 'again';

/**
 * What the first game's measuring does next, from the frames a second each trial so far drew at: times a quality, as
 *  one of the trials (`time`, `as`), or is done, with the quality to keep (`keep`).
 *
 * Everything's kept where it's fast enough. Where it isn't, the least is timed next, not the one between: a browser
 *  holding its frames to 30 a second (a phone saving its battery, a 30 Hz screen) draws no faster for drawing less,
 *  and neither does a machine slow at something else, so where the least is no faster by `MEASURING.gain`, everything's
 *  kept. Then everything's timed again, as it was first timed while the game was starting, when the page is at its
 *  busiest: fast enough now, or as fast as the least after all, it's kept. Otherwise the most that's fast enough is kept, or the least where neither is.
 */
export const nextTrial = (
  timed: Readonly<Partial<Record<Trial, number>>>
): { time: Quality; as: Trial } | { keep: Quality } => {
  const { high, medium, low, again } = timed;

  if (high === undefined) {
    return { time: 'high', as: 'high' };
  }

  if (high >= MEASURING.least) {
    return { keep: 'high' };
  }

  if (low === undefined) {
    return { time: 'low', as: 'low' };
  }

  if (low < high * MEASURING.gain) {
    return { keep: 'high' };
  }

  if (again === undefined) {
    return { time: 'high', as: 'again' };
  }

  // Fast enough now; or, timed fairly, the least is no faster than it after all, as frames held back would be.
  if (again >= MEASURING.least || low < again * MEASURING.gain) {
    return { keep: 'high' };
  }

  if (medium === undefined) {
    return { time: 'medium', as: 'medium' };
  }

  return { keep: medium >= MEASURING.least ? 'medium' : 'low' };
};
