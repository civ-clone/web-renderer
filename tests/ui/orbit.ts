// The 3D map's camera (docs/3d-renderer.md §9.1, plan 1.2), as numbers, at every yaw and pitch:
//  - it looks at its focus from its distance, and a ray through the middle of the screen meets the ground there;
//  - a ray from above the horizon never meets the ground;
//  - dragging keeps the ground under the pointer;
//  - its pitch and distance stay in range, its focus on the world, and a glide goes the short way round;
//  - the presets, and the copies of the world it sees;
//  - how far it sees, no deeper than half a world past its focus, and how far down it looks as it draws back from one
//    (#1316).

import {
  BEYOND_EDGE,
  DISTANCE_MAX,
  DISTANCE_MIN,
  FIELD_OF_VIEW,
  Orbit,
  PITCH_MAX,
  PITCH_MIN,
  ZOOM_STEP,
  between,
  CLEARANCE,
  clampOrbit,
  clearOf,
  defaultOrbit,
  edgeInset,
  eye,
  groundAt,
  lowestPitch,
  panned,
  presetFor,
  settled,
  sightFor,
  toScreen,
  zoomed,
} from '@civ-clone/ui-map-3d/camera/orbit';
import { copiesNear, sightOf, sightOfAll } from '@civ-clone/ui-map-3d/stage';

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

const near = (a: number, b: number, within = 1e-6): boolean =>
    Math.abs(a - b) < within,
  degrees = (value: number): number => (value * Math.PI) / 180,
  yaws = Array.from({ length: 12 }, (_, n) => degrees(n * 30 + 7)),
  pitches = Array.from({ length: 12 }, (_, n) => degrees(25 + n * 5)),
  orbits: Orbit[] = yaws.flatMap((yaw) =>
    pitches.map((pitch) => ({
      focus: [12.5, 30.25] as const,
      yaw,
      pitch,
      distance: 20,
    }))
  ),
  height = 0.3,
  aspect = 16 / 9,
  // A seeded spread of points on the screen, low enough to see the ground at the lowest pitch.
  screenPoints: [number, number][] = Array.from({ length: 9 }, (_, n) => [
    ((n * 0.37) % 1.6) - 0.8,
    -0.9 + ((n * 0.23) % 0.9),
  ]);

expect(
  'at every yaw and pitch, it is its distance from its focus, which the middle of the screen looks at',
  orbits.filter((orbit) => {
    const [x, y, z] = eye(orbit, height),
      middle = groundAt(orbit, height, [0, 0], aspect);

    return !(
      near(
        Math.hypot(x - orbit.focus[0], y - height, z - orbit.focus[1]),
        20
      ) &&
      y > height &&
      middle !== null &&
      near(middle[0], orbit.focus[0]) &&
      near(middle[1], orbit.focus[1])
    );
  }).length,
  0
);

expect(
  'at a yaw of 0 it looks north, from the south; a quarter turn on, east, from the west',
  [
    eye({ ...orbits[0]!, yaw: 0 }, 0).map((value) => Math.round(value * 100)),
    eye({ ...orbits[0]!, yaw: Math.PI / 2 }, 0)[0] < 12.5,
  ],
  [
    [
      1250,
      Math.round(Math.sin(orbits[0]!.pitch) * 2000),
      Math.round((30.25 + Math.cos(orbits[0]!.pitch) * 20) * 100),
    ],
    true,
  ]
);

expect(
  'the ground under the right of the screen is to the right of the focus, and under the top further away',
  orbits.filter((orbit) => {
    const right = groundAt(orbit, height, [0.5, 0], aspect)!,
      top = groundAt(orbit, height, [0, 0.3], aspect)!,
      [ex, , ez] = eye(orbit, height),
      // Along the screen's right, on the ground: the yaw's bearing turned a quarter clockwise.
      across =
        (right[0] - orbit.focus[0]) * Math.cos(orbit.yaw) +
        (right[1] - orbit.focus[1]) * Math.sin(orbit.yaw);

    return !(
      across > 0 &&
      Math.hypot(top[0] - ex, top[1] - ez) >
        Math.hypot(orbit.focus[0] - ex, orbit.focus[1] - ez)
    );
  }).length,
  0
);

// The horizon is as far up the screen as the camera looks down: just above it, a ray never meets the ground; just
//  below, it does.
const horizon = (orbit: Orbit): number =>
  Math.tan(orbit.pitch) / Math.tan(FIELD_OF_VIEW / 2);

expect(
  'a ray from just above the horizon never meets the ground, and one from just below does',
  orbits.filter(
    (orbit) =>
      groundAt(orbit, height, [0, horizon(orbit) * 1.001], aspect) !== null ||
      groundAt(orbit, height, [0, horizon(orbit) * 0.999], aspect) === null
  ).length,
  0
);

expect(
  'a point on the ground goes back to where it was on the screen, at every yaw and pitch; one behind the camera has no place there',
  [
    orbits.flatMap((orbit) =>
      screenPoints.flatMap((point) => {
        const ground = groundAt(orbit, height, point, aspect, 0.05),
          back =
            ground === null
              ? null
              : toScreen(orbit, height, [ground[0], 0.05, ground[1]], aspect);

        return back !== null &&
          Math.abs(back[0] - point[0]) < 1e-9 &&
          Math.abs(back[1] - point[1]) < 1e-9
          ? []
          : [[orbit.yaw, orbit.pitch, point]];
      })
    ).length,
    orbits.every((orbit) => {
      const [x, y, z] = eye(orbit, height),
        [u, , v] = [orbit.focus[0], 0, orbit.focus[1]];

      // Past the camera, the other way from its focus.
      return (
        toScreen(orbit, height, [2 * x - u, y, 2 * z - v], aspect) === null
      );
    }),
  ],
  [0, true]
);

expect(
  'dragging keeps the ground under the pointer, at every yaw and pitch',
  orbits.flatMap((orbit) =>
    screenPoints.slice(1).flatMap((to, n) => {
      const from = screenPoints[n]!,
        under = groundAt(orbit, height, from, aspect),
        moved = panned(orbit, height, from, to, aspect),
        after = groundAt(moved, height, to, aspect);

      return under !== null &&
        after !== null &&
        near(under[0], after[0], 1e-6) &&
        near(under[1], after[1], 1e-6)
        ? []
        : [[orbit.yaw, orbit.pitch, from, to]];
    })
  ).length,
  0
);

const skyward = panned(orbits[0]!, height, [0, 0.99], [0, 0.5], aspect);

expect(
  'dragging from above the horizon still moves the map, by as much as the middle of the screen would',
  [
    Number.isFinite(skyward.focus[0]) && Number.isFinite(skyward.focus[1]),
    skyward.focus[0] !== orbits[0]!.focus[0] ||
      skyward.focus[1] !== orbits[0]!.focus[1],
  ],
  [true, true]
);

expect(
  'its pitch and distance stay in range, and its yaw within a turn',
  [
    clampOrbit({ ...orbits[0]!, pitch: 0, distance: 1, yaw: -Math.PI / 2 }),
    clampOrbit({ ...orbits[0]!, pitch: 2, distance: 1000, yaw: 7 }),
  ].map(({ pitch, distance, yaw }) => [
    near(pitch, PITCH_MIN) || near(pitch, PITCH_MAX),
    distance,
    yaw >= 0 && yaw < Math.PI * 2,
  ]),
  [
    [true, DISTANCE_MIN, true],
    [true, DISTANCE_MAX, true],
  ]
);

expect(
  'a step of zoom brings it nearer by the step, and out again, until it can go no further',
  [
    near(zoomed(orbits[0]!, 1).distance, 20 / ZOOM_STEP),
    near(zoomed(zoomed(orbits[0]!, 3), -3).distance, 20),
    zoomed(orbits[0]!, 100).distance,
    zoomed(orbits[0]!, -100).distance,
  ],
  [true, true, DISTANCE_MIN, DISTANCE_MAX]
);

// A world 80 across, as these all are, and `v` down.
const down = (v: number): { u: number; v: number } => ({ u: 80, v });

const wraps = { u: 80, v: 50 },
  stops = { u: 80, v: null };

// Looking straight down the world from close in, the limits at its edges are easy to see: 2 from its focus, the
//  ground is under the screen's top and bottom 2 tan 20° up and down it, and a third of that under the points a third
//  of the way to them.
const downward: Orbit = {
    focus: [10, 20],
    yaw: 0,
    pitch: Math.PI / 2,
    distance: 2,
  },
  third = (2 * Math.tan(FIELD_OF_VIEW / 2)) / 3;

expect(
  'its focus is kept on the world: round its period, and within its rows where it does not wrap over the poles, as far from each edge as leaves a third of the screen past it',
  [
    settled({ ...orbits[0]!, focus: [-3, 52] }, wraps, down(50)).focus,
    settled({ ...downward, focus: [83, -4] }, stops, down(47)).focus.map(
      (value) => Math.round(value * 1e6) / 1e6
    ),
    settled({ ...downward, focus: [10, 49] }, stops, down(47)).focus.map(
      (value) => Math.round(value * 1e6) / 1e6
    ),
    // Well inside the world, it's left where it is.
    settled(downward, stops, down(47)).focus,
    BEYOND_EDGE,
  ],
  [
    [77, 2],
    [3, Math.round(third * 1e6) / 1e6],
    [10, Math.round((47 - third) * 1e6) / 1e6],
    [10, 20],
    1 / 3,
  ]
);

// At every yaw and pitch, and drawn in and back, a camera pushed past either edge of a world 60 down that doesn't
//  wrap there shows no more than `BEYOND_EDGE` of the screen past it: the points that far in from the screen's top,
//  bottom and sides are over the world, and one of them over the edge itself, so it's no further from it than that.
const extent = 60,
  inFrom = 1 - 2 * BEYOND_EDGE,
  marks: [number, number][] = [
    [0, inFrom],
    [0, -inFrom],
    [inFrom, 0],
    [-inFrom, 0],
  ],
  pushed = orbits.flatMap((orbit) =>
    [4, 20, 45].flatMap((distance) =>
      [-500, 500].map((v) => ({
        past: v,
        orbit: settled(
          { ...orbit, distance, focus: [12.5, v] },
          stops,
          down(extent),
          aspect
        ),
      }))
    )
  ),
  downs = ({ orbit }: { orbit: Orbit }): number[] =>
    marks.map((mark) => groundAt(orbit, 0, mark, aspect)?.[1] ?? NaN);

expect(
  'pushed past an edge of a world that does not wrap there, the camera stops with a third of the screen past it and no more, however it is turned, tilted and drawn back',
  [
    pushed.filter((each) =>
      downs(each).some((v) => !(v >= -1e-6 && v <= extent + 1e-6))
    ).length,
    pushed.filter(
      (each) =>
        !downs(each).some((v) => near(v, each.past < 0 ? 0 : extent, 1e-6))
    ).length,
    // The edge's own row of tiles, half a tile in, is on the screen: within its top and bottom, and its sides.
    pushed.filter(({ orbit, past }) => {
      const at = toScreen(
        orbit,
        0,
        [orbit.focus[0], 0, past < 0 ? 0.5 : extent - 0.5],
        aspect
      );

      return at === null || Math.abs(at[0]) > 1 || Math.abs(at[1]) > 1;
    }).length,
  ],
  [0, 0, 0]
);

// Looking at land, its focus over the sea's level, which the edge and the cloud past it are drawn at: the same of the
//  screen past the edge, measured where the screen's points are over that level.
const raised = [0.3, 0.8].flatMap((look) =>
  orbits.flatMap((orbit) =>
    [2, 4, 20].flatMap((distance) =>
      [-500, 500].map((v) => ({
        look,
        past: v,
        orbit: settled(
          { ...orbit, distance, focus: [12.5, v] },
          stops,
          down(extent),
          aspect,
          look
        ),
      }))
    )
  )
);

expect(
  'looking at land over the sea’s level, the camera stops with the same third of the screen past the edge, where that’s drawn, not more of it for looking from higher',
  [
    raised.filter(({ orbit, look }) =>
      marks.some((mark) => {
        const v = groundAt(orbit, look, mark, aspect, 0)?.[1] ?? NaN;

        return !(v >= -1e-6 && v <= extent + 1e-6);
      })
    ).length,
    raised.filter(
      ({ orbit, look, past }) =>
        // One of them over the edge, or the focus held at the edge itself, with less of the screen past it.
        !near(orbit.focus[1], past < 0 ? 0 : extent) &&
        !marks.some((mark) =>
          near(
            groundAt(orbit, look, mark, aspect, 0)?.[1] ?? NaN,
            past < 0 ? 0 : extent,
            1e-6
          )
        )
    ).length,
    // Its focus never past the edge itself, as the edge behind the camera would have it, looking from high close in.
    raised.filter(
      ({ orbit }) => !(orbit.focus[1] >= 0 && orbit.focus[1] <= extent)
    ).length,
    edgeInset({ yaw: 0, pitch: degrees(25), distance: 2 }, aspect, 1, 0.9) < 0,
    // Further from the edge than a camera looking at the sea's level keeps.
    edgeInset(orbits[0]!, aspect, -1, 0.3) > edgeInset(orbits[0]!, aspect, -1),
    near(
      edgeInset(downward, aspect, -1, 0.3),
      ((downward.distance + 0.3) / downward.distance) * third
    ),
  ],
  [0, 0, 0, true, true, true]
);

expect(
  'the limit follows the camera: further from the edge ahead of it than from the one behind, further drawn back, the same turned about, and by the screen’s width turned side on',
  [
    edgeInset(orbits[0]!, aspect, -1) > edgeInset(orbits[0]!, aspect, 1),
    near(
      edgeInset({ ...orbits[0]!, distance: 40 }, aspect, -1),
      edgeInset(orbits[0]!, aspect, -1) * 2
    ),
    near(
      edgeInset({ ...orbits[0]!, yaw: orbits[0]!.yaw + Math.PI }, aspect, 1),
      edgeInset(orbits[0]!, aspect, -1)
    ),
    near(
      edgeInset({ ...downward, yaw: Math.PI / 2 }, aspect, -1),
      third * aspect
    ),
    near(
      edgeInset({ ...downward, yaw: Math.PI / 2 }, aspect, 1),
      third * aspect
    ),
    // Looking out over the horizon at the point it's measured by, as no camera of the map's does: as far as can be.
    edgeInset({ yaw: 0, pitch: 0.05, distance: 20 }, aspect, -1) > 1e100,
  ],
  [true, true, true, true, true, true]
);

// A world with edges at its sides too (#2451), 80 across and 60 down: the same at its left and right edges, and both
//  at a corner.
const edged = { u: null, v: null },
  acrosses = ({ orbit }: { orbit: Orbit }): number[] =>
    marks.map((mark) => groundAt(orbit, 0, mark, aspect)?.[0] ?? NaN),
  pushedAcross = orbits.flatMap((orbit) =>
    [4, 20, 45].flatMap((distance) =>
      [-500, 500].flatMap((u) =>
        [-500, 30, 500].map((v) => ({
          past: [u, v],
          orbit: settled(
            { ...orbit, distance, focus: [u, v] },
            edged,
            { u: 80, v: extent },
            aspect
          ),
        }))
      )
    )
  );

expect(
  'pushed past a side of a world that does not go round, the camera stops with a third of the screen past it and no more, as at a pole, however it is turned, tilted and drawn back; at a corner both hold',
  [
    pushedAcross.filter(
      (each) =>
        acrosses(each).some((u) => !(u >= -1e-6 && u <= 80 + 1e-6)) ||
        downs(each).some((v) => !(v >= -1e-6 && v <= extent + 1e-6))
    ).length,
    // A mark over the side itself; and, pushed past a pole too, one over the pole.
    pushedAcross.filter(
      (each) =>
        !acrosses(each).some((u) => near(u, each.past[0]! < 0 ? 0 : 80, 1e-6))
    ).length,
    pushedAcross.filter(
      (each) =>
        each.past[1] !== 30 &&
        !downs(each).some((v) => near(v, each.past[1]! < 0 ? 0 : extent, 1e-6))
    ).length,
    // Not pushed down the world, it's left where it is down it.
    pushedAcross.filter(
      (each) => each.past[1] === 30 && !near(each.orbit.focus[1], 30)
    ).length,
    // Looking straight down, by the screen's width at a side, as by its height at a pole.
    settled(
      { ...downward, focus: [-4, -4] },
      edged,
      down(47),
      aspect
    ).focus.map((value) => Math.round(value * 1e6) / 1e6),
    settled(
      { ...downward, focus: [99, 99] },
      edged,
      down(47),
      aspect
    ).focus.map((value) => Math.round(value * 1e6) / 1e6),
    // The limit across is the limit down for a camera turned a quarter of the way round.
    near(
      edgeInset(orbits[0]!, aspect, -1, 0.3, true),
      edgeInset(
        { ...orbits[0]!, yaw: orbits[0]!.yaw + Math.PI / 2 },
        aspect,
        -1,
        0.3
      )
    ),
    // Looking at high land close in, its focus is never past a side or a pole itself.
    orbits
      .flatMap((orbit) =>
        [-500, 500].flatMap((u) =>
          [-500, 500].map(
            (v) =>
              settled(
                { ...orbit, distance: 2, focus: [u, v] },
                edged,
                { u: 80, v: extent },
                aspect,
                0.9
              ).focus
          )
        )
      )
      .filter(([u, v]) => !(u! >= 0 && u! <= 80 && v! >= 0 && v! <= extent))
      .length,
    // A glide across it goes straight there, not the short way round a world that isn't round; and one copy's drawn.
    between(
      { ...downward, focus: [2, 20] },
      { ...downward, focus: [78, 20] },
      0.5,
      edged
    ).focus,
    copiesNear([79, 2], 300, edged),
    sightFor(20, edged).far === sightFor(20).far,
  ],
  [
    0,
    0,
    0,
    0,
    [Math.round(third * aspect * 1e6) / 1e6, Math.round(third * 1e6) / 1e6],
    [
      Math.round((80 - third * aspect) * 1e6) / 1e6,
      Math.round((47 - third) * 1e6) / 1e6,
    ],
    true,
    0,
    [40, 20],
    [[0, 0]],
    true,
  ]
);

// Drawn back past where the two limits cross, tilted, so they aren't alike: the camera moves smoothly, never jumping.
const sweep = Array.from({ length: 2001 }, (_, n) => 10 + n * 0.02).map(
    (distance) =>
      settled(
        { focus: [10, -500], yaw: 0.3, pitch: PITCH_MIN, distance },
        stops,
        down(12),
        aspect
      ).focus[1]
  ),
  steps = sweep.slice(1).map((v, n) => Math.abs(v - sweep[n]!));

expect(
  'as the camera is drawn back past where it can keep that far from both edges, it moves smoothly to midway between where each would hold it, and stays on the world',
  [
    Math.max(...steps) < 0.02,
    sweep[0]! < 4,
    sweep.every((v) => v >= 0 && v <= 12),
    near(
      sweep[2000]!,
      (edgeInset({ yaw: 0.3, pitch: PITCH_MIN, distance: 50 }, aspect, -1) +
        12 -
        edgeInset({ yaw: 0.3, pitch: PITCH_MIN, distance: 50 }, aspect, 1)) /
        2
    ),
  ],
  [true, true, true, true]
);

expect(
  'drawn so far back that it cannot keep that far from both edges, it is kept midway between them; and a world that wraps over the poles has no limit there, whatever the screen',
  [
    settled(
      { ...downward, distance: 90, focus: [10, 3] },
      stops,
      down(12),
      aspect
    ).focus,
    settled(
      { ...downward, distance: 90, focus: [10, 11] },
      stops,
      down(12),
      aspect
    ).focus,
    settled({ ...downward, focus: [10, 0.25] }, wraps, down(50), aspect).focus,
    settled({ ...downward, focus: [10, 50.5] }, wraps, down(50), aspect).focus,
    // Across, the world goes round as it did, with no limit, on either.
    settled({ ...downward, focus: [-0.25, 20] }, stops, down(47), aspect).focus,
    settled({ ...downward, focus: [80.25, 20] }, wraps, down(50), aspect).focus,
  ],
  [
    [10, 6],
    [10, 6],
    [10, 0.25],
    [10, 0.5],
    [79.75, 20],
    [0.25, 20],
  ]
);

const across = between(
    { ...orbits[0]!, focus: [78, 10], yaw: degrees(350) },
    { ...orbits[0]!, focus: [2, 10], yaw: degrees(10) },
    0.5,
    wraps
  ),
  ends = [0, 1].map((t) =>
    between(
      { ...orbits[0]!, focus: [78, 10], distance: 10 },
      { ...orbits[0]!, focus: [2, 12], distance: 30 },
      t,
      wraps
    )
  );

expect(
  'a glide goes the short way round the world and round the compass, and starts and ends where it should',
  [
    near(settled(across, wraps, down(50)).focus[0], 0) ||
      near(settled(across, wraps, down(50)).focus[0], 80),
    near(Math.cos(across.yaw), 1),
    ends[0]!.focus,
    [settled(ends[1]!, wraps, down(50)).focus, ends[1]!.distance],
  ],
  [true, true, [78, 10], [[2, 12], 30]]
);

expect(
  'the classic view is the default, and the isometric view turns only the square grid',
  [
    defaultOrbit([0, 0]).pitch === presetFor('classic', 'square').pitch,
    near(presetFor('isometric', 'square').yaw, degrees(45)),
    presetFor('isometric', 'hex-odd-r').yaw,
    presetFor('isometric', 'staggered-iso').yaw,
  ],
  [true, true, 0, 0]
);

// The copies of the world in sight: every copy whose ground comes within sight of the focus, and no other.
const covered = (
  focus: [number, number],
  sight: number,
  period: { u: number; v: number | null }
): boolean => {
  const copies = copiesNear(focus, sight, period);

  // Every point within sight lies on one of the copies drawn.
  return Array.from({ length: 41 }, (_, n) => n / 20 - 1).every((du) =>
    Array.from({ length: 41 }, (_, n) => n / 20 - 1).every((dv) => {
      const u = focus[0] + du * sight,
        v = focus[1] + dv * sight;

      return copies.some(
        ([offsetU, offsetV]) =>
          u >= offsetU &&
          u <= offsetU + period.u &&
          (period.v === null || (v >= offsetV && v <= offsetV + period.v))
      );
    })
  );
};

expect(
  'the copies of the world drawn are every one within sight, however far it sees and wherever it looks from',
  [
    copiesNear([5, 5], 20, stops),
    copiesNear([40, 25], 20, wraps),
    // Seeing 120 from a corner of an 80 by 50 world: 4 copies across, and 6 down.
    copiesNear([79, 49], 120, wraps).length,
    [
      covered([5, 5], 20, stops),
      covered([79, 2], 120, wraps),
      covered([1, 48], 300, { u: 40, v: 30 }),
    ],
  ],
  [
    [
      [-80, 0],
      [0, 0],
    ],
    [[0, 0]],
    24,
    [true, true, true],
  ]
);

// A turn given exactly: halfway along, half of it, however far and whichever way, not the short way round.
const turnedFrom: Orbit = { focus: [0, 0], yaw: 0, pitch: 1, distance: 10 },
  turnedTo: Orbit = { ...turnedFrom, yaw: (Math.PI * 5) / 4 };

expect(
  'a glide given its turn turns by it exactly, the long way if asked; without, the short way',
  [
    Math.round(
      between(turnedFrom, turnedTo, 0.5, { u: 10, v: null }, (Math.PI * 5) / 4)
        .yaw * 1000
    ),
    Math.round(
      between(turnedFrom, turnedTo, 0.5, { u: 10, v: null }).yaw * 1000
    ),
  ],
  [
    Math.round(((Math.PI * 5) / 8) * 1000),
    Math.round((-(Math.PI * 3) / 8) * 1000),
  ]
);

// Exactly half the world round, with its ends moved by the wheel as it goes, each rounded as it falls (#1209).
expect(
  'a glide half the way round the world keeps going the same way, however its ends are rounded',
  [-1e-12, 0, 1e-12].flatMap((off) =>
    [40, -40].map((far) =>
      Math.round(
        between(
          { ...orbits[0]!, focus: [40, 10] },
          { ...orbits[0]!, focus: [40 + far + off, 10] },
          0.5,
          { u: 80, v: null }
        ).focus[0]
      )
    )
  ),
  [20, 20, 20, 20, 20, 20]
);

// How far it sees (#1316): as far as ever without a world, or on one too small to keep from repeating; on a wide one,
//  no deeper along the way it looks than half the world round past its focus, the narrower way where it wraps both
//  ways; and the haze beginning before it ends.
const wide = { u: 128, v: null },
  round = { u: 128, v: 80 },
  tiny = { u: 4, v: null },
  distances = [DISTANCE_MIN, 10, 24, 40, 60, DISTANCE_MAX],
  sights = (period?: { u: number; v: number | null }) =>
    distances.map((distance) => {
      const { near, far } = sightFor(distance, period);

      return [
        distance,
        Math.round(near * 100) / 100,
        Math.round(far * 100) / 100,
      ];
    });

expect(
  'without a world, or on one too small to keep from repeating, it sees as far as ever: the haze from 1.2 to 3.5 times its distance',
  [sights(), sights(tiny)],
  [
    distances.map((distance) => [
      distance,
      Math.round(distance * 120) / 100,
      distance * 3.5,
    ]),
    distances.map((distance) => [
      distance,
      Math.round(distance * 120) / 100,
      distance * 3.5,
    ]),
  ]
);

expect(
  'on a wide world it sees no further past its focus than half the world round, the narrower way round, and the haze begins before it ends',
  [wide, round].map(
    (period) =>
      sightFor(DISTANCE_MAX, period).far - DISTANCE_MAX <=
        Math.min(period.u, period.v ?? Infinity) / 2 + 1e-9 &&
      distances.every((distance) => {
        const { near, far } = sightFor(distance, period);

        return near < far && far <= sightFor(distance).far && near > distance;
      })
  ),
  [true, true]
);

expect(
  'drawn back from a wide world, the haze comes in to half the world past the focus: at the furthest, 154 along from 315, or 130 on a world 80 round',
  [sightFor(DISTANCE_MAX, wide).far, sightFor(DISTANCE_MAX, round).far],
  [154, 130]
);

// How far down it looks, at the least, as it draws back (#1316): as low as ever close in, and on a world too small to
//  keep from repeating; drawn back from a wide one, higher the further, so the top of the view is in the haze as it is
//  close in, never out over a copy of the world beyond it.
const topOfView = (orbit: Orbit, period?: { u: number; v: number | null }) => {
  const from = eye(orbit, 0),
    ground = groundAt(orbit, 0, [0, 1], 16 / 9),
    { far } = sightFor(orbit.distance, period);

  if (ground === null) {
    return 'over the horizon';
  }

  // How far along the way it looks the ground at the top of the view is, past where the haze hides everything.
  const along =
    ((ground[0] - from[0]) * (orbit.focus[0] - from[0]) +
      (0 - from[1]) * (0 - from[1]) +
      (ground[1] - from[2]) * (orbit.focus[1] - from[2])) /
    orbit.distance;

  return along >= far - 1e-6 ? 'in the haze' : `${Math.round(along)} of ${far}`;
};

expect(
  'as low as ever close in, and on a world too small to keep from repeating',
  [
    lowestPitch(DISTANCE_MIN, wide),
    lowestPitch(24, wide),
    lowestPitch(DISTANCE_MAX),
    lowestPitch(DISTANCE_MAX, tiny),
  ],
  [PITCH_MIN, PITCH_MIN, PITCH_MIN, PITCH_MIN]
);

expect(
  'drawn back from a wide world, it looks down further the further it is, within its range',
  [wide, round].map((period) => {
    const pitches = distances.map((distance) => lowestPitch(distance, period));

    return (
      pitches.every(
        (pitch, index) =>
          pitch >= PITCH_MIN &&
          pitch <= PITCH_MAX &&
          (index === 0 || pitch >= pitches[index - 1]!)
      ) && pitches[pitches.length - 1]! > PITCH_MIN + (10 * Math.PI) / 180
    );
  }),
  [true, true]
);

expect(
  'at the lowest it looks, the top of the view is in the haze, as it is close in, however far it is from a wide world or one round both ways',
  [undefined, wide, round].flatMap((period) =>
    distances.map((distance) =>
      topOfView(
        {
          ...defaultOrbit([64, 40]),
          pitch: lowestPitch(distance, period),
          distance,
        },
        period
      )
    )
  ),
  distances.flatMap(() => ['in the haze', 'in the haze', 'in the haze'])
);

// How far down it looks at the furthest, in degrees: on a world 128 round that doesn't wrap down, one 128 by 80 that
//  does, and one 104 by 65 that does, as a game's world is.
expect(
  'at the furthest, the lowest it looks is 39.2° on a world 128 round, 47.8° on one 128 by 80, and 51.9° on one 104 by 65',
  [wide, round, { u: 104, v: 65 }].map(
    (period) =>
      Math.round(((lowestPitch(DISTANCE_MAX, period) * 180) / Math.PI) * 10) /
      10
  ),
  [39.2, 47.8, 51.9]
);

// On a world just big enough to keep from repeating (half of it 15, under a fifth of the furthest distance), the haze
//  begins halfway to where it ends, not further.
expect(
  'on a world too small for the haze to begin as far as close in, it begins halfway to where it ends',
  [sightFor(DISTANCE_MAX, { u: 30, v: null })].map(({ near, far }) => [
    near,
    far,
  ]),
  [[97.5, 105]]
);

// What the stage draws (`sightOf`), drawn back from a wide world: the land at fewer copies of it than the haze reached
//  before, and the markers at fewer still.
{
  const back = {
      ...defaultOrbit([64, 40]),
      pitch: PITCH_MIN,
      distance: DISTANCE_MAX,
    },
    sight = sightOf(back, wide),
    before = sightFor(DISTANCE_MAX).far;

  expect(
    'drawn back from a wide world, the stage draws the land at fewer copies than it did, and the markers at no more than the land',
    [
      sight.far,
      sight.land.length < copiesNear(back.focus, before, wide).length,
      sight.markers.length <= sight.land.length,
      sight.markers.length <
        copiesNear(back.focus, Math.min(before, DISTANCE_MAX * 2.2), wide)
          .length,
    ],
    [154, true, true, true]
  );
}

// Drawn through two cameras (`sightOfAll`): the haze as the first has it, and the copies of the world either sees, each
//  once and in the same order whichever comes first, so going from one to the other makes none again; for one alone,
//  what it sees.
{
  const at = (u: number, v: number): Orbit => ({
      ...defaultOrbit([u, v]),
      distance: 10,
    }),
    [west, east] = [at(1, 1), at(wide.u - 1, (wide.v ?? 80) - 1)],
    both = sightOfAll([west, east], wide),
    other = sightOfAll([east, west], wide),
    keys = (copies: [number, number][]): string[] =>
      copies.map((copy) => copy.join());

  expect(
    'two cameras at once see every copy of the world either does, each once, in one order, with the first’s haze; one alone, its own',
    [
      [both.near, both.far],
      keys(both.land),
      new Set(keys(both.land)).size === both.land.length,
      [west, east].every((orbit) =>
        (['land', 'markers'] as const).every((of) =>
          keys(sightOf(orbit, wide)[of]).every((key) =>
            keys(both[of]).includes(key)
          )
        )
      ),
      both.land.length > sightOf(west, wide).land.length,
      sightOfAll([west], wide),
    ],
    [
      [sightOf(west, wide).near, sightOf(west, wide).far],
      keys(other.land),
      true,
      true,
      true,
      sightOf(west, wide),
    ]
  );
}

// Close in and tilted low, the camera stays over the land under it (`clearOf`): over flat land, its pitch as it was;
//  with a mountain behind its focus, raised just far enough to stand over it, and never lower than it was; with land
//  too high to clear, as high as it looks.
{
  const close: Orbit = {
      focus: [10, 10],
      yaw: 0,
      pitch: PITCH_MIN,
      distance: DISTANCE_MIN,
    },
    flat = () => 0.02,
    // A mountain behind the focus, south of it, as the camera looks north from there.
    mountain = (_u: number, v: number) => (v > 10.5 ? 0.9 : 0.02),
    raised = clearOf(close, 0.02, mountain),
    [, up, v] = eye({ ...close, pitch: raised }, 0.02),
    round = (value: number) => Math.round(value * 1000) / 1000;

  expect(
    'close in and tilted low, the camera stays over the land under it: as it was over flat land; raised over a mountain behind its focus, just clear of it; never lower than it was; as high as it looks under land too high',
    [
      clearOf(close, 0.02, flat) === PITCH_MIN,
      raised > PITCH_MIN,
      v > 10.5,
      round(up - 0.9) === round(CLEARANCE),
      clearOf({ ...close, pitch: 1.2 }, 0.02, mountain) >= 1.2,
      clearOf(close, 0.02, () => 10) === PITCH_MAX,
    ],
    [true, true, true, true, true, true]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL orbit: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS orbit (${checks} checks)\n`);
