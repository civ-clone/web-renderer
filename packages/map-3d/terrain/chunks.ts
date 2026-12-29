// The land's mesh (docs/3d-renderer.md §4.2): the ground cut into chunks about 16 squares across, each a regular grid of
//  points about 8 to a square, with a height, a normal and a colour at each. The mesh doesn't follow squares' edges, so
//  one builder serves every grid. Pure: the stage turns each chunk into three.js geometry.
//
// Chunks' borders are exact: the chunks divide the world's period, and every point is placed by its index on the whole
//  ground, so a point two chunks share is the same point, with the same height. Normals come from the height function
//  either side of each point, not from a chunk's own triangles, so the light has no seam along chunks' borders either.
//  The ground's axes are three.js's: `u` east is `x`, height is `y`, and `v` south is `z`.

import { GroundLayout } from '../layouts/GroundLayout';
import { ReliefMap } from './relief';
import { PlacedCourse } from './rivers';
import { RibbonMesh, WATER_REACH, ribbonOf, waterOf } from './ribbons';
import { cellHeight, splitsDown } from './cells';

export { SPLIT_NEAR_WATER, cellHeight, splitsDown } from './cells';

/** How the ground is cut into chunks, and how finely each is sampled. */
export type ChunkGrid = {
  // How many chunks across and down.
  chunksU: number;
  chunksV: number;
  // How many steps between points each chunk has across and down, and how far apart they are.
  stepsU: number;
  stepsV: number;
  spacingU: number;
  spacingV: number;
  // Whether the world wraps down, over its poles, and across, as it does unless it's said not to.
  wrapsV?: boolean;
  wrapsU?: boolean;
};

/** A chunk's points, as three.js takes them, relative to the chunk's corner at (`u`, `v`). */
export type ChunkMesh = {
  u: number;
  v: number;
  positions: Float32Array;
  normals: Float32Array;
  colours: Float32Array;
  // How much of each surface (`SURFACES`) the ground is at each point, from 0 to 255: the first four, then the last.
  surfacesA: Uint8Array;
  surfacesB: Uint8Array;
  // How much of what the ground's blended from is water squares at each point, from 0 to 255 (`GroundSample#shore`).
  shore: Uint8Array;
  // How much of that water is a lake's at each point, from 0 to 255 (`GroundSample#lake`), for the sea's surface.
  lake: Uint8Array;
  // How much of a river's mouth each point is, from 0 to 255 (`WaterAt#mouth`), for the sea's surface: where a river
  //  runs into the sea or a lake, there's no foam across its mouth, coming back past its banks.
  mouth: Uint8Array;
  // 1 at each point on a square never seen, and 0 elsewhere, for the cloud over them, and the grid's lines not on them.
  unseen: Float32Array;
  indices: Uint32Array;
  // Whether it's flat and the same at every point, with no river's water, as land never seen far from any that has been
  //  is: drawn as a fan (`flatIndices`), and with nothing to shade, left out of the sun's shadows.
  flat: boolean;
  // Its triangles drawn from far off (`coarseIndices`), every `COARSE_STRIDE`th point each way, and how far across the
  //  widest of their cells is, in world units; or none, flat.
  coarse: { indices: Uint32Array; cell: number } | null;
  // The water of the rivers whose courses start in the chunk, relative to its corner, as the land's points are, and how
  //  white it is at each point (`foamAt`); or none.
  river: {
    positions: Float32Array;
    indices: Uint32Array;
    foam: Float32Array;
    deep: Float32Array;
    toSea: Float32Array;
    // How high the land under each point is (`RibbonMesh#land`).
    land: Float32Array;
    // Which way it flows at each point, two numbers each (`RibbonMesh#flow`).
    flow: Float32Array;
  } | null;
};

/**
 * The chunks of a world's ground: as many whole chunks as fit its period across, and down where it wraps, or else its
 *  rows' extent, each about `size` across, sampled about `perUnit` times a world unit.
 */
export const chunkGrid = (
  layout: GroundLayout,
  rows: number,
  { size = 16, perUnit = 8 }: { size?: number; perUnit?: number } = {}
): ChunkGrid => {
  const { u: round, v: down } = layout.period(),
    // A world that doesn't go round: across to the far side of its last column, and down to its last row's bottom.
    across = round ?? layout.extent().u,
    extentV =
      down ??
      Math.max(
        ...layout.outline(0, rows - 1).map(([, v]) => v),
        ...layout.outline(1, rows - 1).map(([, v]) => v)
      ),
    chunksU = Math.max(1, Math.round(across / size)),
    chunksV = Math.max(1, Math.round(extentV / size)),
    stepsU = Math.max(2, Math.round((across / chunksU) * perUnit)),
    stepsV = Math.max(2, Math.round((extentV / chunksV) * perUnit));

  return {
    chunksU,
    chunksV,
    stepsU,
    stepsV,
    spacingU: across / chunksU / stepsU,
    spacingV: extentV / chunksV / stepsV,
    wrapsV: down !== null,
    wrapsU: round !== null,
  };
};

/**
 * The chunk, `i` across and `j` down, that carries what starts at (`u`, `v`) on the world's first copy, such as a river's
 *  course: the one it's in, worked out the same way for every chunk, so each thing is carried by one, even on a chunk's
 *  border, where its origin and the last one's far edge, each worked out its own way, can differ by a hair.
 */
export const carriedBy = (
  grid: ChunkGrid,
  u: number,
  v: number
): [i: number, j: number] => [
  Math.max(
    0,
    Math.min(grid.chunksU - 1, Math.floor(u / (grid.stepsU * grid.spacingU)))
  ),
  Math.max(
    0,
    Math.min(grid.chunksV - 1, Math.floor(v / (grid.stepsV * grid.spacingV)))
  ),
];

/**
 * The courses within reach of the chunk whose corner is at (`originU`, `originV`), relative to it, so it lays its water
 *  as deep and as much the sea's at each point as every course reaching there makes it (`waterOf`), where courses meet:
 *  each at every copy of the world near the chunk, across where the world goes round, and down where it wraps over
 *  its poles.
 */
export const coursesNear = (
  grid: ChunkGrid,
  courses: readonly PlacedCourse[],
  originU: number,
  originV: number
): PlacedCourse[] => {
  const { chunksU, chunksV, stepsU, stepsV, spacingU, spacingV } = grid,
    periodU = chunksU * stepsU * spacingU,
    periodV = chunksV * stepsV * spacingV,
    lapsV = grid.wrapsV === true ? [-periodV, 0, periodV] : [0],
    lapsU = grid.wrapsU === false ? [0] : [-periodU, 0, periodU],
    // Its water reaches as far past the chunk, and a course reaching that far as far again.
    reach = WATER_REACH * 2;

  return courses.flatMap(({ course, u, v, flow }) =>
    lapsU.flatMap((lapU) =>
      lapsV
        .map((lapV) => ({
          course,
          flow,
          u: u + lapU - originU,
          v: v + lapV - originV,
        }))
        .filter(
          (near) =>
            near.u >= -reach &&
            near.u <= stepsU * spacingU + reach &&
            near.v >= -reach &&
            near.v <= stepsV * spacingV + reach
        )
    )
  );
};

/**
 * The triangles of a chunk that's flat and the same at every point, `stepsU` cells across and `stepsV` down: a fan from
 *  a point in its middle to each pair of points along its border, wound to face up as its cells' are. Every point on
 *  its border is still a triangle's corner, so its edge meets the next chunk's point for point, with no gaps between
 *  them. Next to a chunk drawn coarse, which has every other of those points, it still lies along the same line: a flat
 *  chunk's border is level, and the next chunk's edge is that border.
 */
export const flatIndices = (stepsU: number, stepsV: number): Uint32Array => {
  const point = (a: number, b: number): number => b * (stepsU + 1) + a,
    middle = point(Math.floor(stepsU / 2), Math.floor(stepsV / 2)),
    // Round its border the way its cells' triangles are wound: down its left, along its bottom, up its right, and back
    //  along its top.
    border = [
      ...Array.from({ length: stepsV }, (_, b) => point(0, b)),
      ...Array.from({ length: stepsU }, (_, a) => point(a, stepsV)),
      ...Array.from({ length: stepsV }, (_, b) => point(stepsU, stepsV - b)),
      ...Array.from({ length: stepsU }, (_, a) => point(stepsU - a, 0)),
    ],
    indices = new Uint32Array(border.length * 3);

  border.forEach((from, at) =>
    indices.set([middle, from, border[(at + 1) % border.length]!], at * 3)
  );

  return indices;
};

/** How many of a chunk's points each way its triangles drawn from far off span. */
export const COARSE_STRIDE = 2;

/** How many of the page's pixels a coarse cell may be across, at the most, for a chunk to be drawn with them. */
export const COARSE_PIXELS = 4.5;

/**
 * The triangles of a chunk `stepsU` cells across and `stepsV` down drawn from far off: two to every `stride` cells each
 *  way, wound as its own are, between points it already has, the last of a row or a column narrower where the steps
 *  don't divide. Every chunk drawn so at once, their edges still meet: an edge's points are the same from its corner
 *  on both sides, as every chunk has the same steps. Nothing where that would be no fewer.
 */
export const coarseIndices = (
  stepsU: number,
  stepsV: number,
  stride: number
): Uint32Array | null => {
  if (stride < 2 || (stepsU <= 1 && stepsV <= 1)) {
    return null;
  }

  const indices = new Uint32Array(
    Math.ceil(stepsU / stride) * Math.ceil(stepsV / stride) * 6
  );
  let cell = 0;

  for (let b = 0; b < stepsV; b += stride) {
    const down = Math.min(stride, stepsV - b);

    for (let a = 0; a < stepsU; a += stride) {
      const topLeft = b * (stepsU + 1) + a,
        topRight = topLeft + Math.min(stride, stepsU - a),
        bottomLeft = topLeft + down * (stepsU + 1),
        bottomRight = topRight + down * (stepsU + 1);

      indices.set(
        [topLeft, bottomLeft, topRight, topRight, bottomLeft, bottomRight],
        cell
      );
      cell += 6;
    }
  }

  return indices;
};

/**
 * Whether a chunk's coarse cells, `cell` across in world units, are small enough on the screen for it to be drawn with
 *  them: `perUnit` is the page's pixels a world unit is across where the camera looks.
 */
export const coarseSeen = (cell: number, perUnit: number): boolean =>
  cell * perUnit <= COARSE_PIXELS;

/**
 * The mesh of the chunk `i` across and `j` down, made a row of its points at a time: each `next()` reads one row of the
 *  land, which is nearly all a chunk costs, and the last makes the mesh of them, with its rivers, and returns it. So a
 *  frame can stop part-way through one (`Land#build`). The land mustn't change between them: one begun before it did
 *  is begun again.
 */
export function* chunkSteps(
  grid: ChunkGrid,
  relief: ReliefMap,
  i: number,
  j: number
): Generator<void, ChunkMesh, void> {
  const { stepsU, stepsV, spacingU, spacingV } = grid,
    firstU = i * stepsU,
    firstV = j * stepsV,
    // Every point by its index on the whole ground: the same index, the same point, in any chunk.
    at = (indexU: number, indexV: number): [number, number] => [
      indexU * spacingU,
      indexV * spacingV,
    ],
    // Heights one point further out on every side, for the normals at the chunk's border.
    across = stepsU + 3,
    heights = new Float64Array(across * (stepsV + 3)),
    points = (stepsU + 1) * (stepsV + 1),
    colours = new Float32Array(points * 3),
    surfacesA = new Uint8Array(points * 4),
    surfacesB = new Uint8Array(points * 4),
    shore = new Uint8Array(points),
    lake = new Uint8Array(points),
    unseen = new Float32Array(points);

  // Each point sampled once: its height, and its colour if it's the chunk's own.
  for (let b = -1; b <= stepsV + 1; b++) {
    for (let a = -1; a <= stepsU + 1; a++) {
      const sampled = relief.sample(...at(firstU + a, firstV + b)),
        { height, colour } = sampled;

      heights[(b + 1) * across + (a + 1)] = height;

      if (a >= 0 && a <= stepsU && b >= 0 && b <= stepsV) {
        const point = b * (stepsU + 1) + a;

        colours.set(colour, point * 3);
        sampled.surfaces.forEach((share, surface) => {
          (surface < 4 ? surfacesA : surfacesB)[point * 4 + (surface % 4)] =
            Math.round(share * 255);
        });
        shore[point] = Math.round(sampled.shore * 255);
        lake[point] = Math.round(sampled.lake * 255);
        unseen[point] = sampled.unseen ? 1 : 0;
      }
    }

    yield;
  }

  const height = (a: number, b: number): number =>
      heights[(b + 1) * across + (a + 1)] ?? 0,
    positions = new Float32Array(points * 3),
    normals = new Float32Array(points * 3),
    [originU, originV] = at(firstU, firstV);

  for (let b = 0; b <= stepsV; b++) {
    for (let a = 0; a <= stepsU; a++) {
      const point = b * (stepsU + 1) + a,
        [u, v] = at(firstU + a, firstV + b),
        slopeU = (height(a + 1, b) - height(a - 1, b)) / (2 * spacingU),
        slopeV = (height(a, b + 1) - height(a, b - 1)) / (2 * spacingV),
        length = Math.hypot(slopeU, 1, slopeV);

      positions[point * 3] = u - originU;
      positions[point * 3 + 1] = height(a, b);
      positions[point * 3 + 2] = v - originV;

      normals[point * 3] = -slopeU / length;
      normals[point * 3 + 1] = 1 / length;
      normals[point * 3 + 2] = -slopeV / length;
    }
  }

  // Two triangles a cell, wound to face up (anticlockwise seen from above, with `v` south as three.js's `z`), cut
  //  along the diagonal `splitsDown` says.
  const indices = new Uint32Array(stepsU * stepsV * 6);

  for (let b = 0; b < stepsV; b++) {
    for (let a = 0; a < stepsU; a++) {
      const topLeft = b * (stepsU + 1) + a,
        topRight = topLeft + 1,
        bottomLeft = topLeft + stepsU + 1,
        bottomRight = bottomLeft + 1,
        cell = (b * stepsU + a) * 6;

      indices.set(
        splitsDown(
          height(a, b),
          height(a + 1, b),
          height(a, b + 1),
          height(a + 1, b + 1)
        )
          ? [topLeft, bottomLeft, bottomRight, topLeft, bottomRight, topRight]
          : [topLeft, bottomLeft, topRight, topRight, bottomLeft, bottomRight],
        cell
      );
    }
  }

  const far = coarseIndices(stepsU, stepsV, COARSE_STRIDE);

  // The land as its mesh draws it at (`lu`, `lv`) from the chunk's corner: between the points of the triangle it's in,
  //  two to a cell, as above (`cellHeight`). Each point as high as the chunk has it, or, past its edge, as the next chunk will.
  const past = new Map<string, number>(),
    pointHeight = (a: number, b: number): number => {
      if (a >= -1 && a <= stepsU + 1 && b >= -1 && b <= stepsV + 1) {
        return height(a, b);
      }

      const key = `${a},${b}`;
      let sampled = past.get(key);

      if (sampled === undefined) {
        sampled = relief.sample(...at(firstU + a, firstV + b)).height;
        past.set(key, sampled);
      }

      return sampled;
    },
    groundAt = (lu: number, lv: number): number => {
      const a = Math.floor(lu / spacingU),
        b = Math.floor(lv / spacingV),
        fu = lu / spacingU - a,
        fv = lv / spacingV - b;

      return cellHeight(
        pointHeight(a, b),
        pointHeight(a + 1, b),
        pointHeight(a, b + 1),
        pointHeight(a + 1, b + 1),
        fu,
        fv
      );
    };

  // The rivers' water: each course drawn by the chunk that carries its start, once, laid on the land as it's drawn.
  const ribbon: RibbonMesh = {
    positions: [],
    indices: [],
    foam: [],
    deep: [],
    toSea: [],
    land: [],
    flow: [],
  };

  const courses = relief.courses(),
    water = waterOf(coursesNear(grid, courses, originU, originV)),
    mouth = new Uint8Array(points);

  // How much of a river's mouth each point is, for the sea's foam: and where the land's under the sea's level, so the
  //  sea's drawn there, all of it across any river's water, however much its water's the sea's by its level, as a
  //  channel's bed comes down to the sea's level well before its level does, a mouth's or the river's before it (#1542).
  //  And a little over it (`COAST_MOUTH`), so where the sea's surface reads a point over it and one under, it's still
  //  all of it there, rather than half, which leaves the sea there clear (`SHORE.mouthOpaque` in `water.ts`).
  for (let point = 0; point < points; point++) {
    const pu = positions[point * 3]!,
      pv = positions[point * 3 + 2]!,
      share =
        positions[point * 3 + 1]! < COAST_MOUTH
          ? Math.max(water.mouth(pu, pv), water.across(pu, pv))
          : water.mouth(pu, pv);

    mouth[point] = Math.round(share * 255);
  }

  courses.forEach(({ course, u, v }) => {
    const [ci, cj] = carriedBy(grid, u, v);

    if (ci === i && cj === j) {
      ribbonOf(
        course,
        u - originU,
        v - originV,
        ribbon,
        {
          at: groundAt,
          spacingU,
          spacingV,
        },
        water
      );
    }
  });

  // A chunk that's the same at every point, as land never seen far from any that has been is, with no river's water:
  //  drawn as a fan round its middle (`flatIndices`), which looks the same with far fewer triangles.
  const flat =
    ribbon.indices.length === 0 &&
    heights.every((each) => each === heights[0]) &&
    [colours, surfacesA, surfacesB].every((values) => {
      const each = values.length / points;

      return values.every((value, at) => value === values[at % each]);
    }) &&
    [shore, lake, mouth, unseen].every((values) =>
      values.every((value) => value === values[0])
    );

  return {
    u: originU,
    v: originV,
    positions,
    normals,
    colours,
    surfacesA,
    surfacesB,
    shore,
    lake,
    mouth,
    unseen,
    indices: flat ? flatIndices(stepsU, stepsV) : indices,
    flat,
    coarse:
      flat || far === null
        ? null
        : { indices: far, cell: COARSE_STRIDE * Math.max(spacingU, spacingV) },
    river:
      ribbon.indices.length === 0
        ? null
        : {
            positions: new Float32Array(ribbon.positions),
            indices: new Uint32Array(ribbon.indices),
            foam: new Float32Array(ribbon.foam),
            deep: new Float32Array(ribbon.deep),
            toSea: new Float32Array(ribbon.toSea),
            land: new Float32Array(ribbon.land),
            flow: new Float32Array(ribbon.flow),
          },
  };
}

/** The mesh of the chunk `i` across and `j` down, made at once. */
export const buildChunk = (
  grid: ChunkGrid,
  relief: ReliefMap,
  i: number,
  j: number
): ChunkMesh => {
  const steps = chunkSteps(grid, relief, i, j);

  for (;;) {
    const step = steps.next();

    if (step.done) {
      return step.value;
    }
  }
};

/**
 * How far over the sea's level a point of the land still counts as all of a river's mouth across its water (#1542),
 *  in world units: the sea's surface's drawn only under it, but reads each point's mouth between its neighbours'.
 */
export const COAST_MOUTH = 0.01;

/**
 * The chunks a change to `squares` can reach: their land within the kernel's reach, and the sea's floor within the walk
 *  from land, each by its index, `i` across and `j` down. Chunks past the world's edge are taken round its period, where it has
 *  one that way, and left out where it hasn't.
 */
export const chunksNear = (
  grid: ChunkGrid,
  layout: GroundLayout,
  squares: [number, number][],
  reach: number
): [number, number][] => {
  const chunkU = grid.stepsU * grid.spacingU,
    chunkV = grid.stepsV * grid.spacingV,
    wraps = layout.period().v !== null,
    round = layout.period().u !== null,
    found = new Set<string>();

  squares.forEach(([x, y]) => {
    const [u, v] = layout.centre(x, y);

    for (
      let i = Math.floor((u - reach) / chunkU);
      i <= Math.floor((u + reach) / chunkU);
      i++
    ) {
      for (
        let j = Math.floor((v - reach) / chunkV);
        j <= Math.floor((v + reach) / chunkV);
        j++
      ) {
        if (
          (!wraps && (j < 0 || j >= grid.chunksV)) ||
          (!round && (i < 0 || i >= grid.chunksU))
        ) {
          continue;
        }

        const wrappedI = round
            ? ((i % grid.chunksU) + grid.chunksU) % grid.chunksU
            : i,
          wrappedJ = wraps
            ? ((j % grid.chunksV) + grid.chunksV) % grid.chunksV
            : j;

        found.add(`${wrappedI},${wrappedJ}`);
      }
    }
  });

  return [...found].map(
    (key) => key.split(',').map(Number) as [number, number]
  );
};
