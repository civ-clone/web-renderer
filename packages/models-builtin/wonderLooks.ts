// The built-in set's Wonders (docs/3d-renderer.md §7.6, plan 5.2): what each looks like, made by code, until a hosted
//  set has a model of it (D3). Each a few plain shapes standing on the land, enough to tell one from another from
//  the map's distance: the Pyramids a pyramid, the Lighthouse a tower with its light, the Eiffel Tower a tapering
//  lattice, and so on.

/** The shapes a Wonder's parts are made of: the overlay's own (`overlayMesh.ts`). */
export type WonderShape =
  | 'box'
  | 'cylinder'
  | 'cone'
  | 'sphere'
  // Four-sided, square at its foot, to a point: `size`'s x and z alike, its foot's width; never tipped.
  | 'pyramid'
  // Four-sided, square at its foot, drawn in to six tenths at its top: `size`'s x and z alike; never tipped.
  | 'obelisk'
  // The top half of a sphere, from its foot up.
  | 'dome'
  // A gabled roof, from its eaves (its foot) up to its ridge, the ridge along its depth (z), its width across it;
  //  never tipped.
  | 'gable'
  // Upright at its front (+z), sloping back from its top to its foot behind.
  | 'wedge'
  // A plume of smoke rising from its foot, as high as `size`'s y, drifting with the wind, embers rising into it: moving
  //  as it's drawn, so its x and z, its turn and its tip go by nothing.
  | 'plume'
  // A plume of steam rising from its foot, as high as `size`'s y, white, leaning a little with the wind: as a plume
  //  of smoke, its x and z, its turn and its tip go by nothing.
  | 'steam';

/**
 * One part of a Wonder: its shape; where its foot's middle is, across (x), up from the ground (y) and towards its
 *  front (z), which faces the square's middle; how wide (x), tall (y) and deep (z) it is; its colour; and how far it's
 *  turned about the upright and then tipped back about its own across, in radians. In world units as the largest
 *  footing (`WONDER_FOOTINGS`, 0.26 across by 0.2 deep, so x within ±0.13 and z within ±0.1), scaled down with it.
 */
export type WonderPart = {
  shape: WonderShape;
  at: readonly [number, number, number];
  size: readonly [number, number, number];
  colour: string;
  turn?: number;
  tip?: number;
};

/** The largest footing a Wonder's parts are drawn for: across and deep. */
export const WONDER_LOOK_FOOTING = [0.26, 0.2] as const;

const STONE = '#ddd0b0',
  SANDSTONE = '#d6bd85',
  MARBLE = '#eeebe2',
  WHITE = '#f4f3ee',
  SLATE = '#6a7078',
  TILE = '#a8503a',
  LEAD = '#7c8790',
  COPPER = '#5f9e8a',
  BRONZE = '#a8743a',
  GOLD = '#e2b84a',
  STEEL = '#8a8f96',
  CONCRETE = '#bdb8ad',
  GLASS = '#8fb8cc',
  TIMBER = '#8a6440',
  CANVAS = '#d4b47a',
  GREEN = '#4f8a3a',
  WATER = '#3f86a8',
  RED = '#c43c32';

const part = (
  shape: WonderShape,
  at: readonly [number, number, number],
  size: readonly [number, number, number],
  colour: string,
  turn?: number,
  tip?: number
): WonderPart => ({
  shape,
  at,
  size,
  colour,
  ...(turn === undefined ? {} : { turn }),
  ...(tip === undefined ? {} : { tip }),
});

// A row of `count` columns `tall`, `across` apart side to side, centred at (`x`, `y`, `z`).
const columns = (
  count: number,
  [x, y, z]: readonly [number, number, number],
  across: number,
  tall: number,
  colour: string,
  thick = 0.012
): WonderPart[] =>
  Array.from({ length: count }, (_, index) =>
    part(
      'cylinder',
      [x + (index - (count - 1) / 2) * across, y, z],
      [thick, tall, thick],
      colour
    )
  );

// A ring of `count` columns `tall`, `radius` from (`x`, `y`, `z`).
const colonnade = (
  count: number,
  [x, y, z]: readonly [number, number, number],
  radius: number,
  tall: number,
  colour: string
): WonderPart[] =>
  Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2;

    return part(
      'cylinder',
      [x + Math.sin(angle) * radius, y, z + Math.cos(angle) * radius],
      [0.012, tall, 0.012],
      colour
    );
  });

// Battlements along the top of a wall from (`x0`, `z0`) to (`x1`, `z1`) at `y`.
const merlons = (
  [x0, z0]: readonly [number, number],
  [x1, z1]: readonly [number, number],
  y: number,
  count: number,
  colour: string
): WonderPart[] =>
  Array.from({ length: count }, (_, index) => {
    const t = count === 1 ? 0.5 : index / (count - 1);

    return part(
      'box',
      [x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t],
      [0.012, 0.012, 0.012],
      colour
    );
  });

/**
 * Each Wonder's look, by its type name, as Civ1's and Civ2's name it. Those at sea (`harbour`) are drawn from the
 *  water's surface, their hulls and rocks a little below it.
 */
export const WONDER_LOOKS: {
  readonly [wonder: string]: readonly WonderPart[];
} = {
  // The Colossus: a bronze giant astride a rock in the harbour, his fire held up.
  Colossus: [
    part('box', [0, -0.04, 0], [0.14, 0.06, 0.11], '#7d776c'),
    part('box', [0, 0.02, 0], [0.08, 0.025, 0.06], '#b9ae98'),
    part('obelisk', [-0.022, 0.045, 0], [0.024, 0.065, 0.024], BRONZE),
    part('obelisk', [0.022, 0.045, 0], [0.024, 0.065, 0.024], BRONZE),
    part('obelisk', [0, 0.11, 0], [0.055, 0.06, 0.055], BRONZE),
    part('sphere', [0, 0.17, 0], [0.026, 0.028, 0.026], BRONZE),
    part('cylinder', [0.032, 0.145, 0], [0.01, 0.055, 0.01], BRONZE),
    part('cone', [0.032, 0.2, 0], [0.026, 0.02, 0.026], BRONZE),
    part('sphere', [0.032, 0.215, 0], [0.02, 0.024, 0.02], '#f08a24'),
  ],
  // Magellan's carrack: a high-ended hull, three masts, square sails with red crosses.
  MagellansExpedition: [
    part('box', [0, -0.015, 0], [0.22, 0.045, 0.07], TIMBER),
    part('box', [-0.085, 0.03, 0], [0.05, 0.03, 0.068], TIMBER),
    part('box', [0.09, 0.03, 0], [0.04, 0.022, 0.06], TIMBER),
    ...(
      [
        [-0.05, 0.12],
        [0.005, 0.15],
        [0.055, 0.11],
      ] as const
    ).flatMap(([x, tall]) => [
      part('cylinder', [x, 0.03, 0], [0.007, tall, 0.007], TIMBER),
      part(
        'box',
        [x, 0.03 + tall * 0.35, 0],
        [0.005, tall * 0.45, 0.09],
        WHITE
      ),
      part(
        'box',
        [x + 0.004, 0.03 + tall * 0.5, 0],
        [0.002, tall * 0.25, 0.012],
        RED
      ),
      part('box', [x + 0.004, 0.03 + tall * 0.6, 0], [0.002, 0.012, 0.05], RED),
    ]),
  ],
  // Darwin's Beagle: a low dark brig, two masts under full sail, a boat alongside.
  DarwinsVoyage: [
    part('box', [0, -0.012, -0.01], [0.2, 0.035, 0.06], '#2e2a28'),
    part('box', [0, 0.013, -0.01], [0.202, 0.007, 0.061], WHITE),
    ...(
      [
        [-0.04, 0.15],
        [0.045, 0.13],
      ] as const
    ).flatMap(([x, tall]) => [
      part('cylinder', [x, 0.023, -0.01], [0.007, tall, 0.007], TIMBER),
      part(
        'box',
        [x, 0.023 + tall * 0.2, -0.01],
        [0.005, tall * 0.35, 0.075],
        CANVAS
      ),
      part(
        'box',
        [x, 0.023 + tall * 0.6, -0.01],
        [0.005, tall * 0.3, 0.06],
        CANVAS
      ),
    ]),
    part('box', [0.02, -0.005, 0.065], [0.06, 0.012, 0.025], TIMBER),
  ],
  // A pyramid of sandstone, a lesser one beside it.
  Pyramids: [
    part('pyramid', [-0.035, 0, -0.01], [0.17, 0.13, 0.17], SANDSTONE),
    part('pyramid', [0.085, 0, 0.05], [0.07, 0.055, 0.07], SANDSTONE),
  ],
  // Terraces stepping up, each green on top, trees along them.
  HangingGardens: [
    part('box', [0, 0, 0], [0.24, 0.03, 0.18], STONE),
    part('box', [0, 0.03, -0.015], [0.17, 0.03, 0.12], STONE),
    part('box', [0, 0.06, -0.03], [0.1, 0.03, 0.07], STONE),
    part('box', [0, 0.03, 0.075], [0.22, 0.004, 0.02], GREEN),
    part('box', [0, 0.06, 0.035], [0.16, 0.004, 0.02], GREEN),
    part('box', [0, 0.09, -0.03], [0.09, 0.004, 0.06], GREEN),
    ...[-0.08, 0, 0.08].map((x) =>
      part('sphere', [x, 0.03, 0.075], [0.028, 0.03, 0.028], GREEN)
    ),
    ...[-0.05, 0.05].map((x) =>
      part('sphere', [x, 0.06, 0.035], [0.026, 0.028, 0.026], GREEN)
    ),
    part('sphere', [0, 0.094, -0.03], [0.034, 0.036, 0.034], GREEN),
  ],
  // A tall white tower on a square base, its light at the top.
  Lighthouse: [
    part('box', [0, 0, 0], [0.11, 0.05, 0.11], STONE),
    part('obelisk', [0, 0.05, 0], [0.07, 0.15, 0.07], WHITE),
    part('cylinder', [0, 0.2, 0], [0.034, 0.03, 0.034], STONE),
    part('sphere', [0, 0.23, 0], [0.03, 0.03, 0.03], GOLD),
  ],
  // A long hall, columns along its front, under a gabled roof.
  GreatLibrary: [
    part('box', [0, 0, -0.02], [0.22, 0.07, 0.12], MARBLE),
    part('gable', [0, 0.07, -0.02], [0.15, 0.04, 0.24], TILE, Math.PI / 2),
    ...columns(7, [0, 0, 0.06], 0.033, 0.07, MARBLE),
  ],
  // A round temple, a ring of columns under a shallow dome.
  Oracle: [
    part('cylinder', [0, 0, 0], [0.17, 0.012, 0.17], MARBLE),
    ...colonnade(10, [0, 0.012, 0], 0.07, 0.07, MARBLE),
    part('cylinder', [0, 0.012, 0], [0.09, 0.07, 0.09], STONE),
    part('cylinder', [0, 0.082, 0], [0.16, 0.01, 0.16], MARBLE),
    part('dome', [0, 0.092, 0], [0.13, 0.035, 0.13], COPPER),
  ],
  // A stretch of wall across the square, a tower at each end and at its gate (its run along the area's edge is 5.2's).
  GreatWall: [
    part('box', [0, 0, -0.03], [0.24, 0.05, 0.03], SANDSTONE),
    ...[-0.11, 0, 0.11].map((x) =>
      part('box', [x, 0, -0.03], [0.04, 0.075, 0.045], SANDSTONE)
    ),
    ...merlons([-0.09, -0.03], [-0.02, -0.03], 0.05, 4, SANDSTONE),
    ...merlons([0.02, -0.03], [0.09, -0.03], 0.05, 4, SANDSTONE),
  ],
  // A pagoda, its roofs wide and red, one over another.
  SunTzusWarAcademy: [0, 1, 2, 3].flatMap((level) => [
    part(
      'box',
      [0, level * 0.05, 0],
      [0.09 - level * 0.016, 0.04, 0.09 - level * 0.016],
      WHITE
    ),
    part(
      'pyramid',
      [0, level * 0.05 + 0.035, 0],
      [0.15 - level * 0.022, 0.025, 0.15 - level * 0.022],
      RED
    ),
  ]),
  // A castle's keep, round towers at its corners, battlements round its top.
  KingRichardsCrusade: [
    part('box', [0, 0, 0], [0.12, 0.13, 0.12], STONE),
    ...[
      [-0.06, -0.06],
      [0.06, -0.06],
      [-0.06, 0.06],
      [0.06, 0.06],
    ].flatMap(([x, z]) => [
      part('cylinder', [x!, 0, z!], [0.04, 0.16, 0.04], STONE),
      part('cone', [x!, 0.16, z!], [0.048, 0.04, 0.048], SLATE),
    ]),
    ...merlons([-0.04, 0.06], [0.04, 0.06], 0.13, 4, STONE),
    ...merlons([-0.04, -0.06], [0.04, -0.06], 0.13, 4, STONE),
    part('box', [0, 0, 0.061], [0.03, 0.05, 0.002], TIMBER),
  ],
  // A caravanserai: a walled court, its tents inside.
  MarcoPolosEmbassy: [
    part('box', [0, 0, -0.085], [0.24, 0.04, 0.02], SANDSTONE),
    part('box', [-0.115, 0, 0], [0.02, 0.04, 0.17], SANDSTONE),
    part('box', [0.115, 0, 0], [0.02, 0.04, 0.17], SANDSTONE),
    part('box', [-0.07, 0, 0.085], [0.09, 0.04, 0.02], SANDSTONE),
    part('box', [0.07, 0, 0.085], [0.09, 0.04, 0.02], SANDSTONE),
    ...[
      [-0.05, -0.03],
      [0.05, -0.03],
      [0, 0.03],
    ].map(([x, z]) => part('cone', [x!, 0, z!], [0.07, 0.08, 0.07], CANVAS)),
  ],
  // A chapel under a great dome on its drum, a lantern on top.
  MichelangelosChapel: [
    part('box', [0, 0, 0.02], [0.18, 0.07, 0.14], MARBLE),
    part('cylinder', [0, 0.07, 0.01], [0.1, 0.04, 0.1], MARBLE),
    part('dome', [0, 0.11, 0.01], [0.1, 0.06, 0.1], LEAD),
    part('cylinder', [0, 0.165, 0.01], [0.018, 0.025, 0.018], MARBLE),
    part('cone', [0, 0.19, 0.01], [0.022, 0.02, 0.022], LEAD),
  ],
  // An observatory: a round tower, its dome slit open to the sky.
  CopernicusObservatory: [
    part('box', [-0.04, 0, 0.02], [0.12, 0.06, 0.12], STONE),
    part('cylinder', [0.04, 0, -0.02], [0.09, 0.13, 0.09], STONE),
    part('dome', [0.04, 0.13, -0.02], [0.095, 0.048, 0.095], SLATE),
    part('box', [0.04, 0.135, -0.02], [0.012, 0.042, 0.09], GLASS),
  ],
  // The Globe: a round theatre of timber and white walls, its yard open.
  ShakespearesTheatre: [
    part('cylinder', [0, 0, 0], [0.18, 0.07, 0.18], WHITE),
    part('cylinder', [0, 0.07, 0], [0.19, 0.012, 0.19], CANVAS),
    part('cylinder', [0, 0.071, 0], [0.11, 0.012, 0.11], GREEN),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((index) => {
      const angle = (index / 8) * Math.PI * 2;

      return part(
        'box',
        [Math.sin(angle) * 0.089, 0, Math.cos(angle) * 0.089],
        [0.01, 0.07, 0.01],
        TIMBER,
        angle
      );
    }),
  ],
  // A workshop under a tiled roof, a great wheel at its side, facing out.
  LeonardosWorkshop: [
    part('box', [-0.03, 0, 0], [0.15, 0.06, 0.12], SANDSTONE),
    part('gable', [-0.03, 0.06, 0], [0.13, 0.04, 0.16], TILE),
    part(
      'cylinder',
      [0.085, 0.05, 0.02],
      [0.09, 0.012, 0.09],
      TIMBER,
      0,
      Math.PI / 2
    ),
    part(
      'cylinder',
      [0.085, 0.05, 0.02],
      [0.016, 0.03, 0.016],
      TIMBER,
      0,
      Math.PI / 2
    ),
  ],
  // A cathedral: its nave under a steep roof, a tall spire at its front.
  JsBachsCathedral: [
    part('box', [0, 0, -0.03], [0.1, 0.08, 0.14], STONE),
    part('gable', [0, 0.08, -0.03], [0.11, 0.06, 0.14], SLATE),
    part('box', [0, 0, 0.065], [0.06, 0.13, 0.06], STONE),
    part('pyramid', [0, 0.13, 0.065], [0.06, 0.12, 0.06], SLATE),
  ],
  // A college round three sides of a court, a clock tower at its middle.
  IsaacNewtonsCollege: [
    part('box', [0, 0, -0.07], [0.24, 0.06, 0.05], SANDSTONE),
    part('box', [-0.1, 0, 0.02], [0.04, 0.06, 0.14], SANDSTONE),
    part('box', [0.1, 0, 0.02], [0.04, 0.06, 0.14], SANDSTONE),
    part('box', [0, 0, -0.07], [0.04, 0.13, 0.05], SANDSTONE),
    part('box', [0, 0.1, -0.044], [0.025, 0.025, 0.002], WHITE),
    part('pyramid', [0, 0.13, -0.07], [0.05, 0.04, 0.05], LEAD),
  ],
  // An exchange: a broad hall behind a portico, a flat roof.
  AdamSmithsTradingCompany: [
    part('box', [0, 0, -0.025], [0.22, 0.08, 0.12], MARBLE),
    part('box', [0, 0.08, -0.025], [0.23, 0.012, 0.13], STONE),
    ...columns(6, [0, 0, 0.055], 0.036, 0.08, MARBLE),
    part('gable', [0, 0.08, 0.055], [0.04, 0.03, 0.22], MARBLE, Math.PI / 2),
  ],
  // Liberty: a green robed figure on a pedestal, her torch raised.
  StatueOfLiberty: [
    part('box', [0, 0, 0], [0.12, 0.03, 0.12], STONE),
    part('obelisk', [0, 0.03, 0], [0.07, 0.07, 0.07], STONE),
    part('obelisk', [0, 0.1, 0], [0.045, 0.09, 0.045], COPPER),
    part('sphere', [0, 0.188, 0], [0.026, 0.028, 0.026], COPPER),
    part('cylinder', [0.016, 0.17, 0], [0.01, 0.06, 0.01], COPPER),
    part('sphere', [0.016, 0.228, 0], [0.016, 0.022, 0.016], GOLD),
  ],
  // A tapering tower of iron, its legs spread at its foot.
  EiffelTower: [
    ...[
      [-0.05, -0.05],
      [0.05, -0.05],
      [-0.05, 0.05],
      [0.05, 0.05],
    ].map(([x, z]) =>
      part(
        'obelisk',
        [x!, 0, z!],
        [0.035, 0.06, 0.035],
        BRONZE,
        Math.atan2(x!, z!)
      )
    ),
    part('box', [0, 0.06, 0], [0.15, 0.01, 0.15], BRONZE),
    part('obelisk', [0, 0.07, 0], [0.09, 0.1, 0.09], BRONZE),
    part('box', [0, 0.17, 0], [0.06, 0.008, 0.06], BRONZE),
    part('obelisk', [0, 0.178, 0], [0.05, 0.1, 0.05], BRONZE),
    part('pyramid', [0, 0.278, 0], [0.03, 0.02, 0.03], BRONZE),
  ],
  // A hall of assembly under a dome, columns at its door, its banner flying.
  WomensSuffrage: [
    part('box', [0, 0, -0.02], [0.2, 0.07, 0.12], WHITE),
    part('dome', [0, 0.07, -0.02], [0.08, 0.045, 0.08], COPPER),
    ...columns(4, [0, 0, 0.05], 0.04, 0.07, WHITE),
    part('box', [0, 0.07, 0.05], [0.16, 0.01, 0.025], WHITE),
    part('cylinder', [0.08, 0.08, -0.06], [0.005, 0.08, 0.005], STEEL),
    part('box', [0.098, 0.135, -0.06], [0.035, 0.022, 0.003], '#7a3f8c'),
  ],
  // A dam of concrete, curved across a valley, its lake behind it.
  HooverDam: [
    part('box', [0, 0, -0.06], [0.24, 0.09, 0.08], WATER),
    part('wedge', [0, 0, 0.02], [0.24, 0.11, 0.08], CONCRETE, Math.PI),
    part('box', [0, 0.11, -0.015], [0.24, 0.008, 0.012], CONCRETE),
    part('box', [-0.1, 0.11, -0.015], [0.03, 0.04, 0.03], CONCRETE),
    part('box', [0.1, 0.11, -0.015], [0.03, 0.04, 0.03], CONCRETE),
  ],
  // A reactor: a domed containment, a cooling tower beside it.
  ManhattanProject: [
    part('cylinder', [-0.04, 0, 0.02], [0.1, 0.07, 0.1], CONCRETE),
    part('dome', [-0.04, 0.07, 0.02], [0.1, 0.05, 0.1], CONCRETE),
    part('cylinder', [0.07, 0, -0.03], [0.1, 0.03, 0.1], CONCRETE),
    part('cylinder', [0.07, 0.03, -0.03], [0.075, 0.07, 0.075], CONCRETE),
    part('cylinder', [0.07, 0.1, -0.03], [0.085, 0.03, 0.085], CONCRETE),
  ],
  // A slab of a tower, glass on its faces, before a low hall.
  UnitedNations: [
    part('box', [0, 0, 0.05], [0.2, 0.03, 0.06], CONCRETE),
    part('box', [0, 0, -0.04], [0.14, 0.27, 0.05], GLASS),
    part('box', [-0.071, 0, -0.04], [0.004, 0.27, 0.052], WHITE),
    part('box', [0.071, 0, -0.04], [0.004, 0.27, 0.052], WHITE),
  ],
  // A rocket on its pad, its gantry beside it.
  ApolloProgram: [
    part('box', [0, 0, 0], [0.2, 0.01, 0.16], CONCRETE),
    part('cylinder', [0.02, 0.01, 0], [0.045, 0.2, 0.045], WHITE),
    part('cone', [0.02, 0.21, 0], [0.045, 0.05, 0.045], WHITE),
    part('box', [0.02, 0.11, 0], [0.047, 0.012, 0.047], '#30343a'),
    part('box', [-0.055, 0.01, 0], [0.04, 0.23, 0.04], RED),
    part('box', [-0.025, 0.17, 0], [0.03, 0.008, 0.01], RED),
  ],
  // A great dish on its mount, turned up to the sky and towards the square's middle.
  SetiProgram: [
    part('box', [0, 0, 0], [0.08, 0.03, 0.08], CONCRETE),
    part('cylinder', [0, 0.03, 0], [0.025, 0.07, 0.025], STEEL),
    part('cylinder', [0, 0.1, 0], [0.2, 0.012, 0.2], WHITE, 0, 0.7),
    part('cylinder', [0, 0.1, 0], [0.005, 0.07, 0.005], STEEL, 0, 0.7),
  ],
  // A hospital: a white block, its red cross on the roof, a glass dome over its laboratory.
  CureForCancer: [
    part('box', [0, 0, 0], [0.22, 0.09, 0.15], WHITE),
    part('box', [0.04, 0.09, 0], [0.07, 0.003, 0.022], RED),
    part('box', [0.04, 0.09, 0], [0.022, 0.003, 0.07], RED),
    part('dome', [-0.06, 0.09, 0], [0.07, 0.04, 0.07], GLASS),
  ],
};

/** The look for a Wonder the table doesn't know, or doesn't draw yet: a stepped platform, an obelisk on it. */
export const WONDER_FALLBACK: readonly WonderPart[] = [
  part('box', [0, 0, 0], [0.224, 0.008, 0.164], STONE),
  part('box', [0, 0.008, 0], [0.188, 0.008, 0.128], STONE),
  part('obelisk', [0, 0.016, 0], [0.064, 0.24, 0.064], STONE),
  part('pyramid', [0, 0.256, 0], [0.0384, 0.035, 0.0384], STONE),
];

/** A Wonder's look: the table's, or the plain one for a Wonder it doesn't know. */
export const wonderLookOf = (wonder: string): readonly WonderPart[] =>
  Object.prototype.hasOwnProperty.call(WONDER_LOOKS, wonder)
    ? WONDER_LOOKS[wonder]!
    : WONDER_FALLBACK;
