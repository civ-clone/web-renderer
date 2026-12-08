// How much the 3D map draws (`quality.ts`, docs/3d-renderer.md §9.4, plan 6.2), with no canvas:
//  - each quality draws no more than the one over it, and High draws everything, as the map drew before there were
//    any;
//  - High draws the screen's own pixels, two to each of the page's at the most; Medium the page's; Low fewer;
//  - an option's value that's no quality is High.

import {
  MEASURING,
  MOST_PIXELS,
  QUALITY_LEVELS,
  framesPerSecond,
  nextTrial,
  pixelRatioFor,
} from '@civ-clone/ui-map-3d/quality';
import { QUALITIES, qualityFor } from '@civ-clone/ui-client/lib/map3dOptions';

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

const levels = QUALITIES.map((quality) => QUALITY_LEVELS[quality]),
  rising = (numbers: number[]): boolean =>
    numbers.every((number, at) => at === 0 || number >= numbers[at - 1]!);

expect(
  'the qualities are Low, Medium and High, the least first, and each has what it draws',
  [QUALITIES, Object.keys(QUALITY_LEVELS).sort()],
  [
    ['low', 'medium', 'high'],
    ['high', 'low', 'medium'],
  ]
);

expect(
  'each quality draws no less than the one under it: its shadow map, its plants, its pixels on a screen with two',
  [
    rising(levels.map(({ shadowMap }) => shadowMap)),
    rising(levels.map(({ plants }) => plants)),
    rising(QUALITIES.map((quality) => pixelRatioFor(quality, 2))),
    levels.map(({ wind }) => wind),
  ],
  [true, true, true, [false, true, true]]
);

expect(
  'High draws everything, as the map drew before: a 2048 shadow map, every plant, swaying, at the screen’s pixels',
  QUALITY_LEVELS.high,
  { scale: null, shadowMap: 2048, plants: 1, wind: true }
);

expect(
  'Low draws no shadows, and a share of the plants over none',
  [QUALITY_LEVELS.low.shadowMap, QUALITY_LEVELS.low.plants > 0],
  [0, true]
);

expect(
  'High draws the screen’s own pixels, two to each of the page’s at the most, and one where the screen says nothing sensible',
  [1, 1.5, 2, 3, 0, NaN, Infinity].map((device) =>
    pixelRatioFor('high', device)
  ),
  [1, 1.5, MOST_PIXELS, MOST_PIXELS, 1, 1, 1]
);

expect(
  'Medium draws the page’s pixels and Low three quarters of them, on a screen with as many or more',
  [1, 2, 3].map((device) => [
    pixelRatioFor('medium', device),
    pixelRatioFor('low', device),
  ]),
  [
    [1, 0.75],
    [1, 0.75],
    [1, 0.75],
  ]
);

expect(
  'none draws more pixels than the screen has, as a page zoomed out has under one to each of its own',
  QUALITIES.map((quality) => pixelRatioFor(quality, 0.5)),
  [0.5, 0.5, 0.5]
);

expect(
  'an option’s value that’s no quality is High, and each quality is itself',
  ['low', 'medium', 'high', 'ultra', undefined, 2, null].map(qualityFor),
  ['low', 'medium', 'high', 'high', 'high', 'high', 'high']
);

// The first game's timing: the frames a second are by the middle frame, and what's timed next, or kept, is `nextTrial`'s.
expect(
  'frames a second are by the middle one, a frame held up not counting; none for no frames, or none that took time',
  [
    framesPerSecond([16, 16, 16, 400, 16]),
    framesPerSecond([20, 30]),
    framesPerSecond([]),
    framesPerSecond([0, NaN, -5]),
  ],
  [62.5, 40, 0, 0]
);

const { least, gain } = MEASURING;

expect(
  'everything’s timed first, and kept where it’s fast enough',
  [nextTrial({}), nextTrial({ high: least }), nextTrial({ high: 144 })],
  [{ time: 'high', as: 'high' }, { keep: 'high' }, { keep: 'high' }]
);
expect(
  'too slow, the least is timed next; no faster, everything’s kept, as frames held back by something else would be',
  [
    nextTrial({ high: 30 }),
    nextTrial({ high: 30, low: 30 }),
    nextTrial({ high: 30, low: 30 * gain - 0.1 }),
    nextTrial({ high: 12, low: 12.5 }),
  ],
  [
    { time: 'low', as: 'low' },
    { keep: 'high' },
    { keep: 'high' },
    { keep: 'high' },
  ]
);
expect(
  'faster at the least, everything’s timed again, and kept where it’s fast enough now the game has started',
  [
    nextTrial({ high: 30, low: 60 }),
    nextTrial({ high: 30, low: 60, again: least }),
    nextTrial({ high: 30, low: 60, again: least - 1 }),
    // Slow the first time only for the game starting, with frames held to 30 a second: the least is no faster.
    nextTrial({ high: 10, low: 30, again: 30 }),
    nextTrial({ high: 0.5, low: 30, again: 30 / gain + 0.1 }),
  ],
  [
    { time: 'high', as: 'again' },
    { keep: 'high' },
    { time: 'medium', as: 'medium' },
    { keep: 'high' },
    { keep: 'high' },
  ]
);
expect(
  'still too slow, the one between is timed, and kept where it’s fast enough; the least, where it isn’t',
  [
    nextTrial({ high: 30, low: 60, again: 30, medium: least }),
    nextTrial({ high: 30, low: 60, again: 30, medium: least - 1 }),
    nextTrial({ high: 20, low: 30, again: 21, medium: 24 }),
  ],
  [{ keep: 'medium' }, { keep: 'low' }, { keep: 'low' }]
);

if (failures.length > 0) {
  process.stderr.write(
    `FAIL quality3d: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS quality3d (${checks} checks)\n`);
