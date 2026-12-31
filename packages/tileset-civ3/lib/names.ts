// What this pack calls each picture the extractor cuts, and where it goes on the canvas it's kept on. The extractor names
//  them by the sheets they're from; the map finds them by terrain, unit and size (`civ3.json`).

import { Sprite } from '@civ-clone/civ3-asset-extractor/extractSprites';

/** A picture's name in the pack, and the size it's kept at, in px, with the picture `x`, `y` into it. */
export type Kept = {
  name: string;
  width?: number;
  height?: number;
  x?: number;
  y?: number;
};

/** How many ways most units face, as their pictures have a row for each, and the row that's kept: south-east. */
export const NUMBER_OF_DIRECTIONS = 8,
  facing = 2;

export const TILE = { width: 128, height: 64 };

// Terrain that stands up is kept on one size of canvas, its foot at the foot of the tile.
const TALL = 88,
  /** The canvas a unit is kept on, and where the middle of its tile is on that. */
  UNIT = { width: 128, height: 96, x: 64, y: 72 };

const standing = (name: string, height: number): Kept => ({
    name,
    width: TILE.width,
    height: TALL,
    y: TALL - height,
  }),
  // One on a canvas a tile high and half as much again above and below, for the tile's part of it.
  tower = (name: string): Kept => ({ name, ...TILE, y: -TILE.height / 2 }),
  // The pictures of a terrain that doesn't join, large, small and pines, in one list from 1.
  scattered: [RegExp, string, { [kind: string]: number }][] = [
    [
      /^terrain\/forest\/grassland\/(large|small|pines)-(\d+)$/,
      'forest',
      { large: 1, small: 9, pines: 19 },
    ],
    [
      /^terrain\/jungle\/(large|small)-(\d+)$/,
      'jungle',
      { large: 1, small: 9 },
    ],
    [/^terrain\/marsh\/(large|small)-(\d+)$/, 'marsh', { large: 1, small: 9 }],
  ],
  // One of several pictures that the map draws only one of.
  single: { [name: string]: string | Kept[] } = {
    'improvements/mine': 'improvements/mine',
    'improvements/pollution/0': 'improvements/pollution',
    'improvements/irrigation/grassland/isolated': 'improvements/irrigation',
    'improvements/fortress/0': 'improvements/fortress',
    // It looks different in each age of the player it's of, the first of them the one any other age has.
    'improvements/colony/0': 'improvements/colony',
    'improvements/colony/1': 'improvements/colony-medieval',
    'improvements/colony/2': 'improvements/colony-industrial',
    'improvements/colony/3': 'improvements/colony-modern',
    'improvements/barbarian-camp': 'improvements/barbariancamp',
    'map/hut/0': 'map/hut',
    // The stone that marks grassland which gives a shield.
    'terrain/details/3': 'resources/shield',
    // Behind which a fortified unit stands.
    'improvements/barricade/0': [
      { name: 'map/fortify' },
      { name: 'improvements/barricade' },
    ],
    'improvements/airfield/modern': 'improvements/airfield',
    // On twice a tile's height, which neither fills.
    'improvements/outpost/0': [tower('improvements/outpost')],
    'improvements/radar-tower': [tower('improvements/radartower')],
  },
  sizes = ['town', 'city', 'metropolis'],
  // Each kind of ground's whole tile, for one that's drawn on its own: a picture with it at every corner.
  whole: { [picture: string]: string } = {
    'desert-plains-coast/0000': 'desert',
    'grassland-grassland-coast/0000': 'grassland',
    'plains-grassland-coast/0000': 'plains',
    'tundra-grassland-coast/0000': 'tundra',
    'sea-sea-sea/0000': 'sea',
  };

/** What the pack keeps `name`, a picture of `width` × `height`, as: nothing for one the map doesn't draw. */
export const keptAs = ({
  name,
  width,
  height,
}: Pick<Sprite, 'name' | 'width' | 'height'>): Kept[] => {
  const corners = name.match(/^terrain\/corners\/(.+)$/);

  if (corners !== null) {
    const ground = whole[corners[1]!];

    return [
      { name },
      ...(ground === undefined ? [] : [{ name: `terrain/ground/${ground}` }]),
    ];
  }

  const heights = name.match(
    /^terrain\/(hills|mountains|volcanos)\/plain\/(.+)$/
  );

  if (heights !== null) {
    const terrain = heights[1] === 'volcanos' ? 'volcano' : heights[1]!;

    return [standing(`terrain/${terrain}/${heights[2]}`, height)];
  }

  for (const [pattern, terrain, first] of scattered) {
    const found = name.match(pattern);

    if (found !== null) {
      return [
        standing(
          `terrain/${terrain}/${first[found[1]!]! + Number(found[2])}`,
          height
        ),
      ];
    }
  }

  const river = name.match(/^terrain\/rivers\/(source|mouth)\/(.+)$/);

  if (river !== null) {
    return river[1] === 'source'
      ? [{ name: `terrain/river/${river[2]}` }]
      : river[2]!.includes('-') || river[2] === 'isolated'
      ? []
      : [{ name: `terrain/river-mouth/${river[2]}` }];
  }

  const plain = name.match(/^terrain\/flood-plains\/(.+)$/);

  if (plain !== null) {
    return [
      { name: `terrain/flood-plain/${plain[1]}` },
      // The sheet has none for a flood plain on its own.
      ...(plain[1] === 'ne-se-sw-nw'
        ? [{ name: 'terrain/flood-plain/isolated' }]
        : []),
    ];
  }

  if (/^improvements\/(road|railroad)\/(?!extra-)/.test(name)) {
    return [{ name }];
  }

  if (name.startsWith('resources/')) {
    return [
      {
        name,
        ...TILE,
        x: Math.round((TILE.width - width) / 2),
        y: Math.round((TILE.height - height) / 2),
      },
    ];
  }

  const city = name.match(/^cities\/(.+)\/(.+)\/(.+)$/);

  if (city !== null) {
    const [, style, era, kind] = city,
      size = sizes.indexOf(kind!),
      at = `city/${style}/${era}/`;

    // Walls show on a town alone: a city or a metropolis that has them looks no different.
    return kind === 'walled'
      ? [{ name: `${at}walled-0` }]
      : [
          { name: `${at}${size}` },
          ...(size > 0 ? [{ name: `${at}walled-${size}` }] : []),
        ];
  }

  const kept = single[name] ?? [];

  return typeof kept === 'string' ? [{ name: kept }] : kept;
};

/**
 * Where a unit's picture, `width` × `height` and `offset` from the middle of its tile, goes on the canvas a unit is kept
 *  on: moved the least it can be where it would be cut off.
 */
export const unitKeptAs = (
  unit: string,
  { width, height }: { width: number; height: number },
  offset: { x: number; y: number }
): Kept => {
  const within = (at: number, size: number, room: number): number =>
    Math.min(Math.max(at, Math.min(0, room - size)), Math.max(0, room - size));

  return {
    name: `units/${unit}`,
    width: UNIT.width,
    height: UNIT.height,
    x: within(UNIT.x + offset.x, width, UNIT.width),
    y: within(UNIT.y + offset.y, height, UNIT.height),
  };
};
