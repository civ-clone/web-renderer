// The debug page's made-up cities and units (docs/3d-renderer-plan.md 1.1b, 1.3, 2.1): a few civilizations' cities on
//  its land, stacks of units of every era about them, and ships at sea, some fortified, veterans or hurt, for the 3D
//  map's markers to be seen without a game. Seeded, as the world is. Units' types are the engine's names for them. Or
//  every unit type, or every special, laid out to be seen side by side.

import { Tile } from '@civ-clone/ui-protocol/types';
import { specialTable } from '@civ-clone/ui-models-builtin/specials';
import type { NaturalWonderLook } from '@civ-clone/ui-models-builtin/naturalWonders';
import { unitTable } from '@civ-clone/ui-models-builtin/units';

// A veteran, as the engine sends it: a `Promotion` by its class chain, which is what the marker reads.
const veteranImprovement = {
  _: 'Veteran',
  __: ['Veteran', 'Promotion', 'UnitImprovement', 'DataObject'],
};

// Civ1's colours for a few civilizations, as the engine sends them (`colors`), and some of their cities' names.
const civilizations = [
  {
    colours: ['#ffffff', '#555555'],
    names: ['Roma', 'Caesarea', 'Neapolis', 'Ravenna', 'Antium', 'Capua'],
  },
  {
    colours: ['#dc3d3d', '#ffffff'],
    names: ['Babylon', 'Ur', 'Nineveh', 'Lagash', 'Nippur', 'Akkad'],
  },
  {
    colours: ['#3d64dc', '#ffffff'],
    names: ['Berlin', 'Leipzig', 'Hamburg', 'Bremen', 'Frankfurt', 'Bonn'],
  },
  {
    colours: ['#e0d33a', '#3a3a3a'],
    names: ['Athens', 'Sparta', 'Corinth', 'Delphi', 'Argos', 'Thebes'],
  },
];

/** The land and air units the page puts on land, and the ships it puts at sea, by the engine's names. */
export const landTypes = [
    'Settlers',
    'Warrior',
    'Spearman',
    'Archer',
    'Swordman',
    'Horseman',
    'Chariot',
    'Elephant',
    'Catapult',
    'Knight',
    'Pikeman',
    'Crusader',
    'Musketman',
    'Cannon',
    'Caravan',
    'Rifleman',
    'Cavalry',
    'Artillery',
    'Engineer',
    'Tank',
    'MechanizedInfantry',
    'Fighter',
    'Bomber',
    'Helicopter',
  ],
  seaTypes = [
    'Trireme',
    'Sail',
    'Frigate',
    'Galleon',
    'Ironclad',
    'Transport',
    'Destroyer',
    'Cruiser',
    'Battleship',
    'Carrier',
    'Submarine',
  ];

// The kinds the engine says these are of, as the 3D map draws a type it doesn't know by them.
const kindsOf = (type: string): string[] =>
  unitTable[type]?.shape === 'ship'
    ? ['Naval', 'Unit']
    : ['aircraft', 'helicopter', 'missile'].includes(
        unitTable[type]?.shape ?? ''
      )
    ? ['Air', 'Unit']
    : ['Land', 'Unit'];

// A square's own fraction from 0 to 1, from its co-ordinates, the seed and what it's for.
const chance = (x: number, y: number, seed: number, salt: number): number => {
  let h =
    (Math.imul(x, 374761393) +
      Math.imul(y, 668265263) +
      Math.imul(seed, 2246822519) +
      Math.imul(salt, 3266489917)) |
    0;

  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;

  return (h >>> 0) / 4294967296;
};

// The specials the page puts on each terrain, Civ1's first and a Civ2 one some of the time.
const specials: { [terrain: string]: [string, string] } = {
  Arctic: ['Seal', 'Ivory'],
  Desert: ['Oasis', 'Oil'],
  Forest: ['Game', 'Silk'],
  Glacier: ['Ivory', 'Oil'],
  Grassland: ['Shield', 'Shield'],
  Hills: ['Coal', 'Wine'],
  Jungle: ['Gems', 'Fruit'],
  Mountains: ['Gold', 'Iron'],
  Ocean: ['Fish', 'Whales'],
  Plains: ['Horse', 'Wheat'],
  River: ['Shield', 'Shield'],
  Swamp: ['Peat', 'Spice'],
  Tundra: ['Game', 'Furs'],
};

/**
 * Lays roads, railroads, fields, mines, pollution and the odd fortress and airbase round `tiles`' cities, and specials
 *  and huts about the world, from `seed`, on squares that have been seen, so what's laid on the land can be seen.
 */
export const improve = (tiles: Tile[], seed: number): void => {
  const width = Math.max(0, ...tiles.map(({ x }) => x)) + 1,
    cities = tiles.filter(({ city }) => Boolean(city)),
    // How many squares from the nearest city, round the world's east-west seam.
    fromCity = ({ x, y }: Tile): number =>
      Math.min(
        Infinity,
        ...cities.map((city) => {
          const across = Math.abs(city.x - x);

          return Math.max(
            Math.min(across, width - across),
            Math.abs(city.y - y)
          );
        })
      );

  tiles.forEach((tile) => {
    const { x, y } = tile,
      terrain = tile.terrain._;

    if (terrain === 'Unknown') {
      return;
    }

    const pair = specials[terrain];

    if (pair !== undefined && chance(x, y, seed, 80) < 0.07) {
      tile.terrain = {
        ...tile.terrain,
        features: [
          {
            _: chance(x, y, seed, 81) < 0.3 ? pair[1] : pair[0],
            __: [],
            id: `Feature-${x}-${y}`,
          },
        ],
      };
    }

    if (!tile.isLand) {
      return;
    }

    const near = fromCity(tile),
      improvements: string[] = [];

    // Roads on and round its cities, and some on out, which the big ones' houses line (`SuburbPlan#far`).
    if (
      near === 0 ||
      (near === 1 && chance(x, y, seed, 82) < 0.7) ||
      (near === 2 && chance(x, y, seed, 82) < 0.4)
    ) {
      improvements.push('Road');

      if (chance(x, y, seed, 83) < 0.35) {
        improvements.push('Railroad');
      }
    }

    if (near <= 2 && near > 0) {
      if (
        ['Grassland', 'Plains', 'Desert', 'River'].includes(terrain) &&
        chance(x, y, seed, 84) < 0.5
      ) {
        improvements.push(
          chance(x, y, seed, 85) < 0.3 ? 'Farmland' : 'Irrigation'
        );
      } else if (
        ['Hills', 'Mountains'].includes(terrain) &&
        chance(x, y, seed, 86) < 0.5
      ) {
        improvements.push('Mine');
      }

      if (chance(x, y, seed, 87) < 0.05) {
        improvements.push('Pollution');
      }
    }

    if (near > 2 && chance(x, y, seed, 88) < 0.006) {
      improvements.push(chance(x, y, seed, 89) < 0.5 ? 'Fortress' : 'Airbase');
    }

    tile.improvements = improvements.map((name) => ({
      _: name,
      __: [],
      id: `${name}-${x}-${y}`,
    })) as Tile['improvements'];

    if (
      !tile.city &&
      (tile.units ?? []).length === 0 &&
      chance(x, y, seed, 90) < 0.012
    ) {
      tile.goodyHut = { _: 'GoodyHut', __: [], id: `GoodyHut-${x}-${y}` };
    }
  });
};

// The civilizations' players, as the client gets them: only what the 3D map reads.
const playersOf = () =>
  civilizations.map(({ colours }, index) => ({
    _: 'Player',
    __: ['Player'],
    id: `Player-${index}`,
    civilization: {
      _: 'Civilization',
      __: ['Civilization'],
      id: `Civilization-${index}`,
      attributes: [
        {
          _: 'Attribute',
          __: [],
          id: `colors-${index}`,
          name: 'colors',
          value: colours,
        },
      ],
    },
  }));

/**
 * Puts cities and units on some of `tiles`' land, and ships on some of its sea, from `seed`: only on squares that have
 *  been seen.
 */
export const populate = (tiles: Tile[], seed: number): void => {
  const players = playersOf(),
    named = civilizations.map(() => 0);

  tiles.forEach((tile) => {
    const { x, y } = tile;

    // A ship now and then at sea.
    if (!tile.isLand) {
      // Squares never seen are neither land nor sea.
      if (tile.terrain._ !== 'Unknown' && chance(x, y, seed, 40) < 0.012) {
        const player =
            players[Math.floor(chance(x, y, seed, 1) * players.length)]!,
          type =
            seaTypes[Math.floor(chance(x, y, seed, 41) * seaTypes.length)]!;

        tile.units = [
          {
            _: type,
            __: kindsOf(type),
            id: `Unit-${x}-${y}-0`,
            player,
            defence: { value: 1 },
            busy: null,
            improvements: [],
            tile,
          } as unknown as Tile['units'][number],
        ];
      }

      return;
    }

    const owner = Math.floor(chance(x, y, seed, 1) * players.length),
      player = players[owner]!,
      names = civilizations[owner]!.names;

    if (chance(x, y, seed, 2) < 0.025 && (named[owner] ?? 0) < names.length) {
      const name = names[named[owner]!]!;

      named[owner] = (named[owner] ?? 0) + 1;
      tile.city = {
        _: 'City',
        id: `City-${x}-${y}`,
        name,
        player,
        growth: { size: 1 + Math.floor(chance(x, y, seed, 3) * 12) },
        walled: chance(x, y, seed, 4) < 0.4,
        civilDisorderDeclared: chance(x, y, seed, 5) < 0.1,
        tile,
      } as unknown as Tile['city'];
    }

    // Now and then, the rubble of a city destroyed there, as far broken down as chance has it.
    if (!tile.city && chance(x, y, seed, 91) < 0.006) {
      tile.rubble = {
        player: player as unknown as NonNullable<Tile['rubble']>['player'],
        broken: chance(x, y, seed, 92),
      };
    }

    const count =
      chance(x, y, seed, 6) < (tile.city ? 0.8 : 0.05)
        ? 1 + Math.floor(chance(x, y, seed, 7) * 4)
        : 0;

    tile.units = Array.from({ length: count }, (_, index) => {
      const type =
          landTypes[
            Math.floor(chance(x, y, seed, 10 + index) * landTypes.length)
          ]!,
        fortified = chance(x, y, seed, 30 + index) < 0.3,
        veteran = chance(x, y, seed, 50 + index) < 0.3,
        hurt = chance(x, y, seed, 60 + index) < 0.25;

      return {
        _: type,
        __: kindsOf(type),
        id: `Unit-${x}-${y}-${index}`,
        player,
        defence: { value: 1 + Math.floor(chance(x, y, seed, 20 + index) * 3) },
        busy: fortified ? { _: 'Fortified' } : null,
        improvements: [
          ...(fortified ? [{ _: 'Fortified' }] : []),
          ...(veteran ? [veteranImprovement] : []),
        ],
        hitPoints: hurt
          ? {
              current: 1 + Math.floor(chance(x, y, seed, 70 + index) * 9),
              max: 10,
            }
          : null,
        tile,
      } as unknown as Tile['units'][number];
    });
  });

  improve(tiles, seed);
};

/**
 * The page's gallery (`?gallery=1`): every unit type the built-in set names, one to a square, the nearest squares to
 *  (`x`, `y`) first, ships at sea and the rest on land, in each civilization's colours in turn, some fortified, veterans
 *  or hurt. No cities.
 */
export const gallery = (tiles: Tile[], x: number, y: number): void => {
  const players = playersOf(),
    nearest = (water: boolean): Tile[] =>
      tiles
        // Squares never seen are neither.
        .filter((tile) =>
          water ? !tile.isLand && tile.terrain._ !== 'Unknown' : tile.isLand
        )
        .sort(
          (a, b) =>
            Math.abs(a.x - x) +
              Math.abs(a.y - y) -
              (Math.abs(b.x - x) + Math.abs(b.y - y)) ||
            a.y - b.y ||
            a.x - b.x
        ),
    land = nearest(false),
    sea = nearest(true),
    types = Object.keys(unitTable),
    ships = types.filter((type) => unitTable[type]!.shape === 'ship'),
    others = types.filter((type) => unitTable[type]!.shape !== 'ship');

  tiles.forEach((tile) => {
    tile.city = null;
    tile.units = [];
  });

  [
    [others, land],
    [ships, sea],
  ].forEach(([names, squares]) =>
    (names as string[]).forEach((type, index) => {
      const tile = (squares as Tile[])[index];

      if (tile === undefined) {
        return;
      }

      const fortified = index % 4 === 1 && unitTable[type]!.shape !== 'ship';

      tile.units = [
        {
          _: type,
          __: kindsOf(type),
          id: `Unit-${tile.x}-${tile.y}-0`,
          player: players[index % players.length],
          defence: { value: 1 },
          busy: fortified ? { _: 'Fortified' } : null,
          improvements: [
            ...(fortified ? [{ _: 'Fortified' }] : []),
            ...(index % 3 === 2 ? [veteranImprovement] : []),
          ],
          hitPoints: index % 5 === 3 ? { current: 4, max: 10 } : null,
          tile,
        } as unknown as Tile['units'][number],
      ];
    })
  );
};

// The terrain each special is shown on in the page's specials, where it's found, by its feature's name: one drawn
//  differently on a terrain of its own (`Tundra:Game`) is shown there.
const homes: { readonly [feature: string]: string } = {
  Coal: 'Hills',
  Gold: 'Mountains',
  Gems: 'Jungle',
  Iron: 'Mountains',
  Wheat: 'Plains',
  Spice: 'Swamp',
  Wine: 'Hills',
  Silk: 'Forest',
  Fruit: 'Jungle',
  Horse: 'Plains',
  Buffalo: 'Plains',
  Game: 'Forest',
  Furs: 'Tundra',
  Ivory: 'Glacier',
  Seal: 'Arctic',
  Pheasant: 'Forest',
  Fish: 'Ocean',
  Whales: 'Ocean',
  Oil: 'Desert',
  Oasis: 'Desert',
  Peat: 'Swamp',
  Shield: 'Grassland',
};

/** What the page's specials show, as terrain and feature: every special the built-in set draws, then a cairn. */
export const specialsShown = (): [string, string][] => [
  ...Object.keys(specialTable).map((key): [string, string] => {
    const [terrain, feature] = key.includes(':')
      ? (key.split(':') as [string, string])
      : [homes[key] ?? 'Plains', key];

    return [terrain, feature];
  }),
  // A feature the table doesn't know.
  ['Plains', 'Unobtainium'],
];

/**
 * The natural wonders the page shows (`?naturalWonders=1`), by the feature each is, its look (`naturalWonderLooks` on a
 *  game's page) and the terrain it's shown on: each shape at its own size, the volcano on land and at sea, and the peak
 *  smallest and largest. Named as the realistic set made for civ.one names its models of them, so with that set loaded
 *  (`models=`), its models are drawn in their place.
 */
export const DEBUG_NATURAL_WONDERS: {
  readonly [feature: string]: {
    terrain: string;
    look: NaturalWonderLook;
  };
} = {
  MountFuji: { terrain: 'Mountains', look: { shape: 'peak' } },
  DebugVolcano: { terrain: 'Mountains', look: { shape: 'volcano' } },
  Krakatoa: { terrain: 'Ocean', look: { shape: 'volcano' } },
  Uluru: { terrain: 'Desert', look: { shape: 'rock' } },
  OldFaithful: { terrain: 'Plains', look: { shape: 'geyser' } },
  GreatBarrierReef: { terrain: 'Ocean', look: { shape: 'reef' } },
  MountKailash: { terrain: 'Hills', look: { shape: 'peak', scale: 0.5 } },
  Kilimanjaro: { terrain: 'Grassland', look: { shape: 'peak', scale: 1.5 } },
};

/**
 * The page's natural wonders (`?naturalWonders=1`): each of `DEBUG_NATURAL_WONDERS` laid out as the specials are
 *  (`specialsGallery`), with a unit on each, Warriors on land and a Trireme at sea, to see it stands clear of them.
 */
export const naturalWondersGallery = (
  tiles: Tile[],
  x: number,
  y: number,
  rows: number
): void => {
  const [player] = playersOf();

  specialsGallery(
    tiles,
    x,
    y,
    rows,
    Object.entries(DEBUG_NATURAL_WONDERS).map(
      ([feature, { terrain }]) => [terrain, feature] as const
    )
  );

  tiles
    .filter(({ terrain: { features } }) =>
      features.some(({ _ }) =>
        Object.prototype.hasOwnProperty.call(DEBUG_NATURAL_WONDERS, _)
      )
    )
    .forEach((tile) => {
      const type = tile.isLand ? 'Warriors' : 'Trireme';

      tile.units = [
        {
          _: type,
          __: kindsOf(type),
          id: `Unit-${tile.x}-${tile.y}-0`,
          player,
          defence: { value: 1 },
          busy: null,
          improvements: [],
          hitPoints: null,
          tile,
        } as unknown as Tile['units'][number],
      ];
    });
};

/** How many rows apart the page's specials are on the grid `topologyId`: 4 on the staggered grid, 2 on the rest. */
export const specialsRows = (topologyId: string): number =>
  topologyId === 'staggered-iso' ? 4 : 2;

/**
 * The page's specials (`?specials=1`): each of `specialsShown`, one to a square, every other square across and every
 *  `rows`th row from (`x`, `y`), so each is seen on its own, the nearest first, on its terrain, at sea on the sea and
 *  on land on land, never on squares unseen. No cities or units. On the staggered grid, squares two rows apart touch
 *  at a corner, so `rows` is 4 there (`specialsRows`).
 */
export const specialsGallery = (
  tiles: Tile[],
  x: number,
  y: number,
  rows = 2,
  shown: readonly (readonly [string, string])[] = specialsShown()
): void => {
  const spaced = (tile: Tile): boolean =>
      Math.abs(tile.x - x) % 2 === 0 && Math.abs(tile.y - y) % rows === 0,
    nearest = (water: boolean): Tile[] =>
      tiles
        .filter(
          (tile) =>
            spaced(tile) &&
            (water ? !tile.isLand && tile.terrain._ !== 'Unknown' : tile.isLand)
        )
        .sort(
          (a, b) =>
            Math.abs(a.x - x) +
              Math.abs(a.y - y) -
              (Math.abs(b.x - x) + Math.abs(b.y - y)) ||
            a.y - b.y ||
            a.x - b.x
        ),
    squares = {
      sea: nearest(true),
      land: nearest(false),
    },
    used = { sea: 0, land: 0 };

  tiles.forEach((tile) => {
    tile.city = null;
    tile.units = [];
  });

  shown.forEach(([terrain, feature]) => {
    const where = terrain === 'Ocean' ? 'sea' : 'land',
      tile = squares[where][used[where]++];

    if (tile === undefined) {
      return;
    }

    tile.terrain = {
      ...tile.terrain,
      _: terrain,
      __: [terrain, 'Terrain', 'DataObject'],
      features: [{ _: feature, __: [], id: `Feature-${tile.x}-${tile.y}` }],
    } as Tile['terrain'];
  });
};

/**
 * What the page's improvements show (`?improvements=1`): on each terrain, what's built there, and the ways its road
 *  leaves it, by offset, each to a neighbour given a road too (`along`, or only a road), on its own terrain or
 *  `beside`'s. The road through a fortress's corner goes to the square diagonally below on the square grid; on the
 *  others, where that's a neighbour only every other row, to the square below, a neighbour on every row, at a slant
 *  (through a corner on the staggered grid). Then bridges: on Civ1's River, the neighbours above and below it River
 *  too (`rivers`), so a river runs through it, with a road or a railroad crossing it, a road along it, a fortress and
 *  an airbase on it. Last, Civ2's River, a feature on hills (`river`), falling from mountains above to grassland below,
 *  each with the feature too, white over rapids where it falls steeply, a road across it from plains either side.
 *  And swamps, a road and a railroad out of one every way through more swamp, to cross their pools on causeways.
 */
export const improvementsShown = (
  topologyId = 'square'
): {
  terrain: string;
  improvements: string[];
  roads: [number, number][];
  along?: string[];
  beside?: string;
  river?: boolean;
  rivers?: [dx: number, dy: number, terrain?: string][];
}[] => [
  { terrain: 'Grassland', improvements: ['Fortress'], roads: [] },
  { terrain: 'Hills', improvements: ['Fortress'], roads: [] },
  {
    terrain: 'Plains',
    improvements: ['Fortress', 'Road'],
    roads: [
      [1, 0],
      [-1, 0],
    ],
  },
  {
    terrain: 'Grassland',
    improvements: ['Fortress', 'Road'],
    roads: [topologyId === 'square' ? [1, 1] : [0, 1]],
  },
  { terrain: 'Plains', improvements: ['Airbase'], roads: [] },
  { terrain: 'Grassland', improvements: ['Airbase', 'Road'], roads: [[0, -1]] },
  { terrain: 'Hills', improvements: ['Mine'], roads: [] },
  { terrain: 'Mountains', improvements: ['Mine'], roads: [] },
  { terrain: 'Grassland', improvements: ['Irrigation'], roads: [] },
  { terrain: 'Plains', improvements: ['Irrigation', 'Farmland'], roads: [] },
  ...(
    [
      {
        improvements: ['Road'],
        roads: [
          [1, 0],
          [-1, 0],
        ],
        beside: 'Grassland',
      },
      {
        improvements: ['Road', 'Railroad'],
        roads: [
          [1, 0],
          [-1, 0],
        ],
        along: ['Road', 'Railroad'],
        beside: 'Grassland',
      },
      { improvements: ['Road'], roads: [[0, -1]] },
      {
        improvements: ['Fortress', 'Road'],
        roads: [
          [1, 0],
          [-1, 0],
        ],
        beside: 'Grassland',
      },
      { improvements: ['Airbase'], roads: [] },
    ] as {
      improvements: string[];
      roads: [number, number][];
      along?: string[];
      beside?: string;
    }[]
  ).map((shown) => ({
    ...shown,
    terrain: 'River',
    rivers: [
      [0, -1],
      [0, 1],
    ] as [number, number][],
  })),
  {
    terrain: 'Hills',
    river: true,
    improvements: ['Road'],
    roads: [
      [1, 0],
      [-1, 0],
    ],
    beside: 'Plains',
    rivers: [
      [0, -1, 'Mountains'],
      [0, 1, 'Grassland'],
    ],
  },
  ...[['Road'], ['Road', 'Railroad']].map((improvements) => ({
    terrain: 'Swamp',
    improvements,
    roads: [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as [number, number][],
    along: improvements,
    beside: 'Swamp',
  })),
];

/**
 * The page's improvements (`?improvements=1`): each of `improvementsShown` on a square of its own on land, three
 *  across and three rows apart from (`x`, `y`), so each is seen on its own with room for its roads' neighbours, the
 *  nearest first, never on squares unseen. No cities or units.
 */
export const improvementsGallery = (
  tiles: Tile[],
  x: number,
  y: number,
  topologyId = 'square'
): void => {
  const at = (tx: number, ty: number) =>
      tiles.find((tile) => tile.x === tx && tile.y === ty),
    // Built with `names` on `terrain`, and Civ2's River on it where it's `river`.
    built = (tile: Tile, terrain: string, names: string[], river = false) => {
      tile.terrain = {
        ...tile.terrain,
        _: terrain,
        __: [terrain, 'Terrain', 'DataObject'],
        features: river
          ? [{ _: 'River', __: [], id: `River-${tile.x}-${tile.y}` }]
          : [],
      } as Tile['terrain'];
      tile.improvements = names.map((name) => ({
        _: name,
        __: [],
        id: `${name}-${tile.x}-${tile.y}`,
      })) as Tile['improvements'];
    },
    squares = tiles
      .filter(
        (tile) =>
          tile.isLand &&
          Math.abs(tile.x - x) % 3 === 0 &&
          Math.abs(tile.y - y) % 3 === 0
      )
      .sort(
        (a, b) =>
          Math.abs(a.x - x) +
            Math.abs(a.y - y) -
            (Math.abs(b.x - x) + Math.abs(b.y - y)) ||
          a.y - b.y ||
          a.x - b.x
      );

  tiles.forEach((tile) => {
    tile.city = null;
    tile.units = [];
  });

  improvementsShown(topologyId).forEach(
    (
      {
        terrain,
        improvements,
        roads,
        along = ['Road'],
        beside = terrain,
        river = false,
        rivers = [],
      },
      index
    ) => {
      const tile = squares[index];

      if (tile === undefined) {
        return;
      }

      built(tile, terrain, improvements, river);
      // Civ1's River, or Civ2's on the terrain it says.
      rivers.forEach(([dx, dy, on]) => {
        const neighbour = at(tile.x + dx, tile.y + dy);

        if (neighbour?.isLand) {
          built(neighbour, on ?? 'River', [], on !== undefined);
        }
      });
      roads.forEach(([dx, dy]) => {
        const neighbour = at(tile.x + dx, tile.y + dy);

        if (neighbour?.isLand) {
          built(neighbour, beside, along);
        }
      });
    }
  );
};

export default populate;
