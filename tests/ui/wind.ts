// The wind the 3D map's plants sway in (#1512, docs/3d-renderer.md §5.1), without a GPU:
//  - its gusts roll across the land a whole number of times round a world that repeats, so they meet themselves at
//    its seam, and along the wind down one that doesn't;
//  - it blows by the clock, round a gust's cycle; where less motion's asked for, it stays as it starts;
//  - the built-in set's plants laid in the overlay carry where each one's foot is, how far up it each point is, and how
//    tall it is, relative to the chunk's corner: all their points, and none but theirs, not rocks', not roads', and
//    none of a set's plants, which its models draw;
//  - the shaders are patched where three.js's chunks are, and say so where they aren't;
//  - a ruin's glow (#1513, `glow.ts`): slowly brightening and fading by the clock, steady where less motion's asked for;
//    laid round the ruin on a hut's square and no other's, brightest at its middle, none at its edge; drawn adding its
//    light as brightly as it is now, fading into the haze.

import { ShaderChunk, ShaderLib } from 'three';
import { Tile } from '@civ-clone/ui-protocol/types';
import overlayFor, {
  OverlayNeighbour,
} from '@civ-clone/ui-map-3d/overlay/overlayFor';
import overlayMesh, {
  OverlayPlace,
  PLANT_HEIGHT,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import overlayMaterial from '@civ-clone/ui-map-3d/overlayMaterial';
import {
  STILL_PLANTS,
  WIND,
  WIND_GLSL,
  blow,
  isStill,
  leanInstances,
  replaced,
  windUniforms,
} from '@civ-clone/ui-map-3d/wind';
import {
  FLICKER,
  fireMaterial,
  flickerAt,
  flickerReach,
} from '@civ-clone/ui-map-3d/fire';
import { GLOW, glowAt, glowMaterial } from '@civ-clone/ui-map-3d/glow';
import { AdditiveBlending } from 'three';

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

// How far `value` is from a whole number of `whole`s.
const offWhole = (value: number, whole: number): number =>
  Math.abs(value / whole - Math.round(value / whole));

// Its gusts round the world.
{
  const repeating = windUniforms({ u: 80, v: 50 }).windWave.value,
    flat = windUniforms({ u: 80, v: null }).windWave.value,
    tiny = windUniforms({ u: 1, v: null }).windWave.value;

  expect(
    'its gusts roll a whole number of times round a world that repeats, each way, the way the wind blows, about as far apart as it says',
    [
      offWhole(repeating[0] * 80, Math.PI * 2) < 1e-9,
      offWhole(repeating[1] * 50, Math.PI * 2) < 1e-9,
      repeating[0] > 0 && repeating[1] > 0,
      Math.abs((Math.PI * 2) / Math.hypot(...repeating) / WIND.apart - 1) <
        0.25,
    ],
    [true, true, true, true]
  );
  expect(
    'down a world that doesn’t repeat down, they roll along the wind; round one too small for a whole gust, none',
    [
      Math.abs(flat[1] - (Math.PI * 2 * Math.sin(WIND.towards)) / WIND.apart) <
        1e-12,
      flat[0] === repeating[0],
      tiny[0],
    ],
    [true, true, 0]
  );
}

// By the clock.
{
  const wind = windUniforms({ u: 80, v: 50 }),
    at = (seconds: number, moving: boolean) => {
      blow(wind, seconds, moving);

      return wind.windPhase.value;
    };

  expect(
    'it blows by the clock, round a gust’s cycle, the same at the same time; still, where less motion’s asked for',
    [
      at(0, true),
      Math.abs(at(WIND.cycle / 4, true) - 0.25) < 1e-9,
      Math.abs(at(WIND.cycle * 1000.5, true) - 0.5) < 1e-6,
      at(1.7, true) === at(1.7, true),
      at(1234.5, false),
    ],
    [0, true, true, true, 0]
  );

  // With no wind (Low, docs/3d-renderer.md §9.4): the plants alone are still, what glows and flickers as ever.
  blow(wind, WIND.cycle / 4, true, false);

  expect(
    'with no wind the plants are still, and a ruin’s glow and a rioting city’s flames go on by the clock',
    [
      wind.windPhase.value,
      wind.glowPhase.value >= 0,
      wind.flickerPhase.value >= 0,
    ],
    [0, true, true]
  );

  const glow = (seconds: number, moving: boolean) => {
    blow(wind, seconds, moving);

    return wind.glowPhase.value;
  };

  expect(
    'a ruin’s glow brightens and fades by the clock, round its own cycle, from its faintest to its brightest and back; still, and steady, where less motion’s asked for',
    [
      glow(0, true),
      Math.abs(glow(GLOW.cycle / 4, true) - 0.25) < 1e-9,
      Math.abs(glow(GLOW.cycle * 1000.5, true) - 0.5) < 1e-6,
      glow(1234.5, false),
      windUniforms({ u: 80, v: null }).glowPhase.value,
      glowAt(0) === GLOW.low,
      Math.abs(glowAt(0.5) - GLOW.high) < 1e-9,
      glowAt(-1) === GLOW.still,
      GLOW.low < GLOW.still && GLOW.still < GLOW.high,
    ],
    [0, true, true, -1, -1, true, true, true, true]
  );

  const flicker = (seconds: number, moving: boolean) => {
      blow(wind, seconds, moving);

      return wind.flickerPhase.value;
    },
    // A tip 0.1 over its foot, at a few times round its cycle.
    tips = Array.from({ length: 48 }, (_, step) =>
      flickerAt(step / 48, 3.2, 7.9, 0.1)
    ),
    furthest = (axis: 0 | 1 | 2) =>
      Math.max(...tips.map((moved) => Math.abs(moved[axis])));

  expect(
    'a rioting city’s flames flicker by the clock, round their own cycle; still where less motion’s asked for, and before any’s blown',
    [
      flicker(0, true),
      Math.abs(flicker(FLICKER.cycle / 4, true) - 0.25) < 1e-9,
      Math.abs(flicker(FLICKER.cycle * 1000.5, true) - 0.5) < 1e-6,
      flicker(1234.5, false),
      windUniforms({ u: 80, v: null }).flickerPhase.value,
    ],
    [0, true, true, -1, -1]
  );
  expect(
    'a tongue’s tip moves no further than its share of its height, side to side and up and down, comes back to where it began as its cycle ends, each out of step with another by where it’s laid; a foot not at all, and none where it’s still',
    [
      furthest(0) <= 0.1 * FLICKER.sway + 1e-12 && furthest(0) > 0,
      furthest(1) <= 0.1 * FLICKER.leap + 1e-12 && furthest(1) > 0,
      furthest(2) <= 0.1 * FLICKER.sway + 1e-12 && furthest(2) > 0,
      flickerAt(0, 3.2, 7.9, 0.1).every(
        (moved, axis) =>
          Math.abs(moved - flickerAt(1, 3.2, 7.9, 0.1)[axis]!) < 1e-9
      ),
      flickerAt(0.3, 3.2, 7.9, 0.1).join() !==
        flickerAt(0.3, 3.3, 7.9, 0.1).join(),
      flickerAt(0.3, 3.2, 7.9, 0).join(),
      flickerAt(-1, 3.2, 7.9, 0.1).join(),
      [FLICKER.across, FLICKER.along, FLICKER.up].every(Number.isInteger),
      // As far as the tallest tip of them goes, every way at once: no tip's ever further from where it's laid.
      Math.abs(
        flickerReach([1, 1, 1, 0, 1, 0, 0, 0.1, 1, 0, 0, 0.04]) -
          0.1 * Math.hypot(FLICKER.sway, FLICKER.leap, FLICKER.sway)
      ) < 1e-12,
      tips.every(
        (moved) => Math.hypot(...moved) <= flickerReach([0, 0, 0, 0.1]) + 1e-12
      ),
      flickerReach([]),
    ],
    [true, true, true, true, true, '0,0,0', '0,0,0', true, true, true, 0]
  );
}

// What's laid in the overlay, a square at (17, 3) in a chunk whose corner is at (16, 0), on land that rises gently
//  to the east.
const named = (...names: string[]) => names.map((_) => ({ _ })),
  square = (terrain: string, improvements: string[] = [], hut = false) =>
    ({
      improvements: named(...improvements),
      terrain: { _: terrain, features: [] },
      goodyHut: hut ? { _: 'GoodyHut' } : null,
      city: null,
    } as unknown as Tile),
  neighbour = (
    offset: [number, number],
    improvements: string[] = []
  ): OverlayNeighbour => ({
    offset,
    tile: {
      improvements: named(...improvements),
      city: null,
    } as unknown as OverlayNeighbour['tile'],
  }),
  place = (
    x: number,
    y: number,
    plantModel?: OverlayPlace['plantModel']
  ): OverlayPlace => ({
    centre: [x + 0.5, y + 0.5],
    toward: ([dx, dy]) => [x + dx + 0.5, y + dy + 0.5],
    radius: 0.5,
    inner: 0.5,
    heightAt: (u) => 0.1 + 0.02 * Math.sin(u),
    seed: x * 7919 + y,
    latitude: 0.5,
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
    ...(plantModel === undefined ? {} : { plantModel }),
  }),
  laid = (
    terrain: string,
    improvements: string[] = [],
    plantModel?: OverlayPlace['plantModel'],
    hut = false
  ) =>
    overlayMesh(16, 0, [
      {
        overlay: overlayFor(
          square(terrain, improvements, hut),
          improvements.includes('Road') ? [neighbour([1, 0], ['Road'])] : []
        )!,
        place: place(17, 3, plantModel),
      },
    ]),
  // Each point's sway: its plant's foot (east, south of the corner), how far up it, how tall the plant is.
  swaysOf = (mesh: ReturnType<typeof overlayMesh>) =>
    Array.from({ length: mesh.sway.length / 4 }, (_, point) => ({
      foot: [mesh.sway[point * 4]!, mesh.sway[point * 4 + 1]!],
      above: mesh.sway[point * 4 + 2]!,
      tall: mesh.sway[point * 4 + 3]!,
      y: mesh.positions[point * 3 + 1]!,
    }));

{
  const forest = laid('Forest', ['Road']),
    points = swaysOf(forest),
    swaying = points.filter(({ tall }) => tall > 0),
    still = points.filter(({ tall }) => tall === 0),
    tallest = Math.max(
      ...Object.entries(PLANT_HEIGHT)
        .filter(([kind]) => !STILL_PLANTS.includes(kind))
        .map(([, height]) => height)
    );

  expect(
    'a forest’s trees sway: every point of a plant has its foot on its square, relative to the chunk’s corner, and how far up the plant it is; the road’s points none',
    [
      forest.sway.length === (forest.positions.length / 3) * 4,
      swaying.length > 100,
      still.length > 0,
      swaying.every(({ foot: [u, v] }) => u >= 1 && u <= 2 && v >= 3 && v <= 4),
      swaying.every(({ above, tall }) => above > -0.02 && above < tall * 1.6),
      swaying.some(({ above, tall }) => above > tall * 0.8),
      swaying.every(({ tall }) => tall < tallest * 2),
      still.every(
        ({ foot: [u, v], above }) => u === 0 && v === 0 && above === 0
      ),
    ],
    [true, true, true, true, true, true, true, true]
  );

  // A plant's points are where it's laid, and its foot's on the ground there: the lowest of them near it.
  const byFoot = new Map<string, number>();

  swaying.forEach(({ foot, above }) => {
    const key = foot.join(',');

    byFoot.set(key, Math.min(byFoot.get(key) ?? Infinity, above));
  });

  expect(
    'each tree’s foot is at its own place, its lowest point at it',
    [
      byFoot.size > 5,
      [...byFoot.values()].every((lowest) => Math.abs(lowest) < 0.02),
    ],
    [true, true]
  );
}

{
  const mountains = swaysOf(laid('Mountains')),
    withSet = laid('Forest', [], (kind: string) => `model-${kind}`);

  expect(
    'rocks don’t sway; a set’s plants are its models’, so none laid sway',
    [
      mountains.length > 0,
      mountains.every(({ tall }) => tall === 0),
      Object.keys(withSet.plants).length > 0,
      swaysOf(withSet).every(({ tall }) => tall === 0),
    ],
    [true, true, true, true]
  );
}

// A ruin's glow, on a hut's square: laid apart from what's solid, round one middle on the square, a little over the
//  land, brightest there and none at its edge, in one colour; none on a square with no hut.
{
  const ruined = laid('Grassland', [], undefined, true),
    { positions, colours } = ruined.glow,
    points = positions.length / 3,
    // Its middle, the most solid of its points, and how far each other is from it, relative to the chunk's corner.
    brightest = Array.from({ length: points }, (_, n) => n).reduce(
      (best, n) => (colours[n * 4 + 3]! > colours[best * 4 + 3]! ? n : best),
      0
    ),
    [mu, mv] = [positions[brightest * 3]!, positions[brightest * 3 + 2]!],
    out = Array.from({ length: points }, (_, n) =>
      Math.hypot(positions[n * 3]! - mu, positions[n * 3 + 2]! - mv)
    ),
    reach = Math.max(...out),
    // How solid it is at its edge, and whether it thins the further out.
    edge = Math.max(
      ...out.flatMap((d, n) => (d > reach - 1e-6 ? [colours[n * 4 + 3]!] : []))
    ),
    thins = out.every(
      (d, n) =>
        d < reach / 2 - 1e-6 ||
        colours[n * 4 + 3]! <= colours[brightest * 4 + 3]! * 0.8
    ),
    tints = new Set(
      Array.from({ length: points }, (_, n) =>
        [0, 1, 2].map((c) => colours[n * 4 + c]!.toFixed(4)).join(',')
      )
    );

  expect(
    'a ruin has a glow round it on its square, apart from what’s solid: brightest at its middle, thinning out to none at its edge, in one colour; a square without a hut has none',
    [
      points >= 30 && points % 3 === 0,
      // Relative to the chunk's corner at (16, 0): on the square at (17, 3).
      mu > 1 && mu < 2 && mv > 3 && mv < 4,
      reach > 0.1 && reach < 0.6,
      edge,
      thins,
      tints.size,
      laid('Grassland').glow.positions.length,
    ],
    [true, true, true, 0, true, 1, 0]
  );
}

expect(
  'rocks and cactuses are too stiff to sway, by their kind or as a set names them on a terrain of their own; trees and crops aren’t',
  [
    ['rock', 'cactus', 'Mountains:rock', 'Desert:cactus'].map(isStill),
    ['conifer', 'wheat', 'Jungle:broadleaf', 'Desert:palm'].map(isStill),
  ],
  [
    [true, true, true, true],
    [false, false, false, false],
  ]
);

// The shaders.
{
  const wind = windUniforms({ u: 80, v: 50 }),
    { material } = overlayMaterial(wind),
    shader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
    };

  material.onBeforeCompile(
    shader as unknown as Parameters<typeof material.onBeforeCompile>[0],
    undefined as unknown as Parameters<typeof material.onBeforeCompile>[1]
  );

  expect(
    'the overlay’s points lean in the wind where they’re drawn, not where they’re lit from (so they find their still shadows), after where they are on their ground’s taken, by the wind the stage blows',
    [
      // Its sway is its four numbers, where they're said to be a plant's (`overlay/packed.ts`).
      shader.vertexShader.includes('attribute vec4 detail;') &&
        shader.vertexShader.includes(
          'vec4 sway = detail * float(detailKind == 2.0);'
        ),
      shader.vertexShader.includes(WIND_GLSL),
      shader.vertexShader.indexOf('vFieldGround = transformed.xz;') <
        shader.vertexShader.indexOf('windTransformed.xz += windLean('),
      shader.vertexShader.includes('#include <project_vertex>'),
      shader.vertexShader.includes(
        'vec4 mvPosition = modelViewMatrix * vec4(windTransformed, 1.0);'
      ),
      // Lit from where it stands: where three.js's own chunks after it find it is left as it was.
      shader.vertexShader.includes('transformed.xz += windLean('),
      shader.uniforms['windPhase'] === wind.windPhase,
      shader.uniforms['windWave'] === wind.windWave,
    ],
    [true, true, true, false, true, false, true, true]
  );

  const glowing = glowMaterial(wind),
    glowShader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: ShaderLib.basic.vertexShader,
      fragmentShader: ShaderLib.basic.fragmentShader,
    };

  glowing.onBeforeCompile(
    glowShader as unknown as Parameters<typeof glowing.onBeforeCompile>[0],
    undefined as unknown as Parameters<typeof glowing.onBeforeCompile>[1]
  );

  expect(
    'a ruin’s glow adds its light, as solid as each point says and as bright as it is now by the phase the stage blows, writing no depth; fading into the haze rather than taking its colour',
    [
      glowing.blending === AdditiveBlending,
      glowing.transparent && !glowing.depthWrite && glowing.vertexColors,
      glowShader.uniforms['glowPhase'] === wind.glowPhase,
      glowShader.fragmentShader.indexOf('diffuseColor.a *= glowPhase < 0.0') >
        glowShader.fragmentShader.indexOf('#include <color_fragment>'),
      glowShader.fragmentShader.includes('#include <color_fragment>'),
      glowShader.fragmentShader.includes('#include <fog_fragment>'),
      glowShader.fragmentShader.includes('gl_FragColor.a *= 1.0 - glowFog;'),
      glowing.customProgramCacheKey() !== material.customProgramCacheKey(),
    ],
    [true, true, true, true, true, false, true, true]
  );

  const burning = fireMaterial(wind),
    fireShader = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: ShaderLib.basic.vertexShader,
      fragmentShader: ShaderLib.basic.fragmentShader,
    };

  burning.onBeforeCompile(
    fireShader as unknown as Parameters<typeof burning.onBeforeCompile>[0],
    undefined as unknown as Parameters<typeof burning.onBeforeCompile>[1]
  );

  expect(
    'a rioting city’s flames are solid, in each point’s own colour, and flicker by the phase the stage blows: only a point over its tongue’s foot, after it’s placed, and not where it’s still',
    [
      !burning.transparent && burning.depthWrite && burning.vertexColors,
      fireShader.uniforms['flickerPhase'] === wind.flickerPhase,
      fireShader.vertexShader.indexOf(
        'if (flickerPhase >= 0.0 && color.a > 0.0) {'
      ) > fireShader.vertexShader.indexOf('#include <begin_vertex>'),
      fireShader.vertexShader.includes('#include <begin_vertex>'),
      // As `flickerAt` has it: each way's share of its height, how many times in a cycle, and its own step.
      [
        `transformed += color.a * vec3(`,
        `${FLICKER.sway} * sin(6.2831853 * (${FLICKER.across}.0 * flickerPhase + flickerOwn)),`,
        `${FLICKER.leap} * sin(6.2831853 * (${FLICKER.up}.0 * flickerPhase + flickerOwn * 3.0)),`,
        `${FLICKER.sway} * sin(6.2831853 * (${FLICKER.along}.0 * flickerPhase + flickerOwn * 2.0))`,
        'fract(sin(dot(position.xz, vec2(12.9898, 78.233))) * 43758.5453)',
      ].every((line) => fireShader.vertexShader.includes(line)),
      fireShader.fragmentShader === ShaderLib.basic.fragmentShader,
      burning.customProgramCacheKey() !== glowing.customProgramCacheKey(),
    ],
    [true, true, true, true, true, true, true]
  );

  // A set's plants', two models of different heights.
  const instanced = (tall: number) => {
      const plant = {
        uniforms: {} as Record<string, { value: unknown }>,
        vertexShader: ShaderLib.standard.vertexShader,
      };

      leanInstances(plant, wind, tall);

      return plant;
    },
    pine = instanced(2.5),
    wheat = instanced(0.4),
    leaning = pine.vertexShader.indexOf('mvPosition.xz += windLean(');

  expect(
    'a set’s plants lean each copy where it’s drawn, by how far above its foot, as tall as it’s drawn, each model its own height, by the wind the stage blows',
    [
      pine.vertexShader.includes(WIND_GLSL),
      pine.vertexShader.includes('uniform float plantTall;'),
      pine.vertexShader.includes('#include <project_vertex>'),
      ((placed: number) => placed >= 0 && leaning > placed)(
        pine.vertexShader.indexOf('mvPosition = instanceMatrix * mvPosition;')
      ),
      leaning <
        pine.vertexShader.indexOf('mvPosition = modelViewMatrix * mvPosition;'),
      // Lit from where it stands: where three.js's own chunks after it find it is left as it was.
      /\btransformed\s*(\.\w+\s*)?[-+*/]?=[^=]/.test(pine.vertexShader),
      pine.vertexShader.includes('length(instanceMatrix[1].xyz) * plantTall'),
      [pine.uniforms['plantTall']?.value, wheat.uniforms['plantTall']?.value],
      pine.uniforms['windPhase'] === wind.windPhase &&
        wheat.uniforms['windWave'] === wind.windWave,
    ],
    [true, true, false, true, true, false, true, [2.5, 0.4], true]
  );

  let threw: string | null = null;

  try {
    replaced('void main() {}', '#include <project_vertex>', '');
  } catch (error) {
    threw = (error as Error).message;
  }

  expect(
    'a shader’s patched where three.js’s chunk is, once; where it isn’t, it says so; a set’s plants’ chunk is where it’s looked for',
    [
      replaced('a #include <x> b #include <x>', '#include <x>', 'y'),
      threw,
      ShaderLib.standard.vertexShader.includes('#include <project_vertex>'),
      ShaderChunk.project_vertex.includes('instanceMatrix * mvPosition'),
    ],
    [
      'a y b #include <x>',
      'The shader has no #include <project_vertex> to patch for the wind.',
      true,
      true,
    ]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL wind: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS wind (${checks} checks)\n`);
