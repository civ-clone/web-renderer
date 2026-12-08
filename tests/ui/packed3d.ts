// What's laid on the land as the graphics card's given it (`overlay/packed.ts`, plan 6.3), without a GPU:
//  - a point's way is a byte each way and its colour two bytes a part, each within what they can hold;
//  - a point of a field's rows has their way and where the corner is in their texture in its four numbers, a swaying
//    plant's its sway, a building's its facade, each as exact as it was and said to be which; a point of none has none;
//  - it takes under half what it did.

import { DETAIL, packed, swaying } from '@civ-clone/ui-map-3d/overlay/packed';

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

// Four points: of none, of a field's rows, of a swaying plant, of a building.
const mesh = {
    normals: new Float32Array([0, 1, 0, -1, 0, 0, 0.6, 0, -0.8, 0, 0, 1.5]),
    colours: new Float32Array([
      0, 0.5, 1, 0.001, 0.25, 0.75, 2, -1, 0.1, 1, 1, 1,
    ]),
    grain: new Float32Array([0, 0, 0.6, -0.8, 0, 0, 0, 0]),
    grainShift: new Float32Array([0, 0, 0.125, 0.4375, 0, 0, 0, 0]),
    sway: new Float32Array([
      0, 0, 0, 0, 0, 0, 0, 0, 1.25, -2.5, 0, 0.03125, 0, 0, 0, 0,
    ]),
    facade: new Float32Array([
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 12.345, 0, 2, 0.0625,
    ]),
  },
  { normals, colours, detail, kinds } = packed(mesh),
  exact = (numbers: number[]): number[] => [...new Float32Array(numbers)];

expect(
  'a point’s way is a byte each way, from -127 to 127, a part past 1 held at it',
  [...normals],
  [0, 127, 0, -127, 0, 0, 76, 0, -102, 0, 0, 127]
);

expect(
  'a point’s colour is two bytes a part, to 65535 for 1: a dark one isn’t lost, and one out of range is held in it',
  [...colours],
  [0, 32768, 65535, 66, 16384, 49151, 65535, 0, 6554, 65535, 65535, 65535]
);

expect(
  'each point’s four numbers are said to be what they are: none, a field’s, a plant’s, a building’s',
  [...kinds],
  [DETAIL.none, DETAIL.field, DETAIL.plant, DETAIL.building]
);

expect(
  'a field’s point has its rows’ way then where the corner is in their texture, a plant’s its sway and a building’s its facade, as exact as they were; none has none',
  [...detail],
  exact([
    ...[0, 0, 0, 0],
    ...[0.6, -0.8, 0.125, 0.4375],
    ...[1.25, -2.5, 0, 0.03125],
    ...[12.345, 0, 2, 0.0625],
  ])
);

expect(
  'it takes under half what it did, with where each point is',
  [
    4 * 3 * 4 +
      normals.byteLength +
      colours.byteLength +
      detail.byteLength +
      kinds.byteLength,
    4 * 3 * 4 +
      Object.values(mesh).reduce(
        (total, { byteLength }) => total + byteLength,
        0
      ),
  ],
  [4 * 38, 4 * 84]
);

expect(
  'it has plants that sway where a plant’s point has some height, and not for a field’s or a building’s, nor a plant’s with none',
  [
    swaying(packed(mesh)),
    swaying(packed({ ...mesh, sway: new Float32Array(16) })),
    swaying(
      packed({
        ...mesh,
        sway: new Float32Array([
          0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0,
        ]),
      })
    ),
  ],
  [true, false, false]
);

// A point said to be two things, which nothing lays, is drawn as the last of them: a building over a plant over a
//  field's rows.
expect(
  'a point of two is drawn as the last of a field’s rows, a plant and a building that it is',
  [
    ...packed({
      ...mesh,
      grain: new Float32Array(8).fill(1),
      sway: new Float32Array(16).fill(1),
    }).kinds,
  ],
  [DETAIL.plant, DETAIL.plant, DETAIL.plant, DETAIL.building]
);

if (failures.length > 0) {
  process.stderr.write(
    `FAIL packed3d: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS packed3d (${checks} checks)\n`);
