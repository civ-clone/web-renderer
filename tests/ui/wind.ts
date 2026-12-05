// The wind the 3D map's plants sway in (#1512, docs/3d-renderer.md §5.1), without a GPU:
//  - its gusts roll across the land a whole number of times round a world that repeats, so they meet themselves at
//    its seam, and along the wind down one that doesn't;
//  - it blows by the clock, round a gust's cycle; where less motion's asked for, it stays as it starts;
//  - the built-in set's plants laid in the overlay carry where each one's foot is, how far up it each point is, and how
//    tall it is, relative to the chunk's corner: all their points, and none but theirs, not rocks', not roads', and
//    none of a set's plants, which its models draw;
//  - the shaders are patched where three.js's chunks are, and say so where they aren't;
//  - a ruin's glint (#1513, `glint.ts`): flashing by the clock, steady where less motion's asked for; its points marked
//    in their sway, about its middle over the ruin, on a hut's square and no other's; drawn as big and glowing as
//    brightly as it is now.

import { ShaderChunk, ShaderLib } from 'three';
import { Tile } from '@civ-clone/ui-protocol/types';
import overlayFor, {
  OverlayNeighbour,
} from '@civ-clone/ui-map-3d/overlay/overlayFor';
import overlayMesh, {
  OverlayPlace,
  PLANT_HEIGHT,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import overlayMaterial, {
  overlayDepthMaterial,
} from '@civ-clone/ui-map-3d/overlayMaterial';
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
import { GLINT, GLINT_GLSL, GLINT_MARK } from '@civ-clone/ui-map-3d/glint';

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

  const glint = (seconds: number, moving: boolean) => {
    blow(wind, seconds, moving);

    return wind.glintPhase.value;
  };

  expect(
    'a glint flashes by the clock, round its own cycle; marked still where less motion’s asked for',
    [
      glint(0, true),
      Math.abs(glint(GLINT.cycle / 4, true) - 0.25) < 1e-9,
      Math.abs(glint(GLINT.cycle * 1000.5, true) - 0.5) < 1e-6,
      glint(1234.5, false),
      windUniforms({ u: 80, v: null }).glintPhase.value,
    ],
    [0, true, true, -1, -1]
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

// A ruin's glint, on a hut's square: its points marked in their sway, all about one middle on the square, over the
//  ruin's highest point but for its own, and a little of the way across it; none on a square with no hut.
{
  const ruined = laid('Grassland', [], undefined, true),
    points = swaysOf(ruined),
    glinting = points.filter(({ tall }) => tall === GLINT_MARK),
    middles = new Set(glinting.map(({ foot }) => foot.join(','))),
    [mu, mv] = glinting[0]?.foot ?? [NaN, NaN],
    // Its middle's height: each point's, less how far above it it is.
    middleY = glinting.map(({ y, above }) => y - above),
    // What else is laid under it, near it across the ground: the ruin's tower's top, its highest.
    highest = Math.max(
      ...points
        .filter(
          ({ tall }, point) =>
            tall !== GLINT_MARK &&
            Math.hypot(
              ruined.positions[point * 3]! - mu!,
              ruined.positions[point * 3 + 2]! - mv!
            ) < 0.03
        )
        .map(({ y }) => y)
    ),
    reach = Math.max(...glinting.map(({ above }) => Math.abs(above)));

  expect(
    'a ruin has a glint: its points marked in their sway, all about one middle on its square, over the tower; a square without a hut has none',
    [
      glinting.length > 20,
      middles.size,
      mu! > 1 && mu! < 2 && mv! > 3 && mv! < 4,
      middleY.every((y) => Math.abs(y - middleY[0]!) < 1e-5),
      Number.isFinite(highest) && middleY[0]! > highest,
      reach > 0.01 && reach < 0.1,
      swaysOf(laid('Grassland')).some(({ tall }) => tall === GLINT_MARK),
    ],
    [true, 1, true, true, true, true, false]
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
      shader.vertexShader.includes('attribute vec4 sway;'),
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

  expect(
    'a glint’s points are drawn as big as it is now about its middle, before they’re placed, and glow as brightly whatever lights them, by the phase the stage blows',
    [
      shader.vertexShader.includes(GLINT_GLSL),
      shader.vertexShader.indexOf('if (sway.w < 0.0) {') >
        shader.vertexShader.indexOf('windTransformed.xz += windLean(') &&
        shader.vertexShader.indexOf('if (sway.w < 0.0) {') <
          shader.vertexShader.indexOf(
            'vec4 mvPosition = modelViewMatrix * vec4(windTransformed, 1.0);'
          ),
      shader.vertexShader.includes(
        'windTransformed = glintMiddle + (transformed - glintMiddle) * glintShown.y;'
      ),
      shader.fragmentShader.includes('varying float vGlint;'),
      shader.fragmentShader.indexOf(
        'totalEmissiveRadiance += diffuseColor.rgb * vGlint;'
      ) > shader.fragmentShader.indexOf('#include <emissivemap_fragment>'),
      shader.fragmentShader.indexOf('#include <emissivemap_fragment>') >= 0,
      shader.uniforms['glintPhase'] === wind.glintPhase,
    ],
    [true, true, true, true, true, true, true]
  );

  const depthMaterial = overlayDepthMaterial(),
    depth = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: ShaderLib.depth.vertexShader,
      fragmentShader: ShaderLib.depth.fragmentShader,
    };

  depthMaterial.onBeforeCompile(
    depth as unknown as Parameters<typeof depthMaterial.onBeforeCompile>[0],
    undefined as unknown as Parameters<typeof depthMaterial.onBeforeCompile>[1]
  );

  expect(
    'a glint casts no shadow: where the overlay’s shadows are cast, its points are all drawn at its middle, and a plant’s where it stands',
    [
      depth.vertexShader.includes('attribute vec4 sway;'),
      depth.vertexShader.indexOf('if (sway.w < 0.0) {') >
        depth.vertexShader.indexOf('#include <begin_vertex>') &&
        depth.vertexShader.indexOf('if (sway.w < 0.0) {') <
          depth.vertexShader.indexOf('#include <project_vertex>'),
      depth.vertexShader.includes(
        'transformed = vec3(sway.x, transformed.y - sway.z, sway.y);'
      ),
      depth.vertexShader.includes('windLean('),
      depthMaterial.customProgramCacheKey() !==
        material.customProgramCacheKey(),
    ],
    [true, true, true, false, true]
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
