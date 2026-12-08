// The sun's shadows drawn only over what the camera sees (`shadowFit.ts`, #1424, plan 6.1), without a GPU, with
//  three.js's own cameras placed and aimed as the stage places them (`aimCameras`):
//  - the box lies inside the one the shadows were drawn over before, and everything the camera can see of the land and
//    what stands on it that that box covered, this one covers too, looking every way the camera can, near and far, on
//    pages of every shape;
//  - its depth along the sun's light is as it was, and three.js aims its camera as it was aimed for it;
//  - at the default view it's a small part of the box it was;
//  - seeing nothing of the land, it's the box it was;
//  - whatever shades a point the camera sees, from between the land's lowest and what stands highest on it, is within
//    `shadeReach` of what the camera sees, so the land's pieces further off than that cast no shadow (`widenedBy`).

import {
  BufferGeometry,
  DirectionalLight,
  Float32BufferAttribute,
  Frustum,
  Matrix4,
  OrthographicCamera,
  PerspectiveCamera,
  Vector3,
} from 'three';
import { STANDS_OVER, aimCameras } from '@civ-clone/ui-map-3d/stage';
import {
  heightsOf,
  seenBetween,
  MODEL_PIXELS,
  SHADOW_PIXELS,
  SHADOW_TALL,
  SIZE_STEP,
  modelSeen,
  shadeReach,
  shadowSeen,
  shadowSides,
  steadySides,
  widenedBy,
} from '@civ-clone/ui-map-3d/shadowFit';
import { SUN_FROM } from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import {
  DISTANCE_MAX,
  DISTANCE_MIN,
  FIELD_OF_VIEW,
  PITCH_MAX,
  lowestPitch,
  sightFor,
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

// A world as wide as a big one, stopped at its poles, its land from the deep sea's floor to over a summit.
const period = { u: 120, v: null },
  land: [number, number] = [-0.15, 1.1],
  low = land[0],
  high = land[1] + STANDS_OVER;

const frustumOf = (camera: OrthographicCamera | PerspectiveCamera): Frustum =>
  new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse
    )
  );

// Inside, or on its edge, give or take what the sums round off.
const within = (frustum: Frustum, point: Vector3): boolean =>
  frustum.planes.every((plane) => plane.distanceToPoint(point) >= -1e-6);

// What the camera sees between the heights the land and what stands on it reach, as far as the haze: where rays
//  through the page, at its edges and across it, cross heights from the lowest to the highest.
const seenPoints = (camera: PerspectiveCamera, depth: number): Vector3[] => {
  const steps = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1],
    levels = Array.from(
      { length: 7 },
      (_, index) => low + ((high - low) * index) / 6
    ),
    toView = camera.matrixWorldInverse;

  return steps.flatMap((across) =>
    steps.flatMap((up) => {
      const direction = new Vector3(across, up, 0.5)
        .unproject(camera)
        .sub(camera.position)
        .normalize();

      return levels.flatMap((level) => {
        const along = (level - camera.position.y) / direction.y;

        if (!(along > 0)) {
          return [];
        }

        const point = camera.position.clone().addScaledVector(direction, along),
          away = -point.clone().applyMatrix4(toView).z;

        return away >= camera.near && away <= depth ? [point] : [];
      });
    })
  );
};

type Case = {
  yaw: number;
  pitch: number;
  distance: number;
  aspect: number;
  height: number;
};

const degrees = (value: number): number => (value * Math.PI) / 180,
  cases: Case[] = [];

for (const distance of [DISTANCE_MIN, 12, 24, 50, DISTANCE_MAX]) {
  for (const pitch of [
    lowestPitch(distance, period),
    degrees(40),
    degrees(55),
    degrees(70),
    PITCH_MAX,
  ]) {
    for (let yaw = 0; yaw < 360; yaw += 30) {
      for (const aspect of [0.5, 1, 1.43, 2.5]) {
        for (const height of [0, 0.9]) {
          cases.push({ yaw: degrees(yaw), pitch, distance, aspect, height });
        }
      }
    }
  }
}

const fit = ({ yaw, pitch, distance, aspect, height }: Case) => {
  const camera = new PerspectiveCamera(
      (FIELD_OF_VIEW * 180) / Math.PI,
      aspect,
      0.1,
      400
    ),
    sun = new DirectionalLight(),
    orbit = { focus: [3, 7] as [number, number], yaw, pitch, distance },
    { far } = aimCameras(camera, sun, orbit, height, period, land),
    shadow = sun.shadow.camera,
    reach = distance * 2.2,
    // The box it was: as wide either way of the focus as the camera's twice and a bit its distance from it.
    before = shadow.clone();

  before.left = -reach;
  before.right = reach;
  before.bottom = -reach;
  before.top = reach;
  // As deep along the sun's light, round the focus, as it was wide, the sun as far from it as its offset is long.
  before.near = Math.max(0.5, Math.hypot(...SUN_FROM) - reach * 1.6);
  before.far = Math.hypot(...SUN_FROM) + reach * 1.6;
  before.updateProjectionMatrix();
  before.updateMatrixWorld();

  return { camera, sun, shadow, before, reach, far };
};

let missed = 0,
  unaimed = 0,
  outside = 0,
  deeper = 0,
  points = 0,
  example = '';

cases.forEach((one) => {
  const { camera, sun, shadow, before, reach, far } = fit(one),
    now = frustumOf(shadow),
    was = frustumOf(before);

  // Steadied (`steadySides`), a side may be past the box it was by the room a set size and whole texels take, no more.
  const room =
    reach * (SIZE_STEP * (1 + 8 / sun.shadow.mapSize.width) - 1) + 1e-9;

  if (
    shadow.left < -reach - room ||
    shadow.right > reach + room ||
    shadow.bottom < -reach - room ||
    shadow.top > reach + room ||
    !(shadow.right > shadow.left && shadow.top > shadow.bottom)
  ) {
    outside++;
  }

  if (shadow.near !== before.near || shadow.far !== before.far) {
    deeper++;
  }

  // As three.js aims it as it draws the shadows: from the sun, at its target.
  const aimed = shadow.matrixWorld.clone();

  sun.updateMatrixWorld();
  sun.target.updateMatrixWorld();
  sun.shadow.updateMatrices(sun);

  if (
    !aimed.elements.every(
      (value, index) =>
        Math.abs(value - shadow.matrixWorld.elements[index]!) < 1e-9
    )
  ) {
    unaimed++;
  }

  seenPoints(camera, far).forEach((point) => {
    if (within(was, point)) {
      points++;

      if (!within(now, point)) {
        missed++;
        example ||= JSON.stringify({ ...one, point: point.toArray() });
      }
    }
  });
});

expect(
  'the box lies inside the one the shadows were drawn over before, but for the room steadying it takes, as deep along the sun’s light, aimed as three.js aims it, and everything the camera sees of the land and what stands on it that that one covered, this one covers too: looking every way, near and far, on pages of every shape',
  [cases.length, points > 100000, outside, deeper, unaimed, missed, example],
  [2400, true, 0, 0, 0, 0, '']
);

// The default view, on a page a little wider than it's tall.
const standard = fit({
    yaw: 0,
    pitch: degrees(55),
    distance: 24,
    aspect: 1.43,
    height: 0,
  }),
  share =
    ((standard.shadow.right - standard.shadow.left) *
      (standard.shadow.top - standard.shadow.bottom)) /
    (2 * standard.reach) ** 2;

expect(
  'at the default view, the box is a small part of the one it was',
  share < 0.15,
  true
);

// Steadied: as the view pans a little at a time, the box keeps its size, and its sides stay on whole texels of the world,
//  so each texel covers the land it did. Turned or drawn back far enough, it takes another of the set sizes.
{
  const texels = 2048,
    steps: { width: number; height: number; offGrid: number }[] = [];

  for (let step = 0; step < 200; step++) {
    const camera = new PerspectiveCamera(
        (FIELD_OF_VIEW * 180) / Math.PI,
        1.43,
        0.1,
        400
      ),
      sun = new DirectionalLight();

    sun.shadow.mapSize.set(texels, texels);
    aimCameras(
      camera,
      sun,
      {
        focus: [3 + step * 0.0137, 7 + step * 0.0071],
        yaw: 0,
        pitch: degrees(55),
        distance: 24,
      },
      0,
      period,
      land
    );

    const shadow = sun.shadow.camera,
      width = shadow.right - shadow.left,
      height = shadow.top - shadow.bottom,
      // How far each of the box's sides is from a whole texel, in texels, counted from the world's origin.
      off = (
        [
          [0, shadow.left, width],
          [1, shadow.bottom, height],
        ] as const
      ).map(([column, side, size]) => {
        const along =
            shadow.position.dot(
              new Vector3().setFromMatrixColumn(shadow.matrixWorld, column)
            ) + side,
          inTexels = along / (size / texels);

        return Math.abs(inTexels - Math.round(inTexels));
      });

    steps.push({ width, height, offGrid: Math.max(...off) });
  }

  // To the millionth: its far side is its near one and its size, added.
  const sizes = new Set(
      steps.map(
        ({ width, height }) => `${width.toFixed(6)}×${height.toFixed(6)}`
      )
    ),
    stepsUp = (size: number): number => Math.log(size) / Math.log(SIZE_STEP);

  expect(
    'panned a little at a time, the box keeps one size, one of the set sizes each way, and its sides stay on whole texels of the world',
    [
      sizes.size,
      steps.every(({ offGrid }) => offGrid < 1e-6),
      [steps[0]!.width, steps[0]!.height].every(
        (size) => Math.abs(stepsUp(size) - Math.round(stepsUp(size))) < 1e-9
      ),
    ],
    [1, true, true]
  );

  const sides = { left: -3.2, right: 4.1, bottom: -1, top: 2.5 },
    steadied = steadySides(sides, [12.345, -6.789], 1024, 100),
    capped = steadySides(sides, [0, 0], 1024, 5);

  expect(
    'a steadied box takes in all it was fitted round, no more than a step bigger each way; and is as big as it’s let be, with the room to move it, where that’s less',
    [
      steadied.left <= sides.left && steadied.right >= sides.right,
      steadied.bottom <= sides.bottom && steadied.top >= sides.top,
      (steadied.right - steadied.left) / (sides.right - sides.left) <
        SIZE_STEP * (1 + 4 / 1024) + 1e-9,
      capped.left <= sides.left && capped.right >= sides.right,
      Math.abs(capped.right - capped.left - 7.3 * (1 + 4 / 1024)) < 1e-9,
    ],
    [true, true, true, true, true]
  );
}

// Looking at the sky over land below it: nothing seen between its heights.
const skyward = new PerspectiveCamera(40, 1, 0.1, 400),
  sunCamera = new OrthographicCamera();

skyward.position.set(0, 10, 0);
skyward.lookAt(0, 20, -1);
skyward.updateMatrixWorld();
sunCamera.position.set(30, 40, 20);
sunCamera.lookAt(0, 0, 0);
sunCamera.updateMatrixWorld();

expect(
  'seeing nothing of the land, the box is the one it was',
  [
    seenBetween(skyward, sightFor(24).far, low, high).length,
    shadowSides(skyward, sunCamera, sightFor(24).far, low, high, 52.8),
  ],
  [0, { left: -52.8, right: 52.8, bottom: -52.8, top: 52.8 }]
);

// The land's heights, from its chunks, whatever's been worked out of their bounds.
const chunk = (...heights: number[]): BufferGeometry =>
    new BufferGeometry().setAttribute(
      'position',
      new Float32BufferAttribute(
        heights.flatMap((y, index) => [index, y, 0]),
        3
      )
    ),
  bounded = chunk(0.2, 0.9);

bounded.computeBoundingBox();

expect(
  'the land’s heights from its chunks, their bounds worked out where they haven’t been; sea level both with none, or with chunks of nothing',
  [
    heightsOf([chunk(-0.12, 0.05), bounded, chunk(0.4, 1.05)]),
    heightsOf([]),
    heightsOf([new BufferGeometry()]),
  ].map((pair) => pair.map((n) => Math.round(n * 1000) / 1000)),
  [
    [-0.12, 1.05],
    [0, 0],
    [0, 0],
  ]
);

// What shades something seen is within reach of what's seen: from points in the camera's sight between `low` and
//  `high`, back up the sun's light as far as it stays between them.
{
  const camera = new PerspectiveCamera(
      (FIELD_OF_VIEW * 180) / Math.PI,
      16 / 9,
      0.5,
      60
    ),
    seen = new Frustum(),
    low = -0.15,
    high = 0.98 + STANDS_OVER,
    by = shadeReach(low, high, SUN_FROM),
    toSun = new Vector3(...SUN_FROM).normalize();

  camera.position.set(12, 18, 30);
  camera.lookAt(10, 0, 8);
  camera.updateMatrixWorld();
  seen.setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse
    )
  );

  const widened = widenedBy(seen, by),
    narrower = widenedBy(seen, by * 0.5),
    // Points across the view and down it, where each line of sight meets the lowest land, the highest, and halfway:
    //  each with what's as far up the sun's light from it as stays under the highest.
    casters = [-0.98, -0.5, 0, 0.5, 0.98].flatMap((x) =>
      [-0.98, -0.5, 0, 0.5, 0.98].flatMap((y) =>
        [low, (low + high) / 2, high].flatMap((level) => {
          const along = new Vector3(x, y, 0.5)
              .unproject(camera)
              .sub(camera.position),
            point = camera.position
              .clone()
              .addScaledVector(along, (level - camera.position.y) / along.y);

          return seen.containsPoint(point)
            ? [point.clone().addScaledVector(toSun, (high - point.y) / toSun.y)]
            : [];
        })
      )
    );

  expect(
    'what shades a point the camera sees is inside what it sees widened by the shadows’ reach, which is how far the sun’s light goes from the highest to the lowest; widened by half that, some of it is left out',
    [
      casters.length > 10,
      casters.every((caster) => widened.containsPoint(caster)),
      casters.every((caster) => narrower.containsPoint(caster)),
      Math.round(shadeReach(0, 2, [0, 5, 0]) * 1000) / 1000,
      Math.round(shadeReach(0, 2, [3, 4, 0]) * 1000) / 1000,
      shadeReach(1, 0, SUN_FROM),
      // The frustum it's widened from is left as it was.
      seen.planes
        .map(({ constant }, at) => widened.planes[at]!.constant - constant)
        .every((moved) => Math.abs(moved - by) < 1e-9),
    ],
    [true, true, false, 2, 2.5, 0, true]
  );
}

// A shadow's cast only while what casts it is big enough on the screen to be seen: a view 800 px tall, a tree at each
//  depth.
{
  const focal = 800 / (2 * Math.tan(FIELD_OF_VIEW / 2)),
    edge = (SHADOW_TALL * focal) / SHADOW_PIXELS;

  expect(
    'a shadow is cast only while its caster is some pixels tall on the screen',
    [
      shadowSeen(10, focal),
      shadowSeen(edge * 0.99, focal),
      shadowSeen(edge * 1.01, focal),
      shadowSeen(90, focal),
      // Nearer than the camera, as the nearest of a chunk's plants can be: cast.
      shadowSeen(-1, focal),
      // The same tree, the page twice as tall: seen from twice as far.
      shadowSeen(edge * 1.9, focal * 2),
      // Something four times as tall, from four times as far; something shorter, as a tree.
      shadowSeen(edge * 3.9, focal, SHADOW_TALL * 4),
      shadowSeen(edge * 4.1, focal, SHADOW_TALL * 4),
      shadowSeen(edge * 0.99, focal, SHADOW_TALL / 3),
    ],
    [true, true, false, false, true, true, true, false, true]
  );
}

// A marker's models are drawn only while a figure's some pixels tall, and for longer than they cast.
{
  const focal = 800 / (2 * Math.tan(FIELD_OF_VIEW / 2)),
    edge = (SHADOW_TALL * focal) / MODEL_PIXELS;

  expect(
    'a marker’s models are drawn only while a figure is some pixels tall, further off than its shadow is cast',
    [
      modelSeen(edge * 0.99, focal),
      modelSeen(edge * 1.01, focal),
      modelSeen(-1, focal),
      MODEL_PIXELS < SHADOW_PIXELS,
      shadowSeen(edge * 0.99, focal),
      // Something four times as tall, from four times as far; something shorter, as a figure.
      modelSeen(edge * 3.9, focal, SHADOW_TALL * 4),
      modelSeen(edge * 4.1, focal, SHADOW_TALL * 4),
      modelSeen(edge * 0.99, focal, SHADOW_TALL / 3),
    ],
    [true, false, true, true, false, true, false, true]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL shadowFit3d: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS shadowFit3d (${checks} checks)\n`);
