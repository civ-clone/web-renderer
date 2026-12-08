// The land's surfaces (docs/3d-renderer.md §4.3): the detail made for each, and how much of each the land's mesh says
//  the ground is at its points.
//  - Each surface's texture is the same every time it's made, tiles seamlessly, and is its own.
//  - It lightens and darkens the land's colour by 1 on average, and tilts it nowhere on average.
//  - Its repeat fits the world's period exactly, across and down, so the world's copies have the same detail.
//  - A chunk's points carry the relief's surfaces, as bytes.
//  - A field's texture is the same every time, tiles, scales its rows' colour by 1 and tilts it nowhere on average, has
//    its furrows along its rows, and is drawn along them where a point says which way they run, and nowhere else.

import topologyFor from '@civ-clone/ui-client/lib/topologyFor';
import groundLayoutFor from '@civ-clone/ui-map-3d/layouts';
import createRelief from '@civ-clone/ui-map-3d/terrain/relief';
import { buildChunk, chunkGrid } from '@civ-clone/ui-map-3d/terrain/chunks';
import surfaceTextures, {
  FIELD_FURROWS,
  FIELD_TILE,
  SURFACE_SIZE,
  SURFACE_TILE,
  fieldTexture,
} from '@civ-clone/ui-map-3d/terrain/surfaces';
import overlayMaterial from '@civ-clone/ui-map-3d/overlayMaterial';
import { ShaderLib } from 'three';
import { surfaceTile } from '@civ-clone/ui-map-3d/landMaterial';
import { SURFACES } from '@civ-clone/ui-models-builtin/terrain';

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

// Small, so the suite's quick: the recipes scale with the size, their bumps as steep.
const size = 64,
  made = surfaceTextures(size),
  again = surfaceTextures(size),
  // A texel's channel, in layer `layer`, round the texture's edges.
  texel = (layer: number, x: number, y: number, channel: number): number =>
    made[
      layer * size * size * 4 +
        (((y + size) % size) * size + ((x + size) % size)) * 4 +
        channel
    ] ?? 0;

expect(
  'every surface has a texture, a layer each, four bytes a texel, the same every time it’s made',
  [
    made.length === size * size * 4 * SURFACES.length,
    made.every((value, at) => value === again[at]),
    surfaceTextures().length ===
      SURFACE_SIZE * SURFACE_SIZE * 4 * SURFACES.length,
  ],
  [true, true, true]
);

// Tiling: the steps from the last column to the first, and the last row to the first, are on average no bigger than
//  the steps within, in every channel of every layer. A texture that didn't tile would step there as far as any two
//  texels apart do.
const seams: string[] = [];

SURFACES.forEach((surface, layer) => {
  [0, 1, 2, 3].forEach((channel) => {
    let within = 0,
      across = 0;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const right = Math.abs(
            texel(layer, x + 1, y, channel) - texel(layer, x, y, channel)
          ),
          below = Math.abs(
            texel(layer, x, y + 1, channel) - texel(layer, x, y, channel)
          );

        if (x === size - 1) {
          across += right;
        } else {
          within += right;
        }

        if (y === size - 1) {
          across += below;
        } else {
          within += below;
        }
      }
    }

    const acrossMean = across / (size * 2),
      withinMean = within / (size * (size - 1) * 2);

    if (acrossMean > withinMean * 1.5 + 0.5) {
      seams.push(
        `${surface} channel ${channel}: ${acrossMean.toFixed(
          1
        )} > ${withinMean.toFixed(1)}`
      );
    }
  });
});

expect(
  'each surface’s texture tiles: its steps from one edge to the other are, on average, as small as those within it',
  seams,
  []
);

// Exactly: made starting further along, the texture is the same, rolled round by as far: every texel within a byte
//  of its own, as only rounding differs.
{
  const [shiftX, shiftY] = [5, 11],
    shifted = surfaceTextures(size, [shiftX, shiftY]),
    off: string[] = [];

  SURFACES.forEach((surface, layer) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        [0, 1, 2, 3].forEach((channel) => {
          const there =
            shifted[layer * size * size * 4 + (y * size + x) * 4 + channel] ??
            0;

          if (
            Math.abs(there - texel(layer, x + shiftX, y + shiftY, channel)) > 1
          ) {
            off.push(`${surface} ${x},${y} channel ${channel}`);
          }
        });
      }
    }
  });

  expect(
    'each surface’s texture made starting further along is the same, rolled round: it repeats exactly',
    off.slice(0, 3),
    []
  );
}

// On average: the colour as it is (a scale of 1, 127.5), and no tilt (127.5); and each layer its own.
const averages = SURFACES.map((_, layer) =>
  [0, 1, 2].map((channel) => {
    let total = 0;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        total += texel(layer, x, y, channel);
      }
    }

    return total / (size * size);
  })
);

expect(
  'each surface lightens and darkens the colour by 1 on average, tilts it nowhere on average, and is its own',
  [
    averages
      .map(([shade], layer) => [SURFACES[layer], shade])
      .filter(([, shade]) => Math.abs((shade as number) - 127.5) > 8),
    averages
      .map(([, across, down], layer) => [SURFACES[layer], across, down])
      .filter(
        ([, across, down]) =>
          Math.abs((across as number) - 127.5) > 3 ||
          Math.abs((down as number) - 127.5) > 3
      ),
    SURFACES.every((_, a) =>
      SURFACES.every(
        (__, b) =>
          a === b ||
          made
            .subarray(a * size * size * 4, (a + 1) * size * size * 4)
            .some((value, at) => value !== made[b * size * size * 4 + at])
      )
    ),
  ],
  [[], [], true]
);

// How rough each surface is, on average: snow and mud shinier, rock a little. And their bumps as steep made small as
//  made at the usual size: the spread of each surface's tilt within two fifths of the usual's. Not closer, as the
//  finest bumps (grass's, a couple of texels across made small) are too fine to measure alike; unscaled, they'd be
//  twice as steep. And they have bumps: a tilt spread of 2 at least, each way.
{
  const shipped = surfaceTextures(),
    spread = (data: Uint8Array, side: number, layer: number): number => {
      let total = 0,
        squares = 0;

      for (let at = 0; at < side * side; at++) {
        const value = data[layer * side * side * 4 + at * 4 + 1] ?? 0;

        total += value;
        squares += value * value;
      }

      const mean = total / (side * side);

      return Math.sqrt(squares / (side * side) - mean * mean);
    },
    rough = SURFACES.map((_, layer) => {
      let total = 0;

      for (let at = 0; at < SURFACE_SIZE * SURFACE_SIZE; at++) {
        total +=
          shipped[layer * SURFACE_SIZE * SURFACE_SIZE * 4 + at * 4 + 3] ?? 0;
      }

      return (
        Math.round((total / (SURFACE_SIZE * SURFACE_SIZE) / 255) * 100) / 100
      );
    });

  expect(
    'each surface is as rough as it should be, on average; and its bumps are as steep made small as at the usual size',
    [
      rough,
      SURFACES.filter((_, layer) => {
        const small = spread(made, size, layer),
          usual = spread(shipped, SURFACE_SIZE, layer);

        return Math.abs(small - usual) > usual * 0.4 || usual < 2;
      }),
    ],
    [[0.9, 0.92, 0.88, 0.75, 0.55, 0.9, 0.65, 0.9], []]
  );
}

// Which way the bumps tilt: rock's bumps and grain are one, so where its colour lightens eastward, its ground rises
//  that way, and its tilt is to the west (its green below 127.5), and likewise down (blue). The tilt as it
//  should run against the colour's slope, closely, at the usual size.
{
  const shipped = surfaceTextures(),
    side = SURFACE_SIZE,
    rock = SURFACES.indexOf('rock'),
    at = (x: number, y: number, channel: number): number =>
      shipped[
        rock * side * side * 4 +
          (((y + side) % side) * side + ((x + side) % side)) * 4 +
          channel
      ] ?? 0,
    // How closely two lists run together, from -1 to 1.
    correlation = (a: number[], b: number[]): number => {
      const mean = (list: number[]) =>
          list.reduce((sum, value) => sum + value, 0) / list.length,
        ma = mean(a),
        mb = mean(b);
      let both = 0,
        ofA = 0,
        ofB = 0;

      a.forEach((value, index) => {
        both += (value - ma) * ((b[index] ?? 0) - mb);
        ofA += (value - ma) ** 2;
        ofB += ((b[index] ?? 0) - mb) ** 2;
      });

      return both / Math.sqrt(ofA * ofB);
    },
    tiltAcross: number[] = [],
    lighterAcross: number[] = [],
    tiltDown: number[] = [],
    lighterDown: number[] = [];

  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      tiltAcross.push(at(x, y, 1));
      lighterAcross.push(at(x + 1, y, 0) - at(x - 1, y, 0));
      tiltDown.push(at(x, y, 2));
      lighterDown.push(at(x, y + 1, 0) - at(x, y - 1, 0));
    }
  }

  expect(
    'rock’s ground tilts away from where it rises, across and down, as its colour lightens',
    [
      correlation(tiltAcross, lighterAcross) < -0.6,
      correlation(tiltDown, lighterDown) < -0.6,
    ],
    [true, true]
  );
}

// Its repeat fits the period: a whole number of times across, and down where the world wraps over the poles; about
//  `SURFACE_TILE`.
expect(
  'the surfaces’ repeat fits the world’s period a whole number of times, across and down, about as often as asked',
  [
    { u: 80, v: 50 },
    { u: 80 * Math.SQRT2, v: 25 * Math.SQRT2 },
    { u: 61, v: null },
  ].map((period) => {
    const [tileU, tileV] = surfaceTile(period),
      whole = (value: number): boolean =>
        Math.abs(value - Math.round(value)) < 1e-9;

    return [
      whole(period.u / tileU),
      period.v === null ? tileV === SURFACE_TILE : whole(period.v / tileV),
      Math.abs(tileU - SURFACE_TILE) < SURFACE_TILE * 0.05 &&
        Math.abs(tileV - SURFACE_TILE) < SURFACE_TILE * 0.05,
    ];
  }),
  [
    [true, true, true],
    [true, true, true],
    [true, true, true],
  ]
);

// A chunk's points carry the relief's surfaces, as bytes from 0 to 255, the first four, then the rest.
{
  const width = 12,
    height = 10,
    terrains = ['Grassland', 'Mountains', 'Ocean', 'Desert', 'Forest', 'Swamp'],
    topology = topologyFor({ width, height, topologyId: 'square' }),
    layout = groundLayoutFor({
      width,
      height,
      topologyId: 'square',
      wrapsY: topology.wrapsY(),
    }),
    relief = createRelief({
      layout,
      source: {
        width,
        height,
        wrapsY: topology.wrapsY(),
        terrainAt: (x, y) => terrains[(x * 3 + y * 5) % terrains.length]!,
        waterAt: (x, y) =>
          terrains[(x * 3 + y * 5) % terrains.length] === 'Ocean',
        neighbours: (x, y) =>
          topology
            .directions()
            .map((direction) => topology.neighbour(x, y, direction))
            .filter((square): square is [number, number] => square !== null),
      },
    }),
    grid = chunkGrid(layout, height, { size: 6, perUnit: 4 }),
    chunk = buildChunk(grid, relief, 0, 0),
    wrong: string[] = [];

  for (let b = 0; b <= grid.stepsV; b++) {
    for (let a = 0; a <= grid.stepsU; a++) {
      const point = b * (grid.stepsU + 1) + a,
        { surfaces } = relief.sample(
          chunk.u + a * grid.spacingU,
          chunk.v + b * grid.spacingV
        ),
        carried = [
          ...chunk.surfacesA.subarray(point * 4, point * 4 + 4),
          ...chunk.surfacesB.subarray(point * 4, point * 4 + 4),
        ];

      if (
        carried.some(
          (value, at) => value !== Math.round((surfaces[at] ?? 0) * 255)
        )
      ) {
        wrong.push(`${a},${b}: ${carried.join(',')}`);
      }
    }
  }

  expect(
    'a chunk’s points carry the relief’s surfaces, as bytes',
    [SURFACES.length <= 8, wrong.slice(0, 3)],
    [true, []]
  );
}

// A field's texture (`fieldTexture`), as the surfaces' are: the same every time, tiling exactly, by 1 and nowhere on
//  average, and not any surface's. Its furrows run along its rows, across the texture: its bumps change far more down
//  it than across it, and it's darker in the furrows than on their ridges, with `FIELD_FURROWS` of them down it.
{
  const field = fieldTexture(size),
    fieldAgain = fieldTexture(size),
    shifted = fieldTexture(size, [5, 11]),
    at = (data: Uint8Array, x: number, y: number, channel: number): number =>
      data[(((y + size) % size) * size + ((x + size) % size)) * 4 + channel] ??
      0,
    mean = (channel: number): number => {
      let total = 0;

      for (let texel = 0; texel < size * size; texel++) {
        total += field[texel * 4 + channel] ?? 0;
      }

      return total / (size * size);
    },
    rolled: string[] = [],
    // How much the height changes, by its tilt, across the texture (along the rows) and down it (across them).
    tilt = (channel: number): number => {
      let total = 0;

      for (let texel = 0; texel < size * size; texel++) {
        total += Math.abs((field[texel * 4 + channel] ?? 0) - 127.5);
      }

      return total / (size * size);
    },
    // The shade down the texture, averaged across: its furrows', crossing it.
    rowShade = Array.from({ length: size }, (_, y) => {
      let total = 0;

      for (let x = 0; x < size; x++) {
        total += at(field, x, y, 0);
      }

      return total / size;
    }),
    // How strongly the shade down it waves `waves` times down it.
    waving = (waves: number): number =>
      Math.hypot(
        ...[Math.sin, Math.cos].map((wave) =>
          rowShade.reduce(
            (sum, value, y) =>
              sum + value * wave((2 * Math.PI * waves * y) / size),
            0
          )
        )
      ),
    // It waves most `FIELD_FURROWS` times down it, of every number of times it could.
    strongest = Array.from({ length: size / 2 - 1 }, (_, at) => at + 1).reduce(
      (most, waves) => (waving(waves) > waving(most) ? waves : most),
      1
    );

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      [0, 1, 2, 3].forEach((channel) => {
        if (
          Math.abs(
            (shifted[(y * size + x) * 4 + channel] ?? 0) -
              at(field, x + 5, y + 11, channel)
          ) > 1
        ) {
          rolled.push(`${x},${y} channel ${channel}`);
        }
      });
    }
  }

  expect(
    'a field’s texture is the same every time, repeats exactly, scales by 1 and tilts nowhere on average, and is no surface’s',
    [
      field.length === size * size * 4,
      field.every((value, texel) => value === fieldAgain[texel]),
      fieldTexture().length === SURFACE_SIZE * SURFACE_SIZE * 4,
      rolled.slice(0, 3),
      Math.abs(mean(0) - 127.5) < 8,
      Math.abs(mean(1) - 127.5) < 3 && Math.abs(mean(2) - 127.5) < 3,
      SURFACES.every((_, layer) =>
        made
          .subarray(layer * size * size * 4, (layer + 1) * size * size * 4)
          .some((value, texel) => value !== field[texel])
      ),
    ],
    [true, true, true, [], true, true, true]
  );

  expect(
    'a field’s furrows run along its rows, across its texture: its ground tilts far more down it than across, and it shades in as many furrows down it as asked',
    [tilt(2) > tilt(1) * 3, strongest],
    [true, FIELD_FURROWS]
  );
}

// Drawn along its rows, where a point of what's laid on the land says which way they run, in its chunk's own
//  co-ordinates (the same at every copy of the world) shifted by where the chunk's corner is in it, so it runs on
//  into the next chunk; and nowhere else, as a point that's not a row's says none.
{
  const { material, grain } = overlayMaterial(),
    compiled = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
    };

  material.onBeforeCompile(compiled as never, undefined as never);

  expect(
    'what’s laid on the land draws its fields’ texture along their rows, in its chunk’s co-ordinates shifted by its corner’s, and only where a point says which way they run',
    [
      compiled.uniforms['fieldGrain']?.value === grain,
      compiled.uniforms['fieldTile']?.value === FIELD_TILE,
      // Its rows' way and its corner's shift are its four numbers, where they're said to be a field's
      //  (`overlay/packed.ts`).
      compiled.vertexShader.includes('attribute float detailKind;') &&
        compiled.vertexShader.includes(
          'float isField = float(detailKind == 1.0);'
        ) &&
        compiled.vertexShader.includes('vGrain = detail.xy * isField;'),
      compiled.vertexShader.includes('vFieldGround = transformed.xz;'),
      compiled.vertexShader.includes('vGrainShift = detail.zw * isField;'),
      compiled.fragmentShader.includes(
        'float fieldShare = step(0.25, dot(vGrain, vGrain));'
      ),
      compiled.fragmentShader.includes(
        'vec2 fieldOnChunk = vec2(dot(vFieldGround, vGrain), dot(vFieldGround, vec2(-vGrain.y, vGrain.x)));'
      ) &&
        compiled.fragmentShader.includes(
          'vec2 fieldAt = (fieldOnChunk + vGrainShift) / fieldTile;'
        ),
      compiled.fragmentShader.includes(
        'diffuseColor.rgb *= mix(1.0, 0.5 + fieldDetail.r, fieldShare);'
      ),
      compiled.fragmentShader.includes(
        'roughnessFactor = mix(roughnessFactor, fieldDetail.a, fieldShare);'
      ),
      compiled.fragmentShader.includes(
        'vec2 fieldTilt = (fieldDetail.gb * 2.0 - 1.0) * fieldShare;'
      ),
      // Every chunk of three.js's own it's put into is still there, so each replace found its place.
      [
        '#include <color_fragment>',
        '#include <roughnessmap_fragment>',
        '#include <normal_fragment_maps>',
      ].every((chunk) => compiled.fragmentShader.includes(chunk)),
      material.vertexColors,
      grain.anisotropy,
    ],
    [true, true, true, true, true, true, true, true, true, true, true, true, 4]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL surfaces: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS surfaces (${checks} checks)\n`);
