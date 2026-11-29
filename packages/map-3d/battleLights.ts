// A battle's square lit with motion reduced (docs/3d-renderer.md §8.2, plan 2.4): where a battle would be fought on the
//  map, it isn't, as nothing moves, but the square attacked is lit once, a band as the square under the pointer is
//  (`highlight.ts`) but warmer, coming up, staying a little and going: no movement, no blinking. Another battle there
//  while it's lit keeps it lit, at its brightest for as long after it as a light of its own would be: coming up or
//  held, it's held on; going, it comes up again from as bright as it is, smoothly, from the next frame drawn (the
//  view's to say), so a series of battles doesn't dim it away. That's one brightening for each battle at most, and no
//  more than one on each square in each `rise` and `hold`, under two a second, below the three a second at which WCAG
//  2.3.1 counts flashing as a risk; battles that close together hold it steady. Pure: the view says when, and the stage
//  draws it.

import { HIGHLIGHT, ringShare } from './highlight';

/**
 * How long a battle's light takes to come up, in ms, how long it stays at its brightest, and how long it takes to go;
 *  and how bright it is at its brightest, a share of the band's own brightness, which is brightest at the square's
 *  outline (`HIGHLIGHT.edge`): half as solid again as the pointer's, so its two tones stand out by how dark or light
 *  they are, not only by their colour (`litColours`).
 */
export const BATTLE_LIGHT = {
  rise: 150,
  hold: 400,
  fall: 450,
  peak: 1.5,
} as const;

/**
 * A battle's light: when it began to come up (`start`), from how bright (`from`), and till when it stays at its
 *  brightest (`until`), `BATTLE_LIGHT.peak`.
 */
export type BattleLight = {
  start: number;
  from: number;
  until: number;
};

// Smoothly from 0 to 1 as `t` goes from 0 to 1.
const smooth = (t: number): number => {
  const clamped = Math.max(0, Math.min(1, t));

  return clamped * clamped * (3 - 2 * clamped);
};

/** A battle's light, lit at `at`, ms on the page's clock, from dark. */
export const battleLight = (at: number): BattleLight => ({
  start: at,
  from: 0,
  until: at + BATTLE_LIGHT.rise + BATTLE_LIGHT.hold,
});

/**
 * How bright `light` is at `now`, from 0 to `BATTLE_LIGHT.peak`: coming up from its start, held till its `until`, then
 *  going; or `null` once it's gone.
 */
export const lightAt = (light: BattleLight, now: number): number | null => {
  const { rise, fall, peak } = BATTLE_LIGHT;

  if (now < light.start + rise) {
    return (
      light.from + (peak - light.from) * smooth((now - light.start) / rise)
    );
  }

  if (now < light.until) {
    return peak;
  }

  return now < light.until + fall
    ? peak * (1 - smooth((now - light.until) / fall))
    : null;
};

/**
 * `light`, lit again at `at` by another battle on its square, at its brightest till as long after `at` as a light of
 *  its own would be (its `rise` and `hold`): coming up or held, it's held on till then; going, it comes up again from
 *  as bright as it is now, over its `rise`, and is held. Gone already, `null`, to be lit afresh.
 */
export const litAgain = (
  light: BattleLight,
  at: number
): BattleLight | null => {
  const now = lightAt(light, at),
    until = at + BATTLE_LIGHT.rise + BATTLE_LIGHT.hold;

  if (now === null) {
    return null;
  }

  return at < light.until
    ? { ...light, until: Math.max(light.until, until) }
    : { start: at, from: now, until };
};

/** A colour, as a band's points take it: red, green and blue, each from 0 to 1. */
export type Tone = readonly [number, number, number];

// How bright the band is at its first ring of points in, and at its second, as shares of how bright it is at the
//  outline (`ringShare`): it's all its dark tone from the outline to the first, and all its light tone at the second.
const DARK_TO = ringShare(1),
  LIGHT_AT = ringShare(2);

/**
 * How dark a battle's band is at a point, from 0 to 1, by how bright the band is there (`brightness`, `HIGHLIGHT.edge`
 *  at the outline, as `highlightOf` makes it): all its dark tone from the outline to its first ring of points in, a
 *  third of its width, none from its second ring in, and smoothly between.
 */
export const darkness = (brightness: number): number =>
  smooth((brightness / HIGHLIGHT.edge - LIGHT_AT) / (DARK_TO - LIGHT_AT));

/**
 * How solid a battle's band is at a point, as a share of how solid it is at the outline, by how bright the band is
 *  there, as `darkness` takes it: all of it out from its second ring of points in, two thirds of its width, so both
 *  its tones are as solid as its outline, fading to none at its inner edge.
 */
export const solidity = (brightness: number): number =>
  smooth(brightness / HIGHLIGHT.edge / LIGHT_AT);

/**
 * The colours of a battle's band (`highlight.ts`), four to a point, in two tones: each point its `edge` and `core`
 *  mixed as dark as it is there (`darkness`), as solid as the band is at its outline (`HIGHLIGHT.edge`) where it's
 *  solid (`solidity`), times `strength`. The dark tone stands out from light land by how dark it is, from the outline
 *  to a third of the band's width in, and the light one from dark land by how light it is, at two thirds, blended with
 *  the dark between and fading within, for a player who sees colours less well (#1457). Written into `into`, where
 *  it's given, as the band lit already is, and returned.
 */
export const litColours = (
  brightness: ArrayLike<number>,
  [edge, core]: readonly [Tone, Tone],
  strength: number,
  into: Float32Array = new Float32Array(brightness.length * 4)
): Float32Array => {
  for (let at = 0; at < brightness.length; at++) {
    const bright = brightness[at]!,
      dark = darkness(bright);

    into[at * 4] = core[0] + (edge[0] - core[0]) * dark;
    into[at * 4 + 1] = core[1] + (edge[1] - core[1]) * dark;
    into[at * 4 + 2] = core[2] + (edge[2] - core[2]) * dark;
    into[at * 4 + 3] = HIGHLIGHT.edge * solidity(bright) * strength;
  }

  return into;
};

export default battleLight;
