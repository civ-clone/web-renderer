// The 3D map's camera brought round to show some of the land in a part of the screen (#1444), as a city's screen
//  opens onto the map, as numbers:
//  - a box in the page's pixels, as the screen has it;
//  - every point shown is in the box, in its middle, and fills it one way, wherever the box is on the screen, however
//    the camera's turned, and over land at any height;
//  - the camera stays turned as it was, and looks down steeply enough;
//  - with nothing to show, or nowhere to show it, the camera's left as it was.

import {
  FRAME_FILL,
  FRAME_PITCH,
  ScreenBox,
  framed,
  screenBox,
} from '@civ-clone/ui-map-3d/camera/frame';
import {
  Orbit,
  ScenePoint,
  defaultOrbit,
  toScreen,
} from '@civ-clone/ui-map-3d/camera/orbit';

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

const round = (value: number): number => Math.round(value * 1000) / 1000;

expect(
  'a box in the page becomes the screen’s own: the whole canvas, and a quarter of it at the bottom right',
  [
    screenBox({ left: 0, top: 0, width: 800, height: 600 }, 800, 600),
    screenBox({ left: 400, top: 300, width: 400, height: 300 }, 800, 600),
  ],
  [
    { left: -1, right: 1, bottom: -1, top: 1 },
    { left: 0, right: 1, bottom: -1, top: 0 },
  ]
);

// A city at (`u`, `v`) and the squares two out from it, less the corners, each by its four corners, on land `up` high.
const city = (u: number, v: number, up: number): ScenePoint[] => {
  const points: ScenePoint[] = [];

  for (let x = -2; x <= 2; x++) {
    for (let y = -2; y <= 2; y++) {
      if (Math.abs(x) === 2 && Math.abs(y) === 2) {
        continue;
      }

      [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0.5, 0.5],
        [-0.5, 0.5],
      ].forEach(([du, dv]) => points.push([u + x + du!, up, v + y + dv!]));
    }
  }

  return points;
};

const boxes: [string, ScreenBox, number][] = [
    [
      'the middle of a wide screen',
      { left: -0.3, right: 0.4, bottom: -0.7, top: 0.6 },
      1.6,
    ],
    [
      'a wide strip at the top left',
      { left: -0.9, right: 0.1, bottom: 0.2, top: 0.9 },
      1.33,
    ],
    [
      'a tall strip at the right of a tall screen',
      { left: 0.5, right: 0.95, bottom: -0.9, top: 0.5 },
      0.6,
    ],
  ],
  orbits: [string, Orbit][] = [
    ['as it starts', defaultOrbit([3, 4])],
    [
      'turned and far away',
      { focus: [40, 9], yaw: 2.2, pitch: 0.6, distance: 70 },
    ],
    [
      'close in, looking straight down',
      { focus: [11, 12], yaw: -1, pitch: 1.39, distance: 3 },
    ],
  ];

boxes.forEach(([where, box, aspect]) =>
  orbits.forEach(([how, orbit]) =>
    [0, 0.6].forEach((up) => {
      const points = city(10, 12, up),
        to = framed(orbit, points, box, aspect, () => up),
        at = points.map((point) => toScreen(to, up, point, aspect)!),
        left = Math.min(...at.map(([x]) => x)),
        right = Math.max(...at.map(([x]) => x)),
        bottom = Math.min(...at.map(([, y]) => y)),
        top = Math.max(...at.map(([, y]) => y)),
        across = (right - left) / (box.right - box.left),
        upward = (top - bottom) / (box.top - box.bottom);

      expect(
        `a city ${up} high shown in ${where}, from a camera ${how}: in the box, in its middle, filling it one way and no more the other; turned as it was, looking down steeply enough`,
        [
          left >= box.left && right <= box.right,
          bottom >= box.bottom && top <= box.top,
          round(left + right - box.left - box.right),
          round(bottom + top - box.bottom - box.top),
          round(Math.max(across, upward)),
          Math.min(across, upward) <= FRAME_FILL + 0.001,
          to.yaw,
          to.pitch === Math.max(orbit.pitch, FRAME_PITCH),
        ],
        [true, true, 0, 0, FRAME_FILL, true, orbit.yaw, true]
      );
    })
  )
);

{
  const orbit = defaultOrbit([3, 4]),
    box = { left: -0.5, right: 0.5, bottom: -0.5, top: 0.5 };

  expect(
    'with nothing to show, or a box with no size, the camera is left as it was',
    [
      framed(orbit, [], box, 1.5, () => 0) === orbit,
      framed(orbit, city(1, 1, 0), { ...box, right: -0.5 }, 1.5, () => 0) ===
        orbit,
    ],
    [true, true]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL frame: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS frame (${checks} checks)\n`);
