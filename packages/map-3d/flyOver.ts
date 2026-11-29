// A bomber's flight over what it attacks on the 3D map (docs/3d-renderer.md §8.2, plan 2.4): off its stand, which stays
//  where it stood, over the square it attacks, round in a tight turn past it, and home again onto its stand, turning as
//  it comes down to face as it set off, the way its last step went. Its bombs are let go as it comes in, so the first
//  lands as it passes over (`FIRE_PACE.bomb`), the blow then. Pure: the view says where it's going and when, and lays
//  the flight over the land.

/**
 * How long a flight over takes, in ms, as a battle's paced at its own pace: out to over what it attacks (`over`), round
 *  in a turn past it (`turn`), and home again (`home`).
 */
export const FLY_OVER = { over: 600, turn: 350, home: 550 } as const;

/** How long a flight over takes, in all, in ms. */
export const FLY_OVER_LENGTH = FLY_OVER.over + FLY_OVER.turn + FLY_OVER.home;

/** How tight its turn past what it attacks is, in squares: well within the square, at about a third of its width. */
export const TURN_RADIUS = 0.18;

/** How much of its way out it climbs over, and how much of its way home it comes down over, as shares of each. */
export const CLIMB_SHARE = 0.4;

/**
 * How much of its way home it turns over to face as it set off, as a share of it: the last of it, all but stopped, so
 *  it isn't drawn going backwards for long.
 */
export const LANDING_TURN_SHARE = 0.12;

/** Where an aircraft flying over is: how far from its stand on the ground, how far through its climb, its heading. */
export type FlyingOver = {
  // From where it stood, on the ground (`u`, `v`).
  offset: [number, number];
  // From 0, on its stand, to 1, at its cruise.
  climb: number;
  // As a walker's `facing`: turned from south (+`v`) towards east (+`u`), the way it's going.
  heading: number;
};

// Smoothly from 0 to 1 as `t` goes from 0 to 1.
const smooth = (t: number): number => {
  const clamped = Math.max(0, Math.min(1, t));

  return clamped * clamped * (3 - 2 * clamped);
};

// Its offset at `since` ms, flying over `to` (from where it stood), which is `length` away the way `along` is, `side`
//  to its right: out along a curve from standing, quickest a little short of it, easing to the turn's pace over it;
//  round a half circle past it at a steady pace; and home along a curve losing pace, from where the turn left it going
//  the other way.
const flightAt = (
  to: readonly [number, number],
  since: number
): [number, number] => {
  const length = Math.hypot(to[0], to[1]) || 1,
    along: [number, number] = [to[0] / length, to[1] / length],
    // To its right, seen from above, facing `along`: it turns that way.
    side: [number, number] = [-along[1], along[0]],
    // As quick as the turn takes it round.
    speed = (Math.PI * TURN_RADIUS) / FLY_OVER.turn,
    { over, turn, home } = FLY_OVER;

  if (since <= over) {
    // From standing to `speed` as it comes over `to`, quickest a little short of it for any square beside it (a cubic
    //  from its start and its end and how fast it's going at each).
    const s = Math.max(0, since / over),
      k = (speed * over) / length,
      share = (3 - k) * s * s + (k - 2) * s * s * s;

    return [to[0] * share, to[1] * share];
  }

  if (since <= over + turn) {
    // Round a half circle past it, to its right.
    const angle = (Math.PI * (since - over)) / turn,
      centre: [number, number] = [
        to[0] + side[0] * TURN_RADIUS,
        to[1] + side[1] * TURN_RADIUS,
      ];

    return [
      centre[0] +
        TURN_RADIUS * (-side[0] * Math.cos(angle) + along[0] * Math.sin(angle)),
      centre[1] +
        TURN_RADIUS * (-side[1] * Math.cos(angle) + along[1] * Math.sin(angle)),
    ];
  }

  // Home from where the turn left it, going back the way it came as fast as it turned, to standing where it stood.
  const s = Math.min(1, (since - over - turn) / home),
    start: [number, number] = [
      to[0] + side[0] * 2 * TURN_RADIUS,
      to[1] + side[1] * 2 * TURN_RADIUS,
    ],
    going: [number, number] = [
      -along[0] * speed * home,
      -along[1] * speed * home,
    ],
    fromStart = 2 * s * s * s - 3 * s * s + 1,
    fromGoing = s * s * s - 2 * s * s + s;

  return [
    start[0] * fromStart + going[0] * fromGoing,
    start[1] * fromStart + going[1] * fromGoing,
  ];
};

// An angle the short way round, from -π to π.
const wrapped = (angle: number): number =>
  ((((angle + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) -
  Math.PI;

// The way it's going at `since` ms flying over `to`, from just before to just after, within its flight: `otherwise`
//  where it isn't going anywhere.
const headingAt = (
  to: readonly [number, number],
  since: number,
  otherwise: number
): number => {
  const before = flightAt(to, Math.max(0, since - 1)),
    after = flightAt(to, Math.min(FLY_OVER_LENGTH, since + 1));

  return Math.hypot(after[0] - before[0], after[1] - before[1]) > 1e-9
    ? Math.atan2(after[0] - before[0], after[1] - before[1])
    : otherwise;
};

// From `from` towards `to` by `share`, turning the way that's `turn` round from `from` to where `to` was at the
//  blend's start, so it keeps turning that way though `to` moves: never flipping round the other way mid-turn.
const turnedTo = (
  from: number,
  to: number,
  turn: number,
  share: number
): number => from + (turn + wrapped(to - from - turn)) * share;

/**
 * Where an aircraft flying over `to` (from where it stood, on the ground) is `since` ms into its flight, facing
 *  `facing` as it set off and as it lands: off its stand and climbing over the first `CLIMB_SHARE` of its way out,
 *  coming down over the last of its way home, its heading the way it's going, turning to face as it set off over the
 *  last `LANDING_TURN_SHARE` of its way home, all but stopped. Standing on its stand before it sets off and once it's
 *  home.
 */
export const flyingOverAt = (
  to: readonly [number, number],
  since: number,
  facing: number
): FlyingOver => {
  const { over, turn, home } = FLY_OVER;

  if (since <= 0 || since >= FLY_OVER_LENGTH) {
    return { offset: [0, 0], climb: 0, heading: facing };
  }

  const offset = flightAt(to, since),
    heading = headingAt(to, since, facing),
    homeShare = (since - over - turn) / home,
    landing = Math.max(0, (homeShare - (1 - CLIMB_SHARE)) / CLIMB_SHARE),
    turningIn = Math.max(
      0,
      (homeShare - (1 - LANDING_TURN_SHARE)) / LANDING_TURN_SHARE
    ),
    climb =
      since < over
        ? smooth(since / (over * CLIMB_SHARE))
        : homeShare <= 1 - CLIMB_SHARE
        ? 1
        : 1 - smooth(landing);

  // Setting off, it turns from how it stood to the way it's going; all but home, it turns to face as it stood again.
  //  Each the way it'd turn as it began to, chosen once, not afresh each frame.
  if (since < over * CLIMB_SHARE) {
    return {
      offset,
      climb,
      heading: turnedTo(
        facing,
        heading,
        wrapped(headingAt(to, 1, facing) - facing),
        smooth(since / (over * CLIMB_SHARE))
      ),
    };
  }

  if (turningIn > 0) {
    const turnFrom = headingAt(
      to,
      over + turn + home * (1 - LANDING_TURN_SHARE),
      facing
    );

    return {
      offset,
      climb,
      heading: turnedTo(
        heading,
        facing,
        wrapped(facing - turnFrom),
        smooth(turningIn)
      ),
    };
  }

  return { offset, climb, heading };
};

export default flyingOverAt;
