// Where a landmark's name is written along it on a map (#2124), as a map-maker would: letter by letter along a river's
//  course, or spread across a plain or a mountain range along its longer axis, through its middle. Only sums: the
//  2D map and the 3D map each give the places of the tiles the player has seen of a landmark, on their own flat plane
//  (the 2D map's pixels, the 3D map's ground), and each draws what comes back its own way. Nothing here knows a grid:
//  tiles are points, and two are beside each other when they are within `reach`.

/** A place on a map's plane. */
export type LabelPoint = { x: number; y: number };

/** A box on a map's plane, for something a name should keep clear of where it can (a city's name). */
export type LabelBox = { x: number; y: number; width: number; height: number };

/**
 * `tiles`, by column and row, moved so that a landmark lying across the seam of a world that goes round is in one
 *  piece: the tiles on the far side of its widest empty stretch are put a world further along, past the edge, where
 *  a map's projection places them a whole world on. A world with an edge on an axis is left as it is on that axis.
 */
export const unwrapTiles = (
  tiles: readonly LabelPoint[],
  world: { width: number; height: number; wrapsX: boolean; wrapsY: boolean }
): LabelPoint[] => {
  const shift = (
    axis: 'x' | 'y',
    size: number
  ): ((value: number) => number) => {
    const values = [...new Set(tiles.map((tile) => tile[axis]))].sort(
      (a, b) => a - b
    );

    if (values.length < 2 || size <= 0) {
      return (value) => value;
    }

    // The widest stretch with none of its tiles in it: across the seam as things are, or somewhere inside.
    let widest = values[0]! + size - values[values.length - 1]!,
      after: number | null = null;

    values.slice(1).forEach((value, index) => {
      if (value - values[index]! > widest) {
        widest = value - values[index]!;
        after = values[index]!;
      }
    });

    return after === null
      ? (value) => value
      : (value) => (value <= after! ? value + size : value);
  };

  const alongX = world.wrapsX
      ? shift('x', world.width)
      : (value: number) => value,
    alongY = world.wrapsY ? shift('y', world.height) : (value: number) => value;

  return tiles.map(({ x, y }) => ({ x: alongX(x), y: alongY(y) }));
};

// Which points are beside which: those within `reach` of each other, found through a grid of cells `reach` across.
const neighboursOf = (
  points: readonly LabelPoint[],
  reach: number
): number[][] => {
  const cell = (value: number): number => Math.floor(value / reach),
    cells = new Map<string, number[]>();

  points.forEach(({ x, y }, index) => {
    const key = `${cell(x)},${cell(y)}`,
      held = cells.get(key);

    if (held === undefined) {
      cells.set(key, [index]);
    } else {
      held.push(index);
    }
  });

  return points.map(({ x, y }, index) => {
    const beside: number[] = [];

    for (let column = cell(x) - 1; column <= cell(x) + 1; column++) {
      for (let row = cell(y) - 1; row <= cell(y) + 1; row++) {
        (cells.get(`${column},${row}`) ?? []).forEach((other) => {
          if (
            other !== index &&
            Math.hypot(points[other]!.x - x, points[other]!.y - y) <= reach
          ) {
            beside.push(other);
          }
        });
      }
    }

    return beside;
  });
};

// The patches `points` fall into, each the indices of points joined through others beside them: the largest first.
const patches = (neighbours: number[][]): number[][] => {
  const seen = new Set<number>(),
    found: number[][] = [];

  neighbours.forEach((_, start) => {
    if (seen.has(start)) {
      return;
    }

    const patch = [start];

    seen.add(start);

    for (let at = 0; at < patch.length; at++) {
      neighbours[patch[at]!]!.forEach((next) => {
        if (!seen.has(next)) {
          seen.add(next);
          patch.push(next);
        }
      });
    }

    found.push(patch);
  });

  return found.sort((a, b) => b.length - a.length);
};

// The furthest of a patch from `start`, counting steps from point to point, and how each was reached.
const furthestFrom = (
  start: number,
  neighbours: number[][]
): { end: number; steps: number; from: Map<number, number> } => {
  const from = new Map<number, number>([[start, start]]),
    steps = new Map<number, number>([[start, 0]]),
    queue = [start];
  let end = start;

  for (let at = 0; at < queue.length; at++) {
    const current = queue[at]!;

    if (steps.get(current)! > steps.get(end)!) {
      end = current;
    }

    neighbours[current]!.forEach((next) => {
      if (!from.has(next)) {
        from.set(next, current);
        steps.set(next, steps.get(current)! + 1);
        queue.push(next);
      }
    });
  }

  return { end, steps: steps.get(end)!, from };
};

// The longest way through a patch that doubles back nowhere: from one of its ends to the other, point by point.
const courseThrough = (patch: number[], neighbours: number[][]): number[] => {
  const { end: one } = furthestFrom(patch[0]!, neighbours),
    { end: other, from } = furthestFrom(one, neighbours),
    course = [other];

  while (course[course.length - 1] !== one) {
    course.push(from.get(course[course.length - 1]!)!);
  }

  return course;
};

// A line with its corners eased, its ends left where they are: each point between becomes the middle of itself and
//  those either side, `passes` times over.
const eased = (line: LabelPoint[], passes: number): LabelPoint[] => {
  let current = line;

  for (let pass = 0; pass < passes; pass++) {
    current = current.map((point, index) =>
      index === 0 || index === current.length - 1
        ? point
        : {
            x:
              (current[index - 1]!.x + point.x * 2 + current[index + 1]!.x) / 4,
            y:
              (current[index - 1]!.y + point.y * 2 + current[index + 1]!.y) / 4,
          }
    );
  }

  return current;
};

// Slices across a patch's longer axis, each a tile thick, and the middle of the points in each: a line through the
//  middle of an area, end to end.
const middleThrough = (points: LabelPoint[], reach: number): LabelPoint[] => {
  const count = points.length,
    centreX = points.reduce((sum, { x }) => sum + x, 0) / count,
    centreY = points.reduce((sum, { y }) => sum + y, 0) / count;
  let xx = 0,
    xy = 0,
    yy = 0;

  points.forEach(({ x, y }) => {
    xx += (x - centreX) ** 2;
    xy += (x - centreX) * (y - centreY);
    yy += (y - centreY) ** 2;
  });

  // The way it is longest: across, where it is as long each way.
  const angle =
      Math.abs(xy) < 1e-9 && xx >= yy ? 0 : Math.atan2(2 * xy, xx - yy) / 2,
    alongX = Math.cos(angle),
    alongY = Math.sin(angle),
    // A tile thick, about: what `reach` is half as much again as.
    thick = reach / 1.5,
    slices = new Map<number, { x: number; y: number; count: number }>();

  points.forEach(({ x, y }) => {
    const along = (x - centreX) * alongX + (y - centreY) * alongY,
      // To a millionth of a tile first, so the tiles of a row straight across the axis all fall in one slice.
      slice = Math.round(Math.round((along / thick) * 1e6) / 1e6),
      held = slices.get(slice) ?? { x: 0, y: 0, count: 0 };

    held.x += x;
    held.y += y;
    held.count++;
    slices.set(slice, held);
  });

  return [...slices.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, { x, y, count }]) => ({ x: x / count, y: y / count }));
};

/** How long a line is, from point to point. */
export const lineLength = (line: readonly LabelPoint[]): number =>
  line
    .slice(1)
    .reduce(
      (length, point, index) =>
        length + Math.hypot(point.x - line[index]!.x, point.y - line[index]!.y),
      0
    );

/** The place `distance` along a line, from its start: held to its ends. */
export const pointAlong = (
  line: readonly LabelPoint[],
  distance: number
): LabelPoint => {
  let left = Math.max(0, distance);

  for (let index = 1; index < line.length; index++) {
    const from = line[index - 1]!,
      to = line[index]!,
      length = Math.hypot(to.x - from.x, to.y - from.y);

    if (left <= length && length > 0) {
      return {
        x: from.x + ((to.x - from.x) * left) / length,
        y: from.y + ((to.y - from.y) * left) / length,
      };
    }

    left -= length;
  }

  return { ...(line[line.length - 1] ?? { x: 0, y: 0 }) };
};

/** What a landmark's spine is worked out from. */
export type SpineOptions = {
  /**
   * How far apart two tiles beside each other can be on the plane, corner to corner: a little more than a tile's
   *  width on a grid of squares. Tiles further apart than this aren't joined.
   */
  reach: number;
  /**
   * Whether it is something that runs through (a river): then the line follows its course however it winds. Where it
   *  isn't said, a landmark as thin as a course is taken for one.
   */
  course?: boolean;
};

/**
 * The line a landmark's name is written along, from the places of the tiles the player has seen of it: through the
 *  largest patch of them that is all joined up, as a name isn't written across land the player hasn't seen. A course
 *  (a river) is followed from one end to the other; an area (a plain, a range, a sea) is crossed the way it is
 *  longest, through its middle. Its corners are eased, and each end reaches half a tile past the last tile's middle,
 *  to the tile's edge. It runs left to right, or top to bottom where it runs straight down, so the name reads the
 *  right way up. Nothing, with no tiles.
 */
export const spineOf = (
  points: readonly LabelPoint[],
  { reach, course }: SpineOptions
): LabelPoint[] => {
  if (points.length === 0 || !(reach > 0)) {
    return [];
  }

  const neighbours = neighboursOf(points, reach),
    [patch] = patches(neighbours),
    through = courseThrough(patch!, neighbours),
    // As thin as a course: hardly more tiles in it than along it.
    thin = patch!.length <= through.length * 1.6,
    line =
      course ?? thin
        ? eased(
            through.map((index) => points[index]!),
            3
          )
        : eased(
            middleThrough(
              patch!.map((index) => points[index]!),
              reach
            ),
            2
          ),
    // A tile's own width, about: what `reach` is a little more than.
    half = reach / 3,
    first = line[0]!,
    last = line[line.length - 1]!;

  // One tile, or a line with no length: half a tile either side of it, across.
  if (line.length < 2 || lineLength(line) === 0) {
    return [
      { x: first.x - half, y: first.y },
      { x: first.x + half, y: first.y },
    ];
  }

  const past = (
      end: LabelPoint,
      before: LabelPoint,
      by: number
    ): LabelPoint => {
      const length = Math.hypot(end.x - before.x, end.y - before.y) || 1;

      return {
        x: end.x + ((end.x - before.x) / length) * by,
        y: end.y + ((end.y - before.y) / length) * by,
      };
    },
    whole = [
      past(first, line[1]!, half),
      ...line,
      past(last, line[line.length - 2]!, half),
    ],
    start = whole[0]!,
    end = whole[whole.length - 1]!,
    across = end.x - start.x,
    down = end.y - start.y;

  // Left to right; or, where it runs more nearly straight down than across, top to bottom.
  return (Math.abs(across) >= Math.abs(down) * 0.25 ? across < 0 : down < 0)
    ? whole.reverse()
    : whole;
};

/** One letter of a name on the map: where its middle goes, and which way it is turned, in radians, clockwise. */
export type PlacedLetter = {
  letter: string;
  x: number;
  y: number;
  angle: number;
};

/** A name as it is written: its letters, how tall they are, and the box that holds them all. */
export type PlacedName = {
  letters: PlacedLetter[];
  size: number;
  box: LabelBox;
};

/** What a name is written with. */
export type NameOptions = {
  /** The line to write along (`spineOf`). */
  spine: readonly LabelPoint[];
  /** The name's letters, in order, spaces among them. */
  letters: readonly string[];
  /** How wide each letter is, for letters one unit tall: a letter twice as tall is twice as wide. */
  widths: readonly number[];
  /** How tall the letters may be, the size wanted first and the smallest last. */
  sizes: readonly number[];
  /** How much of the line a name may take up: the rest is left clear at its ends. `0.9`, unless said. */
  fill?: number;
  /** How far a name is spread out along a long line, as so many times its own length. `2.5`, unless said. */
  spread?: number;
  /** What to keep the letters clear of, where there is room to. */
  avoid?: readonly LabelBox[];
  /**
   * How far to one side of the line a name may be moved to keep clear of that, where moving it along the line doesn't:
   *  for an area, which the name is still inside a little off its middle. None, unless said, as a course's name is
   *  only ever along it.
   */
  aside?: number;
};

/**
 * `letters` placed along `spine`: at the largest of `sizes` at which the name fits, its letters spaced out evenly to
 *  spread it along the line: about the line's middle, or further along it where that keeps more of them clear of
 *  what is to be avoided or is a straighter stretch, or to one side of it where that is allowed. Each letter is
 *  turned the way the line runs under it. Nothing where the line is too short
 *  to hold the name at even the smallest size: the name isn't written until more of the landmark is seen.
 */
export const placeName = ({
  spine,
  letters,
  widths,
  sizes,
  fill = 0.9,
  spread = 2.5,
  avoid = [],
  aside = 0,
}: NameOptions): PlacedName | null => {
  const length = lineLength(spine),
    natural = widths.reduce((sum, width) => sum + width, 0),
    room = length * fill,
    size = sizes.find((size) => size > 0 && natural * size <= room);

  if (letters.length === 0 || size === undefined || !(natural > 0)) {
    return null;
  }

  const span =
      letters.length === 1
        ? natural * size
        : Math.min(room, natural * size * spread),
    gap =
      letters.length === 1 ? 0 : (span - natural * size) / (letters.length - 1),
    // How far the name's middle can be moved from the line's, each way, and stay on the line.
    slack = (length - span) / 2,
    placedAt = (middle: number, across = 0): PlacedLetter[] => {
      let at = middle - span / 2;

      return letters.map((letter, index) => {
        const width = widths[index]! * size,
          centre = at + width / 2,
          { x, y } = pointAlong(spine, centre),
          // The way the line runs under the letter, taken over more than its own width so that a kink in the line
          //  doesn't turn one letter against the next.
          before = pointAlong(spine, centre - Math.max(width, size)),
          after = pointAlong(spine, centre + Math.max(width, size));

        const angle = Math.atan2(after.y - before.y, after.x - before.x);

        at += width + gap;

        // To one side of the line, square to the way it runs there.
        return {
          letter,
          x: x - Math.sin(angle) * across,
          y: y + Math.cos(angle) * across,
          angle,
        };
      });
    },
    // How many letters would be over something to keep clear of.
    covered = (placed: PlacedLetter[]): number =>
      placed.filter(({ x, y }) =>
        avoid.some(
          (box) =>
            x >= box.x - size / 2 &&
            x <= box.x + box.width + size / 2 &&
            y >= box.y - size / 2 &&
            y <= box.y + box.height + size / 2
        )
      ).length,
    // How much the line turns under the name, from each letter to the next: a name round a bend is hard to read.
    turned = (placed: PlacedLetter[]): number =>
      placed.slice(1).reduce((sum, { angle }, index) => {
        const turn = Math.abs(angle - placed[index]!.angle);

        return sum + Math.min(turn, Math.PI * 2 - turn);
      }, 0),
    // Along the line's middle first, so that is where the name goes unless somewhere else is better: over fewer of
    //  what is to be avoided, or, as clear of those, on a straighter stretch by enough to tell (a sixth of a
    //  radian, about ten degrees). Then to either side of the line, where that is allowed.
    along = slack > 0 ? [0, -0.25, 0.25, -0.5, 0.5, -0.75, 0.75, -1, 1] : [0],
    tried = [
      ...along.map((part) => placedAt(length / 2 + slack * part)),
      ...(avoid.length === 0 || !(aside > 0)
        ? []
        : [-aside, aside].map((across) => placedAt(length / 2, across))),
    ].map((placed) => ({
      placed,
      covered: covered(placed),
      turned: Math.round(turned(placed) * 6),
    })),
    { placed } = tried.reduce((best, next) =>
      next.covered < best.covered ||
      (next.covered === best.covered && next.turned < best.turned)
        ? next
        : best
    ),
    left = Math.min(...placed.map(({ x }) => x)) - size,
    top = Math.min(...placed.map(({ y }) => y)) - size;

  return {
    letters: placed,
    size,
    box: {
      x: left,
      y: top,
      width: Math.max(...placed.map(({ x }) => x)) + size - left,
      height: Math.max(...placed.map(({ y }) => y)) + size - top,
    },
  };
};

/** A name as it is written on a map: all capitals, as a map's are, each letter on its own. */
export const nameLetters = (name: string): string[] =>
  Array.from(name.trim().replace(/\s+/g, ' ').toLocaleUpperCase());

// What sorts are water, whose names a map writes in italics.
const WATER = [
    'river',
    'sea',
    'ocean',
    'gulf',
    'bay',
    'lake',
    'strait',
    'canal',
  ],
  COURSES = ['river', 'strait', 'canal', 'pass', 'wall', 'road'];

/** Whether a landmark of this sort is water: a map writes its name in another hand. */
export const isWaterKind = (kind: string): boolean => WATER.includes(kind);

/**
 * Whether a landmark of this sort runs through, so its name follows its course: `undefined` for a sort that isn't
 *  known, which is told by its shape (`spineOf`).
 */
export const isCourseKind = (kind: string): true | undefined =>
  COURSES.includes(kind) ? true : undefined;
