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
  DataTexture,
  DoubleSide,
  FrontSide,
  MeshStandardMaterial,
  ShaderLib,
  Side,
  Vector2,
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
  LAKE,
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
        'vAfloatY = afloatWorld.y;\n  vAfloatXZ = afloatWorld.xz;\n  #include <project_vertex>'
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
        `diffuseColor.rgb = mix(diffuseColor.rgb, afloatInto, ${AFLOAT.tint} * afloatUnder);`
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

// On a lake (#1532): tinted towards a lake's colour as much as the water there is a lake's, read where the river's water
//  reads it (the alpha of the water's texture, by the land's points), and towards the sea's elsewhere; with a program
//  of its own, as its shader's another. Without the lakes, as before.
{
  const texture = new DataTexture(),
    lakeColour = new Color('#6b8a6c'),
    lakeDeep = new Color('#2f5f66'),
    plain = afloatMaterial(new MeshStandardMaterial(), SHALLOW),
    onLakes = afloatMaterial(new MeshStandardMaterial(), SHALLOW, {
      texture,
      ground: {
        columns: 8,
        rows: 4,
        spacingU: 0.5,
        spacingV: 0.25,
        wrapsV: false,
      },
      shallow: lakeColour,
      deep: lakeDeep,
    }),
    shaderOf = (material: MeshStandardMaterial) => {
      const shader = {
        uniforms: {} as Record<string, { value: unknown }>,
        vertexShader: ShaderLib.physical.vertexShader,
        fragmentShader: ShaderLib.physical.fragmentShader,
      };

      material.onBeforeCompile(shader as never, undefined as never);

      return shader;
    },
    [lakes, sea] = [onLakes, plain].map(shaderOf);

  expect(
    'on a lake, what swims is tinted towards a lake’s colour as much as the water’s a lake’s, read as the river’s water reads it; without the lakes, towards the sea’s, as before',
    [
      lakes!.uniforms['afloatLakes']?.value === texture,
      (lakes!.uniforms['afloatLake']?.value as Color).equals(lakeColour),
      (lakes!.uniforms['afloatLakeDeep']?.value as Color).equals(lakeDeep),
      (lakes!.uniforms['afloatCell']?.value as Vector2).equals(
        new Vector2(0.5, 0.25)
      ),
      (lakes!.uniforms['afloatSize']?.value as Vector2).equals(
        new Vector2(8, 4)
      ),
      lakes!.vertexShader.includes('vAfloatXZ = afloatWorld.xz;'),
      lakes!.fragmentShader.includes(
        'vec4 afloatHere = texture2D(afloatLakes, (vAfloatXZ / afloatCell + 0.5) / afloatSize);'
      ),
      // Its shallows' at its shore, its depths' further out, as the lake's surface is drawn.
      lakes!.fragmentShader.includes(
        `vec3 afloatInto = mix(afloatWater, mix(afloatLake, afloatLakeDeep, smoothstep(0.0, ${LAKE.deep}, -afloatHere.r)), afloatHere.a);`
      ),
      lakes!.fragmentShader.includes(
        'diffuseColor.rgb = mix(diffuseColor.rgb, afloatInto,'
      ),
      onLakes.customProgramCacheKey() !== plain.customProgramCacheKey(),
      sea!.fragmentShader.includes('vec3 afloatInto = afloatWater;'),
      'afloatLakes' in sea!.uniforms ||
        sea!.fragmentShader.includes('afloatLakes'),
    ],
    [true, true, true, true, true, true, true, true, true, true, true, false]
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
