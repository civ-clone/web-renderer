// What swims in the sea on the 3D map (#1510, `afloat.ts`), without a GPU:
//  - a set's model drawing fish or whales swims, by the special's name or its terrain's and name, all it draws;
//    nothing else does, nor one that draws beasts on the land too;
//  - what's under the sea's surface is seen through the water: all of it at the surface and over it, less the deeper
//    to `AFLOAT.seen` of it by `AFLOAT.fade` under, and tinted towards the water's colour as much as `AFLOAT.tint`;
//  - its material's a copy, drawn with what's see-through, the original left as it was, its own program, doing what the
//    original did first and then the same as the tested copies, with the same numbers;
//  - a double-sided one's drawn in two passes, each keeping less, so it's as seen as a one-sided one at every depth, by
//    its side as it was copied, with a program of its own;
//  - it's drawn after the sea and before the grid's lines.

import {
  BackSide,
  Color,
  DoubleSide,
  FrontSide,
  MeshStandardMaterial,
  ShaderLib,
  Side,
} from 'three';
import {
  AFLOAT,
  afloatMaterial,
  afloatPassSeen,
  afloatSeen,
  afloatSpecials,
  afloatTint,
} from '@civ-clone/ui-map-3d/afloat';
import {
  AFLOAT_ORDER,
  GRID_ORDER,
  SEA_ORDER,
  SHALLOW,
} from '@civ-clone/ui-map-3d/water';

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

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

expect(
  'fish and whales swim, by their own names or their terrain’s and theirs; nothing else does, nor a model drawing beasts on the land too',
  [
    afloatSpecials(['Fish']),
    afloatSpecials(['Ocean:Fish']),
    afloatSpecials(['Fish', 'Whales']),
    afloatSpecials(['Horse', 'Whales']),
    afloatSpecials(['Horse']),
    afloatSpecials(['Fishing']),
    afloatSpecials([]),
  ],
  [true, true, true, false, false, false, false]
);

expect(
  'all of it seen at the sea’s surface and over it; less the deeper, to `seen` by `fade` under; tinted as much as `tint` there',
  [
    afloatSeen(0.05),
    afloatSeen(0),
    near(afloatSeen(-AFLOAT.fade), AFLOAT.seen),
    near(afloatSeen(-1), AFLOAT.seen),
    afloatSeen(-AFLOAT.fade / 2) < 1 &&
      afloatSeen(-AFLOAT.fade / 2) > AFLOAT.seen,
    afloatTint(0.05),
    afloatTint(0),
    near(afloatTint(-AFLOAT.fade), AFLOAT.tint),
  ],
  [1, 1, true, true, true, 0, 0, true]
);

{
  const original = new MeshStandardMaterial({ roughness: 0.85 }),
    // What the original does as it's made ready, which the copy does first.
    marker = '// as the original';

  original.onBeforeCompile = (shader) => {
    shader.fragmentShader = `${marker}\n${shader.fragmentShader}`;
  };

  const afloat = afloatMaterial(original, SHALLOW),
    // three's own, so an anchor it no longer has fails here rather than leaving the shader as it was.
    shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: ShaderLib.physical.vertexShader,
      fragmentShader: ShaderLib.physical.fragmentShader,
    };

  afloat.onBeforeCompile(shader as never, undefined as never);

  expect(
    'a swimmer’s material is a see-through copy with a program of its own, the original as it was, and is under the surface as its tested copies are, with their numbers',
    [
      afloat !== original,
      afloat.transparent,
      afloat.depthWrite,
      original.transparent,
      afloat.customProgramCacheKey() !== original.customProgramCacheKey(),
      shader.fragmentShader.includes(marker),
      shader.vertexShader.includes('afloatAt = instanceMatrix * afloatAt;'),
      shader.vertexShader.includes(
        'vAfloatY = (modelMatrix * afloatAt).y;\n  #include <project_vertex>'
      ),
      // After skinning, so a rigged copy's faded as it's posed.
      shader.vertexShader.indexOf('#include <skinning_vertex>') <
        shader.vertexShader.indexOf('vAfloatY ='),
      // Two passes for a double-sided model, as three.js draws one see-through, each by `afloatPassSeen`.
      !afloat.forceSinglePass,
      shader.fragmentShader.indexOf('float afloatUnder') <
        shader.fragmentShader.indexOf('diffuseColor.a *= 1.0 -'),
      shader.fragmentShader.includes(
        `float afloatUnder = smoothstep(0.0, ${AFLOAT.fade}, -vAfloatY);`
      ),
      shader.fragmentShader.includes(
        `diffuseColor.rgb = mix(diffuseColor.rgb, afloatWater, ${AFLOAT.tint} * afloatUnder);`
      ),
      // After the alpha test, so a cut-out's cut by its own alpha first.
      shader.fragmentShader.indexOf('#include <alphatest_fragment>') <
        shader.fragmentShader.indexOf(
          `diffuseColor.a *= 1.0 - ${1 - AFLOAT.seen} * afloatUnder;`
        ),
      (shader.uniforms['afloatWater']?.value as Color).equals(SHALLOW),
    ],
    [
      true,
      true,
      true,
      false,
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

// A double-sided model, drawn in two passes, back faces then front: each keeps less under the surface, so the sea's
//  as much behind both as behind one pass of a one-sided model, at every depth. Which it is is read as it's copied,
//  as three.js turns the copy's side to each pass's as it makes it ready; and it has a program of its own, as its
//  shader's another.
{
  const made = (side: Side, drawn: Side) => {
      const copy = afloatMaterial(new MeshStandardMaterial({ side }), SHALLOW),
        shader = {
          uniforms: {} as Record<string, { value: unknown }>,
          vertexShader: ShaderLib.physical.vertexShader,
          fragmentShader: ShaderLib.physical.fragmentShader,
        };

      copy.side = drawn;
      copy.onBeforeCompile(shader as never, undefined as never);

      return {
        key: copy.customProgramCacheKey(),
        shader: shader.fragmentShader,
      };
    },
    one = made(FrontSide, FrontSide),
    back = made(DoubleSide, BackSide),
    front = made(DoubleSide, FrontSide),
    depths = [0.02, 0, -0.01, -0.02, -0.04, -0.06, -0.08, -1];

  expect(
    'a double-sided swimmer, drawn in two passes, each keeps as much less under the surface as leaves it as seen as one pass of a one-sided one, at every depth, by its side as it was copied, with a program of its own',
    [
      depths.every((y) => near(afloatPassSeen(y, false), afloatSeen(y))),
      depths.every((y) =>
        near((1 - afloatPassSeen(y, true)) ** 2, 1 - afloatSeen(y))
      ),
      // Each pass keeps less than one would, wherever it's under the surface, and as much over it.
      depths.every((y) =>
        y < 0
          ? afloatPassSeen(y, true) < afloatSeen(y)
          : afloatPassSeen(y, true) === 1
      ),
      one.shader.includes(
        `diffuseColor.a *= 1.0 - ${1 - AFLOAT.seen} * afloatUnder;`
      ),
      [back, front].every(({ shader }) =>
        shader.includes(
          `diffuseColor.a *= 1.0 - sqrt(${1 - AFLOAT.seen} * afloatUnder);`
        )
      ),
      back.key === front.key,
      one.key !== front.key,
    ],
    [true, true, true, true, true, true, true]
  );
}

expect(
  'what swims is drawn after the sea and before the grid’s lines',
  AFLOAT_ORDER > SEA_ORDER && AFLOAT_ORDER < GRID_ORDER,
  true
);

if (failures.length > 0) {
  process.stderr.write(
    `FAIL afloat: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS afloat (${checks} checks)\n`);
