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
