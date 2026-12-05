// What covers the land by where it lies (docs/3d-renderer.md §4.3, `terrain/cover.ts`): bare rock where it's steep,
//  snow high up, wet ground at the waterline.
//  - Each rises from none to whole between its numbers, and not elsewhere.
//  - Rock's texture is laid from above on gentle ground, from the side a steep slope faces, and from both between.
//  - On a generated world of each grid: snow lies on mountains, or a peak's shoulder beside one, more towards the
//    poles; rock on mountains' flanks and the steepest hills, and on the foot of a mountain or a hill where it reaches
//    into a neighbour, but nowhere else; wet ground on plenty of the land beside water, and nowhere else, never on a
//    swamp or a river inland, however low. Rock's texture, laid from three sides, stretches less on the steepest rock
//    than laid flat, and never more than it does on a slope facing a corner.
//  - On made-up worlds of each grid: a swamp inland is never wet; a sea beside a square never seen is all water to
//    its edge; on a coast, under the sea, the share of water is the sea floor's sand's, weighed as the surfaces are,
//    and above it, none of the sea floor's sand or colour, but the land's own, down to the water (#1508).

import generateWorld from '@civ-clone/ui-map-3d/debug/generateWorld';
import topologyFor from '@civ-clone/ui-client/lib/topologyFor';
import groundLayoutFor from '@civ-clone/ui-map-3d/layouts';
import createRelief, {
  SEA_FLOOR_FADE,
} from '@civ-clone/ui-map-3d/terrain/relief';
import { buildChunk, chunkGrid } from '@civ-clone/ui-map-3d/terrain/chunks';
import { SHORE, shoreClear, shoreFoam } from '@civ-clone/ui-map-3d/water';
import landMaterial from '@civ-clone/ui-map-3d/landMaterial';
import {
  COVER,
  coverGlsl,
  iceFace,
  latitudeOf,
  rockFacing,
  fromWater,
  rockness,
  smooth,
  snowiness,
  wetness,
} from '@civ-clone/ui-map-3d/terrain/cover';
import { SURFACES } from '@civ-clone/ui-models-builtin/terrain';
import { TopologyName } from '@civ-clone/ui-client/lib/topologyFor';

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

const round = (value: number): number => Math.round(value * 1000) / 1000;

expect(
  'rock: none on level ground or gently sloping, whole where it’s steep, more the steeper',
  [
    rockness(1),
    rockness(COVER.rockFrom),
    rockness(COVER.rockTo),
    rockness(0.5),
    rockness(0.93) > rockness(0.95),
  ],
  [0, 0, 1, 1, true]
);

// On ground that isn't rock already (#1511), only steeper: a slope of 25° that's mostly rock on a mountain is none on
//  a hill's grass; one of 45°, rock on either; and between, by how much of its surface is rock.
expect(
  'rock on ground that isn’t rock already: only where it’s steeper, from about 28°; between, by how rocky it is; and never on sand',
  [
    rockness(COVER.softFrom, 0),
    rockness(COVER.softTo, 0),
    rockness(Math.cos((25 * Math.PI) / 180), 0),
    rockness(Math.cos((25 * Math.PI) / 180), 1) > 0.5,
    rockness(Math.cos((45 * Math.PI) / 180), 0),
    rockness(Math.cos((25 * Math.PI) / 180), 0.5) > 0,
    rockness(Math.cos((25 * Math.PI) / 180), 0.5) <
      rockness(Math.cos((25 * Math.PI) / 180), 1),
    // Sand's never rock, however steep: a dune's side.
    rockness(Math.cos((45 * Math.PI) / 180), 0, 1),
    rockness(Math.cos((45 * Math.PI) / 180), 0, 0.75) <
      rockness(Math.cos((45 * Math.PI) / 180), 0, 0),
    // But a mountain's foot beside a desert, half sand, as rocky as ever.
    rockness(Math.cos((45 * Math.PI) / 180), 0, 0.5) ===
      rockness(Math.cos((45 * Math.PI) / 180), 0, 0),
  ],
  [0, 1, 0, true, 1, true, true, 0, true, true]
);

// An ice sheet's cliffs (#1366): its snow is never rock, however steep, from `iceTo` of the ground, and less from
//  `iceFrom`; its steep faces are bare ice instead, as much as there's snow, and none on level ice or with too little.
const steep = Math.cos((45 * Math.PI) / 180),
  slope = Math.cos((30 * Math.PI) / 180),
  between = (COVER.iceFrom + COVER.iceTo) / 2;

expect(
  'an ice sheet’s steep faces are bare ice, not rock; level ice and a little snow are none',
  [
    rockness(steep, 0, 0, COVER.iceTo),
    rockness(steep, 0, 0, COVER.iceFrom),
    rockness(steep, 0, 0, between) > 0,
    rockness(steep, 0, 0, between) < rockness(steep, 0, 0, 0),
    iceFace(steep, COVER.iceTo),
    iceFace(COVER.softFrom, 1),
    iceFace(1, 1),
    iceFace(steep, COVER.iceFrom),
    iceFace(slope, between) > 0,
    iceFace(slope, between) < iceFace(slope, 1),
  ],
  [0, 1, true, true, 1, 0, 0, 0, true, true]
);

// A normal tilted `degrees` from upright towards `facing` (0 east, 90 south), as `[east, up, south]`.
const tilted = (degrees: number, facing: number): [number, number, number] => {
  const tilt = (degrees * Math.PI) / 180,
    turn = (facing * Math.PI) / 180;

  return [
    Math.sin(tilt) * Math.cos(turn),
    Math.cos(tilt),
    Math.sin(tilt) * Math.sin(turn),
  ];
};

// How far a slope facing a corner is tilted, whose normal is as far along each of east, up and south: about 54.7°.
const corner = (Math.acos(1 / Math.sqrt(3)) * 180) / Math.PI;

// How much rock's texture is stretched where the ground's normal is `normal`, at most, laid flat or laid from three
//  sides: laid from one side, the ground's stretched by one over its normal's part along it, each weighed.
const stretchFlat = (normal: [number, number, number]): number => 1 / normal[1],
  stretchFacing = (normal: [number, number, number]): number =>
    rockFacing(normal).reduce(
      (total, weight, axis) =>
        weight === 0 ? total : total + weight / Math.abs(normal[axis] ?? 1),
      0
    );

expect(
  'rock’s texture: laid from above on level ground and where it’s too gentle for much rock; from the side a sheer face faces, whichever way; equally from above and the side at 45°, more from the side the steeper; its shares adding up to 1',
  [
    rockFacing([0, 1, 0]),
    rockFacing(tilted(15, 30)),
    [0, 90, 180, 270].map((facing) =>
      rockFacing(tilted(90, facing)).map(round)
    ),
    rockFacing(tilted(45, 0)).map(round),
    rockFacing(tilted(60, 0))[0] > rockFacing(tilted(50, 0))[0],
    rockFacing(tilted(corner, 45)).map(round),
    [0, 20, 35, 50, 65, 80].every((degrees) =>
      [0, 30, 45, 100, 200, 315].every(
        (facing) =>
          Math.abs(
            rockFacing(tilted(degrees, facing)).reduce((a, b) => a + b) - 1
          ) < 1e-9
      )
    ),
  ],
  [
    [0, 1, 0],
    [0, 1, 0],
    [
      [1, 0, 0],
      [0, 0, 1],
      [1, 0, 0],
      [0, 0, 1],
    ],
    [0.5, 0.5, 0],
    true,
    [0.333, 0.333, 0.333],
    true,
  ]
);

expect(
  'rock’s texture laid from three sides: as stretched as laid flat on gentle ground; far less on a steep face, which laid flat stretches 2.3 times; never more than √3 times, on a slope facing a corner',
  [
    round(stretchFacing(tilted(15, 0))) === round(stretchFlat(tilted(15, 0))),
    round(stretchFlat(tilted(64, 0))),
    stretchFacing(tilted(64, 0)) < 1.2,
    round(stretchFacing(tilted(corner, 45))),
    Math.max(
      ...[20, 35, 50, 65, 80, 89].flatMap((degrees) =>
        [0, 15, 30, 45, 60, 100, 200, 315].map((facing) =>
          stretchFacing(tilted(degrees, facing))
        )
      )
    ) <=
      Math.sqrt(3) + 1e-3,
  ],
  [true, 2.281, true, 1.732, true]
);

expect(
  'snow: none below the snowline, whole a little above it, on level ground; the snowline lower towards the poles; none where it’s steep',
  [
    snowiness(COVER.snowAtEquator, 1, 0),
    round(snowiness(COVER.snowAtEquator + COVER.snowDeepens, 1, 0)),
    snowiness(COVER.snowAtPoles, 1, 1),
    round(snowiness(COVER.snowAtPoles + COVER.snowDeepens, 1, 1)),
    snowiness(COVER.snowAtEquator - 0.01, 1, 1) > 0,
    snowiness(1, COVER.snowSlips, 0),
  ],
  [0, 1, 0, 1, true, 0]
);

// Wet by how far from the waterline: level ground a little over the water is as far from it as its height over
//  `wetLevel`, and a slope of 30° as its height over tan 30°.
expect(
  'wet: none inland, whole at the water’s edge, none above the waterline; on level ground just over the water, none, and on a slope at the same height, nearly whole',
  [
    wetness(0, 0, 1),
    wetness(0, COVER.wetFrom, 1),
    wetness(0, COVER.wetTo, 1),
    wetness(-0.01, 1, 1),
    wetness(COVER.wetUpTo, 1, 0.5),
    wetness(0.002, 1, 1),
    wetness(0.002, 1, Math.cos(Math.PI / 6)) > 0.9,
    round(fromWater(0.002, 1)),
    Math.abs(
      fromWater(0.002, Math.cos(Math.PI / 6)) - 0.002 / Math.tan(Math.PI / 6)
    ) < 1e-9,
  ],
  [0, 0, 1, 1, 0, 0, true, 0.1, true]
);

expect(
  'latitude: 0 at the equator, 1 at the poles, the same a period on, above or below, as every copy of the world is',
  [
    latitudeOf(25, 50),
    latitudeOf(0, 50),
    latitudeOf(50, 50),
    [12.5, 37.5, 3, 47].every(
      (v) =>
        latitudeOf(v, 50) === latitudeOf(v + 50, 50) &&
        latitudeOf(v, 50) === latitudeOf(v - 50, 50) &&
        latitudeOf(v, 50) === latitudeOf(v + 150, 50)
    ),
    latitudeOf(-25, 50),
  ],
  [0, 1, 1, true, 0]
);

// Made-up worlds on each grid, 12 by 10:
//  - a swamp inland, as low as land goes, with no water anywhere: never wet;
//  - a sea beside a square never seen: all water, to its edge, every way round it;
//  - a coast of grassland and sea: under the sea, how much of the ground's blended from water is how much of it is the
//    sea floor's sand, weighed as the surfaces are; above it, none, and the land's own colour; between, evenly, as the
//    fade has it (`SEA_FLOOR_FADE`, #1508).
(['square', 'staggered-iso', 'hex-odd-r'] as TopologyName[]).forEach(
  (topologyId) => {
    const width = 12,
      height = 10,
      topology = topologyFor({ width, height, topologyId }),
      layout = groundLayoutFor({
        width,
        height,
        topologyId,
        wrapsY: topology.wrapsY(),
      }),
      reliefOf = (terrainAt: (x: number, y: number) => string) =>
        createRelief({
          layout,
          source: {
            width,
            height,
            wrapsY: topology.wrapsY(),
            terrainAt,
            waterAt: (x, y) => terrainAt(x, y) === 'Ocean',
            neighbours: (x, y) =>
              topology
                .directions()
                .map((direction) => topology.neighbour(x, y, direction))
                .filter(
                  (square): square is [number, number] => square !== null
                ),
          },
        }),
      swampy = reliefOf((x, y) =>
        x >= 4 && x <= 7 && y >= 3 && y <= 6 ? 'Swamp' : 'Grassland'
      ),
      frontier = reliefOf((x, y) => (x === 6 && y === 5 ? 'Unknown' : 'Ocean')),
      coast = reliefOf((x) => (x >= 6 ? 'Ocean' : 'Grassland')),
      sand = SURFACES.indexOf('sand'),
      [aroundU, aroundV] = layout.centre(6, 5),
      [farU, farV] = layout.centre(width - 1, height - 1),
      // Grassland's colour, as the land is inland of the coast, and the sea floor's, out at sea.
      inland = coast.sample(...layout.centre(1, 5)).colour,
      deepSea = coast.sample(...layout.centre(9, 5)).colour,
      wetInland: number[] = [],
      notAllWater: string[] = [],
      unlikeSand: string[] = [],
      floorAbove: string[] = [];
    // How many points of the coast above the sea there are, and in the fade, so there's something to check.
    let coastAbove = 0,
      fading = 0;

    // Every point over the world, a fifth of a square apart, and round the square never seen.
    for (let u = 0; u <= farU + 0.5; u += 0.2) {
      for (let v = 0; v <= farV + 0.5; v += 0.2) {
        const swamp = swampy.sample(u, v),
          shore = coast.sample(u, v);

        // However level: no water to be wet by.
        if (wetness(swamp.height, swamp.shore, 1) > 0) {
          wetInland.push(u, v);
        }

        // The sea floor's sand, as much as the water's share of the blend, faded evenly from all of it under the sea to
        //  none above.
        if (
          Math.abs(
            shore.shore * (1 - smooth(-SEA_FLOOR_FADE, 0, shore.height)) -
              (shore.surfaces[sand] ?? 0)
          ) > 1e-6
        ) {
          unlikeSand.push(`${u},${v}`);
        }

        // Its colour, as much the sea floor's as its surface is the floor's sand, and the rest grassland's: the colour
        //  and the surfaces are weighed alike, so the colour fades as the surfaces do.
        //  (Not within it, rather than past it, so a colour that's no number fails too.)
        if (
          shore.colour.some(
            (part, at) =>
              !(
                Math.abs(
                  part -
                    ((inland[at] ?? 0) +
                      (shore.surfaces[sand] ?? 0) *
                        ((deepSea[at] ?? 0) - (inland[at] ?? 0)))
                ) <= 1e-6
              )
          )
        ) {
          unlikeSand.push(`colour ${u},${v}`);
        }

        if (shore.height > -SEA_FLOOR_FADE && shore.height < 0) {
          fading++;
        }

        if (shore.height >= 0 && shore.shore > 0) {
          coastAbove++;
        }

        if (
          shore.height >= 0 &&
          shore.shore > 0 &&
          ((shore.surfaces[sand] ?? 0) > 1e-6 ||
            shore.colour.some(
              (part, at) => Math.abs(part - (inland[at] ?? 0)) > 1e-6
            ))
        ) {
          floorAbove.push(`${u},${v}`);
        }
      }
    }

    for (let turn = 0; turn < 64; turn++) {
      [0.3, 0.5, 0.7, 0.9, 1.1].forEach((reach) => {
        const angle = (turn / 64) * Math.PI * 2,
          u = aroundU + Math.cos(angle) * reach,
          v = aroundV + Math.sin(angle) * reach,
          sample = frontier.sample(u, v);

        if (!sample.unseen && Math.abs(sample.shore - 1) > 1e-6) {
          notAllWater.push(`${u},${v}: ${sample.shore}`);
        }
      });
    }

    // The sea's edge (`SHORE`, #1508): along a row across a coast of each land, how wide the foam is, and the water
    //  clear over the land, by how steeply the land under it falls away, from its heights a mesh point (an eighth)
    //  either side, as the sea reads them; and how wide the foam was by depth alone (under 0.01 deep). From the middle
    //  of the last square of land, so a swamp's pools inland (`POOLS`), which keep off the coast, aren't counted.
    const span = 1 / 8,
      step = 0.002,
      [rowFrom, row] = layout.centre(5, 5),
      [rowTo] = layout.centre(9, 5),
      edges = (['Swamp', 'Grassland', 'Hills'] as const).map((kind) => {
        const relief = reliefOf((x) => (x >= 6 ? 'Ocean' : kind)),
          at = (u: number, v: number) => relief.sample(u, v).height;
        let foam = 0,
          clear = 0,
          byDepth = 0;

        for (let u = rowFrom; u <= rowTo; u += step) {
          const depth = -at(u, row);

          if (depth > 0) {
            const falls =
              Math.hypot(
                at(u + span, row) - at(u - span, row),
                at(u, row + span) - at(u, row - span)
              ) /
              (2 * span);

            foam += shoreFoam(depth, falls) > SHORE.foamShare / 2 ? step : 0;
            clear += shoreClear(depth, falls) > 0.5 ? step : 0;
            byDepth += depth < 0.01 ? step : 0;
          }
        }

        return { kind, foam, clear, byDepth };
      });

    // About 0.035 to 0.045 of foam, and 0.015 to 0.02 clear, on every grid; by depth alone, the foam was about 0.04 on a
    //  hill's shore, 0.08 on grassland's and 0.16 to 0.2 on a swamp's.
    expect(
      `${topologyId}: the sea's foam, and the water clear over the land under it, each about as wide along a swamp's gently shelving shore as along grassland's or a hill's`,
      edges.map(
        ({ foam, clear }) =>
          foam > 0.025 && foam < 0.06 && clear > 0.008 && clear < 0.03
      ),
      [true, true, true]
    );
    expect(
      `${topologyId}: a swamp's shore's foam no wider than a hill's by a third, where by depth alone it was over two and a half times as wide`,
      [
        edges[0]!.foam < edges[2]!.foam * 1.33,
        // About 2.9 to 3.8 times; over 3 before hills were knolls (#1516).
        edges[0]!.byDepth > edges[2]!.byDepth * 2.5,
      ],
      [true, true]
    );

    expect(
      `${topologyId}: a swamp inland, as low as land goes, is never wet; a sea beside a square never seen is all water to its edge; on a coast under the sea, how much of the ground's blended from water is how much is the sea floor's sand, above it none of the sea floor's sand or colour, and evenly between`,
      [
        wetInland.slice(0, 4),
        notAllWater.slice(0, 3),
        unlikeSand.slice(0, 3),
        floorAbove.slice(0, 3),
        coastAbove > 0 && fading > 0,
      ],
      [[], [], [], [], true]
    );
  }
);

// A generated world of each grid, its land as drawn: every point of every chunk, with the square it's on.
(['square', 'staggered-iso', 'hex-odd-r'] as TopologyName[]).forEach(
  (topologyId) => {
    const width = 80,
      height = 50,
      { topology, layout, terrain } = generateWorld({
        topologyId,
        width,
        height,
        seed: 1,
        seen: 1,
      }),
      terrainAt = (x: number, y: number): string =>
        terrain[((y % height) + height) % height]?.[
          ((x % width) + width) % width
        ] ?? 'Unknown',
      neighbours = (x: number, y: number): [number, number][] =>
        topology
          .directions()
          .map((direction) => topology.neighbour(x, y, direction))
          .filter((square): square is [number, number] => square !== null),
      relief = createRelief({
        layout,
        source: {
          width,
          height,
          wrapsY: topology.wrapsY(),
          terrainAt,
          waterAt: (x, y) => terrainAt(x, y) === 'Ocean',
          neighbours,
        },
      }),
      grid = chunkGrid(layout, height),
      extent = grid.chunksV * grid.stepsV * grid.spacingV,
      // By terrain: how many points, and how many snowy, rocky and wet.
      counts = new Map<
        string,
        { points: number; snow: number; rock: number; wet: number }
      >(),
      wetFar: string[] = [],
      rockFar: string[] = [],
      // The most rock at an ice sheet's foot, beside no mountain or hill.
      iceFoot = 0.35,
      snowFar: string[] = [],
      // How much rock's texture is stretched, where it's rock: laid flat, and laid from three sides.
      flat: number[] = [],
      facing: number[] = [];
    let coastPoints = 0,
      coastWet = 0,
      polarSnow = 0,
      polarMountains = 0,
      tropicalSnow = 0,
      tropicalMountains = 0;

    for (let j = 0; j < grid.chunksV; j++) {
      for (let i = 0; i < grid.chunksU; i++) {
        const chunk = buildChunk(grid, relief, i, j);

        for (let point = 0; point < chunk.shore.length; point++) {
          const u = chunk.u + (chunk.positions[point * 3] ?? 0),
            v = chunk.v + (chunk.positions[point * 3 + 2] ?? 0),
            up = chunk.positions[point * 3 + 1] ?? 0,
            upright = chunk.normals[point * 3 + 1] ?? 1,
            normal: [number, number, number] = [
              chunk.normals[point * 3] ?? 0,
              upright,
              chunk.normals[point * 3 + 2] ?? 0,
            ],
            latitude = latitudeOf(v, extent),
            [x, y] = layout.tileAt(u, v),
            name = terrainAt(x, y),
            snow = snowiness(up, upright, latitude),
            // How much of its surface is rock already: the fourth of the first four (`SURFACES`).
            surfaced =
              [0, 1, 2, 3].reduce(
                (sum, at) =>
                  sum +
                  (chunk.surfacesA[point * 4 + at] ?? 0) +
                  (chunk.surfacesB[point * 4 + at] ?? 0),
                0
              ) || 1,
            // Sand and snow (an ice sheet's), which are never rock, as the shader has them.
            rock = rockness(
              upright,
              (chunk.surfacesA[point * 4 + 3] ?? 0) / surfaced,
              (chunk.surfacesA[point * 4 + 2] ?? 0) / surfaced,
              (chunk.surfacesB[point * 4] ?? 0) / surfaced
            ),
            wet = wetness(up, (chunk.shore[point] ?? 0) / 255, upright),
            count = counts.get(name) ?? { points: 0, snow: 0, rock: 0, wet: 0 };

          if (rock > 0.5) {
            flat.push(stretchFlat(normal));
            facing.push(stretchFacing(normal));
          }

          count.points++;
          count.snow += snow > 0.5 ? 1 : 0;
          count.rock += rock > 0.5 ? 1 : 0;
          count.wet += wet > 0.5 ? 1 : 0;
          counts.set(name, count);

          if (name === 'Mountains') {
            if (latitude > 0.5) {
              polarMountains++;
              polarSnow += snow > 0.5 ? 1 : 0;
            } else {
              tropicalMountains++;
              tropicalSnow += snow > 0.5 ? 1 : 0;
            }
          }

          // Rock only on mountains or hills, or a square beside one; snow only on mountains, or beside one, where a
          //  peak's shoulder reaches.
          const square = [
            ((x % width) + width) % width,
            ((y % height) + height) % height,
          ] as [number, number];

          // An ice sheet's foot, where its edge falls to the land or the sea below, is as steep, and a little rock
          //  shows there where its snow runs out, and at its cliff's edge where the sea floor's sand blends in: at most
          //  `iceFoot` (about 0.33 at most, on all three grids, #1366).
          const iced = (terrain: string) =>
              ['Arctic', 'Glacier'].includes(terrain),
            around = [square, ...neighbours(...square)].map(([nx, ny]) =>
              terrainAt(nx, ny)
            );

          if (
            rock > (around.some(iced) ? iceFoot : 0) &&
            !around.some((terrain) => ['Mountains', 'Hills'].includes(terrain))
          ) {
            rockFar.push(`${name} at ${u},${v}`);
          }

          if (
            snow > 0 &&
            ![square, ...neighbours(...square)].some(
              ([nx, ny]) => terrainAt(nx, ny) === 'Mountains'
            )
          ) {
            snowFar.push(`${name} at ${u},${v}`);
          }

          // Wet only on water, or on a square beside it; and how much of the land beside it is.
          const coast =
            name !== 'Ocean' &&
            neighbours(...square).some(
              ([nx, ny]) => terrainAt(nx, ny) === 'Ocean'
            );

          if (wet > 0 && name !== 'Ocean' && !coast) {
            wetFar.push(`${name} at ${u},${v}`);
          }

          if (coast) {
            coastPoints++;
            coastWet += wet > 0.5 ? 1 : 0;
          }
        }
      }
    }

    // The stretch at a share of the way through, from least to most.
    const at = (stretches: number[], share: number): number =>
      [...stretches].sort((a, b) => a - b)[
        Math.floor((stretches.length - 1) * share)
      ] ?? 0;

    // On worlds of every seed tried, laid flat: about 1.2 or less for half, 1.6 or less for nine in ten, up to about
    //  2.3; laid from three sides, about 1.22 (a little more), 1.45, up to √3.
    expect(
      `${topologyId}: rock's texture, laid from three sides, stretches about as much as laid flat on most rock, less on the steepest tenth, and never more than √3 times, where laid flat it reaches over 2`,
      [
        at(facing, 0.5) < at(flat, 0.5) + 0.03,
        at(facing, 0.9) < at(flat, 0.9) - 0.08,
        at(facing, 1) <= Math.sqrt(3) + 1e-3,
        at(flat, 1) > 2,
      ],
      [true, true, true, true]
    );

    const share = (name: string, of: 'snow' | 'rock' | 'wet'): number => {
      const count = counts.get(name);

      return count === undefined ? 0 : count[of] / count.points;
    };

    expect(
      `${topologyId}: snow lies on mountains, or a peak's shoulder beside one, more of them towards the poles; rock on mountains' flanks, a little on hills, and nowhere but on them or the foot of one reaching into a neighbour, or a little at an ice sheet's foot; wet ground on plenty of the land beside water, and nowhere else, never on a swamp or a river inland`,
      [
        snowFar.slice(0, 3),
        share('Mountains', 'snow') > 0,
        polarMountains === 0 ||
          tropicalMountains === 0 ||
          polarSnow / polarMountains > tropicalSnow / tropicalMountains,
        share('Mountains', 'rock') > 0.05,
        share('Hills', 'rock') < share('Mountains', 'rock'),
        rockFar.slice(0, 3),
        // About 2 to 3 in a hundred, on worlds of every seed tried (4 to 6 before it was a band along the water, #1508):
        //  at least 1.
        coastWet / coastPoints > 0.01,
        wetFar.slice(0, 3),
      ],
      [[], true, true, true, true, [], true, []]
    );
  }
);

// Wet ground as it's drawn (#1508): the land's shader is wet by how far from the water the ground is, as `wetness` is,
//  with the same numbers, and shines as a sheen, rougher and smoother than at 0.3.
{
  const { material } = landMaterial({ u: 10, v: null }, 10),
    shader = {
      uniforms: {},
      vertexShader: '#include <begin_vertex>',
      fragmentShader:
        '#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>',
    };

  material.onBeforeCompile(shader as never, undefined as never);

  expect(
    'the land is drawn wet by how far from the water it is, and rocky by how much of it is rock already, as its tested copies are, with their numbers, and shines as a sheen',
    [
      coverGlsl.includes(
        `float fromWater = max(0.0, height) / max(${COVER.wetLevel}, rises);`
      ),
      coverGlsl.includes(
        `smoothstep(${COVER.wetNear}, ${COVER.wetFar}, fromWater)`
      ),
      shader.fragmentShader.includes(
        'float wetShare = coverWet(vHeight, vShore, groundNormal.y) * seen;'
      ),
      shader.fragmentShader.includes(
        'float rockShare = coverRock(groundNormal.y, rocky, sandy, snowy) * seen;'
      ),
      shader.fragmentShader.includes(
        'float snowy = vSurfacesB.x / max(surfaceTotal, 1e-6);'
      ),
      shader.fragmentShader.includes(
        'float iceShare = coverIce(groundNormal.y, snowy) * seen;'
      ),
      coverGlsl.includes(
        `return (1.0 - smoothstep(${COVER.softTo}, ${COVER.softFrom}, upright)) * smoothstep(${COVER.iceFrom}, ${COVER.iceTo}, snowy);`
      ),
      coverGlsl.includes(
        `* (1.0 - smoothstep(${COVER.iceFrom}, ${COVER.iceTo}, snowy));`
      ),
      shader.fragmentShader.includes(
        'float sandy = vSurfacesA.z / max(surfaceTotal, 1e-6);'
      ),
      shader.fragmentShader.includes(
        'float rocky = vSurfacesA.w / max(surfaceTotal, 1e-6);'
      ),
      coverGlsl.includes(
        `mix(${COVER.softTo}, ${COVER.rockTo}, rocky),\n    mix(${COVER.softFrom}, ${COVER.rockFrom}, rocky),`
      ),
      shader.fragmentShader.includes(
        `groundTilt *= 1.0 - ${COVER.wetSmooths} * wetShare;`
      ),
      shader.fragmentShader.includes(
        `roughnessFactor = mix(surface.a, ${COVER.wetRoughness}, wetShare);`
      ),
    ],
    [
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
    ]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL cover: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS cover (${checks} checks)\n`);
