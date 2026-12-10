// Roads and railroads beside a river (docs/3d-renderer.md §5.3, #1541), without a GPU:
//  - where a river links two squares, a route between them leaves each at the same point on their edge, no more than
//    `BANK_CORNER` past its ends, going the same way, along the river and `BANK_ROOM` across it, on every grid;
//  - on its left bank as it flows, or its other where the left's past the edge's end;
//  - its half follows the river's bank from where the square's routes meet, which is on that bank where a river runs
//    through the square's middle, and keeps off the river's water all the way;
//  - on the land, a road along a river through a run of squares keeps to one bank and never needs a bridge, across the
//    world's seam too, while one across it crosses on a bridge;
//  - where no river links two squares or runs through a square's middle, its routes are laid as they were.

import createRelief, { RiverPath } from '@civ-clone/ui-map-3d/terrain/relief';
import generateWorld from '@civ-clone/ui-map-3d/debug/generateWorld';
import { ChunkMesh } from '@civ-clone/ui-map-3d/terrain/chunks';
import { Color } from 'three';
import Land from '@civ-clone/ui-map-3d/Land';
import {
  BRIDGE,
  BRIDGE_COLOURS,
  LIFT,
  LINE_CLEAR,
  OverlayMesh,
  ROUTE_SWAY,
  ROUTE_COLOURS,
  riverNear,
  roadHalf,
  routeLeaving,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import { Stage } from '@civ-clone/ui-map-3d/stage';
import { TopologyId } from '@civ-clone/ui-protocol/topology';
import World from '@civ-clone/ui-map/components/World';
import {
  BANK_CORNER,
  BANK_ROOM,
  BankPlace,
  EASE,
  bankEnd,
  bankHalf,
  bankJunction,
  bankOf,
  linkOf,
  offTheWater,
  onBank,
} from '@civ-clone/ui-map-3d/overlay/banks';
import { RIVER_WIDTH, RIVER_WIDTHS } from '@civ-clone/ui-map-3d/terrain/rivers';
import { leavingWay } from '@civ-clone/ui-map-3d/ways';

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

const round = (values: readonly number[]): number[] =>
  values.map((value) => Math.round(value * 1e9) / 1e9);

// The least a route's middle keeps from a river's water where it's beside it rather than crossing it: past where a
//  bridge's deck reaches over the land beside it with its ballast's edge.
const OFF_THE_DECK = RIVER_WIDTH + BRIDGE.past + 0.05,
  // How far off a river is, less how much wider than `RIVER_WIDTH` it is where it's nearest (#1572). A mouth's flare
  //  past the widest river is checked as before, as it's no wider than it was; not a river widened round a bend past
  //  it (#1906), which isn't a mouth.
  offTheDeck = (
    course: Parameters<typeof riverNear>[0],
    u: number,
    v: number
  ) => {
    const [distance, width] = riverNear(course, u, v);

    return course.mouth !== false && width > RIVER_WIDTHS.widths.at(-1)! + 1e-9
      ? distance
      : distance - (Math.max(width, RIVER_WIDTH) - RIVER_WIDTH);
  };

// On the debug page's worlds: every river linking two squares, from both.
(['square', 'hex-odd-r', 'staggered-iso'] as TopologyId[]).forEach(
  (topologyId) => {
    const unmet: string[] = [],
      outside: string[] = [],
      wide: string[] = [],
      wet: string[] = [],
      hooked: string[] = [],
      parted: string[] = [];
    let pairs = 0,
      unpaired = 0,
      halves = 0,
      crossing = 0,
      linked = 0,
      beside = 0,
      pinched = 0,
      flowing = 0;
    const flows: boolean[] = [];

    // At each world's own bends, and at three where every course's bend's rolled again and a route once doubled back,
    //  came onto a river's water or crossed one to its bank (#1594): enough to catch those without trying every world
    //  at every roll, which takes CI minutes.
    [
      [3, 1],
      [7, 1],
      [11, 1],
      [3, 2],
      [11, 4],
      [7, 5],
    ].forEach(([seed, reliefSeed]) => {
      const width = 64,
        height = 40,
        { terrain, topology, layout } = generateWorld({
          topologyId,
          width,
          height,
          seed,
          seen: 1,
        }),
        neighboursOf = (x: number, y: number, edges = false) =>
          (edges ? topology.edgeDirections() : topology.directions())
            .map((direction) => topology.neighbour(x, y, direction))
            .filter((square): square is [number, number] => square !== null),
        relief = createRelief({
          seed: reliefSeed,
          layout,
          source: {
            width,
            height,
            wrapsY: topology.wrapsY(),
            terrainAt: (x, y) => terrain[y]![x]!,
            waterAt: (x, y) => terrain[y]![x] === 'Ocean',
            neighbours: (x, y) => neighboursOf(x, y),
            riverAt: (x, y) => terrain[y]![x] === 'River',
            edgeNeighbours: (x, y) => neighboursOf(x, y, true),
            builtAt: () => false,
          },
        }),
        placeOf = (x: number, y: number): BankPlace & { seed: number } => ({
          centre: layout.centre(x, y),
          toward: ([du, dv]) => layout.centre(x + du, y + dv),
          outline: layout.outline(x, y),
          rivers: relief.coursesAt(x, y),
          seed: x * 131 + y,
        });

      // Each course says which way it flows where it reaches into a square, as the river's courses have it.
      relief.courses().forEach(({ course, u, v, flow }) => {
        const [x, y] = layout.tileAt(u, v),
          [cu, cv] = layout.centre(x, y),
          path = relief
            .coursesAt(x, y)
            .find(({ points }) =>
              points.every(
                ([pu, pv], step) =>
                  Math.hypot(
                    pu - cu - course.points[step * 2]!,
                    pv - cv - course.points[step * 2 + 1]!
                  ) < 1e-9
              )
            );

        flows.push((path?.flow ?? null) === (flow ?? 0));
        flowing += flow === 0 ? 0 : 1;
      });

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          topology.directions().forEach((direction) => {
            const to = topology.neighbour(x, y, direction),
              here = placeOf(x, y),
              offset = topology.offset(direction, x, y),
              course = linkOf(here, offset);

            // No route on the sea: none to or from an Ocean square, where a mouth's course reaches into it.
            if (
              to === null ||
              course === null ||
              terrain[y]![x] === 'Ocean' ||
              terrain[to[1]]![to[0]] === 'Ocean'
            ) {
              return;
            }

            linked++;

            const [nx, ny] = to,
              backWay = topology.directions().find((way) => {
                const at = topology.neighbour(nx, ny, way);

                return at !== null && at[0] === x && at[1] === y;
              })!,
              back = topology.offset(backWay, nx, ny),
              there = placeOf(nx, ny),
              end = bankEnd(here, offset),
              theirs = bankEnd(there, back),
              name = `${seed}${
                reliefSeed === 1 ? '' : `/${reliefSeed}`
              }:${x},${y} ${offset}`;

            if (end === null || theirs === null) {
              if ((end === null) !== (theirs === null)) {
                unmet.push(name);
              }

              return;
            }

            beside++;

            // Their frame to ours: halfway from each, on their copies.
            const [cu, cv] = here.centre,
              [hu, hv] = here.toward(offset),
              [tu, tv] = there.centre,
              [bu, bv] = there.toward(back),
              shiftU = (cu + hu) / 2 - (tu + bu) / 2,
              shiftV = (cv + hv) / 2 - (tv + bv) / 2;

            if (
              Math.hypot(
                theirs.point[0] + shiftU - end.point[0],
                theirs.point[1] + shiftV - end.point[1]
              ) > 1e-9 ||
              Math.abs(
                theirs.way[0] * end.way[0] + theirs.way[1] * end.way[1] + 1
              ) > 1e-9
            ) {
              unmet.push(name);
            }

            // On the edge, no further past its ends, the corners it shares with the neighbour, than `BANK_CORNER`.
            const [mu, mv] = [(cu + hu) / 2, (cv + hv) / 2],
              apart = Math.hypot(hu - cu, hv - cv),
              [lu, lv] = [(hu - cu) / apart, (hv - cv) / apart],
              acrossOf = ([u, v]: readonly [number, number]) =>
                (u - mu) * -lv + (v - mv) * lu,
              corners = here.outline
                .filter(
                  ([u, v]) => Math.abs((u - mu) * lu + (v - mv) * lv) < 1e-6
                )
                .map(acrossOf),
              across = acrossOf(end.point);

            if (
              Math.abs((end.point[0] - mu) * lu + (end.point[1] - mv) * lv) >
                1e-6 ||
              across < Math.min(...corners) - BANK_CORNER - 1e-6 ||
              across > Math.max(...corners) + BANK_CORNER + 1e-6
            ) {
              outside.push(name);
            }

            // `BANK_ROOM` off the river, give or take how its curve's drawn between its points.
            const [distance] = riverNear(course, ...end.point);

            if (Math.abs(distance - BANK_ROOM) > 0.02) {
              wide.push(`${name} ${distance.toFixed(3)}`);
            }

            // Its half, from where its routes meet, keeps off the water all the way, where they meet on its bank's
            //  side of the rivers: they mayn't, where its bank's pinched between two rivers meeting at the middle,
            //  with no room for them there, and it crosses one to it, or on its way to the edge.
            // Alone, and with each other way out of the square, as the way through it leaves where they meet.
            const others = topology
              .directions()
              .filter(
                (direction) => topology.neighbour(x, y, direction) !== null
              )
              .map((direction) => topology.offset(direction, x, y))
              .filter(([du, dv]) => du !== offset[0] || dv !== offset[1]);

            // Alone, and with up to three other ways out of the square.
            const sets: (readonly [number, number])[][] = [[]];

            others.forEach((other) =>
              sets
                .filter((set) => set.length < 3)
                .forEach((set) => sets.push([...set, other]))
            );

            sets.forEach((more, paired) => {
              const ways = [offset, ...more],
                junction = bankJunction(here, ways),
                half = roadHalf(here, offset, ways, junction ?? [0, 0]),
                bank = bankOf(here, offset)!,
                start = onBank(
                  bank.course,
                  bank.side,
                  (bank.from + bank.t) / 2
                ).point,
                // And on, along its bank to the edge, as far off every other river as a route keeps off the water:
                //  where another bends near it, coming in to the middle beside it or a neighbour's, its bank's
                //  pinched between them there instead (#1572).
                clear = Array.from(
                  { length: 11 },
                  (_, step) => step / 10
                ).every((t) => {
                  const [u, v] = onBank(
                    bank.course,
                    bank.side,
                    (bank.from + bank.t) / 2 + ((bank.t - bank.from) / 2) * t
                  ).point;

                  return here.rivers!.every(
                    (river) =>
                      river === bank.course ||
                      offTheDeck(river, u, v) >= OFF_THE_DECK
                  );
                }),
                sameSide =
                  junction !== null &&
                  Array.from({ length: 11 }, (_, step) => step / 10).every(
                    (t) =>
                      Math.min(
                        ...here.rivers!.map(
                          (river) =>
                            riverNear(
                              river,
                              cu +
                                junction[0] +
                                (start[0] - cu - junction[0]) * t,
                              cv +
                                junction[1] +
                                (start[1] - cv - junction[1]) * t
                            )[0]
                        )
                      ) >=
                      BANK_ROOM / 2
                  );

              if (paired === 0 && junction !== null && (!sameSide || !clear)) {
                pinched++;
              }

              if (
                sameSide &&
                half.points.some(([u, v]) =>
                  // Pinched on its way to the edge, still off its own river's water.
                  (clear ? here.rivers! : [bank.course]).some(
                    (river) => offTheDeck(river, u, v) < OFF_THE_DECK
                  )
                )
              ) {
                // Alone, never; with other ways pulling where they meet off its bank, now and then, over the middle:
                //  pinched or not, as a pinch excuses it only coming near another river, never its own.
                if (more.length === 0) {
                  wet.push(name);
                } else {
                  crossing++;
                }
              }

              if (sameSide) {
                halves++;
              }

              // No hairpin along it: no piece goes back further than a hundredth against the way it goes overall.
              const [su, sv] = half.points[0]!,
                [eu, ev] = half.points.at(-1)!,
                overall = Math.hypot(eu - su, ev - sv);

              if (
                overall > 0 &&
                half.points
                  .slice(1)
                  .some(
                    ([u, v], at) =>
                      ((u - half.points[at]![0]) * (eu - su) +
                        (v - half.points[at]![1]) * (ev - sv)) /
                        overall <
                      -0.01
                  )
              ) {
                hooked.push(
                  `${name}${more.length === 0 ? '' : ` with ${more.join(' ')}`}`
                );
              }

              // Paired with another way, back to back (as their lines from where the routes meet are, a pair's
              //  exactly opposite), the two halves leave where they meet as one curve: but where that can't keep off
              //  the river, where the half beside it eases onto its bank its own way.
              const meeting: [number, number] = [
                  cu + (junction ?? [0, 0])[0],
                  cv + (junction ?? [0, 0])[1],
                ],
                plain = leavingWay(here, offset, ways, {
                  sway: ROUTE_SWAY,
                  from: meeting,
                  end: (way) => bankEnd(here, way)?.point ?? null,
                });

              more.forEach((other) => {
                const theirs = leavingWay(here, other, ways, {
                  sway: ROUTE_SWAY,
                  from: meeting,
                  end: (way) => bankEnd(here, way)?.point ?? null,
                });

                if (
                  plain === null ||
                  theirs === null ||
                  plain[0] * theirs[0] + plain[1] * theirs[1] > -1 + 1e-9
                ) {
                  return;
                }

                pairs++;

                if (routeLeaving(here, offset, ways, meeting) === null) {
                  unpaired++;

                  return;
                }

                const [ou, ov] = roadHalf(here, other, ways, junction ?? [0, 0])
                    .ways[0]!,
                  [hu, hv] = half.ways[0]!;

                if (ou * hu + ov * hv > -0.999) {
                  parted.push(`${name} with ${more.join(' ')}`);
                }
              });
            });
          });
        }
      }
    });

    expect(
      `${topologyId}: where a river links two squares, a route between them leaves each at the same point, on their edge, going the same way, its bank's width off the river, and its half beside it stays off its water, alone or with up to three other ways, back to back with its other half where they're a way through and with no hairpin, but where its bank's pinched between two rivers`,
      [
        linked > 20,
        beside > linked / 2,
        // About 1 in 60 on the square grid's, 1 in 8 on the staggered grid's and 14 in 100 on the hexagons', whose
        //  rivers turn as sharply as 60° at a middle, over these bends.
        pinched < beside / 5,
        unmet.slice(0, 5),
        outside.slice(0, 5),
        wide.slice(0, 5),
        wet.slice(0, 5),
        hooked.slice(0, 5),
        parted.slice(0, 5),
        // Of a half's bank and its other half's, there's now and then no way both keep off the water as one curve
        //  (about 1 pair in 300 on the square grid's, 1 in 50 on the staggered grid's, 1 in 700 on the hexagons');
        //  but other ways never pull where they meet so far off its bank that its half crosses a river
        //  over the middle, as where they meet is where every half keeps off the water, where any is (#1554).
        unpaired < pairs / 40,
        crossing === 0,
      ],
      [true, true, true, [], [], [], [], [], [], true, true]
    );
    expect(
      `${topologyId}: each river's course through a square says which way it flows, as the river does`,
      [flows.every(Boolean), flowing > 0],
      [true, true]
    );
  }
);

// A straight river through the middle of a square from the west to the east.
{
  const river = (flow: number, v = 0.5): RiverPath => ({
      points: Array.from({ length: 9 }, (_, step): [number, number] => [
        0.5 + step / 8,
        v,
      ]),
      widths: Array(9).fill(RIVER_WIDTH),
      levels: Array(9).fill(0.1),
      flow,
    }),
    placeOf = (rivers: RiverPath[]) => ({
      centre: [0.5, 0.5] as const,
      toward: ([du, dv]: readonly [number, number]) =>
        [0.5 + du, 0.5 + dv] as const,
      outline: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ] as const,
      rivers,
      seed: 5,
    }),
    east = (flow: number) => {
      const end = bankEnd(placeOf([river(flow)]), [1, 0]);

      return end === null ? null : [round(end.point), round(end.way)];
    },
    bankless = {
      centre: [0.5, 0.5] as const,
      toward: ([du, dv]: readonly [number, number]) =>
        [0.5 + du, 0.5 + dv] as const,
      seed: 5,
    };

  expect(
    'a route beside a river leaves on its left bank as it flows (its points’ way, where it’s still), its width off it, along it',
    [east(1), east(-1), east(0)],
    [
      [
        [1, 0.5 - BANK_ROOM],
        [1, 0],
      ],
      [
        [1, 0.5 + BANK_ROOM],
        [1, 0],
      ],
      [
        [1, 0.5 - BANK_ROOM],
        [1, 0],
      ],
    ]
  );

  // From across the river, within reach of its bank (as beside a mountain's peak, on its ring 0.1 out), none: the route
  //  crosses it as any other does, rather than easing through its water onto the bank. From the bank's side of it, or
  //  out of its water at the middle, onto the bank.
  expect(
    'a route doesn’t ease through a river’s water onto its bank from across it',
    [
      bankHalf(placeOf([river(1)]), [1, 0], [0.5, 0.6], 8) === null,
      bankHalf(placeOf([river(1)]), [1, 0], [0.5, 0.38], 8) === null,
      bankHalf(placeOf([river(1)]), [1, 0], [0.5, 0.5], 8) === null,
    ],
    [true, false, false]
  );

  // Where its left bank would cross the edge more than `BANK_CORNER` past its end, its right bank.
  const nearCorner = (v: number, flow = 1) => {
    const course: RiverPath = {
        ...river(flow),
        points: Array.from({ length: 9 }, (_, step): [number, number] => [
          0.5 + step / 8,
          0.5 + (v - 0.5) * Math.sin((Math.PI * step) / 8),
        ]),
      },
      end = bankEnd(placeOf([course]), [1, 0]);

    return end === null ? null : end.point[1] > v;
  };

  expect(
    'where its left bank crosses the edge too far past its end, a route beside it keeps to its right',
    [
      nearCorner(0.5),
      nearCorner(0.1),
      nearCorner(0.9),
      nearCorner(0.9, -1),
      nearCorner(0.1, -1),
    ],
    [false, true, false, false, true]
  );

  // Between squares that share only a corner, laid as it was.
  expect(
    'a route to a square it shares only a corner with is laid as it was, beside a river or not',
    bankEnd(
      placeOf([
        {
          ...river(1),
          // Crossing the line between the middles 0.2 off the corner.
          points: Array.from({ length: 9 }, (_, step): [number, number] => [
            0.5 + step / 8 + 0.2 * Math.sin((Math.PI * step) / 8),
            0.5 + step / 8 - 0.2 * Math.sin((Math.PI * step) / 8),
          ]),
        },
      ]),
      [1, 1]
    ),
    null
  );

  // No river linking the squares that way: as it was, from the middle or where the routes meet.
  expect(
    'where no river links the squares, a route’s half is laid as it was',
    [
      bankEnd(placeOf([river(1)]), [0, 1]),
      JSON.stringify(roadHalf(placeOf([river(1)]), [0, 1], [[0, 1]])) ===
        JSON.stringify(roadHalf(bankless, [0, 1], [[0, 1]])),
      JSON.stringify(
        roadHalf(
          placeOf([river(1, 0.9)]),
          [1, 0],
          [
            [1, 0],
            [0, 1],
          ]
        )
      ) ===
        JSON.stringify(
          roadHalf(
            bankless,
            [1, 0],
            [
              [1, 0],
              [0, 1],
            ]
          )
        ),
    ],
    [null, true, true]
  );

  // A road east along the river and south across it: its routes meet on the bank the way east keeps to, and its half
  //  east keeps to that bank, off the water, to the edge, leaving where they meet back to back with the half south, so
  //  the way through is one smooth curve, and turning onto the bank by `EASE`.
  const place = placeOf([river(1)]),
    ways: [number, number][] = [
      [1, 0],
      [0, 1],
    ],
    junction = bankJunction(place, ways),
    half = roadHalf(place, [1, 0], ways, junction ?? [0, 0]),
    south = roadHalf(place, [0, 1], ways, junction ?? [0, 0]),
    [eu, ev] = half.ways[0]!,
    [su, sv] = south.ways[0]!;

  expect(
    'routes through a square a river runs through the middle of meet on the bank one along it keeps to, and it keeps to it, leaving where they meet as one smooth curve',
    [
      junction === null ? null : round(junction),
      round(half.points.at(-1)!),
      round(half.ways.at(-1)!),
      half.points
        .slice(Math.ceil((half.points.length - 1) * EASE))
        .every(([, v]) => Math.abs(v - (0.5 - BANK_ROOM)) < 1e-9),
      half.points.every(([, v]) => Math.abs(v - 0.5) >= OFF_THE_DECK),
      eu * su + ev * sv < -0.999,
      // Its first piece goes that way, give or take its length, not along the bank.
      ((half.points[1]![0] - half.points[0]![0]) * -su +
        (half.points[1]![1] - half.points[0]![1]) * -sv) /
        Math.hypot(
          half.points[1]![0] - half.points[0]![0],
          half.points[1]![1] - half.points[0]![1]
        ) >
        0.9,
    ],
    [[0, -BANK_ROOM], [1, 0.5 - BANK_ROOM], [1, 0], true, true, true, true]
  );

  // Eased onto its bank from where its routes meet a little off it, smoothly, over its first half (`EASE`): no step
  //  along it longer than twice another.
  const eased = roadHalf(place, [1, 0], ways, [0.06, -BANK_ROOM - 0.06]).points,
    steps = eased
      .slice(1)
      .map(([u, v], at) => Math.hypot(u - eased[at]![0], v - eased[at]![1]));

  expect(
    'a route beside a river is eased onto its bank from where its routes meet, smoothly',
    [
      round(eased[0]!),
      Math.max(...steps) <= Math.min(...steps) * 2,
      Math.abs(eased[1]![1] - (0.5 - BANK_ROOM)) > 0.03,
      Math.abs(eased[Math.ceil(eased.length / 2)]![1] - (0.5 - BANK_ROOM)) <
        1e-9,
    ],
    [round([0.56, 0.5 - BANK_ROOM - 0.06]), true, true, true]
  );

  // Where its routes meet across the river (as no square's do, but where its bank's pinched), it crosses to its bank,
  //  ending along the river: here, a river bending across the edge.
  const slanted = placeOf([
      {
        ...river(1),
        points: Array.from({ length: 9 }, (_, step): [number, number] => [
          0.5 + step / 8,
          0.5 + 0.15 * Math.sin((Math.PI * step) / 4),
        ]),
      },
    ]),
    pair: [number, number][] = [
      [1, 0],
      [-1, 0],
    ],
    across = roadHalf(slanted, [1, 0], pair, [0, BANK_ROOM]),
    end = bankEnd(slanted, [1, 0])!,
    middle = across.points[Math.ceil(across.points.length / 2)]!;

  expect(
    'where its routes meet across the river, a route beside it crosses to its bank, ending along the river',
    [
      round(across.points.at(-1)!),
      round(across.ways.at(-1)!),
      Math.abs(end.way[1]) > 0.1,
      // Curving across to it, not eased along it.
      Math.abs(
        riverNear(slanted.rivers[0]!, middle[0], middle[1])[0] - BANK_ROOM
      ) > 0.02,
      // Leaving where its routes meet towards where it leaves the square, not halfway there.
      JSON.stringify(round(across.ways[0]!)) !==
        JSON.stringify(
          round(roadHalf(bankless, [1, 0], pair, [0, BANK_ROOM]).ways[0]!)
        ),
    ],
    [round(end.point), round(end.way), true, true, true]
  );

  // A river bending at the middle, from the west and on to the north: a road along it west and north keeps to the
  //  bank inside the bend, where its routes meet clear of both rivers, and its halves keep off both.
  const bend = placeOf([
      { ...river(1, 0.5), points: river(1).points.map(([u, v]) => [1 - u, v]) },
      {
        ...river(-1),
        points: river(1).points.map(([u, v]) => [v, 1 - u]),
      },
    ]),
    bendWays: [number, number][] = [
      [-1, 0],
      [0, -1],
    ],
    meet = bankJunction(bend, bendWays),
    halves = bendWays.map(
      (way) => roadHalf(bend, way, bendWays, meet ?? [0, 0]).points
    );

  expect(
    'routes along a river bending at the middle meet clear of both its courses, and keep off its water',
    [
      meet !== null &&
        bend.rivers.every(
          (course) =>
            riverNear(course, 0.5 + meet[0], 0.5 + meet[1])[0] >=
            BANK_ROOM - 1e-9
        ),
      halves.every((points) =>
        points.every(([u, v]) =>
          bend.rivers.every(
            (course) => offTheDeck(course, u, v) >= OFF_THE_DECK
          )
        )
      ),
    ],
    [true, true]
  );

  // Flowing the other way round the bend, the road keeps to the bank inside it: its routes meet further out, where
  //  they're clear of both courses, and keep off both.
  const inner = placeOf(
      bend.rivers.map((course) => ({ ...course, flow: -course.flow! }))
    ),
    innerMeet = bankJunction(inner, bendWays),
    innerHalves = bendWays.map(
      (way) => roadHalf(inner, way, bendWays, innerMeet ?? [0, 0]).points
    );

  expect(
    'routes inside a bend at the middle meet clear of both its courses, and keep off its water, never doubling back',
    [
      innerMeet !== null && innerMeet[0] < 0 && innerMeet[1] < 0,
      innerMeet !== null &&
        inner.rivers.every(
          (course) =>
            riverNear(course, 0.5 + innerMeet[0], 0.5 + innerMeet[1])[0] >=
            BANK_ROOM - 1e-9
        ),
      innerHalves.every((points) =>
        points.every(([u, v]) =>
          inner.rivers.every(
            (course) => offTheDeck(course, u, v) >= OFF_THE_DECK
          )
        )
      ),
      // Never doubling back: each step goes on the way it's going, to the edge.
      innerHalves.every((points, index) =>
        points
          .slice(1)
          .every(
            ([u, v], at) =>
              (u - points[at]![0]) * bendWays[index]![0] +
                (v - points[at]![1]) * bendWays[index]![1] >
              -1e-9
          )
      ),
    ],
    [true, true, true, true]
  );

  // The way a route leaves where its routes meet is drawn to where each way leaves the square, beside a river or not.
  const pairOf = (
    end?: (way: readonly [number, number]) => [number, number] | null
  ) =>
    leavingWay(
      bankless,
      [1, 0],
      [
        [1, 0],
        [-1, 0],
      ],
      { sway: 0, from: [0.5, 0.3], ...(end === undefined ? {} : { end }) }
    );

  expect(
    'a route leaves where its routes meet towards where each way leaves the square, halfway or beside a river',
    [round(pairOf()!), round(pairOf(([du]) => (du === 1 ? [1, 0.3] : null))!)],
    // Halfway each way, from above the middle, the two lines are mirrored; with the way east leaving level with where
    //  the routes meet, the line between them turns from the way west's.
    (() => {
      const west = [-0.5 / Math.hypot(0.5, 0.2), 0.2 / Math.hypot(0.5, 0.2)],
        lu = 1 - west[0]!,
        lv = -west[1]!;

      return [
        [1, 0],
        round([lu / Math.hypot(lu, lv), lv / Math.hypot(lu, lv)]),
      ];
    })()
  );

  // A road across the river, south only: its routes meet a bank's width off it, as near the middle as that; and none
  //  meet off the middle of a square a river only reaches into.
  const crossing = bankJunction(place, [[0, 1]]);

  expect(
    'a road across a river meets a bank’s width off it; one by a river only reaching into the square, at its middle',
    [
      crossing === null ? null : round([Math.hypot(...crossing)]),
      bankJunction(placeOf([river(1, 0.9)]), [[1, 0]]),
    ],
    [[BANK_ROOM], null]
  );

  // A pool at the middle: its road crosses to it on a bridge, as it did.
  expect(
    'routes meet at the middle where the river pools there',
    bankJunction(
      placeOf([{ points: [[0.5, 0.5]], widths: [0.12], levels: [0.1] }]),
      [[1, 0]]
    ),
    null
  );
}

// On the land: a river from west to east along a row into the sea, with a road along it, across the world's seam, and
//  one across it.
const landOf = (
  topologyId: TopologyId,
  width: number,
  height: number,
  tileOf: (
    x: number,
    y: number
  ) => { terrain: string; improvements: string[]; city?: boolean }
) => {
  const land = new Land(
      new World({
        _: 'World',
        __: ['World', 'DataObject'],
        id: 'world',
        width,
        height,
        topologyId,
        tiles: Array.from({ length: width * height }, (_, at) => {
          const x = at % width,
            y = Math.floor(at / width),
            { terrain, improvements, city = false } = tileOf(x, y),
            water = terrain === 'Ocean';

          return {
            x,
            y,
            isWater: water,
            isLand: !water,
            goodyHut: null,
            city: city
              ? {
                  id: `City-${x}-${y}`,
                  name: 'Town',
                  growth: { size: 6 },
                  player: {},
                  improvements: [],
                }
              : null,
            units: [],
            improvements: improvements.map((_) => ({ _ })),
            terrain: { _: terrain, __: [terrain], features: [] },
          };
        }) as never,
      })
    ),
    laid = new Map<string, OverlayMesh | null>(),
    stage = {
      setChunk: (i: number, j: number, mesh: ChunkMesh) => void [i, j, mesh],
      setOverlay: (i: number, j: number, mesh: OverlayMesh | null) =>
        void laid.set(`${i},${j}`, mesh),
    } as unknown as Stage;

  land.queueAll(0, 0);
  land.build(stage, null);

  return { land, laid };
};

// How many points of the overlays are a bridge's walls.
const bridged = (laid: Map<string, OverlayMesh | null>): number => {
  const colours = Object.values(BRIDGE_COLOURS).map((css) => new Color(css));

  return [...laid.values()].reduce((count, mesh) => {
    if (mesh === null) {
      return count;
    }

    const c = mesh.colours;

    return (
      count +
      Array.from({ length: c.length / 3 }, (_, at) => at).filter((at) =>
        colours.some(
          ({ r, g, b }) =>
            Math.abs(c[at * 3]! - r) < 1e-4 &&
            Math.abs(c[at * 3 + 1]! - g) < 1e-4 &&
            Math.abs(c[at * 3 + 2]! - b) < 1e-4
        )
      ).length
    );
  }, 0);
};

// How far above the land the highest point of a route's colour `css` stands on the land `built`: its lift, give or
//  take how it's draped, where it's on the ground; more, where it's on a bridge's deck.
const raised = (built: ReturnType<typeof landOf>, css: string): number => {
  const { r, g, b } = new Color(css);
  let most = -Infinity;

  built.laid.forEach((mesh) => {
    if (mesh === null) {
      return;
    }

    for (let at = 0; at < mesh.positions.length / 3; at++) {
      if (
        Math.abs(mesh.colours[at * 3]! - r) < 1e-4 &&
        Math.abs(mesh.colours[at * 3 + 1]! - g) < 1e-4 &&
        Math.abs(mesh.colours[at * 3 + 2]! - b) < 1e-4
      ) {
        most = Math.max(
          most,
          mesh.positions[at * 3 + 1]! -
            built.land.heightAt(
              mesh.positions[at * 3]! + mesh.u,
              mesh.positions[at * 3 + 2]! + mesh.v
            )
        );
      }
    }
  });

  return most;
};

// How much more than its lift a route may stand over the land on the ground, as it's draped.
const DRAPED = 0.006;

// The longest step along a path but from or to a square's middle, where it starts and ends.
const jump = (path: [number, number][]) =>
  Math.max(
    ...path
      .slice(2, -1)
      .map(([u, v], at) =>
        Math.hypot(u - path[at + 1]![0], v - path[at + 1]![1])
      )
  );

(['square', 'hex-odd-r'] as TopologyId[]).forEach((topologyId) => {
  // The row wraps round the world's seam, from x 20 east to x 5, where it meets the sea: its road runs to its mouth.
  const width = 24,
    inRow = (x: number) => x >= 20 || x <= 5,
    terrainOf = (x: number, y: number) =>
      y === 8 && x === 6
        ? 'Ocean'
        : y === 8 && inRow(x)
        ? 'River'
        : 'Grassland',
    along = landOf(topologyId, width, 16, (x, y) => ({
      terrain: terrainOf(x, y),
      improvements: y === 8 && inRow(x) ? ['Road'] : [],
    })),
    railed = landOf(topologyId, width, 16, (x, y) => ({
      terrain: terrainOf(x, y),
      improvements: y === 8 && inRow(x) ? ['Road', 'Railroad'] : [],
    })),
    across = landOf(topologyId, width, 16, (x, y) => ({
      terrain: terrainOf(x, y),
      improvements:
        (y === 8 && inRow(x) && x !== 5) || (x === 1 && y >= 6 && y <= 10)
          ? ['Road']
          : [],
    }));

  expect(
    `${topologyId}: a road along a river keeps to one bank, across the world's seam too, meeting off each square's middle, and needs no bridge nor a deck's ramp, nor does a railroad; a road across it crosses on one`,
    [
      bridged(along.laid),
      [21, 22, 23, 0, 1, 2, 3].map((x) => along.land.junctionAt(x, 8) !== null),
      jump(along.land.roadPath(23, 8, 0, 8)!) < 0.1,
      bridged(railed.laid),
      raised(along, ROUTE_COLOURS.road) < LIFT.road + DRAPED,
      raised(railed, ROUTE_COLOURS.ballast) < LIFT.ballast + DRAPED,
      bridged(across.laid) > 0,
      raised(across, ROUTE_COLOURS.road) > LIFT.road + DRAPED,
    ],
    [
      0,
      [true, true, true, true, true, true, true],
      true,
      0,
      true,
      true,
      true,
      true,
    ]
  );
});

// A city on the river, in the row: the roads either side of it meet its streets on the bank, where its streets end,
//  not halfway, in the river, as its streets do; and a unit's path through it goes from one to the other without a
//  jump.
(['square', 'hex-odd-r'] as TopologyId[]).forEach((topologyId) => {
  const width = 24,
    inRow = (x: number) => x >= 20 || x <= 5,
    { land, laid } = landOf(topologyId, width, 16, (x, y) => ({
      terrain:
        y === 8 && x === 6
          ? 'Ocean'
          : y === 8 && inRow(x)
          ? 'River'
          : 'Grassland',
      improvements: y === 8 && inRow(x) && x !== 5 ? ['Road'] : [],
      city: y === 8 && x === 1,
    })),
    into = land.roadPath(0, 8, 1, 8)!,
    out = land.roadPath(1, 8, 2, 8)!;

  const [cu, cv] = land.layout.centre(1, 8),
    paving = new Color('#a39a88'),
    far = [...laid.values()].flatMap((mesh) =>
      mesh === null
        ? []
        : Array.from({ length: mesh.positions.length / 3 }, (_, at) => at)
            .filter(
              (at) =>
                Math.abs(mesh.colours[at * 3]! - paving.r) < 1e-4 &&
                Math.abs(mesh.colours[at * 3 + 1]! - paving.g) < 1e-4 &&
                Math.abs(mesh.colours[at * 3 + 2]! - paving.b) < 1e-4
            )
            .map((at): [number, number] => [
              mesh.positions[at * 3]! + mesh.u - cu,
              mesh.positions[at * 3 + 2]! + mesh.v - cv,
            ])
            // Its streets, out past its plaza, towards the edges.
            .filter(([u, v]) => Math.hypot(u, v) > 0.4)
    );

  expect(
    `${topologyId}: the roads into a city on a river meet its streets on the bank, off the river's deck, with no jump`,
    [
      Math.abs(into.at(-2)![1]) > OFF_THE_DECK,
      Math.abs(out[1]![1]) > OFF_THE_DECK,
      jump(into) < 0.1,
      jump(out) < 0.1,
      far.length > 0 && far.every(([, v]) => Math.abs(v) > 0.12),
    ],
    [true, true, true, true, true]
  );
});

// On a hex map, a road beside a river may cross the edge just past its corner, into the square that shares it: on the
//  debug page's world seeded 3, the road from (20, 8) to (21, 8) does, into (20, 7). That square's trees keep clear of
//  it as of its own roads, all that stands of them further than `LINE_CLEAR` and a little from it; they don't, without
//  knowing of it (the nearest 0.064 off).
{
  const { terrain } = generateWorld({
      topologyId: 'hex-odd-r',
      width: 64,
      height: 40,
      seed: 3,
      seen: 1,
    }),
    { land, laid } = landOf('hex-odd-r', 64, 40, (x, y) => ({
      terrain: x === 20 && y === 7 ? 'Forest' : terrain[y]![x]!,
      improvements: y === 8 && (x === 20 || x === 21) ? ['Road'] : [],
    })),
    [tu, tv] = land.layout.centre(21, 8),
    path = land
      .roadPath(20, 8, 21, 8)!
      .map(([u, v]): [number, number] => [tu + u, tv + v]),
    ownedBy = ([u, v]: readonly [number, number]) => {
      const [x, y] = land.layout.tileAt(u, v);

      return x === 20 && y === 7;
    },
    routes = [
      ...Object.values(ROUTE_COLOURS),
      ...Object.values(BRIDGE_COLOURS),
    ].map((css) => new Color(css)),
    // How far a point is from the road.
    off = (u: number, v: number) =>
      Math.min(
        ...path.slice(1).map(([bu, bv], index) => {
          const [au, av] = path[index]!,
            du = bu - au,
            dv = bv - av,
            t = Math.max(
              0,
              Math.min(1, ((u - au) * du + (v - av) * dv) / (du * du + dv * dv))
            );

          return Math.hypot(u - au - du * t, v - av - dv * t);
        })
      );
  let standing = 0,
    nearest = Infinity;

  laid.forEach((mesh) => {
    if (mesh === null) {
      return;
    }

    for (let at = 0; at < mesh.positions.length / 3; at++) {
      const u = mesh.positions[at * 3]! + mesh.u,
        v = mesh.positions[at * 3 + 2]! + mesh.v,
        c = mesh.colours;

      // What stands on the square, not what's laid on its ground, nor a route.
      if (
        ownedBy([u, v]) &&
        mesh.positions[at * 3 + 1]! - land.heightAt(u, v) >= 0.03 &&
        !routes.some(
          ({ r, g, b }) =>
            Math.abs(c[at * 3]! - r) < 1e-4 &&
            Math.abs(c[at * 3 + 1]! - g) < 1e-4 &&
            Math.abs(c[at * 3 + 2]! - b) < 1e-4
        )
      ) {
        standing++;
        nearest = Math.min(nearest, off(u, v));
      }
    }
  });

  expect(
    "on hexes, the trees of a square a road beside a river crosses the corner of keep clear of it, as of the square's own",
    [
      terrain[8]![20],
      terrain[8]![21],
      path.some(ownedBy),
      standing > 0,
      nearest > LINE_CLEAR + 0.02,
    ],
    ['River', 'River', true, true, true]
  );
}

// A river widened round a bend (#1906) past the widest a river is, kept off by all its width, as a mouth's flare that
//  wide isn't, by its middle line; and where it's not said which it is, as a mouth's.
{
  const path = (mouth?: boolean): RiverPath => ({
    points: [
      [0, 0],
      [1, 0],
    ],
    widths: [0.14, 0.14],
    levels: [0.05, 0.05],
    ...(mouth === undefined ? {} : { mouth }),
  });

  expect(
    'a river widened round a bend past the widest is kept off by all its width; a mouth that wide by its middle line, as one not said to be either',
    round([
      offTheWater(path(false), 0.5, 0.3),
      offTheWater(path(true), 0.5, 0.3),
      offTheWater(path(), 0.5, 0.3),
    ]),
    round([0.3 - (0.14 - RIVER_WIDTH), 0.3, 0.3])
  );
}

if (failures.length > 0) {
  console.log(
    `FAIL banks: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}`
  );
  process.exitCode = 1;
} else {
  console.log(`PASS banks (${checks} checks)`);
}
