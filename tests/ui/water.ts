// The sea's surface on the 3D map (docs/3d-renderer-plan.md 1.4), without a GPU to draw it:
//  - the land's heights it reads start at sea level, and each chunk built writes its points' heights at their places on
//    the ground, near enough for half floats; points past the ground's edge are left out;
//  - it follows the camera, as wide as it sees, with the sun's direction for its glint;
//  - it, and the cloud, know how far the ground runs down and whether it wraps over the poles; on a world that
//    doesn't, the cloud carries on past them, under the camera wherever it looks, and the sea only under its edge
//    (#2483);
//  - a square seen once its chunk's been laid has its water at once and clears its cloud over the time given; laid
//    for the first time seen, it has none; only the points clearing are sent, once the whole texture has been.

import {
  ClampToEdgeWrapping,
  Color,
  DataUtils,
  RepeatWrapping,
  Vector3,
} from 'three';
import Water, {
  CLOUD_EDGE,
  CLOUD_HEIGHT,
  CLOUD_PAST,
  Clouds,
  EDGE_CORNER,
  LAKE,
  OPEN_SEA,
  PAST_EDGE,
  SEA_WAVES,
  SHORE,
  SURF,
  UNSEEN,
  WHOLE_FROM,
  seaPhases,
  seaSlope,
  shoreClear,
  shoreFoam,
  surfAt,
  waveVectors,
} from '@civ-clone/ui-map-3d/water';
import { ChunkMesh } from '@civ-clone/ui-map-3d/terrain/chunks';
import {
  PITCH_MAX,
  PITCH_MIN,
  groundAt,
  settled,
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

const ground = {
    columns: 16,
    rows: 8,
    spacingU: 0.5,
    spacingV: 0.5,
    wrapsV: false,
  },
  water = new Water(ground, new Color('#9fb3c4')),
  // A chunk of 3 by 3 points, half a unit apart, whose corner is at (`u`, `v`), each point as high as `heightOf` says.
  // How much of a river's mouth each point is, from 0 to 255: none, unless asked.
  chunk = (
    u: number,
    v: number,
    heightOf: (a: number, b: number) => number,
    mouth: (point: number) => number = () => 0
  ): ChunkMesh => {
    const positions = new Float32Array(9 * 3);

    for (let b = 0; b < 3; b++) {
      for (let a = 0; a < 3; a++) {
        positions.set([a * 0.5, heightOf(a, b), b * 0.5], (b * 3 + a) * 3);
      }
    }

    return {
      u,
      v,
      positions,
      normals: new Float32Array(27),
      colours: new Float32Array(27),
      surfacesA: new Uint8Array(36),
      surfacesB: new Uint8Array(36),
      shore: new Uint8Array(9),
      lake: new Uint8Array(9),
      mouth: new Uint8Array(9).map((_, point) => mouth(point)),
      river: null,
      // The middle point alone on a square never seen.
      unseen: new Float32Array(9)
        .fill(0)
        .map((_, point) => (point === 4 ? 1 : 0)),
      indices: new Uint32Array(0),
      flat: false,
      coarse: null,
    };
  },
  near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-3;

expect(
  'the land’s heights start at sea level',
  [water.height(0, 0), water.height(15, 7)],
  [0, 0]
);

// Its corner at column 4, row 2.
water.setChunk(chunk(2, 1, (a, b) => -0.15 + a * 0.1 + b * 0.05));

expect(
  'a chunk’s points are written at their places on the ground, near enough for half floats',
  [0, 1, 2].flatMap((b) =>
    [0, 1, 2].map((a) =>
      near(water.height(4 + a, 2 + b), -0.15 + a * 0.1 + b * 0.05)
    )
  ),
  [true, true, true, true, true, true, true, true, true]
);
expect(
  'with which of them are on squares never seen, for the cloud; nothing is seen before it’s built',
  [water.unseen(5, 3), water.unseen(4, 2), water.unseen(0, 0)],
  [true, false, true]
);
expect(
  'and nothing round it',
  [
    water.height(3, 2),
    water.height(7, 2),
    water.height(4, 1),
    water.height(4, 5),
  ],
  [0, 0, 0, 0]
);

// Again, its points in a river's mouth: half of one at the left of the middle row, and all of its middle point, though
//  it's never seen there.
water.setChunk(
  chunk(
    2,
    1,
    (a, b) => -0.15 + a * 0.1 + b * 0.05,
    (point) => [0, 0, 0, 128, 255, 0, 0, 0, 0][point]!
  )
);

expect(
  'how much of a river’s mouth each point is, for the sea’s foam, alongside whether it’s been seen: none where it’s never been seen',
  [
    Math.round(water.mouth(4, 3) * 100),
    water.mouth(5, 3),
    water.mouth(4, 2),
    water.unseen(5, 3),
    water.unseen(4, 3),
  ],
  [50, 0, 0, true, false]
);

// As the texture's filtered between a point all of a mouth (-1) and one never seen beside it, as the middle row's
//  middle is, written as never seen though it's in a mouth: never seen from as near the seen point as a sixtieth of
//  the way, so the sea isn't drawn there, where 1 against -1 would be seen half way. As it's read, over 0.01 is never
//  seen.
{
  const data = water.texture().image.data as Uint16Array,
    stored = DataUtils.fromHalfFloat(data[(3 * 16 + 5) * 4 + 1]!),
    between = (share: number) => -1 * (1 - share) + stored * share;

  expect(
    'filtered between a point all of a mouth and one never seen beside it, it’s never seen from a sixtieth of the way from the seen point',
    [stored, between(1 / 60) > 0.01, between(0.5) > 0.01, between(0.01) < 0],
    [UNSEEN, true, true, true]
  );
}

// Its middle on a square never seen again, and none of it in a river.
water.setChunk(chunk(2, 1, (a, b) => -0.15 + a * 0.1 + b * 0.05));

expect(
  'the sea’s foam along the shore is gone from across a river’s mouth, as much as it’s the mouth’s, in the shader as here',
  [
    shoreFoam(0.0004, 0.02, 0, 0) === shoreFoam(0.0004, 0.02),
    shoreFoam(0.0004, 0.02, 0, 0.5) === shoreFoam(0.0004, 0.02) / 2,
    shoreFoam(0.0004, 0.02, 0, 1),
    shoreFoam(0.0004, 0.02, 1, 1),
    water.mesh.material.fragmentShader.includes(
      'float mouth = clamp(-here.g, 0.0, 1.0);'
    ),
    water.mesh.material.fragmentShader.includes('lake) * (1.0 - mouth));'),
  ],
  [true, true, 0, 0, true, true]
);

expect(
  'the sea’s no clearer over a river’s water at its mouth than it ever is, so the land just under it doesn’t show between the river’s water and the sea’s, but nearly as clear as anywhere a little past its banks, in the shader as here',
  [
    shoreClear(0.0001, 0.02, 0, 0) === shoreClear(0.0001, 0.02),
    shoreClear(0.0001, 0.02) > 0.9,
    Math.round(shoreClear(0.0001, 0.02, 0, 1) * 1e6) / 1e6,
    // Half way to where the foam's all back, past the river's banks: nearly as clear as anywhere.
    shoreClear(0.0001, 0.02, 0, 0.5) < shoreClear(0.0001, 0.02) &&
      shoreClear(0.0001, 0.02, 0, 0.5) > shoreClear(0.0001, 0.02) - 0.01,
    Math.round(shoreClear(1, 0.02, 0, 1) * 1e6) / 1e6,
    water.mesh.material.fragmentShader.includes(
      `depth) * 0.94, 0.94, pow(mouth, ${SHORE.mouthOpaque}.0))));`
    ),
  ],
  [true, true, 0.06, true, 0.06, true]
);

// Over the right edge and the bottom: only the points on the ground are written.
water.setChunk(chunk(7.5, 3.5, () => 0.25));
// Over the right edge in the middle rows: the points past it aren't written into the next row's start.
water.setChunk(chunk(7.5, 1.5, () => 0.35));

expect(
  'points past the ground’s edges are left out, and none wraps into the next row',
  [
    near(water.height(15, 7), 0.25),
    water.height(14, 7),
    water.height(15, 6),
    near(water.height(15, 4), 0.35),
    water.height(0, 4),
    water.height(1, 5),
  ],
  [true, 0, 0, true, 0, 0]
);

water.follow(10, 20, 300, new Vector3(3, 4, 0));

expect(
  'it follows the camera, as wide as it sees, flat on the ground',
  [
    water.mesh.position.toArray(),
    water.mesh.scale.toArray(),
    Math.round(water.mesh.rotation.x * 1000),
    water.mesh.material.uniforms['sunDirection']!.value.toArray().map(
      (value: number) => Math.round(value * 1000) / 1000
    ),
  ],
  [[10, 0, 20], [300, 300, 1], Math.round((-Math.PI / 2) * 1000), [0.6, 0.8, 0]]
);

// The poles: how far down the ground runs (8 rows half a unit apart), and whether it wraps there.
const wrapping = new Water({ ...ground, wrapsV: true }, new Color('#9fb3c4')),
  clouds = new Clouds(water.texture(), ground),
  wrappingClouds = new Clouds(wrapping.texture(), { ...ground, wrapsV: true }),
  uniformsOf = (material: { uniforms: { [name: string]: { value: any } } }) => [
    material.uniforms['extentV']?.value ?? material.uniforms['extent']?.value.y,
    material.uniforms['wrapsV']!.value,
  ],
  // Past the poles of a world that doesn't wrap over them, the sea is left out but for the strip under the cloud's
  //  edge there (`PAST_EDGE`); and the cloud is whole (#2483), where the line of sight through it comes down to the
  //  ground, with nothing of it left out for being past them.
  seaStopsPastThePoles = (shader: string): boolean =>
    shader.includes(`if (pastEdges(vWorld.xz) > ${PAST_EDGE}) {\n    discard;`),
  cloudShader = clouds.mesh.material.fragmentShader,
  seaShader = water.mesh.material.fragmentShader,
  // The cloud over country all seen, `inside` a pole of a world that doesn't wrap over it (less than none is past
  //  it), as the cloud's shader works it out: its bank beginning at `begins` and its billows at `puff`.
  smooth = (from: number, to: number, value: number): number => {
    const share = Math.min(1, Math.max(0, (value - from) / (to - from)));

    return share * share * (3 - 2 * share);
  },
  cloudInside = (inside: number, begins: number, puff: number): number => {
    const unseenAt = (at: number): number =>
      smooth(0, CLOUD_PAST.feather, -at - begins);
    let unseen = unseenAt(inside) * 0.12;

    for (let i = 0; i < 8; i++) {
      const angle = (i + 0.25) * 0.7853982,
        [across, down] = [
          Math.cos(angle) * CLOUD_EDGE.reach,
          Math.sin(angle) * CLOUD_EDGE.reach,
        ];

      unseen +=
        (unseenAt(inside + down) + unseenAt(inside + (across + down) * 0.36)) *
        0.055;
    }

    return smooth(
      CLOUD_EDGE.none,
      CLOUD_EDGE.whole,
      unseen +
        (puff - 0.5) *
          CLOUD_EDGE.billows *
          smooth(0, 0.2, unseen) *
          (1 - smooth(0.75, 0.95, unseen))
    );
  },
  banks = [
    CLOUD_PAST.from,
    (CLOUD_PAST.from + CLOUD_PAST.to) / 2,
    CLOUD_PAST.to,
  ],
  puffs = [0.3, 0.5, 0.7],
  everyCloud = (inside: number): number[] =>
    banks.flatMap((begins) =>
      puffs.map((puff) => cloudInside(inside, begins, puff))
    ),
  // How far past the pole the cloud is whole, however it billows.
  wholeBy = 0.15,
  steps = Array.from({ length: 141 }, (_, index) => -0.4 + index * 0.01);

expect(
  'at a pole the cloud is a bank that hangs over the edge of the world: most of it over the pole itself, where the land ends, and whole a little past it; gone by where a unit stands on the pole’s own row; and thickening smoothly between, with no line along the pole, however it billows',
  [
    Math.min(...everyCloud(0)) > 0.6,
    Math.min(...everyCloud(-wholeBy)),
    Math.max(...everyCloud(0.5)) < 0.1,
    Math.max(...everyCloud(0.65)),
    // No more than a tenth more cloud from one hundredth of a tile to the next, the pole's own among them; and never
    //  less of it nearer the pole.
    banks.every((begins) =>
      puffs.every((puff) =>
        steps.every((inside) => {
          const nearer = cloudInside(inside - 0.01, begins, puff),
            further = cloudInside(inside, begins, puff);

          return nearer >= further && nearer - further < 0.1;
        })
      )
    ),
    // Its bank begins short of the pole, and nearer the pole's own row's middle at the most than at the least.
    CLOUD_PAST.from < CLOUD_PAST.to && CLOUD_PAST.to + CLOUD_PAST.feather <= 0,
  ],
  [true, 1, true, 0, true, true]
);

expect(
  'the sea and the cloud know how far the ground runs down and whether it wraps there; where it doesn’t, the sea runs on past it only under the cloud’s edge, and the cloud carries on, whole',
  [
    uniformsOf(water.mesh.material),
    uniformsOf(wrapping.mesh.material),
    uniformsOf(clouds.mesh.material),
    uniformsOf(wrappingClouds.mesh.material),
    seaStopsPastThePoles(water.mesh.material.fragmentShader),
    // All cloud past a pole, coming on from the pole's own row's over a feather that begins short of the pole, in and
    //  out as the cloud billows, so there's no line along it.
    cloudShader.includes(
      `smoothstep(0.0, ${CLOUD_PAST.feather}, pastEdges(point) - begins)`
    ) &&
      /float begins = mix\(-0\.45, -0\.15, clamp\(billow \* 1\.8 - 0\.4, 0\.0, 1\.0\)\)/.test(
        cloudShader
      ) &&
      /texture2D\(ground, heldIn\(uv\)\)\.b,\s*1\.0,/.test(cloudShader) &&
      // And its billows not taken round the way the world doesn't wrap, so past one edge they aren't the far edge's.
      cloudShader.includes(
        'first = vec2(wrapsU ? round.x : corner.x, wrapsV ? round.y : corner.y)'
      ),
    // Read where the line of sight comes down, at the point and on the rings round it, so it thins out over the tiles
    //  seen inside the edge as it does over those beside country never seen.
    cloudShader.includes('unseen = unseenAt(point, begins) * 0.12;') &&
      cloudShader.includes('unseenAt(point + way, begins)'),
    // Nothing left out but where there's no cloud at all.
    cloudShader.match(/discard;/g)?.length,
    /if \(alpha <= 0\.0\) \{\s*discard;/.test(cloudShader),
    // Past a pole the world isn't drawn past, the sea reads open sea, shelving to it from the pole's own row (not the
    //  far pole's, which the texture of a world that wraps over them would give there), so there's sea under the
    //  cloud's edge past a pole's land too: at its own point and those beside it.
    /vec4 groundAt\(vec2 uv\) \{\s*if \(wrapsU && wrapsV\) \{\s*return texture2D\(ground, uv\);\s*\}/.test(
      seaShader
    ) &&
      seaShader.includes(
        `vec4(-${OPEN_SEA.depth}, 0.0, 1.0, 0.0),\n    smoothstep(0.0, ${OPEN_SEA.shelf}, pastEdges((uv * size - 0.5) * cell))`
      ) &&
      seaShader.includes('texture2D(ground, heldIn(uv)),') &&
      seaShader.match(/texture2D\(ground/g)?.length === 2 &&
      seaShader.match(/groundAt\(uv/g)?.length === 5,
    // The sea's strip runs on past where the cloud's whole, so the sea never ends where the cloud's thin.
    PAST_EDGE > wholeBy + CLOUD_EDGE.reach,
  ],
  [
    [4, false],
    [4, true],
    [4, false],
    [4, true],
    true,
    true,
    true,
    1,
    true,
    true,
    true,
  ]
);

// A world that doesn't go round east to west either (#2451): the sea and the cloud know it, the land's points aren't
//  read round the world across, and how far past an edge a point is counts the sides as it does the poles.
const edged = new Water({ ...ground, wrapsU: false }, new Color('#9fb3c4')),
  edgedClouds = new Clouds(edged.texture(), { ...ground, wrapsU: false }),
  // As the shaders work out how far past an edge of a world 8 across and 4 down a point is (`pastEdges`).
  pastEdges = (
    [u, v]: [number, number],
    wrapsU: boolean,
    wrapsV: boolean
  ): number => {
    const across = wrapsU ? -1000 : Math.max(-u, u - 8) + EDGE_CORNER,
      down = wrapsV ? -1000 : Math.max(-v, v - 4) + EDGE_CORNER;

    return (
      Math.hypot(Math.max(across, 0), Math.max(down, 0)) +
      Math.min(Math.max(across, down), 0) -
      EDGE_CORNER
    );
  },
  toMillionths = (value: number): number => Math.round(value * 1e6) / 1e6;

expect(
  'the sea and the cloud know whether the world goes round east to west: where it doesn’t, the land’s points are held at its sides too, and a point is as far past the world as past its nearest edge, round a corner where two meet',
  [
    [water, edged, clouds, edgedClouds].map(
      ({ mesh }) => mesh.material.uniforms['wrapsU']!.value
    ),
    [water.texture().wrapS, edged.texture().wrapS],
    [seaShader, cloudShader].map(
      (shader) =>
        shader.includes(
          `vec2 past = max(-point, point - extent) + ${EDGE_CORNER};`
        ) &&
        /if \(wrapsU\) \{\s*past\.x = -1000\.0;\s*\}\s*if \(wrapsV\) \{\s*past\.y = -1000\.0;\s*\}/.test(
          shader
        ) &&
        shader.includes(
          `return length(max(past, 0.0)) + min(max(past.x, past.y), 0.0) - ${EDGE_CORNER};`
        ) &&
        shader.includes(
          'return vec2(wrapsU ? uv.x : held.x, wrapsV ? uv.y : held.y);'
        )
    ),
    // Past a pole alone, as it was: by how far past the pole, wherever across; and inside, by how far short.
    [
      pastEdges([-3, -0.25], true, false),
      pastEdges([100, 4.5], true, false),
      pastEdges([3, 1], true, false),
    ].map(toMillionths),
    // Past a side, the same; inside both, by how far short of the nearer; and going round wholly, never.
    [
      pastEdges([-0.25, 2], false, true),
      pastEdges([8.5, 2], false, false),
      pastEdges([0.2, 2], false, false),
      pastEdges([-3, -3], true, true) < -100,
    ].map((value) => (typeof value === 'number' ? toMillionths(value) : value)),
    // Round a corner, as far past the world as past a quarter circle `EDGE_CORNER` in from both edges: further than
    //  past either edge alone, so the cloud's bank and the sea under it go round the corner, not square to it.
    toMillionths(pastEdges([-0.3, -0.3], false, false)) ===
      toMillionths(
        Math.hypot(0.3 + EDGE_CORNER, 0.3 + EDGE_CORNER) - EDGE_CORNER
      ) &&
      pastEdges([-0.3, -0.3], false, false) > 0.3 &&
      // No nearer the middle of the corner's own tile than of any other at an edge, where a unit stands.
      pastEdges([0.5, 0.5], false, false) === -0.5,
  ],
  [
    [true, false, true, false],
    [RepeatWrapping, ClampToEdgeWrapping],
    [true, true],
    [0.25, 0.5, -1],
    [0.25, 0.5, -0.2, true],
    true,
  ]
);

edged.dispose();
edgedClouds.dispose();

// The cloud lies under the camera as far as it sees, not only over the world: at an edge of a world 60 down that
//  doesn't wrap there, with the camera as far past it as it goes (`settled`), every part of the screen that looks down
//  on ground within its sight is over the cloud's plane, past the edge too.
const edgeCover = [-500, 500].flatMap((v) =>
  [0, 0.7, 2.1, 3.9].flatMap((yaw) =>
    [PITCH_MIN, 0.96, PITCH_MAX].flatMap((pitch) =>
      [4, 24, 90].map((distance) => {
        const orbit = settled(
            { focus: [12.5, v], yaw, pitch, distance },
            { u: 80, v: null },
            { u: 80, v: 60 },
            16 / 9
          ),
          { far } = sightFor(distance, { u: 80, v: null });

        clouds.follow(orbit.focus[0], orbit.focus[1], far * 2.2);

        const { position, scale } = clouds.mesh,
          seen = Array.from({ length: 21 * 21 }, (_, n) =>
            groundAt(
              orbit,
              0,
              [(n % 21) / 10 - 1, Math.floor(n / 21) / 10 - 1],
              16 / 9,
              CLOUD_HEIGHT
            )
          ).filter(
            (point): point is [number, number] =>
              point !== null &&
              Math.hypot(
                point[0] - orbit.focus[0],
                point[1] - orbit.focus[1]
              ) <= far
          ),
          past = seen.filter(([, down]) => down < 0 || down > 60);

        return {
          // Some of what it sees is past the edge, and all of that under the cloud's plane, at the cloud's height.
          past: past.length > 0,
          covered: past.every(
            ([across, down]) =>
              Math.abs(across - position.x) <= scale.x / 2 &&
              Math.abs(down - position.z) <= scale.y / 2
          ),
          height: position.y,
        };
      })
    )
  )
);

expect(
  'at either edge of a world that does not wrap there, whatever of the screen is past the edge is over the cloud’s plane, however the camera is turned, tilted and drawn back',
  [
    edgeCover.length,
    edgeCover.filter(({ past }) => !past).length,
    edgeCover.filter(({ covered }) => !covered).length,
    edgeCover.filter(({ height }) => height !== CLOUD_HEIGHT).length,
  ],
  [72, 0, 0, 0]
);

// Stopped at the poles, a world that wraps over them draws neither past them; one that doesn't, never does.
const stops = [wrapping, wrappingClouds, water].map((each) => {
  each.pastThePoles(false);

  const stopped = each.mesh.material.uniforms['wrapsV']!.value;

  each.pastThePoles(true);

  return [stopped, each.mesh.material.uniforms['wrapsV']!.value];
});

expect(
  'stopped at the poles, the sea and the cloud of a world that wraps over them stop there too; free again, they go on',
  stops,
  [
    [false, true],
    [false, true],
    [false, false],
  ]
);

// A square seen (§4.5): where its chunk was laid while it was never seen, its water's there at once and its cloud
//  clears over the time given, from the first time it's cleared; where a chunk's laid over it for the first time, seen,
//  it has no cloud at all; with no time to clear over (reduced motion), at once.
const clearing = new Water(ground, new Color('#9fb3c4')),
  // A chunk at (`u`, `v`) under the sea, each point never seen as `unseen` says.
  laidAt = (u: number, v: number, unseen: number): ChunkMesh => ({
    ...chunk(u, v, () => -0.1),
    unseen: new Float32Array(9).fill(unseen),
  }),
  round = (n: number): number => Math.round(n * 100) / 100;

clearing.setChunk(laidAt(0, 0, 1));

const neverSeen = [clearing.unseen(1, 1), clearing.cloud(1, 1)];

clearing.setChunk(laidAt(0, 0, 0));

const seenNow = [clearing.unseen(1, 1), clearing.cloud(1, 1)],
  begun = [clearing.clear(10, 0.5), clearing.cloud(1, 1)],
  halfway = [clearing.clear(10.25, 0.5), round(clearing.cloud(1, 1))],
  cleared = [
    clearing.clear(10.5, 0.5),
    clearing.cloud(1, 1),
    clearing.clear(11, 0.5),
  ];

expect(
  'a square seen once its chunk’s been laid has its water at once, and its cloud clears over the time given, from when it’s first cleared',
  [neverSeen, seenNow, begun, halfway, cleared],
  [
    [true, 1],
    [false, 1],
    [true, 1],
    [true, 0.5],
    [false, 0, false],
  ]
);

// Its corner at column 4: laid for the first time, seen.
clearing.setChunk(laidAt(2, 0, 0));

const firstLaid = [clearing.cloud(5, 1), clearing.clear(12, 0.5)];

// Row 4.
clearing.setChunk(laidAt(0, 2, 1));
clearing.setChunk(laidAt(0, 2, 0));

const atOnce = [clearing.clear(13, 0), clearing.cloud(1, 5)];

// Column 8: seen, then laid again never seen before it's cleared (as a chunk laid again says it), which stops it.
clearing.setChunk(laidAt(4, 0, 1));
clearing.setChunk(laidAt(4, 0, 0));
clearing.setChunk(laidAt(4, 0, 1));

const stopped = [clearing.cloud(9, 1), clearing.clear(14, 0.5)];

// Row 4, column 4: halfway cleared when it's laid again, seen, as the land changes: it carries on from where it was.
clearing.setChunk(laidAt(2, 2, 1));
clearing.setChunk(laidAt(2, 2, 0));
clearing.clear(20, 0.5);
clearing.clear(20.25, 0.5);
clearing.setChunk(laidAt(2, 2, 0));

const carriedOn = [
  round(clearing.cloud(5, 5)),
  clearing.clear(20.5, 0.5),
  clearing.cloud(5, 5),
];

expect(
  'a chunk laid for the first time over a square seen has no cloud there; with no time to clear over, it clears at once; laid again never seen, it stops clearing; laid again seen, it carries on',
  [firstLaid, atOnce, stopped, carriedOn],
  [
    [0, false],
    [false, 0],
    [1, false],
    [0.5, false, 0],
  ]
);

// What's sent: the whole texture once a chunk's laid; once it has been (as the renderer says), only the points that
//  are clearing, each its four channels. Column 12, rows 0 to 2.
const texture = clearing.texture();

clearing.setChunk(laidAt(6, 0, 1));
clearing.setChunk(laidAt(6, 0, 0));
clearing.clear(30, 0.5);

const whole = texture.updateRanges.length;

texture.onUpdate?.(texture);
clearing.clear(30.25, 0.5);

const points = texture.updateRanges.map(({ start, count }) => [
  (start / 4) % ground.columns,
  Math.floor(start / 4 / ground.columns),
  count,
]);

// Not sent before the next (the context lost meanwhile, and made again empty): the whole is sent instead.
clearing.clear(30.3, 0.5);

const neverSent = texture.updateRanges.length;

texture.onUpdate?.(texture);
clearing.clear(30.35, 0.5);

const sentAgain = texture.updateRanges.length;

// More than `WHOLE_FROM` points clearing at once, on a bigger ground: the whole is sent.
const across = Math.ceil(Math.sqrt(WHOLE_FROM + 1)),
  wide = { ...ground, columns: across, rows: across },
  much = new Water(wide, new Color('#9fb3c4')),
  muchTexture = much.texture(),
  everywhere = (unseen: number): ChunkMesh => {
    const positions = new Float32Array(across * across * 3);

    for (let b = 0; b < across; b++) {
      for (let a = 0; a < across; a++) {
        positions.set([a * 0.5, -0.1, b * 0.5], (b * across + a) * 3);
      }
    }

    return {
      ...chunk(0, 0, () => 0),
      positions,
      unseen: new Float32Array(across * across).fill(unseen),
    };
  };

much.setChunk(everywhere(1));
much.setChunk(everywhere(0));
muchTexture.onUpdate?.(muchTexture);
much.clear(40, 0.5);

const muchSent = [muchTexture.updateRanges.length, much.cloud(1, 1)];

much.dispose();

expect(
  'the whole texture is sent once a chunk’s laid; after that, only each point clearing, its four channels, unless what was asked last time was never sent, or more than WHOLE_FROM are clearing',
  [whole, points, neverSent, sentAgain, muchSent],
  [
    0,
    [0, 1, 2].flatMap((row) => [12, 13, 14].map((column) => [column, row, 4])),
    0,
    9,
    [0, 1],
  ]
);
expect(
  'the cloud reads how much cloud’s over each point as it clears; the sea’s drawn under it, too, so it shows through the cloud’s soft edge',
  [
    /vec2 uv = \(point \/ cell \+ 0\.5\) \/ size;\s*if \(wrapsU && wrapsV\) \{\s*return texture2D\(ground, uv\)\.b;/.test(
      clouds.mesh.material.fragmentShader
    ),
    /here\.g >/.test(water.mesh.material.fragmentShader),
  ],
  [true, false]
);

[wrapping, clouds, wrappingClouds, clearing].forEach((each) => each.dispose());
water.dispose();

// The sea's edge as it's drawn (#1508): its shader goes by about how far from the shore each point is, depth over the
//  slope it reads a point either side, as `fromShore`, `shoreFoam` and `shoreClear` do, with the same numbers, so
//  what's drawn is what's tested.
{
  const shader = new Water(ground, new Color('#9fb3c4')).mesh.material
    .fragmentShader;

  expect(
    'the sea is foamy, and clear, by about how far from the shore it is, as its tested copies are, with their numbers',
    [
      shader.includes(`float fromShore = depth / max(${SHORE.level}, falls);`),
      shader.includes(
        `smoothstep(${SHORE.foamNear}, ${SHORE.foamFar}, fromShore / breathing)) * mix(${SHORE.foamShare}, ${LAKE.foamShare}, lake)`
      ),
      // A lake's shore foam doesn't reach out and back, as it has no surf.
      shader.includes(
        `float breathing = 1.0 + ${SURF.run} * (1.0 - nearLake) * (0.5 - 0.5 * cos(cycle * 6.2831853));`
      ),
      // No surf where a lake's water is here or a point away, as at a swamp's pool, only a few points across.
      shader.includes(
        `nearLake = smoothstep(${SURF.lakeNear[0]}, ${SURF.lakeNear[1]}, max(here.a, max(max(west.a, east.a), max(north.a, south.a))));`
      ) && shader.includes('kept = (1.0 - nearLake) * (1.0 - mouth)'),
      shader.includes(
        `smoothstep(0.0, mix(${SHORE.clearTo}, ${LAKE.clearTo}, lake), fromShore) * smoothstep(0.0, ${SHORE.clearUnder}, depth) * 0.94`
      ) && shader.includes('vec4(colour, max(foamed, mix('),
      shader.includes('west = groundAt(uv - vec2(texel.x, 0.0))') &&
        shader.includes(
          'float falls = length(vec2(west.r - east.r, north.r - south.r) / (2.0 * cell));'
        ),
    ],
    [true, true, true, true, true, true]
  );
}

// The sea moving (#1365): its waves fit the world, so they meet themselves where it wraps; they and the surf move with
//  the clock, and stay still where less motion's asked for; the swell's only where it's deep, a lake has less chop
//  and no surf, and a river's mouth neither; and the shader draws what's tested.
{
  const period = { u: 40, v: 25 },
    vectors = waveVectors(period),
    whole = (value: number) => Math.abs(value - Math.round(value)) < 1e-9;

  expect(
    'each wave fits a whole number of times across and down a world that wraps both ways',
    vectors.map(([u, v]) => [
      whole((u * period.u) / (Math.PI * 2)),
      whole((v * period.v) / (Math.PI * 2)),
    ]),
    vectors.map(() => [true, true])
  );
  expect(
    'and runs about as long as it says, about the way the wind blows',
    vectors.map(([u, v], index) => {
      const { length } = SEA_WAVES.waves[index]!;

      return Math.abs((Math.PI * 2) / Math.hypot(u, v) - length) < length * 0.1;
    }),
    vectors.map(() => true)
  );

  const downless = waveVectors({ u: 40, v: null }),
    slopes = (u: number, v: number) =>
      seaSlope(u, v, vectors, seaPhases(3.3, true).waves, 1, 1).map((value) =>
        value.toFixed(9)
      );

  expect(
    "down a world that doesn't wrap down, a wave runs the way it says",
    downless.map(([, v], index) => {
      const { length, turn } = SEA_WAVES.waves[index]!;

      return (
        Math.abs(v - (Math.sin(0.35 + turn) * Math.PI * 2) / length) < 1e-9
      );
    }),
    downless.map(() => true)
  );
  expect(
    'the sea slopes the same at every copy of the world',
    [slopes(1.3, 2.7), slopes(1.3 + 40, 2.7 - 25), slopes(1.3 - 80, 2.7 + 50)],
    [slopes(1.3, 2.7), slopes(1.3, 2.7), slopes(1.3, 2.7)]
  );

  const moving = seaPhases(3.3, true),
    later = seaPhases(4.1, true),
    still = seaPhases(3.3, false);

  expect(
    "its waves and surf move on with the clock, and are still where less motion's asked for",
    [
      moving.waves.every((phase, index) => phase !== later.waves[index]),
      moving.surf !== later.surf,
      still,
    ],
    [true, true, { waves: SEA_WAVES.waves.map(() => 0), surf: 0 }]
  );
  expect(
    'a wave and the surf come round again as they started, a pass on',
    [
      seaPhases(SEA_WAVES.waves[0]!.period * 2, true).waves[0]!.toFixed(9),
      seaPhases(SURF.period * 3, true).surf.toFixed(9),
    ],
    [(0).toFixed(9), (0).toFixed(9)]
  );

  const swellOnly = (u: number, v: number) =>
      seaSlope(u, v, vectors, moving.waves, 1, 0),
    chopOnly = (u: number, v: number) =>
      seaSlope(u, v, vectors, moving.waves, 0, 1),
    steepest = Math.max(
      ...Array.from({ length: 200 }, (_, at) =>
        Math.hypot(
          ...seaSlope(at * 0.137, at * 0.091, vectors, moving.waves, 1, 1)
        )
      )
    );

  expect(
    "none of it slopes with neither swell nor chop, as across a river's mouth; either alone, it does",
    [
      seaSlope(1.3, 2.7, vectors, moving.waves, 0, 0),
      Math.hypot(...swellOnly(1.3, 2.7)) > 0,
      Math.hypot(...chopOnly(1.3, 2.7)) > 0,
    ],
    [[0, 0], true, true]
  );
  expect(
    'somewhere, its waves together slope well over half as much as all of them at their steepest',
    [
      steepest >
        SEA_WAVES.waves.reduce((sum, { slope }) => sum + slope, 0) * 0.55,
    ],
    [true]
  );

  // Through a wave's pass: coming in, where its crest is, and washing back out.
  const crestAt = (t: number) =>
      SURF.reach * (1 - t / SURF.arrive) ** SURF.slowing,
    far = 0.3 * SURF.arrive,
    near = 0.97 * SURF.arrive,
    washing = SURF.arrive + 0.15 * (1 - SURF.arrive),
    late = SURF.arrive + 0.9 * (1 - SURF.arrive);

  expect(
    'a wave comes in as a low ridge, slowing as it comes, and breaks white near the shore; then its foam washes back out, spreading, breaking up and fading',
    [
      // Out at sea, a ridge, not yet foam.
      surfAt(crestAt(far), far, 1).foam < 0.01,
      surfAt(crestAt(far), far, 1).swell > SURF.swell * 0.5,
      // Slowing: it comes less far in the last tenth of the way than the first.
      crestAt(0.9 * SURF.arrive) - crestAt(SURF.arrive) <
        crestAt(0) - crestAt(0.1 * SURF.arrive),
      // Near the shore, breaking: foam at its crest, little ahead of it, more trailing behind it.
      surfAt(crestAt(near), near, 1).foam > SURF.share * 0.8,
      surfAt(crestAt(near) - SURF.ahead * 3, near, 1).foam < 0.01,
      surfAt(crestAt(near) + SURF.ahead * 3, near, 1).foam > 0.1,
      // Washing out: foam near the shore, none well past its edge; less of it later, and more broken up.
      surfAt(0.01, washing, 1).foam > 0.2,
      surfAt(SURF.wash + SURF.blur * 3, washing, 1).foam < 0.001,
      surfAt(0.01, late, 1).foam < surfAt(0.01, washing, 1).foam,
      surfAt(0.01, late, 0.6).foam < surfAt(0.01, washing, 0.6).foam,
    ],
    [true, true, true, true, true, true, true, true, true, true]
  );
  expect(
    'no gap as a wave turns to wash back out, nor a ridge appearing at once as the next comes in: each as it was a moment before',
    [0, 0.01, 0.03, 0.06, 0.1].every((fromShore) =>
      [0.2, 0.3, 0.5].every(
        (fine) =>
          Math.abs(
            surfAt(fromShore, SURF.arrive - 1e-6, fine).foam -
              surfAt(fromShore, SURF.arrive + 1e-6, fine).foam
          ) < 0.01
      )
    ) &&
      [0.25, 0.3].every(
        (fromShore) =>
          Math.abs(
            surfAt(fromShore, 1 - 1e-6, 1).swell -
              surfAt(fromShore, 1e-6, 1).swell
          ) < 0.01
      ),
    true
  );
  expect(
    "none on a lake or across a river's mouth, nor where its fine noise breaks it",
    [
      surfAt(crestAt(near), near, 1, 1),
      surfAt(crestAt(near), near, 1, 0, 1),
      surfAt(crestAt(near), near, 0).foam,
    ],
    [{ foam: 0, swell: 0 }, { foam: 0, swell: 0 }, 0]
  );

  const sea = new Water(ground, new Color('#9fb3c4')),
    { uniforms, fragmentShader } = sea.mesh.material;

  sea.move(3.3, true);

  const asMoving = [
    (uniforms['seaPhases']!.value as number[]).slice(),
    uniforms['surfPhase']!.value,
  ];

  sea.move(3.3, false);

  expect(
    'the sea moves its waves and surf as the clock says, and stills them',
    [
      asMoving,
      [
        (uniforms['seaPhases']!.value as number[]).slice(),
        uniforms['surfPhase']!.value,
      ],
      (uniforms['seaWaves']!.value as { x: number; y: number }[]).map(
        ({ x, y }) => [x, y]
      ),
    ],
    [
      [moving.waves, moving.surf],
      [still.waves, 0],
      waveVectors({ u: 8, v: null }),
    ]
  );
  expect(
    'its shader slopes the sea with each wave, the swell by how deep it is, and draws the surf as tested',
    [
      SEA_WAVES.waves.every(({ slope }, index) =>
        fragmentShader.includes(
          `cos(dot(seaWaves[${index}], vWorld.xz) - seaPhases[${index}] * 6.2831853) *\n      ${slope} * ${
            index < SEA_WAVES.swells ? 'swell' : 'chop'
          } * unresolved(fwidth(dot(seaWaves[${index}], vWorld.xz)) / 6.2831853);`
        )
      ),
      fragmentShader.includes(
        `float swell = smoothstep(0.0, ${SEA_WAVES.swellDeep}, depth) * (1.0 - lake) * (1.0 - mouth)`
      ),
      fragmentShader.includes(
        `chop = mix(1.0, ${SEA_WAVES.lakeShare}, lake) * (1.0 - mouth)`
      ),
      // Each stretch of the shore its own moment; then as tested, coming in and washing out.
      fragmentShader.includes(
        `float cycle = fract(surfPhase + surfNoise(vWorld.xz, 1.0) * ${SURF.stagger})`
      ) &&
        fragmentShader.includes(
          `float crest = ${SURF.reach} * pow(1.0 - cycle / ${SURF.arrive}, ${SURF.slowing})`
        ) &&
        fragmentShader.includes(
          `surfFoam = ridge * pow(breaking, 1.5) * smoothstep(0.15, 0.45, fine);`
        ) &&
        fragmentShader.includes(`edge = ${SURF.wash} * sqrt(out_)`) &&
        fragmentShader.includes('past = max(0.0, fromShore - edge) / blur;') &&
        fragmentShader.includes(
          `blur = mix(${SURF.behind[1]}, ${SURF.blur}, out_)`
        ) &&
        fragmentShader.includes(`smoothstep(0.0, ${SURF.rises}, cycle)`) &&
        fragmentShader.includes(
          'smoothstep(0.15 + holes, 0.45 + holes, fine);'
        ) &&
        fragmentShader.includes(
          'float foamed = surfFoam * ' + SURF.share + ' * kept * unresolved('
        ),
    ],
    [true, true, true, true]
  );
  sea.dispose();
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL water: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS water (${checks} checks)\n`);
