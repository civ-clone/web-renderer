// Borders (#1975): who holds each square, read from the cities that claim land (`City.territory`, `Territories`), and
//  the borders the 2D map (`Borders`) and the 3D map (`borders.ts`) draw from it, where one player's land meets
//  another's or no one's, on the square, isometric and hexagonal grids. A game without territory has no owners, and
//  nothing is drawn or shown.

// Must stay first: it gives the layers a `document` and a canvas to draw with.
import { Call, fakeCanvas } from './lib/fakeCanvas';
import './lib/grids';
import './lib/artPacks';

import Borders, {
  borderShapes,
  fadeSteps,
} from '@civ-clone/ui-map/components/Map/Borders';
import { Ground } from '@civ-clone/ui-map-3d/terrain/ribbons';
import {
  CORNER_RADIUS,
  CORNER_STEPS,
  TERRITORY_FADE,
  TERRITORY_FILL_OPACITY,
  fadeAt,
  Territories,
  sideFacing,
  squareHolder,
} from '@civ-clone/ui-map/lib/territory';
import { Tile } from '@civ-clone/ui-protocol/types';
import World from '@civ-clone/ui-client/lib/World';
import { BORDER, borderOf, mergedBorders } from '@civ-clone/ui-map-3d/borders';
import { bandOf } from '@civ-clone/ui-map-3d/highlight';
import groundLayoutFor from '@civ-clone/ui-map-3d/layouts';
import { mapTileset } from '@civ-clone/ui-assets/lib/tilesets';
import projectionFor from '@civ-clone/ui-map/lib/projectionFor';

const failures: string[] = [],
  errors: string[] = [];
let checks = 0;

console.error = (...args: unknown[]) =>
  errors.push(
    args.map((arg) => String((arg as Error)?.stack ?? arg)).join(' ')
  );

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

type Grid = 'square' | 'staggered-iso' | 'hex-odd-r';

const grids: Grid[] = ['square', 'staggered-iso', 'hex-odd-r'];

const player = (id: string, colour: string) => ({
    id,
    civilization: { attributes: [{ name: 'colors', value: [colour, '#000'] }] },
  }),
  red = player('Player-1', '#ff0000'),
  blue = player('Player-2', '#0000ff');

// A world of grassland `width` by `height` on `grid`, every square seen.
const worldOf = (grid: Grid, width = 8, height = 8) => {
  const tiles: Tile[] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      tiles.push({
        id: `Tile-${x}-${y}`,
        x,
        y,
        city: null,
        goodyHut: null,
        improvements: [],
        isCoast: false,
        isLand: true,
        isWater: false,
        terrain: { _: 'Grassland', features: [] },
        units: [],
        workedBy: null,
        yields: [],
      } as unknown as Tile);
    }
  }

  const world = new World({
    width,
    height,
    tiles,
    topologyId: grid,
  } as any);

  return {
    world,
    at: (x: number, y: number) => world.get(x, y),
    found: (x: number, y: number, owner: any, territory?: [number, number][]) =>
      Object.assign(world.get(x, y), {
        city: {
          id: `City-${x}-${y}`,
          name: `${x},${y}`,
          player: owner,
          ...(territory === undefined
            ? {}
            : { territory: territory.map(([x, y]) => ({ x, y })) }),
        },
      }),
  };
};

const keys = (squares: { x: number; y: number }[]): string[] =>
  squares.map(({ x, y }) => `${x},${y}`).sort();

// No territory: a city with none, and nothing claimed, so no owner, no border, and nothing changed.
{
  const { world, found } = worldOf('square');

  found(2, 2, red);

  const territories = new Territories(world);

  expect(
    'without territory: no owners, no borders, nothing changed',
    [
      keys(territories.update([{ x: 2, y: 2 }])),
      territories.any(),
      territories.ownerOf(2, 2),
      territories.borders(2, 2),
    ],
    [[], false, null, []]
  );
}

// Who holds a square, for its tooltip (#1992): the city whose territory takes it in, across a wrapping edge too; none
//  where no city claims it, or in a game without territory.
{
  const { world, found } = worldOf('square');

  found(2, 2, red, [
    [2, 2],
    [3, 2],
  ]);
  found(6, 2, blue, [
    [6, 2],
    [7, 2],
  ]);

  expect(
    'the holder of a square',
    [
      squareHolder(world, 3, 2)?.id,
      squareHolder(world, 7, 2)?.id,
      squareHolder(world, 7 + 8, 2)?.id,
      squareHolder(world, 4, 2),
    ],
    ['City-2-2', 'City-6-2', 'City-6-2', null]
  );

  const { world: plain, found: settle } = worldOf('square');

  settle(2, 2, red);

  expect('no holder without territory', squareHolder(plain, 2, 2), null);
}

// Who a tile itself says holds it (`Tile.holder`): a rival's borders are drawn with their city not known, what it says
//  comes before what a city last seen claims, and a tile that says nothing is read from the cities as ever.
{
  const { world, at, found } = worldOf('square'),
    hold = (x: number, y: number, holder: unknown) =>
      Object.assign(at(x, y), { holder });

  hold(4, 4, blue);
  hold(5, 4, blue);

  const territories = new Territories(world),
    first = keys(territories.update([])),
    unknownCity = [
      territories.any(),
      territories.ownerOf(4, 4)?.id,
      territories.borders(4, 4),
      territories.holderOf(4, 4),
      squareHolder(world, 4, 4),
      keys(territories.owned()),
    ];

  expect(
    "a rival's borders are drawn from their tiles, with no city known",
    [first, unknownCity],
    [
      ['4,4', '5,4'],
      [
        true,
        'Player-2',
        world
          .topology()
          .edgeDirections()
          .filter((way) => way !== 'e'),
        null,
        null,
        ['4,4', '5,4'],
      ],
    ]
  );

  // Grown by a tile, and given up, as each is sent again; the same holder sent again changes nothing.
  hold(6, 4, blue);
  hold(5, 4, { ...blue });

  const grown = keys(
    territories.update([
      { x: 5, y: 4 },
      { x: 6, y: 4 },
    ])
  );

  hold(6, 4, null);

  expect(
    'a tile taken, then given up, is what changed',
    [grown, keys(territories.update([{ x: 6, y: 4 }]))],
    [['6,4'], ['6,4']]
  );

  // The city found: it's the holder's. One of another player's that last claimed the tile isn't.
  found(3, 4, red, [
    [3, 4],
    [4, 4],
  ]);
  hold(3, 4, red);
  territories.update([{ x: 3, y: 4 }]);

  const stale = [territories.ownerOf(4, 4)?.id, territories.holderOf(4, 4)];

  found(5, 4, blue, [
    [5, 4],
    [4, 4],
  ]);
  territories.update([{ x: 5, y: 4 }]);

  expect(
    "the tile's own word comes before a city's, and the city holding it is its holder's",
    [stale, territories.holderOf(4, 4), territories.holderOf(3, 4)],
    [['Player-2', null], { x: 5, y: 4 }, { x: 3, y: 4 }]
  );

  // All given up: nothing's held.
  const { world: none, at: where } = worldOf('square'),
    empty = new Territories(none);

  Object.assign(where(1, 1), { holder: blue });
  empty.update([]);
  Object.assign(where(1, 1), { holder: null });
  empty.update([{ x: 1, y: 1 }]);
  expect('with the last tile given up, no tile is held', empty.any(), false);
}

// Two players side by side on each grid: red's city at 2,2 holds it and the square east of it, blue's the square east
//  of that. A border runs along every edge of red's land but the one between its two squares, and on blue's square
//  along every edge; none on a square no one holds.
grids.forEach((grid) => {
  const { world, found } = worldOf(grid),
    topology = world.topology(),
    east = grid === 'staggered-iso' ? 'se' : 'e',
    [ex, ey] = topology.neighbour(2, 2, east as any)!,
    [fx, fy] = topology.neighbour(ex, ey, east as any)!,
    edges = topology.edgeDirections(),
    back = (from: [number, number], to: [number, number]) =>
      edges.find((way) => {
        const there = topology.neighbour(from[0], from[1], way);

        return there?.[0] === to[0] && there?.[1] === to[1];
      });

  found(2, 2, red, [
    [2, 2],
    [ex, ey],
  ]);
  found(fx, fy, blue, [[fx, fy]]);

  const territories = new Territories(world),
    changed = territories.update([]);

  expect(
    `${grid}: the squares claimed are those changed, once the world is first read`,
    keys(changed),
    keys([
      { x: 2, y: 2 },
      { x: ex, y: ey },
      { x: fx, y: fy },
    ])
  );

  expect(
    `${grid}: red's land bordered but between its own squares, blue's all round (against red too), none on a square no one holds`,
    [
      territories.borders(2, 2),
      territories.borders(ex, ey),
      territories.borders(fx, fy),
      territories.borders(0, 0),
      territories.ownerOf(ex, ey)?.id,
      territories.ownerOf(fx, fy)?.id,
    ],
    [
      edges.filter((way) => way !== east),
      edges.filter((way) => way !== back([ex, ey], [2, 2])),
      edges,
      [],
      'Player-1',
      'Player-2',
    ]
  );
});

// A claim that changes: grown, taken by another player, destroyed; and one square claimed by two cities (a rival's as
//  last seen, and another's now), held by the same one of them however the claims came, and by the other once that
//  claim's gone.
{
  const { world, at, found } = worldOf('square'),
    territories = new Territories(world);

  found(1, 1, red, [
    [1, 1],
    [2, 1],
  ]);
  territories.update([]);

  (at(1, 1).city as any).territory.push({ x: 1, y: 2 });

  const grown = keys(territories.update([{ x: 1, y: 1 }])),
    grownBorders = territories.borders(1, 1);

  (at(1, 1).city as any).player = blue;

  const taken = keys(territories.update([{ x: 1, y: 1 }])),
    takenOwner = territories.ownerOf(2, 1)?.id;

  found(3, 1, red, [
    [3, 1],
    [2, 1],
  ]);
  territories.update([{ x: 3, y: 1 }]);

  const fresh = new Territories(world);

  fresh.update([]);

  const contested = [territories.ownerOf(2, 1)?.id, fresh.ownerOf(2, 1)?.id];

  at(1, 1).city = null;

  const conceded = [
    keys(territories.update([{ x: 1, y: 1 }])),
    territories.ownerOf(2, 1)?.id,
  ];

  at(3, 1).city = null;

  const destroyed = keys(territories.update([{ x: 3, y: 1 }]));

  expect(
    'a claim grown changes only its new square; taken, every square it holds changes hands; a square claimed twice is the same city’s whichever claim came first, and the other’s once that’s gone; destroyed, it holds nothing',
    [
      grown,
      grownBorders,
      taken,
      takenOwner,
      contested,
      conceded,
      destroyed,
      territories.any(),
    ],
    [
      ['1,2'],
      ['n', 'w'],
      ['1,1', '1,2', '2,1'],
      'Player-2',
      ['Player-2', 'Player-2'],
      [['1,1', '1,2', '2,1'], 'Player-1'],
      ['2,1', '3,1'],
      false,
    ]
  );
}

// The side of a square's shape that faces each edge's neighbour is the side they share, on every grid, on the 2D map
//  (its projection's outline, or its box) and on the 3D map (its layout's outline): its middle is where the
//  neighbour's side facing back has its own, on rows of either parity.
grids.forEach((grid) => {
  const { world } = worldOf(grid),
    topology = world.topology(),
    tileset = mapTileset(grid),
    projection = projectionFor(
      tileset,
      world,
      { width: tileset.tile.width * 2, height: tileset.tile.height * 2 },
      true
    ),
    { width, height } = projection.footprint(),
    outline = (projection.outline?.() ?? [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) as [number, number][],
    // The middle of the side of x, y's shape that faces u, v, in world px.
    middle2D = (x: number, y: number, u: number, v: number) => {
      const [px, py] = projection.tileToPixel(x, y),
        [qx, qy] = projection.tileToPixel(u, v),
        corners = outline.map(([fx, fy]): [number, number] => [
          px + fx * width,
          py + fy * height,
        ]),
        side = sideFacing(
          corners,
          [px + width / 2, py + height / 2],
          [qx + width / 2, qy + height / 2]
        ),
        [ax, ay] = corners[side]!,
        [bx, by] = corners[(side + 1) % corners.length]!;

      return [(ax + bx) / 2, (ay + by) / 2];
    },
    layout = groundLayoutFor({
      width: world.width(),
      height: world.height(),
      topologyId: grid,
      wrapsY: false,
    }),
    middle3D = (x: number, y: number, u: number, v: number) => {
      const corners = layout.outline(x, y),
        side = sideFacing(corners, layout.centre(x, y), layout.centre(u, v)),
        [ax, ay] = corners[side]!,
        [bx, by] = corners[(side + 1) % corners.length]!;

      return [(ax + bx) / 2, (ay + by) / 2];
    },
    apart = (a: number[], b: number[]) =>
      Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!),
    mismatched: string[] = [];

  [
    [3, 2],
    [3, 3],
  ].forEach(([x, y]) =>
    topology.edgeDirections().forEach((way) => {
      const [dx, dy] = topology.offset(way, x!, y!),
        [u, v] = [x! + dx, y! + dy];

      if (
        apart(middle2D(x!, y!, u, v), middle2D(u, v, x!, y!)) > 0.01 ||
        apart(middle3D(x!, y!, u, v), middle3D(u, v, x!, y!)) > 1e-6
      ) {
        mismatched.push(`${x},${y} ${way}`);
      }
    })
  );

  expect(
    `${grid}: each edge's side is the one shared with the neighbour that way, on both maps`,
    mismatched,
    []
  );
});

// The 2D layer: hidden and drawing nothing without territory, even when updated; with it, shown, drawing in the
//  owner's colour (a strip on the square grid's boxes, a polygon on the others' shapes); and a claim that changes
//  redraws the squares changed, those across an edge from them, and those given, and no others.
grids.forEach((grid) => {
  const { world, at, found } = worldOf(grid),
    { calls, canvas } = fakeCanvas(0, 0),
    context = canvas.getContext('2d') as any,
    drawn: string[] = [];

  Object.defineProperty(context, 'fillStyle', {
    set: (value: string) => void calls.push(['fillStyle', value]),
  });

  class Probe extends Borders {
    protected override drawTile(
      tile: Tile,
      offsetX: number,
      offsetY: number
    ): void {
      drawn.push(`${tile.x},${tile.y}`);
      super.drawTile(tile, offsetX, offsetY);
    }
  }

  const layer = new Probe(world, 2, mapTileset(grid).tile, canvas),
    painted = (): Call[] =>
      calls.filter(([name]) =>
        ['fillRect', 'fill', 'moveTo', 'fillStyle'].includes(name)
      );

  layer.setViewport(0, 0, 640, 640);
  layer.update([at(2, 2), at(3, 3)]);

  const without = [layer.isVisible(), drawn.length, painted().length];

  found(2, 2, red, [
    [2, 2],
    [3, 2],
  ]);
  layer.update([at(2, 2)]);

  const shown = layer.isVisible(),
    colours = [
      ...new Set(
        painted()
          .filter(([name]) => name === 'fillStyle')
          .map(([, colour]) => colour)
      ),
    ],
    shapes =
      painted().some(([name]) => name === 'moveTo') &&
      painted().some(([name]) => name === 'fill');

  (at(2, 2).city as any).territory.push({ x: 2, y: 4 });
  drawn.splice(0);
  layer.update([at(2, 2)]);

  const expected = new Set(
    layer
      .territories()
      .around([{ x: 2, y: 4 }])
      .map(({ x, y }) => `${x},${y}`)
  );

  expected.add('2,2');

  // On the square grid exactly those; where squares overlap their neighbours, with whatever else reaches them, redrawn
  //  as a region (overlapDraw checks that leaves what a full redraw would).
  const redrawn = [...new Set(drawn)].sort(),
    redrew =
      grid === 'square'
        ? redrawn
        : [...expected].sort().filter((key) => redrawn.includes(key));

  expect(
    `${grid}: the layer hidden and drawing nothing without territory; shown, tinted, faded and bordered in the owner's colour, with territory; and a claim grown redraws the square claimed, those beside it and the city's, and on the square grid no others`,
    [
      without,
      shown,
      colours[0],
      colours.length,
      colours
        .slice(1, -1)
        .every((colour) => /^rgba\(255, 0, 0, 0\.\d+\)$/.test(colour)),
      colours.at(-1),
      shapes,
      redrew,
    ],
    [
      [false, 0, 0],
      true,
      'rgba(255, 0, 0, 0.2)',
      2 + fadeSteps(1).length,
      true,
      '#ff0000',
      true,
      [...expected].sort(),
    ]
  );
});

// The 3D map's bands: none for a square no one holds; along the sides that are borders, in the owner's colour, lifted
//  toward white where the band's brightest; as solid as it's bright.
grids.forEach((grid) => {
  const { world, found } = worldOf(grid),
    layout = groundLayoutFor({
      width: world.width(),
      height: world.height(),
      topologyId: grid,
      wrapsY: false,
    }),
    ground: Ground = { at: () => 0.2, spacingU: 0.125, spacingV: 0.125 },
    territories = new Territories(world);

  found(3, 3, blue, [[3, 3]]);
  territories.update([]);

  const none = borderOf(layout, ground, world.topology(), territories, 0, 0),
    band = borderOf(layout, ground, world.topology(), territories, 3, 3)!,
    merged = mergedBorders([band]),
    points = merged.colours.length / 4,
    alphas = Array.from(
      { length: points },
      (_, at) => merged.colours[at * 4 + 3]
    ),
    blues = Array.from(
      { length: points },
      (_, at) => merged.colours[at * 4 + 2]
    );

  const tinted = band.fill.brightness.length,
    faded = band.fade?.brightness.length ?? 0,
    banded = band.band?.brightness.length ?? 0,
    fade = band.fade?.brightness ?? new Float32Array();

  // Held all round by blue too: tinted, with no band.
  found(3, 3, blue, [
    [3, 3] as [number, number],
    ...world
      .topology()
      .directions()
      .map((way) => world.topology().neighbour(3, 3, way) as [number, number]),
  ]);
  territories.update([{ x: 3, y: 3 }]);

  const inland = borderOf(layout, ground, world.topology(), territories, 3, 3);

  // Away from the corners, the fade's as solid, over the tint, as \`fadeAt\` says for how far it is in from the square's
  //  nearest side: wholly within the line's width, and evenly less over the fade's.
  const outline = layout.outline(3, 3),
    positions = band.fade!.positions,
    offBy = Array.from({ length: positions.length / 3 }, (_, at) => {
      const point: [number, number] = [
          positions[at * 3]!,
          positions[at * 3 + 2]!,
        ],
        nearCorner = outline.some(
          ([u, v]) =>
            Math.hypot(point[0] - u, point[1] - v) <
            BORDER.width * (CORNER_RADIUS + TERRITORY_FADE)
        );

      if (nearCorner) {
        return null;
      }

      const depth = Math.min(
          ...outline.map(([au, av], side) => {
            const [bu, bv] = outline[(side + 1) % outline.length]!,
              length = Math.hypot(bu - au, bv - av);

            return Math.abs(
              ((bu - au) * (point[1] - av) - (bv - av) * (point[0] - au)) /
                length
            );
          })
        ),
        expected = fadeAt(
          (depth - BORDER.width) / (BORDER.width * TERRITORY_FADE)
        ),
        over =
          1 - (1 - TERRITORY_FILL_OPACITY) * (1 - band.fade!.brightness[at]!);

      return Math.abs(over - expected);
    });

  expect(
    `${grid}: nothing where no one holds the square; a square held alone tinted, its colour fading in from its border over the tint, under a band all round, blue, the tint as solid as \`TERRITORY_FILL_OPACITY\`, the fade wholly solid at the border and none at its inner edge, the band as it's bright; one held all round tinted alone`,
    [
      none,
      band.colour,
      points === tinted + faded + banded &&
        tinted > 0 &&
        faded > 0 &&
        banded > 0,
      alphas
        .slice(0, tinted)
        .every((alpha) => alpha === Math.fround(TERRITORY_FILL_OPACITY)),
      alphas
        .slice(tinted, tinted + faded)
        .every((alpha, at) => alpha === fade[at]),
      Math.max(...fade),
      Math.min(...fade),
      offBy.filter((off) => off !== null).length > 8 &&
        offBy.every((off) => off === null || off < 1e-3),
      alphas
        .slice(tinted + faded)
        .every((alpha, at) => alpha === band.band!.brightness[at]),
      blues.every((value) => value === 1),
      inland?.fade ?? null,
      inland?.band ?? null,
      (inland?.fill.brightness.length ?? 0) > 0,
    ],
    [
      null,
      [0, 0, 1],
      true,
      true,
      true,
      1,
      0,
      true,
      true,
      true,
      null,
      null,
      true,
    ]
  );
});

// An inward corner: 3,3 held with the squares round it, but not the one north-east, on the square grid. On
//  both maps, 3,3 has no strip, but a rounded piece in its north-east corner joining the strips of the squares either
//  side of it, no further from the corner than a strip is wide.
{
  const { world, found } = worldOf('square'),
    territories = new Territories(world),
    layout = groundLayoutFor({
      width: world.width(),
      height: world.height(),
      topologyId: 'square',
      wrapsY: false,
    }),
    ground: Ground = { at: () => 0.2, spacingU: 0.125, spacingV: 0.125 };

  // Its own square and every one round it but the north-east.
  found(3, 3, red, [
    [2, 2],
    [3, 2],
    [2, 3],
    [3, 3],
    [4, 3],
    [2, 4],
    [3, 4],
    [4, 4],
  ]);
  territories.update([]);

  const corner = layout.outline(3, 3)[1]!,
    piece = borderOf(layout, ground, world.topology(), territories, 3, 3)!
      .band!,
    farthest = Math.max(
      ...Array.from({ length: piece.positions.length / 3 }, (_, at) =>
        Math.hypot(
          piece.positions[at * 3]! - corner[0],
          piece.positions[at * 3 + 2]! - corner[1]
        )
      )
    ),
    shapes = borderShapes(
      [
        [0, 0],
        [32, 0],
        [32, 32],
        [0, 32],
      ],
      new Set<number>(),
      [1],
      3,
      6
    ),
    within = shapes
      .flat()
      .every(
        ([x, y]) =>
          Math.hypot(x - 32, y) <= 3 + 1e-9 &&
          x >= -1e-9 &&
          x <= 32 + 1e-9 &&
          y >= -1e-9 &&
          y <= 32 + 1e-9
      );

  expect(
    'an inward corner: no strip, a rounded piece in the corner, no further from it than a strip is wide, on both maps',
    [
      territories.borders(3, 3),
      territories.corners(3, 3),
      farthest <= BORDER.width + 1e-5,
      shapes.length,
      within,
    ],
    [[], ['ne'], true, 1, true]
  );
}

// A strip's corners rounded where two meet, inside the square: on the square grid's box, the strips along the north
//  and east sides stop short of the corner they share, and the rounded pieces there run round a middle twice the
//  strip's width in from both sides, so its outer edge is a quarter circle of that radius and its inner one of the
//  radius less the strip's width, and the corner itself is left bare.
{
  const shapes = borderShapes(
      [
        [0, 0],
        [32, 0],
        [32, 32],
        [0, 32],
      ],
      new Set([0, 1]),
      [],
      3,
      6
    ),
    points = shapes.flat(),
    from = ([x, y]: readonly [number, number]): number =>
      Math.hypot(x - 26, y - 6),
    pieces = shapes.slice(2);

  expect(
    'two strips meeting, their corner rounded inside the square, twice as round as a strip is wide, a strip wide all round it, the corner bare',
    [
      shapes.length,
      points.every(
        ([x, y]) => x >= -1e-9 && x <= 32 + 1e-9 && y >= -1e-9 && y <= 32 + 1e-9
      ),
      pieces.every(
        ([a, b, c, d]) =>
          Math.abs(from(a!) - 6) < 1e-9 &&
          Math.abs(from(b!) - 6) < 1e-9 &&
          Math.abs(from(c!) - 3) < 1e-9 &&
          Math.abs(from(d!) - 3) < 1e-9
      ),
      points.some(([x, y]) => x === 32 && y === 0),
    ],
    [2 + CORNER_STEPS, true, true, false]
  );
}

// The fade, on every grid's 2D shape: over the tint, the fade's steps and the line make every point inside the square
//  as solid as the line, as one of the fade's steps, or as the tint, and nothing between or beyond, so no two pieces
//  of it double up where they meet, round a rounded corner or an inward one; from the middle out toward each corner
//  and each side's middle, never less solid the further out, but for the rounded corner's tip, left tinted alone.
grids.forEach((grid) => {
  const { world } = worldOf(grid),
    tileset = mapTileset(grid),
    projection = projectionFor(
      tileset,
      world,
      { width: tileset.tile.width * 4, height: tileset.tile.height * 4 },
      true
    ),
    { width, height } = projection.footprint(),
    corners = (
      projection.outline?.() ?? [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]
    ).map(([x, y]): [number, number] => [x * width, y * height]),
    count = corners.length,
    thickness = 3,
    steps = fadeSteps(thickness),
    // How many times `shape` winds round the point, signed, as a canvas fills a path (non-zero).
    winding = (
      [x, y]: readonly [number, number],
      shape: readonly (readonly [number, number])[]
    ): number =>
      shape.reduce((turns, [ax, ay], at) => {
        const [bx, by] = shape[(at + 1) % shape.length]!,
          crosses =
            ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay);

        return crosses ? turns + (by > ay ? 1 : -1) : turns;
      }, 0),
    // Points two pieces of one path both cover: where they'd double up, or, wound opposite ways, cancel to a hole.
    doubled: [number, number][] = [],
    // Whether one path of `shapes` fills the point, as the canvas fills it: wound round it at all.
    filled = (
      point: readonly [number, number],
      shapes: readonly (readonly (readonly [number, number])[])[]
    ): boolean => {
      const each = shapes.map((shape) => winding(point, shape));

      if (each.filter((turns) => turns !== 0).length > 1) {
        doubled.push([point[0], point[1]]);
      }

      return each.reduce((sum, turns) => sum + turns, 0) !== 0;
    },
    // Two sides bordered, meeting at corner 1, and an inward corner opposite, where the sides either side aren't.
    bordered = new Set([0, 1]),
    caps = [Math.floor(count / 2) + 1],
    line = borderShapes(
      corners,
      bordered,
      caps,
      thickness,
      thickness * CORNER_RADIUS
    ),
    layers = steps.map(({ depth, opacity }) => ({
      opacity,
      shapes: borderShapes(
        corners,
        bordered,
        caps,
        depth,
        thickness * CORNER_RADIUS
      ),
    })),
    solidity = (point: readonly [number, number]): number =>
      filled(point, line)
        ? 1
        : 1 -
          (1 - TERRITORY_FILL_OPACITY) *
            layers.reduce(
              (clear, { opacity, shapes }) =>
                filled(point, shapes) ? clear * (1 - opacity) : clear,
              1
            ),
    allowed = [
      1,
      TERRITORY_FILL_OPACITY,
      ...steps.map((_, at) => fadeAt((steps.length - at - 0.5) / steps.length)),
    ],
    [cx, cy] = [width / 2, height / 2],
    // From just off the middle to just inside each corner and each side's middle.
    targets = corners.flatMap(([x, y], at): [number, number][] => {
      const [nx, ny] = corners[(at + 1) % count]!;

      return [
        [x, y],
        [(x + nx) / 2, (y + ny) / 2],
      ];
    }),
    rays = targets.map(([tx, ty]) =>
      Array.from({ length: 200 }, (_, at): [number, number] => {
        const share = (at + 0.5) / 200;

        return [cx + (tx - cx) * share * 0.999, cy + (ty - cy) * share * 0.999];
      }).map(solidity)
    ),
    // And every pixel centre over the square.
    sampled = [
      ...rays.flat(),
      ...Array.from({ length: Math.ceil(height) }, (_, y) =>
        Array.from({ length: Math.ceil(width) }, (_, x) =>
          solidity([x + 0.5, y + 0.5])
        )
      ).flat(),
    ];

  expect(
    `${grid}: the fade's steps and the line make each point as solid as the line, a step or the tint, never doubled up or cancelled, and no less solid further out`,
    [
      sampled.every((value) =>
        allowed.some((step) => Math.abs(step - value) < 1e-9)
      ),
      rays.every(
        (ray, at) =>
          // Toward the rounded corner, out to where it's rounded.
          at === 2 ||
          ray.every(
            (value, step) => step === 0 || value >= ray[step - 1]! - 1e-9
          )
      ),
      Math.abs(rays[2]!.at(-1)! - TERRITORY_FILL_OPACITY) < 1e-9,
      allowed.every((step) =>
        sampled.some((value) => Math.abs(step - value) < 1e-9)
      ),
      steps.every(({ depth }, at) => at === 0 || depth < steps[at - 1]!.depth),
      doubled.length,
    ],
    [true, true, true, true, true, 0]
  );
});

// A band along one side alone is as wide all along it, its inner edge ending on the square's sides either side of it,
//  so it stays inside the square and the bands of two squares along a straight border meet along their shared side
//  without a notch between them, on both maps.
grids.forEach((grid) => {
  const layout = groundLayoutFor({
      width: 8,
      height: 8,
      topologyId: grid,
      wrapsY: false,
    }),
    ground: Ground = { at: () => 0.2, spacingU: 0.125, spacingV: 0.125 },
    corners = layout.outline(3, 3),
    [cu, cv] = layout.centre(3, 3),
    [[au, av], [bu, bv]] = [corners[0]!, corners[1]!],
    length = Math.hypot(bu - au, bv - av),
    [nu, nv] = ((): [number, number] => {
      const [u, v] = [-(bv - av) / length, (bu - au) / length];

      return u * (cu - (au + bu) / 2) + v * (cv - (av + bv) / 2) >= 0
        ? [u, v]
        : [-u, -v];
    })(),
    mesh = bandOf(layout, ground, 3, 3, [0], BORDER),
    // Where the band's inner edge ends at the corner `at`: along the outline toward `towards`, `BORDER.width` in.
    endsAt = (at: number, towards: number): [number, number] => {
      const [pu, pv] = corners[at]!,
        [qu, qv] = corners[towards]!,
        span = Math.hypot(qu - pu, qv - pv),
        [du, dv] = [(qu - pu) / span, (qv - pv) / span],
        reach = BORDER.width / (du * nu + dv * nv);

      return [pu + du * reach, pv + dv * reach];
    },
    has = (u: number, v: number) =>
      Array.from({ length: mesh.positions.length / 3 }).some(
        (_, at) =>
          Math.abs(mesh.positions[at * 3]! - u) < 1e-5 &&
          Math.abs(mesh.positions[at * 3 + 2]! - v) < 1e-5
      );

  expect(
    `${grid}: a 3D band along one side ends on the sides either side of it`,
    [has(...endsAt(0, corners.length - 1)), has(...endsAt(1, 2))],
    [true, true]
  );

  // On the 2D map, a shape (not the square grid's box, drawn as rectangles) bordered on one side alone: its strip
  //  `thickness` (a scale step and a half) wide, its inner corners along the shape's sides from the side's.
  if (grid !== 'square') {
    const { world: pair, found: settle } = worldOf(grid),
      { calls: drawnCalls, canvas: pairCanvas } = fakeCanvas(0, 0),
      pairLayer = new Borders(pair, 2, mapTileset(grid).tile, pairCanvas),
      pairContext = pairCanvas.getContext('2d') as any,
      topology = pair.topology();

    Object.defineProperty(pairContext, 'fillStyle', {
      set: (value: string) => void drawnCalls.push(['fillStyle', value]),
    });

    // Every square held, but 3,3's neighbour one way: so 3,3 is bordered on that side alone.
    const away = topology.edgeDirections()[0]!,
      [ox, oy] = topology.neighbour(3, 3, away)!;

    settle(
      0,
      0,
      red,
      pair
        .tiles()
        .filter(({ x, y }) => x !== ox || y !== oy)
        .map(({ x, y }) => [x, y] as [number, number])
    );
    pairLayer.setViewport(0, 0, 640, 640);
    drawnCalls.splice(0);
    pairLayer.renderTile(pair.get(3, 3));

    // The strips: four-cornered shapes drawn in the owner's own colour, not its tint or a rounded piece.
    const strips: number[][][] = [];
    let style = '';

    drawnCalls.forEach(([name, ...args]) => {
      if (name === 'fillStyle') {
        style = args[0];
      }

      if (style !== '#ff0000') {
        return;
      }

      if (name === 'moveTo') {
        strips.push([args]);
      }

      if (name === 'lineTo') {
        strips.at(-1)!.push(args);
      }
    });

    const points = strips.filter((strip) => strip.length === 4).flat(),
      tileset = mapTileset(grid),
      shape = projectionFor(
        tileset,
        pair,
        { width: tileset.tile.width * 2, height: tileset.tile.height * 2 },
        true
      ),
      { width: across, height: down } = shape.footprint(),
      outlined = shape.outline!().map(([x, y]) => [x * across, y * down]),
      // The ways the shape's sides run, each a unit long.
      sideWays = outlined.map(([ax, ay], at) => {
        const [bx, by] = outlined[(at + 1) % outlined.length]!,
          span = Math.hypot(bx! - ax!, by! - ay!);

        return [(bx! - ax!) / span, (by! - ay!) / span];
      }),
      // Whether `to` is within a pixel of a line through `from` along one of the shape's sides: drawn at whole pixels.
      alongASide = (from: number[], to: number[]) =>
        sideWays.some(
          ([wx, wy]) => offLine(to, from, [from[0]! + wx!, from[1]! + wy!]) <= 1
        ),
      // How far `point` is from the line through `a` and `b`.
      offLine = (point: number[], a: number[], b: number[]) =>
        Math.abs(
          (b[0]! - a[0]!) * (a[1]! - point[1]!) -
            (a[0]! - point[0]!) * (b[1]! - a[1]!)
        ) / Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);

    expect(
      `${grid}: a strip on one side alone is as wide all along it, its inner corners along the shape's sides, to the pixel`,
      points.length >= 4 &&
        Array.from({ length: points.length / 4 }).every((_, at) => {
          const [a, b, c, d] = points.slice(at * 4, at * 4 + 4);

          return (
            Math.abs(offLine(c!, a!, b!) - 3) <= 1 &&
            Math.abs(offLine(d!, a!, b!) - 3) <= 1 &&
            alongASide(b!, c!) &&
            alongASide(a!, d!)
          );
        }),
      true
    );
  }
});

// A world with edges east and west (#2354): a border runs along the edge, and the tile on the far side is nothing to
//  it, where on a world that goes round the two are beside each other and the border between them is gone.
{
  const edges = (wrapsX: boolean): unknown[] => {
    const tiles: Tile[] = [];

    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        tiles.push({
          id: `Tile-${x}-${y}`,
          x,
          y,
          city: null,
          terrain: { _: 'Grassland' },
        } as any);
      }
    }

    const world = new World({
      width: 8,
      height: 8,
      tiles,
      topologyId: 'square',
      wrapsX,
    } as any);

    (
      [
        [0, 2],
        [7, 2],
      ] as [number, number][]
    ).forEach(([x, y]) =>
      Object.assign(world.get(x, y), {
        city: { id: `City-${x}-${y}`, player: red, territory: [{ x, y }] },
      })
    );

    const territories = new Territories(world);

    territories.update([]);

    return [
      territories.borders(0, 2).includes('w'),
      territories.borders(7, 2).includes('e'),
      territories.ownerOf(-1, 2)?.id ?? null,
      territories.ownerOf(8, 2)?.id ?? null,
    ];
  };

  expect(
    'on a world that goes round, tiles either side of the seam share no border, and past the seam is the far side',
    edges(true),
    [false, false, red.id, red.id]
  );
  expect(
    'on a world with edges east and west, the border runs along the edge, and no one holds what is past it',
    edges(false),
    [true, true, null, null]
  );
}

if (errors.length > 0) {
  failures.push(`errors were logged:\n    ${errors.join('\n    ')}`);
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL territoryBorders: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS territoryBorders (${checks} checks)\n`);
