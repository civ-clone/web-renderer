// How roads and railroads run on the 3D map (docs/3d-renderer.md §5.4): which of the links between squares with them
//  are drawn (`overlay/routeLinks.ts`), enough that every square with one is reached and no more, but for those into a
//  city, the same however they're given; and how each square's halves bend (`routeLeaving`, `roadHalf`): a way through
//  the square as one curve, a way left over merging into it, never a hairpin, each half ending on its edge along the
//  line between the squares' middles, on every grid.

import {
  LINK_JITTER,
  RouteLink,
  TRUNK,
  TRUNK_EVERY,
  drawnLinks,
  linkCost,
  linkFraction,
  linkKey,
  onTrunk,
  trunkLine,
} from '@civ-clone/ui-map-3d/overlay/routeLinks';
import Land from '@civ-clone/ui-map-3d/Land';
import World from '@civ-clone/ui-map/components/World';
import {
  ROUTE_SWAY,
  roadHalf,
  routeLeaving,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';

const failures: string[] = [];
let checks = 0;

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

// Every link of a block of squares `width` by `height`, each numbered by its row and column (`y` rows of `width`, and
//  `x`), each to each of its eight neighbours, costed as the map costs them; those into `cities` drawn whatever.
const block = (
  width: number,
  height: number,
  cities: readonly number[] = []
): RouteLink[] =>
  Array.from({ length: width * height }, (_, index) => [
    index % width,
    Math.floor(index / width),
  ]).flatMap(([x, y]) =>
    (
      [
        [1, 0],
        [1, 1],
        [0, 1],
        [-1, 1],
      ] as [number, number][]
    )
      .filter(
        ([du, dv]) =>
          x! + du >= 0 && x! + du < width && y! + dv >= 0 && y! + dv < height
      )
      .map(([du, dv]): RouteLink => {
        const a = y! * width + x!,
          b = (y! + dv) * width + x! + du;

        return {
          a,
          b,
          cost: linkCost(
            Math.hypot(du, dv),
            onTrunk(x!, y!, [du, dv], true, [width, height]),
            false,
            linkFraction(linkKey(a, b, width * height))
          ),
          always: cities.includes(a) || cities.includes(b),
        };
      })
  );

// Whether `drawn` (of `count` squares) joins all of `squares` as one.
const joinsAll = (
  drawn: ReadonlySet<number>,
  count: number,
  squares: readonly number[]
) => {
  const reached = new Set([squares[0]!]),
    links = [...drawn].map((key) => [Math.floor(key / count), key % count]);
  let grown = true;

  while (grown) {
    grown = false;
    links.forEach(([a, b]) => {
      if (reached.has(a!) !== reached.has(b!)) {
        reached.add(a!);
        reached.add(b!);
        grown = true;
      }
    });
  }

  return squares.every((square) => reached.has(square));
};

const squaresOf = (count: number) =>
  Array.from({ length: count }, (_, index) => index);

// Which are drawn, of a block 9 by 9.
{
  const count = 81,
    at = (x: number, y: number) => y * 9 + x,
    links = block(9, 9),
    drawn = drawnLinks(links, count),
    // The same links the other way round, and backwards.
    turned = drawnLinks(
      [...links]
        .reverse()
        .map(({ a, b, ...rest }) => ({ ...rest, a: b, b: a })),
      count
    ),
    city = drawnLinks(block(9, 9, [at(4, 4)]), count);

  expect(
    'of a block of squares each joined to all eight neighbours, as many links are drawn as join them all, one fewer than the squares, and they do; the same however the links are given',
    [
      links.length,
      drawn.size,
      joinsAll(drawn, count, squaresOf(count)),
      [...turned].sort().join() === [...drawn].sort().join(),
    ],
    [272, 80, true, true]
  );
  expect(
    'every link into a city is drawn, and as many more as reach the rest',
    [
      block(9, 9, [at(4, 4)])
        .filter(({ always }) => always)
        .every(({ a, b }) => city.has(linkKey(a, b, count))),
      city.size,
      joinsAll(city, count, squaresOf(count)),
    ],
    // The city's eight make no loop among themselves, so it's still one fewer than the squares.
    [true, 80, true]
  );
  expect(
    'squares joined in the rules apart from each other stay apart: none is drawn between them',
    [
      drawnLinks(
        [
          { a: at(0, 0), b: at(1, 0), cost: 1, always: false },
          { a: at(5, 5), b: at(6, 5), cost: 1, always: false },
        ],
        count
      ).size,
    ],
    [2]
  );
  // Along the trunks, every third row and column, 48 links, drawn first: all of them but one round each of the four
  //  squares of trunks that close a loop, so long straight roads cross the block, the rest branching from them.
  expect(
    'every link along a trunk, a row or column every third, is drawn but one round each loop the trunks close: long straight roads, the rest branching from them',
    [
      [0, 3, 6].flatMap((y) =>
        Array.from({ length: 8 }, (_, x) =>
          drawn.has(linkKey(at(x, y), at(x + 1, y), count))
        )
      ),
      [0, 3, 6].flatMap((x) =>
        Array.from({ length: 8 }, (_, y) =>
          drawn.has(linkKey(at(x, y), at(x, y + 1), count))
        )
      ),
    ]
      .flat()
      .filter(Boolean).length,
    48 - 4
  );
}

// What each link costs.
expect(
  'a link along a trunk costs less than any beside it, a diagonal more than one square on, a railroad’s less than any road’s, each a little more as its seed has it; trunks only on a square grid, every third row and column',
  [
    onTrunk(1, 0, [1, 0], true, [12, 12]) &&
      onTrunk(0, 1, [0, 1], true, [12, 12]),
    onTrunk(1, 1, [1, 0], true, [12, 12]) ||
      onTrunk(1, 1, [0, 1], true, [12, 12]) ||
      onTrunk(0, 0, [1, 1], true, [12, 12]) ||
      onTrunk(1, 0, [1, 0], false, [12, 12]),
    linkCost(1, true, false, 0) === TRUNK,
    linkCost(1, false, false, 0) === 1,
    linkCost(Math.SQRT2, false, false, 0) === Math.SQRT2,
    TRUNK * (1 + LINK_JITTER) < 1,
    linkCost(1, false, false, 1) === 1 + LINK_JITTER,
    // The dearest railroad's, a diagonal at its most, below the cheapest road's.
    linkCost(Math.SQRT2, false, true, 1) < linkCost(1, true, false, 0),
    TRUNK_EVERY,
    [0, 1, 80, 6560, 2 ** 40 + 3].every(
      (key) =>
        linkFraction(key) >= 0 &&
        linkFraction(key) < 1 &&
        linkFraction(key) === linkFraction(key)
    ),
    linkKey(12, 5, 81) === linkKey(5, 12, 81) &&
      linkKey(5, 12, 81) === 5 * 81 + 12,
  ],
  [true, false, true, true, true, true, true, true, 3, true, true]
);

// How each square's halves bend, on a square grid (each square a unit across) and a hex one (its neighbours at sixths
//  of a turn).
const squareAt = (seed: number) => ({
    centre: [0.5, 0.5] as [number, number],
    toward: ([du, dv]: readonly [number, number]): [number, number] => [
      0.5 + du,
      0.5 + dv,
    ],
    seed,
  }),
  hexWays: [number, number][] = [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
  ],
  hexAt = (seed: number) => ({
    centre: [0, 0] as [number, number],
    toward: ([du, dv]: readonly [number, number]): [number, number] => {
      const angle =
        (hexWays.findIndex(([u, v]) => u === du && v === dv) * Math.PI) / 3;

      return [Math.cos(angle), Math.sin(angle)];
    },
    seed,
  }),
  dot = (a: readonly number[], b: readonly number[]) =>
    a[0]! * b[0]! + a[1]! * b[1]!,
  near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

{
  const seeds = Array.from({ length: 40 }, (_, index) => index * 7919 + 3),
    straight: [number, number][] = [
      [1, 0],
      [-1, 0],
    ],
    corner: [number, number][] = [
      [1, 0],
      [0, 1],
    ],
    tee: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
    ],
    sharp: [number, number][] = [
      [1, 0],
      [1, 1],
    ];

  expect(
    'on a square grid, a way through a square: its two halves leave its middle back to back, one curve, within the sway of the line from one way to the other; round a corner, likewise',
    [straight, corner].map((ways) =>
      seeds.every((seed) => {
        const place = squareAt(seed),
          [a, b] = ways.map((way) => routeLeaving(place, way, ways)!),
          line = [ways[1]![0] - ways[0]![0], ways[1]![1] - ways[0]![1]],
          size = Math.hypot(line[0]!, line[1]!);

        return (
          near(a![0], -b![0]) &&
          near(a![1], -b![1]) &&
          dot(b!, line) / size >= Math.cos(ROUTE_SWAY) - 1e-9
        );
      })
    ),
    [true, true]
  );
  expect(
    'a way left over merges into the way through, leaving the middle between its own way and the way through’s; two ways sharper than a right angle aren’t a way through, each bowing its own way',
    [
      seeds.every((seed) => {
        const place = squareAt(seed),
          spur = routeLeaving(place, [0, 1], tee)!,
          [through] = [routeLeaving(place, [1, 0], tee)!];

        return (
          spur !== null &&
          dot(spur, [0, 1]) > 0.3 &&
          Math.max(dot(spur, through), dot(spur, [-through[0], -through[1]])) >
            0.3
        );
      }),
      seeds.every((seed) =>
        sharp.every((way) => routeLeaving(squareAt(seed), way, sharp) === null)
      ),
    ],
    [true, true]
  );
  expect(
    'on a hex grid, opposite ways are a way through; of three every other way, two are',
    [
      seeds.every((seed) => {
        const ways = [hexWays[0]!, hexWays[3]!],
          [a, b] = ways.map((way) => routeLeaving(hexAt(seed), way, ways)!);

        return near(a![0], -b![0]) && near(a![1], -b![1]);
      }),
      seeds.every((seed) => {
        const ways = [hexWays[0]!, hexWays[2]!, hexWays[4]!],
          leaving = ways.map((way) => routeLeaving(hexAt(seed), way, ways));

        return leaving.some(
          (one, index) =>
            one !== null &&
            leaving.some(
              (other, at) =>
                at !== index &&
                other !== null &&
                near(one[0], -other[0]) &&
                near(one[1], -other[1])
            )
        );
      }),
    ],
    [true, true]
  );
  expect(
    'each half, however the square’s ways run, ends halfway to its neighbour, coming to it along the line between their middles, so it meets the neighbour’s half smoothly; and stays nearer its own middle than its neighbour’s',
    [
      ...[straight, corner, tee, sharp, [[1, 0]] as [number, number][]].map(
        (ways) =>
          seeds.every((seed) =>
            ways.every((way) => {
              const place = squareAt(seed),
                { points, ways: along } = roadHalf(place, way, ways),
                [eu, ev] = points[points.length - 1]!,
                length = Math.hypot(way[0], way[1]),
                last = along[along.length - 1]!;

              return (
                near(eu, 0.5 + way[0] / 2) &&
                near(ev, 0.5 + way[1] / 2) &&
                near(dot(last, way) / length, 1) &&
                points.every(
                  ([u, v]) =>
                    Math.hypot(u - 0.5, v - 0.5) <=
                    Math.hypot(u - 0.5 - way[0], v - 0.5 - way[1]) + 1e-9
                )
              );
            })
          )
      ),
      seeds.every((seed) =>
        hexWays.every((way) => {
          const { points } = roadHalf(hexAt(seed), way, hexWays),
            [tu, tv] = hexAt(seed).toward(way),
            [eu, ev] = points[points.length - 1]!;

          return near(eu, tu / 2) && near(ev, tv / 2);
        })
      ),
    ],
    [true, true, true, true, true, true]
  );
}

// On the map: in a world 6 by 6 with a road on every square but where `bare` says, each road square's ways out are
//  only its links drawn, so as many pairs of squares beside each other have a way along a road between them as there
//  are road squares, but one, and all the road squares are joined by them; and once a road's taken up, worked out again
//  with it gone.
{
  const size = 6,
    tiles = Array.from({ length: size * size }, (_, index) => ({
      x: index % size,
      y: Math.floor(index / size),
      terrain: { _: 'Grassland', __: ['Grassland'], features: [] },
      improvements: [{ _: 'Road' }] as { _: string }[],
      units: [],
      city: null,
    })),
    world = new World({
      _: 'World',
      __: ['World', 'DataObject'],
      id: 'world',
      width: size,
      height: size,
      topologyId: 'square',
      tiles: tiles as never,
    }),
    land = new Land(world),
    topology = world.topology(),
    // The links with a way along a road between their squares, as `Land#roadPath` finds them.
    count = size * size,
    walked = (): Set<number> => {
      const found = new Set<number>();

      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          topology.directions().forEach((direction) => {
            const at = topology.neighbour(x, y, direction);

            if (at !== null && land.roadPath(x, y, at[0], at[1]) !== null) {
              found.add(linkKey(y * size + x, at[1] * size + at[0], count));
            }
          });
        }
      }

      return found;
    },
    all = squaresOf(count),
    gone = 3 * size + 2,
    before = walked();

  // Take up the road on a square in the middle of a trunk's row.
  world.get(2, 3).improvements.splice(0);
  land.changed([[2, 3]], 0, 0);

  const after = walked();

  expect(
    'on the map, each road square joins only its links drawn: as many as join them all, one fewer than the squares, and they do; worked out again once a road’s taken up, joining the rest, none to where it was',
    [
      before.size,
      joinsAll(before, count, all),
      after.size,
      joinsAll(
        after,
        count,
        all.filter((square) => square !== gone)
      ),
      [...after].some(
        (key) => Math.floor(key / count) === gone || key % count === gone
      ),
    ],
    [size * size - 1, true, size * size - 2, true, false]
  );
}

// A road past a corner kept clear of only where it's drawn: in a forest 8 by 8, roads on squares round one (3, 3), and
//  how much grows within 0.1 of the line a road past its corner, from its middle 1 north to 1 east, would take. With
//  roads north, north-east and east, three links, the diagonal, north to east, is the dearest, so not drawn, and what
//  grows fills the corner as with no roads at all (25 points, its trees' and their canopy's). With roads north and east
//  alone, the diagonal is their only link, so it's drawn, and kept clear of (17).
const cornerGrowth = (roads: ReadonlySet<string>): number => {
  const size = 8,
    world = new World({
      _: 'World',
      __: ['World', 'DataObject'],
      id: 'world',
      width: size,
      height: size,
      topologyId: 'square',
      tiles: Array.from({ length: size * size }, (_, index) => {
        const x = index % size,
          y = Math.floor(index / size);

        return {
          x,
          y,
          isWater: false,
          isLand: true,
          goodyHut: null,
          terrain: { _: 'Forest', __: ['Forest'], features: [] },
          improvements: roads.has(`${x},${y}`) ? [{ _: 'Road' }] : [],
          units: [],
          city: null,
        };
      }) as never,
    }),
    land = new Land(world),
    stage = {
      setChunk: () => undefined,
      setOverlay: () => undefined,
    } as never;

  land.queueAll(0, 0);
  land.build(stage, null);

  const mesh = land.overlayOf(
      ...(land.overlayKeyOf(3, 3).split(',').map(Number) as [number, number])
    ),
    [cu, cv] = land.layout.centre(3, 3);

  return Array.from({ length: (mesh?.positions.length ?? 0) / 3 }, (_, at) => [
    mesh!.positions[at * 3]! - cu,
    mesh!.positions[at * 3 + 2]! - cv,
  ]).filter(
    ([du, dv]) =>
      du! <= 0.5 && dv! >= -0.5 && Math.abs(du! - dv! - 1) / Math.SQRT2 < 0.1
  ).length;
};

expect(
  'a road past a square’s corner that isn’t drawn isn’t kept clear of: what grows there fills the corner; one that is, is',
  (([none, past, drawn]) => [none > 10, past === none, drawn < none - 5])([
    cornerGrowth(new Set()),
    cornerGrowth(new Set(['3,2', '4,2', '4,3'])),
    cornerGrowth(new Set(['3,2', '4,3'])),
  ]),
  [true, true, true]
);

// A railroad through countryside built up with roads, drawn along every link of its own, on every grid: in a world 12
//  by 12 with a road on every square, and a railroad along a row of them, every link between two of the railroad's
//  squares has a way along it, so none of its squares is left with none of its own.
(['square', 'staggered-iso', 'hex-odd-r'] as const).forEach((topologyId) => {
  const size = 12,
    railed = (x: number, y: number) => y === 5 && x >= 2 && x <= 9,
    world = new World({
      _: 'World',
      __: ['World', 'DataObject'],
      id: 'world',
      width: size,
      height: size,
      topologyId,
      tiles: Array.from({ length: size * size }, (_, index) => {
        const x = index % size,
          y = Math.floor(index / size);

        return {
          x,
          y,
          terrain: { _: 'Grassland', __: ['Grassland'], features: [] },
          improvements: [
            { _: 'Road' },
            ...(railed(x, y) ? [{ _: 'Railroad' }] : []),
          ],
          units: [],
          city: null,
        };
      }) as never,
    }),
    land = new Land(world),
    topology = world.topology(),
    // Each link between two of the railroad's squares, and whether it has a way along it.
    links: boolean[] = [];

  for (let x = 2; x <= 9; x++) {
    topology.directions().forEach((direction) => {
      const at = topology.neighbour(x, 5, direction);

      if (at !== null && railed(...at) && at[0] > x) {
        links.push(land.roadPath(x, 5, at[0], at[1]) !== null);
      }
    });
  }

  expect(
    `${topologyId}: a railroad through roads everywhere is drawn along all its own links`,
    [links.length > 0, links.every(Boolean)],
    [true, true]
  );
});

// Trunks round a world (#1498): every third row or column where three divides it; otherwise as many as fit three or
//  more apart, evenly, so none's two apart or less, across the world's seam as anywhere (Civ1's world is 80 wide, the
//  Zulu save's 52, where every third alone would put two trunks one apart at the seam).
{
  const gaps = (span: number) => {
    const lines = Array.from({ length: span }, (_, index) => index).filter(
      (index) => trunkLine(index, span)
    );

    return lines.map(
      (line, at) =>
        (lines[(at + 1) % lines.length]! - line + span) % span || span
    );
  };

  expect(
    'trunks every third row or column where three divides the world; otherwise as many as fit three or more apart, as even as they go (here three or four), across the seam too',
    [
      Array.from({ length: 12 }, (_, index) => trunkLine(index, 12)).join(),
      [80, 52, 13, 4].map((span) => {
        const apart = gaps(span);

        return [
          apart.length,
          Math.min(...apart) >= TRUNK_EVERY,
          Math.max(...apart) <= TRUNK_EVERY + 1,
        ];
      }),
    ],
    [
      Array.from({ length: 12 }, (_, index) => index % 3 === 0).join(),
      [
        [26, true, true],
        [17, true, true],
        [4, true, true],
        [1, true, true],
      ],
    ]
  );
}

// A world of roads 7 by 7 for the links Land draws: a road on every square, and a city where `cityAt` says, with the
//  Pyramids.
const roadWorld = (cityAt: (x: number, y: number) => boolean) => {
  const size = 7;

  return new World({
    _: 'World',
    __: ['World', 'DataObject'],
    id: 'world',
    width: size,
    height: size,
    topologyId: 'square',
    tiles: Array.from({ length: size * size }, (_, index) => {
      const x = index % size,
        y = Math.floor(index / size);

      return {
        x,
        y,
        terrain: { _: 'Grassland', __: ['Grassland'], features: [] },
        improvements: [{ _: 'Road' }],
        units: [],
        goodyHut: null,
        isWater: false,
        city: cityAt(x, y)
          ? {
              id: `City-${x}-${y}`,
              name: 'Kept',
              growth: { size: 3 },
              improvements: [
                {
                  _: 'Pyramids',
                  __: ['Pyramids', 'Wonder', 'CityImprovement'],
                },
              ],
            }
          : null,
      };
    }) as never,
  });
};

// The links Land draws, as each pair of neighbours with a way along a road between them (`Land#roadPath`).
const drawnBy = (land: Land, world: World): string[] => {
  const topology = world.topology(),
    found: string[] = [];

  for (let y = 0; y < world.height(); y++) {
    for (let x = 0; x < world.width(); x++) {
      topology.directions().forEach((direction) => {
        const at = topology.neighbour(x, y, direction);

        if (
          at !== null &&
          (at[1] > y || (at[1] === y && at[0] > x)) &&
          land.roadPath(x, y, at[0], at[1]) !== null
        ) {
          found.push(`${x},${y}>${at[0]},${at[1]}`);
        }
      });
    }
  }

  return found.sort();
};

// A city kept through a battle (#1498) after the world's dropped it: laid without it, its links aren't a hub's, and
//  its Wonder isn't there; kept, and its square told `changed`, as the view tells it, its links are worked out again
//  with it, and its Wonder's back where it was, as on a world with it still there. Kept alone, not yet told, as it
//  was.
{
  const world = roadWorld((x, y) => x === 3 && y === 3),
    land = new Land(world),
    sites = () => [...land.wonderSites().keys()].sort().join(' '),
    withCity = drawnBy(land, world),
    wonderWith = sites(),
    city = world.get(3, 3).city;

  world.get(3, 3).city = null;
  land.changed([[3, 3]], 0, 0);

  const dropped = drawnBy(land, world),
    wonderDropped = sites();

  land.keepCities((x, y) => (x === 3 && y === 3 ? city : undefined));

  const wonderKeptAlone = sites();

  land.changed([[3, 3]], 0, 0);

  expect(
    'a city kept after the world’s dropped it, and told, is a hub of the links drawn again, its Wonder back where it was',
    [
      withCity.filter((link) => link.includes('3,3')).length,
      dropped.join() === withCity.join(),
      drawnBy(land, world).join() === withCity.join(),
      wonderWith !== '',
      wonderDropped,
      wonderKeptAlone,
      sites() === wonderWith,
    ],
    [8, false, true, true, '', '', true]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL routeLinks: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS routeLinks (${checks} checks)\n`);
