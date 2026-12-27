// The smoke and fire the 3D map draws (#1932, #1933, #1934, `plume.ts`), without a GPU:
//  - a plume's puffs and embers come round to where they were each cycle, so it loops with no seam;
//  - still, a plume's whole: its puffs spread up all of it, as the land's laid with no motion;
//  - every puff and ember is within the balls `plumeEnvelope` gives, whatever its seed, step and phase, so what's laid
//    round a plume is kept clear of all of it; and within the reach a stage widens its bounds by (`plumeReach`);
//  - a fire's flames lick and flicker a whole number of times round a cycle too, no taller than `fireReach` allows;
//  - the shaders are patched where three.js's chunks are, each with a program of its own;
//  - the noise the smoke billows and the flames lick by tiles, so neither shows a seam as it scrolls;
//  - a battle's puffs (`billows.ts`) are drawn as smoke is, their materials used again once given back.

import { ShaderLib } from 'three';
import type { MeshBasicMaterial } from 'three';
import { Puffs, shapePuff } from '@civ-clone/ui-map-3d/billows';
import { SMOKE_ORDER } from '@civ-clone/ui-map-3d/water';
import {
  FLAME,
  PLUME,
  Plume,
  emberAt,
  fireMaterial,
  fireReach,
  plumeEmbers,
  plumeEnvelope,
  plumeNoise,
  plumePuffs,
  plumeRate,
  plumeReach,
  puffAt,
  smokeMaterial,
} from '@civ-clone/ui-map-3d/plume';
import { windUniforms } from '@civ-clone/ui-map-3d/wind';
import { plumeClearOf } from '@civ-clone/ui-map-3d/overlay/disorder';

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

// A share, 0 to 1, the same each run.
const shareOf = (n: number): number => {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;

  return x - Math.floor(x);
};

// Plumes big and small, leaning every way, as a volcano's, a riot's and a factory's are.
const plumes: Plume[] = [0.15, 0.3, 0.45, 0.6, 1].flatMap((scale, index) =>
  [0, 1, 2].map((way) => {
    const angle = (way / 3 + index * 0.17) * Math.PI * 2;

    return {
      foot: [0, 0, 0] as const,
      scale,
      lean: [Math.cos(angle), Math.sin(angle)] as const,
    };
  })
);

// Each a puff's or an ember's own: a seed and a step through its life.
const owns = Array.from({ length: 40 }, (_, n) => [
  shareOf(n * 2),
  shareOf(n * 2 + 1),
]);

// Around, as each comes round a cycle.
{
  const off = (a: { at: number[]; size: number }, b: typeof a): number =>
    Math.max(
      ...a.at.map((each, k) => Math.abs(each - b.at[k]!)),
      Math.abs(a.size - b.size)
    );

  let puffs = 0,
    embers = 0;

  plumes.forEach((plume) =>
    owns.forEach(([seed, step]) => {
      const rate = plumeRate(plume.scale);

      puffs = Math.max(
        puffs,
        off(
          puffAt(1e-9, plume, seed!, step!, rate),
          puffAt(1 - 1e-9, plume, seed!, step!, rate)
        )
      );
      embers = Math.max(
        embers,
        off(
          emberAt(1e-9, plume, seed!, step!),
          emberAt(1 - 1e-9, plume, seed!, step!)
        )
      );
    })
  );

  expect(
    'a plume’s puffs and embers each come round to where they were as a cycle ends, so it loops with no seam',
    [puffs < 1e-5, embers < 1e-5],
    [true, true]
  );
}

// Still, a whole plume.
{
  const plume = plumes[6]!,
    count = plumePuffs(plume.scale),
    ages = Array.from(
      { length: count },
      (_, n) =>
        puffAt(
          0,
          plume,
          shareOf(n),
          (n * 0.6180339887) % 1,
          plumeRate(plume.scale)
        ).age
    ).sort((a, b) => a - b),
    gaps = ages.map((age, n) =>
      n === 0 ? age + 1 - ages[ages.length - 1]! : age - ages[n - 1]!
    );

  expect(
    'still, a plume’s whole, its puffs spread up all of it from its foot to its top with no great gap',
    [
      Math.max(...gaps) < 2.5 / count,
      plumePuffs(PLUME.fewest / PLUME.puffs / 2),
      plumeEmbers(0),
    ],
    [true, PLUME.fewest, 2]
  );
}

// Within its envelope, and within its reach.
{
  const outside: string[] = [];
  let reachedPast = 0;

  plumes.forEach((plume) => {
    const balls = plumeEnvelope(plume.scale, plume.lean, 16),
      reach = plumeReach([
        plume.scale,
        plume.lean[0],
        plume.lean[1],
        plumeRate(plume.scale),
      ]);

    owns.forEach(([seed, step]) => {
      for (let phase = 0; phase < 1; phase += 1 / 97) {
        [
          puffAt(phase, plume, seed!, step!, plumeRate(plume.scale)),
          emberAt(phase, plume, seed!, step!),
        ].forEach(({ at, size }, kind) => {
          const within = balls.some(
            ({ at: middle, reach }) =>
              Math.hypot(
                at[0] - middle[0],
                at[1] - middle[1],
                at[2] - middle[2]
              ) +
                size <=
              reach + 1e-9
          );

          if (!within && outside.length < 3) {
            outside.push(
              `${kind === 0 ? 'puff' : 'ember'} of ${
                plume.scale
              } at ${phase.toFixed(3)}`
            );
          }

          reachedPast = Math.max(reachedPast, Math.hypot(...at) + size - reach);
        });
      }
    });
  });

  expect(
    'every puff and every ember of a plume, whatever its seed, its step and its phase, is within the balls up it that what’s laid round it keeps clear of, and within how far a stage reaches past its foot for it',
    [outside, reachedPast <= 1e-9],
    [[], true]
  );
}

// A fire's flames.
{
  const wind = windUniforms({ u: 80, v: 50 }),
    fire = fireMaterial(wind, plumeNoise()),
    smoke = smokeMaterial(wind, plumeNoise()),
    patched = (material: typeof fire) => {
      const shader = {
        uniforms: {} as Record<string, unknown>,
        vertexShader: ShaderLib.basic.vertexShader,
        fragmentShader: ShaderLib.basic.fragmentShader,
      };

      material.onBeforeCompile(
        shader as unknown as Parameters<typeof material.onBeforeCompile>[0],
        undefined as unknown as Parameters<typeof material.onBeforeCompile>[1]
      );

      return shader;
    },
    fireShader = patched(fire),
    smokeShader = patched(smoke),
    // Every number the phase is multiplied by, or a turn of it is: each a whole number of times round a cycle.
    rounds = [
      ...fireShader.fragmentShader.matchAll(/plumePhase \* ([0-9.]+)/g),
      ...fireShader.vertexShader.matchAll(/sin\(t \* ([0-9.]+)/g),
    ].map(([, times]) => Number(times)),
    // How tall a flame flickers, of its height, at its tallest: its waves' heights together.
    flicker = fireShader.vertexShader.match(
      /\(([0-9.]+) \+ ([0-9.]+) \* sin\(t \* [0-9.]+ \+ s \* [0-9.]+\) \+ ([0-9.]+) \* sin/
    ),
    bend = fireShader.vertexShader.match(
      /float bend = \(sin\([^)]*\) \* ([0-9.]+) \+ sin\([^)]*\) \* ([0-9.]+)\) \* ([0-9.]+)/
    ),
    bending =
      bend === null
        ? NaN
        : (Number(bend[1]) + Number(bend[2])) * Number(bend[3]),
    tallest =
      flicker === null
        ? NaN
        : flicker.slice(1).reduce((sum, each) => sum + Number(each), 0);

  expect(
    'a fire’s flames lick and flicker a whole number of times round a cycle, so they loop with the smoke; no taller, nor further aside, than a stage reaches for; its embers rising as its plume’s do',
    [
      rounds.length >= 6 &&
        rounds.every((times) => Number.isInteger(times) && times > 0),
      Math.abs(tallest - FLAME.tallest) < 1e-9,
      // How far a flame's top bends aside, of its width, at most: its waves' heights together, as far as `FLAME.bend`.
      Math.abs(bending - FLAME.bend) < 1e-9,
      fireReach([0.45, 1, 0, 1]) === plumeReach([0.45, 1, 0, 0]),
    ],
    [true, true, true, true]
  );

  expect(
    'the smoke and the fire are patched where three.js’s chunks are, each with a program of its own, moved by the stage’s phase',
    [
      [fireShader, smokeShader].map(
        ({ vertexShader, fragmentShader }) =>
          !vertexShader.includes('#include <project_vertex>') &&
          !fragmentShader.includes('#include <color_fragment>') &&
          vertexShader.includes('gl_Position = projectionMatrix * mvPosition;')
      ),
      !fireShader.fragmentShader.includes('#include <fog_fragment>'),
      [fire, smoke].map((material) => material.customProgramCacheKey()),
      [fireShader, smokeShader].every(
        ({ uniforms }) => uniforms['plumePhase'] === wind.plumePhase
      ),
      [fire, smoke].map(({ depthWrite, transparent }) => [
        depthWrite,
        transparent,
      ]),
      // Its flames' cores drawn into the depth alone, none of their colour, and none of its embers.
      (() => {
        const cores = fireMaterial(wind, plumeNoise(), true),
          { fragmentShader } = patched(cores);

        return [
          cores.customProgramCacheKey(),
          cores.depthWrite,
          cores.colorWrite,
          // Among the see-through, so it's drawn at its own order after the colour, not with the solids before it.
          cores.transparent,
          fragmentShader.includes(
            `if (plumeKind > 0.5 || fireAlpha < ${FLAME.core}) discard;`
          ),
        ];
      })(),
    ],
    [
      [true, true],
      true,
      ['plume-fire', 'plume-smoke'],
      true,
      [
        [false, true],
        [false, true],
      ],
      ['plume-fire-depth', true, false, true, true],
    ]
  );
}

// Clear of what stands round it.
{
  const plume: Plume = { foot: [0, 0.5, 0], scale: 0.3, lean: [1, 0] },
    // Where it drifts to, halfway up, and how high it is there.
    [mu, my, mv] = plumeEnvelope(plume.scale, plume.lean, 16)[8]!.at,
    spire = (crown: number, at: [number, number]) => ({
      at,
      width: 0.02,
      eaves: crown,
      peak: crown,
    });

  expect(
    'a plume’s kept clear of what stands round it: a spire in the way the wind takes it, as high as it drifts, is in it; one lower than all of it, one behind it, or one far off, isn’t',
    [
      plumeClearOf(plume, 16, [spire(0.5 + my + 0.05, [mu, mv])]),
      plumeClearOf(plume, 16, [spire(0.5, [mu, mv])]),
      plumeClearOf(plume, 16, [spire(2, [-0.3, 0])]),
      plumeClearOf(plume, 16, [spire(2, [mu, mv + 1])]),
      plumeClearOf(plume, 16, []),
    ],
    [false, true, true, true, true]
  );
}

// The noise tiles.
{
  const noise = plumeNoise(),
    { data, width, height } = noise.image as {
      data: Uint8Array;
      width: number;
      height: number;
    },
    at = (x: number, y: number, channel: number) =>
      data[
        (((y + height) % height) * width + ((x + width) % width)) * 4 + channel
      ]!;

  let seam = 0,
    within = 0;

  for (let channel = 0; channel < 4; channel++) {
    for (let n = 0; n < width; n++) {
      seam = Math.max(
        seam,
        Math.abs(at(0, n, channel) - at(-1, n, channel)),
        Math.abs(at(n, 0, channel) - at(n, -1, channel))
      );
      within = Math.max(
        within,
        Math.abs(at(width / 2, n, channel) - at(width / 2 - 1, n, channel)),
        Math.abs(at(n, height / 2, channel) - at(n, height / 2 - 1, channel))
      );
    }
  }

  expect(
    'the noise the smoke billows and the flames lick by tiles: no more of a step across its edges than across its middle, and it repeats as it’s read past them',
    [seam <= within * 1.5, noise.wrapS === noise.wrapT, noise.wrapS === 1000],
    [true, true, true]
  );
}

// A battle's puffs (`billows.ts`): drawn at smoke's order, or the sea would be painted over them; each with numbers
//  of its own, its material used again once it's given back; gone at the end of its time.
{
  const puffs = new Puffs(windUniforms({ u: 40, v: null }), plumeNoise()),
    first = puffs.take(),
    second = puffs.take(),
    numbers = (material: MeshBasicMaterial) =>
      material.userData['puff'] as {
        puffSize: { value: number };
        puffFlash: { value: number };
      },
    mesh = puffs.mesh(first, 3);

  shapePuff(first, 0, 0.35, true);
  shapePuff(second, 1, 1, false);

  const shaped = [
    numbers(first).puffSize.value,
    numbers(first).puffFlash.value,
    numbers(second).puffFlash.value,
    first.visible,
    second.visible,
  ];

  puffs.give(second);

  expect(
    'a puff: drawn at smoke’s order, its numbers its own, gone at its end, its material used again once given back',
    [mesh.renderOrder, shaped, puffs.take() === second, puffs.take() === first],
    [SMOKE_ORDER, [0.35, 1, 0, true, false], true, false]
  );

  shapePuff(second, 0.1, 1, true);

  expect(
    'a puff’s material used again is drawn again, and flashes only as its new puff does',
    [second.visible, numbers(second).puffFlash.value > 0],
    [true, true]
  );

  // Its shaders declare every number of its own they use, or they wouldn't compile.
  const shader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader: ShaderLib.basic.vertexShader,
    fragmentShader: ShaderLib.basic.fragmentShader,
  };

  first.onBeforeCompile(
    shader as unknown as Parameters<typeof first.onBeforeCompile>[0],
    undefined as unknown as Parameters<typeof first.onBeforeCompile>[1]
  );

  expect(
    'a puff’s shaders declare each of its own numbers they use',
    [shader.vertexShader, shader.fragmentShader].map((source) =>
      [...new Set(source.match(/\bpuff[A-Z]\w*/g))].filter(
        (name) => !source.includes(`uniform float ${name};`)
      )
    ),
    [[], []]
  );

  puffs.dispose();
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL plume: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS plume (${checks} checks)\n`);
