// Lakes on the 3D map (#1509), without a GPU to draw them:
//  - a lake is a body of water no more than `LAKE_MOST` squares, joined as the topology's neighbours are, with no
//    square never seen beside it (`lakesOf`);
//  - on each grid, the land's points say how much of their water is a lake's: all of it in a lake and down a river's
//    channel to it, none at sea or inland; a lake's floor is deeper at its middle than the sea's at its shore;
//  - a square seen that closes a lake in, or joins it to the sea, changes the lake's squares, though their terrain
//    hasn't;
//  - the sea's surface writes each point's lake share where its shader reads it, and draws a lake in a river's colours
//    with less foam and a wider clear band, as its tested copies (`shoreFoam`, `shoreClear`) do with the same numbers;
//  - a river's water reads the same share at a mouth, to come to a lake's colour rather than the sea's.

import { Color, DataUtils, ShaderLib, Vector3 } from 'three';
import topologyFor, { Topology } from '@civ-clone/ui-client/lib/topologyFor';
import groundLayoutFor from '@civ-clone/ui-map-3d/layouts';
import createRelief, {
  ReliefSource,
} from '@civ-clone/ui-map-3d/terrain/relief';
import {
  LAKE_FLOOR,
  LAKE_MOST,
  lakesOf,
} from '@civ-clone/ui-map-3d/terrain/lakes';
import { seaFloor } from '@civ-clone/ui-models-builtin/terrain';
import Water, {
  LAKE,
  SHORE,
  SUN,
  shoreClear,
  shoreFoam,
} from '@civ-clone/ui-map-3d/water';
import { ChunkMesh } from '@civ-clone/ui-map-3d/terrain/chunks';
import {
  RIVER_WATER,
  riverHidden,
  riverMaterial,
} from '@civ-clone/ui-map-3d/riverMaterial';
import { glslNumber } from '@civ-clone/ui-map-3d/terrain/cover';
import { TopologyId } from '@civ-clone/ui-protocol/topology';
import generateWorld from '@civ-clone/ui-map-3d/debug/generateWorld';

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

// `lakesOf` on a line of squares, each joined to the next: water and never seen as given.
{
  const line = (water: string, edged = false): boolean[] =>
      lakesOf(
        [...water].map((square) => square === '~'),
        [...water].map((square) => square === '?'),
        (at) => [at - 1, at + 1].filter((n) => n >= 0 && n < water.length),
        edged ? (at) => at === 0 || at === water.length - 1 : undefined
      ),
    marked = (lake: boolean[]): string =>
      lake.map((isLake) => (isLake ? 'L' : '.')).join('');

  expect(
    'a body of water closed in by land, no bigger than the most, is a lake; a bigger one, one beside a square never seen, and land are not',
    [
      marked(line('#~~#')),
      marked(line(`#${'~'.repeat(LAKE_MOST)}#`)),
      marked(line(`#${'~'.repeat(LAKE_MOST + 1)}#`)),
      marked(line('#~~?')),
      marked(line('~~#~#')),
      marked(line('~~#~#', true)),
      marked(line('#~#~~', true)),
    ],
    [
      '.LL.',
      `.${'L'.repeat(LAKE_MOST)}.`,
      '.'.repeat(LAKE_MOST + 3),
      '....',
      // The line's ends have no neighbour past them: a body at the edge of a world that doesn't wrap is closed there.
      'LL.L.',
      // Unless they're its edge, past which the sea could carry on (#1531).
      '...L.',
      '.L...',
    ]
  );
}

// On each grid: grassland, with the sea down its first two columns, a lake of two squares, and a river into it.
const width = 12,
  height = 10,
  ids: TopologyId[] = ['square', 'staggered-iso', 'hex-odd-r'];

const sourceFor = (
  topology: Topology,
  terrainAt: (x: number, y: number) => string,
  rivers: (x: number, y: number) => boolean
): ReliefSource => {
  const list = (directions: readonly string[], x: number, y: number) =>
    directions
      .map((direction) => topology.neighbour(x, y, direction as never))
      .filter((square): square is [number, number] => square !== null);

  return {
    width,
    height,
    wrapsY: topology.wrapsY(),
    terrainAt,
    waterAt: (x, y) => terrainAt(x, y) === 'Ocean',
    neighbours: (x, y) => list(topology.directions(), x, y),
    riverAt: rivers,
    edgeNeighbours: (x, y) => list(topology.edgeDirections(), x, y),
  };
};

ids.forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    }),
    key = ([x, y]: readonly [number, number]) => `${x},${y}`,
    neighbours = (x: number, y: number): [number, number][] =>
      topology
        .directions()
        .map((direction) => topology.neighbour(x, y, direction))
        .filter((square): square is [number, number] => square !== null),
    lake: [number, number][] = [
      [7, 4],
      topology.neighbour(7, 4, topology.edgeDirections()[0]!)!,
    ],
    lakeKeys = new Set(lake.map(key)),
    // Beside the lake, across an edge, but not beside the other square of it, nor the sea.
    river = topology
      .edgeDirections()
      .map((direction) => topology.neighbour(7, 4, direction)!)
      .find(
        (square) =>
          !lakeKeys.has(key(square)) &&
          !neighbours(...lake[1]!).some((there) => key(there) === key(square))
      )!,
    // The river's square upstream: beside it across an edge, away from the lake.
    upstream = topology
      .edgeDirections()
      .map((direction) => topology.neighbour(...river, direction)!)
      .find(
        (square) =>
          !lakeKeys.has(key(square)) &&
          !lake.some(([x, y]) =>
            neighbours(x, y).some((there) => key(there) === key(square))
          )
      )!,
    // Beside the lake, but not beside the river: never seen, at first.
    hidden = neighbours(...lake[1]!).find(
      (square) =>
        !lakeKeys.has(key(square)) &&
        key(square) !== key(river) &&
        !neighbours(...river).some((there) => key(there) === key(square))
    )!,
    terrain = new Map<string, string>([[key(hidden), 'Unknown']]),
    // The lake as it's seen, with no river, and all seen, with the river into it.
    terrainAt =
      (seen: Map<string, string>) =>
      (x: number, y: number): string =>
        seen.get(`${x},${y}`) ??
        (x < 2 || lakeKeys.has(`${x},${y}`) ? 'Ocean' : 'Grassland'),
    relief = createRelief({
      layout,
      source: sourceFor(topology, terrainAt(terrain), () => false),
    }),
    fed = createRelief({
      layout,
      source: sourceFor(
        topology,
        terrainAt(new Map()),
        (x, y) => key([x, y]) === key(river) || key([x, y]) === key(upstream)
      ),
    }),
    middle = (x: number, y: number) => relief.sample(...layout.centre(x, y)),
    fedMiddle = (x: number, y: number) => fed.sample(...layout.centre(x, y));

  expect(
    `${topologyId}: a lake beside a square never seen isn't one`,
    middle(...lake[0]!).lake,
    0
  );

  // Seen: grassland, so the lake's closed in. Its squares have changed, though only the one seen has.
  terrain.set(key(hidden), 'Grassland');

  const closed = relief.refresh([hidden]).map(key);

  expect(
    `${topologyId}: a square seen that closes a lake in changes the lake's squares too`,
    [
      closed.includes(key(hidden)),
      lake.every((square) => closed.includes(key(square))),
    ],
    [true, true]
  );

  // How much of each point's water is a lake's, where it's under the sea's level: all round the river's squares, its
  //  channel, some of it further from the lake's squares than the land's height is blended from.
  const channel = [river, upstream]
      .flatMap((square) => {
        const [ru, rv] = layout.centre(...square);

        return Array.from({ length: 13 * 13 }, (_, step) =>
          fed.sample(
            ru + ((step % 13) - 6) * 0.1,
            rv + (Math.floor(step / 13) - 6) * 0.1
          )
        );
      })
      .filter(({ height }) => height < 0),
    seaShore = fedMiddle(1, 4),
    inland = fedMiddle(10, 8);

  expect(
    `${topologyId}: a lake's water is all a lake's, as is a river's channel down to it; the sea's and the land's none`,
    [
      fedMiddle(...lake[0]!).lake,
      fedMiddle(...lake[1]!).lake,
      channel.length > 0,
      channel.every(({ lake: share }) => share === 1),
      fedMiddle(0, 4).lake,
      seaShore.lake,
      inland.lake,
    ],
    [1, 1, true, true, 0, 0, 0]
  );

  expect(
    `${topologyId}: a lake's floor is deeper at its middle than the sea's at its shore, and about as deep as a lake's`,
    [
      fedMiddle(...lake[0]!).height < seaShore.height,
      // Give or take the roughness its terrain's noise puts on it.
      fedMiddle(...lake[0]!).height > LAKE_FLOOR - 0.005,
      LAKE_FLOOR < seaFloor.shore,
    ],
    [true, true, true]
  );

  // Seen again as water joining it to the sea, along the row from the sea to the lake, released as they're seen (#1533):
  //  no longer a lake, and its squares have changed again, though they weren't released.
  const joining: [number, number][] = [];

  for (let x = 2; x < 7; x++) {
    terrain.set(`${x},4`, 'Ocean');
    joining.push([x, 4]);
  }

  const opened = relief.refresh(joining).map(key);

  expect(
    `${topologyId}: water seen that joins a lake to the sea makes it the sea's, and changes its squares`,
    [
      lake.every((square) => opened.includes(key(square))),
      middle(...lake[0]!).lake,
    ],
    [true, 0]
  );
});

// On each grid, a one-square lake two land squares from the sea, and one with a land square beside both: the share
//  runs from the lake's to the sea's smoothly, with no step where a water square's reach ends (#1530): halving the
//  spacing between samples halves the steepest change between two side by side, as it wouldn't across a step, however
//  small (#1533). The land between is partly a lake's; and where it's beside both, the lake's own water takes a little
//  of the sea's at its shore, but not much (about 0.9 of it is still the lake's, with `LAKE_WATER_WEIGHT` 8).
ids.forEach((topologyId) => {
  const topology = topologyFor({ width, height, topologyId }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId,
      wrapsY: topology.wrapsY(),
    });

  [4, 3].forEach((lakeX) => {
    const relief = createRelief({
        layout,
        source: sourceFor(
          topology,
          (x, y) => (x < 2 || (x === lakeX && y === 4) ? 'Ocean' : 'Grassland'),
          () => false
        ),
      }),
      [lu, lv] = layout.centre(lakeX, 4),
      // The most the share changes between two samples `spacing` apart side by side, along rows and down columns, from
      //  the sea to the lake.
      steepest = (spacing: number) => {
        const across = Math.round(2 / spacing),
          grid = Array.from({ length: across * across }, (_, at) =>
            relief.sample(
              lu - 2.6 + (at % across) * spacing,
              lv - 1 + Math.floor(at / across) * spacing
            )
          );

        return grid.reduce((most, { lake }, at) => {
          const right = at % across < across - 1 ? grid[at + 1]!.lake : lake,
            below = at + across < grid.length ? grid[at + across]!.lake : lake;

          return Math.max(most, Math.abs(right - lake), Math.abs(below - lake));
        }, 0);
      },
      coarse = steepest(0.05),
      fine = steepest(0.025),
      between = relief.sample(...layout.centre(lakeX - 1, 4)).lake,
      // The least of the lake's own water that's a lake's: on its square, under the sea's level.
      owned = Array.from({ length: 41 * 41 }, (_, at) => [
        lu - 1 + (at % 41) * 0.05,
        lv - 1 + Math.floor(at / 41) * 0.05,
      ])
        .filter(([u, v]) => {
          const [x, y] = layout.tileAt(u!, v!) ?? [-1, -1];

          return x === lakeX && y === 4;
        })
        .map(([u, v]) => relief.sample(u!, v!))
        .filter(({ height }) => height < 0)
        .map(({ lake }) => lake),
      own = Math.min(...owned);

    expect(
      `${topologyId}, ${
        lakeX - 2
      } between: a lake's share runs smoothly to the sea's across the land between, and is partly a lake's there; its own water nearly all a lake's`,
      [
        relief.sample(lu, lv).lake > 0.99,
        // As steep as the land makes it, 0.18 at most here, not a step: switching from the land's share to the
        //  water's where a water square's reach begins stepped 0.48 on the hex grid.
        coarse < 0.25,
        fine / coarse < 0.55,
        between > 0 && between < 1,
        owned.length > 0 &&
          (lakeX === 4 ? own > 0.99 : own > 0.85 && own < 0.95),
      ],
      [true, true, true, true, true]
    );
  });
});

// The debug world's hex lake (seed 5, two squares at (54, 21) and (54, 22)), fed by a river down two squares to its
//  east, whose channel runs under the sea's level further from the lake's squares than the land's height is blended
//  from: nearly all of it's a lake's, from the land beside the lake, so the river comes to the lake's colour, not the
//  sea's.
{
  const debug = generateWorld({
      topologyId: 'hex-odd-r',
      width: 80,
      height: 50,
      seed: 5,
      seen: 1,
    }),
    { topology, layout, terrain } = debug,
    list = (directions: readonly string[], x: number, y: number) =>
      directions
        .map((direction) => topology.neighbour(x, y, direction as never))
        .filter((square): square is [number, number] => square !== null),
    relief = createRelief({
      layout,
      seed: 5,
      source: {
        width: 80,
        height: 50,
        wrapsY: topology.wrapsY(),
        terrainAt: (x, y) => terrain[y]![x]!,
        waterAt: (x, y) => terrain[y]![x] === 'Ocean',
        neighbours: (x, y) => list(topology.directions(), x, y),
        edgeNeighbours: (x, y) => list(topology.edgeDirections(), x, y),
        riverAt: (x, y) => terrain[y]![x] === 'River',
      },
    }),
    [cu, cv] = layout.centre(54, 21),
    // East of the lake's first square, where the river comes in, the sea being west of it.
    under = Array.from({ length: 9 * 13 }, (_, step) =>
      relief.sample(
        cu + (step % 9) * 0.2,
        cv + (Math.floor(step / 9) - 6) * 0.2
      )
    ).filter(({ height }) => height < 0);

  expect(
    'the debug world’s hex lake: a river’s channel to it under the sea’s level, out of the lake’s own reach, is nearly all a lake’s',
    [
      terrain[21]![55],
      terrain[22]![55],
      under.length > 0,
      under.every(({ lake }) => lake > 0.95),
    ],
    ['River', 'River', true, true]
  );
}

// The sea's surface: each point's lake share where the shader reads it.
{
  const ground = {
      columns: 8,
      rows: 4,
      spacingU: 0.5,
      spacingV: 0.5,
      wrapsV: false,
    },
    water = new Water(ground, new Color('#9fb3c4')),
    positions = new Float32Array(9 * 3),
    lake = new Uint8Array(9);

  for (let b = 0; b < 3; b++) {
    for (let a = 0; a < 3; a++) {
      positions.set([a * 0.5, -0.05, b * 0.5], (b * 3 + a) * 3);
    }
  }

  lake[4] = 255;
  lake[5] = 128;

  const mesh: ChunkMesh = {
    u: 0,
    v: 0,
    positions,
    normals: new Float32Array(27),
    colours: new Float32Array(27),
    surfacesA: new Uint8Array(36),
    surfacesB: new Uint8Array(36),
    shore: new Uint8Array(9),
    lake,
    mouth: new Uint8Array(9),
    unseen: new Float32Array(9),
    indices: new Uint32Array(0),
    flat: false,
    coarse: null,
    river: null,
  };

  water.setChunk(mesh);

  const data = water.texture().image.data as Uint16Array,
    shareAt = (column: number, row: number): number =>
      Math.round(
        DataUtils.fromHalfFloat(
          data[(row * ground.columns + column) * 4 + 3]!
        ) * 100
      ) / 100;

  expect(
    'the sea’s surface reads each point’s lake share from its texture’s fourth channel, as the chunk gives it',
    [shareAt(1, 1), shareAt(2, 1), shareAt(0, 0), shareAt(5, 3)],
    [1, 0.5, 0, 0]
  );

  const shader = water.mesh.material.fragmentShader;

  expect(
    'the sea’s shader draws a lake in a river’s colours, with less foam and a wider clear band, as its tested copies do, with their numbers',
    [
      shader.includes('float lake = here.a,'),
      shader.includes(`smoothstep(0.0, ${LAKE.deep}, depth)), lake`) ||
        shader.includes(`smoothstep(0.0, ${LAKE.deep}, depth)),\n    lake`),
      shader.includes(`mix(${SHORE.foamShare}, ${LAKE.foamShare}, lake)`),
      shader.includes(`mix(${SHORE.clearTo}, ${LAKE.clearTo}, lake)`),
    ],
    [true, true, true, true]
  );

  // Still water: less foam at its shore than the sea's, and clear over the land further out.
  expect(
    'a lake has less foam than the sea at its shore, clear further out, and is the sea where none of it is a lake’s',
    [
      shoreFoam(0.0004, 0.02, 1) < shoreFoam(0.0004, 0.02, 0),
      shoreClear(0.001, 0.02, 1) > shoreClear(0.001, 0.02, 0),
      shoreFoam(0.0004, 0.02),
      shoreClear(0.001, 0.02),
    ],
    [true, true, shoreFoam(0.0004, 0.02, 0), shoreClear(0.001, 0.02, 0)]
  );

  // A river's water at a mouth: a lake's colour as much as the water there is a lake's, read from the same texture.
  const river = riverMaterial(
      { u: 4, v: null },
      new Color('#9fb3c4'),
      water.texture(),
      ground
    ),
    compiled = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
    };

  river.onBeforeCompile(compiled as never, undefined as never);

  expect(
    'a river’s water comes to a lake’s colour at a mouth, as much as the water there is a lake’s, read where the sea’s surface reads it; its banks keep their own colour down a mouth; and it’s not drawn where the sea’s surface is drawn and the land under it is under the sea’s level too',
    [
      compiled.uniforms['riverLakes']?.value === water.texture(),
      JSON.stringify(compiled.uniforms['riverCell']?.value),
      JSON.stringify(compiled.uniforms['riverSize']?.value),
      compiled.fragmentShader.includes(
        'texture2D(riverLakes, (vRiverWorld.xz / riverCell + 0.5) / riverSize).a'
      ),
      compiled.fragmentShader.includes(
        'mix(seaShallow, riverShallow, max(riverLake, riverBanks * smoothstep('
      ),
      // Not drawn where the sea's surface is, by the same texture, even standing a little over it (#1542).
      compiled.fragmentShader.includes(
        'if (vRiverLand < 0.0 && riverSea.r < 0.0) discard;'
      ),
      compiled.fragmentShader.includes('vRiverWorld.y <'),
      // All the sea's colour as the land under it comes down to the sea's level near where the sea's surface is drawn,
      //  read round it from the same texture, as well as by its level (#1542).
      compiled.fragmentShader.includes(
        'riverNearSea += 0.0625 * clamp(-riverThere.r / '
      ),
      compiled.fragmentShader.includes(
        'float riverSeaShare = max(min(vToSea, 1.0), smoothstep(0.0, 0.5, riverNearSea) * (1.0 - smoothstep(0.0, '
      ),
      // A field's channel from the sea, more than all the sea's under its water, fades out there (#2155), smoothly,
      //  drawn by its pixels' samples.
      compiled.fragmentShader.includes(
        `diffuseColor.a *= 1.0 - smoothstep(0.0, ${glslNumber(
          RIVER_WATER.fade
        )}, vToSea - 1.0);`
      ) &&
        compiled.fragmentShader.includes(
          'if (diffuseColor.a < 0.02) discard;'
        ) &&
        river.alphaToCoverage,
      compiled.fragmentShader.includes('riverSeaShare * (1.0 - white)'),
      // Read round it only where the land under it is low enough to count.
      compiled.fragmentShader.includes(
        'if (vRiverLand < 0.012) for (int riverAround = 0; riverAround < 16; riverAround++)'
      ),
      compiled.fragmentShader.includes('vToSea * (1.0 - white)'),
    ],
    [
      true,
      '{"x":0.5,"y":0.5}',
      '{"x":8,"y":4}',
      true,
      true,
      true,
      false,
      true,
      true,
      true,
      true,
      true,
      false,
    ]
  );

  // And where it's the sea's colour, the sea's glint, from the sea's own sun, so it moves as the sea's does (#1525).
  const glinting = riverMaterial(
      { u: 4, v: null },
      new Color('#9fb3c4'),
      water.texture(),
      ground,
      water.sun()
    ),
    glinted = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
    };

  glinting.onBeforeCompile(glinted as never, undefined as never);
  water.follow(0, 0, 10, new Vector3(0, 2, 0));

  const sunNow = glinted.uniforms['riverSunDirection']?.value as Vector3;

  expect(
    'a river’s water has the sea’s glint as much as it’s the sea’s colour, from the sea’s own sun, which moves with it; and alone, from the sea’s sun as it starts',
    [
      [sunNow.x, sunNow.y, sunNow.z],
      glinted.uniforms['riverSunColour'] === water.sun().sunColour,
      glinted.fragmentShader.includes(
        'normalize(riverSunDirection + normalize(cameraPosition - vRiverWorld))'
      ),
      glinted.fragmentShader.includes(
        'outgoingLight += riverSunColour * pow(max(riverHalfway.y, 0.0), 300.0) * 0.5 * riverSeaShare * (1.0 - white);'
      ),
      (compiled.uniforms['riverSunDirection']?.value as Vector3).equals(
        SUN.direction
      ),
    ],
    [[0, 1, 0], true, true, true, true]
  );

  water.dispose();
  river.dispose();
}

// Whether a river's water is drawn where the sea's texture says the sea's surface is (#1542, `riverHidden`, as its
//  material's discard): not past a gently shelving coast, where it'd stand over the sea's surface as a wedge, but still
//  where the texture's filtering reads under the sea's level in a cell whose land, drawn as triangles, is over it.
{
  // A cell of the land with three corners just over the sea's level and one well under it, as the land draws it: in
  //  the triangle with the three, the land's +0.002 at (0.4, 0.4); the texture, filtered between all four, reads under.
  const [tl, tr, bl, br] = [0.002, 0.002, 0.002, -0.02],
    [u, v] = [0.4, 0.4],
    filtered =
      tl * (1 - u) * (1 - v) + tr * u * (1 - v) + bl * (1 - u) * v + br * u * v,
    land = tl;

  expect(
    'a river’s water isn’t drawn over the sea’s surface past a gently shelving coast, standing over land a little under the sea’s level, nor where its level’s under the sea’s; but it is where the sea’s texture, filtered, reads under the sea’s level over land the triangles draw over it, and on land over the sea’s level',
    [
      filtered < 0,
      // Over land 0.003 under the sea's level, its water lifted over the sea's: the wedge.
      riverHidden(-0.003, -0.003),
      // Over land well under it, its water held at the sea's level.
      riverHidden(-0.03, -0.03),
      // The mixed cell: the land's over the sea's level, so its water's drawn.
      riverHidden(land, filtered),
      riverHidden(0.01, 0.01),
    ],
    [true, true, true, false, false]
  );
}

// On a square world: a 3×3 lake, its middle deeper than its edges (#1530); and two squares of sea against the north
//  pole, walled by land, a lake only where the world wraps over its poles, and otherwise the sea's, as the sea could
//  carry on past it (#1531). Every grid wraps over its poles today, so the world that doesn't is made up here: a
//  wrapping grid's neighbours with `wrapsY` false.
{
  const at = (wrapsY: boolean) => {
    const topology = topologyFor({ width, height, topologyId: 'square' }),
      layout = groundLayoutFor({ width, height, topologyId: 'square', wrapsY }),
      terrainAt = (x: number, y: number): string =>
        (x >= 4 && x <= 6 && y >= 4 && y <= 6) ||
        (y === 0 && (x === 8 || x === 9))
          ? 'Ocean'
          : 'Grassland';

    return {
      layout,
      relief: createRelief({
        layout,
        source: { ...sourceFor(topology, terrainAt, () => false), wrapsY },
      }),
    };
  };

  const wrapping = at(true),
    open = at(false),
    base = (x: number, y: number) =>
      wrapping.relief.sample(...wrapping.layout.centre(x, y));

  expect(
    'a 3×3 lake’s middle is deeper than its edges, and than a lake’s floor beside land; sea against a pole is a lake only where the world wraps over it',
    [
      base(5, 5).lake,
      base(5, 5).height < base(4, 5).height - 0.01,
      base(5, 5).height < LAKE_FLOOR - 0.01,
      base(8, 0).lake,
      open.relief.sample(...open.layout.centre(8, 0)).lake,
      open.relief.sample(...open.layout.centre(5, 5)).lake,
    ],
    [1, true, true, 1, 0, 1]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL lakes: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS lakes (${checks} checks)\n`);
