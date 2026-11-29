// A bomber's flight over what it attacks (`flyOver.ts`, docs/3d-renderer.md §8.2): off its stand, over the square it
//  attacks as its first bomb lands, round in a tight turn past it within that square, and home onto its stand, never
//  jumping, its heading the way it's going, facing as it set off once it's down.

import {
  CLIMB_SHARE,
  FLY_OVER,
  FLY_OVER_LENGTH,
  TURN_RADIUS,
  flyingOverAt,
} from '@civ-clone/ui-map-3d/flyOver';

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

const round = (value: number) => Math.round(value * 1e6) / 1e6,
  // The shortest way between two angles.
  turned = (a: number, b: number) =>
    Math.abs(
      ((((b - a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) -
        Math.PI
    );

// Over the square east of it (+u), and the one south-east (+u, +v), facing each as it set off.
[
  { to: [1, 0] as const, facing: Math.PI / 2 },
  { to: [1, 1] as const, facing: Math.PI / 4 },
].forEach(({ to, facing }) => {
  const length = Math.hypot(...to),
    along = [to[0] / length, to[1] / length],
    side = [-along[1], along[0]],
    samples = Array.from({ length: FLY_OVER_LENGTH + 1 }, (_, since) =>
      flyingOverAt(to, since, facing)
    ),
    steps = samples.slice(1).map((now, at) => {
      const was = samples[at]!;

      return {
        moved: Math.hypot(
          now.offset[0] - was.offset[0],
          now.offset[1] - was.offset[1]
        ),
        climbed: Math.abs(now.climb - was.climb),
        turned: turned(was.heading, now.heading),
      };
    }),
    // How far past the square's middle it goes, along the way it went and to its right.
    past = Math.max(
      ...samples.map(
        ({ offset }) =>
          (offset[0] - to[0]) * along[0] + (offset[1] - to[1]) * along[1]
      )
    ),
    aside = Math.max(
      ...samples.map(({ offset }) =>
        Math.abs(offset[0] * side[0] + offset[1] * side[1])
      )
    ),
    over = flyingOverAt(to, FLY_OVER.over, facing),
    // Its heading as it passes over: the way to the square, from where it stood.
    overHeading = Math.atan2(along[0]!, along[1]!);

  expect(
    `flying over ${to}: on its stand, facing as it stood, before and after; over the square as its first bomb lands, at its cruise, heading there; never jumping, nor turning more than a little in a millisecond; climbing and coming down over a share of each way; no further past the square's middle than its turn, nor aside more than its width`,
    [
      [samples[0]!, flyingOverAt(to, -10, facing), samples.at(-1)!].map(
        ({ offset, climb, heading }) => [
          offset.map(round),
          climb,
          round(heading),
        ]
      ),
      [
        over.offset.map(round),
        over.climb,
        turned(over.heading, overHeading) < 0.01,
      ],
      Math.max(...steps.map(({ moved }) => moved)) < 0.006,
      Math.max(...steps.map(({ climbed }) => climbed)) < 0.01,
      Math.max(...steps.map(({ turned }) => turned)) < 0.06,
      [
        round(flyingOverAt(to, FLY_OVER.over * CLIMB_SHARE, facing).climb),
        round(
          flyingOverAt(
            to,
            FLY_OVER.over + FLY_OVER.turn + FLY_OVER.home * (1 - CLIMB_SHARE),
            facing
          ).climb
        ),
      ],
      past <= TURN_RADIUS + 1e-9,
      aside <= 2 * TURN_RADIUS + 1e-9,
    ],
    [
      [
        [[0, 0], 0, round(facing)],
        [[0, 0], 0, round(facing)],
        [[0, 0], 0, round(facing)],
      ],
      [[to[0], to[1]], 1, true],
      true,
      true,
      true,
      [1, 1],
      true,
      true,
    ]
  );
});

if (failures.length > 0) {
  process.stderr.write(
    `FAIL fly-over: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS fly-over (${checks} checks)\n`);
