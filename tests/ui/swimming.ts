// How a set's fish swim near the camera (#1510, `swimming.ts`), without a GPU:
//  - where it begins, each is exactly as it's laid: one swimming, and one laid leaping, mid-leap;
//  - from there, smoothly: no frame at 30 a second moves it, or turns or raises it, by much;
//  - round what it swims round: as far out as it's laid, drawing in no nearer than its breath, so it keeps to its room;
//  - no deeper than its dip, no higher than its leap, and at the surface as it leaves it and comes back;
//  - a shoal's fish each leap, as often as one another, so none gains on another round the shoal by more than a leap;
//  - a leaper's laid as its leap has it, `LEAP.laid` into it;
//  - a fish apart swims round its own loop through where it's laid, as wide as it's given; one with room for none
//    swims where it is, turning and drifting a little, and still dips and leaps;
//  - behind each, a trail of foam where it was at the surface, newest first, as long as it lasts, broken where it
//    leapt; and a ring where it left the water and one where it came back, spreading and thinning away.

import {
  LEAP,
  SWIM,
  leapHeight,
  leapLaid,
  leapPitch,
  leapsAt,
  loopCentre,
  ringShape,
  SWIM_FOAM,
  SWIM_RING,
  swimAt,
  swimPose,
  swimRings,
  swimTrails,
  type Swimmer,
} from '@civ-clone/ui-map-3d/swimming';
import { FOAM_AGEING, WAKE_LIFT } from '@civ-clone/ui-map-3d/wakes';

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

const near = (a: number, b: number, by = 1e-9) => Math.abs(a - b) < by,
  // A shoal of five round (10, 20), 0.08 out, laid as the overlay lays a shoal together: each facing along the ring,
  //  every third leaping.
  centre: [number, number] = [10, 20],
  shoal = Array.from({ length: 5 }, (_, k): Swimmer => {
    const angle = 0.7 + (k / 5) * Math.PI * 2;

    return {
      home: [
        centre[0] + Math.cos(angle) * 0.08,
        0.002,
        centre[1] + Math.sin(angle) * 0.08,
      ],
      facing: -angle,
      centre,
      leaping: k % 3 === 1,
      seed: 100 + k,
      shoal: 7,
    };
  }),
  frames = (swimmer: Swimmer, seconds: number) =>
    Array.from({ length: seconds * 30 }, (_, frame) =>
      swimPose(swimmer, frame / 30)
    ),
  turned = (a: number, b: number) => {
    const by = Math.abs(a - b) % (Math.PI * 2);

    return Math.min(by, Math.PI * 2 - by);
  };

expect(
  'where it begins, each is as it’s laid: one swimming at the surface, one leaping as its leap has it',
  shoal.map((swimmer) => {
    const { at, facing, raised } = swimPose(swimmer, 0),
      laid = swimmer.leaping ? leapLaid() : { above: 0, raised: 0 };

    return [
      near(at[0], swimmer.home[0]),
      near(at[1], swimmer.home[1] + laid.above),
      near(at[2], swimmer.home[2]),
      near(facing, swimmer.facing),
      near(raised, laid.raised),
    ].every(Boolean);
  }),
  shoal.map(() => true)
);

expect(
  'a leaper’s laid `LEAP.laid` into its leap, over the surface, its front raised',
  [
    near(leapLaid().above, leapHeight(LEAP.laid)),
    near(leapLaid().raised, leapPitch(LEAP.laid)),
    leapLaid().above > 0,
    leapLaid().raised > 0,
  ],
  [true, true, true, true]
);

{
  const minutes = shoal.map((swimmer) => frames(swimmer, 120)),
    // The most any frame moves it, turns it and raises it, of them all.
    most = minutes.reduce(
      ([move, turn, raise], poses) =>
        poses.slice(1).reduce(
          ([move, turn, raise], pose, frame) => {
            const last = poses[frame]!;

            return [
              Math.max(
                move,
                Math.hypot(
                  pose.at[0] - last.at[0],
                  pose.at[1] - last.at[1],
                  pose.at[2] - last.at[2]
                )
              ),
              Math.max(turn, turned(pose.facing, last.facing)),
              Math.max(raise, Math.abs(pose.raised - last.raised)),
            ];
          },
          [move, turn, raise]
        ),
      [0, 0, 0]
    ),
    out = minutes.flatMap((poses) =>
      poses.map(({ at }) => Math.hypot(at[0] - centre[0], at[2] - centre[1]))
    ),
    heights = minutes.flatMap((poses) => poses.map(({ at }) => at[1] - 0.002));

  expect(
    'it swims smoothly round its shoal’s middle, as far out as it’s laid or a little nearer, between its dip and its leap',
    [
      most[0] < 0.01,
      most[1] < 0.15,
      most[2] < 0.15,
      Math.max(...out) < 0.08 + 1e-6,
      Math.min(...out) > 0.08 * (1 - SWIM.breathe) - 1e-6,
      Math.min(...out) < 0.08 * (1 - SWIM.breathe / 2),
      Math.min(...heights) >= -SWIM.dip - 1e-6,
      Math.min(...heights) < -SWIM.dip / 2,
      Math.max(...heights) <= LEAP.height + 1e-6,
      Math.max(...heights) > LEAP.height * 0.9,
    ],
    [true, true, true, true, true, true, true, true, true, true]
  );
}

// A shoal's fish each leap as often as one another, so none gains on another round it by more than a leap takes it.
{
  const leaps = shoal.map((swimmer) => leapsAt(swimmer, 600).before),
    angles = (t: number) =>
      shoal.map((swimmer) => {
        const { at } = swimPose(swimmer, t);

        return Math.atan2(at[2] - centre[1], at[0] - centre[0]);
      }),
    start = angles(0),
    // How far each has gone round, relative to the first, from where it began, at each minute.
    drift = Array.from({ length: 10 }, (_, minute) => {
      const now = angles((minute + 1) * 60);

      return Math.max(
        ...now.map((angle, k) => turned(angle - now[0]!, start[k]! - start[0]!))
      );
    });

  expect(
    'a shoal’s fish leap as often as one another, and none gains on another round it by more than a leap takes it',
    [
      Math.min(...leaps) >= 600 / LEAP.every[1] - 1,
      Math.max(...leaps) - Math.min(...leaps) <= 1,
      Math.max(...drift) <=
        (SWIM.speed * LEAP.boost * LEAP.time) / 2 / 0.08 + 1e-6,
    ],
    [true, true, true]
  );
}

// A fish apart, round its own loop, and one with room for none, swimming where it is.
{
  const home: [number, number, number] = [30, 0.002, 40],
    facing = 1.1,
    looping: Swimmer = {
      home,
      facing,
      centre: loopCentre([home[0], home[2]], facing, 0.055, true),
      leaping: false,
      seed: 21,
      shoal: 21,
    },
    still: Swimmer = { ...looping, centre: [home[0], home[2]], seed: 22 },
    loop = frames(looping, 120),
    wander = frames(still, 120),
    // Whether it goes the way it faces, its nose first, every frame.
    ahead = (poses: ReturnType<typeof frames>) =>
      poses.slice(1).every(({ at }, frame) => {
        const { at: was, facing: way } = poses[frame]!;

        return (
          (at[0] - was[0]) * Math.sin(way) + (at[2] - was[2]) * Math.cos(way) >
          0
        );
      }),
    from = (poses: ReturnType<typeof frames>) =>
      poses.map(({ at }) => Math.hypot(at[0] - home[0], at[2] - home[2]));

  expect(
    'a fish apart swims round its own loop, through where it’s laid, as wide as it’s given, nose first, as a shoal’s do; one with room for none turns and drifts a little where it is, and dips and leaps there',
    [
      near(swimPose(looping, 0).facing, facing),
      ahead(loop),
      shoal.every((fish) => ahead(frames(fish, 60))),
      Math.max(...from(loop)) <= 0.055 * 2 + 1e-6,
      Math.max(...from(loop)) > 0.055 * 1.5,
      near(swimPose(still, 0).facing, facing),
      Math.max(...from(wander)) <= SWIM.drift + 1e-9,
      Math.max(...from(wander)) > SWIM.drift / 2,
      wander.every(
        ({ facing: way }) => turned(way, facing) <= SWIM.wander + 1e-9
      ),
      wander.some(({ facing: way }) => turned(way, facing) > SWIM.wander / 2),
      Math.min(...wander.map(({ at }) => at[1] - home[1])) < -SWIM.dip / 2,
      Math.max(...wander.map(({ at }) => at[1] - home[1])) > LEAP.height * 0.9,
    ],
    [true, true, true, true, true, true, true, true, true, true, true, true]
  );
}

// Its foam: a trail behind it where it was at the surface, and rings where it leapt.
{
  const fish = shoal[0]!,
    { began } = leapsAt(fish, 60),
    // Just after it came back into the water, and just after it left it, of its last leap before a minute.
    landed = began + LEAP.time + 0.3,
    leaving = began + 0.3,
    trails = swimTrails(fish, landed),
    points = trails.flat(),
    rings = swimRings(fish, landed),
    laid = shoal.find(({ leaping }) => leaping)!;

  expect(
    'none before it began; behind it, a trail where it was at the surface, newest first, as long as it lasts, broken where it leapt',
    [
      swimTrails(fish, 0).length,
      points.length > 10,
      trails.every((run) =>
        run.every(
          ({ age }, k) =>
            k === 0 || near(age - run[k - 1]!.age, SWIM_FOAM.every * 1000, 1e-6)
        )
      ),
      points.every(
        ({ at, age }) =>
          age <= SWIM_FOAM.life + 1e-6 &&
          Math.abs(swimAt(fish, landed - age / 1000)[1] - fish.home[1]) <=
            SWIM_FOAM.surface &&
          near(at[0], swimAt(fish, landed - age / 1000)[0]) &&
          near(at[1], swimAt(fish, landed - age / 1000)[2])
      ),
      // Its leap, an age ago, between two runs.
      trails.length >= 2,
    ],
    [0, true, true, true, true]
  );

  expect(
    'a ring where it left the water and one where it came back in, as old as since, where it was then; gone once they’ve lasted; none where a leaper left it before it began',
    [
      rings.length,
      rings.some(({ age }) => near(age, 300, 1e-6)),
      rings.some(({ age }) => near(age, (LEAP.time + 0.3) * 1000, 1e-6)),
      rings.every(({ at, age }) => {
        const [u, , v] = swimAt(fish, landed - age / 1000);

        return near(at[0], u) && near(at[1], v);
      }),
      swimRings(fish, leaving).length,
      swimRings(fish, began + LEAP.time + SWIM_RING.life / 1000 + 0.01).length,
      swimRings(laid, 0.1).length,
      swimRings(laid, (1 - LEAP.laid) * LEAP.time + 0.1).length,
    ],
    [2, true, true, true, 1, 0, 0, 1]
  );

  const spread = (age: number) => {
      const { corners } = ringShape(age),
        out = Array.from({ length: corners.length / 3 }, (_, k) =>
          Math.hypot(corners[k * 3]!, corners[k * 3 + 2]!)
        );

      return [Math.min(...out), Math.max(...out)];
    },
    [youngIn, youngOut] = spread(0),
    [oldIn, oldOut] = spread(SWIM_RING.life * 0.75);

  expect(
    'a ring spreads from its first width to its last, wider and fading as it goes, flat over the surface, and is gone once it’s lasted',
    [
      near(youngIn!, SWIM_RING.from - SWIM_RING.width / 2, 1e-9),
      near(youngOut!, SWIM_RING.from + SWIM_RING.width / 2, 1e-9),
      oldIn! > youngIn! &&
        oldOut! < SWIM_RING.to + (SWIM_RING.width * FOAM_AGEING.spread) / 2,
      oldOut! - oldIn! > youngOut! - youngIn!,
      Math.max(
        ...ringShape(SWIM_RING.life * 0.75).looks.filter((_, k) => k % 2 === 1)
      ) < Math.min(...ringShape(0).looks.filter((_, k) => k % 2 === 1)),
      ringShape(0).corners.every((n, k) => k % 3 !== 1 || n === WAKE_LIFT),
      ringShape(SWIM_RING.life).corners.length,
    ],
    [true, true, true, true, true, true, 0]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL swimming: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS swimming (${checks} checks)\n`);
