// A battle's square lit with motion reduced (docs/3d-renderer.md §8.2, plan 2.4): where a battle would be fought on
//  the map, it isn't, as nothing moves, but the square attacked is lit once, a band as the square under the pointer is
//  (`highlight.ts`) but warmer, coming up, staying a little and going: no movement, no blinking. Another battle there
//  while it's held or going keeps it lit for longer, from as bright as it is then, so it never comes up again once
//  it's going; one while it's coming up leaves it as it was.
//  Pure: the view says when, and the stage draws it.

/**
 * How long a battle's light takes to come up, in ms, how long it stays at its brightest, and how long it takes to go;
 *  and how bright it is at its brightest, a share of the band's own brightness, which is brightest at the square's
 *  outline (`HIGHLIGHT.edge`): half as solid again as the pointer's, so its lighter orange stands out from most land
 *  by how light it is, not only by its colour, for a player who sees colours less well (#1457).
 */
export const BATTLE_LIGHT = {
  rise: 150,
  hold: 400,
  fall: 450,
  peak: 1.5,
} as const;

/**
 * A battle's light: when it was lit (`start`), till when it stays as bright as it's held (`until`), and how bright that
 *  is (`level`), from 0 to `BATTLE_LIGHT.peak`.
 */
export type BattleLight = {
  start: number;
  until: number;
  level: number;
};

// Smoothly from 0 to 1 as `t` goes from 0 to 1.
const smooth = (t: number): number => {
  const clamped = Math.max(0, Math.min(1, t));

  return clamped * clamped * (3 - 2 * clamped);
};

/** A battle's light, lit at `at`, ms on the page's clock. */
export const battleLight = (at: number): BattleLight => ({
  start: at,
  until: at + BATTLE_LIGHT.rise + BATTLE_LIGHT.hold,
  level: BATTLE_LIGHT.peak,
});

/**
 * How bright `light` is at `now`, from 0 to `BATTLE_LIGHT.peak`: coming up from its start, held till its `until`, then
 *  going; or `null` once it's gone.
 */
export const lightAt = (light: BattleLight, now: number): number | null => {
  const { rise, fall, peak } = BATTLE_LIGHT;

  if (now < light.start + rise) {
    return peak * smooth((now - light.start) / rise);
  }

  if (now < light.until) {
    return light.level;
  }

  return now < light.until + fall
    ? light.level * (1 - smooth((now - light.until) / fall))
    : null;
};

/**
 * `light`, lit again at `at` by another battle on its square: coming up still, it's lit as it was, which is held longer
 *  than another `hold` from now; otherwise it stays as bright as it is now for its `hold` from now, then goes. So it
 *  never comes up again once it's going: the square isn't lit twice. Gone already, it's lit afresh.
 */
export const litAgain = (light: BattleLight, at: number): BattleLight => {
  const now = lightAt(light, at);

  if (now === null) {
    return battleLight(at);
  }

  return at < light.start + BATTLE_LIGHT.rise
    ? light
    : { ...light, until: at + BATTLE_LIGHT.hold, level: now };
};

export default battleLight;
