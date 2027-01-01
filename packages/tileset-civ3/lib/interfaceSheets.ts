// The sheets the extractor doesn't cut: the city screen's people, icons and buildings, and the edge of what a player has
//  seen. Each is laid out as the extractor's own (`extract-data.json`), named as the pack keeps them, and optional.

import {
  FileDefinition,
  Sprite,
} from '@civ-clone/civ3-asset-extractor/extractSprites';
import { Kept } from './names';

const ERAS = ['ancient', 'renaissance', 'industrial', 'modern'],
  MOODS = ['content', 'happy', 'angry', 'unhappy'],
  // The ten in a mood's row: a man of each culture, then a woman. Nothing in the game's files says whose each column is:
  //  the men's are plain to see, and the women's are taken to be in the same order. Europe's keep the names of a face with
  //  no culture, which any other falls back to.
  CULTURES = ['american', null, 'mediterranean', 'middle-eastern', 'asian'],
  // The specialists' rows have a column for each era: the men's, then from the sixth the women's, as the moods' have.
  SPECIALISTS = [
    'entertainer',
    'scientist',
    'tax-collector',
    'policeman',
    'civil-engineer',
  ],
  WOMEN = 5,
  row = (names: { [column: number]: string }): (string | null)[] =>
    Array.from({ length: 10 }, (_, column) => names[column] ?? null),
  ICON = { width: 30, step: 31, kept: 24 };

// The citizens' faces on a sheet of `sheet`'s size, with a row for each of `specialists` under the moods'.
const people = (
  sheet: [width: number, height: number],
  specialists: string[]
): FileDefinition['grids'][number] => ({
  path: 'people/',
  sheet,
  width: 50,
  height: 50,
  columns: 10,
  names: [
    ...ERAS.flatMap((era) =>
      MOODS.flatMap((mood) =>
        ['male', 'female'].flatMap((sex) =>
          CULTURES.map((culture) =>
            [era, culture, `${mood}-${sex}`]
              .filter((part) => part !== null)
              .join('/')
          )
        )
      )
    ),
    ...specialists.flatMap((specialist) =>
      row(
        Object.fromEntries(
          ERAS.flatMap((era, column) => [
            [column, `${era}/${specialist}`],
            [column + WOMEN, `${era}/${specialist}-female`],
          ])
        )
      )
    ),
  ],
});

/** Each picture on the sheet of buildings, top to bottom, as the game's own list numbers them (`PediaIcons.txt`). */
export const buildingPictures: readonly string[] = [
  'palace',
  'barracks',
  'granary',
  'temple',
  'marketplace',
  'library',
  'courthouse',
  'city-walls',
  'aqueduct',
  'bank',
  'cathedral',
  'university',
  'colosseum',
  'factory',
  'manufacturing-plant',
  'recycling-center',
  'coal-plant',
  'hydro-plant',
  'nuclear-plant',
  'hospital',
  'research-lab',
  'mass-transit',
  'sam-missile-battery',
  'coastal-fortress',
  'solar-plant',
  'harbour',
  'offshore-platform',
  'airport',
  'police-station',
  'wealth',
  'pyramids',
  'hanging-gardens',
  'colossus',
  'lighthouse',
  'great-library',
  'oracle',
  'great-wall',
  'sun-tzu',
  'sistine-chapel',
  'magellan',
  'copernicus',
  'shakespeare',
  'leonardo',
  'bach',
  'newton',
  'adam-smith',
  'universal-suffrage',
  'hoover-dam',
  'theory-of-evolution',
  'united-nations',
  'manhattan-project',
  'cure-for-cancer',
  'longevity',
  'seti-program',
  'heroic-epic',
  'iron-works',
  'forbidden-palace',
  'military-academy',
  'pentagon',
  'wall-street',
  'apollo-program',
  'missile-defence',
  'intelligence-agency',
  'battlefield-medicine',
  'thrusters',
  'engine',
  'docking-bay',
  'cockpit',
  'fuel-cells',
  'life-support',
  'stasis-chamber',
  'storage',
  'party-lounge',
  'casing',
  'internet',
  'civil-defence',
  'stock-exchange',
  'commercial-dock',
  'temple-of-artemis',
  'statue-of-zeus',
  'mausoleum',
  'knights-templar',
];

export const interfaceSheets: { [file: string]: FileDefinition } = {
  'Art/SmallHeads/popHeads.pcx': {
    optional: true,
    grids: [
      // Conquests' sheet, and the original game's and Play the World's, whose specialists are the first three.
      people([500, 1050], SPECIALISTS),
      people([500, 1000], SPECIALISTS.slice(0, 3)),
    ],
  },
  'Art/city screen/CityIcons.pcx': {
    optional: true,
    grids: [
      {
        path: 'icons/',
        y: 1,
        width: ICON.width,
        height: ICON.width,
        stepX: ICON.step,
        columns: 25,
        names: [
          'luxury',
          'science',
          // Commerce, as the game shows it, and the treasury's chest for what's kept of it.
          'commerce',
          null,
          'shield',
          null,
          'food',
          ...Array.from({ length: 4 }, () => null),
          'pollution',
          ...Array.from({ length: 12 }, () => null),
          'gold',
        ],
      },
    ],
  },
  'Art/city screen/buildings-small.pcx': {
    optional: true,
    grids: [
      {
        path: 'buildings/',
        x: 33,
        y: 33,
        width: 32,
        height: 32,
        stepY: 33,
        columns: 1,
        names: [...buildingPictures],
      },
    ],
  },
  'Art/Terrain/FogOfWar.pcx': {
    optional: true,
    grids: [
      {
        path: 'fog/',
        width: 128,
        height: 64,
        columns: 9,
        names: { scheme: 'corners', terrains: ['unseen', 'known', 'seen'] },
      },
    ],
  },
};

/**
 * What the edge beside an unseen tile each way is cut from, and what covers an unseen tile: its corners, north, west,
 *  east and south, where 0 is black and 2 is clear.
 */
const fogTowards: { [digits: string]: string } = {
  '0000': 'unseen',
  '0222': 'n',
  '0202': 'ne',
  '2202': 'e',
  '2200': 'se',
  '2220': 's',
  '2020': 'sw',
  '2022': 'w',
  '0022': 'nw',
};

/** What the pack keeps a picture from `interfaceSheets` as, or null for one of the extractor's own. */
export const interfaceKeptAs = ({
  name,
}: Pick<Sprite, 'name'>): Kept[] | null => {
  const [, kind, rest] =
    /^(people|icons|buildings|fog)\/(.+)$/.exec(name) ?? [];

  if (kind === undefined || name.startsWith('icons/units/')) {
    return null;
  }

  if (kind === 'fog') {
    const direction = fogTowards[rest!];

    return direction === undefined ? [] : [{ name: `map/fog/${direction}` }];
  }

  // The icons without the room round them, so that they aren't shown smaller for it.
  return kind === 'icons'
    ? [
        {
          name,
          width: ICON.kept,
          height: ICON.kept,
          x: (ICON.kept - ICON.width) / 2,
          y: (ICON.kept - ICON.width) / 2,
        },
      ]
    : [{ name }];
};

/** `sprite`, a mask from white for clear to black, as black that much see-through. */
export const shade = (sprite: Sprite): Sprite => {
  const data = new Uint8ClampedArray(sprite.data.length);

  for (let at = 0; at < data.length; at += 4) {
    data[at + 3] = sprite.data[at + 3] === 0 ? 0 : 255 - sprite.data[at]!;
  }

  return { ...sprite, data };
};
