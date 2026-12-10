// What each square yields on the 3D map (`y`): one token for each kind, in the 2D map's order, with how many beside
//  it where there's more than one (#1463), fitted to each grid's squares so a square's tokens stay within it from
//  above however the camera's turned; the map's own drawings of them, and their atlas.

import topologyFor, {
  TopologyName,
} from '@civ-clone/ui-client/lib/topologyFor';
import { tileYieldGrid } from '@civ-clone/ui-client/lib/yieldMap';
import { groundLayoutFor } from '@civ-clone/ui-map-3d/layouts';
import {
  YIELDS_FILL,
  YIELD_REPEATS,
  digitName,
  innerOf,
  laidYields,
  yieldIconSize,
  yieldMesh,
  yieldSlots,
} from '@civ-clone/ui-map-3d/yields';
import YieldIcons, {
  atlasCells,
  atlasPlaces,
} from '@civ-clone/ui-map-3d/yieldIcons';
import { drawYield, drawsYield } from '@civ-clone/ui-map-3d/yieldArt';
import { drawnIconNames } from '@civ-clone/ui-client/lib/drawnIcons';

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

const yields = (food: number, shields: number, trade: number) => [
  { _: 'Food', value: food },
  { _: 'Production', value: shields },
  { _: 'Trade', value: trade },
];

// What's drawn of a block, by name, and each one's box in tokens: left, right, foot and top.
const names = (made: ReturnType<typeof yieldSlots>) =>
    made.slots.map(({ _ }) => _),
  boxes = (made: ReturnType<typeof yieldSlots>) =>
    made.slots.map(({ right, up, scale }) => [
      right - scale / 2,
      right + scale / 2,
      up - scale / 2,
      up + scale / 2,
    ]),
  near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

// The layout: a token for each kind, and its number.
{
  const one = yieldSlots(yields(1, 0, 0)),
    two = yieldSlots(yields(2, 1, 0)),
    many = yieldSlots(yields(12, 3, 1)),
    [sheaf, count, shield] = two.slots;

  expect(
    'a square’s yields are one token for each kind, and beside it how many where there’s more than one; none where it yields nothing',
    [
      one,
      names(two),
      names(many),
      yieldSlots([]),
      yieldSlots(yields(0, 0, 0)).slots,
    ],
    [
      { across: 1, down: 1, slots: [{ _: 'Food', right: 0, up: 0, scale: 1 }] },
      ['Food', digitName(2), 'Production'],
      ['Food', digitName(1), digitName(2), 'Production', digitName(3), 'Trade'],
      { across: 0, down: 0, slots: [] },
      [],
    ]
  );

  expect(
    'a number is smaller than its token, at its foot on its right, over its corner, its digits left to right; the next kind is clear of it, to its right; and the block is centred',
    [
      count!.scale < 1 && sheaf!.scale === 1 && shield!.scale === 1,
      count!.right > sheaf!.right && count!.up < sheaf!.up,
      // Over its token's corner, not off it.
      count!.right - count!.scale / 2 < sheaf!.right + 0.5,
      shield!.right - 0.5 > count!.right + count!.scale / 2,
      many.slots[1]!.right < many.slots[2]!.right &&
        near(many.slots[1]!.up, many.slots[2]!.up),
      [one, two, many].every((made) => {
        const all = boxes(made);

        return (
          near(
            Math.min(...all.map(([left]) => left!)),
            -Math.max(...all.map(([, right]) => right!))
          ) &&
          near(Math.max(...all.map(([, right]) => right!)) * 2, made.across)
        );
      }),
    ],
    [true, true, true, true, true, true]
  );

  expect(
    'its kinds are in the 2D map’s order',
    [yields(2, 1, 2), yields(3, 3, 6), yields(0, 0, 1)].map(
      (made) =>
        JSON.stringify(
          names(yieldSlots(made)).filter((name) => !name.startsWith('#'))
        ) ===
        JSON.stringify([
          ...new Set(tileYieldGrid(made).icons.map(({ _ }) => _)),
        ])
    ),
    [true, true, true]
  );

  const five = yieldSlots(
      ['Food', 'Gold', 'Production', 'Science', 'Trade'].map((_) => ({
        _,
        value: 1,
      }))
    ),
    ups = [...new Set(five.slots.map(({ up }) => up))];

  expect(
    'more than two kinds are in rows of two, the first row on top, so three are two over one; as many of a kind as are shown side by side are that many tokens, and more are one and a number',
    [
      five.down,
      ups,
      five.slots.map(({ _ }) => _),
      yieldSlots(yields(1, 1, 1)).slots.map(({ _, right, up }) => [
        _,
        Math.round(right * 100),
        up,
      ]),
      YIELD_REPEATS,
      names(yieldSlots(yields(3, 0, 0), 3)),
      names(yieldSlots(yields(4, 0, 0), 3)),
      yieldSlots(yields(3, 0, 0), 3).slots.map(({ right }) =>
        Math.round(right * 100)
      ),
    ],
    [
      3,
      [1, 0, -1],
      ['Food', 'Gold', 'Production', 'Science', 'Trade'],
      [
        ['Food', -57, 0.5],
        ['Production', 57, 0.5],
        ['Trade', 0, -0.5],
      ],
      1,
      ['Food', 'Food', 'Food'],
      ['Food', digitName(4)],
      [-60, 0, 60],
    ]
  );
}

// On each grid: the circle inside a square, and a block of icons that fits inside it from above, so it stays inside
//  its square turned any way. Seen from straight above, an icon is upright on the screen, so its block is turned with
//  the camera.
const grids: TopologyName[] = ['square', 'staggered-iso', 'hex-odd-r'];

// Whether point (u, v) is inside the convex outline `points` (clockwise from above, `v` south), on its edge or in it.
const inside = (
  [u, v]: readonly [number, number],
  points: readonly (readonly [number, number])[]
): boolean =>
  points.every(([au, av], index) => {
    const [bu, bv] = points[(index + 1) % points.length]!;

    return (bu - au) * (v - av) - (bv - av) * (u - au) >= -1e-9;
  });

grids.forEach((topologyId) => {
  const topology = topologyFor({ topologyId, width: 12, height: 10 }),
    layout = groundLayoutFor({
      topologyId,
      width: 12,
      height: 10,
      wrapsY: topology.wrapsY(),
    }),
    inner = innerOf(layout, topology),
    faults: string[] = [];

  [
    yields(1, 0, 0),
    yields(2, 1, 0),
    yields(2, 1, 2),
    yields(12, 10, 11),
    ['Food', 'Gold', 'Production', 'Science', 'Trade'].map((_) => ({
      _,
      value: 3,
    })),
  ].forEach((made, which) => {
    const block = yieldSlots(made),
      size = yieldIconSize(block.across, block.down, inner),
      across = block.across * size,
      down = block.down * size;

    if (Math.hypot(across, down) > YIELDS_FILL * inner + 1e-9) {
      faults.push(`block ${which}: wider than the circle`);
    }

    // Everything drawn of it is inside the block.
    if (
      boxes(block).some(
        ([left, right, foot, top]) =>
          left! < -block.across / 2 - 1e-9 ||
          right! > block.across / 2 + 1e-9 ||
          foot! < -block.down / 2 - 1e-9 ||
          top! > block.down / 2 + 1e-9
      )
    ) {
      faults.push(`block ${which}: something drawn outside it`);
    }

    [
      [4, 4],
      [5, 5],
    ].forEach(([x, y]) => {
      const [u, v] = layout.centre(x!, y!),
        outline = layout.outline(x!, y!);

      for (let degree = 0; degree < 360; degree += 7.5) {
        const turn = (degree * Math.PI) / 180,
          // Across the screen and up it, on the ground, as the camera's turned: up the screen is the way it looks.
          right = [Math.cos(turn), Math.sin(turn)],
          up = [Math.sin(turn), -Math.cos(turn)];

        [
          [-1, -1],
          [-1, 1],
          [1, -1],
          [1, 1],
        ].forEach(([a, b]) => {
          const corner: [number, number] = [
            u + (a! * across * right[0]!) / 2 + (b! * down * up[0]!) / 2,
            v + (a! * across * right[1]!) / 2 + (b! * down * up[1]!) / 2,
          ];

          if (!inside(corner, outline)) {
            faults.push(
              `block ${which} at (${x}, ${y}) turned ${degree}°: a corner outside the square`
            );
          }
        });
      }
    });
  });

  const sizeOf = (made: ReturnType<typeof yields>) => {
    const block = yieldSlots(made);

    return yieldIconSize(block.across, block.down, inner);
  };

  expect(
    `${topologyId}: a square’s tokens fit inside it from above, turned any way, whatever it yields; one kind’s, two’s and three’s are the same size, their numbers of one digit, and smaller only where a block is wider or has a third row`,
    [
      faults.slice(0, 5),
      near(sizeOf(yields(1, 0, 0)), sizeOf(yields(2, 1, 0))),
      near(sizeOf(yields(2, 1, 0)), sizeOf(yields(2, 1, 2))),
      sizeOf(yields(12, 10, 11)) < sizeOf(yields(2, 1, 2)),
      yieldIconSize(2, 3, inner) < yieldIconSize(2, 2, inner),
    ],
    [[], true, true, true, true]
  );
});

{
  const square = topologyFor({ topologyId: 'square', width: 12, height: 10 }),
    hex = topologyFor({ topologyId: 'hex-odd-r', width: 12, height: 10 }),
    layoutOf = (topology: typeof square, topologyId: TopologyName) =>
      groundLayoutFor({
        topologyId,
        width: 12,
        height: 10,
        wrapsY: topology.wrapsY(),
      });

  expect(
    'the circle inside a square is a square’s width on the square grid, and as far as a hex’s neighbours across an edge on the hex grid',
    [
      innerOf(layoutOf(square, 'square'), square),
      Math.round(innerOf(layoutOf(hex, 'hex-odd-r'), hex) * 1000) ===
        Math.round(
          Math.hypot(
            ...(() => {
              const layout = layoutOf(hex, 'hex-odd-r'),
                [u, v] = layout.centre(4, 4),
                [eu, ev] = layout.centre(5, 4);

              return [eu - u, ev - v];
            })()
          ) * 1000
        ),
    ],
    [1, true]
  );
}

// Every token and digit, as the stage takes them.
{
  const laid = [
      laidYields({ at: [0.5, 0.2, 0.5], yields: yields(1, 1, 0) }, 1),
      laidYields({ at: [1.5, 0, 0.5], yields: yields(0, 0, 0) }, 1),
      laidYields({ at: [2.5, 0.1, 0.5], yields: yields(0, 0, 2) }, 1),
    ],
    mesh = yieldMesh(
      laid.flatMap((square) => (square === null ? [] : [square]))
    ),
    coins = yieldSlots(yields(0, 0, 2)),
    size = yieldIconSize(coins.across, coins.down, 1);

  expect(
    'a square that yields nothing has none; the rest are each where their square stands, in the cell of their kind, a digit in its own, the kinds in order whichever square comes first, so the same atlas does; each one’s place is in its own size, and a digit’s size is its share of its token’s',
    [
      laid[1],
      mesh.count,
      yieldMesh(
        laid.flatMap((square) => (square === null ? [] : [square])).reverse()
      ).names,
      [...mesh.cells],
      [...mesh.anchors],
      [...mesh.slots].map((slot) => Math.round(slot * 1000)),
      [...mesh.sizes].map((each) => Math.round(each * 1000)),
    ],
    [
      null,
      4,
      // In order, whichever square came first.
      [digitName(2), 'Food', 'Production', 'Trade'],
      [1, 2, 3, 0],
      [0.5, 0.2, 0.5, 0.5, 0.2, 0.5, 2.5, 0.1, 0.5, 2.5, 0.1, 0.5].map((n) =>
        Math.fround(n)
      ),
      [
        ...yieldSlots(yields(1, 1, 0)).slots.flatMap(({ right, up }) => [
          right,
          up,
        ]),
        ...coins.slots.flatMap(({ right, up, scale }) => [
          right / scale,
          up / scale,
        ]),
      ].map((slot) => Math.round(Math.fround(slot) * 1000)),
      [size, size, ...coins.slots.map(({ scale }) => size * scale)].map(
        (each) => Math.round(Math.fround(each) * 1000)
      ),
    ]
  );
}

// The map's own drawings: a token for food, production and trade, and every digit; each inside its box, its dark edge
//  and all, so it keeps to its cell's room; and each a shape of its own.
{
  type Drawn = { points: [number, number][]; calls: string[] };

  const drawn = (name: string): Drawn => {
      const points: [number, number][] = [],
        calls: string[] = [],
        // The box it's drawn in: moved and scaled, as the atlas does.
        box = { x: 0, y: 0, size: 1 },
        at = (x: number, y: number): [number, number] => [
          box.x + x * box.size,
          box.y + y * box.size,
        ],
        context = new Proxy(
          {
            translate: (x: number, y: number) => {
              box.x = x;
              box.y = y;
            },
            scale: (size: number) => {
              box.size = size;
            },
            moveTo: (x: number, y: number) => points.push(at(x, y)),
            lineTo: (x: number, y: number) => points.push(at(x, y)),
            quadraticCurveTo: (
              _cx: number,
              _cy: number,
              x: number,
              y: number
            ) => points.push(at(x, y)),
            bezierCurveTo: (
              _ax: number,
              _ay: number,
              _bx: number,
              _by: number,
              x: number,
              y: number
            ) => points.push(at(x, y)),
            arc: (x: number, y: number, radius: number) =>
              points.push(
                at(x - radius, y - radius),
                at(x + radius, y + radius)
              ),
            fillText: (text: string, x: number, y: number) => {
              calls.push(`text ${text}`);
              points.push(at(x, y));
            },
            createLinearGradient: () => ({ addColorStop: () => {} }),
          } as { [name: string]: unknown },
          {
            get: (target, property: string) =>
              target[property] ??
              (() => {
                calls.push(property);
              }),
            set: () => true,
          }
        );

      drawYield(context as never, name, 16, 144, 96);

      return { points, calls };
    },
    tokens = drawnIconNames().map(drawn),
    digits = Array.from({ length: 10 }, (_, value) => drawn(digitName(value))),
    // How far its dark edge reaches past its outline, at the most, in a box 96 across.
    edge = 0.09 * 96,
    insideBox = ({ points }: Drawn) =>
      points.length > 0 &&
      points.every(
        ([x, y]) =>
          x >= 16 + edge - 1e-9 &&
          x <= 112 - edge + 1e-9 &&
          y >= 144 + edge - 1e-9 &&
          y <= 240 - edge + 1e-9
      );

  expect(
    'the map draws every icon drawn in code itself, food, production and trade among them, and every digit, and no other; each inside its box, its edge too; each token an outline of its own; each digit its own figure; one it doesn’t draw draws nothing',
    [
      ['Food', 'Production', 'Trade', digitName(0), digitName(9)].map(
        drawsYield
      ),
      ['Shields', 'food', '#', '#10', 'toString'].map(drawsYield),
      tokens.map(insideBox),
      new Set(tokens.map(({ points }) => JSON.stringify(points))).size,
      digits.map(({ calls }) => calls.find((call) => call.startsWith('text'))),
      drawn('Shields'),
    ],
    [
      [true, true, true, true, true],
      [false, false, false, false, false],
      drawnIconNames().map(() => true),
      drawnIconNames().length,
      Array.from({ length: 10 }, (_, value) => `text ${value}`),
      { points: [], calls: [] },
    ]
  );
}

// The atlas: as square as it gets, each icon in a cell of its own with room round it, keeping its shape.
{
  const places = atlasPlaces(
    ['Food', 'Production', 'Trade', 'Luxuries', 'Science'],
    (name) =>
      name === 'Production'
        ? null
        : name === 'Trade'
        ? [16, 8]
        : name === 'Science'
        ? [8, 16]
        : [8, 8]
  );

  expect(
    'the atlas is as square as it gets, and each icon is drawn in its own cell, centred with room round it, keeping its shape; one without art is left out',
    [
      [1, 2, 3, 4, 5, 9, 10].map(atlasCells),
      places.map(({ _, x, y, width, height }) => [_, x, y, width, height]),
    ],
    [
      [
        [1, 1],
        [2, 1],
        [2, 2],
        [2, 2],
        [3, 2],
        [3, 3],
        [4, 3],
      ],
      [
        ['Food', 16, 16, 96, 96],
        ['Trade', 272, 40, 96, 48],
        ['Luxuries', 16, 144, 96, 96],
        ['Science', 168, 144, 48, 96],
      ],
    ]
  );
}

// A plugin's drawing of a yield (#1463): drawn in its cell where the map has none of its own, which wins; its version
//  in the atlas's key, so another version is drawn again and the same one isn't; and one that fails leaves its cell
//  empty, not the map.
{
  const drawn: string[] = [];
  let canvases = 0,
    copied = 0,
    version = '1';

  // A canvas whose drawing does nothing: the node tests have no DOM.
  (globalThis as { document?: unknown }).document = {
    createElement: () => {
      canvases++;

      return {
        width: 0,
        height: 0,
        getContext: () =>
          new Proxy(
            {
              createLinearGradient: () => ({ addColorStop: () => {} }),
              drawImage: () => {
                copied++;
              },
            } as { [name: string]: unknown },
            {
              get: (target, property: string) => target[property] ?? (() => {}),
              set: () => true,
            }
          ),
      };
    },
  };

  const mesh = (names: string[]) => ({
      count: 1,
      anchors: new Float32Array(3),
      slots: new Float32Array(2),
      sizes: new Float32Array(1),
      cells: new Float32Array(1),
      names,
    }),
    icons = new YieldIcons(
      () => null,
      (name) =>
        name === 'Faith' || name === 'Food'
          ? { version, draw: () => drawn.push(`${name} ${version}`) }
          : null
    );

  icons.set(mesh(['Food', 'Faith']));
  icons.set(mesh(['Food', 'Faith']));
  version = '2';
  icons.set(mesh(['Food', 'Faith']));

  const logged = console.error;
  let threw = false,
    said = 0;

  console.error = () => {
    said++;
  };

  try {
    new YieldIcons(
      () => null,
      () => ({
        version: '1',
        // It draws, keeps its canvas's state and fails: none of it reaches the atlas.
        draw: (context) => {
          context.fillRect(0, 0, 1, 1);
          context.save();
          throw new Error('A drawing that fails.');
        },
      })
    ).set(mesh(['Faith']));
  } catch {
    threw = true;
  } finally {
    console.error = logged;
  }

  expect(
    'a plugin’s drawing of a yield is drawn on a canvas of its own and into the atlas where the map has none of its own, again only for another version; one that fails is said, not thrown, and nothing of it is copied into the atlas',
    [drawn, canvases, copied, threw, said],
    [['Faith 1', 'Faith 2'], 6, 2, false, 1]
  );

  delete (globalThis as { document?: unknown }).document;
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL yields3d (${failures.length} of ${checks} checks)\n  ${failures.join(
      '\n  '
    )}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS yields3d (${checks} checks)\n`);
