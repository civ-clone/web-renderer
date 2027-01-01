// What the 3D map lays on the land (docs/3d-renderer-plan.md 3.4), without a GPU:
//  - every feature Civ1 and Civ2 name has a special of its own, one on a terrain of its own where it looks different,
//    and one the table doesn't know is a cairn;
//  - what a square shows: roads and railroads joined to their neighbours as the 2D map joins them, fields, mines,
//    fortresses, airbases, pollution, specials (not rivers) and huts, or nothing;
//  - its shapes: triangles with a normal and a colour at every point, relative to their chunk's corner; strips draped
//    over the land; a road reaching halfway to the neighbour it joins, at the copy the place says, bending on its own
//    square and meeting its neighbour's half there going the same way; specials at sea on the water; what stands on a
//    square standing clear of the unit's stand at its middle; the same every time;
//  - on the land: a chunk's overlay is its squares', roads at the world's edges and poles joined across them at the
//    nearest copy, on every grid; a road built remakes its chunk's overlay, and its neighbours', and builds no land;
//  - what grows: on each terrain the table says, not on a city's lot nor cleared ground, clear of the unit's stand and
//    the roads, forests' trees conifers towards the poles.

import * as Civ1Features from '@civ-clone/civ1-world/TerrainFeatures';
import * as Civ2Features from '@civ-clone/civ2-world/TerrainFeatures';
import { Color, SphereGeometry, Vector3 } from 'three';
import {
  BuildingStyle,
  Era,
  EraShares,
  Tile,
} from '@civ-clone/ui-protocol/types';
import {
  FACADE,
  HOUSE,
  LOOKS,
  TOWERS,
  UNDATED,
  buildingOf,
  ERAS,
  type EraLook,
  STYLES,
  lookOf,
  lotEraOf,
} from '@civ-clone/ui-map-3d/overlay/eras';
import {
  specialLook,
  specialTable,
} from '@civ-clone/ui-models-builtin/specials';
import {
  FLAME,
  FLAME_TONGUES,
  plumeEmbers,
  plumeEnvelope,
  plumePuffs,
} from '@civ-clone/ui-map-3d/plume';
import overlayFor, {
  OverlayNeighbour,
  RUBBLE_SIZE,
  SquareOverlay,
  lookUpMarkedSpecials,
  townSeedOf,
  woodsOf,
} from '@civ-clone/ui-map-3d/overlay/overlayFor';
import { lookUpPluginImprovements } from '@civ-clone/ui-models-builtin/improvements';
import {
  NaturalWonderLook,
  lookUpPluginNaturalWonders,
} from '@civ-clone/ui-models-builtin/naturalWonders';
import overlayMesh, {
  RUBBLE_COLOURS,
  POND_LIFE,
  LILY_PADS,
  SHOAL_SPLASH,
  AIRBASE_COLOURS,
  BRIDGE,
  LINE_CLEAR,
  STAND_CLEAR,
  improvementFits,
  naturalWonderFootings,
  BRIDGE_COLOURS,
  CAUSEWAY,
  CITY_WALLS,
  PALACE_TOWER_WIDE,
  AWNINGS,
  CHIMNEY_TOP,
  FACTORY_SMOKE,
  COUNTER,
  FACTORY_BRICK,
  FACTORY_ROOF,
  TEMPLE_STONE,
  FLAG,
  FLAGPOLE,
  CORNICE_OUT,
  COURTHOUSE_STOREYS,
  ARENA,
  ARENA_SAND,
  CATHEDRAL_ROOF,
  CATHEDRAL_STONE,
  COLOSSEUM_STONE,
  LIBRARY_DOME,
  FARMSTEAD_COLOURS,
  FORTRESS,
  FORTRESS_COLOURS,
  MINE_COLOURS,
  RUNWAY,
  OverlayMesh,
  OverlayPlace,
  PLANT_HEIGHT,
  PLANT_NUMBERS,
  SHOOTS,
  LIFT,
  ROAD_BOW,
  ROOFS,
  ROUTE_COLOURS,
  WALK_ROOM,
  WATER_GATE,
  chimneysOn,
  layOverlay,
  roadHalf,
  SMOG_LIFT,
  channelAcross,
  riverNear,
  roomOf,
  rowAround,
  soup,
  NATURAL_WONDER_MODEL_SCALE,
  WONDER_TALL,
  VOLCANO_MODEL_CRATER,
  GEYSER_MODEL_VENT,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import {
  CROPS,
  CROP_GROUNDS,
  CROP_SHAPE_COLOURS,
  CropKind,
  cropAt,
} from '@civ-clone/ui-map-3d/overlay/crops';
import {
  BANK,
  FLOOR,
  MEANDER,
  POOL_WIDTH,
  RIVER_SWAY,
  RIVER_WIDTH,
  bedOf,
  pondAt,
  pondShore,
} from '@civ-clone/ui-map-3d/terrain/rivers';
import { RIVER_LIFT } from '@civ-clone/ui-map-3d/terrain/ribbons';
import { fieldAngle } from '@civ-clone/ui-map-3d/overlay/plots';
import { STAND_REACH } from '@civ-clone/ui-map-3d/markers/standHeight';
import {
  ModelManifest,
  pondsOf,
  improvementsOf,
  naturalWondersOf,
  buildingsOf,
  drawnByTwo,
  readModelManifest,
} from '@civ-clone/ui-map-3d/models/modelSet';
import { RiverPath } from '@civ-clone/ui-map-3d/terrain/relief';
import { Stage, overlayCopies, polesAt } from '@civ-clone/ui-map-3d/stage';
import sprawl, {
  GAP,
  Lot,
  ROADSIDE,
  LANE,
  STREET,
  PLAZA,
  Site,
  UNIT_ROOM,
  WALKWAY,
  WALLS,
  citySeed,
  footprintOf,
  fromFootprint,
  fromSite,
  siteFootprint,
  tierFor,
  segmentsOf,
} from '@civ-clone/ui-map-3d/overlay/sprawl';
import { IN_FRONT_OF_CITY } from '@civ-clone/ui-map-3d/markers/drawMarker';
import {
  LANDMARKS,
  Landmark,
  PALACE,
} from '@civ-clone/ui-map-3d/overlay/landmarks';
import { lookUpPluginLandmarks } from '@civ-clone/ui-models-builtin/landmarks';
import disorderPieces, {
  DISORDER,
  DISORDER_ROOM,
  FLAMES,
  SMOKE,
} from '@civ-clone/ui-map-3d/overlay/disorder';
import {
  CELEBRATION,
  PENNANTS,
  POLE,
  flagsFor,
} from '@civ-clone/ui-map-3d/overlay/celebration';
import { TopologyId } from '@civ-clone/ui-protocol/topology';
import Land from '@civ-clone/ui-map-3d/Land';
import { ChunkMesh } from '@civ-clone/ui-map-3d/terrain/chunks';
import * as Civ1Terrains from '@civ-clone/civ1-world/Terrains';
import { vegetationTable } from '@civ-clone/ui-models-builtin/vegetation';
import { seaFloor } from '@civ-clone/ui-models-builtin/terrain';
import World from '@civ-clone/ui-client/lib/World';
import { cellHeight } from '@civ-clone/ui-map-3d/terrain/cells';
import { partOf } from './lib/part';

// Whether a point is off a city's lanes (`CityLayout#lanes`), as they're paved: further than half a lane's width from
//  each of their segments.
const offLanes = (
  lanes: readonly (readonly [number, number])[][],
  pu: number,
  pv: number
): boolean =>
  lanes.flatMap(segmentsOf).every(([[au, av], [bu, bv]]) => {
    const du = bu - au,
      dv = bv - av,
      t = Math.max(
        0,
        Math.min(1, ((pu - au) * du + (pv - av) * dv) / (du * du + dv * dv))
      );

    return Math.hypot(pu - au - du * t, pv - av - dv * t) > LANE / 2 + 1e-6;
  });

const failures: string[] = [];
let checks = 0;

// How many shares its blocks of checks are in, so `npm test` can run the shares side by side (#1699): the suite is
//  the longest there is, and a CI job can't finish before its longest suite does. `--part k/3` runs the kth share's
//  blocks, and the checks made for each grid that are in it (`shared`); without it, all of them. What's outside
//  both is run by every share, as the blocks draw on it: fixtures and helpers, so no check goes there (#1710).
const SHARES = 3;

// `--part k/3`, or null for every share.
const part = partOf(process.argv, SHARES)?.k ?? null;

// Whether the block in share `of` runs here. A new block takes the share that's quickest (time each to see which):
//  the three took about 20 s each alone when they were shared out, December 2026 (49 s as one).
const share = (of: 1 | 2 | 3): boolean => part === null || part === of;

// `list` where share `of` runs here, and nothing where it doesn't: for checks made once for each of a list, outside
//  a block.
const shared = <Item>(of: 1 | 2 | 3, list: readonly Item[]): readonly Item[] =>
  share(of) ? list : [];

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

// Whether any point of `mesh` is `css`, the colour a road is laid in, say.
const hasColour = (mesh: OverlayMesh, css: string): boolean => {
  const { r, g, b } = new Color(css),
    c = mesh.colours;

  for (let at = 0; at < c.length; at += 3) {
    if (
      Math.abs(c[at]! - r) < 1e-4 &&
      Math.abs(c[at + 1]! - g) < 1e-4 &&
      Math.abs(c[at + 2]! - b) < 1e-4
    ) {
      return true;
    }
  }

  return false;
};

// The specials.
const features = [
  ...new Set([...Object.keys(Civ1Features), ...Object.keys(Civ2Features)]),
]
  .filter((name) => name !== 'River')
  .sort();

if (share(2)) {
  expect(
    'every feature Civ1 and Civ2 name, but rivers, has a special of its own',
    [
      features.length > 20,
      features.filter((name) => specialLook('Plains', name).shape === 'cairn'),
    ],
    [true, []]
  );
  expect(
    'one that looks different on a terrain of its own is drawn so there; one the table doesn’t know is a cairn',
    [
      specialLook('Tundra', 'Game') === specialTable['Tundra:Game'],
      specialLook('Forest', 'Game') === specialTable['Game'],
      specialLook('Plains', 'Unobtainium').shape,
      specialLook('Plains', 'toString').shape,
    ],
    [true, true, 'cairn', 'cairn']
  );
}

// What a square shows.
const named = (...names: string[]) => names.map((_) => ({ _ })),
  square = (
    improvements: string[] = [],
    {
      // Where nothing grows, but where something's said to.
      terrain = 'River',
      features: on = [],
      hut = false,
    }: { terrain?: string; features?: string[]; hut?: boolean } = {}
  ) =>
    ({
      improvements: named(...improvements),
      terrain: { _: terrain, features: named(...on) },
      goodyHut: hut ? { _: 'GoodyHut' } : null,
    } as unknown as Pick<Tile, 'improvements' | 'terrain' | 'goodyHut'>),
  neighbour = (
    offset: [number, number],
    improvements: string[] = [],
    city = false
  ): OverlayNeighbour => ({
    offset,
    tile: {
      improvements: named(...improvements),
      city: city ? ({} as Tile['city']) : null,
    } as unknown as OverlayNeighbour['tile'],
  }),
  // North has a road, east a road and a railroad, south a city, west nothing.
  around = [
    neighbour([0, -1], ['Road']),
    neighbour([1, 0], ['Road', 'Railroad']),
    neighbour([0, 1], [], true),
    neighbour([-1, 0]),
  ];

if (share(2)) {
  expect(
    'nothing on it: nothing; a railroad with no road: nothing either',
    [overlayFor(square(), around), overlayFor(square(['Railroad']), around)],
    [null, null]
  );

  const roadOnly = overlayFor(square(['Road']), around),
    both = overlayFor(square(['Road', 'Railroad']), around);

  expect(
    'a road joins each neighbour with a road; a railroad each with a railroad or a city, and no road goes the same way under it',
    [roadOnly?.road, roadOnly?.railroad, both?.road, both?.railroad],
    [
      {
        joins: [
          [0, -1],
          [1, 0],
        ],
        alone: false,
      },
      null,
      { joins: [[0, -1]], alone: false },
      {
        joins: [
          [1, 0],
          [0, 1],
        ],
        alone: false,
      },
    ]
  );

  const lonely = [neighbour([0, -1]), neighbour([1, 0])],
    besideCity = [neighbour([0, -1], [], true)];

  expect(
    'one that joins nothing is drawn on its own, as a railroad if it is one; beside a city with no road, as on the 2D map, neither',
    [
      overlayFor(square(['Road']), lonely)?.road,
      overlayFor(square(['Road', 'Railroad']), lonely)?.road?.alone,
      overlayFor(square(['Road', 'Railroad']), lonely)?.railroad?.alone,
      overlayFor(square(['Road']), besideCity)?.road,
    ],
    [{ joins: [], alone: true }, false, true, { joins: [], alone: false }]
  );

  const everything = overlayFor(
    square(
      ['Irrigation', 'Farmland', 'Mine', 'Fortress', 'Airbase', 'Pollution'],
      { terrain: 'Hills', features: ['Coal', 'River'], hut: true }
    ),
    []
  );

  expect(
    'farmland over irrigation; a mine, a fortress, an airbase, pollution; its specials but not its river; a hut; a crater as pollution',
    [
      everything?.irrigation,
      overlayFor(square(['Irrigation']), [])?.irrigation,
      everything?.mine,
      everything?.fortress,
      everything?.airbase,
      everything?.pollution,
      everything?.specials,
      everything?.hut,
      overlayFor(square(['Crater']), [])?.pollution,
    ],
    [
      'farmland',
      'irrigation',
      true,
      true,
      true,
      true,
      [['Hills', 'Coal']],
      true,
      true,
    ]
  );
}

// Its shapes, on land that rises gently to the east, a square at (17, 3) in a chunk whose corner is at (16, 0).
const heightAt = (u: number): number => 0.1 + 0.02 * Math.sin(u),
  place = (
    x: number,
    y: number,
    {
      toward,
      height,
      water,
    }: {
      toward?: OverlayPlace['toward'];
      height?: (u: number, v: number) => number;
      water?: (u: number, v: number) => number;
    } = {}
  ): OverlayPlace => ({
    centre: [x + 0.5, y + 0.5],
    toward:
      toward ??
      (([dx, dy]) => [x + dx + 0.5, y + dy + 0.5] as [number, number]),
    radius: 0.5,
    inner: 0.5,
    heightAt: height ?? ((u) => heightAt(u)),
    ...(water === undefined ? {} : { waterHeightAt: water }),
    seed: x * 7919 + y,
    latitude: 0.5,
    // On the square grid, a world 32 across that doesn't wrap over the poles.
    outline: [
      [x, y],
      [x + 1, y],
      [x + 1, y + 1],
      [x, y + 1],
    ],
    owns: (u, v) => Math.floor(u) === x && Math.floor(v) === y,
    around: [
      [0, -1],
      [1, -1],
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
    ],
    period: { u: 32, v: null },
  }),
  roadEast: SquareOverlay = overlayFor(square(['Road']), [
    neighbour([1, 0], ['Road']),
  ])!,
  roadMesh = overlayMesh(16, 0, [{ overlay: roadEast, place: place(17, 3) }]),
  // Points of a mesh, back where they are on the ground.
  pointsOf = (
    mesh: ReturnType<typeof overlayMesh>
  ): [number, number, number][] =>
    Array.from({ length: mesh.positions.length / 3 }, (_, point) => [
      mesh.positions[point * 3]! + mesh.u,
      mesh.positions[point * 3 + 1]!,
      mesh.positions[point * 3 + 2]! + mesh.v,
    ]),
  unitNormals = (mesh: ReturnType<typeof overlayMesh>): boolean =>
    Array.from({ length: mesh.normals.length / 3 }, (_, point) =>
      Math.hypot(
        mesh.normals[point * 3]!,
        mesh.normals[point * 3 + 1]!,
        mesh.normals[point * 3 + 2]!
      )
    ).every((length) => Math.abs(length - 1) < 1e-4),
  roadPoints = pointsOf(roadMesh);

// Points of a mesh coloured `css`.
const pointsColoured = (mesh: OverlayMesh, css: string) => {
  const { r, g, b } = new Color(css),
    c = mesh.colours;

  return pointsOf(mesh).filter(
    (_, at) =>
      Math.abs(c[at * 3]! - r) < 1e-4 &&
      Math.abs(c[at * 3 + 1]! - g) < 1e-4 &&
      Math.abs(c[at * 3 + 2]! - b) < 1e-4
  );
};

// A game's plugin's tile improvement (`improvementLooks` on the page, `pluginImprovementsOf`): with no look, a square has
//  the overlay it always had; with one, its overlay has it, in its names' order, in the era of a city beside it or else
//  ancient, and isn't nothing; one that clears its ground has a glade in its woods, and one that takes it no city's houses; and it's
//  laid as the landmark it's like, on a spot of its own, clear of the square's mine, its road and a unit at its middle.
if (share(3)) {
  const holySite = {
      like: 'Temple',
      scale: 1,
      clears: true,
      takes: true,
    } as const,
    shrine = { like: 'Library', scale: 0.8 } as const,
    eastRoad = [neighbour([1, 0], ['Road'])],
    // A city of size 12 to the west, its owner in `era`, whose houses spread onto the square.
    cityWest = (era?: string): OverlayNeighbour => ({
      offset: [-1, 0],
      tile: {
        improvements: [],
        city: {
          id: 'City-West',
          name: 'West',
          growth: { size: 12 },
          player: era === undefined ? {} : { era },
        },
      } as unknown as OverlayNeighbour['tile'],
    }),
    mined = square(['Road', 'Mine', 'HolySite'], { terrain: 'Hills' }),
    unlooked = [
      overlayFor(square(['HolySite']), []),
      JSON.stringify(overlayFor(mined, eastRoad)) ===
        JSON.stringify(
          overlayFor(square(['Road', 'Mine'], { terrain: 'Hills' }), eastRoad)
        ),
      woodsOf(square(['HolySite'], { terrain: 'Forest' })) !== null,
    ];

  lookUpPluginImprovements((type) =>
    type === 'HolySite' ? holySite : type === 'Shrine' ? shrine : undefined
  );

  try {
    const plain = overlayFor(square(['Shrine', 'HolySite']), []),
      onPlains = (improvements: string[]) =>
        overlayFor(square(['Road', ...improvements], { terrain: 'Plains' }), [
          cityWest('medieval'),
          ...eastRoad,
        ])!,
      // What's taken on the mined square, with its plugin's improvement and without: the first that differs is the
      //  improvement's, as everything before it is laid the same.
      withIt = overlayFor(mined, eastRoad)!,
      at = place(17, 3),
      laidWith = layOverlay(withIt, at, soup()),
      laidWithout = layOverlay(
        { ...withIt, pluginImprovements: undefined },
        at,
        soup()
      ),
      index = laidWith.taken.findIndex(
        (entry, at) =>
          JSON.stringify(entry) !== JSON.stringify(laidWithout.taken[at])
      ),
      [iu, iv, room] = laidWith.taken[index] ?? [NaN, NaN, NaN],
      [mu, mv, mineRoom] = laidWith.taken[0]!,
      // How far (`u`, `v`) is from the segment from `a` to `b`.
      fromLine = (
        [au, av]: readonly [number, number],
        [bu, bv]: readonly [number, number]
      ) => {
        const du = bu - au,
          dv = bv - av,
          t =
            du === 0 && dv === 0
              ? 0
              : Math.max(
                  0,
                  Math.min(
                    1,
                    ((iu - au) * du + (iv - av) * dv) / (du * du + dv * dv)
                  )
                );

        return Math.hypot(iu - au - du * t, iv - av - dv * t);
      },
      // Points laid within its room of where it stands.
      near = (laid: OverlayMesh | ReturnType<typeof soup>) => {
        let count = 0;

        for (let point = 0; point < laid.positions.length; point += 3) {
          if (
            Math.hypot(
              laid.positions[point]! - iu,
              laid.positions[point + 2]! - iv
            ) < room
          ) {
            count++;
          }
        }

        return count;
      },
      soupWith = soup(),
      soupWithout = soup(),
      // A holy site in a forest: where its trees stand, and how many of them on its ground.
      wooded = layOverlay(
        overlayFor(square(['HolySite'], { terrain: 'Forest' }), [])!,
        at,
        soup()
      ),
      grove = wooded.grown,
      // The spot the holy site claims: the one that isn't claimed without it.
      bare = layOverlay(
        {
          ...overlayFor(square(['HolySite'], { terrain: 'Forest' }), [])!,
          pluginImprovements: undefined,
        },
        at,
        soup()
      ).taken,
      [hu, hv, holyRoom] = wooded.taken.find(
        ([u, v]) => !bare.some(([bu, bv]) => bu === u && bv === v)
      )!,
      inGlade = grove.filter(
        ([u, v]) => Math.hypot(u - hu, v - hv) < holyRoom
      ).length;

    layOverlay(withIt, at, soupWith);
    layOverlay({ ...withIt, pluginImprovements: undefined }, at, soupWithout);

    expect(
      "a plugin's tile improvement: as before with no look; with one, in its overlay in its names' order, ancient or the era of the city beside it, not nothing; in a glade in its woods, and taking ground, as its look says; laid on a spot of its own clear of the mine, the road and the middle",
      [
        ...unlooked,
        plain?.pluginImprovements,
        onPlains(['HolySite']).pluginImprovements?.era,
        // Its woods grow on round it, with none of their trees on its ground.
        [grove.length > 3, inGlade],
        woodsOf(square(['Shrine'], { terrain: 'Forest' })) !== null,
        onPlains([]).suburbs.length > 0,
        onPlains(['Shrine']).suburbs.length > 0,
        onPlains(['HolySite']).suburbs.length,
        index > 0,
        Math.hypot(iu - mu, iv - mv) >= room + mineRoom - 1e-9,
        laidWith.lines.every(
          ([a, b]) => fromLine(a, b) >= room + LINE_CLEAR - 1e-9
        ),
        Math.hypot(iu - at.centre[0], iv - at.centre[1]) >=
          room + STAND_CLEAR - 1e-9,
        near(soupWith) > near(soupWithout) + 50,
      ],
      [
        null,
        true,
        true,
        {
          looks: [
            {
              name: 'HolySite',
              like: 'Temple',
              scale: 1,
              clears: true,
              takes: true,
            },
            {
              name: 'Shrine',
              like: 'Library',
              scale: 0.8,
              clears: false,
              takes: false,
            },
          ],
          era: 'ancient',
        },
        'medieval',
        [true, 0],
        true,
        true,
        true,
        0,
        true,
        true,
        true,
        true,
        true,
      ]
    );

    // A set's model of it (`names.improvement`), in place of its look, on the same spot, facing the middle, fitted as
    //  a Wonder's is to its site; and its look where the set has none.
    // Its origin off its box's middle and under its foot, as a model's may be.
    const holyModel = {
        id: 'holy',
        min: [-1, 0.5, -3] as const,
        max: [3, 3.5, -1] as const,
      },
      modelled = soup(),
      unmodelled = soup(),
      takenModelled = layOverlay(
        withIt,
        {
          ...at,
          improvementModel: (name) => (name === 'HolySite' ? holyModel : null),
        },
        modelled
      ).taken;

    layOverlay(withIt, { ...at, improvementModel: () => null }, unmodelled);

    const [mu2, my2, mv2, grown, facing] = (modelled.plants.get('holy') ??
        []) as number[],
      // The middle of its box as it's laid, turned its way and scaled from its origin; and its foot.
      boxMiddle = [
        mu2! + (1 * Math.cos(facing!) + -2 * Math.sin(facing!)) * grown!,
        mv2! + (-2 * Math.cos(facing!) - 1 * Math.sin(facing!)) * grown!,
      ],
      foot = my2! + 0.5 * grown!,
      groundUnder = [-1, 0, 1].flatMap((du) =>
        [-1, 0, 1].map((dv) =>
          at.heightAt(iu + du * room * 0.7, iv + dv * room * 0.7)
        )
      );

    expect(
      "a set's model of a plugin's tile improvement drawn in place of its look, on the same spot facing the middle, as wide as its site; its look where the set has none",
      [
        JSON.stringify(takenModelled) === JSON.stringify(laidWith.taken),
        modelled.plants.get('holy')?.length,
        Math.hypot(boxMiddle[0]! - iu, boxMiddle[1]! - iv) < 1e-9,
        foot >= Math.min(...groundUnder) - 0.01 &&
          foot <= Math.max(...groundUnder),
        Math.abs(facing! - Math.atan2(at.centre[0] - iu, at.centre[1] - iv)) <
          1e-9,
        // As wide as its site: a temple's footing at the room it's claimed, its box 4 across.
        Math.abs(grown! * 4 - (0.1 * room) / (Math.hypot(0.1, 0.08) / 2)) <
          1e-9,
        near(modelled) <= near(soupWithout),
        unmodelled.plants.has('holy'),
        unmodelled.positions.length === soupWith.positions.length,
      ],
      [true, 7, true, true, true, true, true, false, true]
    );

    expect(
      "a plugin's tile improvement is drawn smaller where its square's crowded, but never below the smallest look's scale",
      [improvementFits(1), improvementFits(0.65), improvementFits(0.5)],
      [[1, 0.85, 0.7], [1, 0.85], [1]]
    );

    // The largest look there is, a palace half as large again, on an empty, flat square: drawn at its full size, as
    //  there's room for it further out than a smaller one's tried.
    lookUpPluginImprovements((type) =>
      type === 'HolySite' ? { like: 'Palace', scale: 1.5 } : undefined
    );

    const flat = place(17, 3, { height: () => 0.1 }),
      [, , largest] = layOverlay(
        overlayFor(square(['HolySite'], { terrain: 'Plains' }), [])!,
        flat,
        soup()
      ).taken[0] ?? [NaN, NaN, NaN];

    expect(
      "the largest look a plugin's tile improvement may have is drawn at its full size on an empty, flat square",
      largest,
      Math.hypot(0.16 * 1.5, 0.1 * 1.5) / 2
    );

    // The shapes no building has (`IMPROVEMENT_SHAPES`): each within the room it's claimed, from the ground up, as tall
    //  as it should be, on a slope too; the same each time, and not a landmark's.
    lookUpPluginImprovements((type) =>
      type === 'Camp'
        ? { like: 'Camp', scale: 1, clears: true, takes: true }
        : type === 'OilWell'
        ? { like: 'Derrick', scale: 1, clears: true, takes: true }
        : undefined
    );

    expect(
      'a tile improvement drawn as a camp or a derrick stands on its ground, inside its room, on the flat and on a slope',
      ['Camp', 'OilWell'].flatMap((name) =>
        [() => 0.1, (u: number) => 0.1 + u * 0.1].map((height) => {
          const on = place(17, 3, { height }),
            laid = soup(),
            [cu, cv, campRoom] = layOverlay(
              overlayFor(square([name], { terrain: 'Plains' }), [])!,
              on,
              laid
            ).taken[0]!,
            points = Array.from(
              { length: laid.positions.length / 3 },
              (_, at) => [...laid.positions.slice(at * 3, at * 3 + 3)]
            ).filter(
              ([x, , z]) => Math.hypot(x! - cu, z! - cv) < campRoom + 0.02
            ),
            over = points.map(([x, y, z]) => y! - on.heightAt(x!, z!));

          return [
            points.length > 300,
            points.length * 3 === laid.positions.length,
            points.every(
              ([x, , z]) => Math.hypot(x! - cu, z! - cv) < campRoom * 1.05
            ),
            Math.min(...over) < 0 && Math.min(...over) > -0.04,
            Math.max(...over) > 0.08 && Math.max(...over) < 0.32,
            laid.positions.every(Number.isFinite),
          ];
        })
      ),
      Array(4).fill(Array(6).fill(true))
    );

    // At the sizes Strategic resources draws them, on each grid, with nothing else there and with a road each way out.
    lookUpPluginImprovements((type) =>
      type === 'Camp'
        ? { like: 'Camp', scale: 1.5, takes: true }
        : type === 'OilWell'
        ? { like: 'Derrick', scale: 1.3, takes: true }
        : undefined
    );

    // A tile on each grid, as its land lays it out, on flat ground.
    const placeOn = (
      { layout }: Land,
      x: number,
      y: number,
      seed: number
    ): OverlayPlace => {
      const centre = layout.centre(x, y),
        outline = layout.outline(x, y);

      return {
        ...place(x, y, { height: () => 0.1 }),
        centre,
        toward: ([dx, dy]) => layout.centre(x + dx, y + dy),
        radius: Math.min(
          ...outline.map(([au, av], index) => {
            const [bu, bv] = outline[(index + 1) % outline.length]!;

            return (
              Math.abs(
                (bu - au) * (av - centre[1]) - (au - centre[0]) * (bv - av)
              ) / Math.hypot(bu - au, bv - av)
            );
          })
        ),
        outline,
        owns: (u, v) => {
          const [tx, ty] = layout.tileAt(u, v);

          return tx === x && ty === y;
        },
        seed,
      };
    };
    const landOn = (topologyId: TopologyId): Land =>
      new Land(
        new World({
          _: 'World',
          __: ['World', 'DataObject'],
          id: 'world',
          width: 16,
          height: 12,
          topologyId,
          tiles: Array.from({ length: 16 * 12 }, (_, index) => ({
            x: index % 16,
            y: Math.floor(index / 16),
            terrain: { _: 'Plains', __: ['Plains'], features: [] },
            improvements: [],
            units: [],
            city: null,
          })) as never,
        })
      );
    const tentOf = (laid: ReturnType<typeof soup>, css: string): number[][] => {
      const { r, g, b } = new Color(css);

      return Array.from({ length: laid.positions.length / 3 }, (_, at) => [
        laid.positions.slice(at * 3, at * 3 + 3),
        laid.colours.slice(at * 3, at * 3 + 3),
      ]).flatMap(([at, [lr, lg, lb]]) =>
        Math.hypot(lr! - r, lg! - g, lb! - b) < 1e-6 ? [at!] : []
      );
    };

    const quartersOf = (name: string, roads: OverlayNeighbour[][]): string[] =>
      (['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).flatMap(
        (topologyId) => {
          const land = landOn(topologyId);

          return roads.flatMap((beside) =>
            Array.from({ length: 40 }, (_, at) => {
              const on = placeOn(land, 5, 4 + (at % 2), at * 7919 + 2),
                [u, v] = layOverlay(
                  overlayFor(
                    square(beside.length > 0 ? [name, 'Road'] : [name], {
                      terrain: 'Plains',
                    }),
                    beside
                  )!,
                  on,
                  soup()
                ).taken[0]!;

              return `${v <= on.centre[1] + 1e-9 ? 'north' : 'south'}-${
                u >= on.centre[0] - 1e-9 ? 'east' : 'west'
              }`;
            })
          );
        }
      );

    expect(
      'a camp or a derrick stands in its tile’s north-east where there’s nothing else, and never in its south-west, where a mark’s badge is, for a road',
      ['Camp', 'OilWell'].map((name) => [
        [...new Set(quartersOf(name, [[]]))],
        quartersOf(name, [
          [neighbour([1, 0], ['Road'])],
          [neighbour([0, -1], ['Road'])],
        ]).includes('south-west'),
      ]),
      Array(2).fill([['north-east'], false])
    );

    // A camp's tent on a steep slope: nothing of it starts above the ground under its rim.
    const hide = '#c99a5e',
      rims = [0, 0.3, 0.6].map((slope) => {
        const height = (u: number): number => 0.1 + u * slope,
          on = place(17, 3, { height }),
          laid = soup();

        layOverlay(
          overlayFor(square(['Camp'], { terrain: 'Plains' }), [])!,
          on,
          laid
        );

        // Its points by their colour, the lowest in each of eight ways round its middle, against the land there.
        const tent = tentOf(laid, hide),
          middle = [0, 2].map(
            (axis) =>
              (Math.min(...tent.map((at) => at[axis]!)) +
                Math.max(...tent.map((at) => at[axis]!))) /
              2
          ),
          lowest = new Map<number, number>();

        tent.forEach(([x, y, z]) => {
          if (Math.hypot(x! - middle[0]!, z! - middle[1]!) < 0.04) {
            return;
          }

          const way = Math.round(
            (Math.atan2(z! - middle[1]!, x! - middle[0]!) / Math.PI) * 4
          );

          lowest.set(
            way,
            Math.min(lowest.get(way) ?? Infinity, y! - on.heightAt(x!, z!))
          );
        });

        return lowest.size >= 8 && [...lowest.values()].every((y) => y < 0);
      });

    expect('a camp’s tent meets the ground all round, however steep', rims, [
      true,
      true,
      true,
    ]);
  } finally {
    lookUpPluginImprovements(() => undefined);
  }
}

// A mark that stands for a special (`TileMarkLook#special`) has it drawn as one on its square, once, with those its land
//  has; and none once nothing marks any.
if (share(3)) {
  const plain = square(['Mine'], { terrain: 'Plains' }),
    specials = () => overlayFor(plain, [])!.specials;

  lookUpMarkedSpecials(() => [
    { special: 'Horse' },
    { special: 'Horse' },
    { special: 'River' },
  ]);

  try {
    expect(
      'a special a mark stands for is drawn on its square, once, and not what’s drawn some other way',
      specials(),
      [['Plains', 'Horse']]
    );

    const oily = square([], {
      terrain: 'Desert',
      features: ['Oil', 'Shield'],
    });

    lookUpMarkedSpecials(() => [{ special: 'OilSeep', insteadOf: ['Oil'] }]);

    expect(
      'in place of the special of its square’s it says, and beside the rest',
      overlayFor(oily, [])!.specials,
      [
        ['Desert', 'Shield'],
        ['Desert', 'OilSeep'],
      ]
    );

    // One of your cities' Wonders on its tile, once a deposit there's revealed: where it was, as big, on each of 40
    //  tiles, bare, with a special of its land's own and by a road, on land and at sea; and the deposit's drawn on a
    //  spot of its own, clear of it (#2141).
    const revealed = (
      [
        ['Plains', 'land', [], []],
        ['Plains', 'land', ['Wheat'], []],
        ['Plains', 'land', [], [neighbour([1, 0], ['Road'])]],
        ['Ocean', 'harbour', [], []],
      ] as [string, 'land' | 'harbour', string[], OverlayNeighbour[]][]
    ).map(([terrain, kind, own, around]) =>
      Array.from({ length: 40 }, (_, at) => {
        const on = place(at % 20, Math.floor(at / 20), {
            height: () => (kind === 'land' ? 0.1 : -0.1),
          }),
          tile = square(around.length > 0 ? ['Road'] : [], {
            terrain,
            features: own,
          }),
          laidWith = (marked: { special: string }[]) => {
            lookUpMarkedSpecials(() => marked);

            return layOverlay(
              overlayFor(tile, around, { name: 'Pyramids', kind })!,
              on,
              soup()
            );
          },
          before = laidWith([]),
          after = laidWith([{ special: 'Iron' }]),
          deposit = after.taken.find(
            (each) =>
              !before.taken.some(
                (other) => JSON.stringify(other) === JSON.stringify(each)
              )
          );

        return [
          before.wonder !== undefined &&
            JSON.stringify(before.wonder) === JSON.stringify(after.wonder),
          deposit !== undefined &&
            Math.hypot(
              deposit[0] - before.wonder!.at[0],
              deposit[1] - before.wonder!.at[1]
            ) >=
              deposit[2] +
                Math.hypot(before.wonder!.width, before.wonder!.depth) / 2 -
                1e-9,
        ];
      })
    );

    expect(
      'a deposit revealed on a Wonder’s tile is drawn clear of it, and the Wonder stays where it was, as big',
      revealed.map((each) =>
        [0, 1].map((which) => each.filter((one) => !one[which]).length)
      ),
      [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
      ]
    );
  } finally {
    lookUpMarkedSpecials(() => []);
  }

  expect('with none marked, its land’s alone', specials(), []);
}

// A game's plugin's natural wonder (`naturalWonderLooks` on the page, `naturalWonderOf`): with no look, its feature is a
//  special, as any the table doesn't know; with one, its square's overlay has it, not as a special, the first by name
//  where there are two, and nothing grows there, no woods run onto it, no city's houses spread onto it, and a reef at
//  sea isn't nothing. It's laid filling as much of its square as there's room for, larger than a Wonder, clear of a unit
//  at its middle, on the square, and what's laid after keeps clear of it; at sea, in the water; where there's no room,
//  its smallest north of the middle; a set's model of it in place of its shape, 100 metres to a square, centred.
if (share(2)) {
  const looks: { [type: string]: NaturalWonderLook } = {
      FixturePeak: { shape: 'peak' },
      FixtureReef: { shape: 'reef' },
      FixtureRock: { shape: 'rock', scale: 1.4 },
      FixtureSmall: { shape: 'geyser', scale: 0.5 },
      FixtureVolcano: { shape: 'volcano' },
    },
    onLand = (features: string[], terrain = 'Grassland', hut = false) =>
      square([], { terrain, features, hut }),
    unlooked = overlayFor(onLand(['FixturePeak']), []),
    // A city of size 12 to the west, whose houses spread onto the square, and a forest beside it either side.
    cityWest: OverlayNeighbour = {
      offset: [-1, 0],
      tile: {
        improvements: [],
        city: {
          id: 'City-West',
          name: 'West',
          growth: { size: 12 },
          player: {},
        },
      } as unknown as OverlayNeighbour['tile'],
    },
    forestAt = (offset: [number, number], features: string[] = []) =>
      ({
        offset,
        tile: {
          improvements: [],
          city: null,
          terrain: { _: 'Forest', features: named(...features) },
        },
      } as unknown as OverlayNeighbour);

  lookUpPluginNaturalWonders((type) =>
    Object.prototype.hasOwnProperty.call(looks, type) ? looks[type] : undefined
  );

  try {
    const looked = overlayFor(onLand(['Coal', 'FixturePeak']), [])!,
      two = overlayFor(onLand(['FixtureReef', 'FixturePeak']), [])!,
      reef = overlayFor(onLand(['FixtureReef'], 'Ocean'), []),
      woodsBeside = overlayFor(onLand([], 'Forest'), [
        forestAt([1, 0], ['FixturePeak']),
        forestAt([-1, 0]),
      ])!;

    expect(
      "a plugin's natural wonder: a special with no look; with one, its overlay's, not a special, the first by name, nothing growing, no woods onto it, no city's houses, and at sea not nothing",
      [
        unlooked?.specials,
        unlooked?.naturalWonder,
        unlooked?.vegetation,
        looked.naturalWonder,
        looked.specials,
        looked.vegetation,
        two.naturalWonder?.name,
        two.specials,
        overlayFor(onLand(['FixtureRock']), [])?.naturalWonder,
        reef?.naturalWonder?.shape,
        woodsOf(onLand(['FixturePeak'], 'Forest')),
        woodsBeside.woods,
        overlayFor(onLand([]), [cityWest])!.suburbs.length > 0,
        overlayFor(onLand(['FixturePeak']), [cityWest])!.suburbs,
        overlayFor(onLand(['FixturePeak']), [cityWest])!.beside,
        Array.isArray(looked.walks),
      ],
      [
        [['Grassland', 'FixturePeak']],
        undefined,
        true,
        { name: 'FixturePeak', shape: 'peak', scale: 1 },
        [['Grassland', 'Coal']],
        false,
        'FixturePeak',
        [],
        { name: 'FixtureRock', shape: 'rock', scale: 1.4 },
        'reef',
        null,
        [[-1, 0]],
        true,
        [],
        [[-1, 0]],
        true,
      ]
    );

    const flat = place(17, 3, { height: () => 0.1 }),
      laidOn = (
        overlay: SquareOverlay,
        at: OverlayPlace = flat,
        laid = soup()
      ) => layOverlay(overlay, at, laid),
      peak = overlayFor(onLand(['FixturePeak'], 'Grassland', true), [])!,
      peakSoup = soup(),
      laid = laidOn(peak, flat, peakSoup),
      site = laid.naturalWonder!,
      [su, sv] = site?.at ?? [NaN, NaN],
      // The hut, laid after it: the last of what's taken.
      [hu, hv, hutRoom] = laid.taken[laid.taken.length - 1]!,
      // Points laid within its site.
      within = (each: ReturnType<typeof soup>) => {
        let count = 0;

        for (let point = 0; point < each.positions.length; point += 3) {
          if (
            Math.hypot(
              each.positions[point]! - su,
              each.positions[point + 2]! - sv
            ) <
            Math.hypot(site.width, site.depth) / 2
          ) {
            count++;
          }
        }

        return count;
      },
      bare = soup();

    laidOn(overlayFor(onLand([], 'Grassland', true), [])!, flat, bare);

    expect(
      "a plugin's natural wonder is laid larger than a Wonder, on its square, clear of a unit at its middle, drawn there, nothing growing, and its hut clear of it",
      [
        site !== undefined,
        site.width > 0.26,
        siteFootprint(site).every(([u, v]) => flat.owns(u, v)),
        Math.hypot(su - flat.centre[0], sv - flat.centre[1]) - site.depth / 2 >=
          UNIT_ROOM - 1e-9,
        within(peakSoup) > within(bare) + 50,
        // Nothing grows there, but what grows up through its hut's ruins, as on any.
        laidOn(overlayFor(onLand(['FixturePeak']), [])!).grown.length,
        laidOn(overlayFor(onLand([]), [])!).grown.length > 0,
        Math.hypot(hu - su, hv - sv) >=
          Math.hypot(site.width, site.depth) / 2 + hutRoom - 1e-9,
      ],
      [true, true, true, true, true, 0, true, true]
    );

    // A set's model of it (as big as Mount Fuji's in the realistic set made for civ.one, but its origin off its box's
    //  middle, as a model's may be): filling its square, 100 metres to a square, whatever the set's scale, its box's
    //  middle on the square's, facing north, its foot on the lowest of the land, claiming no room.
    const fujiModel = {
        id: 'fuji',
        min: [-40, 0, -60] as const,
        max: [50, 36, 30] as const,
      },
      modelled = soup(),
      modelledLaid = laidOn(
        peak,
        {
          ...flat,
          naturalWonderModel: (name) =>
            name === 'FixturePeak' ? fujiModel : null,
        },
        modelled
      ),
      modelledSite = modelledLaid.naturalWonder!,
      [mu, my, mv, grown, facing] = (modelled.plants.get('fuji') ??
        []) as number[],
      [cu, cv] = flat.centre,
      hutless = laidOn(overlayFor(onLand([], 'Grassland', true), [])!);

    expect(
      "a set's model of a plugin's natural wonder drawn in place of its shape, filling its square, 100 metres to a square, its box's middle on the square's, facing north, on the land, claiming no room",
      [
        modelled.plants.get('fuji')?.length,
        grown,
        Math.abs(mu! + 5 * grown! - cu) < 1e-9 &&
          Math.abs(mv! - 15 * grown! - cv) < 1e-9,
        facing,
        my! <= 0.1 && my! >= 0.09,
        [modelledSite.at, modelledSite.width, modelledSite.depth].map((each) =>
          JSON.stringify(each)
        ),
        within(modelled) < within(peakSoup),
        // Its hut where it is on a square with nothing else there.
        JSON.stringify(modelledLaid.taken) ===
          JSON.stringify(hutless.taken.slice(0, modelledLaid.taken.length)),
      ],
      [
        7,
        0.01,
        true,
        0,
        true,
        [JSON.stringify([cu, cv]), '0.9', '0.9'],
        true,
        true,
      ]
    );

    // At sea, all water: a reef in the water, and a set's model of it at the water's surface.
    const sea = place(17, 3, { height: () => -0.2 }),
      // As the realistic set's Great Barrier Reef is: its origin at its waterline, 3 metres of it under the water.
      reefModel = {
        id: 'reef',
        min: [-41, -3, -40] as const,
        max: [41, 2.8, 40] as const,
      },
      reefSoup = soup(),
      reefSite = laidOn(
        reef!,
        { ...sea, naturalWonderModel: () => reefModel },
        reefSoup
      ).naturalWonder,
      // A natural wonder on land where there's no land: no room for any site, so its smallest north of the middle.
      crowded = laidOn(
        overlayFor(onLand(['FixturePeak']), [])!,
        sea
      ).naturalWonder,
      small = laidOn(overlayFor(onLand(['FixtureSmall']), [])!).naturalWonder,
      // A volcano at sea, as Krakatoa is: rising out of the water.
      volcano = soup(),
      volcanoSite = laidOn(
        overlayFor(onLand(['FixtureVolcano'], 'Ocean'), [])!,
        sea,
        volcano
      ).naturalWonder,
      volcanoHeights = Array.from(
        { length: volcano.positions.length / 3 },
        (_, at) => volcano.positions[at * 3 + 1]!
      );

    // A set's model of a volcano, as the realistic set's Krakatoa is: its origin at its waterline, its crater at its
    //  middle, its rim its highest point (`VOLCANO_MODEL_CRATER`). Its fire in the crater, its tongues within the rim,
    //  their feet on the crater's floor, and its smoke rising from the rim, embers with it. The tallest tongue reaches
    //  2.5 m over the rim, the floor's 3 m out from its middle, before the bowl's wall rises, so each tongue starts on it
    //  (#1967).
    {
      const krakatoaModel = {
          id: 'krakatoa',
          min: [-46, -3, -43] as const,
          max: [46, 20, 43] as const,
        },
        laid = soup();

      laidOn(
        overlayFor(onLand(['FixtureVolcano'], 'Ocean'), [])!,
        { ...sea, naturalWonderModel: () => krakatoaModel },
        laid
      );

      const points = (
          { positions, colours }: { positions: number[]; colours: number[] },
          ember: boolean
        ) =>
          Array.from({ length: positions.length / 3 }, (_, at) => ({
            at: positions.slice(at * 3, at * 3 + 3),
            colour: colours.slice(at * 4, at * 4 + 4),
          })).filter(({ colour }) => (colour[3] === 1) === ember),
        flames = points(laid.fire, false),
        embers = points(laid.fire, true),
        [cu, cv] = sea.centre,
        { across, deep } = VOLCANO_MODEL_CRATER,
        rim = (across / 2) * NATURAL_WONDER_MODEL_SCALE,
        top = Math.max(
          ...flames.map(
            ({ at: [, y], colour: [, tall] }) => y! + tall! * FLAME.tallest
          )
        ),
        // How far each tongue reaches from the crater's middle: its foot's, and half its width and its bend past that.
        reach = flames.map(
          ({ at: [u, , v], colour: [wide] }) =>
            Math.hypot(u! - cu, v! - cv) + wide! * (0.5 + FLAME.bend)
        );

      expect(
        "a set's model of a volcano: its fire in its crater, at its middle, within its rim, on its floor, its tallest tongue 2.5 m over its rim; its smoke rising from its rim, embers with it",
        [
          flames.length > 0,
          Math.max(...reach) <= rim + 1e-9,
          flames.every(
            ({ at: [u, , v] }) => Math.hypot(u! - cu, v! - cv) <= 0.03
          ),
          Math.abs(top - (20 + 2.5) * NATURAL_WONDER_MODEL_SCALE) < 1e-9,
          flames.every(
            ({ at: [, y] }) =>
              Math.abs(y! - (20 - deep) * NATURAL_WONDER_MODEL_SCALE) < 1e-9
          ),
          laid.smoke.positions.length > 0 &&
            Math.abs(laid.smoke.positions[1]! - 0.2) < 1e-9 &&
            Math.hypot(
              laid.smoke.positions[0]! - cu,
              laid.smoke.positions[2]! - cv
            ) < 1e-9,
          embers.length > 0,
        ],
        [true, true, true, true, true, true, true]
      );

      // On land, its foot on the land under it: its fire as far under its smoke's foot as the crater's deep.
      const onLandLaid = soup();

      laidOn(
        overlayFor(onLand(['FixtureVolcano']), [])!,
        { ...flat, naturalWonderModel: () => krakatoaModel },
        onLandLaid
      );

      const landFlames = points(onLandLaid.fire, false),
        smokeFoot = onLandLaid.smoke.positions[1]!;

      expect(
        "a set's model of a volcano on land: its fire on its crater's floor, under its smoke's foot on its rim",
        [
          landFlames.length > 0,
          smokeFoot > 0.2,
          landFlames.every(
            ({ at: [, y] }) =>
              Math.abs(y! - (smokeFoot - deep * NATURAL_WONDER_MODEL_SCALE)) <
              1e-9
          ),
        ],
        [true, true, true]
      );
    }

    // A geyser's steam (`Plume#steam`), laid with its rate below 0 so the smoke's shader draws it white: rising from
    //  its look's vent, over its terrace; and from a set's model of it, as the realistic set's Old Faithful is, at its
    //  vent, at its middle, `GEYSER_MODEL_VENT` up from its foot. No embers from either.
    {
      const steamOf = (laid: ReturnType<typeof soup>) =>
          Array.from({ length: laid.smoke.positions.length / 3 }, (_, at) => ({
            at: laid.smoke.positions.slice(at * 3, at * 3 + 3),
            rate: laid.smoke.colours[at * 4 + 3]!,
          })),
        lookLaid = soup(),
        modelLaid = soup();

      laidOn(overlayFor(onLand(['FixtureSmall']), [])!, flat, lookLaid);
      laidOn(
        overlayFor(onLand(['FixtureSmall']), [])!,
        {
          ...flat,
          naturalWonderModel: () => ({
            id: 'old-faithful',
            min: [-44, 0, -44] as const,
            max: [44, 12, 44] as const,
          }),
        },
        modelLaid
      );

      const look = steamOf(lookLaid),
        model = steamOf(modelLaid),
        // Where the model's foot is laid, on the land under it.
        foot = (modelLaid.plants.get('old-faithful') ?? [])[1] ?? NaN,
        [cu, cv] = flat.centre;

      expect(
        "a geyser's steam: white (its rate below 0), from its look's vent and from a set's model's, at its middle, its vent's height up; no embers",
        [
          look.length > 0 && look.every(({ rate }) => rate < 0),
          lookLaid.fire.positions.length,
          model.length > 0 && model.every(({ rate }) => rate < 0),
          model.every(
            ({ at: [u, y, v] }) =>
              Math.hypot(u! - cu, v! - cv) < 1e-9 &&
              Math.abs(
                y! -
                  (foot + GEYSER_MODEL_VENT.high * NATURAL_WONDER_MODEL_SCALE)
              ) < 1e-9
          ),
          modelLaid.fire.positions.length,
        ],
        [true, 0, true, true, 0]
      );
    }

    expect(
      "a plugin's natural wonder at sea stands in the water, a set's model of it at the surface; with no room, its smallest north of the middle; a smaller look on a smaller site",
      [
        reefSite?.at,
        (reefSoup.plants.get('reef') ?? [])[1],
        volcanoSite !== undefined && volcanoSite.width >= 0.26,
        // Its cone tall, and a plume of smoke rising from its top, embers with it (`plume.ts`).
        Math.max(...volcanoHeights) > 0.17 &&
          volcano.smoke.positions.length > 0 &&
          volcano.fire.positions.length > 0 &&
          volcano.smoke.positions[1]! >= Math.max(...volcanoHeights) - 0.03,
        Math.min(...volcanoHeights) >= -1e-9,
        crowded?.width,
        crowded !== undefined &&
          Math.abs(crowded.at[0] - sea.centre[0]) < 1e-9 &&
          crowded.at[1] < sea.centre[1] - UNIT_ROOM,
        small !== undefined && small.width <= 0.18 + 1e-9,
        naturalWonderFootings(1)[0],
        naturalWonderFootings(1.5).length,
        naturalWonderFootings(0.5).length,
        // Larger, it's tried at each size it would be at its own too, the largest first: never drawn smaller.
        naturalWonderFootings(1).every(([width]) =>
          naturalWonderFootings(1.5).some(
            ([larger]) => Math.abs(larger - width) < 1e-9
          )
        ),
        naturalWonderFootings(1.5).every(
          ([width], index, all) => index === 0 || width < all[index - 1]![0]
        ),
        // A set's model on land beside the sea, its edges at the shore: its foot no lower than the water's surface.
        (() => {
          const coast = soup();

          laidOn(
            peak,
            {
              ...place(17, 3, { height: (u) => 0.1 - 0.3 * (u - 17) }),
              naturalWonderModel: () => fujiModel,
            },
            coast
          );

          return (coast.plants.get('fuji') ?? [])[1];
        })(),
      ],
      [
        [17.5, 3.5],
        0,
        true,
        true,
        true,
        0.15,
        true,
        true,
        [0.36, (0.36 * 0.2) / 0.26],
        11,
        6,
        true,
        true,
        0,
      ]
    );

    // On a slope, a peak's cone is carried down to the lowest of the land under it as its own slope, with no skirt
    //  under it as a Wonder's parts have: as many points of its rock as on the flat, and down as low as the land.
    const rockOf = (laid: ReturnType<typeof soup>) => {
        const { r, g, b } = new Color('#7d7266'),
          heights: number[] = [];

        for (let at = 0; at < laid.colours.length; at += 3) {
          if (
            Math.abs(laid.colours[at]! - r) < 1e-4 &&
            Math.abs(laid.colours[at + 1]! - g) < 1e-4 &&
            Math.abs(laid.colours[at + 2]! - b) < 1e-4
          ) {
            heights.push(laid.positions[at + 1]!);
          }
        }

        return heights;
      },
      slope = place(17, 3, { height: (u) => 0.1 + 0.3 * (u - 17) }),
      sloped = soup(),
      slopedSite = laidOn(
        overlayFor(onLand(['FixturePeak']), [])!,
        slope,
        sloped
      ).naturalWonder!,
      flatRock = rockOf(peakSoup),
      slopedRock = rockOf(sloped),
      lowest = Math.min(
        ...siteFootprint(slopedSite).map(([u, v]) => slope.heightAt(u, v))
      );

    expect(
      "a plugin's peak on a slope rises out of the land, its cone carried down as its own slope, with no skirt",
      [
        slopedRock.length === flatRock.length,
        Math.min(...slopedRock) <= lowest,
        Math.min(...slopedRock) >= lowest - 0.02,
      ],
      [true, true, true]
    );

    // On steep ground, falling towards the square's middle, its cones are carried down no wider than its site, so
    //  steeper: all of it on its site, clear of a unit at the middle, on the square.
    const steep = place(17, 3, {
        height: (u, v) => 0.1 + Math.hypot(u - 17.5, v - 3.5),
      }),
      steepSoup = soup(),
      steepSite = laidOn(
        overlayFor(onLand(['FixturePeak']), [])!,
        steep,
        steepSoup
      ).naturalWonder!,
      steepPoints = Array.from(
        { length: steepSoup.positions.length / 3 },
        (_, at): [number, number] => [
          steepSoup.positions[at * 3]!,
          steepSoup.positions[at * 3 + 2]!,
        ]
      ),
      onSite = ([u, v]: [number, number]) => {
        const du = u - steepSite.at[0],
          dv = v - steepSite.at[1],
          cos = Math.cos(steepSite.facing),
          sin = Math.sin(steepSite.facing);

        return (
          Math.abs(du * cos - dv * sin) <= steepSite.width / 2 + 1e-6 &&
          Math.abs(du * sin + dv * cos) <= steepSite.depth / 2 + 1e-6
        );
      };

    expect(
      "a plugin's peak on steep ground keeps to its site, clear of a unit at the middle, on its square",
      [
        steepPoints.length > 0,
        steepPoints.every(onSite),
        steepPoints.every(
          ([u, v]) =>
            Math.hypot(u - steep.centre[0], v - steep.centre[1]) >=
            UNIT_ROOM - 1e-6
        ),
        steepPoints.every(([u, v]) => steep.owns(u, v)),
      ],
      [true, true, true, true]
    );
  } finally {
    lookUpPluginNaturalWonders(() => undefined);
  }
}

if (share(2)) {
  expect(
    'triangles, a normal of length one and a colour at every point, relative to the chunk’s corner',
    [
      roadMesh.positions.length > 0,
      roadMesh.positions.length % 9,
      roadMesh.normals.length === roadMesh.positions.length,
      roadMesh.colours.length === roadMesh.positions.length,
      unitNormals(roadMesh),
      Math.min(...roadPoints.map(([u]) => u - 16)) >= 0,
      Math.max(
        ...Array.from(roadMesh.positions).filter((_, i) => i % 3 === 0)
      ) < 3,
    ],
    [true, 0, true, true, true, true, true]
  );
}
// A mesh without its farms' buildings, which stand on the land rather than lie on it: by their colours.
const withoutFarmsteads = (
  mesh: ReturnType<typeof overlayMesh>
): ReturnType<typeof overlayMesh> => {
  // Farms' buildings, and the crops in their fields, which stand on the land rather than lying on it.
  const farm = [...FARMSTEAD_COLOURS, ...CROP_SHAPE_COLOURS].map(
      (css) => new Color(css)
    ),
    kept: number[] = [],
    keptColours: number[] = [],
    keptNormals: number[] = [];

  for (let at = 0; at < mesh.positions.length; at += 9) {
    const [r, g, b] = [
      mesh.colours[at]!,
      mesh.colours[at + 1]!,
      mesh.colours[at + 2]!,
    ];

    if (
      farm.every(
        (colour) =>
          Math.abs(colour.r - r) +
            Math.abs(colour.g - g) +
            Math.abs(colour.b - b) >
          1e-5
      )
    ) {
      kept.push(...mesh.positions.subarray(at, at + 9));
      keptColours.push(...mesh.colours.subarray(at, at + 9));
      keptNormals.push(...mesh.normals.subarray(at, at + 9));
    }
  }

  return {
    ...mesh,
    positions: new Float32Array(kept),
    colours: new Float32Array(keptColours),
    normals: new Float32Array(keptNormals),
  };
};

// Each triangle's face, from its corners' order: three.js draws only the side they go round anticlockwise.
const facesUp = (mesh: ReturnType<typeof overlayMesh>): boolean => {
  const p = mesh.positions;

  for (let at = 0; at < p.length; at += 9) {
    const ax = p[at + 3]! - p[at]!,
      az = p[at + 5]! - p[at + 2]!,
      bx = p[at + 6]! - p[at]!,
      bz = p[at + 8]! - p[at + 2]!;

    // The up part of (b - a) × (c - a).
    if (az * bx - ax * bz <= 0) {
      return false;
    }
  }

  return true;
};

if (share(2)) {
  expect(
    'what’s laid flat faces up, so it isn’t culled: roads, railroads, fields',
    [
      facesUp(roadMesh),
      facesUp(
        withoutFarmsteads(
          overlayMesh(16, 0, [
            {
              overlay: overlayFor(
                square(['Road', 'Railroad', 'Farmland', 'Pollution']),
                [neighbour([1, 0], ['Road', 'Railroad'])]
              )!,
              place: place(17, 3),
            },
          ])
        )
      ),
    ],
    [true, true]
  );
  expect(
    'a road is draped over the land, a little above it, and reaches halfway to the neighbour it joins',
    [
      roadPoints.every(
        ([u, y]) => y - heightAt(u) > 0.013 && y - heightAt(u) < 0.015
      ),
      Math.round(Math.max(...roadPoints.map(([u]) => u)) * 1e6) / 1e6,
    ],
    [true, 18]
  );
}

// Pollution as smog (#1335): no solid shapes, only a haze hanging over the land, following it up and down, between its
//  lowest and highest; mostly solid at its middle, nothing at its edge, reaching 1.4 times the square's radius so
//  polluted neighbours' join; laid relative to the chunk's corner, as what's solid is; facing up. Past the shore it
//  carries on, riding the water's surface over the sea, not its floor.
if (share(1)) {
  // Hills and hollows across and down, more than a road's land, all of it above the sea's level: a haze laid flat
  //  wouldn't follow them.
  const hilly = (u: number, v: number): number =>
      0.2 + 0.15 * Math.sin(u * 3) * Math.cos(v * 2),
    // The sea from a little east of the square's middle.
    coast = (u: number): number => (u > 17.8 ? -0.3 : 0.1),
    hazeOf = (height: (u: number, v: number) => number) => {
      const mesh = overlayMesh(16, 0, [
          {
            overlay: overlayFor(square(['Pollution']), [])!,
            place: place(17, 3, { height }),
          },
        ]),
        { positions, colours } = mesh.haze;

      return {
        mesh,
        points: Array.from({ length: positions.length / 3 }, (_, n) => ({
          u: positions[n * 3]! + 16,
          y: positions[n * 3 + 1]!,
          v: positions[n * 3 + 2]!,
          alpha: colours[n * 4 + 3]!,
          away: Math.hypot(
            positions[n * 3]! + 16 - 17.5,
            positions[n * 3 + 2]! - 3.5
          ),
        })),
        positions,
      };
    },
    { mesh: smoggy, points, positions } = hazeOf(hilly),
    reach = Math.max(...points.map(({ away }) => away)),
    middle = points.filter(({ away }) => away < 1e-6),
    // Each triangle facing up, so it's drawn from above.
    up = Array.from({ length: positions.length / 9 }, (_, n) => {
      const at = n * 9,
        ax = positions[at + 3]! - positions[at]!,
        az = positions[at + 5]! - positions[at + 2]!,
        bx = positions[at + 6]! - positions[at]!,
        bz = positions[at + 8]! - positions[at + 2]!;

      return az * bx - ax * bz > 0;
    }),
    shore = hazeOf((u) => coast(u)).points;

  expect(
    'pollution is smog: no solid shapes, a haze following the land up and down, mostly solid at its middle, nothing at its edge, 1.4 times the square’s radius, facing up',
    [
      smoggy.positions.length,
      points.every(
        ({ u, v, y }) =>
          y - hilly(u, v) > SMOG_LIFT[0] - 1e-6 &&
          y - hilly(u, v) < SMOG_LIFT[1] + 1e-6
      ),
      Math.round(Math.max(...middle.map(({ alpha }) => alpha)) * 100) / 100 >
        0.5,
      Math.max(...middle.map(({ alpha }) => alpha)) <= 0.85,
      points
        .filter(({ away }) => away > reach - 1e-6)
        .every(({ alpha }) => alpha === 0),
      Math.round(reach * 1000) / 1000,
      up.every(Boolean),
    ],
    [0, true, true, true, true, 0.7, true]
  );

  expect(
    'past the shore it carries on, riding the water’s surface over the sea, not its floor; a square with no pollution has no haze',
    [
      shore
        .filter(({ u }) => u > 17.8)
        .every(({ y }) => y >= SMOG_LIFT[0] - 1e-6),
      shore.some(({ u, alpha }) => u > 17.8 && alpha > 0.3),
      overlayMesh(16, 0, [
        { overlay: overlayFor(square(['Road']), [])!, place: place(17, 3) },
      ]).haze.positions.length,
    ],
    [true, true, 0]
  );
}

if (share(2)) {
  const across = overlayMesh(16, 0, [
    {
      overlay: roadEast,
      place: place(17, 3, { toward: () => [27.5, 3.5] }),
    },
  ]);

  expect(
    'it reaches toward the neighbour where the place says it is: the copy nearest the square',
    Math.round(Math.max(...pointsOf(across).map(([u]) => u)) * 1e6) / 1e6,
    22.5
  );
}

const fishMesh = overlayMesh(16, 0, [
  {
    overlay: overlayFor(
      square([], { terrain: 'Ocean', features: ['Fish'] }),
      []
    )!,
    place: place(17, 3, { height: () => -0.12 }),
  },
]);

if (share(2)) {
  expect(
    'a special at sea is on the water, not the sea floor',
    [
      fishMesh.positions.length > 0,
      pointsOf(fishMesh).every(([, y]) => y >= -0.001),
    ],
    [true, true]
  );
}

// A shoal's splashes (#1510): flat on the sea's surface, just over it, under each fish that leaps, so it's seen from
//  afar, white on the water: white points just over the surface.
if (share(1)) {
  const band = pointsOf(fishMesh).filter(
    ([, y], point) =>
      y > SHOAL_SPLASH.above - 0.0011 &&
      y < SHOAL_SPLASH.above + 0.0011 &&
      [0, 1, 2].every((at) => (fishMesh.colours[point * 3 + at] ?? 0) > 0.8)
  );

  expect(
    'a shoal lays splashes flat on the sea’s surface, white, under its fish that leap',
    band.length > 0,
    true
  );

  // Each leaping fish's splash: white solids laid one after another, each a sphere's points, by how far across it is
  //  and where its middle is.
  const solidsOf = (mesh: typeof fishMesh) => {
      const each = new SphereGeometry(0.5, 8, 6).index!.count,
        points = pointsOf(mesh),
        solids: { across: number; u: number; v: number }[] = [];
      let run: number[] = [];

      const end = () => {
        for (let at = 0; at + each <= run.length; at += each) {
          const piece = run.slice(at, at + each).map((point) => points[point]!),
            us = piece.map(([u]) => u),
            vs = piece.map(([, , v]) => v);

          solids.push({
            across: Math.max(...us) - Math.min(...us),
            u: (Math.max(...us) + Math.min(...us)) / 2,
            v: (Math.max(...vs) + Math.min(...vs)) / 2,
          });
        }

        run = [];
      };

      points.forEach((_, point) => {
        if (
          [0, 1, 2].every((at) => (mesh.colours[point * 3 + at] ?? 0) > 0.8)
        ) {
          run.push(point);
        } else {
          end();
        }
      });
      end();

      return solids;
    },
    close = (a: number, b: number) => Math.abs(a - b) < 1e-4,
    splashes = (solids: ReturnType<typeof solidsOf>) =>
      solids.filter(({ across }) => close(across, SHOAL_SPLASH.splash)),
    apart = solidsOf(fishMesh),
    // An Ocean square that's all land, as none is: no fish laid, so no splash (#1935).
    ashore = solidsOf(
      overlayMesh(16, 0, [
        {
          overlay: overlayFor(
            square([], { terrain: 'Ocean', features: ['Fish'] }),
            []
          )!,
          place: place(17, 3, { height: () => 0.1 }),
        },
      ])
    );

  expect(
    'each leaping fish has a splash alone, laid apart from the rest of its shoal; none over land',
    [
      splashes(apart).length > 0,
      apart.length === splashes(apart).length,
      ashore.length,
    ],
    [true, true, 0]
  );
}

// A swamp's lily pads (`LILY_PADS`, #1366), on its pools' water: on 20 squares of swamp, its land under the water from
//  0.35 out from its middle, and the sea to its west. Pads float on most, flat on the water's surface, each on the
//  square's own water, deep enough, out of the unit's stand, and none near the sea; some with a flower. None where the
//  land's dry.
if (share(1)) {
  const sea: OverlayNeighbour = {
      offset: [-1, 0],
      tile: {
        improvements: [],
        terrain: { _: 'Ocean', features: [] },
        city: null,
      } as unknown as OverlayNeighbour['tile'],
    },
    swamp = overlayFor(square([], { terrain: 'Swamp' }), [sea])!,
    colours = (mesh: ReturnType<typeof overlayMesh>, css: string) => {
      const { r, g, b } = new Color(css);

      return Array.from({ length: mesh.positions.length / 3 }, (_, at) => at)
        .filter(
          (at) =>
            Math.abs(mesh.colours[at * 3]! - r) < 1e-4 &&
            Math.abs(mesh.colours[at * 3 + 1]! - g) < 1e-4 &&
            Math.abs(mesh.colours[at * 3 + 2]! - b) < 1e-4
        )
        .map((at) => [
          mesh.positions[at * 3]!,
          mesh.positions[at * 3 + 1]!,
          mesh.positions[at * 3 + 2]!,
        ]);
    },
    // Where `wet`, under the water from 0.35 out, as its mesh is drawn; and as the water reads it, where `drawn`, but
    //  for a ring from 0.35 out to `ring`, which the water reads as dry.
    laid = (x: number, wet: boolean, drawn = wet, ring = 0.35) => {
      const centre = [x + 0.5, 3.5] as const,
        under = (u: number, v: number, dry = 0.35) =>
          Math.hypot(u - centre[0], v - centre[1]) > dry ? -0.04 : 0.01,
        mesh = overlayMesh(0, 0, [
          {
            overlay: swamp,
            place: place(x, 3, {
              height: (u, v) => (wet ? under(u, v) : 0.01),
              water: (u, v) => (drawn ? under(u, v, ring) : 0.01),
            }),
          },
        ]);

      return {
        centre,
        pads: colours(mesh, '#4f7a36'),
        flowers: colours(mesh, '#e6b3c6'),
      };
    },
    swamps = Array.from({ length: 20 }, (_, k) => laid(k + 2, true)),
    // Each pad's points reach half its size from its middle, which is on water deep enough; its corners, each on the
    //  water, a hair's rounding aside.
    reach = LILY_PADS.size[1] / 2 + 1e-6,
    corners = 1e-6;

  expect(
    'lily pads float on most of a swamp’s squares with pools, flat on the water, wholly on its own water, deep enough, out of the unit’s stand and away from the sea; some with a flower; none on dry land, nor where no water’s drawn',
    [
      swamps.filter(({ pads }) => pads.length > 0).length >= 15,
      swamps.every(({ pads, centre: [cu, cv] }) =>
        pads.every(
          ([u, y, v]) =>
            Math.abs(y! - LILY_PADS.lift) < 0.002 &&
            Math.hypot(u! - cu, v! - cv) > 0.35 - corners &&
            u! > cu - 0.5 - corners &&
            u! < cu + 0.5 + corners &&
            v! > cv - 0.5 - corners &&
            v! < cv + 0.5 + corners &&
            Math.hypot(u! - (cu - 1), v! - cv) > LILY_PADS.fromSea - reach
        )
      ),
      swamps.some(({ flowers }) => flowers.length > 0),
      [2, 9, 17].every((x) => laid(x, false).pads.length === 0),
      // Under the water as its mesh is drawn, but not where the water's drawn over it: none.
      [2, 9, 17].every((x) => laid(x, true, false).pads.length === 0),
      // Nor where the water reads the land as dry 0.37 out, which a pad's rim reaches but not its middle: no pad has
      //  any of itself in that ring.
      swamps.every((_, k) =>
        laid(k + 2, true, true, 0.37).pads.every(
          ([u, , v]) => Math.hypot(u! - (k + 2.5), v! - 3.5) > 0.37 - corners
        )
      ),
      swamps.some((_, k) =>
        swamps[k]!.pads.some(
          ([u, , v]) => Math.hypot(u! - (k + 2.5), v! - 3.5) < 0.37
        )
      ),
    ],
    [true, true, true, true, true, true, true]
  );
}

// A pond (#1509), its river on its own: a square with nothing else on it is laid for it. Round its shore, reeds and
//  bulrushes, their brown heads, in clumps from in its shallows to its wet ground past it; on its water, ducks, a beak
//  each, all of each on the water, clear of the unit's stand at its middle (`POND_LIFE.stand`), on the water's surface. On 40 squares,
//  every pond has its reeds, and nearly every one a duck or more, none more than `POND_LIFE.ducks` says; a square
//  without a pond, none.
if (share(1)) {
  const pondOn = (x: number) => {
      const shore = pondShore(x, 3, 1),
        centre: [number, number] = [x + 0.5, 3.5];

      return {
        shore,
        centre,
        place: {
          ...place(x, 3, { height: () => 0.1 }),
          rivers: [
            {
              points: Array.from({ length: 9 }, () => centre),
              widths: Array.from({ length: 9 }, () => Math.max(...shore)),
              levels: Array.from({ length: 9 }, () => 0.05),
              pond: shore,
            },
          ],
        },
      };
    },
    river = square(),
    coloured = (mesh: ReturnType<typeof overlayMesh>, css: string) => {
      const { r, g, b } = new Color(css);

      return Array.from({ length: mesh.positions.length / 3 }, (_, at) => at)
        .filter(
          (at) =>
            Math.abs(mesh.colours[at * 3]! - r) < 1e-4 &&
            Math.abs(mesh.colours[at * 3 + 1]! - g) < 1e-4 &&
            Math.abs(mesh.colours[at * 3 + 2]! - b) < 1e-4
        )
        .map((at) => [
          mesh.positions[at * 3]!,
          mesh.positions[at * 3 + 1]!,
          mesh.positions[at * 3 + 2]!,
        ]);
    },
    // Each point's way out from the pond's middle, past its shore there (less than none inside it).
    past = (
      [u, , v]: number[],
      { centre: [cu, cv], shore }: ReturnType<typeof pondOn>
    ) =>
      Math.hypot(u! - cu, v! - cv) -
      pondAt(shore, Math.atan2(v! - cv, u! - cu)),
    beak = 36,
    ponds = Array.from({ length: 40 }, (_, k) => {
      const pond = pondOn(k + 1),
        mesh = overlayMesh(0, 0, [
          {
            overlay: overlayFor(river, [], null, null, true)!,
            place: pond.place,
          },
        ]),
        reeds = [...coloured(mesh, '#6f8a44'), ...coloured(mesh, '#5f7a3a')],
        beaks = coloured(mesh, '#d8a42a'),
        ducks = beaks.length / beak,
        bodies = [...coloured(mesh, '#7d766a'), ...coloured(mesh, '#8b6c4c')];

      return {
        reeds: reeds.length > 0,
        heads: coloured(mesh, '#5a3a22').length > 0,
        // Out of the unit's stand, but for its stalks leaning in a little, and round the shore.
        round: reeds.every((point) => {
          const out = past(point, pond);

          return (
            Math.hypot(
              point[0]! - pond.centre[0],
              point[2]! - pond.centre[1]
            ) >=
              STAND_REACH - 0.02 &&
            // Its stalks leaning out a little either way.
            out >= -POND_LIFE.inside - POND_LIFE.spread - 0.035 &&
            out <= POND_LIFE.outside + POND_LIFE.spread + 0.035
          );
        }),
        ducks,
        // On the water, all of each but for the shore curving a little across it.
        onWater: bodies.every(
          (point) =>
            past(point, pond) <= 0.005 &&
            Math.hypot(
              point[0]! - pond.centre[0],
              point[2]! - pond.centre[1]
            ) >=
              STAND_REACH - 1e-9
        ),
        // Its body in the water, its beak over it.
        afloat: beaks.every(([, y]) => y! > bedOf(0.05) + RIVER_LIFT),
      };
    });

  // A set's duck (`names.pond.duck`), in the built-in set's place: as long as its duck, a little under the water's
  //  surface, as it's open underneath at its waterline; none of the built-in set's ducks with it.
  {
    const along = 0.29,
      pond = pondOn(3),
      mesh = overlayMesh(0, 0, [
        {
          overlay: overlayFor(river, [], null, null, true)!,
          place: {
            ...pond.place,
            pondModel: (kind: string) =>
              kind === 'duck' ? { id: 'duckModel', along } : null,
          },
        },
      ]),
      laid = mesh.plants['duckModel'] ?? new Float32Array(),
      ducks = Array.from({ length: laid.length / PLANT_NUMBERS }, (_, n) =>
        laid.slice(n * PLANT_NUMBERS, (n + 1) * PLANT_NUMBERS)
      ),
      // The built-in set's ducks laid in their place, by where each one's beak is: the middle of its box.
      builtIn = coloured(
        overlayMesh(0, 0, [
          {
            overlay: overlayFor(river, [], null, null, true)!,
            place: pond.place,
          },
        ]),
        '#d8a42a'
      ),
      beaks = Array.from({ length: builtIn.length / beak }, (_, n) =>
        [0, 2].map(
          (axis) =>
            builtIn
              .slice(n * beak, (n + 1) * beak)
              .reduce((sum, point) => sum + point[axis]!, 0) / beak
        )
      );

    expect(
      'a set’s duck in the built-in set’s place: as long as its duck, a little under the water’s surface, on the water, facing its way, none of the built-in set’s',
      [
        ducks.length > 0,
        ducks.every(
          ([u, y, v, scale]) =>
            Math.abs(scale! * along * 2 - POND_LIFE.duck) < 1e-6 &&
            Math.abs(y! - (bedOf(0.05) + RIVER_LIFT - POND_LIFE.dip)) < 1e-6 &&
            past([u!, y!, v!], pond) < 0
        ),
        coloured(mesh, '#d8a42a').length,
        // Facing the way the built-in set's duck in its place does: its beak ahead of it, along (sin, cos) of its turn.
        ducks.length === beaks.length &&
          ducks.every(([u, , v, , facing]) =>
            beaks.some(
              ([bu, bv]) =>
                Math.hypot(
                  bu! - (u! + Math.sin(facing!) * POND_LIFE.duck * 0.62),
                  bv! - (v! + Math.cos(facing!) * POND_LIFE.duck * 0.62)
                ) < 1e-4
            )
          ),
      ],
      [true, true, 0, true]
    );
  }

  // A set's reeds, taking more room than the built-in set's: each where its own room's clear of the unit's stand.
  {
    const reach = 1.5,
      hosted = Array.from({ length: 20 }, (_, k) => {
        const pond = pondOn(k + 1),
          mesh = overlayMesh(0, 0, [
            {
              overlay: overlayFor(river, [], null, null, true)!,
              place: {
                ...pond.place,
                plantModel: (kind: string) =>
                  kind === 'reeds' || kind === 'bulrush' ? 'reedModel' : null,
                plantReach: () => reach,
              },
            },
          ]),
          laid = mesh.plants['reedModel'] ?? new Float32Array();

        return Array.from({ length: laid.length / PLANT_NUMBERS }, (_, n) => {
          const [u, , v, tall] = laid.slice(
            n * PLANT_NUMBERS,
            n * PLANT_NUMBERS + 4
          );

          // Its room, as `roomOf` has it: its reach times its height.
          return (
            Math.hypot(u! - pond.centre[0], v! - pond.centre[1]) - reach * tall!
          );
        });
      });

    expect(
      'a set’s reeds, taking more room, each keep out of the unit’s stand by their own room, and some still grow',
      [
        hosted.flat().every((clear) => clear >= STAND_REACH - 1e-6),
        hosted.filter((ponds) => ponds.length > 0).length >= 15,
      ],
      [true, true]
    );
  }

  expect(
    'a pond’s square, with nothing else on it, is laid; round its shore, reeds and bulrushes in clumps from its shallows to its wet ground; ducks on its water, clear of the stand, on its surface; nearly every pond some; none without a pond',
    [
      overlayFor(river, [])?.pond,
      overlayFor(river, [], null, null, true)?.pond,
      ponds.every(({ reeds, heads, round }) => reeds && heads && round),
      ponds.every(({ onWater, afloat }) => onWater && afloat),
      ponds.filter(({ ducks }) => ducks > 0).length >= 36,
      ponds.every(
        ({ ducks }) => Number.isInteger(ducks) && ducks <= POND_LIFE.ducks[1]
      ),
      overlayMesh(0, 0, [
        { overlay: overlayFor(square(['Road']), [])!, place: place(5, 3) },
      ]).positions.length > 0 &&
        coloured(
          overlayMesh(0, 0, [
            { overlay: overlayFor(square(['Road']), [])!, place: place(5, 3) },
          ]),
          '#d8a42a'
        ).length === 0,
    ],
    [undefined, true, true, true, true, true, true]
  );
}

// A road's bridge over a pond reads its water's edge by its shore (`riverNear`): as far out as its shore is each way
//  round, not its furthest.
if (share(1)) {
  const shore = pondShore(5, 5, 1),
    centre: [number, number] = [5.5, 5.5],
    path = {
      points: Array.from({ length: 9 }, () => centre),
      widths: Array.from({ length: 9 }, () => Math.max(...shore)),
      levels: Array.from({ length: 9 }, () => 0.05),
      pond: shore,
    },
    angles = Array.from({ length: 16 }, (_, k) => (k / 16) * Math.PI * 2 + 0.1);

  expect(
    'a pond’s water is as far out as its shore is each way round',
    angles.every((angle) => {
      const [distance, width] = riverNear(
        path,
        centre[0] + Math.cos(angle) * 0.2,
        centre[1] + Math.sin(angle) * 0.2
      );

      return (
        Math.abs(distance - 0.2) < 1e-9 &&
        Math.abs(width - pondAt(shore, angle)) < 1e-9
      );
    }),
    true
  );
}

// `names.pond` as a set of models' manifest names it (`modelSet.ts`): by its kind (`duck`), drawn by a model the set
//  has, and by none that draws anything else.
if (share(1)) {
  const manifestOf = (pond: unknown, extra: Record<string, unknown> = {}) => ({
      schema: 1,
      kind: 'models',
      id: 'example',
      name: 'Example',
      source: 'hosted',
      licence: { name: 'CC0', url: 'https://example.com' },
      credits: [
        {
          work: 'A work',
          author: 'Someone',
          url: 'https://example.com',
          licence: { name: 'CC0', url: 'https://example.com' },
        },
      ],
      scale: 0.1,
      models: {
        a: { file: 'a.glb' },
        b: { file: 'b.glb' },
        c: { file: 'c.glb' },
      },
      names: { unit: { Warrior: 'a' }, pond, ...extra },
    }),
    read = (pond: unknown, extra?: Record<string, unknown>) => {
      const manifest = readModelManifest(manifestOf(pond, extra));

      return typeof manifest === 'string' ? manifest : 'ok';
    };

  expect(
    'a set’s pond life read by its kind, each model with those it draws; a kind the map doesn’t draw, a model it hasn’t, one drawing anything else, or not a list: refused',
    [
      read({ duck: 'b' }),
      read(undefined),
      read({ duck: 'b' }, { special: { Horse: 'c' } }),
      [
        ...pondsOf(
          readModelManifest(manifestOf({ duck: 'b' })) as ModelManifest
        ),
      ],
      [
        read({ swan: 'b' }),
        read({ duck: 'z' }),
        read({ duck: 'a' }),
        read({ duck: 'b' }, { plant: { reeds: 'b' } }),
        read({ duck: 'b' }, { wonder: { Pyramids: 'b' } }),
        read({ duck: 'b' }, { special: { Horse: 'b' } }),
        read({ duck: 'b' }, { special: { Horse: ['c', 'b'] } }),
        read(['b']),
      ].map((said) => said !== 'ok'),
    ],
    ['ok', 'ok', 'ok', [['b', ['duck']]], Array(8).fill(true)]
  );
}

// `names.improvement` as a set of models' manifest names it (`modelSet.ts`): a game's plugin's tile improvement by the
//  engine's name for it, never one the map draws itself, drawn by a model the set has, and by none that draws anything
//  else.
if (share(1)) {
  const manifestOf = (
      improvement: unknown,
      extra: Record<string, unknown> = {}
    ) => ({
      schema: 1,
      kind: 'models',
      id: 'example',
      name: 'Example',
      source: 'hosted',
      licence: { name: 'CC0', url: 'https://example.com' },
      credits: [
        {
          work: 'A work',
          author: 'Someone',
          url: 'https://example.com',
          licence: { name: 'CC0', url: 'https://example.com' },
        },
      ],
      scale: 0.1,
      models: {
        a: { file: 'a.glb' },
        b: { file: 'b.glb' },
        c: { file: 'c.glb' },
      },
      names: { unit: { Warrior: 'a' }, improvement, ...extra },
    }),
    read = (improvement: unknown, extra?: Record<string, unknown>) => {
      const manifest = readModelManifest(manifestOf(improvement, extra));

      return typeof manifest === 'string' ? manifest : 'ok';
    };

  expect(
    'a set’s plugins’ tile improvements read by name, each model with those it draws; one the map draws itself, a name that’s no class’s, a model it hasn’t, one drawing anything else, or not a list: refused',
    [
      read({ HolySite: 'b' }),
      read(undefined),
      read({ HolySite: 'b', Shrine: 'b' }, { special: { Horse: 'c' } }),
      [
        ...improvementsOf(
          readModelManifest(
            manifestOf({ HolySite: 'b', Shrine: 'b' })
          ) as ModelManifest
        ),
      ],
      [
        read({ Mine: 'b' }),
        read({ Fortress: 'b' }),
        read({ 'Holy Site': 'b' }),
        read({ toString: 'b' }),
        read({ HolySite: 'z' }),
        read({ HolySite: '' }),
        read({ HolySite: 'a' }),
        read({ HolySite: 'b' }, { plant: { conifer: 'b' } }),
        read({ HolySite: 'b' }, { wonder: { Pyramids: 'b' } }),
        read({ HolySite: 'b' }, { pond: { duck: 'b' } }),
        read({ HolySite: 'b' }, { special: { Horse: ['c', 'b'] } }),
        read(['b']),
      ].map((said) => said !== 'ok'),
    ],
    ['ok', 'ok', 'ok', [['b', ['HolySite', 'Shrine']]], Array(12).fill(true)]
  );
}

// `names.naturalWonder` as a set of models' manifest names it (`modelSet.ts`): a game's plugin's natural wonder by the
//  engine's name for its feature, never one the map draws already, drawn by a model the set has, and by none that draws
//  anything else.
if (share(1)) {
  const manifestOf = (
      naturalWonder: unknown,
      extra: Record<string, unknown> = {}
    ) => ({
      schema: 1,
      kind: 'models',
      id: 'example',
      name: 'Example',
      source: 'hosted',
      licence: { name: 'CC0', url: 'https://example.com' },
      credits: [
        {
          work: 'A work',
          author: 'Someone',
          url: 'https://example.com',
          licence: { name: 'CC0', url: 'https://example.com' },
        },
      ],
      scale: 0.1,
      models: {
        a: { file: 'a.glb' },
        b: { file: 'b.glb' },
        c: { file: 'c.glb' },
      },
      names: { unit: { Warrior: 'a' }, naturalWonder, ...extra },
    }),
    read = (naturalWonder: unknown, extra?: Record<string, unknown>) => {
      const manifest = readModelManifest(manifestOf(naturalWonder, extra));

      return typeof manifest === 'string' ? manifest : 'ok';
    };

  expect(
    'a set’s plugins’ natural wonders read by name, each model with those it draws; one the map draws already, a name that’s no class’s, a model it hasn’t, one drawing anything else, or not a list: refused',
    [
      read({ MountFuji: 'b' }),
      read(undefined),
      read({ MountFuji: 'b', Uluru: 'b' }, { special: { Horse: 'c' } }),
      [
        ...naturalWondersOf(
          readModelManifest(
            manifestOf({ MountFuji: 'b', Uluru: 'b' })
          ) as ModelManifest
        ),
      ],
      [
        read({ Horse: 'b' }),
        read({ Oil: 'b' }),
        read({ River: 'b' }),
        read({ 'Mount Fuji': 'b' }),
        read({ toString: 'b' }),
        read({ MountFuji: 'z' }),
        read({ MountFuji: '' }),
        read({ MountFuji: 'a' }),
        read({ MountFuji: 'b' }, { plant: { conifer: 'b' } }),
        read({ MountFuji: 'b' }, { wonder: { Pyramids: 'b' } }),
        read({ MountFuji: 'b' }, { pond: { duck: 'b' } }),
        read({ MountFuji: 'b' }, { special: { Horse: ['c', 'b'] } }),
        read({ MountFuji: 'b' }, { improvement: { HolySite: 'b' } }),
        read(['b']),
      ].map((said) => said !== 'ok'),
    ],
    ['ok', 'ok', 'ok', [['b', ['MountFuji', 'Uluru']]], Array(14).fill(true)]
  );
}

// `names.building` as a set of models' manifest names it (`modelSet.ts`): a game's plugin's city building by the
//  engine's name for it, never one the map draws as a landmark itself, drawn by a model the set has, and by none that
//  draws anything else.
if (share(1)) {
  const manifestOf = (
      building: unknown,
      extra: Record<string, unknown> = {}
    ) => ({
      schema: 1,
      kind: 'models',
      id: 'example',
      name: 'Example',
      source: 'hosted',
      licence: { name: 'CC0', url: 'https://example.com' },
      credits: [
        {
          work: 'A work',
          author: 'Someone',
          url: 'https://example.com',
          licence: { name: 'CC0', url: 'https://example.com' },
        },
      ],
      scale: 0.1,
      models: {
        a: { file: 'a.glb' },
        b: { file: 'b.glb' },
        c: { file: 'c.glb' },
      },
      names: { unit: { Warrior: 'a' }, building, ...extra },
    }),
    read = (building: unknown, extra?: Record<string, unknown>) => {
      const manifest = readModelManifest(manifestOf(building, extra));

      return typeof manifest === 'string' ? manifest : 'ok';
    };

  expect(
    'a set’s plugins’ city buildings read by name, each model with those it draws; one the map draws itself, a name that’s no class’s, a model it hasn’t, one drawing anything else, or not a list: refused',
    [
      read({ BeaconTower: 'b' }),
      read(undefined),
      read(
        { BeaconTower: 'b', AncestralShrine: 'b' },
        { special: { Horse: 'c' } }
      ),
      [
        ...buildingsOf(
          readModelManifest(
            manifestOf({ BeaconTower: 'b', AncestralShrine: 'b' })
          ) as ModelManifest
        ),
      ],
      [
        read({ Temple: 'b' }),
        read({ Palace: 'b' }),
        read({ 'Beacon Tower': 'b' }),
        read({ toString: 'b' }),
        read({ BeaconTower: 'z' }),
        read({ BeaconTower: '' }),
        read({ BeaconTower: 'toString' }),
        read({ BeaconTower: 'a' }),
        read({ BeaconTower: 'b' }, { plant: { conifer: 'b' } }),
        read({ BeaconTower: 'b' }, { wonder: { Pyramids: 'b' } }),
        read({ BeaconTower: 'b' }, { pond: { duck: 'b' } }),
        read({ BeaconTower: 'b' }, { special: { Horse: ['c', 'b'] } }),
        read({ BeaconTower: 'b' }, { improvement: { HolySite: 'b' } }),
        read({ BeaconTower: 'b' }, { naturalWonder: { MountFuji: 'b' } }),
        read(['b']),
        read('b'),
      ],
    ],
    [
      'ok',
      'ok',
      'ok',
      [['b', ['BeaconTower', 'AncestralShrine']]],
      [
        ...[
          'Temple',
          'Palace',
          'Beacon Tower',
          'toString',
          ...Array(10).fill('BeaconTower'),
        ].map(
          (building) =>
            `building ${building}: not a plugin's city building, or drawn by a model the set hasn't, or that draws anything else`
        ),
        'building names not a list of city buildings',
        'building names not a list of city buildings',
      ],
    ]
  );

  // What two sets both draw, of a kind (`drawnByTwo`): as the sets that ship are checked (the hosted models' suite).
  const first = {
      names: { unit: { Warrior: 'a' }, building: { BeaconTower: 'b' } },
    },
    second = {
      names: {
        unit: { Archer: 'a' },
        building: { BeaconTower: 'c', AncestralShrine: 'c' },
      },
    },
    third = { names: { unit: { Warrior: 'a', Archer: 'a' } } };

  expect(
    'a city building, or a unit type, two sets both draw is found, once; none where each is drawn by one, or a set names none',
    [
      drawnByTwo([first, second, third], 'building'),
      drawnByTwo([first, second, third, second], 'building'),
      drawnByTwo([first, third], 'building'),
      drawnByTwo([first, second], 'unit'),
      drawnByTwo([first, second, third], 'unit'),
    ],
    [
      ['BeaconTower'],
      ['BeaconTower', 'AncestralShrine'],
      [],
      [],
      ['Warrior', 'Archer'],
    ]
  );
}

// On the land as it's laid (`Land`), a river on its own on bare ground is a pond, its square laid with its reeds,
//  bulrushes and ducks though nothing else is on it; with a city, fields or a goody hut on it, a pool, with none.
if (share(3)) {
  const width = 12,
    height = 8,
    pondAt = [5, 4] as const,
    laidWith = (
      on: Record<string, unknown>,
      ponds?: ReadonlyMap<string, { id: string; along: number }>
    ) => {
      const tiles = Array.from({ length: width * height }, (_, at) => {
          const x = at % width,
            y = Math.floor(at / width),
            here = x === pondAt[0] && y === pondAt[1],
            terrain = here ? 'River' : 'Grassland';

          return {
            x,
            y,
            isWater: false,
            isLand: true,
            goodyHut: null,
            city: null,
            units: [],
            improvements: [] as { _: string }[],
            terrain: { _: terrain, __: [terrain], features: [] },
            ...(here ? on : {}),
          };
        }),
        land = new Land(
          new World({
            _: 'World',
            __: ['World', 'DataObject'],
            id: 'world',
            width,
            height,
            topologyId: 'square',
            tiles: tiles as never,
          })
        ),
        laid = new Map<string, ReturnType<typeof overlayMesh> | null>();

      if (ponds !== undefined) {
        land.growWith(new Map(), 0, 0, new Map(), new Map(), new Map(), ponds);
      }

      land.queueAll(0, 0);
      land.build(
        {
          setChunk: () => undefined,
          setOverlay: (
            i: number,
            j: number,
            mesh: ReturnType<typeof overlayMesh> | null
          ) => void laid.set(`${i},${j}`, mesh),
        } as unknown as Stage,
        null
      );

      const mesh = laid.get(land.overlayKeyOf(...pondAt)) ?? null,
        // A bulrush's brown head, or a duck's beak, anywhere in its chunk: nothing else there has either colour.
        has = (css: string) => {
          if (mesh === null) {
            return false;
          }

          const { r, g, b } = new Color(css);

          return Array.from(
            { length: mesh.positions.length / 3 },
            (_, at) => at
          ).some(
            (at) =>
              Math.abs(mesh.colours[at * 3]! - r) < 1e-4 &&
              Math.abs(mesh.colours[at * 3 + 1]! - g) < 1e-4 &&
              Math.abs(mesh.colours[at * 3 + 2]! - b) < 1e-4
          );
        };

      // And its land 0.4 out from its middle: a pond's bed there, a pool's land, where its bank's risen.
      const [cu, cv] = land.layout.centre(...pondAt);

      return [
        has('#5a3a22'),
        has('#d8a42a'),
        land.heightAt(cu + 0.4, cv),
        (mesh?.plants['mallard']?.length ?? 0) / PLANT_NUMBERS,
      ];
    };

  // A game's plugin's natural wonder, which fills its square (`naturalWonderLooks`).
  lookUpPluginNaturalWonders((type) =>
    type === 'FixturePeak' ? { shape: 'peak' } : undefined
  );

  const [bareHeads, bareDucks, bare] = laidWith({}),
    built = [
      laidWith({
        city: { id: 'City-Pond', name: 'Pond', growth: { size: 3 } },
      }),
      laidWith({ improvements: [{ _: 'Irrigation' }] }),
      laidWith({ goodyHut: { _: 'GoodyHut' } }),
      laidWith({ improvements: [{ _: 'Mine' }] }),
      laidWith({ rubble: { player: null, broken: 0.3 } }),
      laidWith({
        terrain: {
          _: 'River',
          __: ['River'],
          features: [{ _: 'FixturePeak' }],
        },
      }),
    ],
    // A special there stays beside the pond: Civ1 puts a shield on half its rivers.
    [specialHeads, , special] = laidWith({
      terrain: { _: 'River', __: ['River'], features: [{ _: 'Shield' }] },
    }),
    // A set's duck, given the land with what it draws (`growWith`): drawn with its model, none of the built-in set's.
    [, setBeaks, , setDucks] = laidWith(
      {},
      new Map([['duck', { id: 'mallard', along: 0.29 }]])
    );

  expect(
    'on the land as it’s laid, a lone river on bare ground is a pond with its reeds, bulrushes and ducks, dug out wide, with a special too; built on (a city, its fields, a goody hut, a mine, a city’s rubble, a natural wonder), a pool, with none, its land not dug out so far; with a set’s duck given it, that drawn instead',
    [
      bareHeads,
      bareDucks,
      built.map(([heads, ducks]) => [heads, ducks]),
      built.every(
        ([, , height]) => (height as number) > (bare as number) + 0.002
      ),
      specialHeads,
      Math.abs((special as number) - (bare as number)) < 1e-9,
      [setBeaks, (setDucks as number) > 0],
    ],
    [
      true,
      true,
      [
        [false, false],
        [false, false],
        [false, false],
        [false, false],
        [false, false],
        [false, false],
      ],
      true,
      true,
      true,
      [false, true],
    ]
  );

  // Its land levelled (`ReliefSource#levelledAt`), so a mountain's peak doesn't bury it: the middle of a Mountains
  //  square with a natural wonder on it is low, and one without is its peak.
  const mountainMiddle = (features: { _: string }[]) => {
    const tiles = Array.from({ length: width * height }, (_, at) => {
        const x = at % width,
          y = Math.floor(at / width),
          terrain =
            x === pondAt[0] && y === pondAt[1] ? 'Mountains' : 'Grassland';

        return {
          x,
          y,
          isWater: false,
          isLand: true,
          goodyHut: null,
          city: null,
          units: [],
          improvements: [],
          terrain: {
            _: terrain,
            __: [terrain],
            features: terrain === 'Mountains' ? features : [],
          },
        };
      }),
      land = new Land(
        new World({
          _: 'World',
          __: ['World', 'DataObject'],
          id: 'world',
          width,
          height,
          topologyId: 'square',
          tiles: tiles as never,
        })
      );

    return land.heightAt(...land.layout.centre(...pondAt));
  };

  expect(
    "a natural wonder's land is levelled: no mountain's peak at its middle",
    [
      mountainMiddle([]) > 0.4,
      mountainMiddle([{ _: 'FixturePeak' }]) < 0.1,
      // A feature with no look is a special, its land as it was.
      mountainMiddle([{ _: 'FixtureUnlooked' }]) > 0.4,
    ],
    [true, true, true]
  );

  lookUpPluginNaturalWonders(() => undefined);
}

// Specials are big enough to be seen at play's zoom (#1335): on flat land with nothing else on the square, a herd of
//  horses and seals each reach across over a quarter of the square, a stack of logs (Civ1's shield on grassland) over a
//  fifth, and each stands up off it; every beast stands on the land, not in it or over it; a herd of horses isn't all
//  one coat; and where roads every way leave less room, a special takes less, so it's drawn smaller.
if (share(1)) {
  const FLAT = 0.1,
    laidOn = (feature: string) =>
      overlayMesh(16, 0, [
        {
          overlay: overlayFor(
            square([], { terrain: 'River', features: [feature] }),
            []
          )!,
          place: place(17, 3, { height: () => FLAT }),
        },
      ]),
    // How far it reaches across, the most any way round, and how tall it stands, and how low, over the land.
    span = (feature: string) => {
      const points = pointsOf(laidOn(feature)),
        ys = points.map(([, y]) => y - FLAT);

      return {
        across: Math.max(
          ...Array.from({ length: 36 }, (_, k) => {
            const angle = (k / 36) * Math.PI,
              along = points.map(
                ([u, , v]) => u * Math.cos(angle) + v * Math.sin(angle)
              );

            return Math.max(...along) - Math.min(...along);
          })
        ),
        tall: Math.max(...ys),
        low: Math.min(...ys),
      };
    },
    [horses, logs, seals] = ['Horse', 'Shield', 'Seal'].map(span),
    beasts = ['Horse', 'Buffalo', 'Game', 'Furs', 'Ivory', 'Seal', 'Pheasant'],
    herdColours = (() => {
      const { colours } = laidOn('Horse');

      return Array.from(
        { length: colours.length / 3 },
        (_, n) =>
          new Color(colours[n * 3]!, colours[n * 3 + 1]!, colours[n * 3 + 2]!)
      );
    })(),
    hasCoat = (css: string): boolean => {
      const coat = new Color(css);

      return herdColours.some(
        ({ r, g, b }) =>
          Math.abs(r - coat.r) + Math.abs(g - coat.g) + Math.abs(b - coat.b) <
          1e-5
      );
    },
    roomOn = (improvements: string[], neighbours: OverlayNeighbour[]) =>
      layOverlay(
        overlayFor(
          square(improvements, { terrain: 'Hills', features: ['Coal'] }),
          neighbours
        )!,
        place(17, 3, { height: () => FLAT }),
        soup()
      ).taken.find(([, , room]) => room >= 0.1)![2],
    open = roomOn([], []),
    crowded = roomOn(
      ['Road'],
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ].map((offset) => neighbour(offset as [number, number], ['Road']))
    );

  expect(
    'horses and seals each reach across over a quarter of the square, logs over a fifth, and each stands up off it',
    [
      horses.across > 0.25 && horses.tall > 0.15,
      logs.across > 0.2 && logs.tall > 0.12,
      seals.across > 0.25 && seals.tall > 0.06,
    ],
    [true, true, true]
  );
  expect(
    'every beast stands on the land; a herd of horses is a bay, a chestnut and a grey',
    [
      beasts.filter((feature) => {
        const { low } = span(feature);

        return low < -0.004 || low > 0.004;
      }),
      [
        specialTable['Horse']!.colour,
        ...(specialTable['Horse']!.coats ?? []),
      ].map(hasCoat),
    ],
    [[], [true, true, true]]
  );
  expect(
    'where roads every way leave less room, a special takes less: drawn smaller, never under the old size',
    [open, crowded < open, crowded >= 0.1],
    [0.2, true, true]
  );
}

// Each special stays in the room it claims, and on its square but for a little (a little more inside a fortress's
//  walls, where nothing has room), wherever it stands: on a square with nothing else, with roads every way, and
//  inside a fortress, on 40 squares each, as where it stands is seeded. What's drawn of it is what's laid on the
//  square with it less what's laid without it. Inside a fortress, where it has least room, what isn't a beast or logs
//  keeps its height, as it's only drawn narrower to fit. On a shore, nothing of one on land stands in the sea, but on
//  land just under the water's level it's still drawn. Entering a hut moves no special, as specials are claimed first.
//  A log's cut ends face out.
if (share(1)) {
  const FLAT = 0.1,
    everyWay = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ].map((offset) => neighbour(offset as [number, number], ['Road'])),
    settings: [string, string[], OverlayNeighbour[]][] = [
      ['open', [], []],
      ['roads', ['Road'], everyWay],
      ['fortress', ['Fortress'], []],
    ],
    keys = [...Object.keys(specialTable), 'Unobtainium'],
    // Its points, and the room it claimed and where, on the square at (`x`, 3).
    drawn = (
      key: string,
      improvements: string[],
      around: OverlayNeighbour[],
      x: number,
      height: (u: number, v: number) => number = () => FLAT
    ) => {
      const [terrain, feature] = key.includes(':')
          ? (key.split(':') as [string, string])
          : ['River', key],
        where = place(x, 3, { height }),
        // What's laid on the square, with nothing growing (its terrain a river's, its special's look its own), as
        //  plants keep clear of the special, and what it claims: nothing, where there's nothing to lay.
        laid = (features: string[]) => {
          const overlay = overlayFor(
              square(improvements, { terrain, features }),
              around
            ),
            into = soup();

          if (overlay === null) {
            return { points: [], taken: [] };
          }

          const { taken } = layOverlay(
            { ...overlay, terrain: 'River' },
            where,
            into
          );

          return {
            points: Array.from(
              { length: into.positions.length / 3 },
              (_, n): [number, number, number] => [
                into.positions[n * 3]!,
                into.positions[n * 3 + 1]!,
                into.positions[n * 3 + 2]!,
              ]
            ),
            taken,
          };
        },
        without = new Map<string, number>(),
        mark = ([u, y, v]: [number, number, number]) =>
          `${u.toFixed(5)},${y.toFixed(5)},${v.toFixed(5)}`;

      const bare = laid([]);

      // Each point's mark made once: there are thousands of these to compare.
      bare.points.forEach((point) => {
        const marked = mark(point);

        without.set(marked, (without.get(marked) ?? 0) + 1);
      });

      const withIt = laid([feature]),
        points = withIt.points.filter((point) => {
          const marked = mark(point),
            left = without.get(marked) ?? 0;

          without.set(marked, left - 1);

          return left <= 0;
        }),
        // What it took: one room, or, for beasts or fish apart (`spreadBeasts`), one for each.
        claims = withIt.taken.slice(bare.taken.length);

      return { points, claims, x };
    },
    strays: string[] = [];

  keys.forEach((key) =>
    settings.forEach(([name, improvements, around]) => {
      for (let x = 1; x <= 40; x++) {
        const { points, claims } = drawn(key, improvements, around, x);

        // How far it reaches past its room (the nearest, where it took several), the most, and past the square's edge.
        const over = Math.max(
            0,
            ...points.map(([u, , v]) =>
              Math.min(
                ...claims.map(
                  ([cu, cv, room]) => Math.hypot(u - cu, v - cv) - room
                )
              )
            )
          ),
          past = Math.max(
            0,
            ...points.map(([u, , v]) =>
              Math.max(x - u, u - (x + 1), 3 - v, v - 4)
            )
          );

        // Inside a fortress's walls, where nothing has room, it takes where it has the most, a little further past.
        if (over > 1e-3 || past > (name === 'fortress' ? 0.05 : 0.03) + 1e-3) {
          strays.push(
            `${key} ${name} ${x}: ${over.toFixed(3)} ${past.toFixed(3)}`
          );
        }
      }
    })
  );

  // At sea, a shoal's fish apart round the square each in a room of its own, and a whale (#1510): their
  //  splashes and drops no further than their rooms either.
  keys
    .filter((key) => /(^|:)(Fish|Whales)$/.test(key))
    .forEach((key) => {
      for (let x = 1; x <= 40; x++) {
        const { points, claims } = drawn(key, [], [], x, () => -0.2),
          over = Math.max(
            0,
            ...points.map(([u, , v]) =>
              Math.min(
                ...claims.map(
                  ([cu, cv, room]) => Math.hypot(u - cu, v - cv) - room
                )
              )
            )
          );

        if (over > 1e-3) {
          strays.push(`${key} at sea ${x}: ${over.toFixed(3)}`);
        }
      }
    });

  const landKeys = [
      'Horse',
      'Seal',
      'Ivory',
      'Peat',
      'Spice',
      'Wheat',
      'Coal',
      'Shield',
      'Oasis',
      'Oil',
      'Unobtainium',
    ],
    // How tall it stands over the land, or nothing where nothing's drawn.
    tallest = (key: string, improvements: string[]) => {
      const { points } = drawn(key, improvements, [], 7);

      return points.length === 0
        ? null
        : Math.max(...points.map(([, y]) => y - FLAT));
    },
    lowered = [
      'Oil',
      'Oasis',
      'Wheat',
      'Wine',
      'Coal',
      'Peat',
      'Unobtainium',
    ].filter((key) => {
      const open = tallest(key, []),
        walled = tallest(key, ['Fortress']);

      return open === null || walled === null || Math.abs(walled - open) > 1e-6;
    }),
    // On a square half land and half sea, east of its middle, on 40 squares each: what's under the sea's level, by
    //  more than a lump sinks into the land; and how often something's drawn, its claim made on the land.
    shore = landKeys.map((key) => {
      let wet = 0,
        shown = 0;

      for (let x = 1; x <= 40; x++) {
        const { points } = drawn(key, [], [], x, (u) =>
          u < x + 0.5 ? FLAT : -0.2
        );

        wet += points.some(([, y]) => y < -0.02) ? 1 : 0;
        shown += points.length > 0 ? 1 : 0;
      }

      return { key, wet, shown };
    }),
    // On land just under the water's level, as a low swamp's can be at the shore, as low as the sea's floor begins
    //  beside it: still drawn, on 10 squares each.
    shallow = landKeys.filter((key) =>
      Array.from({ length: 10 }, (_, at) => at + 1).some(
        (x) =>
          drawn(key, [], [], x, () => seaFloor.shore + 0.002).points.length ===
          0
      )
    ),
    // Where its special stands, with a hut on the square and without.
    hutMoves = Array.from({ length: 40 }, (_, at) => at + 1).filter((x) => {
      const claimed = (hut: boolean) =>
        layOverlay(
          overlayFor(
            square([], { terrain: 'River', features: ['Horse'], hut }),
            []
          )!,
          place(x, 3),
          soup()
        ).taken[0]!;

      return claimed(true).join() !== claimed(false).join();
    }),
    // A stack's cut ends: the triangles in their pale, each facing away from the stack's middle along its logs.
    stack = laidLogs();

  expect(
    'each special stays in the room it claims and on its square, but for a little, open, by roads and in a fortress',
    strays.slice(0, 5),
    []
  );
  expect(
    'inside a fortress, what isn’t a beast or logs is as tall as on open land; a hut moves no special; a log’s cut ends face out',
    [lowered, hutMoves, stack.ends > 0, stack.inward],
    [[], [], true, 0]
  );
  expect(
    'on a shore, nothing of a special on land is in the sea, and it’s drawn on every one, its claim on the land; on land just under the water’s level it’s still drawn',
    [
      shore.filter(({ wet }) => wet > 0).map(({ key }) => key),
      shore.filter(({ shown }) => shown < 40).map(({ key }) => key),
      shallow,
    ],
    [[], [], []]
  );
}

// On every grid, an open square's special takes the same room whatever its seed: the most a square of the grid has room
//  for, in one of its corners, which a hex's are shallower, so it's sought a little nearer in too.
if (share(1)) {
  const roomsOn = (topologyId: TopologyId): number[] => {
    const width = 16,
      height = 12,
      world = new World({
        _: 'World',
        __: ['World', 'DataObject'],
        id: 'world',
        width,
        height,
        topologyId,
        tiles: Array.from({ length: width * height }, (_, index) => ({
          x: index % width,
          y: Math.floor(index / width),
          terrain: { _: 'Grassland', __: ['Grassland'], features: [] },
          improvements: [],
          units: [],
          city: null,
        })) as never,
      }),
      { layout } = new Land(world),
      rooms = new Set<number>();

    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        const centre = layout.centre(x, y),
          outline = layout.outline(x, y),
          radius = Math.min(
            ...outline.map(([au, av], index) => {
              const [bu, bv] = outline[(index + 1) % outline.length]!;

              return (
                Math.abs(
                  (bu - au) * (av - centre[1]) - (au - centre[0]) * (bv - av)
                ) / Math.hypot(bu - au, bv - av)
              );
            })
          ),
          { taken } = layOverlay(
            overlayFor(
              // An elephant: one beast, laid in one room (a herd stands apart, `spreadBeasts`).
              square([], { terrain: 'River', features: ['Ivory'] }),
              []
            )!,
            {
              ...place(x, y, { height: () => 0.1 }),
              centre,
              toward: ([dx, dy]) => layout.centre(x + dx, y + dy),
              radius,
              outline,
              owns: (u, v) => {
                const [tx, ty] = layout.tileAt(u, v);

                return tx === x && ty === y;
              },
            },
            soup()
          );

        rooms.add(taken[0]![2]);
      }
    }

    return [...rooms];
  };

  expect(
    'on every grid, an open square’s special takes the same room, whatever its seed',
    (['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).map(roomsOn),
    [[0.2], [0.2], [0.16]]
  );
}

// Crops (docs/3d-renderer.md §5.4): a field's rows are sown with a crop that suits its land and its latitude, rice in
//  the tropics and wheat towards the poles, in patches a square or two across, the same each time; each row in its
//  crop's colour with its plants on it, on farmland two crops in turn; drawn with a set's models where it has them,
//  none under water, and few enough for fields everywhere.
if (share(1)) {
  const period = { u: 32, v: null },
    // Each crop's share of a terrain's squares, over a world 32 across and 16 down, all at `latitude`.
    shares = (terrain: string, latitude: number) => {
      const counts = new Map<CropKind, number>();

      for (let x = 0; x < 32; x++) {
        for (let y = 0; y < 16; y++) {
          const crop = cropAt(
            terrain,
            x + 0.5,
            y + 0.5,
            period,
            () => latitude
          );

          counts.set(crop, (counts.get(crop) ?? 0) + 1);
        }
      }

      return Object.fromEntries(
        [...counts].map(([crop, count]) => [crop, count / (32 * 16)])
      ) as Partial<Record<CropKind, number>>;
    },
    tropical = shares('Grassland', 0.05),
    polar = shares('Grassland', 0.9),
    hillsWarm = shares('Hills', 0.3),
    hillsCold = shares('Hills', 0.9),
    // How often a square's neighbour across or down grows the same as it.
    together = (() => {
      let same = 0,
        pairs = 0;

      for (let x = 0; x < 31; x++) {
        for (let y = 0; y < 15; y++) {
          const here = cropAt('Plains', x + 0.5, y + 0.5, period, () => 0.4);

          [
            [1, 0],
            [0, 1],
          ].forEach(([dx, dy]) => {
            pairs++;
            same +=
              cropAt(
                'Plains',
                x + dx! + 0.5,
                y + dy! + 0.5,
                period,
                () => 0.4
              ) === here
                ? 1
                : 0;
          });
        }
      }

      return same / pairs;
    })();

  expect(
    'crops suit the land and its latitude: rice in the tropics, wheat towards the poles, olives on warm hills and apples on cold ones, barley on tundra, and on a terrain with none of its own, grassland’s; in patches',
    [
      (tropical.rice ?? 0) > 0.6,
      (polar.wheat ?? 0) > 0.5,
      polar.rice ?? 0,
      (hillsWarm.olive ?? 0) > 0.1,
      (hillsCold.apple ?? 0) > 0.4,
      hillsCold.olive ?? 0,
      shares('Tundra', 0.5).barley,
      ['Forest', 'toString', 'constructor'].every(
        (terrain) =>
          JSON.stringify(shares(terrain, 0.3)) ===
          JSON.stringify(shares('Grassland', 0.3))
      ),
      together > 0.5,
    ],
    [true, true, 0, true, true, 0, 1, true, true]
  );

  // A field at (x, 3), laid with a set's model for every crop, `model-<kind>`; at `latitude`, on `height`'s land.
  const sown = (
      improvements: string[],
      terrain: string,
      x: number,
      latitude = 0.5,
      height?: (u: number, v: number) => number
    ) => {
      const at = { ...place(x, 3, { height }), latitude },
        mesh = overlayMesh(16, 0, [
          {
            overlay: overlayFor(square(improvements, { terrain }), [])!,
            place: { ...at, plantModel: (kind: string) => `model-${kind}` },
          },
        ]),
        crop = cropAt(terrain, x + 0.5, 3.5, period, () => latitude);

      return { mesh, crop };
    },
    plantsOf = (mesh: ReturnType<typeof overlayMesh>) =>
      Object.fromEntries(
        Object.entries(mesh.plants).map(([model, laid]) => [
          model,
          Array.from({ length: laid.length / PLANT_NUMBERS }, (_, n) =>
            Array.from(laid.slice(n * PLANT_NUMBERS, (n + 1) * PLANT_NUMBERS))
          ),
        ])
      ),
    hasColour = (mesh: ReturnType<typeof overlayMesh>, css: string) => {
      const { r, g, b } = new Color(css);

      for (let at = 0; at < mesh.colours.length; at += 3) {
        if (
          Math.abs(mesh.colours[at]! - r) +
            Math.abs(mesh.colours[at + 1]! - g) +
            Math.abs(mesh.colours[at + 2]! - b) <
          1e-5
        ) {
          return true;
        }
      }

      return false;
    },
    irrigated = sown(['Irrigation'], 'Grassland', 4),
    irrigatedPlants = plantsOf(irrigated.mesh),
    farmland = sown(['Irrigation', 'Farmland'], 'Grassland', 4),
    farmlandPlants = plantsOf(farmland.mesh),
    companion = CROPS[irrigated.crop].companion;

  expect(
    'a field’s rows are its crop’s colour with its plants on them, as tall as the map’s own of the kind; on farmland, its crop’s and another’s in turn',
    [
      hasColour(irrigated.mesh, CROPS[irrigated.crop].ground),
      Object.keys(irrigatedPlants),
      (irrigatedPlants[`model-${irrigated.crop}`] ?? []).length > 3,
      // As tall as their kind (a date grove's palms 0.85 of a wild one's), half that at a field's edge, or on the unit's
      //  stand, shoots lower than it.
      (irrigatedPlants[`model-${irrigated.crop}`] ?? []).every(
        ([, , , tall]) =>
          tall! <= SHOOTS + 1e-9 ||
          (tall! >=
            PLANT_HEIGHT[irrigated.crop] *
              0.9 *
              0.5 *
              (irrigated.crop === 'palm' ? 0.85 : 1) -
              1e-9 &&
            tall! <= PLANT_HEIGHT[irrigated.crop] * 1.1 + 1e-9)
      ),
      hasColour(farmland.mesh, CROPS[farmland.crop].ground),
      hasColour(farmland.mesh, CROPS[companion].ground),
      Object.keys(farmlandPlants).sort(),
      JSON.stringify(sown(['Irrigation'], 'Grassland', 4).mesh) ===
        JSON.stringify(irrigated.mesh),
    ],
    [
      true,
      [`model-${irrigated.crop}`],
      true,
      true,
      true,
      true,
      [`model-${farmland.crop}`, `model-${companion}`].sort(),
      true,
    ]
  );

  // Half the square at (17, 3) under water, the west half: its crops only on the east half (where they stand in the
  //  chunk's overlay, from its corner at 16).
  const wet = sown(['Irrigation'], 'Grassland', 17, 0.5, (u) =>
      u < 17.5 ? -0.05 : 0.02
    ),
    wetPlants = Object.values(plantsOf(wet.mesh)).flat();

  // The most each terrain's crops cost on its fields and farmland, with the built-in set's shapes (their triangles) and
  //  with a set's models (how many plants), at the equator, the middle latitudes and towards the poles.
  const shapes = CROP_SHAPE_COLOURS.map((css) => new Color(css));
  const terrains = [
      'Grassland',
      'Plains',
      'Desert',
      'Hills',
      'River',
      'Tundra',
    ],
    costs = terrains.flatMap((terrain) =>
      [0.05, 0.4, 0.85].flatMap((latitude) =>
        [['Irrigation'], ['Irrigation', 'Farmland']].map((improvements) => {
          const built = overlayMesh(16, 0, [
              {
                overlay: overlayFor(square(improvements, { terrain }), [])!,
                place: { ...place(9, 3), latitude },
              },
            ]),
            { mesh } = sown(improvements, terrain, 9, latitude);

          let triangles = 0;

          for (let at = 0; at < built.colours.length; at += 9) {
            triangles += shapes.some(
              ({ r, g, b }) =>
                Math.abs(built.colours[at]! - r) +
                  Math.abs(built.colours[at + 1]! - g) +
                  Math.abs(built.colours[at + 2]! - b) <
                1e-5
            )
              ? 1
              : 0;
          }

          return {
            triangles,
            copies: Object.values(mesh.plants).reduce(
              (sum, laid) => sum + laid.length / PLANT_NUMBERS,
              0
            ),
          };
        })
      )
    );

  expect(
    'none under water; and a field’s or farmland’s crops cost at most 400 triangles with the built-in set’s shapes, or 60 of a set’s plants',
    [
      wetPlants.length > 0,
      wetPlants.filter(([u]) => u! + 16 < 17.5).length,
      Math.max(...costs.map(({ triangles }) => triangles)) <= 400,
      Math.max(...costs.map(({ copies }) => copies)) <= 60,
    ],
    [true, 0, true, true]
  );

  // On 60 squares with a road east and south, and on every third a special: with a set's models reaching 1.35 of their
  //  heights round them, as 0 A.D.'s grain does, no crop stands within its room of the square's roads (as anything
  //  standing there keeps `LINE_CLEAR`, 0.05, from them), of what's claimed its place before the farm (the special), nor
  //  of the farm's buildings; and over the figures on the unit's stand at the middle (0.17 from it, as woods' tallest
  //  trees' crowns reach), only shoots lower than the stand. And most stand full size, or half at a field's edge.
  const REACH = 1.35,
    toLine = (
      u: number,
      v: number,
      [[au, av], [bu, bv]]: readonly (readonly [number, number])[]
    ): number => {
      const du = bu! - au!,
        dv = bv! - av!,
        t =
          du === 0 && dv === 0
            ? 0
            : Math.max(
                0,
                Math.min(
                  1,
                  ((u - au!) * du + (v - av!) * dv) / (du * du + dv * dv)
                )
              );

      return Math.hypot(u - au! - du * t, v - av! - dv * t);
    },
    crowded = Array.from({ length: 60 }, (_, at) => {
      const x = at % 20,
        y = Math.floor(at / 20),
        terrain = at % 2 === 0 ? 'Grassland' : 'Plains',
        laid = soup(),
        { lines, taken, farm } = layOverlay(
          overlayFor(
            square(['Irrigation', 'Road'], {
              terrain,
              features:
                at % 3 === 0
                  ? [terrain === 'Grassland' ? 'Resources' : 'Horse']
                  : [],
            }),
            [neighbour([1, 0], ['Road']), neighbour([0, 1], ['Road'])]
          )!,
          {
            ...place(x, y),
            plantModel: (kind: string) => `model-${kind}`,
            plantReach: () => REACH,
          },
          laid
        ),
        plants = [...laid.plants.values()].flatMap((numbers) =>
          Array.from({ length: numbers.length / PLANT_NUMBERS }, (_, n) =>
            numbers.slice(n * PLANT_NUMBERS, (n + 1) * PLANT_NUMBERS)
          )
        ),
        // The farm's is the last claimed, after the special's; its buildings stand in their footprints.
        claims = farm.length > 0 ? taken.slice(0, -1) : taken,
        fromFootprint = (
          u: number,
          v: number,
          corners: readonly (readonly [number, number])[]
        ) => {
          const sides = corners.map(
            (corner, index) =>
              [corner, corners[(index + 1) % corners.length]!] as const
          );

          return sides.every(
            ([[au, av], [bu, bv]]) =>
              (bu - au) * (v - av) - (bv - av) * (u - au) >= 0
          ) ||
            sides.every(
              ([[au, av], [bu, bv]]) =>
                (bu - au) * (v - av) - (bv - av) * (u - au) <= 0
            )
            ? 0
            : Math.min(...sides.map((side) => toLine(u, v, side)));
        };

      return {
        plants: plants.length,
        crops: plants.filter(([, , , tall]) => tall! > SHOOTS + 1e-9).length,
        // What's claimed its place: the farm's buildings, and the special where there is one.
        claimed: taken.length,
        astray: plants.filter(([u, , v, tall]) => {
          const room = REACH * tall!;

          return (
            lines.some((line) => toLine(u!, v!, line) < 0.05 + room - 1e-9) ||
            claims.some(
              ([tu, tv, other]) =>
                Math.hypot(u! - tu, v! - tv) < other + room - 1e-9
            ) ||
            farm.some(
              (corners) => fromFootprint(u!, v!, corners) < room - 1e-9
            ) ||
            (Math.hypot(u! - x - 0.5, v! - y - 0.5) < 0.17 + room - 1e-9 &&
              tall! > SHOOTS + 1e-9)
          );
        }).length,
      };
    });

  expect(
    'crops keep clear of the roads, of what’s claimed its place (a special), of the farm’s buildings, and of the unit’s stand but for shoots, with a set’s models',
    [
      crowded.every(({ plants }) => plants > 0),
      crowded.reduce((sum, { crops }) => sum + crops, 0) /
        crowded.reduce((sum, { plants }) => sum + plants, 0) >
        0.6,
      crowded.every(({ claimed }, at) => claimed >= (at % 3 === 0 ? 2 : 1)),
      crowded.filter(({ astray }) => astray > 0).length,
    ],
    [true, true, true, 0]
  );

  // On a diamond's or a hex's square, whose fields are smaller (`inner` about 0.35), with no road: still a field of
  //  crops, not of shoots, as it isn't with the woods' clearing round the stand (0.22).
  const small = Array.from({ length: 30 }, (_, at) => {
      const laid = soup();

      layOverlay(
        overlayFor(square(['Irrigation'], { terrain: 'Plains' }), [])!,
        {
          ...place(at % 15, Math.floor(at / 15)),
          inner: 0.354,
          plantModel: (kind: string) => `model-${kind}`,
          plantReach: () => REACH,
        },
        laid
      );

      return [...laid.plants.values()].flatMap((numbers) =>
        Array.from(
          { length: numbers.length / PLANT_NUMBERS },
          (_, n) => numbers[n * PLANT_NUMBERS + 3]!
        )
      );
    }),
    smallShare =
      small.flat().filter((tall) => tall > SHOOTS + 1e-9).length /
      small.flat().length;

  expect(
    'on a diamond’s or a hex’s smaller fields, crops still stand on most of them, not shoots',
    [Math.min(...small.map((talls) => talls.length)) > 0, smallShare > 0.7],
    [true, true]
  );

  // On a Wonder's square beside two cities, an orchard's or a grove's trees keep clear of the ways units walk into
  //  them (`WALKWAY`, as the Wonder does), from its middle to where each city's units stand, and of the ways they walk
  //  to its other neighbours (`WALK_ROOM`), from its middle to theirs.
  const lanesFrom = (x: number, y: number) =>
      (
        [
          [1, 0],
          [0, 1],
        ] as const
      ).map(
        ([dx, dy]) =>
          [
            [x + 0.5, y + 0.5],
            [x + dx + 0.5, y + dy + 0.5 + IN_FRONT_OF_CITY],
          ] as const
      ),
    pathsFrom = (x: number, y: number) =>
      (
        [
          [-1, 0],
          [0, -1],
        ] as const
      ).map(
        ([dx, dy]) =>
          [
            [x + 0.5, y + 0.5],
            [x + dx + 0.5, y + dy + 0.5],
          ] as const
      ),
    groves = Array.from({ length: 30 }, (_, at) => {
      const x = at % 15,
        y = Math.floor(at / 15),
        laid = soup();

      layOverlay(
        {
          ...overlayFor(square(['Irrigation'], { terrain: 'Hills' }), [])!,
          wonder: { name: 'Pyramids', kind: 'land' },
          beside: [
            [1, 0],
            [0, 1],
          ],
          walks: [
            [1, 0],
            [0, 1],
            [-1, 0],
            [0, -1],
          ],
        },
        {
          ...place(x, y),
          latitude: 0.9,
          plantModel: (kind: string) => `model-${kind}`,
          plantReach: () => REACH,
        },
        laid
      );

      const trees = (['apple', 'olive'] as const).flatMap((kind) => {
        const numbers = laid.plants.get(`model-${kind}`) ?? [];

        return Array.from({ length: numbers.length / PLANT_NUMBERS }, (_, n) =>
          numbers.slice(n * PLANT_NUMBERS, (n + 1) * PLANT_NUMBERS)
        );
      });

      return {
        trees: trees.length,
        astray: trees.filter(
          ([u, , v, tall]) =>
            lanesFrom(x, y).some(
              (lane) => toLine(u!, v!, lane) < WALKWAY + REACH * tall! - 1e-9
            ) ||
            pathsFrom(x, y).some(
              (path) => toLine(u!, v!, path) < WALK_ROOM + REACH * tall! - 1e-9
            )
        ).length,
      };
    });

  expect(
    'on a Wonder’s square, an orchard’s trees keep clear of the ways units walk into the cities beside it and off it',
    [
      groves.reduce((sum, { trees }) => sum + trees, 0) > 0,
      groves.reduce((sum, { astray }) => sum + astray, 0),
    ],
    [true, 0]
  );
}

// Farms and mines (#1335): an irrigated square, or farmland, has a farm's buildings among its fields, and farmland a
//  silo among them; a mine on a mountain is a tunnel's mouth, and elsewhere a headframe over a shaft, with no mouth.
if (share(2)) {
  const coloured = (mesh: ReturnType<typeof overlayMesh>, css: string) => {
      const colour = new Color(css);
      let found = 0;

      for (let at = 0; at < mesh.colours.length; at += 3) {
        found +=
          Math.abs(mesh.colours[at]! - colour.r) +
            Math.abs(mesh.colours[at + 1]! - colour.g) +
            Math.abs(mesh.colours[at + 2]! - colour.b) <
          1e-5
            ? 1
            : 0;
      }

      return found > 0;
    },
    laid = (improvements: string[], terrain = 'Grassland') =>
      overlayMesh(16, 0, [
        {
          overlay: overlayFor(square(improvements, { terrain }), [])!,
          place: place(17, 3),
        },
      ]),
    irrigated = laid(['Irrigation']),
    farmland = laid(['Irrigation', 'Farmland']),
    [farmhouse, , barn, barnRoof, straw, silo] = FARMSTEAD_COLOURS as [
      string,
      string,
      string,
      string,
      string,
      string
    ];

  expect(
    'irrigated, a barn and haystacks; farmland, a silo; a mine, a tunnel’s mouth on a mountain, not on hills',
    [
      coloured(irrigated, barn),
      coloured(irrigated, straw),
      coloured(irrigated, silo),
      coloured(farmland, silo),
      coloured(laid(['Mine'], 'Mountains'), MINE_COLOURS.mouth),
      coloured(laid(['Mine'], 'Hills'), MINE_COLOURS.mouth),
    ],
    [true, true, false, true, true, false]
  );

  type Triangle = {
    points: (readonly [number, number, number])[];
    normals: (readonly [number, number, number])[];
    colour: readonly [number, number, number];
  };

  // What's laid on a square, by itself: its triangles, each its three points, where they are on the land, and its
  //  colour.
  const trianglesOn = (
      overlay: SquareOverlay,
      at: OverlayPlace
    ): Triangle[] => {
      const laid = soup();

      layOverlay(overlay, at, laid);

      return Array.from({ length: laid.positions.length / 9 }, (_, t) => ({
        points: [0, 1, 2].map(
          (k) =>
            [
              laid.positions[t * 9 + k * 3]!,
              laid.positions[t * 9 + k * 3 + 1]!,
              laid.positions[t * 9 + k * 3 + 2]!,
            ] as const
        ),
        normals: [0, 1, 2].map(
          (k) =>
            [
              laid.normals[t * 9 + k * 3]!,
              laid.normals[t * 9 + k * 3 + 1]!,
              laid.normals[t * 9 + k * 3 + 2]!,
            ] as const
        ),
        colour: [
          laid.colours[t * 9]!,
          laid.colours[t * 9 + 1]!,
          laid.colours[t * 9 + 2]!,
        ] as const,
      }));
    },
    isColour =
      (...css: string[]) =>
      ({ colour: [r, g, b] }: Triangle): boolean =>
        css.some((each) => {
          const colour = new Color(each);

          return (
            Math.abs(colour.r - r) +
              Math.abs(colour.g - g) +
              Math.abs(colour.b - b) <
            1e-5
          );
        }),
    // Each solid among `triangles`, a box's twelve in a row, or as many as `each` says (a cone's 16, a cylinder's 32).
    boxesOf = (triangles: Triangle[], each = 12): Triangle[][] => {
      if (triangles.length % each !== 0) {
        failures.push(
          `${triangles.length} triangles aren't solids of ${each} each`
        );
      }

      return Array.from({ length: triangles.length / each }, (_, b) =>
        triangles.slice(b * each, b * each + each)
      );
    },
    // Whether a solid's lowest points are each under the ground, or on it, as `height` has it.
    grounded =
      (height: (u: number, v: number) => number) =>
      (solid: Triangle[]): boolean => {
        const points = pointsIn(solid),
          low = Math.min(...points.map(([, y]) => y));

        return points
          .filter(([, y]) => y < low + 1e-6)
          .every(([u, y, v]) => height(u, v) >= y - 1e-6);
      },
    // A roof: whether its base is at `eaves`, its peak half its width across over that, its faces flat and facing
    //  out; and which way its ridge runs, as a unit (u, v).
    roofOf = (roof: Triangle[], eaves: number) => {
      const points = pointsIn(roof),
        ys = points.map(([, y]) => y),
        [low, high] = [Math.min(...ys), Math.max(...ys)],
        ridge = points.filter(([, y]) => y > high - 1e-6),
        [a, b] = [
          ridge[0]!,
          ridge.find(
            ([u, , v]) => Math.hypot(u - ridge[0]![0], v - ridge[0]![2]) > 1e-4
          )!,
        ],
        along = [b[0] - a[0], b[2] - a[2]],
        length = Math.hypot(along[0]!, along[1]!),
        way = [along[0]! / length, along[1]! / length] as const,
        // How far it reaches across its ridge.
        across =
          Math.max(
            ...points.map(([u, , v]) =>
              Math.abs((u - a[0]) * way[1] - (v - a[2]) * way[0])
            )
          ) * 2,
        middle = [0, 1, 2].map(
          (k) =>
            points.reduce((sum, point) => sum + point[k]!, 0) / points.length
        );

      return {
        based: Math.abs(low - eaves) < 1e-5,
        pitched: Math.abs(high - low - across / 2) < 1e-4,
        flat: roof.every(({ normals: [n, ...rest] }) =>
          rest.every((other) =>
            other.every((x, k) => Math.abs(x - n![k]!) < 1e-4)
          )
        ),
        out: roof.every(
          ({ points: corners, normals: [n] }) =>
            [0, 1, 2].reduce(
              (sum, k) =>
                sum +
                n![k]! *
                  ((corners[0]![k]! + corners[1]![k]! + corners[2]![k]!) / 3 -
                    middle[k]!),
              0
            ) > 0
        ),
        way,
      };
    },
    // How far `points` reach along a way (u, v), and across it.
    reach = (
      points: (readonly [number, number, number])[],
      [wu, wv]: readonly [number, number]
    ) => {
      const along = points.map(([u, , v]) => u * wu + v * wv),
        across = points.map(([u, , v]) => v * wu - u * wv);

      return [
        Math.max(...along) - Math.min(...along),
        Math.max(...across) - Math.min(...across),
      ];
    },
    pointsIn = (triangles: Triangle[]) =>
      triangles.flatMap(({ points }) => points),
    // How far (u, v) is round the triangles, across and along, least and most.
    boundsOf = (triangles: Triangle[]) => {
      const points = pointsIn(triangles);

      return {
        u: [
          Math.min(...points.map(([u]) => u)),
          Math.max(...points.map(([u]) => u)),
        ],
        v: [
          Math.min(...points.map(([, , v]) => v)),
          Math.max(...points.map(([, , v]) => v)),
        ],
      };
    },
    farmsteads = isColour(...FARMSTEAD_COLOURS),
    // Forty squares, each seeded its own way.
    squares = Array.from({ length: 40 }, (_, x) => x);

  // On a mountain whose ridge runs across it north of its middle, so out from its middle isn't always down the
  //  slope: every tunnel faces down it, square to the ridge, away from it; its mouth's face in front of the rock it's
  //  dug into, which rises over it; its mouth, posts, rock, spoil and cart down into the ground at each of their feet,
  //  none hanging over the slope below. On flat ground, each faces out from the square's middle.
  {
    const ridge = (_u: number, v: number) => 0.5 - 0.4 * Math.abs(v - 3.2),
      flat = () => 0.3,
      tunnelOn = (x: number, height: (u: number, v: number) => number) => {
        const at = place(x, 3, { height }),
          triangles = trianglesOn(
            overlayFor(square(['Mine'], { terrain: 'Mountains' }), [])!,
            at
          ),
          coloured = (css: string) => triangles.filter(isColour(css)),
          [mouth] = boxesOf(coloured(MINE_COLOURS.mouth)),
          // Its posts, lower than its lintel.
          posts = boxesOf(coloured(MINE_COLOURS.timber))
            .sort(
              (a, b) =>
                Math.min(...pointsIn(a).map(([, y]) => y)) -
                Math.min(...pointsIn(b).map(([, y]) => y))
            )
            .slice(0, 2),
          rock = coloured(MINE_COLOURS.rock),
          middleOf = (solid: Triangle[]) => {
            const { u, v } = boundsOf(solid);

            return [(u[0]! + u[1]!) / 2, (v[0]! + v[1]!) / 2] as const;
          },
          [mu, mv] = middleOf(mouth!),
          front = posts.map(middleOf),
          // Its frame, between its posts.
          frame = [
            (front[0]![0] + front[1]![0]) / 2,
            (front[0]![1] + front[1]![1]) / 2,
          ] as const,
          // Out from its mouth, through its frame.
          out = [frame[0] - mu, frame[1] - mv],
          way = [
            out[0]! / Math.hypot(out[0]!, out[1]!),
            out[1]! / Math.hypot(out[0]!, out[1]!),
          ] as const,
          // How far forward of its frame, along the way it faces.
          forward = ([u, , v]: readonly [number, number, number]) =>
            (u - frame[0]) * way[0] + (v - frame[1]) * way[1];

        return {
          centre: at.centre,
          frame,
          way,
          // Its mouth's face in front of all of its rock, the rock over the mouth, and the rock's highest at its front,
          //  its face upright behind the mouth, sloping back from there.
          faced:
            Math.max(...pointsIn(mouth!).map(forward)) >
              Math.max(...pointsIn(rock).map(forward)) &&
            Math.max(...pointsIn(rock).map(([, y]) => y)) >
              Math.max(...pointsIn(mouth!).map(([, y]) => y)) &&
            (() => {
              const points = pointsIn(rock),
                high = Math.max(...points.map(([, y]) => y)),
                front = Math.max(...points.map(forward));

              return points
                .filter(([, y]) => y > high - 1e-6)
                .every((point) => forward(point) > front - 1e-6);
            })(),
          // How many of each part it has: its mouth, its posts and lintel, its rock's triangles, its heaps of spoil,
          //  its cart.
          parts: [
            coloured(MINE_COLOURS.mouth).length / 12,
            coloured(MINE_COLOURS.timber).length / 12,
            rock.length,
            coloured(MINE_COLOURS.spoil).length / 16,
            coloured(MINE_COLOURS.iron).length / 12,
          ],
          grounded: [
            mouth!,
            ...posts,
            rock,
            ...boxesOf(coloured(MINE_COLOURS.spoil), 16),
            ...boxesOf(coloured(MINE_COLOURS.iron)),
          ].every(grounded(height)),
        };
      },
      ridged = squares.map((x) => tunnelOn(x, ridge)),
      flats = squares.map((x) => tunnelOn(x, flat)),
      // How far, in degrees, a tunnel faces from a way (u, v).
      off = (
        way: readonly [number, number],
        [u, v]: readonly [number, number]
      ) =>
        (Math.acos(Math.min(1, (way[0] * u + way[1] * v) / Math.hypot(u, v))) *
          180) /
        Math.PI;

    expect(
      'tunnels face down a ridge, away from it, within 12°; on flat ground, out from the middle; dug in, on the ground',
      [
        ridged.filter(
          ({ frame: [, fv], way }) => off(way, [0, Math.sign(fv - 3.2)]) > 12
        ).length,
        flats.filter(
          ({ frame: [fu, fv], centre: [cu, cv], way }) =>
            off(way, [fu - cu, fv - cv]) > 1
        ).length,
        [...ridged, ...flats].filter(({ faced }) => !faced).length,
        ridged.filter(({ grounded }) => !grounded).length,
        [
          ...new Set(
            [...ridged, ...flats].map(({ parts }) => JSON.stringify(parts))
          ),
        ],
      ],
      [0, 0, 0, 0, [JSON.stringify([1, 3, 8, 2, 1])]]
    );
  }

  // On land sloping steeply, one in two: a farm's barn and a mine's engine house have their walls' full height over
  //  the highest of the ground under them, under gabled roofs whose base is at their eaves, peaked at half their width,
  //  their faces flat and facing out, their ridges along the longer side; the haystacks, silo and spoil down into the
  //  ground at their feet. And wherever a farm stands, with room or with railroads every way, its farmhouse is as tall
  //  for its width.
  {
    const slope = (u: number) => 0.1 + 0.5 * u,
      height = (u: number) => slope(u),
      buildings = squares.flatMap((x) => {
        const at = place(x, 3, { height: (u) => height(u) }),
          triangles = [
            ...trianglesOn(overlayFor(square(['Irrigation']), [])!, at),
            ...trianglesOn(
              overlayFor(square(['Irrigation', 'Farmland']), [])!,
              at
            ),
          ],
          mine = trianglesOn(
            overlayFor(square(['Mine'], { terrain: 'Hills' }), [])!,
            at
          ),
          checked = (walls: Triangle[], roof: Triangle[], wall: number) => {
            const points = pointsIn(walls),
              eaves = Math.max(...points.map(([, y]) => y)),
              low = Math.min(...points.map(([, y]) => y)),
              floor = points.filter(([, y]) => y < low + 1e-6),
              { way, ...shape } = roofOf(roof, eaves),
              [along, across] = reach(points, way);

            return {
              ...shape,
              tall:
                eaves - Math.max(...floor.map(([u]) => height(u))) >=
                wall - 1e-6,
              ridged: along > across,
            };
          },
          barns = boxesOf(triangles.filter(isColour(barn)));

        return [
          ...barns.map((walls, index) => {
            // A barn's walls are 0.06 of its size across, 0.045 tall.
            const roof = boxesOf(triangles.filter(isColour(barnRoof)))[index]!,
              [du, dv] = reach(pointsIn(walls), [1, 0]);

            return checked(walls, roof, (0.045 * Math.min(du!, dv!)) / 0.06);
          }),
          // An engine house's walls are 0.05 tall, at a mine's most room, on an open square.
          checked(
            mine.filter(isColour(MINE_COLOURS.engine)),
            mine.filter(isColour(MINE_COLOURS.roof)),
            0.05
          ),
          {
            // A haystack's cylinder and cone, 48 triangles; a silo's cylinder and dome, 72: each's cylinder, its
            //  first 32.
            ...(
              [
                [straw, 48],
                [silo, 72],
              ] as const
            ).reduce(
              (all, [css, each]) => ({
                ...all,
                [css]: boxesOf(triangles.filter(isColour(css)), each)
                  .map((stack) => stack.slice(0, 32))
                  .every(grounded((u) => height(u))),
              }),
              {}
            ),
            spoil: boxesOf(mine.filter(isColour(MINE_COLOURS.spoil)), 16).every(
              grounded((u) => height(u))
            ),
            // The headframe's legs, the four lowest of its timbers, leaning in: each's foot, all of it within 0.01 of
            //  its lowest, down into the ground.
            legs: boxesOf(mine.filter(isColour(MINE_COLOURS.timber)))
              .sort(
                (a, b) =>
                  Math.min(...pointsIn(a).map(([, y]) => y)) -
                  Math.min(...pointsIn(b).map(([, y]) => y))
              )
              .slice(0, 4)
              .every((leg) => {
                const points = pointsIn(leg),
                  low = Math.min(...points.map(([, y]) => y));

                return points
                  .filter(([, y]) => y < low + 0.01)
                  .every(([u, y]) => height(u) >= y - 1e-6);
              }),
            // Two haystacks on the irrigated square, a silo on farmland, two heaps of spoil by the headframe.
            counted:
              triangles.filter(isColour(straw)).length === 2 * 48 &&
              triangles.filter(isColour(silo)).length === 72 &&
              mine.filter(isColour(MINE_COLOURS.spoil)).length === 2 * 16,
          },
        ];
      }),
      // A farmhouse's walls, how much taller than its 0.005 sunk they are for their width (square with the rows), on
      //  flat ground, open or with railroads every way, where it has less room.
      railed = [
        [0, -1],
        [1, -1],
        [1, 0],
        [1, 1],
        [0, 1],
        [-1, 1],
        [-1, 0],
        [-1, -1],
      ].map((offset) =>
        neighbour(offset as [number, number], ['Road', 'Railroad'])
      ),
      farmhouses = squares.flatMap((x) =>
        [
          overlayFor(square(['Irrigation']), [])!,
          overlayFor(square(['Irrigation', 'Road', 'Railroad']), railed)!,
        ].map((overlay) => {
          const walls = pointsIn(
              trianglesOn(overlay, place(x, 3, { height: () => 0.1 })).filter(
                isColour(farmhouse)
              )
            ),
            ys = walls.map(([, y]) => y),
            // Along the fields' rows, which it's square with.
            angle = fieldAngle({
              centre: [x + 0.5, 3.5],
              period: place(x, 3).period,
              heightAt: () => 0.1,
            }),
            [du, dv] = reach(walls, [Math.cos(angle), Math.sin(angle)]);

          return [
            (Math.max(...ys) - Math.min(...ys) - 0.005) / Math.min(du!, dv!),
            Math.min(du!, dv!),
          ];
        })
      ),
      walled = buildings.filter((each) => 'tall' in each) as {
        tall: boolean;
        ridged: boolean;
        based: boolean;
        pitched: boolean;
        flat: boolean;
        out: boolean;
      }[],
      stacked = buildings.filter((each) => !('tall' in each)) as Record<
        string,
        boolean
      >[];

    expect(
      'on a steep slope, barns and engine houses full height, gabled; stacks, silos, spoil grounded; farmhouses alike',
      [
        walled.length,
        (['tall', 'ridged', 'based', 'pitched', 'flat', 'out'] as const).map(
          (key) => walled.filter((each) => !each[key]).length
        ),
        stacked.filter((each) => Object.values(each).some((ok) => !ok)).length,
        new Set(farmhouses.map(([, width]) => width!.toFixed(4))).size > 1,
        Math.max(...farmhouses.map(([ratio]) => ratio!)) -
          Math.min(...farmhouses.map(([ratio]) => ratio!)) <
          1e-4,
      ],
      [squares.length * 3, [0, 0, 0, 0, 0, 0], 0, true, true]
    );
  }

  // At a river's bank or the shore, where the land dips under the water across half the square: a farm's buildings
  //  stand out of the water, every point of them, and there are some; and none where it's all under the water, though
  //  its fields are laid.
  {
    const bank = (_u: number, v: number) => (v - 3.5) * 0.4,
      farms = squares.map((x) =>
        trianglesOn(
          overlayFor(square(['Irrigation']), [])!,
          place(x, 3, { height: bank })
        ).filter(farmsteads)
      ),
      drowned = trianglesOn(
        overlayFor(square(['Irrigation']), [])!,
        place(17, 3, { height: () => -0.01 })
      );

    expect(
      'at the water’s edge, a farm’s buildings stand out of the water; none where it’s all under it, but its fields',
      [
        farms.filter((farm) => farm.length > 0).length > 30,
        farms.filter((farm) =>
          pointsIn(farm).some(([u, , v]) => bank(u, v) < 0)
        ).length,
        drowned.length > 0,
        drowned.filter(farmsteads).length,
        layOverlay(
          overlayFor(square(['Irrigation']), [])!,
          place(17, 3, { height: () => -0.01 }),
          soup()
        ).farm.length,
      ],
      [true, 0, true, 0, 0]
    );
  }

  // Where a city's houses have spread onto the square, no farm's among them; and on every square, the fields' rows stop
  //  short of a farm's farmhouse and barn, and its buildings, and a mine's, stand inside the square, but for a little.
  {
    const bigCity = [
        {
          offset: [-1, 0],
          tile: {
            improvements: [],
            city: { id: 'City-Big', name: 'Big', growth: { size: 20 } },
          },
        } as unknown as OverlayNeighbour,
      ],
      suburb = trianglesOn(
        overlayFor(square(['Irrigation'], { terrain: 'Grassland' }), bigCity)!,
        place(17, 3)
      ),
      // Whether two convex shapes on the ground overlap by more than a hair: no line between them, along any of their
      //  sides' normals (a triangle with no area has none along its sides, so its points are what count).
      overlapping = (
        a: readonly (readonly [number, number])[],
        b: readonly (readonly [number, number])[]
      ) =>
        [a, b].every((shape) =>
          shape.every(([pu, pv], index) => {
            const [qu, qv] = shape[(index + 1) % shape.length]!,
              axis = [qv - pv, pu - qu] as const,
              length = Math.hypot(...axis);

            if (length < 1e-12) {
              return true;
            }

            const on = (points: readonly (readonly [number, number])[]) =>
                points.map(([u, v]) => (u * axis[0] + v * axis[1]) / length),
              p = on(a),
              q = on(b);

            return (
              Math.min(...p) < Math.max(...q) - 1e-6 &&
              Math.min(...q) < Math.max(...p) - 1e-6
            );
          })
        ),
      // A farm's footprints, its farmhouse's, its barn's and its yard's (its haystacks or its silo): those the rows run
      //  over, of each square, at whatever angle its rows lie; and its buildings' triangles as drawn that they run over.
      underRows = squares.flatMap((x) =>
        [['Irrigation'], ['Irrigation', 'Farmland']].map((improvements) => {
          const overlay = overlayFor(square(improvements), [])!,
            { farm } = layOverlay(overlay, place(x, 3), soup()),
            laid = trianglesOn(overlay, place(x, 3)),
            onGround = (triangles: Triangle[]) =>
              triangles.map(({ points }) =>
                points.map(([u, , v]) => [u, v] as const)
              ),
            rows = onGround(laid.filter((triangle) => !farmsteads(triangle))),
            buildings = onGround(laid.filter(farmsteads));

          return [
            farm.filter((corners) =>
              rows.some((row) => overlapping(row, corners))
            ).length,
            buildings.filter((building) =>
              rows.some((row) => overlapping(row, building))
            ).length,
          ];
        })
      ),
      // How far round from the fields' rows each farm's barn's sides lie, a quarter turn round, at the most.
      skew = Math.max(
        ...squares.flatMap((x) =>
          [['Irrigation'], ['Irrigation', 'Farmland']].map((improvements) => {
            const [, barn] = layOverlay(
                overlayFor(square(improvements), [])!,
                place(x, 3),
                soup()
              ).farm,
              [[au, av], [bu, bv]] = barn as [
                readonly [number, number],
                readonly [number, number]
              ],
              off =
                Math.atan2(bv - av, bu - au) -
                fieldAngle({
                  centre: [x + 0.5, 3.5],
                  period: place(x, 3).period,
                  heightAt: (u, v) => place(x, 3).heightAt(u, v),
                }),
              quarter = Math.PI / 2;

            return Math.abs(off - Math.round(off / quarter) * quarter);
          })
        )
      ),
      // How far past its square's edges what's laid on a square reaches, at the most.
      past = (
        overlay: SquareOverlay,
        keep: (triangle: Triangle) => boolean = () => true
      ) =>
        Math.max(
          ...squares.map((x) => {
            const kept = trianglesOn(overlay, place(x, 3)).filter(keep),
              { u, v } = boundsOf(kept);

            // Nothing kept is as far out as can be, so it fails.
            return kept.length === 0
              ? Infinity
              : Math.max(x - u[0]!, u[1]! - (x + 1), 3 - v[0]!, v[1]! - 4);
          })
        ),
      // Whether (u, v) is inside a footprint, its corners in order round it, or on its edge.
      inside = (
        corners: readonly (readonly [number, number])[],
        [u, v]: readonly [number, number]
      ) => {
        const sides = corners.map(([au, av], index) => {
          const [bu, bv] = corners[(index + 1) % corners.length]!;

          return (bu - au) * (v - av) - (bv - av) * (u - au);
        });

        return (
          sides.every((side) => side > -1e-9) ||
          sides.every((side) => side < 1e-9)
        );
      },
      // A farm's three footprints, its farmhouse's, its barn's and its yard's, which its fields keep clear of: of each
      //  square's farm, irrigated and farmland, how many there are, and how many points of its buildings are outside
      //  all of them.
      footprints = squares.flatMap((x) =>
        [['Irrigation'], ['Irrigation', 'Farmland']].map((improvements) => {
          const laid = soup(),
            { farm } = layOverlay(
              overlayFor(square(improvements), [])!,
              place(x, 3),
              laid
            ),
            points: [number, number][] = [];

          for (let at = 0; at < laid.positions.length; at += 3) {
            if (
              farmsteads({
                points: [],
                normals: [],
                colour: [
                  laid.colours[at]!,
                  laid.colours[at + 1]!,
                  laid.colours[at + 2]!,
                ],
              })
            ) {
              points.push([laid.positions[at]!, laid.positions[at + 2]!]);
            }
          }

          return [
            farm.length,
            points.length > 0,
            points.filter(
              (point) => !farm.some((corners) => inside(corners, point))
            ).length,
          ];
        })
      );

    expect(
      'no farm among a city’s houses; rows stop short of a farm, its footprints and its buildings as drawn; its buildings square with the rows; farms and mines inside their square, but for a little',
      [
        suburb.some(isColour(...ROOFS)),
        suburb.filter(farmsteads).length,
        layOverlay(
          overlayFor(
            square(['Irrigation'], { terrain: 'Grassland' }),
            bigCity
          )!,
          place(17, 3),
          soup()
        ).farm.length,
        underRows.reduce((sum, [each]) => sum + each!, 0),
        underRows.reduce((sum, [, each]) => sum + each!, 0),
        skew < 1e-9,
        past(overlayFor(square(['Mine']), [])!) <= 0.03,
        past(
          overlayFor(square(['Mine'], { terrain: 'Mountains' }), [])!,
          isColour(...Object.values(MINE_COLOURS))
        ) <= 0.03,
        past(overlayFor(square(['Irrigation']), [])!) <= 0.03,
        [...new Set(footprints.map((each) => JSON.stringify(each)))],
      ],
      [true, 0, 0, 0, 0, true, true, true, true, [JSON.stringify([3, true, 0])]]
    );
  }

  // Fortresses and airbases (#1335), on 40 squares each, on land sloping two ways.
  //  - A fortress: its walls and towers stand on the ground, the walls their full height over the highest of it, all
  //    clear of the unit's stand. It has a gate wherever a road leaves through its walls, flanked by two towers, or in
  //    its south wall where none does; where a road leaves through a corner, the corner's open, with no tower. So it
  //    has four corner towers and two gate towers with no road, four and four with a road east and west, and three
  //    and two with a road through a corner. And a road or railroad leaving any of eight ways has none of its walls
  //    or towers in its way, across its width, its ballast's for a railroad.
  //  - An airbase: its markings on its runway; its hangar, its doors and its control tower off it, its doors facing it;
  //    the hangar's walls and the tower's shaft on the ground.
  {
    const slope = (u: number, v: number) => 0.1 + 0.25 * u + 0.15 * v,
      laidOn = (
        x: number,
        improvements: string[],
        around: OverlayNeighbour[]
      ) =>
        trianglesOn(
          overlayFor(square(improvements, { terrain: 'Plains' }), around)!,
          place(x, 3, { height: slope })
        ),
      // Runs of triangles in `css`, one after another, as laid.
      runsOf = (triangles: Triangle[], css: string): Triangle[][] => {
        const runs: Triangle[][] = [];
        let run: Triangle[] = [];

        triangles.forEach((triangle) => {
          if (isColour(css)(triangle)) {
            run.push(triangle);
          } else if (run.length > 0) {
            runs.push(run);
            run = [];
          }
        });

        if (run.length > 0) {
          runs.push(run);
        }

        return runs;
      },
      roadsTo = (...offsets: [number, number][]) =>
        offsets.map((offset) => neighbour(offset, ['Road'])),
      fortresses = (
        [
          ['open', ['Fortress'], [], [4, 2]],
          [
            'east and west',
            ['Fortress', 'Road'],
            roadsTo([1, 0], [-1, 0]),
            [4, 4],
          ],
          ['a corner', ['Fortress', 'Road'], roadsTo([1, 1]), [3, 2]],
        ] as [string, string[], OverlayNeighbour[], [number, number]][]
      ).map(([name, improvements, around, [cornered, gated]]) =>
        squares.map((x) => {
          const triangles = laidOn(x, improvements, around),
            [cu, cv] = place(x, 3).centre,
            half = 0.5 * FORTRESS.half,
            // Its stone, each a box (12 triangles) or a round tower (a cylinder's 32), which comes after any boxes in a
            //  run of stone.
            stones = runsOf(triangles, FORTRESS_COLOURS.stone).flatMap(
              (run) => {
                const boxes =
                  run.length % 12 === 0 ? run.length : run.length - 32;

                return [
                  ...boxesOf(run.slice(0, boxes)),
                  ...(boxes < run.length ? [run.slice(boxes)] : []),
                ];
              }
            ),
            towers = stones.filter((solid) => solid.length === 32),
            // Its walls and its gates' towers: boxes taller than a merlon.
            walls = stones.filter((solid) => {
              const ys = pointsIn(solid).map(([, y]) => y);

              return (
                solid.length === 12 && Math.max(...ys) - Math.min(...ys) > 0.04
              );
            }),
            fortress = triangles.filter(
              isColour(FORTRESS_COLOURS.stone, FORTRESS_COLOURS.slate)
            ),
            // Stone in the middle of its south wall, and of its north.
            stoneAt = (wall: number) =>
              fortress.some(({ points }) => {
                const [u, , v] = [0, 1, 2].map(
                  (k) => points.reduce((sum, point) => sum + point[k]!, 0) / 3
                );

                return (
                  Math.abs(u! - cu) < FORTRESS.gate / 2 - 0.005 &&
                  Math.abs(v! - (cv + wall * half)) < FORTRESS.thick
                );
              });

          return {
            name,
            // Its corner towers, each a cylinder; its gates' towers, each under a four-sided roof, 8 triangles.
            roofs:
              towers.length === cornered &&
              runsOf(triangles, FORTRESS_COLOURS.slate)
                .map((run) => run.length)
                .reduce((sum, each) => sum + (each === 8 ? 1 : 0), 0) === gated,
            grounded: [...walls, ...towers].every(grounded(slope)),
            tall: walls.every((wall) => {
              const points = pointsIn(wall),
                low = Math.min(...points.map(([, y]) => y)),
                top = Math.max(...points.map(([, y]) => y));

              return points
                .filter(([, y]) => y < low + 1e-6)
                .every(([u, , v]) => top >= slope(u, v) + FORTRESS.tall - 1e-6);
            }),
            clear: pointsIn(fortress).every(
              ([u, , v]) => Math.hypot(u - cu, v - cv) >= 0.22
            ),
            // Open in the middle of its south wall, walled in the middle of its north, with no road.
            gate: name !== 'open' || (!stoneAt(1) && stoneAt(-1)),
          };
        })
      ),
      airbases = [[], roadsTo([0, -1])].flatMap((around) =>
        squares.map((x) => {
          const triangles = laidOn(
              x,
              around.length > 0 ? ['Airbase', 'Road'] : ['Airbase'],
              around
            ),
            [cu, cv] = place(x, 3).centre,
            runway = cv + RUNWAY.south,
            off = (u: number, v: number) => Math.abs(v - runway),
            coloured = (css: string) =>
              pointsIn(triangles.filter(isColour(css))),
            mean = (points: (readonly [number, number, number])[]) =>
              points.reduce((sum, [u, , v]) => sum + off(u, v), 0) /
              points.length,
            { hangar, roof, door, glass, marking } = AIRBASE_COLOURS,
            buildings = [hangar, roof, door, glass].flatMap(coloured),
            boxes = boxesOf(triangles.filter(isColour(hangar)));

          return {
            marked:
              coloured(marking).length > 0 &&
              coloured(marking).every(
                ([u, , v]) =>
                  off(u, v) <= RUNWAY.wide / 2 + 1e-6 &&
                  Math.abs(u - cu) <= 0.5 * RUNWAY.reach + 1e-6
              ),
            off: buildings.every(
              ([u, , v]) => off(u, v) >= RUNWAY.wide / 2 - 1e-6
            ),
            facing: mean(coloured(door)) < mean(coloured(roof)),
            vaulted: coloured(roof).length === 32 * 3,
            // Its control tower's cab off its apron, the tarmac laid at the apron's lift.
            clear: (() => {
              const apron = triangles.filter(
                  (triangle) =>
                    isColour(AIRBASE_COLOURS.tarmac)(triangle) &&
                    triangle.points.every(
                      ([u, y, v]) =>
                        Math.abs(y - slope(u, v) - LIFT.apron) < 1e-6
                    )
                ),
                a = boundsOf(apron),
                c = boundsOf(triangles.filter(isColour(glass)));

              return (
                apron.length > 0 &&
                (a.u[1]! <= c.u[0]! ||
                  c.u[1]! <= a.u[0]! ||
                  a.v[1]! <= c.v[0]! ||
                  c.v[1]! <= a.v[0]!)
              );
            })(),
            // The hangar's walls and the tower's shaft, on the ground; the tower's roof, the thinnest, isn't.
            grounded:
              boxes.length === 3 &&
              boxes
                .map((each): [Triangle[], number] => {
                  const ys = pointsIn(each).map(([, y]) => y);

                  return [each, Math.max(...ys) - Math.min(...ys)];
                })
                .sort((a, b) => b[1] - a[1])
                .slice(0, 2)
                .every(([each]) => grounded(slope)(each)),
          };
        })
      );

    // How far (u, v) is from the segment `a`-`b`.
    const distanceToSegment = (
      [u, v]: readonly [number, number],
      [au, av]: readonly [number, number],
      [bu, bv]: readonly [number, number]
    ) => {
      const du = bu - au,
        dv = bv - av,
        t = Math.max(
          0,
          Math.min(1, ((u - au) * du + (v - av) * dv) / (du * du + dv * dv))
        );

      return Math.hypot(u - (au + du * t), v - (av + dv * t));
    };

    // A road, or a railroad, leaving each of eight ways, on 10 squares each: how many of a fortress's walls' and
    //  towers' points are within its half-width (`ROAD_HALF`, the ballast's `BALLAST_HALF`) of its middle.
    const inTheWay = (
      [
        [0, -1],
        [1, -1],
        [1, 0],
        [1, 1],
        [0, 1],
        [-1, 1],
        [-1, 0],
        [-1, -1],
      ] as [number, number][]
    ).flatMap((offset) =>
      (['road', 'railroad'] as const).map((kind) =>
        squares.slice(0, 10).reduce((sum, x) => {
          const at = place(x, 3, { height: slope }),
            // Its one way, as it bends, a railroad's as a road's.
            middle: (readonly [number, number])[] = roadHalf(at, offset).points,
            half = kind === 'road' ? 0.035 : 0.05,
            improvements =
              kind === 'road'
                ? ['Fortress', 'Road']
                : ['Fortress', 'Road', 'Railroad'];

          return (
            sum +
            pointsIn(
              trianglesOn(
                overlayFor(square(improvements, { terrain: 'Plains' }), [
                  neighbour(offset, improvements.slice(1)),
                ])!,
                at
              ).filter(isColour(FORTRESS_COLOURS.stone, FORTRESS_COLOURS.slate))
            ).filter(([u, , v]) =>
              middle
                .slice(1)
                .some(
                  (point, index) =>
                    distanceToSegment([u, v], middle[index]!, point) <
                    half - 1e-6
                )
            ).length
          );
        }, 0)
      )
    );

    expect(
      'a road or railroad through a fortress, any of eight ways, has none of its walls or towers in its way',
      inTheWay,
      inTheWay.map(() => 0)
    );

    // On the hex grid, on an even row and an odd, a road or a railroad leaving each of its six ways: none of a
    //  fortress's walls or towers in its way, and no gate's tower in a corner's.
    {
      const width = 12,
        height = 10,
        { layout } = new Land(
          new World({
            _: 'World',
            __: ['World', 'DataObject'],
            id: 'world',
            width,
            height,
            topologyId: 'hex-odd-r',
            tiles: Array.from({ length: width * height }, (_, index) => ({
              x: index % width,
              y: Math.floor(index / width),
              terrain: { _: 'Plains', __: ['Plains'], features: [] },
              improvements: [],
              units: [],
              city: null,
            })) as never,
          })
        ),
        hexAt = (x: number, y: number): OverlayPlace => {
          const outline = layout.outline(x, y);

          return {
            ...place(x, y, { height: () => 0.1 }),
            centre: layout.centre(x, y),
            toward: ([dx, dy]) => layout.centre(x + dx, y + dy),
            outline,
            owns: (u, v) => {
              const [tx, ty] = layout.tileAt(u, v);

              return tx === x && ty === y;
            },
          };
        },
        // Each row's six neighbours, by offset: odd rows shifted right.
        ways = (y: number): [number, number][] =>
          y % 2 === 0
            ? [
                [-1, -1],
                [0, -1],
                [1, 0],
                [0, 1],
                [-1, 1],
                [-1, 0],
              ]
            : [
                [0, -1],
                [1, -1],
                [1, 0],
                [1, 1],
                [0, 1],
                [-1, 0],
              ],
        faults = [4, 5].flatMap((y) =>
          ways(y).flatMap((offset) =>
            (['road', 'railroad'] as const).map((kind) => {
              const at = hexAt(5, y),
                // Its one way, as it bends, a railroad's as a road's.
                middle: (readonly [number, number])[] = roadHalf(
                  at,
                  offset
                ).points,
                half = kind === 'road' ? 0.035 : 0.05,
                improvements =
                  kind === 'road'
                    ? ['Fortress', 'Road']
                    : ['Fortress', 'Road', 'Railroad'],
                triangles = trianglesOn(
                  overlayFor(square(improvements, { terrain: 'Plains' }), [
                    neighbour(offset, improvements.slice(1)),
                  ])!,
                  at
                ),
                inWay = pointsIn(
                  triangles.filter(
                    isColour(FORTRESS_COLOURS.stone, FORTRESS_COLOURS.slate)
                  )
                ).filter(([u, , v]) =>
                  middle
                    .slice(1)
                    .some(
                      (point, index) =>
                        distanceToSegment([u, v], middle[index]!, point) <
                        half - 1e-6
                    )
                ).length,
                stones = runsOf(triangles, FORTRESS_COLOURS.stone).flatMap(
                  (run) => {
                    const boxes =
                      run.length % 12 === 0 ? run.length : run.length - 32;

                    return [
                      ...boxesOf(run.slice(0, boxes)),
                      ...(boxes < run.length ? [run.slice(boxes)] : []),
                    ];
                  }
                ),
                corners = stones
                  .filter((solid) => solid.length === 32)
                  .map(boundsOf),
                // Gates' towers: boxes taller than the walls, on flat ground.
                gateTowers = stones
                  .filter((solid) => {
                    const ys = pointsIn(solid).map(([, y]) => y);

                    return (
                      solid.length === 12 &&
                      Math.max(...ys) - Math.min(...ys) > FORTRESS.tall + 0.015
                    );
                  })
                  .map(boundsOf),
                crowded = gateTowers.filter((g) =>
                  corners.some(
                    (c) =>
                      g.u[0]! < c.u[1]! - 1e-6 &&
                      c.u[0]! < g.u[1]! - 1e-6 &&
                      g.v[0]! < c.v[1]! - 1e-6 &&
                      c.v[0]! < g.v[1]! - 1e-6
                  )
                ).length;

              return inWay + crowded;
            })
          )
        );

      expect(
        'on the hex grid, a road or railroad any way through a fortress has nothing in its way, no tower in another',
        faults,
        faults.map(() => 0)
      );
    }

    // A city's walls (#1170's `walled`, spec §7.3), on land sloping each of 16 ways round (where they stand hangs on its
    //  middle, its units and its streets alone, not the square, so one square does; the slope lifts them and steps
    //  them), with no streets, one east and west, one north-east, and one every way: none unwalled. Walled, every stone
    //  and slate of them in the ring its sprawl keeps for them (`WALLS`), so clear of its buildings and the houses round it, and clear of the room kept for the
    //  unit in front of its buildings, where they're open; their walls and towers on the ground, the walls their full
    //  height over the highest of it; nothing of them in the way of a street, a gate's tower each side of each, and
    //  each side of the front; and six round towers between the ways the streets can go, the two in front, where it's
    //  open, left out. A city by the sea has none of them in it, and some on its land.
    {
      const walledCity = (walled: boolean) =>
          ({
            ...square(['Road'], { terrain: 'Plains' }),
            city: {
              id: 'City-Walled',
              name: 'Walled',
              growth: { size: 8 },
              walled,
            },
          } as unknown as Parameters<typeof overlayFor>[0]),
        everyWay: [number, number][] = [
          [0, -1],
          [1, -1],
          [1, 0],
          [1, 1],
          [0, 1],
          [-1, 1],
          [-1, 0],
          [-1, -1],
        ],
        stoneOrSlate = isColour(FORTRESS_COLOURS.stone, FORTRESS_COLOURS.slate),
        // Sixteen ways round, a sixteenth of a turn apart, east first.
        turns = Array.from({ length: 16 }, (_, index) => (index * Math.PI) / 8),
        // Land on the square at (0, 3) rising toward `angle`, `rise` for each step across it: as steeply as `slope`
        //  does, unless said.
        slopeOn =
          (angle: number, rise = 0.3, base = 0.4) =>
          (u: number, v: number): number =>
            base +
            rise * (Math.cos(angle) * (u - 0.5) + Math.sin(angle) * (v - 3.5)),
        // Each slope round.
        slopes = turns.map((angle) => ({ x: 0, height: slopeOn(angle) })),
        // Its stone, each a box (12 triangles) or a round tower (a cylinder's 32), after any boxes in a run.
        stonesOf = (triangles: Triangle[]) =>
          runsOf(triangles, FORTRESS_COLOURS.stone).flatMap((run) => {
            const boxes = run.length % 12 === 0 ? run.length : run.length - 32;

            return [
              ...boxesOf(run.slice(0, boxes)),
              ...(boxes < run.length ? [run.slice(boxes)] : []),
            ];
          }),
        heightOf = (solid: Triangle[]) => {
          const ys = pointsIn(solid).map(([, y]) => y);

          return Math.max(...ys) - Math.min(...ys);
        },
        // A box's top, across the ground, its corners in order round it.
        topOf = (solid: Triangle[]): [number, number][] => {
          const points = pointsIn(solid),
            high = Math.max(...points.map(([, y]) => y)),
            corners = points
              .filter(([, y]) => y > high - 1e-6)
              .map(([u, , v]): [number, number] => [u, v])
              .filter(
                (corner, index, all) =>
                  all.findIndex(
                    (other) =>
                      Math.hypot(other[0] - corner[0], other[1] - corner[1]) <
                      1e-9
                  ) === index
              ),
            mu = corners.reduce((sum, [u]) => sum + u, 0) / corners.length,
            mv = corners.reduce((sum, [, v]) => sum + v, 0) / corners.length;

          return corners.sort(
            (a, b) =>
              Math.atan2(a[1] - mv, a[0] - mu) -
              Math.atan2(b[1] - mv, b[0] - mu)
          );
        },
        // Whether (u, v) is inside the shape round `corners`, its edges included.
        within = (corners: [number, number][], [u, v]: [number, number]) =>
          [1, -1].some((sign) =>
            corners.every((a, index) => {
              const b = corners[(index + 1) % corners.length]!;

              return (
                sign *
                  ((b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0])) >=
                -1e-12
              );
            })
          ),
        // How far across the ground the box `solid`'s top reaches, at the most, along a side.
        longest = (solid: Triangle[]) => {
          const corners = topOf(solid);

          return Math.max(
            ...corners.map((a, index) => {
              const b = corners[(index + 1) % corners.length]!;

              return Math.hypot(b[0] - a[0], b[1] - a[1]);
            })
          );
        },
        // How many round towers there are, and whether every tower stands over the stone within it: none of the walls
        //  or their merlons comes out of it. Or -1, where one doesn't.
        roundOver = (stones: Triangle[][]) =>
          towersOver(stones)
            ? stones.filter((solid) => solid.length === 32).length
            : -1,
        // As `roundOver`, for a city on the land at `at`, with roads to `around`: but -2 where a street to one of them
        //  isn't laid, or a gate has no tower each side, the front one too, each under a four-sided roof, 8 triangles.
        steepOver = (at: OverlayPlace, around: OverlayNeighbour[]) => {
          const plan = overlayFor(walledCity(true), around)!,
            triangles = trianglesOn(plan, at),
            [cu, cv] = at.centre;

          return sprawl(at, plan.city!, [cu, cv + IN_FRONT_OF_CITY]).streets
            .length === around.length &&
            runsOf(triangles, FORTRESS_COLOURS.slate).filter(
              (run) => run.length === 8
            ).length ===
              2 * (around.length + 1)
            ? roundOver(stonesOf(triangles))
            : -2;
        },
        // Whether every tower stands over the stone within it: none of the walls or their merlons comes out of it.
        towersOver = (stones: Triangle[][]) =>
          stones
            .filter(
              (solid) =>
                solid.length === 32 ||
                (heightOf(solid) > 0.04 && longest(solid) < 0.04)
            )
            .every((tower) => {
              const top = Math.max(...pointsIn(tower).map(([, y]) => y)),
                round = tower.length === 32,
                { u, v } = boundsOf(tower),
                [tu, tv] = [(u[0]! + u[1]!) / 2, (v[0]! + v[1]!) / 2],
                corners = round ? [] : topOf(tower);

              return stones
                .filter((other) => other !== tower)
                .every((other) => {
                  // Through a round tower, a box may have no corner in it: any whose top comes as near its middle as
                  //  it reaches, but for one that only grazes it, by less than a thousandth of a tile.
                  const sides =
                      round && other.length === 12 ? topOf(other) : [],
                    through =
                      sides.length > 0 &&
                      (within(sides, [tu, tv]) ||
                        sides.some(
                          (corner, index) =>
                            distanceToSegment(
                              [tu, tv],
                              corner,
                              sides[(index + 1) % sides.length]!
                            ) <
                            CITY_WALLS.tower - 1e-3
                        ));

                  return pointsIn(other)
                    .filter(
                      ([pu, , pv]) =>
                        through ||
                        (round
                          ? Math.hypot(pu - tu, pv - tv) <
                            CITY_WALLS.tower - 1e-6
                          : within(corners, [pu, pv]))
                    )
                    .every(([, y]) => y <= top + 1e-6);
                });
            }),
        // What's asked of the walls round a city at `at`, on land `slope` high, with roads to `around`: its front
        //  `widened`, joined with the gates either side; and with `gated` gates' towers and `rounded` round ones.
        checkedOn = (
          at: OverlayPlace,
          slope: (u: number, v: number) => number,
          around: OverlayNeighbour[],
          widened: boolean,
          gated: number,
          rounded: number
        ) => {
          const [cu, cv] = at.centre,
            units: [number, number] = [cu, cv + IN_FRONT_OF_CITY],
            plan = overlayFor(walledCity(true), around)!,
            triangles = trianglesOn(plan, at),
            walls = triangles.filter(stoneOrSlate),
            points = pointsIn(walls),
            { streets } = sprawl(at, plan.city!, units),
            stones = stonesOf(triangles),
            towers = stones.filter((solid) => solid.length === 32),
            // Its walls and its gates' towers: boxes taller than a merlon.
            upright = stones.filter(
              (solid) => solid.length === 12 && heightOf(solid) > 0.04
            ),
            merlons = stones.filter(
              (solid) => solid.length === 12 && heightOf(solid) < 0.03
            ),
            // Its lengths of wall, by how far round the ring each is.
            lengths = upright
              .filter((solid) => longest(solid) > 0.05)
              .map((solid): [number, Triangle[]] => {
                const { u, v } = boundsOf(solid);

                return [
                  Math.atan2(
                    (v[0]! + v[1]!) / 2 - cv,
                    (u[0]! + u[1]!) / 2 - cu
                  ),
                  solid,
                ];
              })
              .sort((a, b) => a[0] - b[0]),
            roofs = runsOf(triangles, FORTRESS_COLOURS.slate).map(
              (run) => run.length
            );

          return {
            unwalled:
              overlayFor(walledCity(false), around)!.city!.walled ===
                undefined &&
              trianglesOn(overlayFor(walledCity(false), around)!, at).filter(
                stoneOrSlate
              ).length === 0,
            ringed:
              points.length > 0 &&
              points.every(([u, , v]) => {
                const out = Math.hypot(u - cu, v - cv);

                return (
                  out >= WALLS.radius - WALLS.thickness - 1e-6 &&
                  out <= WALLS.radius + WALLS.thickness + 1e-6
                );
              }),
            // Open in front as far as the room kept for its units, and no further: with streets every way, its
            //  front's wider, joined with those either side.
            clear:
              points.every(
                ([u, , v]) =>
                  Math.hypot(u - units[0], v - units[1]) >= UNIT_ROOM + GAP
              ) &&
              (widened ||
                Math.min(
                  ...points.map(([u, , v]) =>
                    Math.hypot(u - units[0], v - units[1])
                  )
                ) <=
                  UNIT_ROOM + GAP + 0.01),
            // Merlons along the outer edge of its walls.
            outward:
              merlons.length > 0 &&
              merlons.every((merlon) => {
                const { u, v } = boundsOf(merlon);

                return (
                  Math.hypot(
                    (u[0]! + u[1]!) / 2 - cu,
                    (v[0]! + v[1]!) / 2 - cv
                  ) > WALLS.radius
                );
              }),
            // Each length meeting the next round the ring on the outside: just inside its outer face, halfway
            //  between them, the one or the other.
            joined: lengths
              .slice(1)
              .map(
                (each, index): [[number, Triangle[]], [number, Triangle[]]] => [
                  lengths[index]!,
                  each,
                ]
              )
              .filter(([[before], [angle]]) => angle - before < 0.3)
              .every(([[before, other], [angle, solid]]) => {
                const halfway = (angle + before) / 2,
                  out = WALLS.radius + CITY_WALLS.thick / 2 - 0.002,
                  at: [number, number] = [
                    cu + Math.cos(halfway) * out,
                    cv + Math.sin(halfway) * out,
                  ];

                return within(topOf(solid), at) || within(topOf(other), at);
              }),
            grounded: [...upright, ...towers].every(grounded(slope)),
            tall: upright.every((wall) => {
              const each = pointsIn(wall),
                low = Math.min(...each.map(([, y]) => y)),
                top = Math.max(...each.map(([, y]) => y));

              return each
                .filter(([, y]) => y < low + 1e-6)
                .every(
                  ([u, , v]) => top >= slope(u, v) + CITY_WALLS.tall - 1e-6
                );
            }),
            gated:
              streets.length === around.length &&
              points.every(
                ([u, , v]) =>
                  !streets.some(
                    ([from, to]) =>
                      distanceToSegment([u, v], from, to) < STREET / 2
                  )
              ),
            // Its gates' towers, each under a four-sided roof, 8 triangles; its round towers, each a cylinder under
            //  a cone, 16: one between each two of its ways out, but those in front.
            towers:
              roofs.filter((each) => each === 8).length === gated &&
              roofs.filter((each) => each === 16).length === rounded &&
              towers.length === rounded,
          };
        },
        cases = (
          [
            ['no streets', [], 2],
            ['east and west', roadsTo([1, 0], [-1, 0]), 6],
            // One way alone, so a gate turned the wrong way round the ring is found.
            ['north-east', roadsTo([1, -1]), 4],
            // The streets south, south-east and south-west open into its front, one gate.
            ['every way', roadsTo(...everyWay), 2 * 6],
          ] as [string, OverlayNeighbour[], number][]
        ).map(([name, around, gated]) =>
          slopes.map(({ x, height: slope }) =>
            checkedOn(
              place(x, 3, { height: slope }),
              slope,
              around,
              name === 'every way',
              gated,
              6
            )
          )
        ),
        // On land rising steeply both ways, and each of 16 ways round, with no streets and with them east and west:
        //  every tower over the walls and merlons within it, and six round towers, as on gentler land.
        steep = [
          (u: number, v: number) => 0.1 + 0.6 * u + 0.35 * v,
          (u: number, v: number) => 3 + 1.2 * u - 0.8 * v,
          // Rising south: with no streets, the lengths beside the tower just south of east are laid round past east,
          //  their angles a turn on, and stand over its own ground.
          (_u: number, v: number) => 3 + 1.2 * v,
          // And rising steeply each of 16 ways round.
          ...turns.map((angle) => slopeOn(angle, 1.2, 3)),
        ].flatMap((height) =>
          [[], roadsTo([1, 0], [-1, 0])].map((around) =>
            steepOver(place(0, 3, { height }), around)
          )
        ),
        // By the sea, its shore 0.3 out from the middle, each of 16 ways round: the land falls under it past the shore,
        //  where with no sea the ring's walled (but in front, south, where it's open).
        byTheSea = turns.map((angle) => {
          const x = 0,
            [cu, cv] = [x + 0.5, 3.5],
            // How far out toward the shore (u, v) is.
            out = (u: number, v: number) =>
              Math.cos(angle) * (u - cu) + Math.sin(angle) * (v - cv),
            wallsOn = (height: (u: number, v: number) => number) =>
              pointsIn(
                trianglesOn(
                  overlayFor(walledCity(true), [])!,
                  place(x, 3, { height })
                ).filter(stoneOrSlate)
              ),
            ground = slopeOn(angle + Math.PI / 3),
            points = wallsOn((u, v) =>
              out(u, v) > 0.3 ? -0.05 : ground(u, v)
            );

          return {
            // Its stone reaching past the shore no further than a tower's roof reaches from its middle, and some of
            //  it on the land on the far side.
            ashore:
              points.every(([u, , v]) => out(u, v) <= 0.3 + 0.03) &&
              points.some(([u, , v]) => out(u, v) < -0.3),
            // With no sea, walls past where the shore would be: so the sea's what keeps them off it. Every way but due
            //  south, where its front's open. Narrowly: there, its gates' towers either side of the front reach 0.34
            //  out of the 0.35 this looks past, and due north, those on the far side 0.31 back of the 0.3 asked for;
            //  so a larger gate's tower, or more room for its units, may need these moving.
            past: wallsOn(ground).some(([u, , v]) => out(u, v) > 0.3 + 0.05),
          };
        });

      // On the hex and diamond grids, on an even row and an odd, with a street out each of its ways, and one
      //  north-east alone: every stone and slate in the ring, nothing in a street's way, no round tower in a gate's
      //  tower; and a round tower between each two of its ways, but where its front's open: five of six on hex, six of
      //  eight on the diamonds.
      const width = 12,
        height = 10,
        gridOf = (topologyId: TopologyId) => {
          const world = new World({
              _: 'World',
              __: ['World', 'DataObject'],
              id: 'world',
              width,
              height,
              topologyId,
              tiles: Array.from({ length: width * height }, (_, index) => ({
                x: index % width,
                y: Math.floor(index / width),
                terrain: { _: 'Plains', __: ['Plains'], features: [] },
                improvements: [],
                units: [],
                city: null,
              })) as never,
            }),
            topology = world.topology();

          return {
            topologyId,
            layout: new Land(world).layout,
            // The square at (5, `y`)'s ways out, by offset.
            ways: (y: number): [number, number][] =>
              topology
                .directions()
                .map((direction): [number, number] => [
                  ...topology.offset(direction, 5, y),
                ]),
          };
        },
        grids = (['hex-odd-r', 'staggered-iso'] as TopologyId[]).map(gridOf),
        // The way north-east, or as near it as the grid goes: of those north, the furthest east, then the least north.
        northEast = (ways: [number, number][]): [number, number] =>
          ways
            .filter(([, dy]) => dy < 0)
            .sort((a, b) => b[0] - a[0] || b[1] - a[1])[0]!,
        // The square at (5, `y`) on `grid`, on land `height` high.
        gridAt = (
          { layout, ways }: ReturnType<typeof gridOf>,
          y: number,
          height: (u: number, v: number) => number
        ): OverlayPlace => ({
          ...place(5, y, { height }),
          centre: layout.centre(5, y),
          toward: ([dx, dy]) => layout.centre(5 + dx, y + dy),
          outline: layout.outline(5, y),
          owns: (u, v) => {
            const [tx, ty] = layout.tileAt(u, v);

            return tx === 5 && ty === y;
          },
          around: ways(y),
        }),
        // Which two of the ways to `out`, next to each other as they come round `centre`, each of `towers` (by its
        //  bounds) stands halfway between: the first's place among them, or -1 where it's between none.
        gapsOf = (
          [cu, cv]: readonly [number, number],
          out: (readonly [number, number])[],
          towers: ReturnType<typeof boundsOf>[]
        ): number[] => {
          const turn = Math.PI * 2,
            angleTo = ([u, v]: readonly [number, number]) =>
              (Math.atan2(v - cv, u - cu) + turn) % turn,
            ways = out.map(angleTo).sort((a, b) => a - b);

          return towers.map(({ u, v }) => {
            const stands = angleTo([(u[0]! + u[1]!) / 2, (v[0]! + v[1]!) / 2]);

            return ways.findIndex((way, index) => {
              const next = ways[index + 1] ?? ways[0]! + turn,
                off = Math.abs((way + next) / 2 - stands) % turn;

              return Math.min(off, turn - off) < 1e-3;
            });
          });
        },
        // On an even row and an odd, with streets every way, and one to the north-east alone.
        onGrid = grids.flatMap((grid) =>
          [4, 5].flatMap((y) =>
            [grid.ways(y), [northEast(grid.ways(y))]].map((ways) => {
              const at = gridAt(grid, y, () => 0.1),
                [cu, cv] = at.centre,
                plan = overlayFor(walledCity(true), roadsTo(...ways))!,
                triangles = trianglesOn(plan, at),
                points = pointsIn(triangles.filter(stoneOrSlate)),
                { streets } = sprawl(at, plan.city!, [
                  cu,
                  cv + IN_FRONT_OF_CITY,
                ]),
                stones = runsOf(triangles, FORTRESS_COLOURS.stone).flatMap(
                  (run) => {
                    const boxes =
                      run.length % 12 === 0 ? run.length : run.length - 32;

                    return [
                      ...boxesOf(run.slice(0, boxes)),
                      ...(boxes < run.length ? [run.slice(boxes)] : []),
                    ];
                  }
                ),
                round = stones
                  .filter((solid) => solid.length === 32)
                  .map(boundsOf),
                // Gates' towers: boxes taller than the walls, on flat ground.
                gateTowers = stones
                  .filter((solid) => {
                    const ys = pointsIn(solid).map(([, y]) => y);

                    return (
                      solid.length === 12 &&
                      Math.max(...ys) - Math.min(...ys) >
                        CITY_WALLS.tall + 0.015
                    );
                  })
                  .map(boundsOf);

              return {
                round: round.length,
                // Each round tower halfway between two ways out next to each other round it, no two between the same.
                between: gapsOf(
                  at.centre,
                  grid.ways(y).map((way) => at.toward(way)),
                  round
                ).every(
                  (gap, index, all) => gap >= 0 && all.indexOf(gap) === index
                ),
                ringed:
                  points.length > 0 &&
                  points.every(([u, , v]) => {
                    const out = Math.hypot(u - cu, v - cv);

                    return (
                      out >= WALLS.radius - WALLS.thickness - 1e-6 &&
                      out <= WALLS.radius + WALLS.thickness + 1e-6
                    );
                  }),
                gated:
                  streets.length === ways.length &&
                  points.every(
                    ([u, , v]) =>
                      !streets.some(
                        ([from, to]) =>
                          distanceToSegment([u, v], from, to) < STREET / 2
                      )
                  ),
                apart:
                  gateTowers.length > 0 &&
                  !gateTowers.some((g) =>
                    round.some(
                      (c) =>
                        g.u[0]! < c.u[1]! - 1e-6 &&
                        c.u[0]! < g.u[1]! - 1e-6 &&
                        g.v[0]! < c.v[1]! - 1e-6 &&
                        c.v[0]! < g.v[1]! - 1e-6
                    )
                  ),
              };
            })
          )
        ),
        // And there, on land sloping each of four ways, all that's asked of them on the square grid: every way, some
        //  streets open into its front, one gate, as there.
        sloping = grids.map((grid, of) =>
          [4, 5].flatMap((y) =>
            [
              [grid.ways(y), true, [10, 12][of]!] as const,
              [[northEast(grid.ways(y))], false, 4] as const,
            ].flatMap(([ways, widened, gated]) =>
              [0, 1, 2, 3].map((quarter) => {
                const turn = (quarter * Math.PI) / 2 + 0.3,
                  height = (u: number, v: number): number =>
                    3 + 0.3 * (Math.cos(turn) * u + Math.sin(turn) * v);

                return checkedOn(
                  gridAt(grid, y, height),
                  height,
                  roadsTo(...ways),
                  widened,
                  gated,
                  [5, 6][of]!
                );
              })
            )
          )
        ),
        // By the sea on every grid, its shore each of five distances out from the middle, the last just inside the
        //  ring, each of 16 ways round, and with a quay's street down to it and without: of the lengths of wall and
        //  the towers it has with no sea, just those that stand on the land. A length does where both its ends and its
        //  middle are on it, each on the ring; a tower where its middle is. Those a hair from the shore either way
        //  aren't asked.
        shores = [
          {
            at: (height: (u: number, v: number) => number) =>
              place(0, 3, { height }),
            ways: everyWay,
          },
          ...grids.flatMap((grid) =>
            [4, 5].map((y) => ({
              at: (height: (u: number, v: number) => number) =>
                gridAt(grid, y, height),
              ways: grid.ways(y),
            }))
          ),
        ].map(({ at: placed, ways }) => {
          const flat = placed(() => 0.1),
            [cu, cv] = flat.centre,
            // Each length and tower there: the points of it that have to be on land, by what it is and where.
            standing = (at: OverlayPlace, around: OverlayNeighbour[]) => {
              const found = new Map<string, [number, number][]>();

              stonesOf(
                trianglesOn(overlayFor(walledCity(true), around)!, at)
              ).forEach((solid) => {
                const { u, v } = boundsOf(solid),
                  middle: [number, number] = [
                    (u[0]! + u[1]!) / 2,
                    (v[0]! + v[1]!) / 2,
                  ],
                  key = middle.map((n) => n.toFixed(4)).join();

                if (
                  solid.length === 32 ||
                  (heightOf(solid) > 0.04 && longest(solid) < 0.04)
                ) {
                  found.set(`tower ${key}`, [middle]);
                } else if (heightOf(solid) > 0.04) {
                  const angle = Math.atan2(middle[1] - cv, middle[0] - cu),
                    half = Math.atan(
                      longest(solid) / 2 / (WALLS.radius + CITY_WALLS.thick / 2)
                    );

                  found.set(
                    `length ${key}`,
                    [-half, 0, half].map((off): [number, number] => [
                      cu + Math.cos(angle + off) * WALLS.radius,
                      cv + Math.sin(angle + off) * WALLS.radius,
                    ])
                  );
                }
              });

              return found;
            };
          let asked = 0;

          const wrong = [false, true].flatMap((quay) =>
            turns.flatMap((angle) => {
              const out = (u: number, v: number) =>
                  Math.cos(angle) * (u - cu) + Math.sin(angle) * (v - cv),
                // The sea on the tile the shore's way, where it has a quay.
                seaward = ways
                  .map((way): [number, [number, number]] => [
                    out(...flat.toward(way)) /
                      Math.hypot(
                        flat.toward(way)[0] - cu,
                        flat.toward(way)[1] - cv
                      ),
                    way,
                  ])
                  .sort((a, b) => b[0] - a[0])[0]![1],
                around = quay
                  ? [
                      {
                        offset: seaward,
                        tile: {
                          improvements: [],
                          terrain: { _: 'Ocean', features: [] },
                          city: null,
                        },
                      } as unknown as OverlayNeighbour,
                    ]
                  : [],
                inland = standing(flat, around);

              return [0.2, 0.3, 0.36, 0.4, 0.419].flatMap((shore) => {
                const there = standing(
                  placed((u, v) => (out(u, v) > shore ? -0.05 : 0.1)),
                  around
                );

                return [
                  ...[...there.keys()].filter((key) => !inland.has(key)),
                  ...[...inland].flatMap(([key, points]) => {
                    const past = Math.max(
                      ...points.map((point) => out(...point) - shore)
                    );

                    if (Math.abs(past) < 1e-3) {
                      return [];
                    }

                    asked++;

                    return there.has(key) === past < 0 ? [] : [key];
                  }),
                ].map((key) => `${quay} ${angle.toFixed(2)} ${shore} ${key}`);
              });
            })
          );

          return [asked > 1000, wrong.slice(0, 4)];
        }),
        // On hex and diamond land rising steeply, both ways, with no streets, one east and one north-east: every tower
        //  over the walls and merlons within it, and as many round towers as on flat land; by grid, each count once.
        steepGrid = grids.map((grid) => [
          ...new Set(
            [4, 5].flatMap((y) =>
              [
                (u: number, v: number) => 0.1 + 0.6 * u + 0.35 * v,
                (u: number, v: number) => 3 + 1.2 * u - 0.8 * v,
              ].flatMap((height) =>
                [
                  [],
                  roadsTo(grid.ways(y).find(([dx, dy]) => dy === 0 && dx > 0)!),
                  roadsTo(northEast(grid.ways(y))),
                ].map((around) => steepOver(gridAt(grid, y, height), around))
              )
            )
          ),
        ]);

      expect(
        'a city’s walls only where it has them: round its buildings, clear of its units in front, grounded, gated where its streets leave, towered between its ways and over its walls, merlons out, lengths joined; none in the sea; on hex and the diamonds too',
        [
          cases.map((each) =>
            (
              [
                'unwalled',
                'ringed',
                'clear',
                'grounded',
                'tall',
                'gated',
                'towers',
                'outward',
                'joined',
              ] as const
            ).map((key) => each.filter((one) => !one[key]).length)
          ),
          byTheSea.filter(({ ashore }) => !ashore).length,
          byTheSea.flatMap(({ past }, index) => (past ? [] : [index])),
          // Each round tower over the stone within it, and as many as on flat land: six.
          [...new Set(steep)],
          steepGrid,
          sloping.map((each) =>
            (
              [
                'unwalled',
                'ringed',
                'clear',
                'grounded',
                'tall',
                'gated',
                'towers',
                'outward',
                'joined',
              ] as const
            ).map((key) => each.filter((one) => !one[key]).length)
          ),
          shores,
          onGrid.map(({ round }) => round),
          (['ringed', 'gated', 'apart', 'between'] as const).map(
            (key) => onGrid.filter((one) => !one[key]).length
          ),
        ],
        [
          [
            [0, 0, 0, 0, 0, 0, 0, 0, 0],
            [0, 0, 0, 0, 0, 0, 0, 0, 0],
            [0, 0, 0, 0, 0, 0, 0, 0, 0],
            [0, 0, 0, 0, 0, 0, 0, 0, 0],
          ],
          0,
          // Due south, the fifth way round.
          [4],
          [6],
          // Hex, then the diamonds.
          [[5], [6]],
          [
            [0, 0, 0, 0, 0, 0, 0, 0, 0],
            [0, 0, 0, 0, 0, 0, 0, 0, 0],
          ],
          [
            [true, []],
            [true, []],
            [true, []],
            [true, []],
            [true, []],
          ],
          // Hex, then the diamonds: on an even row and an odd, every way and one.
          [5, 5, 5, 5, 6, 6, 6, 6],
          [0, 0, 0, 0],
        ]
      );
    }

    // Each kind laid over the land at a lift of its own, so none lies in another's plane where they cross: the
    //  apron over roads and under ballast, the runway and its markings over the rails.
    {
      const lifts = Object.values(LIFT);

      expect(
        'each kind laid at a lift of its own; the apron between road and ballast, the runway over the rails',
        [
          new Set(lifts).size === lifts.length,
          LIFT.road < LIFT.apron && LIFT.apron < LIFT.ballast,
          LIFT.rail < LIFT.runway && LIFT.runway < LIFT.marking,
        ],
        [true, true, true]
      );
    }

    expect(
      'a fortress grounded, clear of the stand, gated where roads leave or to the south; an airbase’s hangar off it',
      [
        fortresses.map((each) =>
          (['roofs', 'grounded', 'tall', 'clear', 'gate'] as const).map(
            (key) => each.filter((one) => !one[key]).length
          )
        ),
        (
          ['marked', 'off', 'facing', 'vaulted', 'clear', 'grounded'] as const
        ).map((key) => airbases.filter((one) => !one[key]).length),
      ],
      [
        [
          [0, 0, 0, 0, 0],
          [0, 0, 0, 0, 0],
          [0, 0, 0, 0, 0],
        ],
        [0, 0, 0, 0, 0, 0],
      ]
    );
  }
}

if (share(2)) {
  // What stands on a square stands clear of the unit's stand at its middle, 0.2 across: every special, a mine and a hut,
  //  on 300 squares each, as where they stand is seeded from the square.
  const STAND = 0.2,
    closest = (overlay: SquareOverlay): number =>
      Math.min(
        ...Array.from({ length: 300 }, (_, at) => {
          const x = at % 30,
            y = Math.floor(at / 30);

          return Math.min(
            ...pointsOf(
              overlayMesh(0, 0, [{ overlay, place: place(x, y) }])
            ).map(([u, , v]) => Math.hypot(u - (x + 0.5), v - (y + 0.5)))
          );
        })
      ),
    onTheStand = [
      ...Object.keys(specialTable).map((key): [string, SquareOverlay] => {
        const [terrain, feature] = key.includes(':')
          ? key.split(':')
          : ['River', key];

        return [
          key,
          overlayFor(square([], { terrain, features: [feature!] }), [])!,
        ];
      }),
      ['Mine', overlayFor(square(['Mine']), [])!] as [string, SquareOverlay],
      ['hut', overlayFor(square([], { hut: true }), [])!] as [
        string,
        SquareOverlay
      ],
    ]
      .map(([name, overlay]): [string, number] => [name, closest(overlay)])
      .filter(([, distance]) => distance < STAND);

  expect(
    'what stands on a square, every special, a mine and a hut, stands clear of the unit’s stand at its middle, wherever the square',
    onTheStand,
    []
  );

  // What stands on a square (a mine, a special, a hut) keeps clear of the lines across it, its roads and a fortress's
  //  walls, by half a road's width and a little more than its room, and of each other and the unit's stand by their room,
  //  where there's room for it: on 400 squares each, as where they stand is seeded from the square.
  const segmentGap = (
      [u, v]: readonly [number, number],
      [a, b]: readonly [readonly [number, number], readonly [number, number]]
    ): number => {
      const du = b[0] - a[0],
        dv = b[1] - a[1],
        length = du * du + dv * dv,
        t =
          length === 0
            ? 0
            : Math.max(
                0,
                Math.min(1, ((u - a[0]) * du + (v - a[1]) * dv) / length)
              );

      return Math.hypot(u - (a[0] + du * t), v - (a[1] + dv * t));
    },
    roadsTo = (offsets: [number, number][]): OverlayNeighbour[] =>
      offsets.map((offset) => neighbour(offset, ['Road'])),
    // Of the first `count` things that stand on `overlay`'s squares: the least they have to spare by the rule above, and
    //  the least gap between one's middle and a line's, less its room.
    spareOn = (
      overlay: SquareOverlay,
      count: number
    ): { spare: number; offTheLines: number } => {
      let spare = Infinity,
        offTheLines = Infinity;

      for (let at = 0; at < 400; at++) {
        const where = place(at % 40, Math.floor(at / 40)),
          { taken, lines } = layOverlay(overlay, where, soup()),
          things = taken.slice(0, count);

        things.forEach(([u, v, room], index) => {
          const [cu, cv] = where.centre,
            gaps = lines.map((line) => segmentGap([u, v], line) - room);

          offTheLines = Math.min(offTheLines, ...gaps);
          spare = Math.min(
            spare,
            ...gaps.map((gap) => gap - 0.05),
            Math.hypot(u - cu, v - cv) - 0.22 - room,
            ...things
              .filter((_, other) => other !== index)
              .map(
                ([ou, ov, other]) => Math.hypot(u - ou, v - ov) - room - other
              )
          );
        });
      }

      return { spare, offTheLines };
    },
    hillWith = (
      improvements: string[],
      hut: boolean
    ): ReturnType<typeof square> =>
      square(['Mine', ...improvements], {
        terrain: 'Hills',
        features: ['Coal'],
        hut,
      }),
    roadAcross = spareOn(
      overlayFor(
        hillWith(['Road'], true),
        roadsTo([
          [1, 0],
          [-1, 0],
        ])
      )!,
      3
    ),
    fourWays = spareOn(
      overlayFor(
        hillWith(['Road'], true),
        roadsTo([
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
      )!,
      3
    ),
    everyWay = spareOn(
      overlayFor(
        hillWith(['Road'], true),
        roadsTo([
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ])
      )!,
      3
    ),
    walled = spareOn(overlayFor(hillWith(['Fortress'], false), [])!, 2);

  expect(
    'a mine, a special and a hut keep clear of the road, of each other and of the stand, with a road across a square or four ways',
    [roadAcross.spare >= 0, fourWays.spare >= 0],
    [true, true]
  );

  // Where there isn't room, with roads all eight ways or inside a fortress's walls, each stands where it has the most:
  //  never more than a little inside its room of a road's or a wall's middle, where the first place it tried would stand
  //  on them.
  expect(
    'with roads every way, or in a fortress, a mine, a special and a hut stand where they have most room, off the roads and walls',
    [everyWay.offTheLines > -0.02, walled.offTheLines > -0.02],
    [true, true]
  );

  const standing = overlayFor(
    square(['Mine'], {
      terrain: 'Hills',
      features: ['Coal', 'Wine'],
      hut: true,
    }),
    []
  )!;

  const again = overlayMesh(16, 0, [
      { overlay: standing, place: place(17, 3) },
    ]),
    first = overlayMesh(16, 0, [{ overlay: standing, place: place(17, 3) }]),
    elsewhere = overlayMesh(16, 0, [
      { overlay: standing, place: place(18, 3) },
    ]);

  expect(
    'the same square is laid the same every time; another lays its things elsewhere',
    [
      Array.from(again.positions).join() === Array.from(first.positions).join(),
      Array.from(elsewhere.positions)
        .map((n, i) => (i % 3 === 0 ? n - 1 : n))
        .join() === Array.from(first.positions).join(),
    ],
    [true, false]
  );
}

// On the land, on every grid: a world 64 across and 48 down of grassland, in chunks about 16 across, with roads along the rows at its poles and
//  across its east-west seam, and one square more to build a road on.
shared(3, ['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
  (topologyId) => {
    const width = 64,
      height = 48,
      roaded = (x: number, y: number): boolean =>
        y === 0 || y === height - 1 || x === 0 || x === width - 1,
      tiles = Array.from({ length: width * height }, (_, at) => {
        const x = at % width,
          y = Math.floor(at / width);

        return {
          x,
          y,
          isWater: false,
          isLand: true,
          goodyHut: null,
          city: null,
          units: [],
          improvements: roaded(x, y) ? [{ _: 'Road' }] : [],
          terrain: { _: 'Grassland', __: ['Grassland'], features: [] },
        };
      }),
      world = new World({
        _: 'World',
        __: ['World', 'DataObject'],
        id: 'world',
        width,
        height,
        topologyId,
        tiles: tiles as never,
      }),
      land = new Land(world),
      laid = new Map<string, OverlayMesh | null>(),
      built: string[] = [],
      stage = {
        setChunk: (i: number, j: number) => void built.push(`${i},${j}`),
        setOverlay: (i: number, j: number, mesh: OverlayMesh | null) =>
          void laid.set(`${i},${j}`, mesh),
      } as unknown as Stage,
      // The widest any chunk's overlay reaches across and down, from its own points.
      widest = (): [number, number] =>
        [0, 2].map((axis) => {
          let widestOne = 0;

          laid.forEach((mesh) => {
            let low = Infinity,
              high = -Infinity;

            for (
              let index = axis;
              index < (mesh?.positions.length ?? 0);
              index += 3
            ) {
              low = Math.min(low, mesh!.positions[index]!);
              high = Math.max(high, mesh!.positions[index]!);
            }

            widestOne = Math.max(widestOne, high > low ? high - low : 0);
          });

          return widestOne;
        }) as [number, number];

    land.queueAll(0, 0);
    land.build(stage, null);

    // A chunk's overlay is about as big as the chunk: a road joined across the world instead would be most of it.
    const [across, down] = widest();

    expect(
      `${topologyId}: a chunk's overlay is its squares': roads at the world's edges, and at its poles where it wraps, joined at the nearest copy, not across the world`,
      [
        [...laid.values()].some((mesh) => mesh !== null),
        across < 20,
        down < 20,
        land.overlaysPending(),
      ],
      [true, true, true, 0]
    );

    // A road built in the middle: its chunk's overlay and its neighbours' made again, and no land.
    laid.clear();
    built.length = 0;
    (tiles[20 * width + 30]!.improvements as { _: string }[]).push({
      _: 'Road',
    });
    land.changed([[30, 20]], 0, 0);

    const due = [land.pending(), land.overlaysPending() > 0];

    land.build(stage, null);

    expect(
      `${topologyId}: a road built remakes its chunk's overlay, with the road on it, and builds no land`,
      [
        due,
        built.length,
        [...laid.entries()].some(
          ([key, mesh]) =>
            mesh !== null &&
            key === land.overlayKeyOf(30, 20) &&
            hasColour(mesh, '#8c7a58')
        ),
      ],
      [[0, true], 0, true]
    );

    // A square raised to a mountain: the land round it built again, and what's laid on that land with it.
    laid.clear();
    built.length = 0;
    tiles[30 * width + 40]!.terrain = {
      _: 'Mountains',
      __: ['Mountains'],
      features: [],
    };
    land.changed([[40, 30]], 0, 0);
    land.build(stage, null);

    expect(
      `${topologyId}: the land built again under a road is laid again with it`,
      [built.length > 0, built.filter((key) => !laid.has(key))],
      [true, []]
    );
  }
);

// A world of the land, its squares from `tileOf`, and a stage that keeps what it's given.
const landOf = (
  topologyId: TopologyId,
  width: number,
  height: number,
  tileOf: (
    x: number,
    y: number
  ) => {
    terrain?: string;
    improvements?: string[];
    city?: boolean;
  }
) => {
  const tiles = Array.from({ length: width * height }, (_, at) => {
      const x = at % width,
        y = Math.floor(at / width),
        { terrain = 'River', improvements = [], city = false } = tileOf(x, y);

      return {
        x,
        y,
        isWater: false,
        isLand: true,
        goodyHut: null,
        city: city ? {} : null,
        units: [],
        improvements: improvements.map((_) => ({ _ })),
        terrain: { _: terrain, __: [terrain], features: [] },
      };
    }),
    land = new Land(
      new World({
        _: 'World',
        __: ['World', 'DataObject'],
        id: 'world',
        width,
        height,
        topologyId,
        tiles: tiles as never,
      })
    ),
    chunks = new Map<string, ChunkMesh>(),
    laid = new Map<string, OverlayMesh | null>(),
    order: string[] = [],
    stage = {
      setChunk: (i: number, j: number, mesh: ChunkMesh) =>
        void chunks.set(`${i},${j}`, mesh),
      setOverlay: (i: number, j: number, mesh: OverlayMesh | null) => {
        laid.set(`${i},${j}`, mesh);
        order.push(`${i},${j}`);
      },
    } as unknown as Stage;

  return { tiles, land, chunks, laid, order, stage };
};

// Plants a set of models draws (#1335): laid as where each stands, how tall it's drawn and which way it's turned, by
//  the model, rather than as the built-in set's shapes, as tall as those would be; a kind on a terrain of its own drawn
//  with its own model before the kind's; every chunk laid again when the models change; and a chunk with nothing but
//  plants a set draws kept.
if (share(2)) {
  const { land, laid, stage } = landOf('square', 32, 16, (x) => ({
      terrain: x < 16 ? 'Forest' : 'Jungle',
    })),
    solids = () =>
      [...laid.values()].reduce(
        (sum, mesh) => sum + (mesh?.positions.length ?? 0),
        0
      ),
    // The points of what's laid that are a forest's or a jungle's trees' colours: their leaves and trunks.
    // Each stand's trees' too, as the woods grow from them, the kinds a set draws with a base kind's model among them.
    treeColours = ['Forest', 'Jungle']
      .flatMap((terrain) => [
        ...vegetationTable[terrain]!.plants,
        ...(vegetationTable[terrain]!.stands ?? []).flatMap(
          ({ plants: grown }) => grown
        ),
      ])
      .flatMap(({ colour, detail }) => [new Color(colour), new Color(detail)]),
    treeColoured = () =>
      [...laid.values()].reduce((sum, mesh) => {
        const colours = mesh?.colours ?? new Float32Array();

        for (let at = 0; at < colours.length; at += 3) {
          if (
            treeColours.some(
              ({ r, g, b }) =>
                Math.abs(r - colours[at]!) +
                  Math.abs(g - colours[at + 1]!) +
                  Math.abs(b - colours[at + 2]!) <
                1e-5
            )
          ) {
            sum++;
          }
        }

        return sum;
      }, 0);

  land.queueAll(0, 0);
  land.build(stage, null);

  const builtIn = solids(),
    builtInTrees = treeColoured(),
    chunks = laid.size;

  land.growWith(
    new Map([
      ['conifer', 'pine'],
      ['broadleaf', 'beech'],
      ['Jungle:broadleaf', 'teak'],
      ['palm', 'palm'],
    ]),
    0,
    0
  );

  const due = land.overlaysPending();

  land.build(stage, null);

  // Every plant a set draws, with the kind it is, where its chunk is, and how tall.
  const plants = [...laid.values()].flatMap((mesh) =>
      Object.entries(mesh?.plants ?? {}).flatMap(([model, numbers]) =>
        Array.from({ length: numbers.length / PLANT_NUMBERS }, (_, n) => ({
          model,
          forest: mesh!.u + numbers[n * PLANT_NUMBERS]! < 16,
          height: numbers[n * PLANT_NUMBERS + 3]!,
          whole: numbers.length % PLANT_NUMBERS === 0,
          // Where it stands within its chunk, as its corner's taken off: a chunk here is 16 across and down.
          within:
            numbers[n * PLANT_NUMBERS]! >= 0 &&
            numbers[n * PLANT_NUMBERS]! <= 16 &&
            numbers[n * PLANT_NUMBERS + 2]! >= 0 &&
            numbers[n * PLANT_NUMBERS + 2]! <= 16,
        }))
      )
    ),
    // Each model's kinds and where they grow, its own and those it draws as their base (`PLANT_BASE`), and so how big
    //  each grows against its usual: its stands' sizes, from the woods' fringe's (0.9 of them) to where they're whole
    //  (1.3).
    kinds: { [model: string]: [string, string[]] } = {
      pine: ['Forest', ['conifer', 'fir']],
      beech: ['Forest', ['broadleaf', 'oak', 'birch']],
      teak: ['Jungle', ['broadleaf', 'tropical']],
      palm: ['Jungle', ['palm', 'banana']],
    },
    tall = plants.filter(({ model, height }) => {
      const [terrain, drawn] = kinds[model]!;

      return !vegetationTable[terrain]!.stands!.some(({ plants: grown }) =>
        grown.some(
          ({ kind, size: [least, most] }) =>
            drawn.includes(kind) &&
            height >= PLANT_HEIGHT[kind] * least * 0.9 - 1e-9 &&
            height <= PLANT_HEIGHT[kind] * most * 1.3 + 1e-9
        )
      );
    });

  expect(
    'plants a set draws are laid by the model, as tall as the built-in set’s, a jungle’s broadleaf its own; every chunk laid again for them, the built-in shapes gone',
    [
      builtIn > 0,
      due,
      [
        ...new Set(
          plants.filter(({ forest }) => forest).map(({ model }) => model)
        ),
      ].sort(),
      [
        ...new Set(
          plants.filter(({ forest }) => !forest).map(({ model }) => model)
        ),
      ].sort(),
      plants.every(({ whole, within }) => whole && within),
      tall.length,
      // Each model's trees as varied in height as the built-in set's sizes are.
      Object.keys(kinds).filter((model) => {
        const heights = plants
          .filter((plant) => plant.model === model)
          .map(({ height }) => height);

        return Math.max(...heights) / Math.min(...heights) < 1.25;
      }),
      solids() > 0 && solids() < builtIn,
      // What's left built in is the undergrowth's: none of it the trees' colours, as there were before.
      [builtInTrees > 0, treeColoured()],
      [...laid.values()].every((mesh) => mesh !== null),
    ],
    [
      true,
      chunks,
      ['beech', 'pine'],
      ['palm', 'teak'],
      true,
      0,
      [],
      true,
      [true, 0],
      true,
    ]
  );
}

// A set's trees each keep the room their model takes (#1363), as the land says: a forest laid with its models reaching
//  round as far as they're tall grows far fewer trees than one whose models' reach isn't known, as each keeps further
//  from its square's clearing; and one given the reach of a model that draws none of its trees grows as many.
if (share(3)) {
  const treesWith = (reaches: ReadonlyMap<string, number>): number => {
      const { land, laid, stage } = landOf('square', 32, 16, () => ({
        terrain: 'Forest',
      }));

      land.queueAll(0, 0);
      land.build(stage, null);
      land.growWith(
        new Map([
          ['conifer', 'pine'],
          ['broadleaf', 'beech'],
        ]),
        0,
        0,
        reaches
      );
      land.build(stage, null);

      return [...laid.values()].reduce(
        (sum, mesh) =>
          sum +
          Object.values(mesh?.plants ?? {}).reduce(
            (each, numbers) => each + numbers.length / PLANT_NUMBERS,
            0
          ),
        0
      );
    },
    unknown = treesWith(new Map()),
    wide = treesWith(
      new Map([
        ['pine', 1],
        ['beech', 1],
      ])
    ),
    another = treesWith(new Map([['teak', 1]]));

  expect(
    'a set’s trees keep the room their models take, as the land gives it, and no other model’s',
    [unknown > 0, wide < unknown * 0.8, another === unknown],
    [true, true, true]
  );
}

// Draped over the land as it's drawn, its flat triangles, not the true relief: on hills, every point of every road and
//  field above the triangle it lies over, by the chunk's own points and indices.
if (share(3)) {
  const { land, chunks, laid, stage } = landOf('square', 32, 16, () => ({
    terrain: 'Hills',
    improvements: ['Road', 'Irrigation'],
  }));

  land.queueAll(0, 0);
  land.build(stage, null);

  // Each chunk's points: how far apart, and how many steps across and down, worked out once from its own points.
  const grids = [...chunks.values()].map((mesh) => {
    const p = mesh.positions;
    let row = 1;

    // Points to a row: until the second row starts, further down.
    while (row * 3 + 2 < p.length && p[row * 3 + 2]! === 0) {
      row++;
    }

    return {
      mesh,
      spacing: p[3]! - p[0]!,
      steps: row - 1,
      rows: p.length / 3 / row - 1,
    };
  });

  // The drawn land's height under (`u`, `v`): the triangle of its chunk that it's in, of the two its cell's indices make.
  const drawnAt = (u: number, v: number): number => {
    for (const { mesh, spacing, steps, rows } of grids) {
      const p = mesh.positions,
        local = [u - mesh.u, v - mesh.v] as const,
        a = Math.floor(local[0] / spacing),
        b = Math.floor(local[1] / spacing);

      if (a < 0 || b < 0 || a >= steps || b >= rows) {
        continue;
      }

      for (
        let at = (b * steps + a) * 6;
        at < (b * steps + a) * 6 + 6;
        at += 3
      ) {
        const [ia, ib, ic] = [0, 1, 2].map((k) => mesh.indices[at + k]! * 3),
          ax = p[ia!]!,
          az = p[ia! + 2]!,
          bx = p[ib!]!,
          bz = p[ib! + 2]!,
          cx = p[ic!]!,
          cz = p[ic! + 2]!,
          area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az),
          w1 =
            ((bx - local[0]) * (cz - local[1]) -
              (cx - local[0]) * (bz - local[1])) /
            area,
          w2 =
            ((cx - local[0]) * (az - local[1]) -
              (ax - local[0]) * (cz - local[1])) /
            area,
          w3 = 1 - w1 - w2;

        if (w1 >= -1e-9 && w2 >= -1e-9 && w3 >= -1e-9) {
          return w1 * p[ia! + 1]! + w2 * p[ib! + 1]! + w3 * p[ic! + 1]!;
        }
      }
    }

    return NaN;
  };

  // Every triangle of every road and field: its corners, its middle and its edges' middles, which lie between the
  //  land's points, all over the land as it's drawn, but for a rounding's worth (the polygon offset covers that).
  const below = [...laid.values()].flatMap((mesh) => {
    if (mesh === null) {
      return [];
    }

    // But farms' buildings and crops, which stand on the land.
    const corners = pointsOf(withoutFarmsteads(mesh)),
      samples: [number, number, number][] = [];

    for (let at = 0; at + 2 < corners.length; at += 3) {
      const [a, b, c] = [corners[at]!, corners[at + 1]!, corners[at + 2]!],
        mix = (weights: [number, number, number]): [number, number, number] =>
          [0, 1, 2].map(
            (axis) =>
              a[axis]! * weights[0] +
              b[axis]! * weights[1] +
              c[axis]! * weights[2]
          ) as [number, number, number];

      samples.push(
        a,
        b,
        c,
        mix([1 / 3, 1 / 3, 1 / 3]),
        mix([0.5, 0.5, 0]),
        mix([0, 0.5, 0.5]),
        mix([0.5, 0, 0.5])
      );
    }

    return samples.filter(
      ([u, y, v]) =>
        u > 0.1 && u < 31.9 && v > 0.1 && v < 15.9 && y < drawnAt(u, v) - 0.002
    );
  });

  // Each triangle laid flat, as far over the land at each of its corners, as far over it at its middle and its edges'
  //  middles too, as `Land` gives what's laid its land's spacing to cut it along (to a 32-bit rounding's worth).
  const flatLaid = { count: 0 },
    astray = [...laid.values()].flatMap((mesh) => {
      if (mesh === null) {
        return [];
      }

      const corners = pointsOf(withoutFarmsteads(mesh)),
        found: number[] = [];

      for (let at = 0; at + 2 < corners.length; at += 3) {
        const three = [corners[at]!, corners[at + 1]!, corners[at + 2]!];

        if (
          three.some(
            ([u, , v]) => !(u > 0.1 && u < 31.9 && v > 0.1 && v < 15.9)
          )
        ) {
          continue;
        }

        const over = ([u, y, v]: readonly number[]) => y - drawnAt(u!, v!),
          lifts = three.map(over);

        if (Math.max(...lifts) - Math.min(...lifts) > 1e-4) {
          continue;
        }

        flatLaid.count++;

        const mix = (w: [number, number, number]) =>
          [0, 1, 2].map((axis) =>
            three.reduce((sum, corner, k) => sum + corner[axis]! * w[k]!, 0)
          );

        found.push(
          ...[
            mix([1 / 3, 1 / 3, 1 / 3]),
            mix([0.5, 0.5, 0]),
            mix([0, 0.5, 0.5]),
            mix([0.5, 0, 0.5]),
          ]
            .map((sample) => Math.abs(over(sample) - lifts[0]!))
            .filter((strays) => strays > 1e-4)
        );
      }

      return found;
    });

  expect(
    'roads and fields lie over the land as it’s drawn, even on hills, not under it; each triangle laid flat as far over it between its corners as at them',
    [below.length, flatLaid.count > 1000, astray.length],
    [0, true, 0]
  );
}

// Laid exactly on steep land: ground as steep as mountains, folded into creases between its points, drawn as the land's
//  mesh draws it (flat triangles between points 0.125 apart, each cell split along the line from its top right to its
//  bottom left), with its spacing given, as `Land` gives it. Roads every way with a railroad through, irrigation and
//  farmland: each triangle laid flat, as far over the land at each of its corners, is that far over it at its middle and
//  its edges' middles too, so each of what's laid flat lies at its own lift over the land everywhere, and they stay in
//  their order. Without the spacing, they don't: they're draped only at their own points, and cut across the creases.
if (share(1)) {
  const spacing = 0.125,
    relief = (u: number, v: number) =>
      0.4 * Math.abs(Math.sin(2.7 * u + 1.3 * v)) +
      0.25 * Math.sin(4.1 * v - 0.7 * u),
    // The land as its mesh draws it, each cell split as it splits them (`cellHeight`).
    drawn = (u: number, v: number): number => {
      const a = Math.floor(u / spacing),
        b = Math.floor(v / spacing),
        fu = u / spacing - a,
        fv = v / spacing - b,
        at = (pa: number, pb: number) => relief(pa * spacing, pb * spacing);

      return cellHeight(
        at(a, b),
        at(a + 1, b),
        at(a, b + 1),
        at(a + 1, b + 1),
        fu,
        fv
      );
    },
    everyWay = (
      [
        [0, -1],
        [1, -1],
        [1, 0],
        [1, 1],
        [0, 1],
        [-1, 1],
        [-1, 0],
        [-1, -1],
      ] as [number, number][]
    ).map((offset) =>
      neighbour(offset, offset[1] === 0 ? ['Road', 'Railroad'] : ['Road'])
    ),
    laidOn = (overlay: SquareOverlay, given: boolean) => {
      const into = soup();

      layOverlay(
        overlay,
        {
          ...place(17, 3, { height: drawn }),
          ...(given ? { spacing: [spacing, spacing] as const } : {}),
        },
        into
      );

      return into.positions;
    },
    // Of each triangle laid flat, as far over the land at each corner, how far it strays from that at its middle and
    //  its edges' middles: the most of any, and how many were laid flat.
    worst = (p: readonly number[]): [number, number] => {
      let most = 0,
        flat = 0;

      for (let at = 0; at + 8 < p.length; at += 9) {
        const corners = [0, 1, 2].map((k): [number, number, number] => [
            p[at + k * 3]!,
            p[at + k * 3 + 1]!,
            p[at + k * 3 + 2]!,
          ]),
          over = ([u, y, v]: [number, number, number]) => y - drawn(u, v),
          lifts = corners.map(over);

        if (Math.max(...lifts) - Math.min(...lifts) > 1e-9) {
          continue;
        }

        flat++;

        const mix = (w: [number, number, number]): [number, number, number] =>
          [0, 1, 2].map((axis) =>
            corners.reduce((sum, corner, k) => sum + corner[axis]! * w[k]!, 0)
          ) as [number, number, number];

        [
          mix([1 / 3, 1 / 3, 1 / 3]),
          mix([0.5, 0.5, 0]),
          mix([0, 0.5, 0.5]),
          mix([0.5, 0, 0.5]),
        ].forEach((sample) => {
          most = Math.max(most, Math.abs(over(sample) - lifts[0]!));
        });
      }

      return [most, flat];
    },
    roads = overlayFor(square(['Road', 'Railroad']), everyWay)!,
    fields = overlayFor(square(['Irrigation']), [])!,
    farmland = overlayFor(square(['Irrigation', 'Farmland']), [])!,
    [roadsGiven, fieldsGiven, farmlandGiven, roadsNot] = [
      worst(laidOn(roads, true)),
      worst(laidOn(fields, true)),
      worst(laidOn(farmland, true)),
      worst(laidOn(roads, false)),
    ];

  expect(
    'on steep land, given its spacing, roads every way, a railroad, irrigation and farmland lie exactly their lift over it everywhere, not only at their corners; without it, they cut across its creases',
    [
      roadsGiven[1] > 100 && roadsGiven[0] < 1e-9,
      fieldsGiven[1] > 100 && fieldsGiven[0] < 1e-9,
      farmlandGiven[1] > 100 && farmlandGiven[0] < 1e-9,
      roadsNot[0] > 0.003,
    ],
    [true, true, true, true]
  );
}

// A road's drawn along its bend: every point of a road east from 16 squares in a row within half its width of its
//  half (`roadHalf`), and on some of them, bowing furthest, well off the straight line.
if (share(1)) {
  const offBend: string[] = [];
  let offStraight = 0;

  for (let x = 16; x < 32; x++) {
    const here = place(x, 3),
      half = roadHalf(here, [1, 0]).points,
      [cu, cv] = here.centre,
      mesh = overlayMesh(16, 0, [{ overlay: roadEast, place: here }]),
      // How far a point is from the half's bend, and from the straight line along `v`.
      fromBend = (u: number, v: number): number =>
        Math.min(
          ...half.slice(1).map((b, index) => {
            const a = half[index]!,
              du = b[0] - a[0],
              dv = b[1] - a[1],
              t = Math.max(
                0,
                Math.min(
                  1,
                  ((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv)
                )
              );

            return Math.hypot(u - a[0] - du * t, v - a[1] - dv * t);
          })
        );

    if (!facesUp(mesh)) {
      offBend.push(`${x}: faces down`);
    }

    pointsOf(mesh).forEach(([u, , v]) => {
      // The disc at the middle aside.
      if (Math.hypot(u - cu, v - cv) <= 0.036) {
        return;
      }

      if (fromBend(u, v) > 0.036) {
        offBend.push(`${x}: ${u.toFixed(3)},${v.toFixed(3)}`);
      }

      offStraight = Math.max(offStraight, Math.abs(v - cv) - 0.035);
    });
  }

  expect(
    'a road’s drawn along its bend, within half its width of it, facing up, and some of them well off the straight line',
    [offBend.slice(0, 5), offStraight > 0.02],
    [[], true]
  );
}

// A city's lot: its sprawl (`sprawl.ts`), seeded from the city, as many lots as its size has built and as tall, its
//  streets out to each neighbour whose road or railroad comes in (a road where the city's square has one too, or a
//  railroad, which joins a city), and the sea beside it, for its quay, and not to a neighbour with nothing, nor a road
//  that doesn't join it. Laid as paving and houses, not a road.
if (share(1)) {
  const cityOn = (improvements: string[], size = 6) =>
      ({
        ...square(improvements),
        city: { id: 'City-Lanes', name: 'Lanes', growth: { size } },
      } as unknown as Parameters<typeof overlayFor>[0]),
    sea = (offset: [number, number]): OverlayNeighbour => ({
      offset,
      tile: {
        improvements: [],
        city: null,
        terrain: { _: 'Ocean' },
      } as unknown as OverlayNeighbour['tile'],
    }),
    ringed = [
      neighbour([0, -1], ['Road']),
      neighbour([1, 0], ['Road', 'Railroad']),
      sea([0, 1]),
      neighbour([-1, 0]),
    ],
    roaded = overlayFor(cityOn(['Road']), ringed)!,
    unroaded = overlayFor(cityOn([]), ringed)!,
    laid = overlayMesh(16, 0, [{ overlay: roaded, place: place(17, 3) }]);

  expect(
    'a city’s lot: seeded from the city, as many lots as its size has built and as tall, streets out to roads that join it, and the sea beside it, for its quay; laid as paving and houses, not a road',
    [
      roaded.city?.seed === unroaded.city?.seed,
      [roaded.city?.lots, roaded.city?.tier],
      [
        overlayFor(cityOn(['Road'], 14), ringed)!.city?.lots,
        overlayFor(cityOn(['Road'], 14), ringed)!.city?.tier,
      ],
      // Grown with no more lots or storeys, nothing changes.
      JSON.stringify(overlayFor(cityOn(['Road'], 15), ringed)) ===
        JSON.stringify(overlayFor(cityOn(['Road'], 16), ringed)),
      roaded.city?.ways,
      unroaded.city?.ways,
      roaded.city?.sea,
      overlayFor(cityOn([]), [sea([1, 0]), sea([1, 1]), sea([0, 1])])!.city
        ?.sea,
      [roaded.road, roaded.vegetation, roaded.specials.length],
      hasColour(laid, '#a39a88'),
      hasColour(laid, '#c4b8a2'),
      hasColour(laid, '#8c7a58'),
    ],
    [
      true,
      [15, 0],
      [30, 2],
      true,
      [
        [0, -1],
        [1, 0],
      ],
      [[1, 0]],
      [[0, 1]],
      [
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      [null, false, 0],
      true,
      true,
      false,
    ]
  );
}

// A city's houses as they're laid on flat land: each roof out to its lot's footprint and no further, its corners at
//  the footprint's, and its walls inside them, under the eaves.
if (share(1)) {
  const city = overlayFor(
      {
        ...square(['Road']),
        city: { id: 'City-Eaves', name: 'Eaves', growth: { size: 4 } },
      } as unknown as Parameters<typeof overlayFor>[0],
      []
    )!,
    at = place(17, 3),
    laid = overlayMesh(16, 0, [{ overlay: city, place: at }]),
    { lots } = sprawl(at, city.city!, [
      at.centre[0],
      at.centre[1] + IN_FRONT_OF_CITY,
    ]),
    roofs = ROOFS.map((css) => new Color(css)),
    walls = new Color('#c4b8a2'),
    // Each point of a colour, relative to the chunk's corner, back on the ground.
    pointsOf = (colours: Color[]) => {
      const found: [number, number][] = [];

      for (let at = 0; at < laid.colours.length; at += 3) {
        if (
          colours.some(
            ({ r, g, b }) =>
              Math.abs(laid.colours[at]! - r) < 1e-4 &&
              Math.abs(laid.colours[at + 1]! - g) < 1e-4 &&
              Math.abs(laid.colours[at + 2]! - b) < 1e-4
          )
        ) {
          found.push([laid.positions[at]! + 16, laid.positions[at + 2]! + 0]);
        }
      }

      return found;
    },
    // How far out a point is from a lot's middle, along its own sides: half its width at its edges.
    outOf = ([u, v]: [number, number], { at: [lu, lv], facing }: Lot) => {
      const du = u - lu,
        dv = v - lv;

      return Math.max(
        Math.abs(du * Math.cos(facing) - dv * Math.sin(facing)),
        Math.abs(du * Math.sin(facing) + dv * Math.cos(facing))
      );
    },
    // Each point as a share of the half-width out of the lot it's most within.
    reach = (points: [number, number][]) =>
      points.map((point) =>
        Math.min(...lots.map((lot) => outOf(point, lot) / (lot.width / 2)))
      ),
    roofReach = reach(pointsOf(roofs)),
    wallReach = reach(pointsOf([walls]));

  expect(
    'each roof out to its lot’s edges and no further, its walls under the eaves',
    [
      lots.length,
      roofReach.every((share) => share <= 1 + 1e-4),
      roofReach.some((share) => share > 1 - 1e-4),
      wallReach.every((share) => share < 0.9),
    ],
    [11, true, true, true]
  );
}

// Whether each of a marketplace's six stalls on `site`, in two rows of three across it, stands on its paving, by the
//  points laid on it: each counter's foot in the paving where it stands, and its top a quarter of a storey clear of it,
//  the paving a road's lift over what's `under` it, the land or a bridge's deck.
const stallsStand = (
  site: Site,
  points: readonly { at: [number, number]; y: number; colour: number[] }[],
  under: (u: number, v: number) => number,
  storey: number
): boolean => {
  const { r, g, b } = new Color(COUNTER),
    // Along its front from its middle, and back to front.
    axesOf = ([pu, pv]: [number, number]): [number, number] => [
      (pu - site.at[0]) * Math.cos(site.facing) -
        (pv - site.at[1]) * Math.sin(site.facing),
      (pu - site.at[0]) * Math.sin(site.facing) +
        (pv - site.at[1]) * Math.cos(site.facing),
    ],
    middles = [0, 1].flatMap((row) =>
      [0, 1, 2].map((column): [number, number] => [
        ((column + 0.5) / 3 - 0.5) * site.width,
        ((row + 0.5) / 2 - 0.5) * site.depth,
      ])
    ),
    nearestOf = ([pa, pb]: [number, number]) =>
      middles.reduce(
        (best, [ma, mb], index) =>
          Math.hypot(pa - ma, pb - mb) <
          Math.hypot(pa - middles[best]![0], pb - middles[best]![1])
            ? index
            : best,
        0
      ),
    counters = points
      .filter(
        ({ at: here, colour: [pr, pg, pb] }) =>
          Math.abs(pr! - r) < 1e-4 &&
          Math.abs(pg! - g) < 1e-4 &&
          Math.abs(pb! - b) < 1e-4 &&
          fromSite(here, site) < 1e-6
      )
      .map(({ at: here, y }) => ({ stall: nearestOf(axesOf(here)), y }));

  return middles.every(([across, ahead], index) => {
    // Its counter's and pole's points: the highest the pole's top, the next the counter's.
    const mine = counters
        .filter(({ stall }) => stall === index)
        .map(({ y }) => y),
      top = Math.max(...mine),
      counterTop = Math.max(...mine.filter((y) => y < top - 1e-6)),
      paved =
        under(
          site.at[0] +
            Math.cos(site.facing) * across +
            Math.sin(site.facing) * ahead,
          site.at[1] -
            Math.sin(site.facing) * across +
            Math.cos(site.facing) * ahead
        ) + LIFT.road;

    return (
      mine.length > 0 &&
      Math.min(...mine) <= paved &&
      counterTop - paved >= storey / 4
    );
  });
};

// A city in each era (spec §7.3, `eras.ts`), its owner's age (D9) as its player carries it, a rival's stand-in's
//  alike: its plan carries the era, and none with no age, so it's laid as it always has been; the same lots in every
//  era; laid in its era's walls, none of another era's or those with no era; every roof out to its lot's edges and no
//  further, its walls under the eaves; huts round, lower than houses with no era, and modern blocks taller, their
//  roofs slabs, a big city's tallest `TOWERS` storeys and no more; gables' ridges to their lots' edges, running back
//  from the street, and the other roofs pitched to a point; rioting, its fires rising from its roofs' eaves, and
//  celebrating, its flags from their tops, as each era builds them; and a city's houses on a neighbour's square in its
//  era too.
if (share(2)) {
  const eraCity = (
      era?: Era,
      rioting = false,
      celebrating = false,
      size = 8,
      style?: string
    ) =>
      ({
        ...square(['Road']),
        city: {
          id: 'City-Era',
          name: 'Era',
          growth: { size },
          player: {
            ...(era ? { era } : {}),
            ...(style
              ? {
                  civilization: {
                    attributes: [{ name: 'buildingStyle', value: style }],
                  },
                }
              : {}),
          },
          civilDisorderDeclared: rioting,
          celebrateLeader: celebrating,
        },
      } as unknown as Parameters<typeof overlayFor>[0]),
    at = place(17, 3),
    units: [number, number] = [at.centre[0], at.centre[1] + IN_FRONT_OF_CITY],
    eras = Object.keys(LOOKS) as Era[],
    undated = overlayFor(eraCity(), [])!,
    { lots } = sprawl(at, undated.city!, units),
    // Each point laid in one of `colours`: where it is, and how high.
    pointsIn = (overlay: SquareOverlay, colours: readonly string[]) => {
      const laid = soup(),
        wanted = colours.map((css) => new Color(css)),
        found: [number, number, number][] = [];

      layOverlay(overlay, at, laid);

      for (let point = 0; point < laid.colours.length; point += 3) {
        if (
          wanted.some(
            ({ r, g, b }) =>
              Math.abs(laid.colours[point]! - r) < 1e-4 &&
              Math.abs(laid.colours[point + 1]! - g) < 1e-4 &&
              Math.abs(laid.colours[point + 2]! - b) < 1e-4
          )
        ) {
          found.push([
            laid.positions[point]!,
            laid.positions[point + 1]!,
            laid.positions[point + 2]!,
          ]);
        }
      }

      // And, where the flames' colours are asked for, where its flames stand, laid apart from what's solid
      //  (`Soup#fire`, `plume.ts`): each tongue's foot, its fourth number 0 (an ember's is 1).
      for (
        let point = 0;
        colours.some((css) => (FLAMES as readonly string[]).includes(css)) &&
        point * 3 < laid.fire.positions.length;
        point++
      ) {
        if (laid.fire.colours[point * 4 + 3] === 0) {
          found.push([
            laid.fire.positions[point * 3]!,
            laid.fire.positions[point * 3 + 1]!,
            laid.fire.positions[point * 3 + 2]!,
          ]);
        }
      }

      return found;
    },
    // The lot a point's most within, and how far out it is, as a share of the half-width, along the lot's own sides.
    lotOf = ([u, , v]: [number, number, number]) =>
      lots
        .map((lot) => {
          const du = u - lot.at[0],
            dv = v - lot.at[1];

          return {
            lot,
            share:
              Math.max(
                Math.abs(du * Math.cos(lot.facing) - dv * Math.sin(lot.facing)),
                Math.abs(du * Math.sin(lot.facing) + dv * Math.cos(lot.facing))
              ) /
              (lot.width / 2),
          };
        })
        .reduce((best, each) => (each.share < best.share ? each : best)),
    wallsOf = (era?: Era) => (era ? LOOKS[era].walls : [HOUSE]),
    // Laid in each era, and with none: its walls' and its roofs' points.
    laid = [undefined, ...eras].map((era) => {
      const overlay = overlayFor(eraCity(era), [])!;

      return {
        era,
        overlay,
        walls: pointsIn(overlay, wallsOf(era)),
        roofs: pointsIn(overlay, era ? LOOKS[era].roofs : ROOFS),
        others: pointsIn(
          overlay,
          [undefined, ...eras]
            .filter((other) => other !== era)
            .flatMap((other) => wallsOf(other))
        ),
      };
    }),
    shares = (points: [number, number, number][]) =>
      points.map((point) => lotOf(point).share),
    tallest = (era?: Era) => {
      const each = laid.find((one) => one.era === era)!;

      return Math.max(...each.roofs.map(([, y]) => y));
    },
    // How far each lot's roof rises, from its lowest point to its highest.
    rises = (era?: Era) => {
      const each = laid.find((one) => one.era === era)!,
        byLot = new Map<Lot, number[]>();

      each.roofs.forEach((point) => {
        const { lot } = lotOf(point);

        byLot.set(lot, [...(byLot.get(lot) ?? []), point[1]]);
      });

      return [...byLot].map(
        ([lot, ys]) => (Math.max(...ys) - Math.min(...ys)) / lot.width
      );
    },
    // How far out each lot's roof's highest points reach, as a share of its half-width: 0 for a peak, 1 for a slab.
    topsReach = (era?: Era) => {
      const each = laid.find((one) => one.era === era)!,
        byLot = new Map<Lot, [number, number, number][]>();

      each.roofs.forEach((point) => {
        const { lot } = lotOf(point);

        byLot.set(lot, [...(byLot.get(lot) ?? []), point]);
      });

      return [...byLot.values()].map((points) => {
        const top = Math.max(...points.map(([, y]) => y));

        return Math.max(
          ...points
            .filter(([, y]) => y > top - 1e-6)
            .map((point) => lotOf(point).share)
        );
      });
    },
    // How far across its front each lot's roof's highest points reach, as a share of its half-width: 0 for a peak, or
    //  a ridge running back from the front, as a gable's does.
    topsAcross = (era?: Era) => {
      const each = laid.find((one) => one.era === era)!,
        byLot = new Map<Lot, [number, number, number][]>();

      each.roofs.forEach((point) => {
        const { lot } = lotOf(point);

        byLot.set(lot, [...(byLot.get(lot) ?? []), point]);
      });

      return [...byLot].map(([lot, points]) => {
        const top = Math.max(...points.map(([, y]) => y));

        return Math.max(
          ...points
            .filter(([, y]) => y > top - 1e-6)
            .map(
              ([u, , v]) =>
                Math.abs(
                  (u - lot.at[0]) * Math.cos(lot.facing) -
                    (v - lot.at[1]) * Math.sin(lot.facing)
                ) /
                (lot.width / 2)
            )
        );
      });
    },
    // A neighbour's square with a city of size 20 beside it, west, in `era`, knowing `eraShares` of it where given.
    suburbIn = (era?: Era, eraShares?: EraShares, style?: BuildingStyle) =>
      overlayFor(square(['Irrigation'], { terrain: 'Grassland' }), [
        {
          offset: [-1, 0],
          tile: {
            improvements: [],
            city: {
              id: 'City-Big',
              name: 'Big',
              growth: { size: 20 },
              player: {
                ...(era
                  ? { era, ...(eraShares === undefined ? {} : { eraShares }) }
                  : {}),
                ...(style === undefined
                  ? {}
                  : {
                      civilization: {
                        attributes: [{ name: 'buildingStyle', value: style }],
                      },
                    }),
              },
            },
          },
        } as unknown as OverlayNeighbour,
      ])!;

  expect(
    'its plan carries its era, none with no age, and its lots are the same in every era',
    [
      eras.map((era) => overlayFor(eraCity(era), [])!.city!.era),
      'era' in undated.city!,
      eras.every(
        (era) =>
          JSON.stringify(
            sprawl(at, overlayFor(eraCity(era), [])!.city!, units).lots
          ) === JSON.stringify(lots)
      ),
    ],
    [eras, false, true]
  );

  expect(
    "each laid in its era's walls, none of another's; every roof out to its lot's edges and no further, its walls " +
      'under the eaves',
    laid.map(({ era, walls, roofs, others }) => [
      era ?? 'none',
      walls.length > 0,
      others.length,
      shares(roofs).every((share) => share <= 1 + 1e-4),
      shares(roofs).some((share) => share > 1 - 1e-4),
      shares(walls).every((share) => share < 0.9),
    ]),
    [undefined, ...eras].map((era) => [
      era ?? 'none',
      true,
      0,
      true,
      true,
      true,
    ])
  );

  expect(
    'huts round, lower than houses with no era; modern blocks taller, their roofs slabs; gables’ ridges to their lots’ edges, running back from the street; the rest pitched to a point',
    [
      Math.min(...shares(laid.find(({ era }) => era === 'ancient')!.walls)) <
        0.7,
      Math.min(...shares(laid.find(({ era }) => era === undefined)!.walls)) >
        0.85,
      tallest('ancient') < tallest(),
      tallest('modern') > tallest(),
      rises('modern').every((rise) => rise <= LOOKS.modern.rise + 1e-6),
      topsReach('modern').every((reach) => reach > 1 - 1e-4),
      topsReach().every((reach) => reach < 1e-4),
      // A gable's ridge runs to its lot's edges, back from its front, so its gable end's to the street.
      (['medieval', 'industrial'] as Era[]).every(
        (era) =>
          topsReach(era).every((reach) => reach > 1 - 1e-4) &&
          topsAcross(era).every((across) => across < 1e-4)
      ),
      // And a hipped roof's, and a hut's, rise to a point.
      (['ancient', 'classical', 'renaissance'] as Era[]).every((era) =>
        topsReach(era).every((reach) => reach < 1e-4)
      ),
      [undefined, ...eras]
        .filter((era) => era !== 'modern')
        .every((era) =>
          rises(era).every(
            (rise) => Math.abs(rise - (era ? LOOKS[era] : UNDATED).rise) < 1e-4
          )
        ),
    ],
    [true, true, true, true, true, true, true, true, true, true]
  );

  // Part of the way through the industrial age (`eraShares`), all of every age before: which lots are laid in its
  //  walls, and which in the renaissance's, the age before; on a neighbour's square too.
  const modernising = (eraShares: EraShares) => {
      const tile = eraCity('industrial') as any;

      tile.city.player.eraShares = eraShares;

      const overlay = overlayFor(tile, [])!,
        lotsIn = (era: Era) =>
          new Set(
            pointsIn(overlay, LOOKS[era].walls).map((point) => lotOf(point).lot)
          );

      return {
        overlay,
        industrial: lotsIn('industrial'),
        renaissance: lotsIn('renaissance'),
        medieval: lotsIn('medieval'),
      };
    },
    sharesOf = (industrial: number): EraShares => ({
      ancient: 1,
      classical: 1,
      medieval: 1,
      renaissance: 1,
      industrial,
    }),
    shares10 = [0, 0.3, 0.6, 1].map((share) => modernising(sharesOf(share))),
    // Its lots as `lotEraOf` has them, at each share.
    expected = [0, 0.3, 0.6, 1].map(
      (share) =>
        lots.filter(
          (lot) => lotEraOf(lot, 'industrial', sharesOf(share)) === 'industrial'
        ).length
    ),
    // Knowing a little of the industrial age, and less than all of the renaissance: a little under four ages' worth,
    //  so its houses are renaissance and medieval, none industrial.
    lagging: EraShares = { ...sharesOf(0.3), renaissance: 0.6 },
    behindHand = modernising(lagging),
    // A neighbour's square beside an industrial city, none of the way through its age, and all of it.
    [behind, through] = [0, 1].map((share) =>
      suburbIn('industrial', sharesOf(share))
    ),
    // Coming into the renaissance with one of its advances, from knowing 0.4 of the medieval age, all of the ancient
    //  and all or 0.7 of the classical: which lots change, and by how many ages.
    coming = [1, 0.7].map((classical) => {
      const before = lots.map((lot) =>
          lotEraOf(lot, 'medieval', { ancient: 1, classical, medieval: 0.4 })
        ),
        after = lots.map((lot) =>
          lotEraOf(lot, 'renaissance', {
            ancient: 1,
            classical,
            medieval: 0.4,
            renaissance: 0.1,
          })
        ),
        steps = lots
          .map(
            (_, index) =>
              ERAS.indexOf(after[index]!) - ERAS.indexOf(before[index]!)
          )
          .filter((step) => step !== 0);

      return (
        steps.length > 0 &&
        steps.length < lots.length / 4 &&
        steps.every((step) => step === 1)
      );
    });

  expect(
    "part of the way through its age, so many of its houses are in it and the rest in the age before, each lot all in one, more of them the further it's through, the same ones staying; behind with an age before, its houses an age behind; coming into an age moves a few houses an age, as any advance does, whether or not it knew all of the ages before",
    [
      shares10.map(({ overlay }) => overlay.city!.eraShares!.industrial),
      shares10.map(({ industrial }) => industrial.size),
      shares10.every(
        ({ industrial, renaissance, medieval }) =>
          industrial.size + renaissance.size === lots.length &&
          medieval.size === 0 &&
          [...industrial].every((lot) => !renaissance.has(lot))
      ),
      shares10.every(({ industrial }, index) =>
        [...(shares10[index - 1]?.industrial ?? [])].every((lot) =>
          industrial.has(lot)
        )
      ),
      expected[1]! > 0 && expected[2]! < lots.length,
      (['industrial', 'renaissance', 'medieval'] as const).map(
        (era) =>
          behindHand[era].size ===
          lots.filter((lot) => lotEraOf(lot, 'industrial', lagging) === era)
            .length
      ),
      [
        behindHand.industrial.size,
        behindHand.renaissance.size > 0,
        behindHand.medieval.size > 0,
      ],
      behindHand.renaissance.size + behindHand.medieval.size,
      coming,
      [behind, through].map(({ suburbs }) =>
        suburbs.map((plan) => plan.eraShares!.industrial)
      ),
      pointsIn(behind, LOOKS.industrial.walls).length,
      pointsIn(behind, LOOKS.renaissance.walls).length > 0,
      pointsIn(through, LOOKS.renaissance.walls).length,
      pointsIn(through, LOOKS.industrial.walls).length > 0,
    ],
    [
      [0, 0.3, 0.6, 1],
      expected,
      true,
      true,
      true,
      [true, true, true],
      [0, true, true],
      lots.length,
      [true, true],
      [[0], [1]],
      0,
      true,
      0,
      true,
    ]
  );

  // Rioting, in each era: how many roofs burn, and whether each one's flames start from its eaves as it's laid under
  //  them.
  const burning = (era?: Era, style?: BuildingStyle) => {
    const rioting = overlayFor(eraCity(era, true, false, 8, style), [])!,
      roofs = pointsIn(rioting, lookOf(era, style).roofs),
      flames = pointsIn(rioting, FLAMES),
      lowest = (points: [number, number, number][]) => {
        const byLot = new Map<Lot, number>();

        points.forEach((point) => {
          const { lot } = lotOf(point);

          byLot.set(lot, Math.min(byLot.get(lot) ?? Infinity, point[1]));
        });

        return byLot;
      },
      eaves = lowest(roofs),
      fires = lowest(flames);

    return [
      fires.size,
      Math.max(
        ...[...fires].map(([lot, base]) => Math.abs(base - eaves.get(lot)!))
      ) < 1e-4,
    ];
  };

  expect(
    'rioting, in each era: its fires on its roofs as that era builds them, each rising from its roof’s eaves',
    [undefined, ...eras].map((era) => burning(era)),
    [undefined, ...eras].map(() => [3, true])
  );

  // Celebrating, in each era: how many flags fly, and whether each pole rises from the top of the roof laid under it.
  const flying = (era?: Era, style?: BuildingStyle) => {
    const celebrating = overlayFor(eraCity(era, false, true, 8, style), [])!,
      roofs = pointsIn(celebrating, lookOf(era, style).roofs),
      poles = pointsIn(celebrating, [POLE]),
      // The heights of `points` over each lot.
      byLot = (points: [number, number, number][]) => {
        const found = new Map<Lot, number[]>();

        points.forEach((point) => {
          const { lot } = lotOf(point);

          found.set(lot, [...(found.get(lot) ?? []), point[1]]);
        });

        return found;
      },
      peaks = byLot(roofs),
      feet = [...byLot(poles)].map(([lot, heights]): [Lot, number] => [
        lot,
        Math.min(...heights),
      ]);

    return [
      feet.length,
      feet.every(
        ([lot, foot]) => Math.abs(foot - Math.max(...peaks.get(lot)!)) < 1e-4
      ),
    ];
  };

  expect(
    'celebrating, in each era: its flags on its roofs as that era builds them, each pole rising from its roof’s top',
    [undefined, ...eras].map((era) => flying(era)),
    [undefined, ...eras].map(() => [flagsFor(8), true])
  );

  // Rioting or celebrating while its houses are of two ages (#1658): the houses, their chimneys, and the fires and flags
  //  on their roofs. Knowing none of the industrial age, an industrial city's are a renaissance city's in all of these;
  //  part of the way through, each lot's are what stands on it in a city all in the age it's brought up to.
  const unrest = (era: Era, eraShares?: EraShares) =>
      [true, false].map((rioting) => {
        const tile = eraCity(era, rioting, !rioting) as any,
          laid = soup();

        if (eraShares !== undefined) {
          tile.city.player.eraShares = eraShares;
        }

        layOverlay(overlayFor(tile, [])!, at, laid);

        return laid;
      }),
    triples = (positions: readonly number[]) =>
      Array.from(
        { length: positions.length / 3 },
        (_, point): [number, number, number] => [
          positions[point * 3]!,
          positions[point * 3 + 1]!,
          positions[point * 3 + 2]!,
        ]
      ),
    // What stands on each of `on`, by the fires' feet or the flags' poles, and by the chimneys: each point, rounded.
    standing = (laid: ReturnType<typeof unrest>, on: readonly Lot[]) => {
      const [rioting, celebrating] = laid as [
          (typeof laid)[number],
          (typeof laid)[number]
        ],
        coloured = (css: readonly string[]) => {
          const wanted = css.map((each) => new Color(each));

          return triples(celebrating.positions).filter((_, point) =>
            wanted.some(
              ({ r, g, b }) =>
                Math.abs(celebrating.colours[point * 3]! - r) < 1e-4 &&
                Math.abs(celebrating.colours[point * 3 + 1]! - g) < 1e-4 &&
                Math.abs(celebrating.colours[point * 3 + 2]! - b) < 1e-4
            )
          );
        },
        flames = triples(rioting.fire.positions).filter(
          (_, point) => rioting.fire.colours[point * 4 + 3] === 0
        );

      return [
        flames,
        coloured([POLE]),
        coloured([LOOKS.renaissance.chimney, LOOKS.industrial.chimney]),
      ].map((points) =>
        points
          .filter((point) => on.includes(lotOf(point).lot))
          .map((point) => point.map((n) => n.toFixed(4)).join())
      );
    },
    halfway = [0.2, 0.4, 0.6].map((share) => {
      const mixed = unrest('industrial', sharesOf(share));

      return (['renaissance', 'industrial'] as Era[]).map((era) => {
        const on = lots.filter(
            (lot) => lotEraOf(lot, 'industrial', sharesOf(share)) === era
          ),
          each = standing(mixed, on),
          whole = standing(unrest(era), on);

        return {
          // Its chimneys, each where it is on a city all of that age.
          chimneys: each[2]!.join(' ') === whole[2]!.join(' '),
          any: each[2]!.length > 0,
          // Each fire's foot on its lot's own eaves, and each flag's on its own roof's top.
          fires: each[0]!.filter((point) => !whole[0]!.includes(point)).length,
          flags: each[1]!.filter((point) => !whole[1]!.includes(point)).length,
        };
      });
    });

  expect(
    'rioting or celebrating with its houses of two ages: knowing none of its own, all it’s laid with is the age before’s; part of the way, each lot has the chimneys, and any fire or flag the height, of the age it’s brought up to',
    [
      unrest('industrial', sharesOf(0))
        .map(({ positions, colours, fire }) =>
          [...positions, ...colours, ...fire.positions].join()
        )
        .join() ===
        unrest('renaissance')
          .map(({ positions, colours, fire }) =>
            [...positions, ...colours, ...fire.positions].join()
          )
          .join(),
      halfway,
    ],
    [
      true,
      halfway.map((ages) =>
        ages.map(() => ({ chimneys: true, any: true, fires: 0, flags: 0 }))
      ),
    ]
  );

  // The houses that change first are no likelier to have chimneys than the rest (#1658): of lots all over, those of the
  //  first quarter to change, and the last, about as many as of them all.
  {
    const all = Array.from(
        { length: 4000 },
        (_, n): Lot => ({ ...lots[0]!, roof: (n + 0.5) / 4000 })
      ),
      moved = (share: number) =>
        all.filter(
          (lot) => lotEraOf(lot, 'industrial', sharesOf(share)) === 'industrial'
        ),
      chimneyed = (some: readonly Lot[]) =>
        some.filter((lot) => chimneysOn(lot, LOOKS.industrial) > 0).length /
        some.length,
      last = new Set(moved(0.75)),
      among = [
        moved(0.1),
        moved(0.25),
        all.filter((lot) => !last.has(lot)),
      ].map((some) => Math.abs(chimneyed(some) - chimneyed(all)) < 0.05);

    expect(
      'the houses that change first, or last, as an age goes on are as likely to have chimneys as any',
      among,
      [true, true, true]
    );
  }

  // In each civilization's tradition (`STYLES`, its `buildingStyle` attribute), in each era: its plan carries it, and
  //  its houses are laid in the tradition's walls where it has its own for the era, none of the era's own, and in the
  //  era's where it hasn't, as from the industrial age on; each tradition's colours its own; and its fires and flags
  //  on its roofs as it builds them.
  const styles = Object.keys(STYLES) as BuildingStyle[],
    own = (style: BuildingStyle, era: Era) => STYLES[style][era],
    styled = styles.flatMap((style) =>
      eras.map((era) => {
        const overlay = overlayFor(eraCity(era, false, false, 8, style), [])!,
          look = lookOf(era, style);

        return {
          style,
          era,
          planned: overlay.city!.style,
          walls: pointsIn(overlay, look.walls).length > 0,
          eras:
            own(style, era) === undefined ||
            pointsIn(overlay, LOOKS[era].walls).length === 0,
          own: own(style, era) !== undefined,
        };
      })
    ),
    // Every tradition's own looks, and each era's, and with none: the colours of each.
    looks = [
      ...styles.flatMap((style) =>
        eras.flatMap((era) => (own(style, era) ? [own(style, era)!] : []))
      ),
    ],
    colours = (look: EraLook) => [...look.walls, ...look.roofs],
    others = [UNDATED, ...eras.map((era) => LOOKS[era])].flatMap(colours),
    shared = looks.flatMap((look, index) =>
      colours(look).filter(
        (colour) =>
          others.includes(colour) ||
          looks.some(
            (other, at) => at !== index && colours(other).includes(colour)
          ) ||
          look.roofs.includes(colour) !== !look.walls.includes(colour)
      )
    ),
    // Each tradition's own eras, rioting and celebrating.
    ownEras = styles.flatMap((style) =>
      eras.filter((era) => own(style, era)).map((era) => [era, style] as const)
    );

  expect(
    "in each civilization's tradition: its plan carries it; its houses in its own walls where it has them for the era, none of the era's, and the era's where it hasn't; each tradition's colours its own; its fires and flags on its roofs as it builds them; and none, or one the map doesn't build, as each era builds",
    [
      styled.every(({ style, planned }) => planned === style),
      styled.every(({ walls, eras }) => walls && eras),
      styles.map((style) =>
        styled
          .filter((each) => each.style === style && each.own)
          .map(({ era }) => era)
      ),
      shared,
      ownEras.map(([era, style]) => burning(era, style)),
      ownEras.map(([era, style]) => flying(era, style)),
      [undefined, 'thatched'].map(
        (style) =>
          'style' in
          overlayFor(eraCity('medieval', false, false, 8, style), [])!.city!
      ),
    ],
    [
      true,
      true,
      [
        ['ancient', 'classical', 'medieval', 'renaissance'],
        ['medieval'],
        ['classical', 'medieval', 'renaissance'],
        [],
      ],
      [],
      ownEras.map(() => [3, true]),
      ownEras.map(() => [flagsFor(8), true]),
      [false, false],
    ]
  );

  // A game's plugin's building drawn as a landmark (`landmarkLooks` on the page, `pluginLandmarksOf`): a Shrine like a
  //  temple at 0.6 its size. Its city's plan has it, apart from the built-in ones, and a city with no plugin's
  //  building, or one with no look, has the plan it always had; it's laid on its own site, a temple's footing scaled,
  //  clear of the temple's; and it stands 0.6 as tall over its ground as the city's temple does, in each era.
  {
    const withBuildings = (era: Era | undefined, buildings: string[]) => {
        const tile = eraCity(era) as unknown as { city: object };

        return {
          ...tile,
          city: { ...tile.city, improvements: buildings.map((_) => ({ _ })) },
        } as unknown as Parameters<typeof overlayFor>[0];
      },
      // How high what's laid on `site` stands over the highest of the ground under it.
      tallOn = (overlay: SquareOverlay, site: Site) => {
        const laid = soup(),
          corners = siteFootprint(site);
        let top = -Infinity;

        layOverlay(overlay, at, laid);

        for (let point = 0; point < laid.positions.length; point += 3) {
          if (
            fromSite(
              [laid.positions[point]!, laid.positions[point + 2]!],
              site
            ) < 1e-6
          ) {
            top = Math.max(top, laid.positions[point + 1]!);
          }
        }

        return (
          top -
          Math.max(
            ...[site.at, ...corners].map(([gu, gv]) => at.heightAt(gu, gv))
          )
        );
      },
      before = JSON.stringify(
        overlayFor(withBuildings(undefined, ['Temple', 'Shrine']), [])
      );

    lookUpPluginLandmarks((type) =>
      type === 'Shrine' ? { like: 'Temple', scale: 0.6 } : undefined
    );

    try {
      const plain = overlayFor(withBuildings(undefined, ['Temple']), [])!,
        shrined = overlayFor(
          withBuildings(undefined, ['Temple', 'Shrine', 'Granary']),
          []
        )!,
        { sites = {}, pluginSites = {} } = sprawl(at, shrined.city!, units),
        shrine = pluginSites.Shrine,
        heights = [undefined, ...eras].map((era) => {
          const overlay = overlayFor(
              withBuildings(era, ['Temple', 'Shrine']),
              []
            )!,
            layout = sprawl(at, overlay.city!, units);

          return (
            tallOn(overlay, layout.pluginSites!.Shrine!) /
            tallOn(overlay, layout.sites!.Temple!)
          );
        });

      expect(
        "a plugin's building drawn as a temple, scaled: in its plan apart from the built-in ones, a city with no look for it laid as before, on a temple's footing scaled, clear of the temple, 0.6 as tall in each era",
        [
          shrined.city!.landmarks,
          shrined.city!.pluginLandmarks,
          JSON.stringify(plain.city).includes('pluginLandmarks'),
          before ===
            JSON.stringify(
              overlayFor(withBuildings(undefined, ['Temple']), [])
            ),
          shrine === undefined
            ? null
            : [
                Number(shrine.width.toFixed(4)),
                Number(shrine.depth.toFixed(4)),
              ],
          shrine !== undefined &&
            siteFootprint(shrine).every(
              (corner) => fromSite(corner, sites.Temple!) > 0
            ) &&
            siteFootprint(sites.Temple!).every(
              (corner) => fromSite(corner, shrine) > 0
            ),
          heights.every((ratio) => Math.abs(ratio - 0.6) < 0.05),
        ],
        [
          ['Temple', 'Granary'],
          [{ name: 'Shrine', like: 'Temple', scale: 0.6 }],
          false,
          true,
          [0.06, 0.048],
          true,
          true,
        ]
      );

      // A set's model of it (`names.building`), in place of the landmark it's drawn as, on the same site, facing as
      //  the site does, fitted to it as a Wonder's is to its own; the landmark where the set has none, or no set's
      //  loaded; and a building with a model and no look isn't drawn.
      // Its origin off its box's middle and under its foot, as a model's may be.
      const towerModel = {
          id: 'tower',
          min: [-1, 0.5, -3] as const,
          max: [3, 3.5, -1] as const,
        },
        both = overlayFor(withBuildings(undefined, ['Temple', 'Shrine']), [])!,
        site = sprawl(at, both.city!, units).pluginSites!.Shrine!,
        modelled = soup(),
        nulled = soup(),
        unasked = soup(),
        unlooked = soup(),
        takenModelled = layOverlay(
          both,
          {
            ...at,
            buildingModel: (name) => (name === 'Shrine' ? towerModel : null),
          },
          modelled
        ).taken,
        takenUnasked = layOverlay(both, at, unasked).taken;

      layOverlay(both, { ...at, buildingModel: () => null }, nulled);
      // A building the set has a model for that no plugin's given a look: the plan hasn't it, so it's not drawn.
      layOverlay(
        overlayFor(
          withBuildings(undefined, ['Temple', 'Shrine', 'Pagoda']),
          []
        )!,
        { ...at, buildingModel: () => towerModel },
        unlooked
      );

      const [tu, ty, tv, grown, facing] = (modelled.plants.get('tower') ??
          []) as number[],
        // The middle of its box as it's laid, turned its way and scaled from its origin; its foot, and its top.
        boxMiddle = [
          tu! + (1 * Math.cos(facing!) + -2 * Math.sin(facing!)) * grown!,
          tv! + (-2 * Math.cos(facing!) - 1 * Math.sin(facing!)) * grown!,
        ],
        foot = ty! + 0.5 * grown!,
        groundUnder = [site.at, ...siteFootprint(site)].map(([gu, gv]) =>
          at.heightAt(gu, gv)
        ),
        // What's laid on its site by code, but for the ground's own: the landmark's, with no model.
        builtOn = (laid: ReturnType<typeof soup>) => {
          let points = 0;

          for (let point = 0; point < laid.positions.length; point += 3) {
            if (
              fromSite(
                [laid.positions[point]!, laid.positions[point + 2]!],
                site
              ) < 1e-6
            ) {
              points++;
            }
          }

          return points;
        };

      expect(
        "a set's model of a plugin's building drawn in place of its landmark, on the same site, facing as it does, as wide as fits; its landmark where the set has none or none's loaded; none for a building with no look",
        [
          modelled.plants.get('tower')?.length,
          Math.hypot(boxMiddle[0]! - site.at[0], boxMiddle[1]! - site.at[1]) <
            1e-9,
          Math.abs(facing! - site.facing) < 1e-9,
          // As big as fits its site: its box 4 across, 2 deep and 3 tall, so by the least of the three.
          Math.abs(
            grown! -
              Math.min(
                site.width / 4,
                site.depth / 2,
                (site.width * WONDER_TALL) / 3
              )
          ) < 1e-9,
          foot >= Math.min(...groundUnder) - 0.01 &&
            foot <= Math.max(...groundUnder),
          // Less laid on its site than its landmark is, and the rest of the city's room taken as it was.
          builtOn(modelled) < builtOn(unasked),
          JSON.stringify(takenModelled) === JSON.stringify(takenUnasked),
          nulled.plants.has('tower'),
          unasked.plants.has('tower'),
          JSON.stringify(nulled.positions) ===
            JSON.stringify(unasked.positions),
          unlooked.plants.get('tower')?.length,
        ],
        [7, true, true, true, true, true, true, false, false, true, 7]
      );
    } finally {
      lookUpPluginLandmarks(() => undefined);
    }
  }

  // A capital, in each era (`landmarks.ts`): its plan has its palace, from its buildings, and a city with other
  //  buildings, or none, has the plan it always had; its palace laid on its site as its sprawl finds it, all of it
  //  there, on the ground, its tower two storeys over its hall's eaves and more, or an ancient one's hall three huts'
  //  storeys tall; and rioting or celebrating it has as many fires and flags as the same city that isn't the capital.
  {
    const capitalOf = (
        era?: Era,
        buildings: string[] = ['Palace'],
        rioting = false,
        celebrating = false,
        size = 8
      ) => {
        const tile = eraCity(era, rioting, celebrating, size) as unknown as {
          city: object;
        };

        return {
          ...tile,
          city: { ...tile.city, improvements: buildings.map((_) => ({ _ })) },
        } as unknown as Parameters<typeof overlayFor>[0];
      },
      plain = JSON.stringify(overlayFor(eraCity(), [])!.city),
      // Each point laid on the palace's site, as its sprawl finds it, where nothing else stands; and the ground's
      //  highest under it.
      onSite = (era?: Era) => {
        const overlay = overlayFor(capitalOf(era), [])!,
          site = sprawl(at, overlay.city!, units).sites!.Palace!,
          laid = soup(),
          found: [number, number, number][] = [];

        layOverlay(overlay, at, laid);

        for (let point = 0; point < laid.positions.length; point += 3) {
          const here: [number, number, number] = [
            laid.positions[point]!,
            laid.positions[point + 1]!,
            laid.positions[point + 2]!,
          ];

          if (fromSite([here[0], here[2]], site) < 1e-6) {
            found.push(here);
          }
        }

        const grounds = [site.at, ...siteFootprint(site)].map(([gu, gv]) =>
          at.heightAt(gu, gv)
        );

        return {
          found,
          low: Math.min(...grounds),
          base: Math.max(...grounds),
        };
      },
      drawn = [undefined, ...eras].map((era) => {
        const { found, low, base } = onSite(era),
          look = era ? LOOKS[era] : UNDATED,
          ys = found.map(([, y]) => y);

        return [
          found.length > 0,
          Math.min(...ys) <= low + 1e-6,
          Math.max(...ys) >=
            base +
              look.storey *
                (look.roofing === 'conical' ? 3 : look.storeys(2) + 2) -
              1e-6,
        ];
      }),
      // A capital's points that aren't on its houses' lots, its plaza or its streets, as its sprawl lays them out: its
      //  palace's; and its houses', how high they reach.
      palaceOf = (overlay: SquareOverlay, era?: Era) => {
        const layout = sprawl(at, overlay.city!, units),
          lots = layout.lots.map(footprintOf),
          laid = soup(),
          palacePoints: [number, number, number][] = [],
          walls = (era ? LOOKS[era] : UNDATED).walls.map(
            (css) => new Color(css)
          ),
          // Whether the point at `index` is in one of `colours`.
          isIn = (colours: Color[], index: number) =>
            colours.some(
              ({ r, g, b }) =>
                Math.abs(laid.colours[index]! - r) < 1e-4 &&
                Math.abs(laid.colours[index + 1]! - g) < 1e-4 &&
                Math.abs(laid.colours[index + 2]! - b) < 1e-4
            ),
          inWalls = (index: number) => isIn(walls, index),
          // A fire's or a flag's, which stand on its houses' roofs, not its palace.
          flamesAndFlags = [...FLAMES, POLE, ...PENNANTS].map(
            (css) => new Color(css)
          );
        // How high its houses reach, and their walls (their eaves); and how high its palace's walls reach (its tower's
        //  top, under its roof).
        let houses = -Infinity,
          eaves = -Infinity,
          crown = -Infinity;

        layOverlay(overlay, at, laid);

        for (let point = 0; point < laid.positions.length; point += 3) {
          const [pu, py, pv] = [
            laid.positions[point]!,
            laid.positions[point + 1]!,
            laid.positions[point + 2]!,
          ];

          if (isIn(flamesAndFlags, point)) {
            continue;
          }

          if (lots.some((corners) => fromFootprint([pu, pv], corners) < 1e-6)) {
            houses = Math.max(houses, py);
            eaves = inWalls(point) ? Math.max(eaves, py) : eaves;
          } else if (
            Math.hypot(pu - at.centre[0], pv - at.centre[1]) > PLAZA + 1e-6 &&
            layout.streets.every(([[au, av], [bu, bv]]) => {
              const du = bu - au,
                dv = bv - av,
                t = Math.max(
                  0,
                  Math.min(
                    1,
                    ((pu - au) * du + (pv - av) * dv) / (du * du + dv * dv)
                  )
                );

              return (
                Math.hypot(pu - au - du * t, pv - av - dv * t) >
                STREET / 2 + 1e-6
              );
            }) &&
            offLanes(layout.lanes, pu, pv)
          ) {
            palacePoints.push([pu, py, pv]);
            crown = inWalls(point) ? Math.max(crown, py) : crown;
          }
        }

        return {
          site: layout.sites!.Palace!,
          points: palacePoints,
          houses,
          eaves,
          crown,
          laid,
        };
      },
      // With a street north, so its palace stands turned round from it, in each era: whether it's turned, every point
      //  of it on its site, and how far short of its site's edges it reaches, along its front and back to front.
      turned = [undefined, ...eras].map((era) => {
        const { site, points } = palaceOf(
            overlayFor(capitalOf(era), [neighbour([0, -1], ['Road'])])!
          ),
          [cu, cv] = site.at,
          acrossOf = ([pu, , pv]: [number, number, number]) =>
            Math.abs(
              (pu - cu) * Math.cos(site.facing) -
                (pv - cv) * Math.sin(site.facing)
            ),
          aheadOf = ([pu, , pv]: [number, number, number]) =>
            Math.abs(
              (pu - cu) * Math.sin(site.facing) +
                (pv - cv) * Math.cos(site.facing)
            );

        return [
          Math.abs(Math.sin(site.facing)) > 0.1,
          points.length > 0 &&
            points.every(([pu, , pv]) => fromSite([pu, pv], site) < 1e-6),
          site.width / 2 - Math.max(...points.map(acrossOf)) < 0.005,
          site.depth / 2 - Math.max(...points.map(aheadOf)) < 0.005,
        ];
      }),
      // A big capital, size 30, in each era: whether its palace stands over its tallest house.
      // Its tower's walls, over its own ground, a storey over the tallest building a city its size builds, size 30
      //  (`Lot#storeys`, up to its tier and two: as tall as its tallest houses, whose ground can lie a little higher),
      //  and three over its hall's at size 8: none in the ancient era, whose hall stands alone. And size 30, its top
      //  over every house's.
      over = [undefined, ...eras].map((era) => {
        const look = era ? LOOKS[era] : UNDATED,
          baseOf = (site: Site) =>
            Math.max(
              ...[site.at, ...siteFootprint(site)].map(([gu, gv]) =>
                at.heightAt(gu, gv)
              )
            ),
          big = palaceOf(
            overlayFor(capitalOf(era, ['Palace'], false, false, 30), [])!,
            era
          ),
          small = palaceOf(overlayFor(capitalOf(era), [])!, era);

        return [
          Math.max(...big.points.map(([, y]) => y)) > big.houses,
          look.roofing === 'conical' ||
            big.crown >=
              baseOf(big.site) +
                look.storey * (look.storeys(tierFor(30) + 2) + 1) -
                1e-6,
          look.roofing === 'conical' ||
            small.crown >=
              baseOf(small.site) + look.storey * (look.storeys(2) + 3) - 1e-6,
          // Its tower's cap: a pyramid, 0.8 of the tower's width tall, where its era's roofs are gabled, or else a
          //  dome, half its width.
          look.roofing === 'conical' ||
            Math.abs(
              Math.max(...small.points.map(([, y]) => y)) -
                small.crown -
                small.site.depth *
                  PALACE_TOWER_WIDE *
                  (look.roofing === 'gabled' ? 0.8 : 0.5)
            ) < 1e-6,
        ];
      }),
      // On land with a dip under the middle of its palace's back, where its sides' middles are taken: its hall's foot
      //  down into it.
      dipped = (() => {
        const [cu, cv] = at.centre,
          // Its palace, with no streets: on the first ring due north, facing the middle, its back 0.05 behind it.
          dip: [number, number] = [cu, cv - 0.124 - PALACE.depth / 2],
          dipping = place(17, 3, {
            height: (pu, pv) =>
              0.1 -
              0.03 *
                Math.exp(-((pu - dip[0]) ** 2 + (pv - dip[1]) ** 2) / 0.0002),
          }),
          overlay = overlayFor(capitalOf(), [])!,
          site = sprawl(dipping, overlay.city!, units).sites!.Palace!,
          laid = soup(),
          lows: number[] = [];

        layOverlay(overlay, dipping, laid);

        for (let point = 0; point < laid.positions.length; point += 3) {
          if (
            fromSite(
              [laid.positions[point]!, laid.positions[point + 2]!],
              site
            ) < 1e-6
          ) {
            lows.push(laid.positions[point + 1]!);
          }
        }

        return [
          Math.hypot(site.at[0] - cu, site.at[1] - (cv - 0.124)) < 1e-9,
          Math.min(...lows) <= dipping.heightAt(...dip) + 1e-6,
        ];
      })(),
      // Rioting and celebrating, capitals with a street out every way, which pushes the palace out among the houses: 20
      //  of size 30, with no era and in the ancient one, whose palace is a round hall among huts; and some, with no
      //  era, found to have smoke or pennants that would cross it if they weren't told it's there. How many of their
      //  smoke's points, and their pennants', are in its hall, on its footprint lower than its ridge, or in its tower,
      //  lower than its top.
      crossing = (() => {
        const everyWay = [
            [0, -1],
            [1, -1],
            [1, 0],
            [1, 1],
            [0, 1],
            [-1, 1],
            [-1, 0],
            [-1, -1],
          ].map((offset) => neighbour(offset as [number, number], ['Road'])),
          pennants = PENNANTS.map((css) => new Color(css)),
          counted = { smoke: 0, pennants: 0 };

        (
          [
            ...Array.from({ length: 20 }, (_, city) =>
              [undefined, 'ancient' as Era].flatMap((era) => [
                [city, 30, true, era],
                [city, 30, false, era],
              ])
            ).flat(),
            [59, 20, true, undefined],
            [197, 20, true, undefined],
            [1118, 12, false, undefined],
            [1471, 20, false, undefined],
            [1477, 12, false, undefined],
          ] as [number, number, boolean, Era | undefined][]
        ).forEach(([city, size, rioting, era]) => {
          {
            const tile = capitalOf(
                era,
                ['Palace'],
                rioting,
                !rioting,
                size
              ) as unknown as { city: object },
              { site, points, laid } = palaceOf(
                overlayFor(
                  {
                    ...tile,
                    city: { ...tile.city, id: `City-${city}` },
                  } as unknown as Parameters<typeof overlayFor>[0],
                  everyWay
                )!
              ),
              // Along its front and front to back, from its middle.
              axes = ([pu, pv]: readonly [number, number]) => [
                Math.abs(
                  (pu - site.at[0]) * Math.cos(site.facing) -
                    (pv - site.at[1]) * Math.sin(site.facing)
                ),
                Math.abs(
                  (pu - site.at[0]) * Math.sin(site.facing) +
                    (pv - site.at[1]) * Math.cos(site.facing)
                ),
              ],
              tower = (site.depth * PALACE_TOWER_WIDE) / 2,
              inTower = (pu: number, pv: number) =>
                axes([pu, pv]).every((off) => off <= tower + 1e-6),
              ridge = Math.max(
                ...points
                  .filter(([pu, , pv]) => !inTower(pu, pv))
                  .map(([, y]) => y)
              ),
              top = Math.max(...points.map(([, y]) => y)),
              inside = (pu: number, py: number, pv: number) =>
                (fromSite([pu, pv], site) === 0 && py < ridge) ||
                (inTower(pu, pv) && py < top);

            if (rioting) {
              for (let at = 0; at < laid.smoke.positions.length; at += 3) {
                counted.smoke += inside(
                  laid.smoke.positions[at]!,
                  laid.smoke.positions[at + 1]!,
                  laid.smoke.positions[at + 2]!
                )
                  ? 1
                  : 0;
              }
            } else {
              for (let at = 0; at < laid.positions.length; at += 3) {
                counted.pennants +=
                  pennants.some(
                    ({ r, g, b }) =>
                      Math.abs(laid.colours[at]! - r) < 1e-4 &&
                      Math.abs(laid.colours[at + 1]! - g) < 1e-4 &&
                      Math.abs(laid.colours[at + 2]! - b) < 1e-4
                  ) &&
                  inside(
                    laid.positions[at]!,
                    laid.positions[at + 1]!,
                    laid.positions[at + 2]!
                  )
                    ? 1
                    : 0;
              }
            }
          }
        });

        return counted;
      })(),
      // Whether a capital rioting has as many fires' flames as the same city that isn't the capital, and celebrating as
      //  many flags' poles.
      fires = (era?: Era) =>
        pointsIn(overlayFor(capitalOf(era, ['Palace'], true), [])!, FLAMES)
          .length ===
        pointsIn(overlayFor(capitalOf(era, [], true), [])!, FLAMES).length,
      flags = (era?: Era) =>
        pointsIn(overlayFor(capitalOf(era, ['Palace'], false, true), [])!, [
          POLE,
        ]).length ===
        pointsIn(overlayFor(capitalOf(era, [], false, true), [])!, [POLE])
          .length;

    expect(
      'a capital has its palace, from its buildings, drawn on its site in its era, on the ground, its tower over its hall; rioting or celebrating, as many fires and flags as any city',
      [
        overlayFor(capitalOf(), [])!.city!.landmarks,
        overlayFor(capitalOf(undefined, ['Supermarket', 'Palace']), [])!.city!
          .landmarks,
        JSON.stringify(
          overlayFor(capitalOf(undefined, ['Supermarket', 'SewerSystem']), [])!
            .city
        ) === plain,
        JSON.stringify(overlayFor(capitalOf(undefined, []), [])!.city) ===
          plain,
        sprawl(at, overlayFor(eraCity(), [])!.city!, units).sites?.Palace,
        drawn,
        [undefined, ...eras].map(fires),
        [undefined, ...eras].map(flags),
        turned,
        over,
        crossing,
        dipped,
      ],
      [
        ['Palace'],
        ['Palace'],
        true,
        true,
        undefined,
        [undefined, ...eras].map(() => [true, true, true]),
        [undefined, ...eras].map(() => true),
        [undefined, ...eras].map(() => true),
        [undefined, ...eras].map(() => [true, true, true, true]),
        [undefined, ...eras].map(() => [true, true, true, true]),
        { smoke: 0, pennants: 0 },
        [true, true],
      ]
    );
  }

  // A city's temple, marketplace and factory (`landmarks.ts`), in each era and with none: its plan has those of its
  //  buildings the map draws, in their order, whatever theirs; each laid on its site, on the ground, and every point
  //  of them on one; a temple's ridge running back from its front, its gable over its front's columns, its stone out
  //  to its site's edges and up to its lintel's top, a storey over its era's smallest building and a storey more, its
  //  twelve columns six along its front and six along its back, spread across it, from its floor to its lintel, or an
  //  ancient one's three terraces, a hut's storey each; a marketplace paved out to its site's edges, a road's lift over
  //  the land, with six stalls, each under an awning, each counter standing on the paving and clear of it; and a
  //  factory's four ridges, and its two chimneys at its back corners, one either side, on its roof, four storeys over
  //  its two-storey shed's eaves, or two over the tallest buildings a city its size has, size 30 over every house.
  //  Rioting and celebrating with all of them, with a street out every way, no puff of smoke reaching into any lower
  //  than its top, or into a chimney, nor a pennant's point in one; and City-66, rioting, whose smoke would reach into
  //  a chimney if it weren't told what stands among its roofs. The sizes and heights it's checked against are written
  //  out here, not taken from the code's own numbers, so a change to one of those shows.
  {
    const cityWith = (
        era: Era | undefined,
        buildings: string[],
        rioting = false,
        celebrating = false,
        size = 8,
        id = 'City-Era'
      ) => {
        const tile = eraCity(era, rioting, celebrating, size) as unknown as {
          city: object;
        };

        return {
          ...tile,
          city: {
            ...tile.city,
            id,
            improvements: buildings.map((_) => ({ _ })),
          },
        } as unknown as Parameters<typeof overlayFor>[0];
      },
      // A colour's red, green and blue, for matching points laid in it.
      rgb = (css: string) => {
        const { r, g, b } = new Color(css);

        return [r, g, b];
      },
      // Each point laid for `overlay`: where it is, how high, its colour; and its layout.
      laidOf = (overlay: SquareOverlay) => {
        const layout = sprawl(at, overlay.city!, units),
          laid = soup(),
          points: { at: [number, number]; y: number; colour: number[] }[] = [];

        layOverlay(overlay, at, laid);

        for (let point = 0; point < laid.positions.length; point += 3) {
          points.push({
            at: [laid.positions[point]!, laid.positions[point + 2]!],
            y: laid.positions[point + 1]!,
            colour: [
              laid.colours[point]!,
              laid.colours[point + 1]!,
              laid.colours[point + 2]!,
            ],
          });
        }

        return { layout, laid, points };
      },
      isIn = (colour: number[], csses: readonly string[]) =>
        csses.some((css) =>
          rgb(css).every(
            (part, index) => Math.abs(colour[index]! - part) < 1e-4
          )
        ),
      // Along a site's front from its middle, and back to front, towards the middle.
      axesOf = (site: Site, [pu, pv]: [number, number]) => [
        (pu - site.at[0]) * Math.cos(site.facing) -
          (pv - site.at[1]) * Math.sin(site.facing),
        (pu - site.at[0]) * Math.sin(site.facing) +
          (pv - site.at[1]) * Math.cos(site.facing),
      ],
      // The highest and lowest of the ground under a site, at its middle, its corners and its sides' middles.
      groundOf = (site: Site) => {
        const corners = siteFootprint(site),
          grounds = [
            site.at,
            ...corners,
            ...corners.map(([cu, cv], index): [number, number] => {
              const [nu, nv] = corners[(index + 1) % 4]!;

              return [(cu + nu) / 2, (cv + nv) / 2];
            }),
          ].map(([gu, gv]) => at.heightAt(gu, gv));

        return { low: Math.min(...grounds), base: Math.max(...grounds) };
      },
      // A factory's chimneys, from their tops' points, gathered by how near they are: each one's middle, and how far
      //  out its top reaches from it.
      chimneysOf = (tops: { at: [number, number] }[]) =>
        tops
          .reduce<[number, number][][]>((groups, { at: here }) => {
            const group = groups.find(
              ([[gu, gv]]) => Math.hypot(here[0] - gu!, here[1] - gv!) < 0.03
            );

            if (group === undefined) {
              groups.push([here]);
            } else {
              group.push(here);
            }

            return groups;
          }, [])
          .map((group) => {
            const mu = group.reduce((sum, [gu]) => sum + gu, 0) / group.length,
              mv = group.reduce((sum, [, gv]) => sum + gv, 0) / group.length;

            return {
              at: [mu, mv] as [number, number],
              reach: Math.max(
                ...group.map(([gu, gv]) => Math.hypot(gu - mu, gv - mv))
              ),
            };
          }),
      // Points gathered into groups, each point within `near` of another in its group: each group's middle, the middle
      //  of the box round it.
      groupsOf = (from: [number, number][], near: number) => {
        const groups: [number, number][][] = [];

        from.forEach((here) => {
          const joined = groups.filter((group) =>
              group.some(
                ([gu, gv]) => Math.hypot(here[0] - gu, here[1] - gv) < near
              )
            ),
            merged = [here, ...joined.flat()];

          joined.forEach((group) => groups.splice(groups.indexOf(group), 1));
          groups.push(merged);
        });

        return groups.map((group): [number, number] => [
          (Math.min(...group.map(([gu]) => gu)) +
            Math.max(...group.map(([gu]) => gu))) /
            2,
          (Math.min(...group.map(([, gv]) => gv)) +
            Math.max(...group.map(([, gv]) => gv))) /
            2,
        ]);
      },
      all = ['Temple', 'Marketplace', 'Factory'],
      flamesAndFlags = [...FLAMES, POLE, ...PENNANTS],
      drawn = [undefined, ...eras].map((era) => {
        const look = era ? LOOKS[era] : UNDATED,
          { layout, points } = laidOf(overlayFor(cityWith(era, all), [])!),
          sites = layout.sites!,
          // Its points not on a house's lot, the plaza, a street or a lane, but fires and flags.
          landmarkPoints = points.filter(
            ({ at: [pu, pv], colour }) =>
              !isIn(colour, flamesAndFlags) &&
              layout.lots.every(
                (lot) => fromFootprint([pu, pv], footprintOf(lot)) > 1e-6
              ) &&
              Math.hypot(pu - at.centre[0], pv - at.centre[1]) > PLAZA + 1e-6 &&
              layout.streets.every(([[au, av], [bu, bv]]) => {
                const du = bu - au,
                  dv = bv - av,
                  t = Math.max(
                    0,
                    Math.min(
                      1,
                      ((pu - au) * du + (pv - av) * dv) / (du * du + dv * dv)
                    )
                  );

                return (
                  Math.hypot(pu - au - du * t, pv - av - dv * t) >
                  STREET / 2 + 1e-6
                );
              }) &&
              offLanes(layout.lanes, pu, pv)
          ),
          onSite = (landmark: Landmark) =>
            landmarkPoints.filter(
              ({ at: here }) => fromSite(here, sites[landmark]!) < 1e-6
            ),
          temple = onSite('Temple'),
          market = onSite('Marketplace'),
          factory = onSite('Factory'),
          stands = (landmark: Landmark, on: typeof points) =>
            on.length > 0 &&
            Math.min(...on.map(({ y }) => y)) <=
              groundOf(sites[landmark]!).low + 1e-6,
          // A temple: its roof's highest points, along its middle back to front; its stone's top.
          templeSite = sites.Temple!,
          roofs = temple.filter(({ colour }) => isIn(colour, [look.roofs[0]!])),
          ridge = Math.max(...roofs.map(({ y }) => y)),
          ridgeAxes = roofs
            .filter(({ y }) => y > ridge - 1e-6)
            .map(({ at: here }) => axesOf(templeSite, here)),
          stone = temple.filter(({ colour }) => isIn(colour, [TEMPLE_STONE])),
          stoneAxes = stone.map(({ at: here }) => axesOf(templeSite, here)),
          templeBase = groundOf(templeSite).base,
          // Its columns: its stone's points on its floor, three quarter-storey steps up, inside its top step's
          //  corners, gathered by column, each a ring of six; and its stone's points under its lintel, as high as a
          //  storey over its era's smallest building.
          templeFloor = templeBase + look.storey * 0.75,
          templeEaves = templeFloor + look.storey * (look.storeys(1) + 1),
          columnWide = templeSite.width * 0.07,
          columns = groupsOf(
            stone
              .filter(
                ({ at: here, y }) =>
                  Math.abs(y - templeFloor) < 1e-6 &&
                  Math.abs(axesOf(templeSite, here)[0]!) <
                    templeSite.width / 2 - 0.01 &&
                  Math.abs(axesOf(templeSite, here)[1]!) <
                    templeSite.depth / 2 - 0.01
              )
              .map(({ at: here }) => here),
            columnWide * 0.55
          ),
          columnAxes = columns.map((middle) => axesOf(templeSite, middle)),
          // A marketplace's paving, and how high over the land under it.
          paving = market.filter(({ colour }) =>
            isIn(colour, [ROUTE_COLOURS.street])
          ),
          pavingAxes = paving.map(({ at: here }) =>
            axesOf(sites.Marketplace!, here)
          ),
          // A marketplace's awnings' peaks.
          awnings = market.filter(({ colour }) => isIn(colour, AWNINGS)),
          awningTop = Math.max(...awnings.map(({ y }) => y)),
          peaks = new Set(
            awnings
              .filter(({ y }) => y > awningTop - 1e-6)
              .map(({ at: [pu, pv] }) => `${pu.toFixed(5)},${pv.toFixed(5)}`)
          ),
          // A factory's chimneys, how high their tops are, and where they stand, along its front and back to front.
          factorySite = sites.Factory!,
          tops = factory.filter(({ colour }) => isIn(colour, [CHIMNEY_TOP])),
          chimneys = chimneysOf(tops).map(({ at: middle, reach }) => ({
            axes: axesOf(factorySite, middle),
            reach,
          })),
          crown = Math.max(...tops.map(({ y }) => y)),
          factoryBase = groundOf(factorySite).base,
          // Its ridges, by how far back to front each runs along.
          slates = factory.filter(({ colour }) => isIn(colour, [FACTORY_ROOF])),
          ridgeTop = Math.max(...slates.map(({ y }) => y)),
          ridges = new Set(
            slates
              .filter(({ y }) => y > ridgeTop - 1e-6)
              .map(({ at: here }) => axesOf(factorySite, here)[1]!.toFixed(5))
          );

        return {
          templeStands: stands('Temple', temple),
          stallsStand: stallsStand(
            sites.Marketplace!,
            market,
            (pu, pv) => at.heightAt(pu, pv),
            look.storey
          ),
          factoryStands: stands('Factory', factory),
          // Every point not on a house, the plaza or a street on one of its landmarks' sites.
          onSites: landmarkPoints.every(({ at: here }) =>
            Object.values(sites).some((site) => fromSite(here, site!) < 1e-6)
          ),
          temple:
            look.roofing === 'conical'
              ? // Its three terraces' tops, a hut's storey apart.
                [1, 2, 3].every((terraces) =>
                  temple.some(
                    ({ y, colour }) =>
                      isIn(colour, look.walls) &&
                      Math.abs(y - (templeBase + look.storey * terraces)) < 1e-6
                  )
                )
              : // Its ridge running back from its front, over its middle, and its stone up to its lintel's top.
                ridgeAxes.every(([across]) => Math.abs(across) < 1e-6) &&
                Math.max(...ridgeAxes.map(([, ahead]) => Math.abs(ahead))) >
                  templeSite.depth / 3 &&
                Math.abs(
                  Math.max(...stone.map(({ y }) => y)) -
                    (templeBase + look.storey * (look.storeys(1) + 2))
                ) < 1e-6 &&
                Math.abs(
                  Math.max(...stoneAxes.map(([across]) => Math.abs(across))) -
                    templeSite.width / 2
                ) < 1e-6 &&
                Math.abs(
                  Math.max(...stoneAxes.map(([, ahead]) => Math.abs(ahead))) -
                    templeSite.depth / 2
                ) < 1e-6 &&
                // Twelve columns, six along its front and six along its back, each as far in from them, spread across
                //  it, each from its floor up to its lintel.
                columns.length === 12 &&
                columnAxes.filter(([, ahead]) => ahead > 0).length === 6 &&
                columnAxes.every(
                  ([, ahead]) =>
                    Math.abs(Math.abs(ahead) - Math.abs(columnAxes[0]![1]!)) <
                      1e-6 && Math.abs(ahead) > templeSite.depth / 4
                ) &&
                Math.max(...columnAxes.map(([across]) => across)) -
                  Math.min(...columnAxes.map(([across]) => across)) >
                  templeSite.width / 2 &&
                columns.every(([cu, cv]) =>
                  stone.some(
                    ({ at: [pu, pv], y }) =>
                      Math.abs(y - templeEaves) < 1e-6 &&
                      Math.hypot(pu - cu, pv - cv) < columnWide / 2 + 1e-6
                  )
                ),
          // Paved out to its site's edges, a road's lift over the land.
          paved:
            paving.length > 0 &&
            Math.abs(
              Math.max(...pavingAxes.map(([across]) => Math.abs(across))) -
                sites.Marketplace!.width / 2
            ) < 1e-6 &&
            Math.abs(
              Math.max(...pavingAxes.map(([, ahead]) => Math.abs(ahead))) -
                sites.Marketplace!.depth / 2
            ) < 1e-6 &&
            paving.every(
              ({ at: [pu, pv], y }) =>
                Math.abs(y - at.heightAt(pu, pv) - LIFT.road) < 5e-4
            ),
          awnings: peaks.size,
          ridges: ridges.size,
          // Two, at its back corners, one either side, each on its roof.
          chimneys:
            chimneys.length === 2 &&
            chimneys.every(
              ({ axes: [across, ahead], reach }) =>
                Math.abs(across) >= factorySite.width * 0.3 &&
                ahead <= -factorySite.depth * 0.25 &&
                Math.abs(across) + reach <= factorySite.width / 2 &&
                Math.abs(ahead) + reach <= factorySite.depth / 2
            ) &&
            chimneys[0]!.axes[0] * chimneys[1]!.axes[0] < 0,
          crown:
            Math.abs(
              crown -
                (factoryBase +
                  look.storey *
                    Math.max(2 + 4, look.storeys(tierFor(8) + 2) + 2))
            ) < 1e-6,
        };
      }),
      // A size-30 city's factory: its chimneys over every house.
      overHouses = [undefined, ...eras].map((era) => {
        const { layout, points } = laidOf(
            overlayFor(cityWith(era, ['Factory'], false, false, 30), [])!
          ),
          lots = layout.lots.map(footprintOf),
          houses = Math.max(
            ...points
              .filter(
                ({ at: here, colour }) =>
                  !isIn(colour, flamesAndFlags) &&
                  lots.some((corners) => fromFootprint(here, corners) < 1e-6)
              )
              .map(({ y }) => y)
          ),
          crown = Math.max(
            ...points
              .filter(({ colour }) => isIn(colour, [CHIMNEY_TOP]))
              .map(({ y }) => y)
          );

        return crown > houses;
      }),
      // Its palace, temple, marketplace and factory drawn with detail (`FACADE`) as its houses are, in each era and with
      //  none: how many points on their sites have none, but its marketplace's paving, its chimneys' tops, and an
      //  ancient hut's or shrine's daub walls, which are as plain as its houses' are.
      plainOnSites = [undefined, ...eras].map((era) => {
        const look = era ? LOOKS[era] : UNDATED,
          { layout, laid, points } = laidOf(
            overlayFor(cityWith(era, ['Palace', ...all]), [])!
          ),
          sites = Object.values(layout.sites!),
          detailed = new Set<number>();

        for (let entry = 0; entry < laid.facades.length; entry += 5) {
          if (laid.facades[entry + 3]! > 0.5) {
            detailed.add(laid.facades[entry]!);
          }
        }

        return [
          sites.length,
          points.filter(
            ({ at: here, y, colour }, point) =>
              !detailed.has(point) &&
              sites.some((site) => fromSite(here, site!) < 1e-6) &&
              !isIn(colour, [
                ROUTE_COLOURS.street,
                CHIMNEY_TOP,
                ...flamesAndFlags,
              ]) &&
              !(
                look.wallStyle === FACADE.daub &&
                isIn(colour, look.walls) &&
                // A temple's daub is its shrine's, over its ziggurat's three terraces of mud brick.
                (layout.sites!.Temple === undefined ||
                  fromSite(here, layout.sites!.Temple) >= 1e-6 ||
                  y > look.storey * 3 - 1e-6)
              )
          ).length,
        ];
      }),
      // Rioting and celebrating with all of them, a street out every way, size 30, with no era and the modern one; and
      //  one more rioting: smoke's and pennants' points in a temple or a marketplace lower than its top, in a factory's
      //  shed lower than its ridges' top, or in one of its chimneys lower than its top.
      crossing = (() => {
        const everyWay = [
            [0, -1],
            [1, -1],
            [1, 0],
            [1, 1],
            [0, 1],
            [-1, 1],
            [-1, 0],
            [-1, -1],
          ].map((offset) => neighbour(offset as [number, number], ['Road'])),
          counted = { smoke: 0, pennants: 0 },
          // How many points a puff of smoke has: a quad's six.
          puffPoints = 6;
        // Whether City-66's smoke would reach into a chimney if it weren't told what stands among its roofs.
        let unwarned = false;

        [
          ...Array.from({ length: 12 }, (_, city) =>
            [undefined, 'modern' as Era].flatMap((era) =>
              [true, false].map(
                (rioting) =>
                  [city, era, rioting] as [number, Era | undefined, boolean]
              )
            )
          ).flat(),
          // The one, of 300 in three eras, whose smoke would cross one if it weren't told they're there.
          [66, undefined, true] as [number, Era | undefined, boolean],
        ].forEach(([city, era, rioting]) => {
          const overlay = overlayFor(
              cityWith(era, all, rioting, !rioting, 30, `City-${city}`),
              everyWay
            )!,
            { layout, laid, points } = laidOf(overlay),
            sites = layout.sites!,
            topOf = (landmark: Landmark, colours?: readonly string[]) =>
              Math.max(
                ...points
                  .filter(
                    ({ at: here, colour }) =>
                      fromSite(here, sites[landmark]!) < 1e-6 &&
                      !isIn(colour, flamesAndFlags) &&
                      (colours === undefined || isIn(colour, colours))
                  )
                  .map(({ y }) => y)
              ),
            tops = {
              Temple: topOf('Temple'),
              Marketplace: topOf('Marketplace'),
              Factory: topOf('Factory', [FACTORY_ROOF]),
            },
            chimneyTops = points.filter(({ colour }) =>
              isIn(colour, [CHIMNEY_TOP])
            ),
            crown = Math.max(...chimneyTops.map(({ y }) => y)),
            chimneys = chimneysOf(chimneyTops),
            inside = (pu: number, py: number, pv: number) =>
              (Object.keys(tops) as (keyof typeof tops)[]).some(
                (landmark) =>
                  fromSite([pu, pv], sites[landmark]!) === 0 &&
                  py < tops[landmark]
              ) ||
              (py < crown &&
                chimneys.some(
                  ({ at: [cu, cv], reach }) =>
                    Math.hypot(pu - cu, pv - cv) < reach
                ));

          if (city === 66) {
            // Its houses' roofs, as they're laid, and its smoke with nothing among them.
            const look = era ? LOOKS[era] : UNDATED,
              roofs = layout.lots.map((lot) => {
                const { storeys, storey } = buildingOf(lot, look),
                  top =
                    Math.max(
                      ...[lot.at, ...footprintOf(lot)].map(([gu, gv]) =>
                        at.heightAt(gu, gv)
                      )
                    ) +
                    storey * storeys;

                return {
                  at: lot.at,
                  width: lot.width,
                  eaves: top,
                  peak: top + lot.width * look.rise,
                };
              });

            unwarned = disorderPieces({
              centre: at.centre,
              units,
              roofs,
              seed: overlay.city!.seed,
              columns: overlay.city!.disorder ?? 0,
              ground: (gu, gv) => at.heightAt(gu, gv),
            }).some(
              ({ kind, at: [pu, py, pv], size: [wide, tall] }) =>
                kind === 'smoke' &&
                py - tall / 2 < crown &&
                chimneys.some(
                  ({ at: [cu, cv], reach }) =>
                    Math.hypot(pu - cu, pv - cv) < wide / 2 + reach
                )
            );
          }

          if (rioting) {
            // Each plume, from its first puff's points, its foot and its scale and lean (`plume.ts`), and the balls up
            //  it that all of it is within whatever its phase (`plumeEnvelope`): each its middle, how far out it
            //  reaches, and its foot; in one of them lower than its top, or reaching a chimney lower than its top.
            const balls = new Map<
              string,
              { middle: [number, number]; reach: number; foot: number }[]
            >();

            for (
              let first = 0;
              first < laid.smoke.positions.length;
              first += puffPoints * 3
            ) {
              const [fu, fy, fv] = laid.smoke.positions.slice(first, first + 3),
                [scale, lu, lv] = laid.smoke.colours.slice(
                  (first / 3) * 4,
                  (first / 3) * 4 + 3
                );

              balls.set(
                `${fu},${fy},${fv}`,
                plumeEnvelope(scale!, [lu!, lv!], DISORDER.puffs).map(
                  ({ at: [bu, by, bv], reach }) => ({
                    middle: [fu! + bu, fv! + bv],
                    reach,
                    foot: fy! + by - reach,
                  })
                )
              );
            }

            [...balls.values()].flat().forEach(({ middle, reach, foot }) => {
              counted.smoke +=
                (Object.keys(tops) as (keyof typeof tops)[]).some(
                  (landmark) =>
                    fromSite(middle, sites[landmark]!) < reach &&
                    foot! < tops[landmark]
                ) ||
                (foot! < crown &&
                  chimneys.some(
                    ({ at: [cu, cv], reach: wide }) =>
                      Math.hypot(middle[0] - cu, middle[1] - cv) < reach + wide
                  ))
                  ? 1
                  : 0;
            });
          } else {
            points.forEach(({ at: [pu, pv], y, colour }) => {
              counted.pennants +=
                isIn(colour, PENNANTS) && inside(pu, y, pv) ? 1 : 0;
            });
          }
        });

        return { ...counted, unwarned };
      })();

    expect(
      'a city’s temple, marketplace and factory, from its buildings, each drawn on its site in its era, on the ground: a temple’s gable to its front and its columns along its front and back, a marketplace paved with six stalls standing on it, a factory’s four ridges and its chimneys at its back over the city; each with its walls’ and roofs’ detail; no smoke or pennant through them, where smoke would go if they weren’t there',
      [
        overlayFor(
          cityWith(undefined, ['Factory', 'Supermarket', ...all.slice(0, 2)]),
          []
        )!.city!.landmarks,
        LANDMARKS,
        drawn,
        overHouses,
        plainOnSites,
        crossing,
      ],
      [
        ['Temple', 'Marketplace', 'Factory'],
        [
          'Palace',
          'Temple',
          'Marketplace',
          'Factory',
          'Library',
          'Colosseum',
          'Cathedral',
          'Granary',
          'University',
          'Barracks',
          'Courthouse',
          'Bank',
        ],
        [undefined, ...eras].map(() => ({
          templeStands: true,
          stallsStand: true,
          factoryStands: true,
          onSites: true,
          temple: true,
          paved: true,
          awnings: 6,
          ridges: 4,
          chimneys: true,
          crown: true,
        })),
        [undefined, ...eras].map(() => true),
        [undefined, ...eras].map(() => [4, 0]),
        { smoke: 0, pennants: 0, unwarned: true },
      ]
    );

    // A factory's chimneys each smoke (`plume.ts`), a plume rising from just over its top: none from a city with no
    //  factory.
    {
      const smoking = (improvements: string[]) => {
          const laid = soup();

          layOverlay(
            overlayFor(cityWith(undefined, improvements), [])!,
            place(17, 3),
            laid
          );

          return laid;
        },
        factory = smoking(['Factory']),
        feet = new Map<string, [number, number, number, number]>();

      for (let at = 0; at < factory.smoke.positions.length; at += 6 * 3) {
        const [u, y, v] = factory.smoke.positions.slice(at, at + 3);

        feet.set(`${u},${y},${v}`, [
          u!,
          y!,
          v!,
          factory.smoke.colours[(at / 3) * 4]!,
        ]);
      }

      // The highest of what's drawn within a chimney's reach of each foot: its chimney's top.
      const under = [...feet.values()].map(([u, y, v]) => {
        let top = -Infinity;

        for (let at = 0; at < factory.positions.length; at += 3) {
          if (
            Math.hypot(
              factory.positions[at]! - u,
              factory.positions[at + 2]! - v
            ) < 0.01
          ) {
            top = Math.max(top, factory.positions[at + 1]!);
          }
        }

        return y - top;
      });

      expect(
        'a factory’s chimneys each smoke, a plume of their own rising from just over its top, drifting with the wind; a city with no factory, none',
        [
          feet.size,
          factory.smoke.positions.length / 3,
          [...feet.values()].every(
            ([, , , scale]) => Math.abs(scale - FACTORY_SMOKE) < 1e-6
          ),
          under.every((over) => over > 0 && over < 0.03),
          smoking(['Temple']).smoke.positions.length,
        ],
        [2, 2 * plumePuffs(FACTORY_SMOKE) * 6, true, true, 0]
      );

      // Among every landmark, in every era: none of what's drawn solid within any of its smoke, a cathedral's spire,
      //  say, in the way the wind takes it, whatever its phase (`plumeEnvelope`); a chimney whose smoke would be,
      //  smokeless.
      const through = [undefined, ...eras].flatMap((era) => {
        const laid = soup();

        layOverlay(
          overlayFor(cityWith(era, [...LANDMARKS]), [])!,
          place(17, 3),
          laid
        );

        const balls: { at: number[]; reach: number }[] = [];

        for (let at = 0; at < laid.smoke.positions.length; at += 6 * 3) {
          const [u, y, v] = laid.smoke.positions.slice(at, at + 3),
            [scale, lu, lv] = laid.smoke.colours.slice(
              (at / 3) * 4,
              (at / 3) * 4 + 3
            );

          plumeEnvelope(scale!, [lu!, lv!], 16).forEach(
            ({ at: [bu, by, bv], reach }) =>
              balls.push({ at: [u! + bu, y! + by, v! + bv], reach })
          );
        }

        const inside = balls.filter(({ at: [bu, by, bv], reach }) => {
          for (let at = 0; at < laid.positions.length; at += 3) {
            if (
              Math.hypot(
                laid.positions[at]! - bu!,
                laid.positions[at + 1]! - by!,
                laid.positions[at + 2]! - bv!
              ) < reach
            ) {
              return true;
            }
          }

          return false;
        });

        return inside.length > 0 ? [`${era}: ${inside.length} balls`] : [];
      });

      expect(
        'a factory’s smoke, among all of a city’s landmarks in every era, never through any of them',
        through,
        []
      );
    }

    // A city's library, colosseum and cathedral, in each era. Each on its site, standing on the ground there, with
    //  detail on all of it but a colosseum's sand. A library: four columns along its porch, from its floor a quarter
    //  storey up, and its dome, the highest of it, over its hall, behind the porch. A colosseum: open over its middle,
    //  its seats coming down to its sand, facing up and in, its wall as tall as 0.28 of its width, its sand 0.15 of
    //  that up. A cathedral: its spire at its front over its middle, six storeys up at the least, its nave's ridge
    //  running back from it, and its transept out to its sides.
    const added = ['Library', 'Colosseum', 'Cathedral'],
      addedDrawn = [undefined, ...eras].map((era) => {
        const look = era ? LOOKS[era] : UNDATED,
          { layout, laid, points } = laidOf(
            overlayFor(cityWith(era, added), [])!
          ),
          sites = layout.sites!,
          detailed = new Set<number>();

        for (let entry = 0; entry < laid.facades.length; entry += 5) {
          if (laid.facades[entry + 3]! > 0.5) {
            detailed.add(laid.facades[entry]!);
          }
        }

        const numbered = points.map((point, index) => ({ ...point, index })),
          onSite = (landmark: Landmark) =>
            numbered.filter(
              ({ at: here }) => fromSite(here, sites[landmark]!) < 1e-6
            ),
          stands = (landmark: Landmark) =>
            Math.min(...onSite(landmark).map(({ y }) => y)) <=
            groundOf(sites[landmark]!).low + 1e-6,
          library = sites.Library!,
          libraryBase = groundOf(library).base,
          libraryPoints = onSite('Library'),
          dome = libraryPoints.filter(({ colour }) =>
            isIn(colour, [LIBRARY_DOME])
          ),
          domeTop = dome.reduce((top, point) =>
            point.y > top.y ? point : top
          ),
          porchFloor = libraryBase + look.storey / 4,
          porch = library.depth * 0.24,
          columns = groupsOf(
            libraryPoints
              .filter(
                ({ at: here, y, colour }) =>
                  isIn(colour, [TEMPLE_STONE]) &&
                  Math.abs(y - porchFloor) < 1e-6 &&
                  axesOf(library, here)[1]! > library.depth / 2 - porch &&
                  Math.abs(axesOf(library, here)[0]!) < library.width / 2 - 1e-3
              )
              .map(({ at: here }) => here),
            library.width * 0.07 * 0.55
          ),
          colosseum = sites.Colosseum!,
          colosseumBase = groundOf(colosseum).base,
          colosseumPoints = onSite('Colosseum'),
          colosseumTop = colosseumBase + colosseum.width * 0.28,
          arenaFloor = colosseumBase + colosseum.width * 0.28 * 0.15,
          inArena = (here: [number, number], by: number) => {
            const [across, ahead] = axesOf(colosseum, here);

            return (
              (across! / ((colosseum.width * ARENA * by) / 2)) ** 2 +
                (ahead! / ((colosseum.depth * ARENA * by) / 2)) ** 2 <=
              1 + 1e-6
            );
          },
          sand = colosseumPoints.filter(({ colour }) =>
            isIn(colour, [ARENA_SAND])
          ),
          colosseumStone = colosseumPoints.filter(({ colour }) =>
            isIn(colour, [COLOSSEUM_STONE])
          ),
          // Its seats' triangles, those of its stone wholly over its arena's floor with a point at its foot: which way
          //  each faces, as it's wound, how it lies from its middle, and whether each point's normal agrees with it,
          //  so they face up and in, seen from above, and lit as they face.
          seats = (() => {
            const found: {
              facing: [number, number, number];
              toMiddle: [number, number];
              lit: number[];
            }[] = [];

            for (let at = 0; at < laid.positions.length; at += 9) {
              const corners = [0, 1, 2].map((corner) => at / 3 + corner),
                [a, b, c] = corners.map((point) => [
                  laid.positions[point * 3]!,
                  laid.positions[point * 3 + 1]!,
                  laid.positions[point * 3 + 2]!,
                ]) as [number, number, number][];

              if (
                corners.every(
                  (point) =>
                    fromSite(points[point]!.at, colosseum) < 1e-6 &&
                    isIn(points[point]!.colour, [COLOSSEUM_STONE]) &&
                    points[point]!.y > arenaFloor - 1e-6
                ) &&
                corners.some((point) => inArena(points[point]!.at, 1))
              ) {
                const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
                  ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
                  facing: [number, number, number] = [
                    ab[1]! * ac[2]! - ab[2]! * ac[1]!,
                    ab[2]! * ac[0]! - ab[0]! * ac[2]!,
                    ab[0]! * ac[1]! - ab[1]! * ac[0]!,
                  ];

                found.push({
                  facing,
                  toMiddle: [
                    colosseum.at[0] - (a[0] + b[0] + c[0]) / 3,
                    colosseum.at[1] - (a[2] + b[2] + c[2]) / 3,
                  ],
                  lit: corners.map(
                    (point) =>
                      laid.normals[point * 3]! * facing[0] +
                      laid.normals[point * 3 + 1]! * facing[1] +
                      laid.normals[point * 3 + 2]! * facing[2]
                  ),
                });
              }
            }

            return found;
          })(),
          cathedral = sites.Cathedral!,
          cathedralBase = groundOf(cathedral).base,
          cathedralPoints = onSite('Cathedral'),
          lead = cathedralPoints.filter(({ colour }) =>
            isIn(colour, [CATHEDRAL_ROOF])
          ),
          spire = lead.reduce((top, point) => (point.y > top.y ? point : top)),
          spireAxes = axesOf(cathedral, spire.at),
          cathedralStone = cathedralPoints.filter(({ colour }) =>
            isIn(colour, [CATHEDRAL_STONE])
          );

        return {
          sites: added.every((landmark) => sites[landmark as Landmark]),
          stand: added.every((landmark) => stands(landmark as Landmark)),
          library:
            columns.length === 4 &&
            libraryPoints.every(({ y }) => y <= domeTop.y + 1e-9) &&
            Math.abs(axesOf(library, domeTop.at)[0]!) < 1e-5 &&
            Math.abs(axesOf(library, domeTop.at)[1]! + porch / 2) < 1e-5,
          colosseum:
            sand.length > 0 &&
            sand.every(({ at: here }) => inArena(here, 1)) &&
            Math.abs(Math.max(...sand.map(({ y }) => y)) - arenaFloor) < 1e-3 &&
            Math.abs(
              Math.max(...colosseumStone.map(({ y }) => y)) - colosseumTop
            ) < 1e-6 &&
            colosseumStone.some(
              ({ at: here, y }) =>
                inArena(here, 1) && Math.abs(y - arenaFloor) < 1e-6
            ) &&
            colosseumPoints.every(
              ({ at: here, y }) => !inArena(here, 0.5) || y < arenaFloor + 1e-3
            ) &&
            seats.length > 0 &&
            seats.every(
              ({ facing: [fx, fy, fz], toMiddle: [tx, tz], lit }) =>
                fy > 0 && fx * tx + fz * tz > 0 && lit.every((dot) => dot > 0)
            ),
          cathedral:
            Math.abs(spireAxes[0]!) < 1e-6 &&
            spireAxes[1]! > 0 &&
            spire.y > cathedralBase + look.storey * 6 &&
            lead.some(
              ({ at: here, y }) =>
                y < spire.y - 1e-3 &&
                Math.abs(axesOf(cathedral, here)[0]!) < 1e-6 &&
                axesOf(cathedral, here)[1]! < -cathedral.depth / 4
            ) &&
            cathedralStone.some(
              ({ at: here }) =>
                Math.abs(
                  Math.abs(axesOf(cathedral, here)[0]!) - cathedral.width / 2
                ) < 1e-6
            ),
          plain: added
            .flatMap((landmark) => onSite(landmark as Landmark))
            .filter(
              ({ index, colour }) =>
                !detailed.has(index) && !isIn(colour, [ARENA_SAND])
            ).length,
        };
      });

    expect(
      'a city’s library, colosseum and cathedral, from its buildings, each drawn on its site in its era, on the ground: a library’s porch of four columns and its dome over its hall, a colosseum open over its sand, its seats down to it, and a cathedral’s spire at its front over its nave and transept; each with its detail',
      addedDrawn,
      [undefined, ...eras].map(() => ({
        sites: true,
        stand: true,
        library: true,
        colosseum: true,
        cathedral: true,
        plain: 0,
      }))
    );

    // A city's granary and university, in each era. Each on its site, standing on the ground there, with detail on all
    //  of it. A granary: two cones, either side of its middle across it. A university: its tower's peak the highest of
    //  it, over its middle, two storeys over the hall's two at the least.
    const more = ['Granary', 'University'],
      moreDrawn = [undefined, ...eras].map((era) => {
        const look = era ? LOOKS[era] : UNDATED,
          { layout, laid, points } = laidOf(
            overlayFor(cityWith(era, more), [])!
          ),
          sites = layout.sites!,
          detailed = new Set<number>();

        for (let entry = 0; entry < laid.facades.length; entry += 5) {
          if (laid.facades[entry + 3]! > 0.5) {
            detailed.add(laid.facades[entry]!);
          }
        }

        const numbered = points.map((point, index) => ({ ...point, index })),
          onSite = (landmark: Landmark) =>
            numbered.filter(
              ({ at: here }) => fromSite(here, sites[landmark]!) < 1e-6
            ),
          granary = sites.Granary!,
          granaryRoofs = onSite('Granary').filter(({ colour }) =>
            isIn(colour, [look.roofs[0]!])
          ),
          granaryTop = Math.max(...granaryRoofs.map(({ y }) => y)),
          granaryPeaks = granaryRoofs
            .filter(({ y }) => y > granaryTop - 1e-6)
            .map(({ at: here }) => axesOf(granary, here)),
          university = sites.University!,
          universityBase = groundOf(university).base,
          universityPoints = onSite('University'),
          universityTop = universityPoints.reduce((top, point) =>
            point.y > top.y ? point : top
          );

        return {
          sites: more.every((landmark) => sites[landmark as Landmark]),
          stand: more.every(
            (landmark) =>
              Math.min(...onSite(landmark as Landmark).map(({ y }) => y)) <=
              groundOf(sites[landmark as Landmark]!).low + 1e-6
          ),
          granary:
            granaryPeaks.length > 0 &&
            granaryPeaks.some(([across]) => across! < -granary.width / 8) &&
            granaryPeaks.some(([across]) => across! > granary.width / 8),
          university:
            Math.hypot(...axesOf(university, universityTop.at)) < 1e-5 &&
            universityTop.y > universityBase + look.storey * 4,
          plain: more
            .flatMap((landmark) => onSite(landmark as Landmark))
            .filter(({ index }) => !detailed.has(index)).length,
        };
      });

    expect(
      'a city’s granary and university, from its buildings, each drawn on its site in its era, on the ground: a granary’s two silos either side and a university’s tower over its middle; each with its detail',
      moreDrawn,
      [undefined, ...eras].map(() => ({
        sites: true,
        stand: true,
        granary: true,
        university: true,
        plain: 0,
      }))
    );

    // A city's barracks, courthouse and bank, in each era. Each on its site, standing on the ground there. Barracks: two roofs, behind and in front of its middle, and its flag the highest of
    //  it, over its middle. A courthouse: pale stone columns at its front, and its cupola's peak the highest of it,
    //  behind its middle. A bank: three storeys over the ground at the least, flat on top, its cornice reaching out
    //  past its site. Barracks' flag is checked by its colour; a courthouse's columns by their tops, at its eaves.
    const civic = ['Barracks', 'Courthouse', 'Bank'] as const,
      civicDrawn = [undefined, ...eras].map((era) => {
        const look = era ? LOOKS[era] : UNDATED,
          { layout, points } = laidOf(
            overlayFor(cityWith(era, [...civic]), [])!
          ),
          sites = layout.sites!,
          onSite = (landmark: Landmark, slack = 1e-6) =>
            points.filter(
              ({ at: here }) => fromSite(here, sites[landmark]!) < slack
            ),
          topOf = (landmark: Landmark) =>
            onSite(landmark).reduce((top, point) =>
              point.y > top.y ? point : top
            ),
          barracks = sites.Barracks!,
          barracksRoofs = onSite('Barracks')
            .filter(({ colour }) => isIn(colour, [look.roofs[0]!]))
            .map(({ at: here }) => axesOf(barracks, here)[1]!),
          flag = topOf('Barracks'),
          courthouse = sites.Courthouse!,
          // Its columns' tops: pale stone at its eaves, two storeys up, inside its lintel's ends, where only they are.
          columns = onSite('Courthouse')
            .filter(
              ({ colour, y, at: here }) =>
                isIn(colour, [TEMPLE_STONE]) &&
                Math.abs(
                  y -
                    (groundOf(courthouse).base +
                      look.storey * COURTHOUSE_STOREYS)
                ) < 1e-6 &&
                Math.abs(axesOf(courthouse, here)[0]!) < courthouse.width * 0.4
            )
            .map(({ at: here }) => axesOf(courthouse, here)[1]!),
          cupola = topOf('Courthouse'),
          bank = sites.Bank!,
          bankTop = Math.max(...onSite('Bank').map(({ y }) => y)),
          // Out past its site, no further than its cornice reaches.
          cornice = onSite('Bank', bank.width * CORNICE_OUT).filter(
            ({ at: here }) => fromSite(here, bank) > 1e-4
          );

        return {
          sites: civic.every((landmark) => sites[landmark]),
          stand: civic.every(
            (landmark) =>
              Math.min(...onSite(landmark).map(({ y }) => y)) <=
              groundOf(sites[landmark]!).low + 1e-6
          ),
          barracks:
            barracksRoofs.some((ahead) => ahead < -barracks.depth / 8) &&
            barracksRoofs.some((ahead) => ahead > barracks.depth / 8) &&
            Math.hypot(...axesOf(barracks, flag.at)) < barracks.width / 2 &&
            isIn(flag.colour, [FLAG, FLAGPOLE]) &&
            onSite('Barracks').some(({ colour }) => isIn(colour, [FLAG])),
          courthouse:
            columns.some((ahead) => ahead > courthouse.depth / 4) &&
            axesOf(courthouse, cupola.at)[1]! < 0,
          bank:
            bankTop > groundOf(bank).base + look.storey * 3 - 1e-6 &&
            // Flat on top: its cornice's four corners at least, level.
            onSite('Bank', bank.width * CORNICE_OUT).filter(
              ({ y }) => y > bankTop - 1e-6
            ).length >= 4 &&
            cornice.length > 0 &&
            cornice.every(
              ({ y }) => y > groundOf(bank).base + look.storey * 3 - 1e-6
            ),
        };
      });

    expect(
      'a city’s barracks, courthouse and bank, from its buildings, each drawn on its site in its era, on the ground: barracks’ two wings either side of a yard and their flag over the middle; a courthouse’s columns at its front and its cupola over its hall; a bank three storeys tall under a cornice',
      civicDrawn,
      [undefined, ...eras].map(() => ({
        sites: true,
        stand: true,
        barracks: true,
        courthouse: true,
        bank: true,
      }))
    );

    // Barracks' flag in its owner's colours, where their civilization says them: their first, with a band of their
    //  second across it; all of their one, where the two are one.
    const flown = (colours: [string, string]) => {
        const tile = cityWith(undefined, ['Barracks']) as unknown as {
            city: { player: object };
          },
          owned = {
            ...tile,
            city: {
              ...tile.city,
              player: {
                ...tile.city.player,
                civilization: {
                  attributes: [{ name: 'colors', value: [...colours, '#000'] }],
                },
              },
            },
          } as unknown as Parameters<typeof overlayFor>[0],
          overlay = overlayFor(owned, [])!,
          { layout, points } = laidOf(overlay),
          site = layout.sites!.Barracks!,
          onBarracks = points.filter(
            ({ at: here }) => fromSite(here, site) < 1e-6
          ),
          // The field's, and its band's: the band standing out of both its faces, and inside its top and bottom.
          pole = Math.max(site.width, site.depth) * 0.04,
          field = onBarracks.filter(({ colour }) => isIn(colour, [colours[0]])),
          band = onBarracks.filter(({ colour }) => isIn(colour, [colours[1]])),
          aheads = band.map(({ at: here }) => axesOf(site, here)[1]!),
          heights = (from: typeof band) => from.map(({ y }) => y);

        return [
          overlay.city!.colours,
          ...colours.map((colour) =>
            onBarracks.some((point) => isIn(point.colour, [colour]))
          ),
          onBarracks.some((point) => isIn(point.colour, [FLAG])),
          colours[0] === colours[1] ||
            (aheads.some((ahead) => ahead > pole / 4 + 1e-9) &&
              aheads.some((ahead) => ahead < -pole / 4 - 1e-9) &&
              Math.min(...heights(band)) > Math.min(...heights(field)) &&
              Math.max(...heights(band)) < Math.max(...heights(field))),
        ];
      },
      oneColour = flown(['#2a4fb8', '#2a4fb8']);

    expect(
      'barracks fly their owner’s colours, their second as a band across their first, and none of the red; one colour, all of it',
      [flown(['#2a4fb8', '#e8d24a']), oneColour.slice(0, 2)],
      [
        [['#2a4fb8', '#e8d24a'], true, true, false, true],
        [['#2a4fb8', '#2a4fb8'], true],
      ]
    );
  }

  // A big modern city, on flat land: how many storeys its tallest building has, and how tall its tallest roof stands
  //  over its walls' foot, sunk a little under the ground, against `TOWERS` storeys and a slab on the widest lot.
  {
    const flat = place(17, 3, { height: () => 0.05 }),
      big = overlayFor(eraCity('modern', false, false, 30), [])!,
      bigLots = sprawl(flat, big.city!, units).lots,
      // Each point laid on the flat land in one of `colours`, how high.
      heights = (colours: readonly string[]) => {
        const laid = soup(),
          wanted = colours.map((css) => new Color(css)),
          found: number[] = [];

        layOverlay(big, flat, laid);

        for (let point = 0; point < laid.colours.length; point += 3) {
          if (
            wanted.some(
              ({ r, g, b }) =>
                Math.abs(laid.colours[point]! - r) < 1e-4 &&
                Math.abs(laid.colours[point + 1]! - g) < 1e-4 &&
                Math.abs(laid.colours[point + 2]! - b) < 1e-4
            )
          ) {
            found.push(laid.positions[point + 1]!);
          }
        }

        return found;
      },
      foot = Math.min(...heights(LOOKS.modern.walls)),
      top = Math.max(...heights(LOOKS.modern.roofs)),
      widest = Math.max(...bigLots.map(({ width }) => width)),
      capped = TOWERS * LOOKS.modern.storey;

    expect(
      'a big modern city: its tallest towers TOWERS storeys, and no taller as drawn',
      [
        Math.max(
          ...bigLots.map((lot) => buildingOf(lot, LOOKS.modern).storeys)
        ),
        top - foot >= capped,
        top - foot <= capped + LOOKS.modern.rise * widest + 0.005 + 1e-6,
      ],
      [TOWERS, true, true]
    );
  }

  expect(
    "a city's houses on a neighbour's square in its era, none with no age",
    [
      suburbIn('medieval').suburbs.map(({ era }) => era),
      suburbIn().suburbs.map((plan) => 'era' in plan),
      pointsIn(suburbIn('medieval'), LOOKS.medieval.walls).length > 0,
      pointsIn(suburbIn('medieval'), [HOUSE]).length,
      pointsIn(suburbIn(), [HOUSE]).length > 0,
    ],
    [['medieval'], [false], true, 0, true]
  );

  // In its owner's tradition (`STYLES`) too: its houses in its walls, none in the era's own.
  const easternSuburb = suburbIn('medieval', undefined, 'eastern');

  expect(
    "a city's houses on a neighbour's square in its owner's tradition",
    [
      easternSuburb.suburbs.map(({ style }) => style),
      pointsIn(easternSuburb, STYLES.eastern.medieval!.walls).length > 0,
      pointsIn(easternSuburb, LOOKS.medieval.walls).length,
    ],
    [['eastern'], true, 0]
  );
}

// A city in civil disorder (spec §7.4, `disorder.ts`), as it's shown, on sloping land: its plan says how many columns
//  its size has, so its square's laid again as it goes into disorder and out of it. Laid, at each size, as many fires
//  as that on roofs behind its middle, each tongue of flame standing on the eaves of the roof laid there, and a plume of
//  smoke over each fire's flames (`plume.ts`), over the roof's peak, leaning away from its units, with embers rising
//  from it; every point of them keeping the room its buildings leave its units; the smoke see-through, a mesh of its
//  own, none of it laid solid or in the haze; none out of disorder.
if (share(1)) {
  const tileOf = (size: number, disorder: boolean) =>
      ({
        ...square(['Road']),
        city: {
          id: 'City-Riot',
          name: 'Riot',
          growth: { size },
          civilDisorderDeclared: disorder,
        },
      } as unknown as Parameters<typeof overlayFor>[0]),
    // Land rising to the south-east, steeply enough that a house's highest corner stands well over its middle.
    at = place(17, 3, {
      height: (u, v) => 0.05 + 0.12 * (u - 17) + 0.08 * (v - 3),
    }),
    units: [number, number] = [at.centre[0], at.centre[1] + IN_FRONT_OF_CITY],
    laidOf = (overlay: SquareOverlay) =>
      overlayMesh(16, 2, [{ overlay, place: at }]),
    // Each point of what's solid in one of `colours`, back on the ground and its height, laid on its own in a chunk
    //  whose corner's at (16, 2), so its points are moved back each way.
    pointsOf = (overlay: SquareOverlay, colours: readonly string[]) => {
      const laid = laidOf(overlay),
        wanted = colours.map((css) => new Color(css)),
        found: [number, number, number][] = [];

      for (let point = 0; point < laid.colours.length; point += 3) {
        if (
          wanted.some(
            ({ r, g, b }) =>
              Math.abs(laid.colours[point]! - r) < 1e-4 &&
              Math.abs(laid.colours[point + 1]! - g) < 1e-4 &&
              Math.abs(laid.colours[point + 2]! - b) < 1e-4
          )
        ) {
          found.push([
            laid.positions[point]! + 16,
            laid.positions[point + 1]!,
            laid.positions[point + 2]! + 2,
          ]);
        }
      }

      return found;
    },
    // Each point of `laid` (its positions and its colours, four numbers a point), back on the ground, and its four.
    quadsOf = ({
      positions,
      colours,
    }: {
      positions: ArrayLike<number>;
      colours: ArrayLike<number>;
    }) =>
      Array.from({ length: positions.length / 3 }, (_, point) => ({
        at: [
          positions[point * 3]! + 16,
          positions[point * 3 + 1]!,
          positions[point * 3 + 2]! + 2,
        ] as [number, number, number],
        four: Array.from({ length: 4 }, (_, n) => colours[point * 4 + n]!),
      })),
    // At `size`, rioting: its plan's columns, how many roofs burn, whether each flame stands on the eaves of the roof
    //  laid under it, behind the middle; whether there's a plume over each fire, over its roof's peak and its flames'
    //  tips, leaning away from its units, with embers; whether all of it keeps its units' room; and whether the smoke's
    //  all in a mesh of its own, six points to a puff, as many as its plume has, none of it laid solid or in the haze.
    laidAt = (size: number) => {
      const rioting = overlayFor(tileOf(size, true), [])!,
        laid = laidOf(rioting),
        { lots } = sprawl(at, rioting.city!, units),
        fire = quadsOf(laid.fire),
        flames = fire.filter(({ four }) => four[3] === 0),
        embers = fire.filter(({ four }) => four[3] === 1),
        smoke = quadsOf(laid.smoke),
        roofs = pointsOf(rioting, ROOFS),
        // The lot a point's over: within its roof's eaves, its square, turned as it faces.
        lotOver = ([u, , v]: [number, number, number]) =>
          lots.find(({ at: [lu, lv], width, facing }) => {
            const across =
                (u - lu) * Math.cos(facing) - (v - lv) * Math.sin(facing),
              ahead = (u - lu) * Math.sin(facing) + (v - lv) * Math.cos(facing);

            return (
              Math.max(Math.abs(across), Math.abs(ahead)) <= width / 2 + 1e-6
            );
          }),
        // The roof laid over a lot, from its eaves to its peak.
        roofOver = (lot: Lot): [number, number] => {
          const over = roofs.filter((point) => lotOver(point) === lot);

          return [
            Math.min(...over.map(([, y]) => y)),
            Math.max(...over.map(([, y]) => y)),
          ];
        },
        // Each fire's flames' foot and their tallest tip, by the lot they're over.
        burning = new Map<Lot, [number, number]>(),
        // Each plume, by its foot.
        plumes = new Map<string, (typeof smoke)[number]>();

      flames.forEach(({ at: point, four: [, height] }) => {
        const lot = lotOver(point);

        if (lot !== undefined) {
          const [foot, tip] = burning.get(lot) ?? [Infinity, -Infinity];

          burning.set(lot, [
            Math.min(foot, point[1]),
            Math.max(tip, point[1] + height! * FLAME.tallest),
          ]);
        }
      });
      smoke.forEach((puff) => plumes.set(puff.at.join(), puff));

      return [
        rioting.city?.disorder,
        burning.size,
        // One fire to a roof, its tongues each laid once, all of each as it's drawn, licking and bending, within its roof.
        flames.length ===
          burning.size * FLAME_TONGUES.length * FLAME.rungs * 6 &&
          flames.every(({ at: point, four: [width] }) => {
            const lot = lotOver(point);

            return (
              lot !== undefined &&
              Math.hypot(point[0] - lot.at[0], point[2] - lot.at[1]) +
                width! * (0.5 + FLAME.bend) <=
                lot.width / 2 + 1e-6
            );
          }) &&
          [...burning].every(
            ([lot, [foot]]) =>
              lot.at[1] < at.centre[1] &&
              Math.abs(foot - roofOver(lot)[0]) < 1e-4
          ),
        // A plume over each fire, over its roof's peak and its flames' tips, leaning away from its units, as big as a
        //  city's are, with as many puffs as that, and embers from the same foot.
        plumes.size === burning.size &&
          [...plumes.values()].every(({ at: foot, four: [scale, u, v] }) => {
            const lot = lotOver(foot),
              fire = lot === undefined ? undefined : burning.get(lot);

            return (
              lot !== undefined &&
              fire !== undefined &&
              foot[1] > fire[1] &&
              foot[1] > roofOver(lot)[1] &&
              Math.abs(scale! - DISORDER.plume) < 1e-6 &&
              Math.abs(Math.hypot(u!, v!) - 1) < 1e-6 &&
              u! * (foot[0] - units[0]) + v! * (foot[2] - units[1]) > 0
            );
          }) &&
          smoke.length === plumes.size * plumePuffs(DISORDER.plume) * 6 &&
          embers.length === plumes.size * plumeEmbers(DISORDER.plume) * 6 &&
          embers.every(({ at: foot }) => plumes.has(foot.join())),
        // All of it, as it's drawn: each flame as wide as it bends to, and each plume all the balls up it that all of it
        //  is within whatever its phase (`plumeEnvelope`).
        flames.every(
          ({ at: [u, , v], four: [width] }) =>
            Math.hypot(u - units[0], v - units[1]) -
              width! * (0.5 + FLAME.bend) >=
            DISORDER_ROOM - 1e-6
        ) &&
          [...plumes.values()].every(
            ({ at: [u, , v], four: [scale, lu, lv] }) =>
              plumeEnvelope(scale!, [lu!, lv!], DISORDER.puffs).every(
                ({ at: [bu, , bv], reach }) =>
                  Math.hypot(u + bu - units[0], v + bv - units[1]) - reach >=
                  DISORDER_ROOM - 1e-6
              )
          ),
        pointsOf(rioting, [...SMOKE, ...FLAMES]).length === 0 &&
          laid.haze.positions.length === 0,
      ];
    },
    calm = overlayFor(tileOf(9, false), [])!,
    rioting = overlayFor(tileOf(9, true), [])!;

  expect(
    'a city in civil disorder, on sloping land: its plan says how many columns its size has, and none when it’s calm, so its square’s laid again; laid at sizes 3, 4 and 9, as many roofs burning behind its middle, each flame standing on the eaves of the roof laid there, a plume of smoke over its flames and its roof, leaning away from its units, with embers, all of it keeping its units’ room, the smoke see-through; none laid when it’s calm',
    [
      laidAt(3),
      laidAt(4),
      laidAt(9),
      calm.city?.disorder,
      JSON.stringify(calm) !== JSON.stringify(rioting),
      laidOf(calm).fire.positions.length + laidOf(calm).smoke.positions.length,
    ],
    [
      [1, 1, true, true, true, true],
      [2, 2, true, true, true, true],
      [3, 3, true, true, true, true],
      undefined,
      true,
      0,
    ]
  );
}

// A city celebrating (spec §7.4, `celebration.ts`), as it's shown, on sloping land: its plan says how many flags its
//  size has, so its square's laid again as it starts celebrating and stops. Laid, at sizes 3 and 9, as many poles as
//  that, each rising from the peak of the roof laid under it, with its pennant out from its top along one line; none
//  laid when it isn't, nor in a rival's city, which says nothing of it, nor while it's in disorder.
if (share(1)) {
  const tileOf = (size: number, celebrating: boolean) =>
      ({
        ...square(['Road']),
        city: {
          id: 'City-Joy',
          name: 'Joy',
          growth: { size },
          celebrateLeader: celebrating,
        },
      } as unknown as Parameters<typeof overlayFor>[0]),
    // Land rising to the south-east, so each house's peak is its own height.
    at = place(17, 3, {
      height: (u, v) => 0.05 + 0.12 * (u - 17) + 0.08 * (v - 3),
    }),
    units: [number, number] = [at.centre[0], at.centre[1] + IN_FRONT_OF_CITY],
    // Each point of one of `colours`, back on the ground and its height, laid in a chunk whose corner's at (16, 2).
    pointsOf = (overlay: SquareOverlay, colours: readonly string[]) => {
      const laid = overlayMesh(16, 2, [{ overlay, place: at }]),
        wanted = colours.map((css) => new Color(css)),
        found: [number, number, number][] = [];

      for (let point = 0; point < laid.colours.length; point += 3) {
        if (
          wanted.some(
            ({ r, g, b }) =>
              Math.abs(laid.colours[point]! - r) < 1e-4 &&
              Math.abs(laid.colours[point + 1]! - g) < 1e-4 &&
              Math.abs(laid.colours[point + 2]! - b) < 1e-4
          )
        ) {
          found.push([
            laid.positions[point]! + 16,
            laid.positions[point + 1]!,
            laid.positions[point + 2]! + 2,
          ]);
        }
      }

      return found;
    },
    // At `size`, celebrating: its plan's flags, how many lots have a pole, whether each pole's foot is the peak of the
    //  roof laid there, and whether each pole has its pennant: from its top, level with it, out along one line from
    //  its middle, as long as a pennant is.
    laidAt = (size: number) => {
      const celebrating = overlayFor(tileOf(size, true), [])!,
        { lots } = sprawl(at, celebrating.city!, units),
        poles = pointsOf(celebrating, [POLE]),
        pennants = pointsOf(celebrating, PENNANTS),
        roofs = pointsOf(celebrating, ROOFS),
        // The lot a point's within a pole's width of the middle of.
        lotAt = ([u, , v]: [number, number, number]) =>
          lots.find(
            (lot) =>
              Math.hypot(u - lot.at[0], v - lot.at[1]) <= CELEBRATION.poleWidth
          ),
        flying = new Map<Lot, number>();

      poles.forEach((point) => {
        const lot = lotAt(point);

        if (lot !== undefined) {
          flying.set(lot, Math.min(flying.get(lot) ?? Infinity, point[1]));
        }
      });

      return [
        celebrating.city?.celebration,
        flying.size,
        poles.every((point) => lotAt(point) !== undefined) &&
          [...flying].every(([lot, foot]) => {
            // Its roof's apex, at its middle.
            const peak = Math.max(
              ...roofs
                .filter(
                  ([u, , v]) => Math.hypot(u - lot.at[0], v - lot.at[1]) < 1e-6
                )
                .map(([, y]) => y)
            );

            return Math.abs(foot - peak) < 1e-4;
          }),
        // Each pole's pennant, in the band of heights from its top down a pennant's height: some of it at the pole's
        //  middle, its top level with the pole's, and its far end a pennant's length out, the same way for every flag,
        //  as they all point the one way.
        (() => {
          const ends = [...flying].map(([lot, foot]) => {
              const top = foot + CELEBRATION.pole,
                band = pennants.filter(
                  ([, y]) =>
                    y >= top - CELEBRATION.pennantHeight - 1e-4 &&
                    y <= top + 1e-4
                ),
                from = ([u, , v]: [number, number, number]) =>
                  Math.hypot(u - lot.at[0], v - lot.at[1]);

              return {
                atPole: band.some(
                  (point) =>
                    from(point) <= CELEBRATION.pennantDepth &&
                    Math.abs(point[1] - top) < 1e-4
                ),
                ways: band
                  .filter(
                    (point) =>
                      Math.abs(from(point) - CELEBRATION.pennant) < 2e-3
                  )
                  .map(([u, , v]) => Math.atan2(v - lot.at[1], u - lot.at[0])),
              };
            }),
            same = (a: number, b: number) =>
              Math.abs(Math.sin((a - b) / 2)) < 0.03;

          return (
            ends.every(({ atPole }) => atPole) &&
            (ends[0]?.ways ?? []).some((way) =>
              ends.every(({ ways }) => ways.some((other) => same(way, other)))
            )
          );
        })(),
      ];
    },
    calm = overlayFor(tileOf(9, false), [])!,
    celebrating = overlayFor(tileOf(9, true), [])!,
    // A rival's city, its stand-in saying nothing of celebrating; and one celebrating as things stand while it's in
    //  the disorder it declared at the turn's start.
    rival = overlayFor(
      {
        ...square(['Road']),
        city: { id: 'City-Rival', name: 'Rival', growth: { size: 9 } },
      } as unknown as Parameters<typeof overlayFor>[0],
      []
    )!,
    rioting = overlayFor(
      {
        ...square(['Road']),
        city: {
          id: 'City-Joy',
          name: 'Joy',
          growth: { size: 9 },
          celebrateLeader: true,
          civilDisorderDeclared: true,
        },
      } as unknown as Parameters<typeof overlayFor>[0],
      []
    )!;

  expect(
    'a city celebrating, on sloping land: its plan says how many flags its size has, and none when it isn’t, so its square’s laid again; laid at sizes 3 and 9, as many poles, each rising from the peak of the roof laid there, its pennant out from its top along one line; none laid when it isn’t, in a rival’s city, or in disorder',
    [
      laidAt(3),
      laidAt(9),
      calm.city?.celebration,
      JSON.stringify(calm) !== JSON.stringify(celebrating),
      pointsOf(calm, [POLE, ...PENNANTS]).length,
      [rival.city?.celebration, pointsOf(rival, [POLE]).length],
      [
        rioting.city?.celebration,
        rioting.city?.disorder,
        pointsOf(rioting, [POLE]).length,
      ],
    ],
    [
      [3, 3, true, true],
      [6, 6, true, true],
      undefined,
      true,
      0,
      [undefined, 0],
      [undefined, 3, 0],
    ]
  );
}

// A road built to a city: the houses that stay keep their roofs as they're drawn, whatever lots the street clears
//  before them.
if (share(1)) {
  const cityOn = (ways: [number, number][]) =>
      overlayFor(
        {
          ...square(['Road']),
          city: { id: 'City-Roofs', name: 'Roofs', growth: { size: 8 } },
        } as unknown as Parameters<typeof overlayFor>[0],
        ways.map((offset) => neighbour(offset, ['Road']))
      )!,
    at = place(17, 3),
    roofs = ROOFS.map((css) => new Color(css)),
    // Each house's roof as it's drawn, by where it stands: the colour at its peak.
    drawn = (overlay: SquareOverlay) => {
      const laid = overlayMesh(16, 0, [{ overlay, place: at }]),
        found = new Map<string, number>();

      sprawl(at, overlay.city!, [
        at.centre[0],
        at.centre[1] + IN_FRONT_OF_CITY,
      ]).lots.forEach(({ at: [lu, lv], width }) => {
        let peak = -Infinity,
          colour = -1;

        for (let point = 0; point < laid.colours.length; point += 3) {
          const which = roofs.findIndex(
            ({ r, g, b }) =>
              Math.abs(laid.colours[point]! - r) < 1e-4 &&
              Math.abs(laid.colours[point + 1]! - g) < 1e-4 &&
              Math.abs(laid.colours[point + 2]! - b) < 1e-4
          );

          if (
            which !== -1 &&
            Math.hypot(
              laid.positions[point]! + 16 - lu,
              laid.positions[point + 2]! - lv
            ) <
              width / 4 &&
            laid.positions[point + 1]! > peak
          ) {
            peak = laid.positions[point + 1]!;
            colour = which;
          }
        }

        found.set(`${lu},${lv}`, colour);
      });

      return found;
    },
    before = drawn(cityOn([[1, 0]])),
    after = drawn(
      cityOn([
        [1, 0],
        [0, -1],
      ])
    ),
    kept = [...before.keys()].filter((key) => after.has(key));

  expect(
    'a road built to a city: the houses that stay keep their roofs as drawn',
    [
      kept.length > 5,
      kept.length < before.size,
      new Set(before.values()).size > 1,
      kept.filter((key) => before.get(key) !== after.get(key)),
    ],
    [true, true, true, []]
  );
}

// A city's houses on a slope: each stands on the land at every corner, its walls down to the ground under the lowest,
//  with no gap under any.
if (share(1)) {
  const slope = (u: number, v: number) => 0.5 * (u + v),
    city = overlayFor(
      {
        ...square(['Road']),
        city: { id: 'City-Slope', name: 'Slope', growth: { size: 6 } },
      } as unknown as Parameters<typeof overlayFor>[0],
      []
    )!,
    at = place(17, 3, { height: slope }),
    laid = overlayMesh(16, 0, [{ overlay: city, place: at }]),
    { lots } = sprawl(at, city.city!, [
      at.centre[0],
      at.centre[1] + IN_FRONT_OF_CITY,
    ]),
    { r, g, b } = new Color('#c4b8a2'),
    walls: [number, number, number][] = [];

  for (let point = 0; point < laid.colours.length; point += 3) {
    if (
      Math.abs(laid.colours[point]! - r) < 1e-4 &&
      Math.abs(laid.colours[point + 1]! - g) < 1e-4 &&
      Math.abs(laid.colours[point + 2]! - b) < 1e-4
    ) {
      walls.push([
        laid.positions[point]! + 16,
        laid.positions[point + 1]!,
        laid.positions[point + 2]!,
      ]);
    }
  }

  const floating = lots.filter(({ at: [lu, lv], width, facing }) => {
    // Its own walls: within its footprint along its own sides, not a neighbour's.
    const own = walls.filter(([u, , v]) => {
        const du = u - lu,
          dv = v - lv;

        return (
          Math.max(
            Math.abs(du * Math.cos(facing) - dv * Math.sin(facing)),
            Math.abs(du * Math.sin(facing) + dv * Math.cos(facing))
          ) <
          width / 2
        );
      }),
      bottom = Math.min(...own.map(([, y]) => y));

    return own
      .filter(([, y]) => y < bottom + 1e-6)
      .some(([u, y, v]) => y > slope(u, v));
  });

  expect(
    'on a slope, every house’s walls reach down to the ground at every corner',
    [lots.length, floating.length],
    [15, 0]
  );
}

// The way a unit walks along a road between two squares (`Land#roadPath`), relative to the middle of the one it's
//  going to: from the other's middle along the half it draws to the edge they share, and on along this one's half to
//  its middle, each as it bends with its square's other ways; along a railroad's half, where it takes the way, as it
//  bends; on a city's side, straight to or from the edge; nothing with no road between them, nor between squares that aren't neighbours; over the world's seam, from the
//  copy beside it.
if (share(1)) {
  const width = 16,
    height = 12,
    roads = new Set(['4,5', '5,5', '6,5', '7,5', '15,5', '0,5', '4,7']),
    world = new World({
      _: 'World',
      __: ['World', 'DataObject'],
      id: 'world',
      width,
      height,
      topologyId: 'square',
      tiles: Array.from({ length: width * height }, (_, index) => {
        const x = index % width,
          y = Math.floor(index / width);

        return {
          x,
          y,
          terrain: { _: 'Grassland', __: ['Grassland'], features: [] },
          improvements: roads.has(`${x},${y}`)
            ? [{ _: 'Road' }, ...(x === 7 ? [{ _: 'Railroad' }] : [])]
            : [],
          units: [],
          city: x === 6 && y === 5 ? { name: 'Lanes' } : null,
        };
      }) as never,
    }),
    land = new Land(world),
    { layout } = land,
    // Each square's half, as it bends with all the ways its roads and railroads leave it (`ways`).
    halfOf = (
      x: number,
      y: number,
      offset: readonly [number, number],
      ways: readonly (readonly [number, number])[]
    ) =>
      roadHalf(
        {
          centre: layout.centre(x, y),
          toward: ([dx, dy]) => layout.centre(x + dx, y + dy),
          seed: Math.imul(x, 73856093) ^ Math.imul(y, 19349663),
        },
        offset,
        ways
      ).points,
    near = (a: readonly number[], b: readonly number[]) =>
      Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!) < 1e-9,
    both = land.roadPath(4, 5, 5, 5)!,
    leaving = halfOf(4, 5, [1, 0], [[1, 0]]),
    // Through: on to the city, the way it pairs with, so it bends as one with that half.
    coming = halfOf(
      5,
      5,
      [-1, 0],
      [
        [-1, 0],
        [1, 0],
      ]
    ),
    [ru, rv] = layout.centre(7, 5),
    [cu, cv] = layout.centre(6, 5),
    // The railroad's half from the square beside the city, its only way.
    railing = halfOf(7, 5, [-1, 0], [[-1, 0]]),
    [tu, tv] = layout.centre(5, 5),
    // Into the city: its square draws no half.
    intoCity = land.roadPath(5, 5, 6, 5)!,
    // Into the city from a railroad, which takes the way there from the road.
    byRail = land.roadPath(7, 5, 6, 5),
    overSeam = land.roadPath(15, 5, 0, 5)!;

  expect(
    'a walk along a road: from one middle along its half to the edge, and on along the other’s to its middle, each bending with its square’s ways; along a railroad’s, as it bends; to a city, straight from the edge; none with no road, nor between squares not beside each other; over the seam, from the copy beside it',
    [
      near(both[0]!, [-1, 0]),
      near(both.at(-1)!, [0, 0]),
      both.some((point) => near(point, [-0.5, 0])),
      leaving.every((point, index) =>
        near(both[index]!, [point[0] - tu, point[1] - tv])
      ),
      [...coming]
        .reverse()
        .every((point, index) =>
          near(both[leaving.length - 1 + index]!, [
            point[0] - tu,
            point[1] - tv,
          ])
        ),
      intoCity.length ===
        halfOf(
          5,
          5,
          [1, 0],
          [
            [-1, 0],
            [1, 0],
          ]
        ).length +
          1,
      near(intoCity.at(-2)!, [-0.5, 0]),
      byRail?.length === railing.length + 1 &&
        railing.every((point, index) =>
          near(byRail[index]!, [point[0] - cu, point[1] - cv])
        ) &&
        near(byRail[0]!, [ru - cu, rv - cv]) &&
        near(byRail.at(-2)!, [0.5, 0]) &&
        near(byRail.at(-1)!, [0, 0]),
      land.roadPath(4, 5, 4, 6),
      land.roadPath(4, 5, 4, 7),
      near(overSeam[0]!, [-1, 0]) && near(overSeam.at(-1)!, [0, 0]),
    ],
    [true, true, true, true, true, true, true, true, null, null, true]
  );
}

// On every grid, with roads on every square of a world 8 by 8 that wraps over its poles: the way along the road from
//  every square to every neighbour it's drawn to (as many links as join them all, `drawnLinks`, each walked both
//  ways), over the world's seam and its poles too, starts at the middle it leaves, as the arriving square sees it, ends
//  at the middle it comes to, and runs on with no gap.
shared(2, ['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
  (topologyId) => {
    const size = 8,
      world = new World({
        _: 'World',
        __: ['World', 'DataObject'],
        id: 'world',
        width: size,
        height: size,
        topologyId,
        tiles: Array.from({ length: size * size }, (_, index) => ({
          x: index % size,
          y: Math.floor(index / size),
          terrain: { _: 'Grassland', __: ['Grassland'], features: [] },
          improvements: [{ _: 'Road' }],
          units: [],
          city: null,
        })) as never,
      }),
      land = new Land(world),
      { layout } = land,
      topology = world.topology(),
      wrong: string[] = [];
    let walked = 0;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        topology.directions().forEach((direction) => {
          const at = topology.neighbour(x, y, direction);

          if (at === null) {
            return;
          }

          const [nx, ny] = at,
            path = land.roadPath(x, y, nx, ny),
            there = layout.centre(nx, ny),
            // The way back, and the middle it leaves as the arriving square sees it.
            back = topology
              .directions()
              .map((other) => topology.offset(other, nx, ny))
              .find(([dx, dy]) => {
                const to = topology.neighbour(
                  nx,
                  ny,
                  topology.directions().find((way) => {
                    const offset = topology.offset(way, nx, ny);

                    return offset[0] === dx && offset[1] === dy;
                  })!
                );

                return to !== null && to[0] === x && to[1] === y;
              }),
            leaves =
              back === undefined
                ? null
                : layout.centre(nx + back[0], ny + back[1]);

          // Not a link drawn.
          if (path === null) {
            return;
          }

          walked++;

          if (leaves === null) {
            wrong.push(`${x},${y} → ${nx},${ny}: none`);

            return;
          }

          const gap = Math.max(
            ...path
              .slice(1)
              .map(([u, v], index) =>
                Math.hypot(u - path[index]![0], v - path[index]![1])
              )
          );

          if (
            Math.hypot(
              path[0]![0] - (leaves[0] - there[0]),
              path[0]![1] - (leaves[1] - there[1])
            ) > 1e-9 ||
            Math.hypot(path.at(-1)![0], path.at(-1)![1]) > 1e-9 ||
            gap > 0.07
          ) {
            wrong.push(`${x},${y} → ${nx},${ny}`);
          }
        });
      }
    }

    expect(
      `${topologyId}: the way along a road from every square to every neighbour it’s drawn to, over the seam and poles, starts at the middle it leaves, ends at the one it comes to, with no gap`,
      [walked, wrong.slice(0, 5)],
      [2 * (size * size - 1), []]
    );
  }
);

// A road's halves, on every grid, every way out of every square: each bends on its own square, short of the edge, and
//  meets its neighbour's half at the same point there, going the same way, so the road runs on smoothly. Each bows
//  no further from the straight line than `ROAD_BOW` of its length, and some bow a good part of that.
shared(2, ['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
  (topologyId) => {
    const width = 16,
      height = 12,
      world = new World({
        _: 'World',
        __: ['World', 'DataObject'],
        id: 'world',
        width,
        height,
        topologyId,
        tiles: Array.from({ length: width * height }, (_, index) => ({
          x: index % width,
          y: Math.floor(index / width),
          terrain: { _: 'Grassland', __: ['Grassland'], features: [] },
          improvements: [],
          units: [],
          city: null,
        })) as never,
      }),
      { layout } = new Land(world),
      topology = world.topology(),
      placeOf = (x: number, y: number) => ({
        centre: layout.centre(x, y),
        toward: ([dx, dy]: readonly [number, number]) =>
          layout.centre(x + dx, y + dy),
        seed: Math.imul(x, 73856093) ^ Math.imul(y, 19349663),
      }),
      strays: string[] = [],
      unmet: string[] = [],
      bows: number[] = [],
      // Squares whose every way out bows the same.
      alike: string[] = [];

    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        const before = bows.length;

        topology.directions().forEach((direction) => {
          const offset = topology.offset(direction, x, y),
            [nx, ny] = [x + offset[0], y + offset[1]],
            here = roadHalf(placeOf(x, y), offset),
            [cu, cv] = layout.centre(x, y),
            end = here.points.at(-1)!,
            length = Math.hypot(end[0] - cu, end[1] - cv);

          here.points.slice(0, -1).forEach(([u, v]) => {
            const [tx, ty] = layout.tileAt(u, v);

            if (tx !== x || ty !== y) {
              strays.push(`${x},${y} ${offset}`);
            }
          });

          // How far it bows from the straight line, as a share of its length.
          bows.push(
            Math.max(
              ...here.points.map(
                ([u, v]) =>
                  Math.abs(
                    (u - cu) * (end[1] - cv) - (v - cv) * (end[0] - cu)
                  ) /
                  length /
                  length
              )
            )
          );

          // The neighbour's half back.
          const back = topology
            .directions()
            .map((other) => topology.offset(other, nx, ny))
            .find(([dx, dy]) => {
              const [bu, bv] = layout.centre(nx + dx, ny + dy);

              return Math.hypot(bu - cu, bv - cv) < 1e-9;
            });

          if (back === undefined) {
            unmet.push(`${x},${y} ${offset}: no way back`);

            return;
          }

          const there = roadHalf(placeOf(nx, ny), back),
            theirEnd = there.points.at(-1)!,
            [wu, wv] = here.ways.at(-1)!,
            [tu, tv] = there.ways.at(-1)!;

          if (
            Math.hypot(theirEnd[0] - end[0], theirEnd[1] - end[1]) > 1e-9 ||
            Math.abs(wu * tu + wv * tv + 1) > 1e-9
          ) {
            unmet.push(`${x},${y} ${offset}`);
          }
        });

        const own = bows.slice(before);

        if (own.every((bow) => Math.abs(bow - own[0]!) < 1e-9)) {
          alike.push(`${x},${y}`);
        }
      }
    }

    expect(
      `${topologyId}: a road's halves bend on their own squares, short of the edge, meet their neighbours' there going the same way, and bow no further than they may, some a good part of it, each way out of a square its own`,
      [
        strays.slice(0, 5),
        unmet.slice(0, 5),
        alike.slice(0, 5),
        Math.max(...bows) <= ROAD_BOW + 1e-9,
        Math.max(...bows) > ROAD_BOW * 0.6,
      ],
      [[], [], [], true, true]
    );
  }
);

// Across the world's east-west seam on the square grid: a road at the last square joins the first at its copy east of
//  it, halfway there, not back across the world. On grassland: beside a river, it'd keep to its bank (`bankEnd`).
if (share(3)) {
  const { land, laid, stage } = landOf('square', 64, 32, (x, y) => ({
    terrain: 'Grassland',
    improvements: y === 10 && (x === 63 || x === 0) ? ['Road'] : [],
  }));

  land.queueAll(0, 0);
  land.build(stage, null);

  const lastRow = pointsColoured(
    laid.get(land.overlayKeyOf(63, 10))!,
    ROUTE_COLOURS.road
  ).filter(([, , v]) => Math.abs(v - 10.5) < 0.04);

  expect(
    'a road across the world’s seam joins its neighbour there, halfway to its copy',
    [
      Math.round(Math.max(...lastRow.map(([u]) => u)) * 1e6) / 1e6,
      Math.min(...lastRow.map(([u]) => u)) > 63.4,
    ],
    [64, true]
  );
}

// A change beside a chunk's edge remakes the chunk next door; a release that changes nothing remakes nothing; a city
//  founded beside a railroad remakes it; and what's waiting is made nearest where the map's centred first.
if (share(3)) {
  const { tiles, land, laid, order, stage } = landOf(
    'square',
    64,
    32,
    (x, y) => ({
      improvements:
        x === 15 && y === 20
          ? ['Road']
          : x === 40 && y === 5
          ? ['Road', 'Railroad']
          : [],
    })
  );

  land.queueAll(60, 30);
  land.build(stage, null);

  const nearestFirst = order[0];

  laid.clear();
  // East of (15, 20), over the edge of its chunk.
  tiles[20 * 64 + 16]!.improvements = [{ _: 'Road' }];
  land.changed([[16, 20]], 0, 0);
  land.build(stage, null);

  const nextDoor = [
    land.overlayKeyOf(15, 20) !== land.overlayKeyOf(16, 20),
    laid.has(land.overlayKeyOf(15, 20)),
  ];

  laid.clear();
  land.changed([[30, 20]], 0, 0);

  const unchanged = land.overlaysPending();

  tiles[5 * 64 + 41]!.city = {} as never;
  land.changed([[41, 5]], 0, 0);
  land.build(stage, null);

  expect(
    'a road built over a chunk’s edge remakes the chunk next door; a release that changes nothing, nothing; a city founded beside a railroad, its chunk; and the nearest first',
    [
      nextDoor,
      unchanged,
      laid.has(land.overlayKeyOf(40, 5)),
      nearestFirst === land.overlayKeyOf(62, 30),
    ],
    [[true, true], 0, true, true]
  );
}

// A city grown to 10 lays again the squares two out from it, whose roads its houses line now (`SuburbPlan#far`), as
//  does hiding the towns (`t`), and its going, though they're in other chunks than its own and its neighbours': a
//  city's change reaches them. On a hex grid, the square two out along an axis is one, though it's two steps away by
//  only one way: a city's radius there is the whole ring.
shared(2, ['square', 'hex-odd-r'] as TopologyId[]).forEach((topologyId) => {
  // A city whose neighbour east is in its chunk, and the square two out east in the next.
  const probe = landOf(topologyId, 64, 16, () => ({ terrain: 'Plains' })).land,
    at = Array.from({ length: 60 }, (_, x) => x).find(
      (x) =>
        probe.overlayKeyOf(x, 8) === probe.overlayKeyOf(x + 1, 8) &&
        probe.overlayKeyOf(x + 1, 8) !== probe.overlayKeyOf(x + 2, 8)
    )!,
    { tiles, land, laid, stage } = landOf(topologyId, 64, 16, (x, y) => ({
      terrain: 'Plains',
      city: x === at && y === 8,
      improvements: x === at + 2 && y === 8 ? ['Road'] : [],
    })),
    square = tiles[8 * 64 + at]!,
    city = square.city as { growth?: { size: number } },
    far = land.overlayKeyOf(at + 2, 8);

  city.growth = { size: 9 };
  land.queueAll(0, 0);
  land.build(stage, null);
  laid.clear();
  city.growth = { size: 10 };
  land.changed([[at, 8]], 0, 0);
  land.build(stage, null);

  const grown = laid.has(far);

  laid.clear();
  land.showTowns(false, 0, 0);
  land.build(stage, null);

  const hidden = laid.has(far);

  land.showTowns(true, 0, 0);
  land.build(stage, null);
  laid.clear();
  (square as { city: unknown }).city = null;
  land.changed([[at, 8]], 0, 0);
  land.build(stage, null);

  expect(
    `${topologyId}: a city grown to 10 lays the square two out along a road again, in another chunk; hiding the towns, too, and its going`,
    [far !== land.overlayKeyOf(at + 1, 8), grown, hidden, laid.has(far)],
    [true, true, true, true]
  );
});

// Which squares two out a city of 10 lines the roads of (`Land#twoOut`): on a grid with diagonals, those two steps
//  away by more than one way, its corners left out, as Civ1's city radius has them; on a hex grid, the whole ring. Each
//  square two out in a chunk apart from the city's and its neighbours', with a road on it alone, is laid again as the
//  city grows to 10 only if it's one of those.
shared(3, ['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
  (topologyId) => {
    const width = 64,
      height = 16,
      { land: probe } = landOf(topologyId, width, height, () => ({
        terrain: 'Plains',
      })),
      topology = new World({
        _: 'World',
        __: ['World', 'DataObject'],
        id: 'world',
        width,
        height,
        topologyId,
        tiles: [] as never,
      }).topology(),
      key = ([x, y]: [number, number]): string => `${x},${y}`,
      neighbours = (x: number, y: number): [number, number][] =>
        topology
          .directions()
          .map((direction) => topology.neighbour(x, y, direction))
          .filter((at): at is [number, number] => at !== null),
      cx = Array.from({ length: 60 }, (_, x) => x).find(
        (x) =>
          probe.overlayKeyOf(x, 8) === probe.overlayKeyOf(x + 1, 8) &&
          probe.overlayKeyOf(x + 1, 8) !== probe.overlayKeyOf(x + 2, 8)
      )!,
      near = [[cx, 8] as [number, number], ...neighbours(cx, 8)],
      nearKeys = new Set(near.map(key)),
      nearChunks = new Set(near.map(([x, y]) => probe.overlayKeyOf(x, y))),
      // The squares two out, and by how many ways, worked out here apart from `Land`.
      ways = new Map<string, { at: [number, number]; ways: number }>();

    neighbours(cx, 8).forEach(([nx, ny]) =>
      neighbours(nx, ny)
        .filter((at) => !nearKeys.has(key(at)))
        .forEach((at) =>
          ways.set(key(at), { at, ways: (ways.get(key(at))?.ways ?? 0) + 1 })
        )
    );

    const diagonals = topology.directions().length === 8,
      seen: string[] = [],
      wrong: string[] = [];

    [...ways.values()]
      .filter(({ at: [x, y] }) => !nearChunks.has(probe.overlayKeyOf(x, y)))
      .forEach(({ at: [tx, ty], ways: by }) => {
        const { tiles, land, laid, stage } = landOf(
            topologyId,
            width,
            height,
            (x, y) => ({
              terrain: 'Plains',
              city: x === cx && y === 8,
              improvements: x === tx && y === ty ? ['Road'] : [],
            })
          ),
          city = tiles[8 * width + cx]!.city as { growth?: { size: number } },
          lines = !diagonals || by > 1;

        city.growth = { size: 9 };
        land.queueAll(0, 0);
        land.build(stage, null);
        laid.clear();
        city.growth = { size: 10 };
        land.changed([[cx, 8]], 0, 0);
        land.build(stage, null);

        seen.push(lines ? 'lined' : 'not');

        if (laid.has(land.overlayKeyOf(tx, ty)) !== lines) {
          wrong.push(`${tx},${ty} (${by} ways)`);
        }
      });

    expect(
      `${topologyId}: a city of 10 lines the roads two out of the squares in its radius, and no others`,
      [wrong, seen.includes('lined'), diagonals ? seen.includes('not') : true],
      [[], true, true]
    );
  }
);

// A chunk with no town on or beside it, but a road two out from one of 10 (`SuburbPlan#far`), is laid one way with the
//  towns shown and another hidden (`t`): kept for each, so showing them again takes the first mesh again.
if (share(2)) {
  const probe = landOf('square', 64, 16, () => ({ terrain: 'Plains' })).land,
    at = Array.from({ length: 60 }, (_, x) => x).find(
      (x) =>
        probe.overlayKeyOf(x, 8) === probe.overlayKeyOf(x + 1, 8) &&
        probe.overlayKeyOf(x + 1, 8) !== probe.overlayKeyOf(x + 2, 8)
    )!,
    { tiles, land, laid, stage } = landOf('square', 64, 16, (x, y) => ({
      terrain: 'Plains',
      city: x === at && y === 8,
      improvements: x === at + 2 && y === 8 ? ['Road'] : [],
    })),
    far = land.overlayKeyOf(at + 2, 8);

  (tiles[8 * 64 + at]!.city as { growth?: { size: number } }).growth = {
    size: 10,
  };
  land.queueAll(0, 0);
  land.build(stage, null);

  const shown = laid.get(far);

  land.showTowns(false, 0, 0);
  land.build(stage, null);

  const hidden = laid.get(far);

  land.showTowns(true, 0, 0);
  land.build(stage, null);

  expect(
    'a chunk with a road two out from a city of 10 is kept with the towns shown and hidden, each its own',
    [shown !== undefined, hidden !== shown, laid.get(far) === shown],
    [true, true, true]
  );
}

// A city that builds its walls is laid again with them, and one that loses them (taken by a player whose rules have
//  none, say) without: its plan carries them. A release that changes nothing else lays nothing again.
if (share(1)) {
  const { tiles, land, laid, stage } = landOf('square', 32, 16, (x, y) => ({
      terrain: 'Plains',
      city: x === 10 && y === 8,
    })),
    city = tiles[8 * 32 + 10]!.city as { walled?: boolean },
    key = land.overlayKeyOf(10, 8),
    stone = new Color(FORTRESS_COLOURS.stone),
    // How many of the points laid on the city's chunk are its walls' stone.
    stoneLaid = (): number => {
      const mesh = laid.get(key);
      let count = 0;

      for (let at = 0; mesh && at < mesh.colours.length; at += 3) {
        count +=
          Math.abs(mesh.colours[at]! - stone.r) < 1e-4 &&
          Math.abs(mesh.colours[at + 1]! - stone.g) < 1e-4 &&
          Math.abs(mesh.colours[at + 2]! - stone.b) < 1e-4
            ? 1
            : 0;
      }

      return count;
    };

  land.queueAll(0, 0);
  land.build(stage, null);

  const before = stoneLaid();

  laid.clear();
  city.walled = true;
  land.changed([[10, 8]], 0, 0);
  land.build(stage, null);

  const built = [laid.has(key), stoneLaid() > 0];

  laid.clear();
  land.changed([[10, 8]], 0, 0);

  const unchanged = land.overlaysPending();

  city.walled = false;
  land.changed([[10, 8]], 0, 0);
  land.build(stage, null);

  expect(
    'a city that builds its walls is laid again with them, and one that loses them without; a release that changes nothing, nothing',
    [before, built, unchanged, laid.has(key), stoneLaid()],
    [0, [true, true], 0, true, 0]
  );
}

// Which links between roads are drawn reaches past the square that changed (`Land#drawnLinks`): with a ring of road,
//  the drawn links leave out one, so it's no loop, the dearest: a diagonal, where its west side steps across a column,
//  the only one but those cutting its corners, which close loops of their own. Taking up a road on its east side opens
//  it, and the step's drawn, its squares laid again where they are, in another chunk. Every chunk then as in the same
//  world laid afresh.
if (share(2)) {
  const ring = (x: number, y: number): boolean =>
      (x === 4 && y >= 2 && y <= 7) ||
      (x === 5 && y >= 8 && y <= 13) ||
      (x === 27 && y >= 2 && y <= 13) ||
      (y === 2 && x >= 4 && x <= 27) ||
      (y === 13 && x >= 5 && x <= 27),
    roadOf = (without: string | null) => (x: number, y: number) => ({
      terrain: 'Plains',
      improvements: ring(x, y) && `${x},${y}` !== without ? ['Road'] : [],
    }),
    { tiles, land, laid, stage } = landOf('square', 32, 16, roadOf(null)),
    fresh = landOf('square', 32, 16, roadOf('27,8'));

  land.queueAll(0, 0);
  land.build(stage, null);

  const before = new Map(laid);

  tiles[8 * 32 + 27]!.improvements = [];
  land.changed([[27, 8]], 0, 0);
  land.build(stage, null);
  fresh.land.queueAll(0, 0);
  fresh.land.build(fresh.stage, null);

  const differ = (a?: OverlayMesh | null, b?: OverlayMesh | null) =>
      Array.from(a?.positions ?? []).join() !==
      Array.from(b?.positions ?? []).join(),
    // The chunks laid again that hold no square beside the one that changed.
    afar = [...laid.keys()].filter(
      (key) =>
        differ(laid.get(key), before.get(key)) &&
        ![26, 27, 28].some((x) =>
          [7, 8, 9].some((y) => land.overlayKeyOf(x, y) === key)
        )
    );

  expect(
    'a road taken up on a ring of road: a link drawn now that wasn’t, far off, its chunk laid again; every chunk as laid afresh',
    [
      afar.length > 0,
      [...fresh.laid.keys()].filter((key) =>
        differ(laid.get(key), fresh.laid.get(key))
      ),
    ],
    [true, []]
  );
}

// Where a square's routes meet off its middle (#1383, beside a mountain's peak): a road, or a railroad, through it,
//  north to south, is laid round there, with their joints there, and nothing of them on the middle; meeting at the middle,
//  they cover it.
if (share(1)) {
  const railroad = overlayFor(square(['Road', 'Railroad']), [
      neighbour([0, -1], ['Road', 'Railroad']),
      neighbour([0, 1], ['Road', 'Railroad']),
    ])!,
    road = overlayFor(square(['Road']), [
      neighbour([0, -1], ['Road']),
      neighbour([0, 1], ['Road']),
    ])!,
    pointsOf = (overlay: SquareOverlay) => {
      const laid = soup();

      layOverlay(overlay, place(17, 3), laid);

      return Array.from({ length: laid.positions.length / 3 }, (_, at) => [
        laid.positions[at * 3]! - 17.5,
        laid.positions[at * 3 + 2]! - 3.5,
      ]);
    },
    within = (points: number[][], [u, v]: [number, number], reach: number) =>
      points.filter(([pu, pv]) => Math.hypot(pu! - u, pv! - v) < reach).length,
    laid = [road, railroad].map((routes) => [
      pointsOf({ ...routes, junction: [0.22, 0] }),
      pointsOf(routes),
    ]);

  expect(
    'routes meeting off the middle are laid round there, their joints with them, none on the middle; meeting at it, over it',
    laid.map(([beside, middle]) => [
      within(beside!, [0, 0], 0.08),
      within(beside!, [0.22, 0], 0.03) > 0,
      within(middle!, [0, 0], 0.03) > 0,
    ]),
    [
      [0, true, true],
      [0, true, true],
    ]
  );

  // Pinned (#1506): the joints, a road's disc and a railroad's ballast's, round where they meet, each its 12 points on
  //  its rim; and the railroad's sleepers, as many more on its halves from there as they're longer along their bends,
  //  so they lie as far apart as from the middle (5 a half): meeting 0.3 off the middle, 6 a half.
  const colouredOf = (overlay: SquareOverlay) => {
      const laid = soup();

      layOverlay(overlay, place(17, 3), laid);

      return Array.from({ length: laid.positions.length / 3 }, (_, at) => ({
        u: laid.positions[at * 3]! - 17.5,
        v: laid.positions[at * 3 + 2]! - 3.5,
        colour: new Color(
          laid.colours[at * 3]!,
          laid.colours[at * 3 + 1]!,
          laid.colours[at * 3 + 2]!
        ).getHexString(),
      }));
    },
    hex = (css: string) => new Color(css).getHexString(),
    // How many points in `css` are `radius` from (`u`, `v`).
    rim = (
      points: ReturnType<typeof colouredOf>,
      css: string,
      [u, v]: [number, number],
      radius: number
    ) =>
      points.filter(
        (point) =>
          point.colour === hex(css) &&
          Math.abs(Math.hypot(point.u - u, point.v - v) - radius) < 1e-6
      ).length,
    // How many of the sleepers' points there are: as many for each, as each's as big and cut alike.
    sleepers = (points: ReturnType<typeof colouredOf>) =>
      points.filter(({ colour }) => colour === hex(ROUTE_COLOURS.sleeper))
        .length,
    besideRoad = colouredOf({ ...road, junction: [0.22, 0] }),
    // Here the bend's a little longer than the straight line: 5.54 tenths to its 5.46, so 6 sleepers a half, not 5.
    besideRailroad = colouredOf({ ...railroad, junction: [0.22, 0] });

  expect(
    'routes meeting off the middle: their joints round where they meet; a railroad’s sleepers as far apart along its bends as from the middle',
    [
      rim(besideRoad, ROUTE_COLOURS.road, [0.22, 0], 0.035) >= 12,
      rim(besideRailroad, ROUTE_COLOURS.ballast, [0.22, 0], 0.05) >= 12,
      sleepers(besideRailroad) / sleepers(colouredOf(railroad)),
    ],
    [true, true, 12 / 10]
  );
}

// A busy chunk's overlay is made a few squares at a time within the frame's budget, and comes out as it would in one go.
//  It's made again with those whose links drawn the road taken up changes, and no others (#1498).
if (share(3)) {
  const { tiles, land, laid, stage } = landOf('square', 32, 16, () => ({
      terrain: 'Forest',
      improvements: ['Road'],
    })),
    // The links drawn, as each pair of neighbours with a way along a road between them (`Land#roadPath`).
    linksDrawn = (): Set<string> => {
      const found = new Set<string>();

      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 32; x++) {
          [
            [1, 0],
            [1, 1],
            [0, 1],
            [-1, 1],
          ].forEach(([dx, dy]) => {
            const nx = (x + dx! + 32) % 32,
              ny = y + dy!;

            if (ny < 16 && land.roadPath(x, y, nx, ny) !== null) {
              found.add(`${x},${y}>${nx},${ny}`);
            }
          });
        }
      }

      return found;
    };

  land.queueAll(0, 0);
  land.build(stage, null);
  laid.clear();

  const before = linksDrawn();

  // A road taken up: its chunk made again, with no time to spare, a square each call. (And any other whose links drawn
  //  it changes, as the roads round it are joined some other way.)
  tiles[3 * 32 + 3]!.improvements = [];
  land.changed([[3, 3]], 0, 0);

  const after = linksDrawn(),
    // The chunks with the square changed, or either end of a link drawn now and not before or before and not now, or
    //  a square beside one of those, on them: what may be laid again.
    ends = [
      '3,3>3,3',
      ...[...before].filter((link) => !after.has(link)),
      ...[...after].filter((link) => !before.has(link)),
    ].flatMap((link) =>
      link.split('>').map((end) => end.split(',').map(Number))
    ),
    near = new Set(
      ends.flatMap(([x, y]) =>
        [-1, 0, 1].flatMap((dy) =>
          [-1, 0, 1].flatMap((dx) =>
            y! + dy >= 0 && y! + dy < 16
              ? [land.overlayKeyOf((x! + dx + 32) % 32, y! + dy)]
              : []
          )
        )
      )
    );

  let calls = 0;

  while (land.overlaysPending() > 0 && calls < 100000) {
    land.build(stage, 0);
    calls++;
  }

  const key = land.overlayKeyOf(3, 3),
    whole = land.overlayOf(...(key.split(',').map(Number) as [number, number]));

  expect(
    'a busy chunk’s overlay is made over many small steps, and comes out as in one go; and only chunks whose links drawn the change changes are made again',
    [
      calls > 10,
      laid.has(key),
      Array.from(laid.get(key)?.positions ?? []).join() ===
        Array.from(whole?.positions ?? []).join(),
      [...laid.keys()].filter((chunk) => !near.has(chunk)),
    ],
    [true, true, true, []]
  );
}

// Fields lie inside their square, a diamond or a hex as much as a square: every point of a lone square's fields is on it.
shared(1, ['staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
  (topologyId) => {
    const { land, laid, stage } = landOf(topologyId, 32, 16, (x, y) => ({
      improvements: x === 9 && y === 5 ? ['Farmland'] : [],
    }));

    land.queueAll(0, 0);
    land.build(stage, null);

    const off = pointsOf(laid.get(land.overlayKeyOf(9, 5))!).filter(
      ([u, , v]) => land.layout.tileAt(u, v).join() !== '9,5'
    );

    expect(`${topologyId}: a square’s fields lie inside it`, off.length, 0);
  }
);

// On the grids whose edges cut squares (an odd row's last square, the last row of a world that wraps over the poles), a
//  square's overlay lies where its square is, as its marker does, not taken round to the other side: with the poles
//  stopped at, there'd be no copy there to bring it back.
shared(2, ['staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
  (topologyId) => {
    const edges: [number, number][] = [
        [9, 15],
        [31, 15],
        [31, 7],
      ],
      { land, laid, stage } = landOf(topologyId, 32, 16, (x, y) => ({
        improvements: edges.some(([ex, ey]) => ex === x && ey === y)
          ? ['Farmland']
          : [],
      }));

    land.queueAll(0, 0);
    land.build(stage, null);

    expect(
      `${topologyId}: the overlay of a square on the world’s edge lies where its square is`,
      edges.map(([x, y]) => {
        const [cu, cv] = land.layout.centre(x, y),
          points = pointsOf(laid.get(land.overlayKeyOf(x, y))!).filter(
            ([u, , v]) => Math.hypot(u - cu, v - cv) < 0.6
          );

        return points.length > 0;
      }),
      edges.map(() => true)
    );
  }
);

// A square changed while its chunk's overlay is being made, a square a frame: one the make has passed has it begun
//  again; one it hasn't reached yet is read as it is when it gets there, without beginning again. Either way the chunk
//  ends as making it in one go would, with nothing left to make.
if (share(2)) {
  const width = 32,
    height = 16,
    remade = (change: [number, number]) => {
      const { tiles, land, laid, stage } = landOf(
          'square',
          width,
          height,
          () => ({ terrain: 'Hills', improvements: ['Road'] })
        ),
        key = land.overlayKeyOf(0, 0),
        build = ([x, y]: [number, number], improvement: string): void => {
          (tiles[y * width + x]!.improvements as { _: string }[]).push({
            _: improvement,
          });
          land.changed([[x, y]], 0, 0);
        },
        squares = tiles.filter(
          ({ x, y }) => land.overlayKeyOf(x, y) === key
        ).length;

      land.queueAll(0, 0);
      land.build(stage, null);
      laid.clear();

      // Its first square made, and no more.
      build([0, 0], 'Mine');
      land.build(stage, 0);
      build(change, 'Irrigation');

      let frames = 1;

      while (!laid.has(key) && frames < 5000) {
        land.build(stage, 0);
        frames++;
      }

      const once = landOf('square', width, height, (x, y) => ({
        terrain: 'Hills',
        improvements: (
          tiles[y * width + x]!.improvements as { _: string }[]
        ).map(({ _ }) => _),
      }));

      once.land.queueAll(0, 0);
      once.land.build(once.stage, null);

      return [
        land.overlayKeyOf(...change) === key,
        frames - squares,
        Array.from(laid.get(key)?.positions ?? []).join() ===
          Array.from(once.laid.get(key)?.positions ?? []).join(),
        land.overlaysPending(),
      ];
    },
    // The chunk's last square, the last its make reaches.
    last = (() => {
      const { land } = landOf('square', width, height, () => ({}));
      let found: [number, number] = [0, 0];

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (land.overlayKeyOf(x, y) === land.overlayKeyOf(0, 0)) {
            found = [x, y];
          }
        }
      }

      return found;
    })();

  expect(
    'a square changed mid-make: begun again if it was passed, not if it wasn’t reached; ending as made in one go',
    [remade([0, 0]), remade(last)],
    [
      [true, 1, true, 0],
      [true, 0, true, 0],
    ]
  );
}

if (share(2)) {
  // The poles' planes keep what lies between them, and what's laid past a pole is drawn a period round as well when
  //  they're stopped at, so on every grid that wraps over them, all that's laid on the first and last rows is drawn
  //  somewhere between them: where the land is theirs.
  expect(
    'the poles’ planes keep what lies between them, and nothing past',
    polesAt(10).map((plane) =>
      [-0.01, 0.01, 9.99, 10.01].map(
        (v) => plane.distanceToPoint(new Vector3(0, 0, v)) >= 0
      )
    ),
    [
      [false, true, true, true],
      [true, true, true, false],
    ]
  );

  expect(
    'what reaches past a stopped pole is drawn a period round as well, and only then',
    [
      overlayCopies([[0, 0]], [1, 9], 10, 10, true),
      overlayCopies([[0, 0]], [8, 10.4], 10, 10, true),
      overlayCopies(
        [
          [0, 0],
          [20, 0],
        ],
        [-0.4, 3],
        10,
        10,
        true
      ),
      overlayCopies([[0, 0]], [8, 10.4], 10, 10, false),
      overlayCopies([[0, 0]], [8, 10.4], 10, null, true),
    ],
    [
      [[0, 0]],
      [
        [0, 0],
        [0, -10],
      ],
      [
        [0, 0],
        [0, 10],
        [20, 0],
        [20, 10],
      ],
      [[0, 0]],
      [[0, 0]],
    ]
  );
}

shared(1, ['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
  (topologyId) => {
    const width = 32,
      height = 16,
      { land, laid, stage } = landOf(topologyId, width, height, (x, y) => ({
        terrain: 'Hills',
        improvements: y === 0 || y === height - 1 ? ['Farmland', 'Mine'] : [],
      })),
      extent = land.extentV(),
      period = land.layout.period().v,
      poles = polesAt(extent),
      between = (u: number, y: number, v: number): boolean =>
        poles.every(
          (plane) => plane.distanceToPoint(new Vector3(u, y, v)) >= -1e-9
        );

    land.queueAll(0, 0);
    land.build(stage, null);

    const lost = [...laid.values()].flatMap((mesh) => {
      if (mesh === null) {
        return [];
      }

      const points = pointsOf(mesh),
        // Not spread into Math.min and Math.max: a chunk of fields with their crops has more points than a call takes.
        span = points.reduce<[number, number]>(
          ([low, high], [, , v]) => [Math.min(low, v), Math.max(high, v)],
          [Infinity, -Infinity]
        ),
        drawnAt = overlayCopies([[0, 0]], span, extent, period, true);

      return points.filter(
        ([u, y, v]) => !drawnAt.some(([, dv]) => between(u, y, v + dv))
      );
    });

    expect(
      `${topologyId}: with the poles stopped at, all that’s laid on the first and last rows is drawn between them`,
      [period !== null, lost.length],
      [true, 0]
    );
  }
);

// What grows.
const engineTerrains = new Set(Object.keys(Civ1Terrains));

if (share(2)) {
  expect(
    'what grows is said for terrains the engine names, forests, jungles and swamps among them',
    [
      Object.keys(vegetationTable).filter((name) => !engineTerrains.has(name)),
      ['Forest', 'Jungle', 'Swamp'].every((name) => name in vegetationTable),
    ],
    [[], true]
  );
}

const forest = (more: string[] = [], city = false) =>
    overlayFor(
      {
        ...square(more, { terrain: 'Forest' }),
        city: city ? ({} as Tile['city']) : null,
      },
      more.includes('Road')
        ? [neighbour([1, 0], ['Road']), neighbour([0, 1], ['Road'])]
        : []
    ),
  // The points of a square's overlay at (17, 3), at `latitude`, back on the ground.
  laidAt = (overlay: SquareOverlay, latitude = 0.5, x = 17, y = 3) =>
    pointsOf(
      overlayMesh(16, 0, [{ overlay, place: { ...place(x, y), latitude } }])
    );

if (share(2)) {
  expect(
    'a forest grows trees, but not on a city’s lot, which is the city’s sprawl alone',
    [
      forest()?.vegetation,
      laidAt(forest()!).length > 0,
      forest([], true)?.vegetation,
      forest([], true)?.woods,
      forest([], true)?.city !== null,
    ],
    [true, true, false, [], true]
  );

  // On 60 squares, as where trees stand is seeded from the square: the road's lines run from the middle halfway east,
  //  and halfway south, through the square as one curve (`roadHalf`).
  const onRoad = Array.from({ length: 60 }, (_, at) => {
    const x = at % 20,
      y = Math.floor(at / 20),
      [cu, cv] = [x + 0.5, y + 0.5],
      ways: [number, number][] = [
        [1, 0],
        [0, 1],
      ],
      halves = ways.map((way) => roadHalf(place(x, y), way, ways).points),
      // How far a point is from the nearer road, along its bend.
      fromRoad = (u: number, v: number): number =>
        Math.min(
          ...halves.flatMap((half) =>
            half.slice(1).map((b, index) => {
              const a = half[index]!,
                du = b[0] - a[0],
                dv = b[1] - a[1],
                t = Math.max(
                  0,
                  Math.min(
                    1,
                    ((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv)
                  )
                );

              return Math.hypot(u - a[0] - du * t, v - a[1] - dv * t);
            })
          )
        ),
      offRoad = ([u, y, v]: [number, number, number]): boolean =>
        // Points of the road itself lie on it: only what stands further off it is a plant. Near the middle, where a
        //  unit's figures stand on its stand, only what's lower than the stand (0.03) grows, trees' crowns reaching no
        //  further in than 0.17, over the stand's rim.
        fromRoad(u, v) <= 0.036 ||
        ((Math.hypot(u - cu, v - cv) > 0.17 || y - heightAt(u) < 0.03 + 1e-3) &&
          fromRoad(u, v) >= 0.05);

    return laidAt(forest(['Road'])!, 0.5, x, y).filter(
      (point) => !offRoad(point)
    ).length;
  }).filter((count) => count > 0);

  expect(
    'its trees stand clear of the figures on a unit’s stand at the middle, only what’s lower than the stand growing there, and all of it clear of the roads, wherever the square',
    onRoad,
    []
  );
  expect(
    'fields, a fortress or an airbase clear the ground of it',
    [
      // Sown as Grassland's fields are, as a terrain with no crops of its own is (`crops.ts`).
      laidAt(forest(['Irrigation'])!).length ===
        laidAt(
          overlayFor(square(['Irrigation'], { terrain: 'Grassland' }), [])!
        ).length,
      laidAt(forest(['Fortress'])!).length ===
        laidAt(overlayFor(square(['Fortress']), [])!).length,
    ],
    [true, true]
  );
  // Over 40 squares, the share of a forest's trees that are pines and firs, at `latitude`, against broadleaf, oaks and
  //  birches.
  const conifersAt = (latitude: number): number => {
    const trees = Array.from({ length: 40 }, (_, at) =>
      layOverlay(
        forest()!,
        { ...place(at % 20, Math.floor(at / 20)), latitude },
        soup()
      ).grown.filter(([, , kind]) =>
        ['conifer', 'fir', 'broadleaf', 'oak', 'birch'].includes(kind)
      )
    ).flat();

    return (
      trees.filter(([, , kind]) => kind === 'conifer' || kind === 'fir')
        .length / trees.length
    );
  };

  expect(
    'a forest’s trees are mostly broadleaf, oaks and birches at the equator, and pines and firs at the poles',
    [conifersAt(0) < 0.3, conifersAt(1) > 0.65],
    [true, true]
  );
  expect(
    'its solids’ normals are of length one',
    unitNormals(
      overlayMesh(16, 0, [{ overlay: forest()!, place: place(17, 3) }])
    ),
    true
  );
}

// A city's houses on the squares round it (`suburbs`): beside a city of size 4 or more, a step further each size up to a
//  point, on land that isn't the sea, mountains, a mine, a fortress or an airbase, or never seen; fields give way to
//  them. Two cities beside one square, both, in an order of their own, whichever way round they are. A square with
//  nothing else on it is laid for them, and knows the roads past its corners and every city beside it, whatever its
//  size, as its houses keep clear of them.
if (share(1)) {
  const cityAt = (
      offset: [number, number],
      size: number,
      name = 'Spread',
      improvements: string[] = []
    ): OverlayNeighbour => ({
      offset,
      tile: {
        improvements: named(...improvements),
        city: { id: `City-${name}`, name, growth: { size } },
      } as unknown as OverlayNeighbour['tile'],
    }),
    on = (
      improvements: string[],
      terrain: string,
      neighbours: OverlayNeighbour[],
      isWater = false
    ) =>
      overlayFor(
        {
          ...square(improvements, { terrain }),
          isWater,
        } as unknown as Parameters<typeof overlayFor>[0],
        neighbours
      ),
    besideOne = (size: number) => [
      cityAt([-1, 0], size),
      neighbour([0, -1], ['Road']),
    ],
    two = [cityAt([-1, 0], 9, 'Alpha'), cityAt([1, 0], 9, 'Beta')],
    seeds = ['Alpha', 'Beta'].map((name) => citySeed(`City-${name}`));

  expect(
    'beside a city of 4 or more, its houses, further each size up to a point; on the sea, mountains, a mine, a fortress, an airbase or unseen land, none; on fields, some; two cities, both, in an order of their own; laid for them alone, knowing the roads past its corners and every city beside it',
    [
      on([], 'Grassland', besideOne(3))?.suburbs,
      on([], 'River', besideOne(3)),
      on([], 'River', besideOne(4)) !== null,
      on([], 'Grassland', besideOne(4))?.suburbs,
      [5, 15, 16].map(
        (size) => on([], 'Grassland', besideOne(size))?.suburbs[0]?.steps
      ),
      [
        on([], 'Ocean', besideOne(20)),
        on([], 'Lake', besideOne(20), true),
        on([], 'Mountains', besideOne(20))?.suburbs,
        on(['Mine'], 'Hills', besideOne(20))?.suburbs,
        on(['Fortress'], 'Grassland', besideOne(20))?.suburbs,
        on(['Airbase'], 'Grassland', besideOne(20))?.suburbs,
        on([], 'Unknown', besideOne(20)),
      ],
      on(['Irrigation'], 'Grassland', besideOne(20))?.suburbs.length,
      [two, [...two].reverse()].map((neighbours) =>
        on([], 'Grassland', neighbours)!.suburbs.map(({ seed }) => seed)
      ),
      on([], 'Grassland', besideOne(4))?.paths,
      [
        on([], 'Grassland', [
          cityAt([-1, 0], 9, 'Big'),
          cityAt([0, 1], 2, 'Small'),
        ])?.beside,
        on([], 'Grassland', besideOne(3))?.beside,
      ],
    ],
    [
      [],
      null,
      true,
      [{ seed: citySeed('City-Spread'), steps: 1, city: [-1, 0] }],
      [2, 12, 12],
      [null, null, [], [], [], [], null],
      1,
      [[...seeds].sort((a, b) => a - b), [...seeds].sort((a, b) => a - b)],
      [
        [-1, 0],
        [0, -1],
      ],
      [
        [
          [-1, 0],
          [0, 1],
        ],
        [],
      ],
    ]
  );
}

// Two out from a city of 10 or more (`SuburbPlan#far`): on a square with a road and no city beside it, its houses line
//  the road, from its own steps; none below 10, none with no road, none where a city's beside it (whose own houses
//  are there instead), and none on mountains.
if (share(1)) {
  const far = (size: number, name = 'Far'): OverlayNeighbour => ({
      offset: [-2, 0],
      tile: {
        improvements: [],
        city: { id: `City-${name}`, name, growth: { size } },
      } as unknown as OverlayNeighbour['tile'],
    }),
    near = (size: number): OverlayNeighbour => ({
      offset: [1, 0],
      tile: {
        improvements: [],
        city: { id: 'City-Near', name: 'Near', growth: { size } },
      } as unknown as OverlayNeighbour['tile'],
    }),
    on = (
      improvements: string[],
      terrain: string,
      further: OverlayNeighbour[],
      neighbours: OverlayNeighbour[] = []
    ) =>
      overlayFor(
        square(improvements, { terrain }) as unknown as Parameters<
          typeof overlayFor
        >[0],
        neighbours,
        null,
        null,
        false,
        null,
        further
      ),
    plans = (overlay: ReturnType<typeof overlayFor>) =>
      overlay?.suburbs.map(({ city, steps, far: two }) => [
        city,
        steps,
        two ?? false,
      ]) ?? null;

  expect(
    'two out from a city of 10 or more, along a road with no city beside it, its houses; below 10, with no road, beside a city, or on mountains, none',
    [
      plans(on(['Road'], 'Grassland', [far(10)])),
      plans(on(['Road'], 'Grassland', [far(15)])),
      plans(on(['Road'], 'Grassland', [far(9)])),
      plans(on([], 'Grassland', [far(15)])),
      plans(on(['Road'], 'Grassland', [far(15)], [near(5)])),
      plans(on(['Road'], 'Mountains', [far(15)])),
      on(['Road'], 'Grassland', [
        far(12, 'Alpha'),
        { ...far(12, 'Beta'), offset: [2, 0] },
      ])?.suburbs.length,
    ],
    [
      [[[-2, 0], 1, true]],
      [[[-2, 0], 6, true]],
      [],
      [],
      [[[1, 0], 2, false]],
      [],
      2,
    ]
  );
}

// A city taken from or by the player: a rival's reaches the page as a stand-in with an id of its own, so its id changes
//  as it changes hands, but its square doesn't (#1430).
if (share(1)) {
  const held = (id: string, x: number, y: number) =>
      ({
        ...square([], { terrain: 'Grassland' }),
        x,
        y,
        city: { id, name: 'Ulundi', growth: { size: 8 } },
      } as unknown as Parameters<typeof overlayFor>[0]),
    theirs = overlayFor(held('UnknownCity-1', 12, 7), []),
    ours = overlayFor(held('City-4', 12, 7), []),
    elsewhere = overlayFor(held('City-4', 13, 7), []),
    // In the same column, a row down.
    below = overlayFor(held('City-4', 12, 8), []),
    // A square beside it, which its houses spread onto, as its stand-in and as the city itself.
    beside = (id: string) =>
      overlayFor(
        square([], { terrain: 'Grassland' }) as Parameters<
          typeof overlayFor
        >[0],
        [
          {
            offset: [-1, 0],
            tile: {
              improvements: [],
              x: 12,
              y: 7,
              city: { id, name: 'Ulundi', growth: { size: 8 } },
            } as unknown as OverlayNeighbour['tile'],
          },
        ]
      )?.suburbs.map(({ seed }) => seed);

  expect(
    'a city taken from or by the player, its id changed, keeps its buildings and the houses it’s spread beside it, from one seed: laid from its square, not its id; another square, across or down, another town',
    [
      JSON.stringify(theirs?.city) === JSON.stringify(ours?.city),
      JSON.stringify(ours?.city) !== JSON.stringify(elsewhere?.city),
      JSON.stringify(ours?.city) !== JSON.stringify(below?.city),
      // Its own plan and the houses it spreads beside it from the one seed.
      ours?.city?.seed === beside('City-4')?.[0],
      beside('UnknownCity-1'),
      JSON.stringify(beside('UnknownCity-1')) ===
        JSON.stringify(beside('City-4')),
    ],
    [
      true,
      true,
      true,
      true,
      [townSeedOf({ x: 12, y: 7 }, { id: 'x', name: 'y' })],
      true,
    ]
  );
}

if (share(2)) {
  // Fields give way to a city's houses: a row of crops stops short of each, and goes on past it where there's room.
  expect(
    'a row of crops stops short of a house in its way, and goes on past it; a house beside it, not in its way, leaves it be',
    [
      rowAround(0, 1, 0.5, 0.1, [
        [
          [0.4, 0.45],
          [0.5, 0.45],
          [0.5, 0.55],
          [0.4, 0.55],
        ],
      ]).map((piece) => piece.map((n) => Math.round(n * 1000) / 1000)),
      rowAround(0, 1, 0.5, 0.1, [
        [
          [0.4, 0.7],
          [0.5, 0.7],
          [0.5, 0.8],
          [0.4, 0.8],
        ],
      ]),
      rowAround(0, 1, 0.5, 0.1, [
        [
          [0.01, 0.45],
          [0.1, 0.45],
          [0.1, 0.55],
          [0.01, 0.55],
        ],
      ]).map((piece) => piece.map((n) => Math.round(n * 1000) / 1000)),
    ],
    [
      [
        [0, 0.396],
        [0.504, 1],
      ],
      [[0, 1]],
      [[0.104, 1]],
    ]
  );
}

// On a square of fields, woods or grass beside a city of 20, its houses, as they're drawn, stand clear of what's drawn
//  and grows there: the fields' rows give way, though they're still there; the woods' trees and the grass's plants keep
//  clear; and what was there first, its special and its hut, stays where it was as the city reaches it, its houses
//  clear of them.
if (share(3)) {
  type Point = readonly [number, number];

  const at = place(17, 3),
    on = (
      improvements: string[],
      terrain: string,
      neighbours: OverlayNeighbour[],
      more: { features?: string[]; hut?: boolean } = {}
    ) =>
      overlayFor(
        square(improvements, { terrain, ...more }) as Parameters<
          typeof overlayFor
        >[0],
        neighbours
      )!,
    city = (size: number) => [
      {
        offset: [-1, 0],
        tile: {
          improvements: [],
          city: { id: 'City-Clear', name: 'Clear', growth: { size } },
        },
      } as unknown as OverlayNeighbour,
    ],
    roofs = ROOFS.map((css) => new Color(css)),
    isColour = (
      laid: ReturnType<typeof soup>,
      point: number,
      { r, g, b }: Color
    ) =>
      Math.abs(laid.colours[point]! - r) < 1e-4 &&
      Math.abs(laid.colours[point + 1]! - g) < 1e-4 &&
      Math.abs(laid.colours[point + 2]! - b) < 1e-4,
    // Each house's eaves, as drawn: the corners of the base of each roof, a run of triangles in a roof's colour.
    eavesIn = (laid: ReturnType<typeof soup>): Point[][] => {
      const eaves: Point[][] = [];
      let roof: number[] = [];
      const done = () => {
        if (roof.length > 0) {
          const low = Math.min(
              ...roof.map((point) => laid.positions[point + 1]!)
            ),
            base = roof.filter(
              (point) => laid.positions[point + 1]! < low + 1e-6
            ),
            middle = [
              base.reduce((sum, point) => sum + laid.positions[point]!, 0) /
                base.length,
              base.reduce((sum, point) => sum + laid.positions[point + 2]!, 0) /
                base.length,
            ],
            corners = new Map<string, Point>();

          // Its corners, not the middle of its base, in order round it.
          base.forEach((point) => {
            const corner: Point = [
              laid.positions[point]!,
              laid.positions[point + 2]!,
            ];

            if (
              Math.hypot(corner[0] - middle[0]!, corner[1] - middle[1]!) > 1e-6
            ) {
              corners.set(corner.map((n) => n.toFixed(6)).join(','), corner);
            }
          });
          eaves.push(
            [...corners.values()].sort(
              (a, b) =>
                Math.atan2(a[1] - middle[1]!, a[0] - middle[0]!) -
                Math.atan2(b[1] - middle[1]!, b[0] - middle[0]!)
            )
          );
          roof = [];
        }
      };

      for (let point = 0; point < laid.positions.length; point += 9) {
        if (roofs.some((colour) => isColour(laid, point, colour))) {
          roof.push(point, point + 3, point + 6);
        } else {
          done();
        }
      }

      done();

      return eaves;
    },
    // How far `point` is from the convex shape `corners`, in order round it: none inside it.
    fromShape = (point: Point, corners: Point[]): number => {
      const sides = corners.map(
          (corner, index) =>
            [corner, corners[(index + 1) % corners.length]!] as const
        ),
        inside = sides.every(
          ([[au, av], [bu, bv]]) =>
            (bu - au) * (point[1] - av) - (bv - av) * (point[0] - au) >= 0
        );

      return inside
        ? 0
        : Math.min(
            ...sides.map(([[au, av], [bu, bv]]) => {
              const du = bu - au,
                dv = bv - av,
                t = Math.max(
                  0,
                  Math.min(
                    1,
                    ((point[0] - au) * du + (point[1] - av) * dv) /
                      (du * du + dv * dv)
                  )
                );

              return Math.hypot(point[0] - au - du * t, point[1] - av - dv * t);
            })
          );
    },
    laidOut = (overlay: SquareOverlay) => {
      const laid = soup(),
        { grown, taken } = layOverlay(overlay, at, laid);

      return { laid, grown, taken, houses: eavesIn(laid) };
    },
    fields = laidOut(on(['Irrigation'], 'Grassland', city(20))),
    // Its rows, in their crops' colours (`crops.ts`).
    grounds = CROP_GROUNDS.map((css) => new Color(css)),
    fieldPoints: Point[] = [];

  for (let point = 0; point < fields.laid.positions.length; point += 3) {
    if (grounds.some((ground) => isColour(fields.laid, point, ground))) {
      fieldPoints.push([
        fields.laid.positions[point]!,
        fields.laid.positions[point + 2]!,
      ]);
    }
  }

  const amongHouses = (terrain: string) => {
      // In woods all round, but for the city.
      const { grown, houses } = laidOut(
          on([], terrain, [
            ...city(20),
            ...(
              [
                [0, -1],
                [1, -1],
                [1, 0],
                [1, 1],
                [0, 1],
                [-1, 1],
                [-1, -1],
              ] as [number, number][]
            ).map(
              (offset) =>
                ({
                  offset,
                  tile: {
                    improvements: [],
                    city: null,
                    terrain: { _: terrain },
                  },
                } as unknown as OverlayNeighbour)
            ),
          ])
        ),
        nearest = grown.map(([u, v]) =>
          Math.min(...houses.map((corners) => fromShape([u, v], corners)))
        );

      return [
        houses.length > 10,
        grown.length > 0,
        // Each at least a small plant's spread from every house: none in one, nor brushing it.
        nearest.filter((out) => out < 0.03).length,
      ];
    },
    spotted = (size: number) =>
      laidOut(
        on([], 'Grassland', city(size), { features: ['Resources'], hut: true })
      ),
    early = spotted(3),
    late = spotted(20);

  expect(
    'beside a city of 20, its houses as drawn: on fields, the rows of crops giving way but still there; on woods and grass, trees and plants clear of them by a small plant’s spread at the least; a special and a hut where they were before it reached them, and clear of its houses',
    [
      fields.houses.length > 10,
      fieldPoints.length > 0,
      fieldPoints.filter((point) =>
        fields.houses.some((corners) => fromShape(point, corners) === 0)
      ).length,
      amongHouses('Forest'),
      amongHouses('Grassland'),
      JSON.stringify(early.taken.slice(0, 2)) ===
        JSON.stringify(late.taken.slice(0, 2)),
      late.houses.length > 10,
      late.taken
        .slice(0, 2)
        .filter(([u, v, room]) =>
          late.houses.some((corners) => fromShape([u, v], corners) < room)
        ).length,
    ],
    [true, true, 0, [true, true, 0], [true, true, 0], true, true, 0]
  );

  // Nor do its crops stand among them: none of their built-in shapes' points is inside a house.
  const crops = CROP_SHAPE_COLOURS.map((css) => new Color(css)),
    cropPoints: Point[] = [];

  for (let point = 0; point < fields.laid.positions.length; point += 3) {
    if (crops.some((crop) => isColour(fields.laid, point, crop))) {
      cropPoints.push([
        fields.laid.positions[point]!,
        fields.laid.positions[point + 2]!,
      ]);
    }
  }

  // And drawn with a set's models reaching 1.35 of their heights round them, as 0 A.D.'s grain does, none reaches a
  //  house.
  const reaching = soup(),
    REACH = 1.35;

  layOverlay(
    on(['Irrigation'], 'Grassland', city(20)),
    {
      ...at,
      plantModel: (kind: string) => `model-${kind}`,
      plantReach: () => REACH,
    },
    reaching
  );

  const reached = [...reaching.plants.values()].flatMap((numbers) =>
    Array.from({ length: numbers.length / PLANT_NUMBERS }, (_, n) => [
      numbers[n * PLANT_NUMBERS]!,
      numbers[n * PLANT_NUMBERS + 2]!,
      REACH * numbers[n * PLANT_NUMBERS + 3]!,
    ])
  );

  expect(
    'beside a city of 20, the crops on its fields stand clear of its houses, as far as a set’s models reach too',
    [
      cropPoints.length > 0,
      cropPoints.filter((point) =>
        fields.houses.some((corners) => fromShape(point, corners) === 0)
      ).length,
      reached.length > 0,
      reached.filter(([u, v, room]) =>
        fields.houses.some(
          (corners) => fromShape([u!, v!], corners) < room! - 1e-9
        )
      ).length,
    ],
    [true, 0, true, 0]
  );

  // At the shore, where the land dips under the sea across half the square beside a city of 20: its houses stand out of
  //  the water, every corner of every one, and there are some.
  const shore = place(17, 3, { height: (_u, v) => (v - 3.5) * 0.4 }),
    ashore = (() => {
      const laid = soup();

      layOverlay(on([], 'Grassland', city(20)), shore, laid);

      return eavesIn(laid);
    })();

  expect(
    'at the shore, a city’s houses stand out of the water, every corner',
    [
      ashore.length > 5,
      ashore.filter((corners) =>
        corners.some(([u, v]) => shore.heightAt(u, v) < 0)
      ).length,
    ],
    [true, 0]
  );

  // A road from the city to the square below this one runs past this one's corner, from one of its neighbours to
  //  another: for many cities, its houses, as drawn, keep clear of that road and the city's street to it, as drawn on
  //  their own squares, and some stand near that corner.
  const overlap = (p: Point[], q: Point[]): boolean =>
      ![p, q].some((shape) =>
        shape.some(([au, av], index) => {
          const [bu, bv] = shape[(index + 1) % shape.length]!,
            normal = [av - bv, bu - au] as const,
            onto = (points: Point[]) =>
              points.map(([u, v]) => u * normal[0] + v * normal[1]),
            ps = onto(p),
            qs = onto(q);

          return (
            Math.max(...ps) <= Math.min(...qs) + 1e-12 ||
            Math.max(...qs) <= Math.min(...ps) + 1e-12
          );
        })
      ),
    trianglesIn = (laid: ReturnType<typeof soup>, css: string[]): Point[][] => {
      const colours = css.map((one) => new Color(one)),
        found: Point[][] = [];

      for (let point = 0; point < laid.positions.length; point += 9) {
        if (colours.some((colour) => isColour(laid, point, colour))) {
          found.push(
            [point, point + 3, point + 6].map(
              (corner) =>
                [laid.positions[corner]!, laid.positions[corner + 2]!] as const
            )
          );
        }
      }

      return found;
    },
    corner: Point = [17, 4];
  let onRoads = 0,
    nearCorner = 0;

  for (let seed = 0; seed < 40; seed++) {
    const cityTile = {
        improvements: named('Road'),
        city: {
          id: `City-Corner-${seed}`,
          name: 'Corner',
          growth: { size: 20 },
        },
      },
      here = soup(),
      below = soup(),
      home = soup();

    layOverlay(
      overlayFor(
        square([], { terrain: 'Grassland' }) as Parameters<
          typeof overlayFor
        >[0],
        [
          { offset: [-1, 0], tile: cityTile } as unknown as OverlayNeighbour,
          neighbour([0, 1], ['Road']),
        ]
      )!,
      at,
      here
    );
    layOverlay(
      overlayFor(square(['Road'], { terrain: 'Grassland' }), [
        { offset: [-1, -1], tile: cityTile } as unknown as OverlayNeighbour,
      ])!,
      place(17, 4),
      below
    );
    layOverlay(
      overlayFor(
        { ...square(['Road']), city: cityTile.city } as unknown as Parameters<
          typeof overlayFor
        >[0],
        [neighbour([1, 1], ['Road'])]
      )!,
      place(16, 3),
      home
    );

    const roads = [
        ...trianglesIn(below, ['#8c7a58']),
        ...trianglesIn(home, ['#a39a88']),
      ],
      houses = eavesIn(here);

    onRoads += houses.filter((corners) =>
      roads.some((triangle) => overlap(corners, triangle))
    ).length;
    nearCorner += houses.filter((corners) =>
      corners.some(([u, v]) => Math.hypot(u - corner[0], v - corner[1]) < 0.15)
    ).length;
  }

  expect(
    'a road past a square’s corner, from one of its neighbours to another: its houses clear of it as drawn, some near that corner',
    [onRoads, nearCorner > 0],
    [0, true]
  );

  // A road built on another square beside it: the houses lining the road into town stay where they were, but for any
  //  in the new road's way, for many cities, whichever way the new road goes.
  const cityWest = (name: string, size: number): OverlayNeighbour =>
      ({
        offset: [-1, 0],
        tile: {
          improvements: named('Road'),
          city: { id: `City-${name}`, name, growth: { size } },
        },
      } as unknown as OverlayNeighbour),
    intoTown = roadHalf(at, [-1, 0]).points,
    // Neighbours in the order the topology names them, as the land hands them over: a road built another way comes
    //  before or after the road into town among them.
    inOrder = (neighbours: OverlayNeighbour[]) =>
      [...neighbours].sort(
        (a, b) =>
          at.around.findIndex(
            ([du, dv]) => du === a.offset[0] && dv === a.offset[1]
          ) -
          at.around.findIndex(
            ([du, dv]) => du === b.offset[0] && dv === b.offset[1]
          )
      ),
    lining = (corners: Point[]) =>
      corners.some(([u, v]) =>
        intoTown.slice(1).some((to, index) => {
          const [au, av] = intoTown[index]!,
            du = to[0] - au,
            dv = to[1] - av,
            t = Math.max(
              0,
              Math.min(1, ((u - au) * du + (v - av) * dv) / (du * du + dv * dv))
            );

          // Its front at the roadside.
          return (
            Math.hypot(u - au - du * t, v - av - dv * t) < ROADSIDE + 0.045
          );
        })
      ),
    housesWith = (name: string, roads: [number, number][]) =>
      eavesIn(
        (() => {
          const laid = soup();

          layOverlay(
            overlayFor(
              square(['Road'], { terrain: 'Grassland' }),
              inOrder([
                cityWest(name, 15),
                ...roads.map((offset) => neighbour(offset, ['Road'])),
              ])
            )!,
            at,
            laid
          );

          return laid;
        })()
      ).map((corners) =>
        corners.map((n) => n.map((m) => m.toFixed(5)).join(',')).join(' ')
      ),
    elsewhere: [number, number][] = [
      [0, -1],
      [1, -1],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, -1],
    ];
  let lined = 0,
    moved = 0;

  for (let city = 0; city < 10; city++) {
    const before = eavesIn(
        (() => {
          const laid = soup();

          layOverlay(
            overlayFor(
              square(['Road'], { terrain: 'Grassland' }),
              inOrder([
                cityWest(`Lined-${city}`, 15),
                neighbour([1, 0], ['Road']),
              ])
            )!,
            at,
            laid
          );

          return laid;
        })()
      ).filter(lining),
      keys = before.map((corners) =>
        corners.map((n) => n.map((m) => m.toFixed(5)).join(',')).join(' ')
      );

    lined += keys.length;
    elsewhere.forEach((offset) => {
      const after = housesWith(`Lined-${city}`, [[1, 0], offset]),
        // The new road's half, as it's drawn on this square.
        road = roadHalf(at, offset).points,
        // Whether a house is further from it than a road's width and a house's beside it, and a little: out of its way.
        apartFrom = (corners: Point[]) =>
          corners.every(([u, v]) =>
            road.slice(1).every((to, index) => {
              const [au, av] = road[index]!,
                du = to[0] - au,
                dv = to[1] - av,
                t = Math.max(
                  0,
                  Math.min(
                    1,
                    ((u - au) * du + (v - av) * dv) / (du * du + dv * dv)
                  )
                );

              return Math.hypot(u - au - du * t, v - av - dv * t) > 0.25;
            })
          );

      moved += before.filter(
        (corners, index) => apartFrom(corners) && !after.includes(keys[index]!)
      ).length;
    });
  }

  expect(
    'a road built on another square beside it: the houses lining the road into town stay where they were, but for any in its way',
    [lined > 30, moved],
    [true, 0]
  );

  // A railroad into town, with its road: units walk along it (`Land#roadPath`), so the houses line it at the roadside as
  //  they do a road, whichever side of the square the city's on, for many cities.
  const liningRail = (
    [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ] as [number, number][]
  ).map((offset) => {
    const [cu, cv] = at.centre,
      [tu, tv] = at.toward(offset),
      // Its half, straight from the square's middle to the edge it shares with the city.
      rail: [Point, Point] = [
        [cu, cv],
        [(cu + tu) / 2, (cv + tv) / 2],
      ];
    let lining = 0;

    for (let city = 0; city < 10; city++) {
      const laid = soup();

      layOverlay(
        overlayFor(square(['Road', 'Railroad'], { terrain: 'Grassland' }), [
          {
            offset,
            tile: {
              improvements: named('Road'),
              city: {
                id: `City-Rail-${city}`,
                name: `Rail-${city}`,
                growth: { size: 15 },
              },
            },
          } as unknown as OverlayNeighbour,
        ])!,
        at,
        laid
      );
      lining += eavesIn(laid).filter((corners) =>
        corners.some(([u, v]) => {
          const [[au, av], [bu, bv]] = rail,
            du = bu - au,
            dv = bv - av,
            t = Math.max(
              0,
              Math.min(1, ((u - au) * du + (v - av) * dv) / (du * du + dv * dv))
            );

          return (
            Math.hypot(u - au - du * t, v - av - dv * t) < ROADSIDE + 0.045
          );
        })
      ).length;
    }

    return lining > 10;
  });

  expect(
    'a railroad into town: units walk along it, and houses line it at the roadside, whichever side the city’s on',
    liningRail,
    [true, true, true, true]
  );

  // Two cities beside one square, two apart or side by side: one holding its size, its houses there stay as they are
  //  while the other grows, each building on its own side.
  const cityAt = (
      offset: [number, number],
      name: string,
      size: number
    ): OverlayNeighbour =>
      ({
        offset,
        tile: {
          improvements: named('Road'),
          city: { id: `City-${name}`, name, growth: { size } },
        },
      } as unknown as OverlayNeighbour),
    unsettled: string[] = [];
  let fewest = Infinity;

  (
    [
      [1, 0],
      [0, -1],
    ] as [number, number][]
  ).forEach((holding) => {
    // Each pair both ways round, so the one holding its size is laid first in some, and second in others.
    for (let pair = 0; pair < 16; pair++) {
      const [growing, holder] = [`Pair-${pair >> 1}-a`, `Pair-${pair >> 1}-b`][
        pair % 2 === 0 ? 'slice' : 'reverse'
      ]();
      let was: string | null = null;

      for (let size = 3; size <= 15; size++) {
        const laid = soup(),
          [hu, hv] = at.toward(holding),
          [gu, gv] = at.toward([-1, 0]);

        layOverlay(
          overlayFor(square([], { terrain: 'Grassland' }), [
            cityAt([-1, 0], growing!, size),
            cityAt(holding, holder!, 15),
          ])!,
          at,
          laid
        );

        // Its houses: those nearer its middle than the other's.
        const its = JSON.stringify(
          eavesIn(laid).filter((corners) =>
            corners.every(
              ([u, v]) =>
                Math.hypot(u - hu, v - hv) < Math.hypot(u - gu, v - gv)
            )
          )
        );

        fewest = Math.min(fewest, (JSON.parse(its) as unknown[]).length);

        if (was !== null && its !== was) {
          unsettled.push(`${holding} ${holder} size ${size}`);
        }

        was = its;
      }
    }
  });

  expect(
    'two cities beside one square: one holding its size keeps its houses there as the other grows',
    [unsettled.slice(0, 5), fewest >= 5],
    [[], true]
  );
}

// Rivers' channels (§5.3): what's laid on a square keeps clear of the channels of the rivers through it, out to their
//  flat beds' edges (their water's width and `FLOOR`), as it does of its lines. A row of a field across one stops short
//  of it either side, exactly where the channel's round ends and the band between them meet it.
if (share(1)) {
  const reach = RIVER_WIDTH + FLOOR,
    // How far a point is from the line from `a` to `b`.
    off = (
      u: number,
      v: number,
      [au, av]: readonly [number, number],
      [bu, bv]: readonly [number, number]
    ): number => {
      const du = bu - au,
        dv = bv - av,
        length = du * du + dv * dv,
        t =
          length === 0
            ? 0
            : Math.max(
                0,
                Math.min(1, ((u - au) * du + (v - av) * dv) / length)
              );

      return Math.hypot(u - au - du * t, v - av - dv * t);
    },
    // Where a channel crosses a row, found the long way: every thousandth of a unit along each of five lines down it.
    longWay = (
      a: readonly [number, number],
      b: readonly [number, number],
      v: number,
      width: number
    ): [number, number] | null => {
      let low = Infinity,
        high = -Infinity;

      [-0.5, -0.25, 0, 0.25, 0.5].forEach((share) => {
        for (let u = 15; u <= 20; u += 0.001) {
          if (off(u, v + width * share, a, b) <= reach) {
            low = Math.min(low, u);
            high = Math.max(high, u);
          }
        }
      });

      return low === Infinity ? null : [low, high];
    },
    channels: [readonly [number, number], readonly [number, number]][] = [
      [
        [17, 3.5],
        [18, 3.5],
      ],
      [
        [17.5, 3],
        [17.5, 4],
      ],
      [
        [17, 3],
        [18, 4],
      ],
      [
        [17.2, 3.1],
        [17.9, 3.6],
      ],
      [
        [17.5, 3.5],
        [17.5, 3.5],
      ],
    ],
    rows = [3.0, 3.3, 3.5, 3.62, 3.8, 4.1],
    mismatched = channels.flatMap(([a, b]) =>
      rows.flatMap((v) => {
        const exact = channelAcross(a, b, reach, v, 0.1),
          found = longWay(a, b, v, 0.1);

        return (exact === null) === (found === null) &&
          (exact === null ||
            (Math.abs(exact[0] + GAP - found![0]) < 0.002 &&
              Math.abs(exact[1] - GAP - found![1]) < 0.002))
          ? []
          : [`${a}–${b} at ${v}: ${exact} against ${found}`];
      })
    );

  expect(
    'a channel crosses a row where its round ends and the band between them meet it, as the long way finds, and nowhere it doesn’t reach',
    mismatched.slice(0, 3),
    []
  );

  // A square of irrigated hills, with coal and a hut, a river through it one way and another; its overlay laid with
  //  the river and without, as it was. With it, nothing laid's within its channel: rows stop short of it, and what
  //  grows and stands there stands clear. Without it, some was.
  const hills = overlayFor(
      square(['Irrigation'], {
        terrain: 'Hills',
        features: ['Coal'],
        hut: true,
      }),
      []
    )!,
    courses: [string, RiverPath][] = [
      [
        'across',
        {
          points: [
            [16.5, 3.5],
            [17.5, 3.5],
            [18.5, 3.5],
          ],
          widths: [RIVER_WIDTH, RIVER_WIDTH, RIVER_WIDTH],
          // Under the land, as a river's level is (`underLand`).
          levels: [0.05, 0.05, 0.05],
        },
      ],
      [
        'corner to corner',
        {
          points: [
            [17, 3],
            [17.5, 3.5],
            [18, 4],
          ],
          widths: [RIVER_WIDTH, RIVER_WIDTH, RIVER_WIDTH],
          // Under the land, as a river's level is (`underLand`).
          levels: [0.05, 0.05, 0.05],
        },
      ],
    ],
    // How many of a soup's triangles have their middle within `inside` of the course.
    within = (
      laid: ReturnType<typeof soup>,
      path: RiverPath,
      inside: number
    ) => {
      let found = 0;

      for (let at = 0; at < laid.positions.length; at += 9) {
        const u =
            (laid.positions[at]! +
              laid.positions[at + 3]! +
              laid.positions[at + 6]!) /
            3,
          v =
            (laid.positions[at + 2]! +
              laid.positions[at + 5]! +
              laid.positions[at + 8]!) /
            3,
          near = Math.min(
            ...path.points
              .slice(1)
              .map((to, index) => off(u, v, path.points[index]!, to))
          );

        if (near < inside) {
          found++;
        }
      }

      return found;
    },
    nearest = (u: number, v: number, path: RiverPath) =>
      Math.min(
        ...path.points
          .slice(1)
          .map((to, index) => off(u, v, path.points[index]!, to))
      );

  // And a forest, where trees grow: each clear of the channel by its room.
  const wild = overlayFor(square([], { terrain: 'Forest' }), [])!,
    laidOn = courses.map(([name, path]) => {
      const wet = soup(),
        dry = soup(),
        withRiver = layOverlay(hills, { ...place(17, 3), rivers: [path] }, wet),
        without = layOverlay(hills, place(17, 3), dry),
        grown = layOverlay(wild, { ...place(17, 3), rivers: [path] }, soup());

      return [
        name,
        within(wet, path, reach - 0.01),
        within(dry, path, reach - 0.01) > 0,
        // Where there's room nowhere, each where there's the most: clear of the channel all the same.
        withRiver.taken.every(([u, v]) => nearest(u, v, path) >= reach - 1e-9),
        without.taken.length === withRiver.taken.length,
        grown.grown.length > 0 &&
          grown.grown.every(
            ([u, v, kind]) =>
              nearest(u, v, path) >= reach + roomOf(place(17, 3), kind) - 1e-9
          ),
      ];
    });

  expect(
    'a river through irrigated hills with coal and a hut: nothing laid within its channel, but for where it was; its hut and coal clear of it, and as many as without it; in a forest, its trees clear of it by their room',
    laidOn,
    courses.map(([name]) => [name, 0, true, true, true, true])
  );

  // A city beside it, its houses spread onto it: none of them in the river, where without it some are.
  const besideCity = overlayFor(
      square(['Irrigation'], { terrain: 'Grassland' }),
      [
        {
          offset: [-1, 0],
          tile: {
            improvements: [],
            city: { id: 'City-River', name: 'River', growth: { size: 12 } },
          },
        } as unknown as OverlayNeighbour,
      ]
    )!,
    // How many triangles of a soup are a roof's colour: some of its houses' roofs.
    roofsIn = (laid: ReturnType<typeof soup>) => {
      const roofs = ROOFS.map((hex) => new Color(hex));
      let found = 0;

      for (let at = 0; at < laid.colours.length; at += 9) {
        if (
          roofs.some(
            ({ r, g, b }) =>
              Math.abs(laid.colours[at]! - r) < 1e-4 &&
              Math.abs(laid.colours[at + 1]! - g) < 1e-4 &&
              Math.abs(laid.colours[at + 2]! - b) < 1e-4
          )
        ) {
          found++;
        }
      }

      return found;
    },
    spread = courses.map(([name, path]) => {
      const wet = soup(),
        dry = soup();

      layOverlay(besideCity, { ...place(17, 3), rivers: [path] }, wet);
      layOverlay(besideCity, place(17, 3), dry);

      return [
        name,
        within(wet, path, reach - 0.01),
        within(dry, path, reach - 0.01) > 0,
        roofsIn(wet) > 0 && roofsIn(wet) <= roofsIn(dry),
      ];
    });

  expect(
    'a city beside the square, its houses spread onto it: none of them, nor its fields, within the river’s channel, where without it they are; some of its houses still, no more than without it',
    spread,
    courses.map(([name]) => [name, 0, true, true])
  );

  // Roads every way, and a mine: where there's room nowhere, a mine stands where there's most, which isn't in the river.
  const mined = overlayFor(square(['Mine', 'Road'], { terrain: 'Hills' }), [
      neighbour([0, -1], ['Road']),
      neighbour([1, -1], ['Road']),
      neighbour([1, 0], ['Road']),
      neighbour([1, 1], ['Road']),
      neighbour([0, 1], ['Road']),
      neighbour([-1, 1], ['Road']),
      neighbour([-1, 0], ['Road']),
      neighbour([-1, -1], ['Road']),
    ])!,
    [, across] = courses[0]!,
    { taken } = layOverlay(
      mined,
      { ...place(17, 3), rivers: [across] },
      soup()
    );

  expect(
    'with roads every way, and a river through it, a mine stands clear of the river',
    taken.every(([u, v]) => nearest(u, v, across) >= reach - 1e-9),
    true
  );
}

// Through the land: an irrigated world with a river of Civ1's River squares in a row. What's laid on each square keeps
//  clear of its channel, so nothing's laid near the line through the river squares' middles, as far from it as a bend
//  can't take the channel; on the same world with no river, its fields are. A square more of the river, and what's
//  laid round it is laid again, clear of it too.
if (share(3)) {
  const width = 12,
    height = 10,
    reach = RIVER_WIDTH + FLOOR,
    // Within the channel wherever the course bends: its reach, less how far a bend can take a river straight through
    //  off the line (its sway at both ends, the same way round, and its bow).
    band = reach - ((Math.tan(RIVER_SWAY) * 5) / 16 + MEANDER) - 0.01,
    // Civ1's River terrain, or Civ2's River feature on grassland, whose overlay's the same as without it: only its
    //  river says what's laid round it is to be laid again.
    laidNear = (
      river: Set<string>,
      extra?: [number, number],
      feature = false
    ) => {
      const riverOn = (name: string) =>
          feature
            ? { _: 'Grassland', __: ['Grassland'], features: [{ _: 'River' }] }
            : { _: name, __: [name], features: [] },
        tiles = Array.from({ length: width * height }, (_, at) => {
          const x = at % width,
            y = Math.floor(at / width);

          return {
            x,
            y,
            isWater: false,
            isLand: true,
            goodyHut: null,
            city: null,
            units: [],
            improvements: [{ _: 'Irrigation' }],
            terrain: river.has(`${x},${y}`)
              ? riverOn('River')
              : { _: 'Grassland', __: ['Grassland'], features: [] },
          };
        }),
        world = new World({
          _: 'World',
          __: ['World', 'DataObject'],
          id: 'world',
          width,
          height,
          topologyId: 'square',
          tiles: tiles as never,
        }),
        land = new Land(world),
        laid = new Map<string, OverlayMesh | null>(),
        stage = {
          setChunk: () => {},
          setOverlay: (i: number, j: number, mesh: OverlayMesh | null) =>
            void laid.set(`${i},${j}`, mesh),
        } as unknown as Stage,
        // How many triangles of what's laid have their middle within the band round the line from `from` to `to`.
        near = (from: [number, number], to: [number, number]) => {
          const [au, av] = land.layout.centre(...from),
            [bu, bv] = land.layout.centre(...to);
          let found = 0;

          laid.forEach((mesh) => {
            for (let at = 0; at < (mesh?.positions.length ?? 0); at += 9) {
              const p = mesh!.positions,
                u = mesh!.u + (p[at]! + p[at + 3]! + p[at + 6]!) / 3,
                v = mesh!.v + (p[at + 2]! + p[at + 5]! + p[at + 8]!) / 3,
                du = bu - au,
                dv = bv - av,
                t = Math.max(
                  0,
                  Math.min(
                    1,
                    ((u - au) * du + (v - av) * dv) / (du * du + dv * dv)
                  )
                );

              if (Math.hypot(u - au - du * t, v - av - dv * t) < band) {
                found++;
              }
            }
          });

          return found;
        };

      land.queueAll(0, 0);
      land.build(stage, null);

      const first = near([3, 4], [6, 4]);

      if (extra === undefined) {
        return [first];
      }

      // A square more of the river.
      const tile = tiles[extra[1] * width + extra[0]]!;

      tile.terrain = riverOn('River') as never;
      land.changed([extra], 0, 0);
      land.build(stage, null);

      return [first, near([3, 4], extra)];
    };

  expect(
    'an irrigated world with a river, Civ1’s or Civ2’s: nothing’s laid near the line through its squares’ middles, where its fields are with none; a square more, and none’s laid near that either',
    [
      laidNear(new Set(['3,4', '4,4', '5,4', '6,4']), [7, 4]),
      laidNear(new Set(['3,4', '4,4', '5,4', '6,4']), [7, 4], true),
      laidNear(new Set())[0]! > 0,
    ],
    [[0, 0], [0, 0], true]
  );
}

// A mesh's triangles of a colour: whether each is wound to face the way its normal says, so it's drawn from that side
//  (anticlockwise seen from it), its normal, and its middle.
const facesColoured = (mesh: OverlayMesh, css: string) => {
  const { r, g, b } = new Color(css),
    { positions: p, normals: n, colours: c } = mesh,
    found: {
      facing: boolean;
      normal: [number, number, number];
      centre: [number, number, number];
    }[] = [];

  for (let at = 0; at < p.length; at += 9) {
    if (
      Math.abs(c[at]! - r) < 1e-4 &&
      Math.abs(c[at + 1]! - g) < 1e-4 &&
      Math.abs(c[at + 2]! - b) < 1e-4
    ) {
      const e1 = [
          p[at + 3]! - p[at]!,
          p[at + 4]! - p[at + 1]!,
          p[at + 5]! - p[at + 2]!,
        ],
        e2 = [
          p[at + 6]! - p[at]!,
          p[at + 7]! - p[at + 1]!,
          p[at + 8]! - p[at + 2]!,
        ],
        normal: [number, number, number] = [n[at]!, n[at + 1]!, n[at + 2]!];

      found.push({
        facing:
          (e1[1]! * e2[2]! - e1[2]! * e2[1]!) * normal[0] +
            (e1[2]! * e2[0]! - e1[0]! * e2[2]!) * normal[1] +
            (e1[0]! * e2[1]! - e1[1]! * e2[0]!) * normal[2] >
          0,
        normal,
        centre: [0, 1, 2].map(
          (axis) => (p[at + axis]! + p[at + 3 + axis]! + p[at + 6 + axis]!) / 3
        ) as [number, number, number],
      });
    }
  }

  return found;
};

// Whether a mesh's flat, upward faces of a colour cover the point (`u`, `v`) on the ground, seen from above.
const coversAt = (
  mesh: OverlayMesh,
  css: string,
  [u, v]: readonly [number, number]
): boolean => {
  const { r, g, b } = new Color(css),
    { positions: p, normals: n, colours: c } = mesh;

  for (let at = 0; at < p.length; at += 9) {
    if (
      Math.abs(c[at]! - r) < 1e-4 &&
      Math.abs(c[at + 1]! - g) < 1e-4 &&
      Math.abs(c[at + 2]! - b) < 1e-4 &&
      n[at + 1]! > 0.9
    ) {
      const side = (i: number, j: number) =>
          (p[j]! - p[i]!) * (v - p[i + 2]!) -
          (p[j + 2]! - p[i + 2]!) * (u - p[i]!),
        [d1, d2, d3] = [
          side(at, at + 3),
          side(at + 3, at + 6),
          side(at + 6, at),
        ];

      if ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0)) {
        return true;
      }
    }
  }

  return false;
};

// A mesh's points of a colour, where they are on the ground: (u, y, v).
// Bridges (§5.3): where a road, railroad or an airbase's runway crosses a river's water, it's on a bridge, its deck
//  `BRIDGE.clearance` over the water's surface across the water and a little past it, falling to the land beyond, never
//  under the land; walls along it there; a fortress's walls leave a gate for the river; and where no river's near, it's
//  laid as it was.
if (share(1)) {
  // A river from north to south through (17, 3)'s middle, at `level`.
  const northSouth = (level: number): RiverPath => ({
      points: [
        [17.5, 2.5],
        [17.5, 3.5],
        [17.5, 4.5],
      ],
      widths: [RIVER_WIDTH, RIVER_WIDTH, RIVER_WIDTH],
      levels: [level, level, level],
    }),
    // Land `top` high as `path` cuts it (`cutBy` in `rivers.ts`): down to its bed across its water and `FLOOR` past,
    //  back up over `BANK`.
    cut =
      (top: number, path: RiverPath) =>
      (u: number, v: number): number => {
        const [distance, width, level] = riverNear(path, u, v),
          bed = bedOf(level),
          floor = width + FLOOR;

        return distance <= floor
          ? bed
          : distance >= floor + BANK
          ? top
          : bed + ((top - bed) * (distance - floor)) / BANK;
      },
    // The water's surface on a river at `level`, as it's laid on its bed (`ribbons.ts`).
    surfaceOf = (level: number) => Math.max(0, bedOf(level) + RIVER_LIFT),
    // How far across a deck reaches from a river's middle line, at most, with its slope.
    deckReach = RIVER_WIDTH + BRIDGE.past + BRIDGE.reach,
    eastWest = (improvements: string[], along = improvements) =>
      overlayFor(square(improvements), [
        neighbour([1, 0], along),
        neighbour([-1, 0], along),
      ])!,
    // Laid with its points where they are, not yet a chunk's 32-bit ones.
    laid = (
      overlay: SquareOverlay,
      height: (u: number, v: number) => number,
      rivers?: RiverPath[]
    ): OverlayMesh => {
      const into = soup();

      layOverlay(overlay, { ...place(17, 3, { height }), rivers }, into);

      return { ...into, u: 0, v: 0 } as unknown as OverlayMesh;
    },
    // How far a point is from the line from `a` to `b`.
    offLine = (
      u: number,
      v: number,
      [au, av]: readonly [number, number],
      [bu, bv]: readonly [number, number]
    ): number => {
      const du = bu - au,
        dv = bv - av,
        t = Math.max(
          0,
          Math.min(1, ((u - au) * du + (v - av) * dv) / (du * du + dv * dv))
        );

      return Math.hypot(u - au - du * t, v - av - dv * t);
    },
    // Where the road's two halves' edges meet at its middle, either side: as far along the sum of the ways across them
    //  as is half its width, 0.035, across each.
    mitre = (() => {
      const [a, b] = (
          [
            [1, 0],
            [-1, 0],
          ] as [number, number][]
        ).map(
          (offset) =>
            roadHalf(place(17, 3), offset, [
              [1, 0],
              [-1, 0],
            ]).ways[0]!
        ),
        [iu, iv] = [a![1], -a![0]],
        [ou, ov] = [-b![1], b![0]],
        k = 1 + iu * ou + iv * ov;

      return [1, -1].map((side): [number, number] => [
        17.5 + ((side * (iu + ou)) / k) * 0.035,
        3.5 + ((side * (iv + ov)) / k) * 0.035,
      ]);
    })(),
    // How far a point is from the middle of the road across the square, either half.
    offRoad = (u: number, v: number) =>
      Math.min(
        ...[
          [1, 0],
          [-1, 0],
        ].flatMap((offset) => {
          const { points } = roadHalf(
            place(17, 3),
            offset as [number, number],
            [
              [1, 0],
              [-1, 0],
            ]
          );

          return points
            .slice(1)
            .map((to, at) => offLine(u, v, points[at]!, to));
        })
      ),
    // On flat land and in a gorge in hills: a road across the river, laid with it and without it.
    crossings = [
      ['flat land', 0.1, 0.097],
      ['a gorge in hills', 0.5, 0.2],
    ].map(([name, top, level]) => {
      const river = northSouth(level as number),
        height = cut(top as number, river),
        road = eastWest(['Road']);

      return {
        name: name as string,
        level: level as number,
        height,
        bridged: laid(road, height, [river]),
        unbridged: laid(road, height),
      };
    });

  expect(
    'a road across a river, on flat land and in a gorge: over its water, on a deck its clearance over the water’s surface, flat across it and a little past, where without the river it’s lower; never under the land; past the deck’s reach, as without it',
    crossings.map(({ name, level, height, bridged, unbridged }) => {
      const over = (mesh: OverlayMesh) =>
          pointsColoured(mesh, ROUTE_COLOURS.road).filter(
            ([u]) => Math.abs(u - 17.5) <= RIVER_WIDTH
          ),
        deck = surfaceOf(level) + BRIDGE.clearance + LIFT.road,
        // Each point past the deck's reach, by where it is.
        beyond = (mesh: OverlayMesh) =>
          new Map(
            pointsColoured(mesh, ROUTE_COLOURS.road)
              .filter(([u]) => Math.abs(u - 17.5) > deckReach + 1e-6)
              .map(([u, y, v]) => [`${u.toFixed(5)},${v.toFixed(5)}`, y])
          ),
        before = beyond(unbridged),
        after = beyond(bridged);

      // Across the water and `BRIDGE.past` either side, flat.
      const flat = pointsColoured(bridged, ROUTE_COLOURS.road).filter(
        ([u]) => Math.abs(u - 17.5) <= RIVER_WIDTH + BRIDGE.past - 1e-6
      );

      return [
        name,
        over(bridged).length > 0,
        Math.min(...over(bridged).map(([, y]) => y)) >= deck - 1e-9,
        flat.every(([, y]) => Math.abs(y - deck) < 1e-9),
        Math.max(...over(unbridged).map(([, y]) => y)) < deck - 1e-3,
        pointsColoured(bridged, ROUTE_COLOURS.road).every(
          ([u, y, v]) => y >= height(u, v) + LIFT.road - 1e-9
        ),
        after.size === before.size &&
          [...after].every(
            ([key, y]) => Math.abs(y - (before.get(key) ?? Infinity)) < 1e-9
          ),
      ];
    }),
    crossings.map(({ name }) => [name, true, true, true, true, true, true])
  );

  // A causeway (`CAUSEWAY`, #1581): on a square that can have pools (`OverlayPlace#poolsAt`), where a road or a railroad
  //  crosses one it's laid at `CAUSEWAY.level` over it, not under the water, with walls along it there only; on dry
  //  land as it was. Cut along the land's cells too, as `Land` has it laid (`spacing`). And where the square can have
  //  none, as by the sea, even beside a square that can, it's laid under the water as it ever was, with no walls.
  {
    // Flat land with a pool east of the square's middle, across the road, its shore steep.
    const pool = (u: number, v: number) =>
        Math.hypot(u - 17.78, v - 3.5) < 0.09 ? -0.05 : 0.1,
      dry = () => 0.1,
      inPool = ([u, , v]: readonly number[]) =>
        Math.hypot(u! - 17.78, v! - 3.5) < 0.09,
      lay = (
        overlay: SquareOverlay,
        height: (u: number, v: number) => number,
        more: Partial<OverlayPlace>
      ): OverlayMesh => {
        const into = soup();

        layOverlay(overlay, { ...place(17, 3, { height }), ...more }, into);

        return { ...into, u: 0, v: 0 } as unknown as OverlayMesh;
      },
      cases = [['Road'], ['Road', 'Railroad']].flatMap((improvements) =>
        [{}, { spacing: [1 / 16, 1 / 16] as const }].map((cut) => ({
          improvements,
          cut,
        }))
      );

    expect(
      'a road and a railroad across a pool, cut along the land’s cells or not: over its water on a causeway, with its walls only there, a road’s stone and a railroad’s girders; on dry land, as without it and with no walls; and by the sea, under the water with no walls',
      cases.map(({ improvements, cut }) => {
        const route = eastWest(improvements),
          railroad = improvements.length > 1,
          colour = railroad ? ROUTE_COLOURS.ballast : ROUTE_COLOURS.road,
          lift = railroad ? LIFT.ballast : LIFT.road,
          stone = railroad ? BRIDGE_COLOURS.girder : BRIDGE_COLOURS.stone,
          pooled = { ...cut, poolsAt: () => true },
          over = lay(route, pool, pooled),
          plain = lay(route, dry, pooled),
          bare = lay(route, dry, cut),
          sea = lay(route, pool, cut),
          // Beside a square that can have pools, with none itself: its water's the sea's.
          beside = lay(route, pool, {
            ...cut,
            poolsAt: (u: number) => u < 17,
          }),
          sunk = (mesh: OverlayMesh) =>
            pointsColoured(mesh, colour).filter(inPool),
          wet = pointsColoured(over, colour).filter(inPool),
          walls = pointsColoured(over, stone);

        return [
          wet.length > 0,
          wet.every(([, y]) => Math.abs(y - (CAUSEWAY.level + lift)) < 1e-9),
          // Every layer of it over the water: none under the causeway's level.
          [
            ROUTE_COLOURS.road,
            ROUTE_COLOURS.ballast,
            ROUTE_COLOURS.sleeper,
            ROUTE_COLOURS.rail,
          ].every((layer) =>
            pointsColoured(over, layer).every(([, y]) => y >= CAUSEWAY.level)
          ),
          walls.length > 0,
          walls.every(([u, , v]) => Math.hypot(u - 17.78, v - 3.5) < 0.13),
          // On dry land, on the land as without it, though cut finer where it's cut along the land's cells.
          pointsColoured(plain, colour).length > 0 &&
            [plain, bare].every((mesh) =>
              pointsColoured(mesh, colour).every(
                ([, y]) => Math.abs(y - (0.1 + lift)) < 1e-9
              )
            ),
          pointsColoured(plain, stone).length,
          [sea, beside].map(
            (mesh) =>
              sunk(mesh).length > 0 &&
              sunk(mesh).every(
                ([, y]) => Math.abs(y - (-0.05 + lift)) < 1e-9
              ) &&
              pointsColoured(mesh, stone).length === 0
          ),
        ];
      }),
      cases.map(() => [true, true, true, true, true, true, 0, [true, true]])
    );
  }

  // On flat land, where its deck falls to the land past the water, the road's tilted with it: its normals lean away
  //  from the river, as the land's under it don't. Its points from the deck's end to a little past the ramp: as many
  //  as its half's points fall there, which needn't be on the ramp itself.
  {
    const [{ bridged }] = crossings,
      { r, g, b } = new Color(ROUTE_COLOURS.road),
      ramp = Array.from({ length: bridged.positions.length / 3 }, (_, at) => at)
        .filter(
          (at) =>
            Math.abs(bridged.colours[at * 3]! - r) < 1e-4 &&
            Math.abs(bridged.colours[at * 3 + 1]! - g) < 1e-4 &&
            Math.abs(bridged.colours[at * 3 + 2]! - b) < 1e-4
        )
        .filter((at) => {
          const out = bridged.positions[at * 3]! - 17.5;

          return (
            Math.abs(out) > RIVER_WIDTH + BRIDGE.past + 1e-4 &&
            Math.abs(out) < RIVER_WIDTH + BRIDGE.past + 0.06
          );
        });

    expect(
      'where its deck falls to the land, the road leans with it, away from the river',
      [
        ramp.length > 0,
        ramp.every(
          (at) =>
            bridged.normals[at * 3]! *
              Math.sign(bridged.positions[at * 3]! - 17.5) >
            0.05
        ),
      ],
      [true, true]
    );
  }

  // A road across a pool, a lone river square, whose water's round its middle: its deck flat across it and a little
  //  past it every way.
  {
    const pool: RiverPath = {
        points: Array.from({ length: 9 }, (): [number, number] => [17.5, 3.5]),
        widths: Array.from({ length: 9 }, () => POOL_WIDTH),
        levels: Array.from({ length: 9 }, () => 0.097),
      },
      height = (u: number, v: number) =>
        Math.hypot(u - 17.5, v - 3.5) <= POOL_WIDTH + FLOOR
          ? bedOf(0.097)
          : 0.1,
      onPool = pointsColoured(
        laid(eastWest(['Road']), height, [pool]),
        ROUTE_COLOURS.road
      ).filter(
        ([u, , v]) =>
          Math.hypot(u - 17.5, v - 3.5) <= POOL_WIDTH + BRIDGE.past - 1e-6
      ),
      deck = surfaceOf(0.097) + BRIDGE.clearance + LIFT.road;

    expect(
      'a road across a pool: on a deck flat across its water and a little past it',
      [onPool.length > 0, onPool.every(([, y]) => Math.abs(y - deck) < 1e-9)],
      [true, true]
    );
  }

  // A railroad across it and a road along it: their walls clear of the railroad's disc at the middle, where they meet.
  {
    const river = northSouth(0.097),
      both = overlayFor(square(['Road', 'Railroad']), [
        neighbour([1, 0], ['Road', 'Railroad']),
        neighbour([-1, 0], ['Road', 'Railroad']),
        neighbour([0, -1], ['Road']),
        neighbour([0, 1], ['Road']),
      ])!,
      met = laid(both, cut(0.1, river), [river]),
      walls = [
        ...pointsColoured(met, BRIDGE_COLOURS.stone),
        ...pointsColoured(met, BRIDGE_COLOURS.girder),
      ];

    expect(
      'a railroad across a river and a road along it: walls on both, none in the railroad’s disc where they meet',
      [
        pointsColoured(met, BRIDGE_COLOURS.stone).length > 0,
        pointsColoured(met, BRIDGE_COLOURS.girder).length > 0,
        walls.every(([u, , v]) => Math.hypot(u - 17.5, v - 3.5) >= 0.05 - 1e-6),
      ],
      [true, true, true]
    );
  }

  // Roads every way across it: no wall stands on any of them.
  {
    const river = northSouth(0.097),
      everyWay = overlayFor(
        square(['Road']),
        (
          [
            [0, -1],
            [1, -1],
            [1, 0],
            [1, 1],
            [0, 1],
            [-1, 1],
            [-1, 0],
            [-1, -1],
          ] as [number, number][]
        ).map((offset) => neighbour(offset, ['Road']))
      )!,
      walls = pointsColoured(
        laid(everyWay, cut(0.1, river), [river]),
        BRIDGE_COLOURS.stone
      ),
      roads = everyWay.road!.joins.map(
        (offset) => roadHalf(place(17, 3), offset, everyWay.road!.joins).points
      );

    expect(
      'roads every way across a river: walls, none on any road',
      [
        walls.length > 0,
        walls.every(([u, , v]) =>
          roads.every((points) =>
            points
              .slice(1)
              .every((to, at) => offLine(u, v, points[at]!, to) >= 0.035 - 5e-4)
          )
        ),
      ],
      [true, true]
    );
  }

  expect(
    'its walls: on its edges along its deck, never on it, and mitred at its middle either side, as a road through it, facing out, their ends closed; over the water’s surface by its parapet at most, their foot under it, none past the deck’s reach; none without the river',
    crossings.map(({ name, level, bridged, unbridged }) => {
      const walls = pointsColoured(bridged, BRIDGE_COLOURS.stone),
        surface = surfaceOf(level);

      return [
        name,
        walls.length > 0,
        Math.max(...walls.map(([, y]) => y)) <=
          surface + BRIDGE.clearance + LIFT.road + BRIDGE.parapet + 1e-6,
        Math.min(...walls.map(([, y]) => y)) < surface,
        walls.every(([u]) => Math.abs(u - 17.5) <= deckReach + 0.01),
        // A road's half its width, 0.035, either side, on its edges as a ribbon lays it, its sides between its points'
        //  (so a hair nearer its middle between them); by its middle, where its halves meet, mitred.
        walls.every(([u, , v]) => {
          const away = offRoad(u, v);

          return (
            away >= 0.035 - 5e-4 &&
            (away <= 0.035 + BRIDGE.thick + 5e-4 ||
              Math.hypot(u - 17.5, v - 3.5) < 0.1)
          );
        }),
        // Mitred at its middle: a wall each side where its two halves' edges meet there.
        mitre.every(([mu, mv]) =>
          walls.some(([u, , v]) => Math.hypot(u - mu, v - mv) < 1e-6)
        ),
        // Each face wound to face out, and its ends closed, facing along the road, either way.
        facesColoured(bridged, BRIDGE_COLOURS.stone).every(
          ({ facing }) => facing
        ),
        [1, -1].every((way) =>
          facesColoured(bridged, BRIDGE_COLOURS.stone).some(
            ({ normal: [nu] }) => nu * way > 0.9
          )
        ),
        // Each side, away from the middle: its outer face away from the road, its inner face toward it.
        ((sides) =>
          sides.length > 0 &&
          sides.every(({ normal: [nu, , nv], centre: [u, , v] }) => {
            const away = offRoad(u, v);

            return (
              offRoad(u + nu * 1e-3, v + nv * 1e-3) > away ===
              away > 0.035 + BRIDGE.thick / 2
            );
          }))(
          facesColoured(bridged, BRIDGE_COLOURS.stone).filter(
            ({ normal: [, , nv], centre: [u] }) =>
              Math.abs(nv) > 0.7 && Math.abs(u - 17.5) > 0.1
          )
        ),
        pointsColoured(unbridged, BRIDGE_COLOURS.stone).length,
      ];
    }),
    crossings.map(({ name }) => [
      name,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      0,
    ])
  );

  // A railroad across it: its ballast and rails on the deck, girders either side.
  {
    const river = northSouth(0.097),
      height = cut(0.1, river),
      rail = laid(eastWest(['Road', 'Railroad']), height, [river]),
      over = (css: string) =>
        pointsColoured(rail, css).filter(
          ([u]) => Math.abs(u - 17.5) <= RIVER_WIDTH
        ),
      deck = surfaceOf(0.097) + BRIDGE.clearance,
      // Which side of its line, as it bends, a point is: to its left as it goes east, or its right.
      sideOf = (u: number, v: number): number => {
        const pieces = (
          [
            [1, 0],
            [-1, 0],
          ] as [number, number][]
        ).flatMap((offset) => {
          const { points } = roadHalf(place(17, 3), offset, [
            [1, 0],
            [-1, 0],
          ]);

          return points
            .slice(1)
            .map((to, at): [readonly [number, number], [number, number]] =>
              offset[0] > 0 ? [points[at]!, to] : [to, points[at]!]
            );
        });
        const [[au, av], [bu, bv]] = pieces.reduce((nearest, piece) =>
          offLine(u, v, piece[0], piece[1]) <
          offLine(u, v, nearest[0], nearest[1])
            ? piece
            : nearest
        );

        return Math.sign((bu - au) * (v - av) - (bv - av) * (u - au));
      },
      rails = pointsColoured(rail, ROUTE_COLOURS.rail);

    expect(
      'a railroad across it: its two rails either side of its line as it bends, its gauge, 0.025, from it, each a ribbon 0.01 across; its sleepers along each half, out to near its end',
      [
        rails.length > 0,
        rails.every(
          ([u, , v]) => Math.abs(offRoad(u, v) - 0.025) <= 0.005 + 5e-4
        ),
        // Each half's rails, east of its middle and west, either side of it.
        [1, -1].every((half) =>
          [1, -1].every((side) =>
            rails.some(
              ([u, , v]) => (u - 17.5) * half > 0.05 && sideOf(u, v) === side
            )
          )
        ),
        // The last of the five along each half, 0.9 of the way to its end, half a square off.
        [1, -1].every((half) =>
          pointsColoured(rail, ROUTE_COLOURS.sleeper).some(
            ([u]) => (u - 17.5) * half > 0.4
          )
        ),
      ],
      [true, true, true, true]
    );
    expect(
      'a railroad across it: its ballast and rails on the deck, girders either side on the ballast’s edges, standing on its deck, facing out',
      [
        over(ROUTE_COLOURS.ballast).length > 0,
        Math.min(...over(ROUTE_COLOURS.ballast).map(([, y]) => y)) >=
          deck + LIFT.ballast - 1e-6,
        Math.min(...over(ROUTE_COLOURS.rail).map(([, y]) => y)) >=
          deck + LIFT.rail - 1e-6,
        pointsColoured(rail, BRIDGE_COLOURS.girder).length > 0,
        // Half the ballast's width, 0.05, either side of its line as it bends (the road's would, the same ways), and
        //  as thick as a wall: on its edges as a ribbon lays them, so a hair nearer its middle between its points.
        pointsColoured(rail, BRIDGE_COLOURS.girder).every(([u, , v]) => {
          const away = offRoad(u, v);

          return away >= 0.05 - 5e-4 && away <= 0.05 + BRIDGE.thick + 5e-4;
        }),
        // Their inner faces from just under the ballast's deck.
        over(BRIDGE_COLOURS.girder).some(
          ([, y]) => Math.abs(y - (deck + LIFT.ballast - BRIDGE.under)) < 1e-9
        ),
        facesColoured(rail, BRIDGE_COLOURS.girder).every(
          ({ facing }) => facing
        ),
        pointsColoured(rail, BRIDGE_COLOURS.stone).length,
      ],
      [true, true, true, true, true, true, true, 0]
    );
  }

  // A walled city with a river through it, slanting north-east, through where a round tower stands without it: none
  //  stands by it, and its walls across the water leave a gate for it, where without the river they come down to the
  //  land.
  {
    const way = [
        Math.cos(-0.375 * Math.PI),
        Math.sin(-0.375 * Math.PI),
      ] as const,
      river: RiverPath = {
        points: [
          [17.5 - way[0], 3.5 - way[1]],
          [17.5, 3.5],
          [17.5 + way[0], 3.5 + way[1]],
        ],
        widths: [RIVER_WIDTH, RIVER_WIDTH, RIVER_WIDTH],
        levels: [0.097, 0.097, 0.097],
      },
      height = cut(0.1, river),
      surface = surfaceOf(0.097),
      city = overlayFor(
        {
          ...square(['Road']),
          city: { id: 'City-R', name: 'R', growth: { size: 8 }, walled: true },
        } as unknown as Parameters<typeof overlayFor>[0],
        [neighbour([1, 0], ['Road']), neighbour([-1, 0], ['Road'])]
      )!,
      // Its points by the river's water, out in its walls' ring, north-east of the middle (its front, south-west, is
      //  open).
      byWater = (mesh: OverlayMesh, css: string, past: number) =>
        pointsColoured(mesh, css).filter(
          ([u, , v]) =>
            v < 3.5 &&
            offLine(u, v, river.points[0]!, river.points[2]!) < past &&
            Math.hypot(u - 17.5, v - 3.5) > WALLS.radius - WALLS.thickness
        ),
      towers = (mesh: OverlayMesh) =>
        byWater(mesh, FORTRESS_COLOURS.slate, RIVER_WIDTH + BRIDGE.past),
      walls = (mesh: OverlayMesh) =>
        byWater(mesh, FORTRESS_COLOURS.stone, RIVER_WIDTH),
      withRiver = laid(city, height, [river]),
      without = laid(city, height);

    // And one with the river east and west through it, as its streets go: no gate's tower stands by it, where without
    //  it they flank the gates.
    const across: RiverPath = {
        points: [
          [16.5, 3.5],
          [17.5, 3.5],
          [18.5, 3.5],
        ],
        widths: [RIVER_WIDTH, RIVER_WIDTH, RIVER_WIDTH],
        levels: [0.097, 0.097, 0.097],
      },
      // Its gates' towers' roofs by the river's water, out in its walls' ring.
      gateRoofs = (mesh: OverlayMesh) =>
        pointsColoured(mesh, FORTRESS_COLOURS.slate).filter(
          ([u, , v]) =>
            Math.abs(v - 3.5) < RIVER_WIDTH + BRIDGE.past &&
            Math.hypot(u - 17.5, v - 3.5) > WALLS.radius - WALLS.thickness
        );

    expect(
      'a walled city’s towers stand clear of a river, and its walls across the water leave a gate for it, where without it they come down to the land',
      [
        towers(withRiver).length,
        towers(without).length > 0,
        walls(withRiver).length > 0,
        Math.min(...walls(withRiver).map(([, y]) => y)) >=
          surface + WATER_GATE - 1e-6,
        Math.min(...walls(without).map(([, y]) => y)) < surface,
        gateRoofs(laid(city, cut(0.1, across), [across])).length,
        gateRoofs(laid(city, cut(0.1, across))).length > 0,
      ],
      [0, true, true, true, true, 0, true]
    );
  }

  // A fortress over it, with a road through it: its walls across the water leave a gate for it, where without the river
  //  they come down to the land; and an airbase's runway across it, on a deck, with concrete walls.
  {
    const river = northSouth(0.097),
      height = cut(0.1, river),
      surface = surfaceOf(0.097),
      fortress = eastWest(['Fortress', 'Road'], ['Road']),
      // The fortress's walls over the river's water, north and south, away from the road's bridge: every length of
      //  them over any of it.
      gates = (mesh: OverlayMesh) =>
        pointsColoured(mesh, FORTRESS_COLOURS.stone).filter(
          ([u, , v]) =>
            Math.abs(u - 17.5) < RIVER_WIDTH && Math.abs(v - 3.5) > 0.2
        ),
      // With a road through it the way the river runs, its gates there are the river's: their towers would stand in
      //  its water (#1438).
      along = overlayFor(square(['Fortress', 'Road']), [
        neighbour([0, 1], ['Road']),
        neighbour([0, -1], ['Road']),
      ])!,
      // The road alone, whose bridge's walls stand in the water, of the same stone.
      roadAlong = overlayFor(square(['Road']), [
        neighbour([0, 1], ['Road']),
        neighbour([0, -1], ['Road']),
      ])!,
      // Stone in the river's water, under its surface; and its gates' towers' roofs, by the river's line.
      drowned = (mesh: OverlayMesh) =>
        pointsColoured(mesh, FORTRESS_COLOURS.stone).filter(
          ([u, y]) => Math.abs(u - 17.5) < RIVER_WIDTH && y < surface - 1e-6
        ),
      roofsBy = (mesh: OverlayMesh) =>
        pointsColoured(mesh, FORTRESS_COLOURS.slate).filter(
          ([u]) => Math.abs(u - 17.5) < 0.15
        ),
      airbase = overlayFor(square(['Airbase']), [])!,
      runway = (mesh: OverlayMesh) =>
        pointsColoured(mesh, AIRBASE_COLOURS.tarmac).filter(
          ([u, , v]) =>
            Math.abs(u - 17.5) <= RIVER_WIDTH &&
            Math.abs(v - (3.5 + RUNWAY.south)) < RUNWAY.wide / 2
        ),
      withAirbase = laid(airbase, height, [river]),
      // With a road leaving it south, along the river and across the runway.
      roadAcross = overlayFor(square(['Airbase', 'Road']), [
        neighbour([0, 1], ['Road']),
      ])!,
      withRoad = laid(roadAcross, height, [river]),
      road = roadHalf(place(17, 3), [0, 1]).points,
      reach = 0.5 * RUNWAY.reach;

    expect(
      'a fortress’s walls across the water leave a gate for it, where without the river they come down to the land, and a road the river’s way has no gate’s tower in its water; an airbase’s runway and its markings across it on a deck, with concrete walls, open where a road crosses it, as the road’s are for it',
      [
        gates(laid(fortress, height, [river])).length > 0,
        Math.min(...gates(laid(fortress, height, [river])).map(([, y]) => y)) >=
          surface + WATER_GATE - 1e-6,
        Math.min(...gates(laid(fortress, height)).map(([, y]) => y)) < surface,
        // A road the river's way: no tower in its water, nor any stone of its own, only the road's bridge's; towers
        //  there without the river.
        [
          drowned(laid(along, height, [river])).length -
            drowned(laid(roadAlong, height, [river])).length,
          roofsBy(laid(along, height, [river])).length,
          roofsBy(laid(along, height)).length > 0,
          // And east and west, off the river, its gates' towers stand as they did.
          pointsColoured(
            laid(fortress, height, [river]),
            FORTRESS_COLOURS.slate
          ).length ===
            pointsColoured(laid(fortress, height), FORTRESS_COLOURS.slate)
              .length,
        ],
        runway(withAirbase).length > 0,
        Math.min(...runway(withAirbase).map(([, y]) => y)) >=
          surface + BRIDGE.clearance + LIFT.runway - 1e-6,
        pointsColoured(withAirbase, BRIDGE_COLOURS.concrete).length > 0,
        pointsColoured(laid(airbase, height), BRIDGE_COLOURS.concrete).length,
        // Its markings on the deck too.
        pointsColoured(withAirbase, AIRBASE_COLOURS.marking)
          .filter(([u]) => Math.abs(u - 17.5) <= RIVER_WIDTH)
          .every(
            ([, y]) => y >= surface + BRIDGE.clearance + LIFT.marking - 1e-9
          ),
        // A road across the runway: its walls open for the runway, and the runway's for it.
        pointsColoured(withRoad, BRIDGE_COLOURS.stone).length > 0,
        pointsColoured(withRoad, BRIDGE_COLOURS.stone).every(
          ([u, , v]) =>
            Math.abs(v - (3.5 + RUNWAY.south)) >= RUNWAY.wide / 2 - 1e-6 ||
            Math.abs(u - 17.5) >= reach
        ),
        pointsColoured(withRoad, BRIDGE_COLOURS.concrete).every(([u, , v]) =>
          road
            .slice(1)
            .every((to, at) => offLine(u, v, road[at]!, to) >= 0.035 - 5e-4)
        ),
      ],
      [
        true,
        true,
        true,
        [0, 0, true, true],
        true,
        true,
        true,
        0,
        true,
        true,
        true,
        true,
      ]
    );
  }

  // Where a river runs nearest a point: how far, and its width and level there, by where the point falls along the line
  //  between its ends, as its channel's cut takes them; its level falling along it.
  {
    const falling: RiverPath = {
      points: [
        [10, 5],
        [11, 5.2],
        [12, 5],
      ],
      widths: [RIVER_WIDTH, RIVER_WIDTH * 2, RIVER_WIDTH * 3],
      levels: [0.3, 0.2, 0.1],
    };

    expect(
      'where a river runs nearest a point: how far, and its width and level there by where it falls along it',
      [
        riverNear(falling, 10, 5),
        riverNear(falling, 11, 5.2),
        riverNear(falling, 11.5, 5.6).map((x) => Math.round(x * 1e9) / 1e9),
        riverNear(falling, 13, 5),
      ],
      [
        [0, RIVER_WIDTH, 0.3],
        [0, RIVER_WIDTH * 2, 0.2],
        [
          // Square to its second line, from (11, 5.2) to (12, 5).
          Math.round((0.5 / Math.hypot(1, 0.2)) * 1e9) / 1e9,
          Math.round(RIVER_WIDTH * 2.5 * 1e9) / 1e9,
          0.15,
        ],
        [1, RIVER_WIDTH * 3, 0.1],
      ]
    );
  }

  // An airbase on a river running east from its square's middle, under the runway's north half, its hangar north of
  //  it, so its apron crosses the water: the apron on the deck, with walls; the runway's walls only along its north
  //  edge, which is on the deck, and open where the apron meets it; none along its south edge, on dry land.
  {
    const east: RiverPath = {
        points: [
          [3.5, 3.5],
          [4, 3.5],
          [4.5, 3.5],
        ],
        widths: [RIVER_WIDTH, RIVER_WIDTH, RIVER_WIDTH],
        levels: [0.097, 0.097, 0.097],
      },
      into = soup(),
      rv = 3.5 + RUNWAY.south;

    layOverlay(
      overlayFor(square(['Airbase']), [])!,
      { ...place(3, 3, { height: cut(0.1, east) }), rivers: [east] },
      into
    );

    const mesh = { ...into, u: 0, v: 0 } as unknown as OverlayMesh,
      walls = pointsColoured(mesh, BRIDGE_COLOURS.concrete),
      apron = pointsColoured(mesh, AIRBASE_COLOURS.tarmac).filter(
        ([, , v]) => Math.abs(v - rv) > RUNWAY.wide / 2 + 1e-6
      ),
      over = apron.filter(
        ([u, , v]) => riverNear(east, u, v)[0] <= RIVER_WIDTH
      ),
      [left, right] = [
        Math.min(...apron.map(([u]) => u)),
        Math.max(...apron.map(([u]) => u)),
      ],
      north = rv - RUNWAY.wide / 2;

    expect(
      'an airbase on a river running along its runway, its apron across it: the apron on the deck, with walls; the runway’s walls along its edge on the deck, open for the apron, and none on its far edge, on dry land',
      [
        over.length > 0,
        over.every(
          ([, y]) =>
            y >= surfaceOf(0.097) + BRIDGE.clearance + LIFT.apron - 1e-9
        ),
        // The apron's walls, north of the runway, beside it.
        walls.some(
          ([u, , v]) =>
            v < north - 0.01 &&
            (Math.abs(u - left) <= BRIDGE.thick + 1e-6 ||
              Math.abs(u - right) <= BRIDGE.thick + 1e-6)
        ),
        walls.every(([, , v]) => v < rv),
        // No wall's top over the middle of the apron's mouth, where it meets the runway: a straight wall's one face.
        !coversAt(mesh, BRIDGE_COLOURS.concrete, [
          (left + right) / 2,
          north - BRIDGE.thick / 2,
        ]),
      ],
      [true, true, true, true, true]
    );
  }

  // A railroad just reaching a river's deck at the river's end: on so little of it that its girders would be shorter
  //  than any are drawn, none; a little nearer, girders.
  {
    const endingAt = (gap: number): RiverPath => ({
        points: [
          [17.5, 2.5],
          [17.5, 2.95 - gap / 2],
          [17.5, 3.45 - gap],
        ],
        widths: [RIVER_WIDTH, RIVER_WIDTH, RIVER_WIDTH],
        levels: [0.097, 0.097, 0.097],
      }),
      girders = (gap: number) =>
        pointsColoured(
          laid(eastWest(['Road', 'Railroad']), cut(0.1, endingAt(gap)), [
            endingAt(gap),
          ]),
          BRIDGE_COLOURS.girder
        ).length;

    expect(
      'a railroad just reaching a river’s deck has no girders, where they’d be shorter than any drawn; a little nearer, it has',
      [girders(0.142), girders(0.12) > 0],
      [0, true]
    );
  }

  // A railroad along a river through an airbase's runway: its girders open where the runway crosses it.
  {
    const river = northSouth(0.097),
      railAcross = laid(
        overlayFor(square(['Airbase', 'Road', 'Railroad']), [
          neighbour([0, 1], ['Road', 'Railroad']),
        ])!,
        cut(0.1, river),
        [river]
      ),
      rv = 3.5 + RUNWAY.south;

    expect(
      'a railroad along a river through an airbase’s runway: girders, open where the runway crosses',
      [
        pointsColoured(railAcross, BRIDGE_COLOURS.girder).length > 0,
        [1, -1].some((side) =>
          coversAt(railAcross, BRIDGE_COLOURS.girder, [
            17.5 + side * (0.05 + BRIDGE.thick / 2),
            rv,
          ])
        ),
      ],
      [true, false]
    );
  }

  // A road along a river running east across the square, under an airbase's apron: the road's walls open for the
  //  apron, and the apron's for the road. A neighbour's river reaching across, as one linking the square to the next
  //  has the road keep to its bank (`bankEnd`).
  {
    const east: RiverPath = {
        points: [
          [18, 2.5],
          [18.75, 2.5],
          [19.5, 2.5],
        ],
        widths: [RIVER_WIDTH, RIVER_WIDTH, RIVER_WIDTH],
        levels: [0.097, 0.097, 0.097],
      },
      into = soup(),
      rv = 2.5 + RUNWAY.south,
      at = place(18, 2, { height: cut(0.1, east) });

    layOverlay(
      overlayFor(square(['Airbase', 'Road']), [neighbour([1, 0], ['Road'])])!,
      { ...at, rivers: [east] },
      into
    );

    const mesh = { ...into, u: 0, v: 0 } as unknown as OverlayMesh,
      apron = pointsColoured(mesh, AIRBASE_COLOURS.tarmac).filter(
        ([, , v]) => v < rv - RUNWAY.wide / 2 - 1e-6
      ),
      [left, right] = [
        Math.min(...apron.map(([u]) => u)),
        Math.max(...apron.map(([u]) => u)),
      ],
      road = roadHalf(at, [1, 0]).points,
      // How far down the road's middle is at `u`, along its line there.
      roadAt = (u: number): number => {
        const at = road.findIndex(([pu], index) =>
            index > 0 ? pu >= u && road[index - 1]![0] <= u : false
          ),
          [au, av] = road[at - 1]!,
          [bu, bv] = road[at]!;

        return av + ((bv - av) * (u - au)) / (bu - au);
      },
      middle = (left + right) / 2;

    expect(
      'a road along a river under an airbase’s apron: walls on both, the road’s open for the apron, and the apron’s for the road',
      [
        apron.length > 0,
        pointsColoured(mesh, BRIDGE_COLOURS.stone).length > 0,
        [1, -1].some((side) =>
          coversAt(mesh, BRIDGE_COLOURS.stone, [
            middle,
            roadAt(middle) + side * (0.035 + BRIDGE.thick / 2),
          ])
        ),
        [left - BRIDGE.thick / 2, right + BRIDGE.thick / 2].some((u) =>
          coversAt(mesh, BRIDGE_COLOURS.concrete, [u, roadAt(u)])
        ),
      ],
      [true, true, false, false]
    );
  }

  // A road on its own, a disc at the square's middle, on an airbase by a river running along its runway: the runway's
  //  walls open where the disc is.
  {
    const east: RiverPath = {
        points: [
          [3.5, 3.5],
          [4, 3.5],
          [4.5, 3.5],
        ],
        widths: [RIVER_WIDTH, RIVER_WIDTH, RIVER_WIDTH],
        levels: [0.097, 0.097, 0.097],
      },
      into = soup();

    layOverlay(
      overlayFor(square(['Airbase', 'Road']), [])!,
      { ...place(3, 3, { height: cut(0.1, east) }), rivers: [east] },
      into
    );

    const mesh = { ...into, u: 0, v: 0 } as unknown as OverlayMesh;

    expect(
      'a road on its own on an airbase by a river along its runway: the runway’s walls open where its disc is',
      [
        pointsColoured(mesh, BRIDGE_COLOURS.concrete).length > 0,
        coversAt(mesh, BRIDGE_COLOURS.concrete, [
          3.5,
          3.5 + RUNWAY.south - RUNWAY.wide / 2 - BRIDGE.thick / 2,
        ]),
      ],
      [true, false]
    );
  }

  // An airbase on a river running west to east across its square's middle, its runway's north half over the deck: with
  //  a road through it from north to south, the road's walls open where the runway crosses them; with a railroad on its
  //  own, no wall stands on its ballast.
  {
    const across: RiverPath = {
        points: [
          [2.5, 3.5],
          [3, 3.5],
          [3.5, 3.5],
          [4, 3.5],
          [4.5, 3.5],
        ],
        widths: [
          RIVER_WIDTH,
          RIVER_WIDTH,
          RIVER_WIDTH,
          RIVER_WIDTH,
          RIVER_WIDTH,
        ],
        levels: [0.097, 0.097, 0.097, 0.097, 0.097],
      },
      laidOn = (overlay: SquareOverlay): OverlayMesh => {
        const into = soup();

        layOverlay(
          overlay,
          { ...place(3, 3, { height: cut(0.1, across) }), rivers: [across] },
          into
        );

        return { ...into, u: 0, v: 0 } as unknown as OverlayMesh;
      },
      through = laidOn(
        overlayFor(square(['Airbase', 'Road']), [
          neighbour([0, -1], ['Road']),
          neighbour([0, 1], ['Road']),
        ])!
      ),
      lone = laidOn(overlayFor(square(['Airbase', 'Road', 'Railroad']), [])!),
      // Points every 0.002 along a line across the square, at `v`, from `from` to `to`.
      line = (from: number, to: number, v: number): [number, number][] =>
        Array.from(
          { length: Math.round((to - from) / 0.002) + 1 },
          (_, at): [number, number] => [from + at * 0.002, v]
        ),
      runway = [3.57, 3.6].flatMap((v) => line(3.4, 3.6, v)),
      ballast = [3.47, 3.5, 3.53].flatMap((v) => line(3.38, 3.62, v));

    expect(
      'an airbase on a river across its square: a road through it north to south on a bridge, its walls open where the runway crosses them; a railroad on its own, no wall on its ballast',
      [
        pointsColoured(through, BRIDGE_COLOURS.stone).length > 0,
        runway.some((at) => coversAt(through, BRIDGE_COLOURS.stone, at)),
        pointsColoured(lone, ROUTE_COLOURS.ballast).length > 0,
        pointsColoured(lone, BRIDGE_COLOURS.concrete).length > 0,
        ballast.some(
          (at) =>
            coversAt(lone, BRIDGE_COLOURS.concrete, at) ||
            coversAt(lone, BRIDGE_COLOURS.girder, at)
        ),
      ],
      [true, false, true, true, false]
    );
  }

  // A city on a river through its square's middle: its plaza on the deck, as the roads and streets that come into it are.
  {
    const river = northSouth(0.097),
      city = overlayFor(
        {
          ...square(['Road']),
          city: { id: 'City-Deck', name: 'Deck', growth: { size: 4 } },
        } as unknown as Parameters<typeof overlayFor>[0],
        []
      )!,
      middle = pointsColoured(
        laid(city, cut(0.1, river), [river]),
        ROUTE_COLOURS.street
      ).filter(([u, , v]) => Math.hypot(u - 17.5, v - 3.5) < 1e-6);

    expect(
      'a city on a river: its plaza’s middle on the deck, its clearance over the water',
      [
        middle.length > 0,
        middle.every(
          ([, y]) => y >= surfaceOf(0.097) + BRIDGE.clearance + LIFT.road - 1e-9
        ),
      ],
      [true, true]
    );
  }

  // A city's marketplace with a river running across its site, from north to south through its middle: its paving on
  //  the deck there, its stalls standing on it, each counter's top clear of the paving where it stands.
  {
    const city = overlayFor(
        {
          ...square([]),
          city: {
            id: 'City-Market',
            name: 'Market',
            growth: { size: 8 },
            improvements: [{ _: 'Marketplace' }],
          },
        } as unknown as Parameters<typeof overlayFor>[0],
        []
      )!,
      at = place(17, 3),
      site = sprawl(at, city.city!, [
        at.centre[0],
        at.centre[1] + IN_FRONT_OF_CITY,
      ]).sites!.Marketplace!,
      level = 0.097,
      river: RiverPath = {
        points: [
          [site.at[0], 2.5],
          [site.at[0], 3.5],
          [site.at[0], 4.5],
        ],
        widths: [RIVER_WIDTH, RIVER_WIDTH, RIVER_WIDTH],
        levels: [level, level, level],
      },
      land = cut(0.1, river),
      // A bridge's deck over it, as high as `BRIDGE` has it, or none.
      deckOf = (pu: number, pv: number) => {
        const [distance, width] = riverNear(river, pu, pv),
          out = Math.max(0, distance - width - BRIDGE.past);

        return out <= BRIDGE.reach
          ? surfaceOf(level) + BRIDGE.clearance - BRIDGE.slope * out
          : -Infinity;
      },
      mesh = laid(city, land, [river]),
      points = pointsOf(mesh).map(([pu, py, pv], index) => ({
        at: [pu, pv] as [number, number],
        y: py,
        colour: [
          mesh.colours[index * 3]!,
          mesh.colours[index * 3 + 1]!,
          mesh.colours[index * 3 + 2]!,
        ],
      }));

    expect(
      'a marketplace with a river across it: its stalls standing on the paving on the deck, each counter clear of it',
      [
        deckOf(...site.at) > land(...site.at),
        stallsStand(
          site,
          points,
          (pu, pv) => Math.max(land(pu, pv), deckOf(pu, pv)),
          UNDATED.storey
        ),
      ],
      [true, true]
    );
  }

  // A fortress with a road and a railroad through it at angles where a way's share across a wall rounds to a hair over
  //  one: no point laid that isn't a number, with a river or without.
  {
    const river = northSouth(0.097),
      fortress: SquareOverlay = {
        ...overlayFor(square(['Fortress', 'Road', 'Railroad']), [])!,
        road: {
          joins: [
            [1, 0],
            [-1, 0],
            [-1, -1],
          ],
          alone: false,
        },
        railroad: {
          joins: [
            [0, -1],
            [1, 0],
          ],
          alone: false,
        },
      },
      finite = (mesh: OverlayMesh) =>
        Array.from(mesh.positions).every(Number.isFinite) &&
        Array.from(mesh.normals).every(Number.isFinite);

    expect(
      'a fortress with a road and a railroad through it: every point and normal a number, with a river or without',
      [
        finite(laid(fortress, () => 0.1)),
        finite(laid(fortress, cut(0.1, river), [river])),
      ],
      [true, true]
    );
  }

  // A river further off than any deck reaches changes nothing.
  {
    const far: RiverPath = {
        points: [
          [17.5, 6.5],
          [18.5, 6.5],
        ],
        widths: [RIVER_WIDTH, RIVER_WIDTH],
        levels: [0.097, 0.097],
      },
      road = eastWest(['Road', 'Railroad']),
      key = (mesh: OverlayMesh) =>
        JSON.stringify([
          Array.from(mesh.positions),
          Array.from(mesh.normals),
          Array.from(mesh.colours),
        ]);

    expect(
      'a river further off than any bridge reaches changes nothing laid',
      key(laid(road, () => 0.1, [far])) === key(laid(road, () => 0.1)),
      true
    );
  }
}

// Through the land, on every grid: a world with rivers across it and along it, roads and railroads every way over them,
//  and a city where two rivers meet. Wherever two squares' roads, railroads or a city's streets meet, at the edge
//  between them or across the world's seam, their decks are at one height, on a bridge or not; and some are on
//  bridges, with walls.
shared(1, ['square', 'hex-odd-r', 'staggered-iso'] as const).forEach(
  (topologyId) => {
    const width = 20,
      height = 16,
      { tiles, land, laid, stage } = landOf(
        topologyId,
        width,
        height,
        (x, y) => ({
          terrain:
            x === 10 || y === 8 || (x === 0 && y > 4 && y < 12)
              ? 'River'
              : 'Grassland',
          improvements:
            (x > 5 && x < 15 && y > 3 && y < 13) || x === 19 || x === 0
              ? y > 8
                ? ['Road', 'Railroad']
                : ['Road']
              : [],
        })
      ),
      { u: periodU } = land.layout.period(),
      // Roads', railroads' and streets' points' heights, by where they are on the ground, round the world's copies, as
      //  their decks: less each's lift.
      heights = new Map<string, Set<number>>(),
      kinds: [css: string, group: string, lift: number][] = [
        [ROUTE_COLOURS.road, 'deck', LIFT.road],
        [ROUTE_COLOURS.street, 'deck', LIFT.road],
        [ROUTE_COLOURS.ballast, 'deck', LIFT.ballast],
        [ROUTE_COLOURS.rail, 'deck', LIFT.rail],
      ],
      walls = { count: 0 },
      streets = { count: 0 };

    tiles[8 * width + 10]!.city = {
      id: 'City-Bridges',
      name: 'Bridges',
      growth: { size: 8 },
    } as never;
    land.queueAll(0, 0);
    land.build(stage, null);

    laid.forEach((mesh) => {
      if (mesh === null) {
        return;
      }

      const points = pointsOf(mesh);

      kinds.forEach(([css, group, lift]) => {
        const { r, g, b } = new Color(css);

        points.forEach(([u, y, v], at) => {
          const c = mesh.colours;

          if (
            Math.abs(c[at * 3]! - r) < 1e-4 &&
            Math.abs(c[at * 3 + 1]! - g) < 1e-4 &&
            Math.abs(c[at * 3 + 2]! - b) < 1e-4
          ) {
            // To a hundred-thousandth: two squares' points at one place differ by a 32-bit rounding, but points laid
            //  as near as 0.00004 apart, where a cell's cut along the land's, are two.
            const key = `${group}:${(
              ((u % periodU!) + periodU!) %
              periodU!
            ).toFixed(5)},${v.toFixed(5)}`;

            heights.set(key, (heights.get(key) ?? new Set()).add(y - lift));
          }
        });
      });

      walls.count += pointsColoured(mesh, BRIDGE_COLOURS.stone).length;
      streets.count += pointsColoured(mesh, ROUTE_COLOURS.street).length;
    });

    const mismatched = [...heights].filter(
        ([, ys]) => Math.max(...ys) - Math.min(...ys) > 2e-6
      ),
      // How many points are over the land by more than the float's rounding: on a deck.
      raised = [...heights].filter(([key, ys]) => {
        const [u, v] = key.split(':')[1]!.split(',').map(Number);

        return (
          key.startsWith('deck') &&
          Math.min(...ys) > land.heightAt(u!, v!) + 1e-3
        );
      }).length;

    expect(
      `${topologyId}: where two squares’ roads, railroads and a city’s streets meet, over rivers or not, across the seam too, their decks are at one height; some on bridges, with walls`,
      [
        mismatched.slice(0, 3).map(([key]) => key),
        raised > 0,
        walls.count > 0,
        streets.count > 0,
      ],
      [[], true, true, true]
    );
  }
);

// The rubble of a city destroyed on a square (`SquareOverlay#rubble`), as it breaks down: laid out as a small town, its
//  streets out to the roads coming in; nothing grows there, no fields, and no city's houses beside it spread onto it.
//  A square with nothing else on it is laid for it. None at sea or where a Wonder stands. Drawn, it stands lower and
//  has fewer lots as it goes, from fresh (`broken` 0) to all but gone; how far is kept between 0 and 1.
if (share(1)) {
  const ruinOn = (
      broken: number,
      {
        terrain = 'Grassland',
        improvements = [] as string[],
        neighbours = [] as OverlayNeighbour[],
      } = {}
    ) =>
      overlayFor(
        {
          ...square(improvements, { terrain }),
          x: 17,
          y: 3,
          rubble: { player: null, broken },
        } as unknown as Parameters<typeof overlayFor>[0],
        neighbours
      ),
    spreading: OverlayNeighbour = {
      offset: [-1, 0],
      tile: {
        improvements: [],
        city: { id: 'City-Spread', name: 'Spread', growth: { size: 12 } },
      } as unknown as OverlayNeighbour['tile'],
    },
    fresh = ruinOn(0, {
      improvements: ['Road', 'Irrigation'],
      neighbours: [neighbour([0, -1], ['Road']), spreading],
    });

  expect(
    'rubble: a small town’s plan, its streets out to the road coming in where its own road was; nothing grows, no fields, no houses spread onto it; a square with only rubble is laid for it; none at sea or under a Wonder; how far it’s gone kept between 0 and 1',
    [
      fresh?.rubble?.tier,
      fresh?.rubble?.ways,
      fresh?.rubble?.broken,
      fresh?.vegetation,
      fresh?.irrigation,
      fresh?.suburbs,
      ruinOn(0.5, { terrain: 'River' }) !== null,
      ruinOn(0.5, { terrain: 'Ocean' })?.rubble,
      overlayFor(
        {
          ...square([], { terrain: 'Grassland' }),
          rubble: { player: null, broken: 0 },
        } as unknown as Parameters<typeof overlayFor>[0],
        [],
        { name: 'Pyramids', kind: 'Pyramids' } as unknown as Parameters<
          typeof overlayFor
        >[2]
      )?.rubble,
      [ruinOn(-1)?.rubble?.broken, ruinOn(3)?.rubble?.broken],
    ],
    [
      tierFor(RUBBLE_SIZE),
      [[0, -1]],
      0,
      false,
      null,
      [],
      true,
      undefined,
      undefined,
      [0, 1],
    ]
  );

  // Its neighbours': their fields and woods stop at its edge, as at a city's, though its square's still irrigated or
  //  wooded.
  const ruinBeside = (improvements: string[], terrain: string) => ({
      offset: [1, 0] as [number, number],
      tile: {
        improvements: named(...improvements),
        terrain: { _: terrain, features: [] },
        rubble: { player: null, broken: 0.3 },
      } as unknown as OverlayNeighbour['tile'],
    }),
    field = overlayFor(square(['Irrigation'], { terrain: 'Grassland' }), [
      ruinBeside(['Irrigation'], 'Grassland'),
      neighbour([-1, 0], ['Irrigation']),
    ]),
    wood = overlayFor(square([], { terrain: 'Forest' }), [
      ruinBeside([], 'Forest'),
    ]);

  expect(
    'rubble beside: a neighbour’s fields and woods stop at its edge',
    [field?.fields, field?.alike, wood?.woods],
    [[[-1, 0]], [], []]
  );

  // How high it stands over the land, and how much there is of it.
  const drawn = (broken: number) => {
      const mesh = overlayMesh(16, 0, [
          { overlay: ruinOn(broken)!, place: place(17, 3) },
        ]),
        points = pointsOf(mesh);

      return {
        points: points.length,
        top: Math.max(...points.map(([u, y]) => y - heightAt(u))),
        soot: hasColour(mesh, RUBBLE_COLOURS.soot),
        moss: hasColour(mesh, RUBBLE_COLOURS.moss),
        normals: unitNormals(mesh),
      };
    },
    [young, half, old] = [0, 0.5, 0.9].map(drawn);

  expect(
    'rubble drawn: as it breaks down, lower and less of it; sooty while it’s fresh, mossy at the last; its normals of length one',
    [
      young!.points > half!.points && half!.points > old!.points,
      young!.top > half!.top && half!.top > old!.top,
      [young!.soot, old!.soot],
      [young!.moss, old!.moss],
      old!.points > 0,
      young!.normals,
    ],
    [true, true, [true, false], [false, true], true, true]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL overlay${part === null ? '' : ` ${part}/${SHARES}`}: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(
  `PASS overlay${
    part === null ? '' : ` ${part}/${SHARES}`
  } (${checks} checks)\n`
);

// The cut ends of a stack of logs on flat land: how many triangles there are in their pale, and how many face in
//  toward the stack's middle rather than out along its logs.
function laidLogs(): { ends: number; inward: number } {
  const mesh = overlayMesh(16, 0, [
      {
        overlay: overlayFor(
          square([], { terrain: 'River', features: ['Shield'] }),
          []
        )!,
        place: place(17, 3, { height: () => 0.1 }),
      },
    ]),
    pale = new Color(specialTable['Shield']!.detail!),
    points = pointsOf(mesh),
    middle = points
      .reduce((sum, [u, , v]) => [sum[0] + u, sum[1] + v] as [number, number], [
        0, 0,
      ] as [number, number])
      .map((sum) => sum / points.length);
  let ends = 0,
    inward = 0;

  for (let at = 0; at < points.length; at += 3) {
    const c = mesh.colours,
      isPale =
        Math.abs(c[at * 3]! - pale.r) +
          Math.abs(c[at * 3 + 1]! - pale.g) +
          Math.abs(c[at * 3 + 2]! - pale.b) <
        1e-5;

    if (!isPale) {
      continue;
    }

    ends++;

    const [au, , av] = points[at]!,
      [bu, , bv] = points[at + 1]!,
      [cu, , cv] = points[at + 2]!,
      centroid = [(au + bu + cu) / 3, (av + bv + cv) / 3],
      normal = [mesh.normals[at * 3]!, mesh.normals[at * 3 + 2]!];

    if (
      normal[0]! * (centroid[0]! - middle[0]!) +
        normal[1]! * (centroid[1]! - middle[1]!) <
      0
    ) {
      inward++;
    }
  }

  return { ends, inward };
}
