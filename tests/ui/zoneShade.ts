// The shading of a city's map in zones (`zoneShade.ts`, #1976): the city's own tiles unshaded, those a plugin marks
//  shaded 0.3, the rest beyond them 0.5; each zone's tiles drawn as one path, the lightest first; the zones grown past
//  the edge of the tiles drawn, so the blur fades only where two zones meet; and the whole kept inside the tiles.
//  Drawn on a recording canvas, as the tests have no pixels: what's drawn, in what order, with what.

import {
  ZONE_SHADE,
  drawZoneShade,
  featherOf,
  shadeGroups,
  zoneShadeOf,
} from '@civ-clone/ui-map/lib/zoneShade';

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

type Call = { on: string; call: string; args: unknown[]; state: string };

// A canvas whose context records each call made on it, with the state it was made in.
const recorder = (
  name: string,
  calls: Call[],
  width: number,
  height: number,
  transform = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
  // Whether its context can blur: an older Safari's has no `filter`.
  blurs = true
) => {
  const canvas = { width, height } as { [key: string]: unknown },
    state: { [key: string]: unknown } = {
      globalCompositeOperation: 'source-over',
      fillStyle: '#000',
      strokeStyle: '#000',
      ...(blurs ? { filter: 'none' } : {}),
      lineWidth: 1,
      lineJoin: 'miter',
    },
    context = new Proxy(state, {
      get: (target, key: string) => {
        if (key === 'canvas') {
          return canvas;
        }

        if (key === 'getTransform') {
          return () => transform;
        }

        if (key in target) {
          return target[key];
        }

        return (...args: unknown[]) =>
          calls.push({
            on: name,
            call: key,
            args,
            state: `${target.globalCompositeOperation}|${target.fillStyle}|${target.filter}`,
          });
      },
      set: (target, key: string, value) => {
        target[key] = value;

        return true;
      },
      has: (target, key: string) => key in target,
    });

  canvas.getContext = () => context;

  return { canvas, context, state };
};

// Three tiles in a row on the square grid, 32 wide: the city's own, one marked, one beyond.
const square = (x: number): [number, number][] => [
    [x, 0],
    [x + 32, 0],
    [x + 32, 32],
    [x, 32],
  ],
  row = [
    { outline: square(0), shade: zoneShadeOf(true, false) },
    { outline: square(32), shade: zoneShadeOf(false, true) },
    { outline: square(64), shade: zoneShadeOf(false, false) },
    { outline: square(96), shade: zoneShadeOf(false, true) },
  ];

expect(
  "the zones' shades: the city's own unshaded, a marked tile beyond 0.3, any other beyond 0.5; one of its own marked 0.3 too",
  [
    zoneShadeOf(true, false),
    zoneShadeOf(false, true),
    zoneShadeOf(false, false),
    zoneShadeOf(true, true),
    ZONE_SHADE,
  ],
  [0, 0.3, 0.5, 0.3, { own: 0, marked: 0.3, beyond: 0.5 }]
);

expect(
  "each zone's tiles together, the lightest first",
  shadeGroups(row).map(({ shade, outlines }) => [shade, outlines.length]),
  [
    [0, 1],
    [0.3, 2],
    [0.5, 1],
  ]
);

expect(
  "the fade a twelfth of a tile's width, a pixel at least",
  [featherOf(48), featherOf(6)],
  [4, 1]
);

{
  const calls: Call[] = [],
    target = recorder('map', calls, 128, 32),
    made: { width: number; height: number }[] = [];

  drawZoneShade(
    target.context as unknown as CanvasRenderingContext2D,
    [{ outline: square(0), shade: 0 }],
    2,
    (width, height) => {
      made.push({ width, height });

      return recorder('zones', calls, width, height)
        .canvas as unknown as HTMLCanvasElement;
    }
  );

  expect(
    'nothing drawn where every tile is unshaded, as on a map with only its own',
    [calls.length, made.length],
    [0, 0]
  );
}

// The row drawn, the fade 2 pixels wide, on a map drawn at twice its size.
{
  const calls: Call[] = [],
    target = recorder('map', calls, 256, 64, {
      a: 2,
      b: 0,
      c: 0,
      d: 2,
      e: 0,
      f: 0,
    }),
    made: { width: number; height: number }[] = [];

  let zones: ReturnType<typeof recorder> | null = null;

  drawZoneShade(
    target.context as unknown as CanvasRenderingContext2D,
    row,
    2,
    (width, height) => {
      made.push({ width, height });
      zones = recorder('zones', calls, width, height);

      return zones.canvas as unknown as HTMLCanvasElement;
    }
  );

  const on = (name: string) => calls.filter(({ on }) => on === name),
    zoneCalls = on('zones'),
    mapCalls = on('map'),
    fills = zoneCalls.filter(({ call }) => call === 'fill'),
    strokes = zoneCalls.filter(({ call }) => call === 'stroke'),
    // The tiles in each path filled, by the moves that start each tile in it.
    pathsFilled = (list: Call[]) => {
      const paths: number[] = [];
      let moves = 0;

      list.forEach(({ call }) => {
        if (call === 'beginPath') {
          moves = 0;
        }

        if (call === 'moveTo') {
          moves++;
        }

        if (call === 'fill' || call === 'clip') {
          paths.push(moves);
        }
      });

      return paths;
    };

  expect(
    "the zones drawn on a canvas of their own, a margin of four fades round the map's pixels, the map's scale kept",
    [
      made,
      zoneCalls.find(({ call }) => call === 'setTransform')?.args,
      zones!.state.lineWidth,
      zones!.state.lineJoin,
    ],
    [[{ width: 256 + 32, height: 64 + 32 }], [2, 0, 0, 2, 16, 16], 12, 'round']
  );

  expect(
    "each zone grown past the tiles' edge in place of what's under it, the lightest first, then the tiles themselves on top",
    [
      fills.map(({ state }) => state.split('|').slice(0, 2).join(' ')),
      strokes.map(({ state }) => state.split('|').slice(0, 2).join(' ')),
    ],
    [
      [
        'destination-out #000',
        'source-over rgba(0, 0, 0, 0)',
        'destination-out #000',
        'source-over rgba(0, 0, 0, 0.3)',
        'destination-out #000',
        'source-over rgba(0, 0, 0, 0.5)',
        // The tiles: all of them cleared, then each zone filled as it is.
        'destination-out #000',
        'source-over rgba(0, 0, 0, 0)',
        'source-over rgba(0, 0, 0, 0.3)',
        'source-over rgba(0, 0, 0, 0.5)',
      ],
      [
        'destination-out #000',
        'source-over rgba(0, 0, 0, 0)',
        'destination-out #000',
        'source-over rgba(0, 0, 0, 0.3)',
        'destination-out #000',
        'source-over rgba(0, 0, 0, 0.5)',
      ],
    ]
  );

  expect(
    'each zone one path, its two marked tiles in one, so no seam shows between tiles of one zone',
    pathsFilled(zoneCalls),
    [1, 1, 2, 2, 1, 1, 4, 1, 2, 1]
  );

  const clip = mapCalls.findIndex(({ call }) => call === 'clip'),
    reset = mapCalls.findIndex(({ call }) => call === 'setTransform'),
    drawn = mapCalls.findIndex(({ call }) => call === 'drawImage');

  expect(
    "blurred on to the map by the fade at the map's scale, inside all four tiles, from the margin",
    [
      pathsFilled(mapCalls),
      clip < reset && reset < drawn,
      mapCalls[reset]!.args,
      mapCalls[drawn]!.state.split('|').pop(),
      mapCalls[drawn]!.args.slice(1),
      mapCalls[0]!.call,
      mapCalls[mapCalls.length - 1]!.call,
    ],
    [[4], true, [1, 0, 0, 1, 0, 0], 'blur(4px)', [-16, -16], 'save', 'restore']
  );
}

// The 3D map's opening, which shows the world round the tiles too: all of it shaded as dark as beyond, the tiles drawn
//  over it as they are, nothing grown or clipped.
{
  const calls: Call[] = [],
    target = recorder('map', calls, 128, 32);

  drawZoneShade(
    target.context as unknown as CanvasRenderingContext2D,
    [{ outline: square(0), shade: 0 }],
    2,
    (width, height) =>
      recorder('zones', calls, width, height)
        .canvas as unknown as HTMLCanvasElement,
    ZONE_SHADE.beyond
  );

  const zoneCalls = calls.filter(({ on }) => on === 'zones'),
    mapCalls = calls.filter(({ on }) => on === 'map');

  expect(
    "with what's round the tiles shaded, the whole canvas and its margin filled 0.5, the city's own tile cleared, and the map not clipped",
    [
      zoneCalls
        .filter(({ call }) => call === 'fillRect')
        .map(({ args, state }) => [args, state.split('|')[1]]),
      zoneCalls.filter(({ call }) => call === 'stroke').length,
      zoneCalls
        .filter(({ call }) => call === 'fill')
        .map(({ state }) => state.split('|').slice(0, 2).join(' ')),
      mapCalls.some(({ call }) => call === 'clip'),
      mapCalls.some(({ call }) => call === 'drawImage'),
    ],
    [
      [[[0, 0, 128 + 16, 32 + 16], 'rgba(0, 0, 0, 0.5)']],
      0,
      ['destination-out #000', 'source-over rgba(0, 0, 0, 0)'],
      false,
      true,
    ]
  );
}

// A diamond on the isometric grid: its outline traced, not its box.
{
  const calls: Call[] = [],
    target = recorder('map', calls, 64, 32),
    diamond: [number, number][] = [
      [16, 0],
      [32, 8],
      [16, 16],
      [0, 8],
    ];

  drawZoneShade(
    target.context as unknown as CanvasRenderingContext2D,
    [
      { outline: diamond, shade: 0.5 },
      {
        outline: diamond.map(([x, y]): [number, number] => [x + 16, y + 8]),
        shade: 0,
      },
    ],
    1,
    (width, height) =>
      recorder('zones', calls, width, height)
        .canvas as unknown as HTMLCanvasElement
  );

  const clipCorners = calls
    .filter(({ on }) => on === 'map')
    .filter(({ call }) => call === 'moveTo' || call === 'lineTo')
    .map(({ args }) => args);

  expect(
    "on the isometric grid, the map kept inside the tiles' diamonds",
    clipCorners,
    [
      [16, 0],
      [32, 8],
      [16, 16],
      [0, 8],
      [32, 8],
      [48, 16],
      [32, 24],
      [16, 16],
    ]
  );
}

// A context with no `filter`, an older Safari's (#2018): the zones drawn on to the map all the same, from the margin and
//  inside the tiles, with hard edges, and no blur asked for.
{
  const calls: Call[] = [],
    target = recorder('map', calls, 128, 32, undefined, false);

  drawZoneShade(
    target.context as unknown as CanvasRenderingContext2D,
    row,
    2,
    (width, height) =>
      recorder('zones', calls, width, height, undefined, false)
        .canvas as unknown as HTMLCanvasElement
  );

  const mapCalls = calls.filter(({ on }) => on === 'map');

  expect(
    "where the browser can't blur, the zones drawn on the map with hard edges, and no filter set",
    [
      mapCalls.map(({ call }) => call).filter((call) => !/To$/.test(call)),
      mapCalls.find(({ call }) => call === 'drawImage')?.args.slice(1),
      'filter' in target.state,
    ],
    [
      [
        'save',
        'beginPath',
        'closePath',
        'closePath',
        'closePath',
        'closePath',
        'clip',
        'setTransform',
        'drawImage',
        'restore',
      ],
      [-8, -8],
      false,
    ]
  );
}

// A canvas with no context (one a browser couldn't make): the zones straight on to the map, unsoftened.
{
  const calls: Call[] = [],
    target = recorder('map', calls, 128, 32);

  drawZoneShade(
    target.context as unknown as CanvasRenderingContext2D,
    row,
    2,
    () => ({ getContext: () => null } as unknown as HTMLCanvasElement)
  );

  expect(
    'with no canvas of its own, each zone filled on the map with hard edges',
    calls
      .filter(({ call }) => call === 'fill')
      .map(({ state }) => state.split('|')[1]),
    ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.3)', 'rgba(0, 0, 0, 0.5)']
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL zone-shade: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS zone-shade (${checks} checks)\n`);
