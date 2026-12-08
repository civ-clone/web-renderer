// How much of the graphics card's memory the 3D map takes, about (`memory.ts`, plan 6.2), without a GPU:
//  - a mesh's points are counted once however many meshes draw them, with its indices, and a mesh drawn many times
//    over has where each copy stands;
//  - a picture is counted once however many materials have it, in a shader's uniforms too, with its smaller copies
//    where it has them, and by what it was given where it's made of numbers or packed; one a shader's handed as it's
//    compiled where that's said, and a figure's bones;
//  - numbers let go of once the card has them are counted as what it has;
//  - the canvas and the sun's shadow map are counted, antialiased or not, and nothing for no shadow map.

import {
  Bone,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CompressedTexture,
  DataTexture,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Skeleton,
  SkinnedMesh,
  Texture,
} from 'three';
import { holds, memoryOf, textureBytes } from '@civ-clone/ui-map-3d/memory';
import { giveOverlay, onCard } from '@civ-clone/ui-map-3d/stage';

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

const none = { width: 0, height: 0, samples: 1, shadowMap: 0 };

// A box: 24 points, each with a place, a normal and a place on a picture (8 numbers of 4 bytes), and 36 indices of 2.
const box = new BoxGeometry(1, 1, 1),
  boxBytes = 24 * 8 * 4 + 36 * 2;

{
  const scene = new Scene(),
    material = new MeshBasicMaterial();

  scene.add(new Mesh(box, material), new Mesh(box, material));

  expect(
    'a mesh’s points and indices are counted once, however many meshes draw them',
    memoryOf(scene, none),
    { geometries: boxBytes, textures: 0, targets: 0, total: boxBytes }
  );

  scene.add(new InstancedMesh(box, material, 10));

  expect(
    'a mesh drawn many times over has where each copy stands counted too',
    memoryOf(scene, none).geometries,
    boxBytes + 10 * 16 * 4
  );
}

{
  const picture = new Texture({ width: 64, height: 32 } as HTMLImageElement),
    plain = new Texture({ width: 64, height: 32 } as HTMLImageElement),
    numbers = new DataTexture(new Uint8Array(8 * 8 * 4), 8, 8, RGBAFormat),
    packed = new CompressedTexture(
      [
        { data: new Uint8Array(100), width: 16, height: 16 },
        { data: new Uint8Array(25), width: 8, height: 8 },
      ] as unknown as ConstructorParameters<typeof CompressedTexture>[0],
      16,
      16
    );

  plain.generateMipmaps = false;

  expect(
    'a picture takes four bytes a texel, a third as much again with its smaller copies; one made of numbers or packed, what it was given',
    [picture, plain, numbers, packed].map(textureBytes),
    [Math.round(64 * 32 * 4 * (4 / 3)), 64 * 32 * 4, 8 * 8 * 4, 125]
  );

  const scene = new Scene();

  scene.add(
    new Mesh(box, new MeshBasicMaterial({ map: plain })),
    new Mesh(box, [
      new MeshBasicMaterial({ map: plain }),
      new MeshBasicMaterial({ alphaMap: numbers }),
    ]),
    new Mesh(
      box,
      new ShaderMaterial({
        uniforms: { art: { value: packed }, by: { value: 2 } },
      })
    )
  );

  expect(
    'a picture is counted once however many materials have it, and in a shader’s uniforms',
    memoryOf(scene, none).textures,
    64 * 32 * 4 + 8 * 8 * 4 + 125
  );

  // One a shader's handed only as it's compiled, as the land's detail is; and a figure's bones.
  const compiled = new MeshBasicMaterial(),
    handed = new DataTexture(new Uint8Array(4 * 4 * 4), 4, 4, RGBAFormat),
    figure = new SkinnedMesh(box, compiled),
    skeleton = new Skeleton([new Bone(), new Bone()]);

  holds(compiled, handed);
  holds(compiled, plain);
  figure.bind(skeleton);
  skeleton.computeBoneTexture();
  scene.add(figure);

  expect(
    'a picture a shader’s handed as it’s compiled is counted where it’s said to be, once; and a figure’s bones',
    memoryOf(scene, none).textures,
    64 * 32 * 4 +
      8 * 8 * 4 +
      125 +
      4 * 4 * 4 +
      textureBytes(skeleton.boneTexture!)
  );
}

// Numbers let go of once the card has them (`onCard`): still counted as what they take there.
{
  const geometry = new BufferGeometry(),
    places = new BufferAttribute(new Float32Array(30), 3),
    ways = onCard(new BufferAttribute(new Int8Array(30), 3, true)),
    kinds = onCard(new BufferAttribute(new Uint8Array(10), 1)),
    scene = new Scene();

  geometry.setAttribute('position', places);
  geometry.setAttribute('normal', ways);
  geometry.setAttribute('detailKind', kinds);
  scene.add(new Mesh(geometry, new MeshBasicMaterial()));

  const before = memoryOf(scene, none).geometries;

  // As three.js does once it's given the card each.
  [places, ways, kinds].forEach((attribute) => attribute.onUploadCallback());

  expect(
    'numbers let go of once the card has them are of their kind still, none of them, and counted as what the card has; the rest are kept',
    [
      before,
      memoryOf(scene, none).geometries,
      ways.array instanceof Int8Array,
      kinds.array instanceof Uint8Array,
      [places.array.length, ways.array.length, kinds.array.length],
      [ways.count, kinds.count],
    ],
    [120 + 30 + 10, 120 + 30 + 10, true, true, [30, 0, 0], [10, 10]]
  );
}

// What's laid on the land given to the card, let go of once it has it, and given afresh where the card's lost it
//  (`giveOverlay`): the same numbers again, in full.
{
  const geometry = new BufferGeometry(),
    mesh = {
      normals: new Float32Array([0, 1, 0, 1, 0, 0]),
      colours: new Float32Array([1, 0.5, 0, 0, 0, 1]),
      grain: new Float32Array([0, 0, 0, 1]),
      grainShift: new Float32Array([0, 0, 0.5, 0.25]),
      sway: new Float32Array(8),
      facade: new Float32Array(8),
    },
    names = ['normal', 'color', 'detail', 'detailKind'],
    held = () => names.map((name) => [...geometry.getAttribute(name).array]),
    first = (giveOverlay(geometry, mesh), held());

  names.forEach((name) =>
    (geometry.getAttribute(name) as BufferAttribute).onUploadCallback()
  );

  const letGo = held();

  giveOverlay(geometry, mesh);

  expect(
    'what’s laid on the land is let go of once the card has it, and given afresh as it was where the card’s lost it',
    [first, letGo, JSON.stringify(held()) === JSON.stringify(first)],
    [
      [
        [0, 127, 0, 127, 0, 0],
        [65535, 32768, 0, 0, 0, 65535],
        [0, 0, 0, 0, 0, 1, 0.5, 0.25],
        [0, 1],
      ],
      [[], [], [], []],
      true,
    ]
  );
}

expect(
  'the canvas is counted as shown and as drawn, with its depth; antialiased, each sample too; and the sun’s shadow map',
  [
    memoryOf(new Scene(), { width: 100, height: 50, samples: 1, shadowMap: 0 }),
    memoryOf(new Scene(), { width: 100, height: 50, samples: 4, shadowMap: 0 }),
    memoryOf(new Scene(), { width: 0, height: 0, samples: 1, shadowMap: 1024 }),
  ].map(({ targets, total }) => [targets, total === targets]),
  [
    [5000 * 4 * 3, true],
    [5000 * 4 * (2 + 4 + 4), true],
    [1024 * 1024 * 8, true],
  ]
);

if (failures.length > 0) {
  process.stderr.write(
    `FAIL memory3d: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS memory3d (${checks} checks)\n`);
