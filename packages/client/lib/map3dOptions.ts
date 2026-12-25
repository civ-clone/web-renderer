// Which map a game is drawn on, and the 3D map's options that the Options window shows (docs/3d-renderer.md §6.2), for
//  the page and its menus alike. Imports nothing with state of its own.

/** The option the map a game is drawn on is kept in (docs/3d-renderer-plan.md M7): the 2D map, as it comes, or 3D. */
export const MAP_OPTION = 'map';

export type MapChoice = '2d' | '3d';

/** The maps, in the order Options lists them. */
export const MAP_CHOICES: MapChoice[] = ['2d', '3d'];

/** The map `value` chooses: the 2D map for anything but `3d`. */
export const mapFor = (value: unknown): MapChoice =>
  value === '3d' ? '3d' : '2d';

/**
 * The set of models the page asked the 3D map to draw units with (`?models=`, its manifest's path on this site, to try
 *  one out), or none. Only a path on this site, read as the browser reads it: a link can't have the map fetch another
 *  site's, however it spells it.
 */
export const map3dModelsAsked = (
  search: string
): { url: string } | undefined => {
  const asked = new URLSearchParams(search).get('models'),
    // Somewhere that isn't anywhere, to read the path against.
    here = 'https://here.invalid';

  if (
    asked === null ||
    !asked.startsWith('/') ||
    /[\u0000-\u0020\\]/.test(asked)
  ) {
    return undefined;
  }

  const url = new URL(asked, here);

  // Its dots taken out, it may start `//`, which the browser reads as another site's.
  return url.origin === here && !url.pathname.startsWith('//')
    ? { url: `${url.pathname}${url.search}` }
    : undefined;
};

/** The option the size of the 3D map's units is kept in: 1 is as the map draws them, twice life size (`UNIT_SCALE`). */
export const MAP3D_UNIT_SIZE_OPTION = 'map3dUnitSize';

/** The sizes a player can choose for the 3D map's units, from half as big as it draws them to half as big again. */
export const UNIT_SIZES = { min: 0.5, max: 1.5, step: 0.25 } as const;

/** The size `value` stands for: the nearest the player could choose, or 1 for anything that isn't a number. */
export const unitSizeFor = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(
        UNIT_SIZES.max,
        Math.max(
          UNIT_SIZES.min,
          Math.round(value / UNIT_SIZES.step) * UNIT_SIZES.step
        )
      )
    : 1;

/**
 * The option how the 3D map's units move from square to square is kept in (docs/3d-renderer.md §8.2): walking, walking
 *  quickly, or there at once.
 */
export const MAP3D_WALKS_OPTION = 'map3dWalks';

/** How the 3D map's units can move from square to square, the first as it comes. */
export const WALK_SPEEDS = ['normal', 'fast', 'off'] as const;

export type WalkSpeed = (typeof WALK_SPEEDS)[number];

/** The way `value` stands for: walking, for anything else. */
export const walkSpeedFor = (value: unknown): WalkSpeed =>
  WALK_SPEEDS.find((speed) => speed === value) ?? 'normal';

/** The option whether other players' units are shown walking on the 3D map is kept in: they are, as it comes. */
export const MAP3D_RIVALS_WALK_OPTION = 'map3dRivalsWalk';

/**
 * The option whether the 3D map draws its grid's lines, along every square's outline, is kept in (docs/3d-renderer.md
 *  §4.6): it doesn't, as it comes.
 */
export const MAP3D_GRID_OPTION = 'map3dGrid';

/**
 * The option whether the 3D map's units stand on bases in their owner's colour is kept in: they do, as it comes. Without
 *  them their flags, and models that take their owner's colour, still say whose they are.
 */
export const MAP3D_UNIT_BASES_OPTION = 'map3dUnitBases';

/**
 * The option how much the 3D map draws is kept in (docs/3d-renderer.md §9.4): everything, as it comes, or less, for a
 *  machine that can't keep up.
 */
export const MAP3D_QUALITY_OPTION = 'map3dQuality';

/** How much the 3D map can draw, the least first. */
export const QUALITIES = ['low', 'medium', 'high'] as const;

export type Quality = (typeof QUALITIES)[number];

/** How much `value` stands for: everything, for anything else. */
export const qualityFor = (value: unknown): Quality =>
  QUALITIES.find((quality) => quality === value) ?? 'high';

/**
 * The option whether the 3D map has timed itself is kept in (docs/3d-renderer.md §9.4): the first game times how fast
 *  it draws and draws less where that's too slow, once, and never where the player has chosen how much it draws.
 */
export const MAP3D_QUALITY_MEASURED_OPTION = 'map3dQualityMeasured';

/**
 * The option how the 3D map's colours are drawn is kept in (docs/3d-renderer.md §9.3): how the light worked out for
 *  each pixel becomes a colour on the screen.
 */
export const MAP3D_COLOURS_OPTION = 'map3dColours';

/**
 * The ways the 3D map's colours can be drawn, the first as it comes: about as its art was made (`neutral`); with more
 *  contrast, and darker and deeper, as film is (`filmic`); or softer and paler (`soft`).
 */
export const COLOURS = ['neutral', 'filmic', 'soft'] as const;

export type Colours = (typeof COLOURS)[number];

/** The way `value` stands for: as the art was made, for anything else. */
export const coloursFor = (value: unknown): Colours =>
  COLOURS.find((colours) => colours === value) ?? 'neutral';
