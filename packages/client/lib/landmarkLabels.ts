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

/**
 * What says which tiles a list is, cheaply: how many, and a sum over where each is that another list of as many
 *  tiles all but never shares. What is laid out for a landmark's seen tiles is kept under it, so another player's
 *  tiles of the same landmark, as many of them elsewhere, aren't taken for the same.
 */
export const tilesKey = (tiles: readonly LabelPoint[]): string => {
  let hash = 0x811c9dc5;

  for (let index = 0; index < tiles.length; index++) {
    const { x, y } = tiles[index]!;

    hash = Math.imul(hash ^ (x & 0xffff), 0x01000193);
    hash = Math.imul(hash ^ (y & 0xffff), 0x01000193);
  }

  return `${tiles.length}:${(hash >>> 0).toString(36)}`;
};

/**
 * How far apart the middles of two tiles side by side are, as `middleOf` places them: the nearest of the eight round
 *  one. Letters are sized by it on the 3D map, and two tiles within half as far again are beside each other
 *  (`SpineOptions.reach`): a square's corner neighbours are, and the tile after next isn't, on any grid.
 */
export const tileSpanOf = (
  middleOf: (x: number, y: number) => LabelPoint
): number => {
  const { x, y } = middleOf(1, 1);

  return Math.min(
    ...[-1, 0, 1].flatMap((dx) =>
      [-1, 0, 1]
        .filter((dy) => dx !== 0 || dy !== 0)
        .map((dy) => {
          const other = middleOf(1 + dx, 1 + dy);

          return Math.hypot(other.x - x, other.y - y);
        })
    )
  );
};

/**
 * What says whether a place is within `within` of any of `points`: whether a letter is on the tiles seen of its
 *  landmark (`NameOptions.on`), found through a grid of cells `within` across.
 */
export const nearTo = (
  points: readonly LabelPoint[],
  within: number
): ((x: number, y: number) => boolean) => {
  const cell = (value: number): number => Math.floor(value / within),
    cells = new Map<string, LabelPoint[]>();

  points.forEach((point) => {
    const key = `${cell(point.x)},${cell(point.y)}`,
      held = cells.get(key);

    if (held === undefined) {
      cells.set(key, [point]);
    } else {
      held.push(point);
    }
  });

  return (x, y) => {
    for (let column = cell(x) - 1; column <= cell(x) + 1; column++) {
      for (let row = cell(y) - 1; row <= cell(y) + 1; row++) {
        if (
          cells
            .get(`${column},${row}`)
            ?.some((point) => Math.hypot(point.x - x, point.y - y) <= within)
        ) {
          return true;
        }
      }
    }

    return false;
  };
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

// A line through the middle of an area, end to end, the way it is longest: slices across that axis, each a tile
//  thick, the middle of the points in each, and through those middles the gentlest curve that fits them (a parabola
//  about the axis, by least squares, each slice counting for as many points as it has). So the line bends with a
//  curved area, and never wanders with a ragged one's edge nor turns back on itself, which would write a name's
//  letters upside down.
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
    slices = new Map<
      number,
      { along: number; across: number; count: number }
    >();

  points.forEach(({ x, y }) => {
    const along = (x - centreX) * alongX + (y - centreY) * alongY,
      across = (y - centreY) * alongX - (x - centreX) * alongY,
      // To a millionth of a tile first, so the tiles of a row straight across the axis all fall in one slice.
      slice = Math.round(Math.round((along / thick) * 1e6) / 1e6),
      held = slices.get(slice) ?? { along: 0, across: 0, count: 0 };

    held.along += along;
    held.across += across;
    held.count++;
    slices.set(slice, held);
  });

  const middles = [...slices.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, { along, across, count }]) => ({
        along: along / count,
        across: across / count,
        count,
      })),
    // The sums a parabola's fit is worked out from: of each power of how far along, and of how far across by each.
    sums = middles.reduce(
      (sums, { along, across, count }) => {
        [0, 1, 2, 3, 4].forEach((power) => {
          sums.along[power]! += count * along ** power;
        });
        [0, 1, 2].forEach((power) => {
          sums.across[power]! += count * across * along ** power;
        });

        return sums;
      },
      { along: [0, 0, 0, 0, 0], across: [0, 0, 0] }
    ),
    [s0, s1, s2, s3, s4] = sums.along as [
      number,
      number,
      number,
      number,
      number
    ],
    [t0, t1, t2] = sums.across as [number, number, number],
    // across = a + b·along + c·along², by Cramer's rule; a straight line through the middle where there are too few
    //  slices to bend through, or they give no answer.
    det =
      s0 * (s2 * s4 - s3 * s3) -
      s1 * (s1 * s4 - s3 * s2) +
      s2 * (s1 * s3 - s2 * s2),
    fits = middles.length >= 3 && Math.abs(det) > 1e-9,
    a = fits
      ? (t0 * (s2 * s4 - s3 * s3) -
          s1 * (t1 * s4 - s3 * t2) +
          s2 * (t1 * s3 - s2 * t2)) /
        det
      : t0 / s0,
    b = fits
      ? (s0 * (t1 * s4 - t2 * s3) -
          t0 * (s1 * s4 - s3 * s2) +
          s2 * (s1 * t2 - t1 * s2)) /
        det
      : 0,
    c = fits
      ? (s0 * (s2 * t2 - s3 * t1) -
          s1 * (s1 * t2 - t1 * s2) +
          t0 * (s1 * s3 - s2 * s2)) /
        det
      : 0;

  return middles.map(({ along }) => {
    const across = a + b * along + c * along * along;

    return {
      x: centreX + along * alongX - across * alongY,
      y: centreY + along * alongY + across * alongX,
    };
  });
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
  /**
   * How many times further apart two points count as being down the plane than across it, in telling which are
   *  beside each other (`reach` is then as far as that counts): `2` on an isometric grid drawn half as tall as it is
   *  wide, whose tiles are as near each other down the screen as across it. `1`, unless said.
   */
  stretch?: number;
};

/**
 * The line a landmark's name is written along, from the places of the tiles the player has seen of it: through the
 *  largest patch of them that is all joined up, as a name isn't written across land the player hasn't seen. A course
 *  (a river) is followed from one end to the other; an area (a plain, a range, a sea) is crossed the way it is
 *  longest, through its middle. Its corners are eased, and each end reaches half a tile past the last tile's middle,
 *  to the tile's edge. It runs left to right, or top to bottom where it runs straight down. Nothing, with no tiles.
 */
export const spineOf = (
  points: readonly LabelPoint[],
  { reach, course, stretch = 1 }: SpineOptions
): LabelPoint[] => {
  if (points.length === 0 || !(reach > 0)) {
    return [];
  }

  const neighbours = neighboursOf(
      stretch === 1
        ? points
        : points.map(({ x, y }) => ({ x, y: y * stretch })),
      reach
    ),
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
  /**
   * Whether a place is on the landmark, as far as it has been seen (`nearTo`): a name is written only where every one
   *  of its letters is, so not across an island in a sea seen all round it, nor over land not seen yet. Anywhere,
   *  unless said.
   */
  on?: (x: number, y: number) => boolean;
  /**
   * Which way is across the page to whoever reads the name, as an angle on the plane, clockwise from its `x`: a name
   *  is written to be read from their left to their right. `0`, unless said, which a map seen from the south is; the
   *  3D map says, as its camera turns.
   */
  heading?: number;
};

// How far a line may turn under a name, in all, before somewhere straighter is looked for: a sixth of a turn. How
//  long a name is at its least spread out, as so many times its letters' own widths. And how far any one letter may
//  be turned from the way the name as a whole reads, as a cosine (about eighty degrees): past that it is on its
//  side or upside down, and the name isn't written there.
const TURN_FREE = Math.PI / 3,
  TIGHTEST = 1.15,
  UPRIGHT = Math.cos((80 * Math.PI) / 180),
  // Where along the line a name is tried: about its middle first, then further towards each end, as parts of how
  //  far it can go.
  ALONG = [0, -0.25, 0.25, -0.5, 0.5, -0.75, 0.75, -1, 1];

/**
 * `letters` placed along `spine`: at the largest of `sizes` at which the name can be written, its letters spaced out
 *  evenly to spread it along the line: about the line's middle, or further along it or less spread out where that
 *  keeps more of them clear of what is to be avoided or is a straighter stretch, or to one side of it where that is
 *  allowed. Each letter is turned the way the line runs under it, and the name is read from left to right (as
 *  `heading` has left and right) wherever on the line it is.
 *
 * A name is only written where it can be read: nowhere that any letter would be on its side or upside down beside
 *  the rest, as round a hairpin, and nowhere that a letter would be off the landmark (`on`). Where the line's whole
 *  length allows a size but its bends or gaps don't, a smaller size is tried on its straighter and clearer
 *  stretches. Nothing where no size can be written anywhere along it: the name isn't written until more of the
 *  landmark is seen.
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
  on,
  heading = 0,
}: NameOptions): PlacedName | null => {
  const length = lineLength(spine),
    natural = widths.reduce((sum, width) => sum + width, 0),
    room = length * fill;

  if (letters.length === 0 || !(natural > 0) || !(length > 0)) {
    return null;
  }

  const back = [...spine].reverse(),
    rightX = Math.cos(heading),
    rightY = Math.sin(heading),
    lineLeft = Math.min(...spine.map(({ x }) => x)),
    lineRight = Math.max(...spine.map(({ x }) => x)),
    lineTop = Math.min(...spine.map(({ y }) => y)),
    lineBottom = Math.max(...spine.map(({ y }) => y)),
    // The name at one size, or nothing where it can't be written at it.
    atSize = (size: number): PlacedLetter[] | null => {
      // How long the name is along the line, from its first letter's start to its last's end: spread out as far as
      //  `spread` says, or less far, down to hardly more than its letters' own widths, where that is what keeps it
      //  on a straighter stretch.
      const widest =
          letters.length === 1
            ? natural * size
            : Math.min(room, natural * size * spread),
        tightest = Math.min(widest, natural * size * TIGHTEST),
        spans = [widest, (widest + tightest) / 2, tightest].filter(
          (span, index, all) => all.indexOf(span) === index
        ),
        placedOn = (
          line: readonly LabelPoint[],
          span: number,
          middle: number,
          across: number
        ): PlacedLetter[] => {
          const gap =
            letters.length === 1
              ? 0
              : (span - natural * size) / (letters.length - 1);
          let at = middle - span / 2;

          return letters.map((letter, index) => {
            const width = widths[index]! * size,
              centre = at + width / 2,
              { x, y } = pointAlong(line, centre),
              // The way the line runs under the letter, taken over more than its own width so that a kink in the
              //  line doesn't turn one letter against the next.
              before = pointAlong(line, centre - Math.max(width, size)),
              after = pointAlong(line, centre + Math.max(width, size));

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
        // The name about `middle` along the line, read from left to right there (or from the top down, where it runs
        //  straight up and down): where the line runs from right to left under it, it is written the other way
        //  along. Nothing where a letter would be turned too far from the rest to read with them (`UPRIGHT`), or
        //  would be off the landmark.
        placedAt = (
          span: number,
          middle: number,
          across = 0
        ): PlacedLetter[] | null => {
          const forward = placedOn(spine, span, middle, across),
            alongX = forward.reduce(
              (sum, { angle }) => sum + Math.cos(angle),
              0
            ),
            alongY = forward.reduce(
              (sum, { angle }) => sum + Math.sin(angle),
              0
            ),
            right = alongX * rightX + alongY * rightY,
            down = alongY * rightX - alongX * rightY,
            placed =
              right < -1e-6 || (Math.abs(right) <= 1e-6 && down < 0)
                ? placedOn(back, span, length - middle, -across)
                : forward,
            // The way the name as a whole reads.
            reads = Math.atan2(
              placed.reduce((sum, { angle }) => sum + Math.sin(angle), 0),
              placed.reduce((sum, { angle }) => sum + Math.cos(angle), 0)
            ),
            strength = Math.hypot(alongX, alongY) / placed.length;

          return strength > 1e-6 &&
            placed.every(
              ({ letter, x, y, angle }) =>
                Math.cos(angle - reads) >= UPRIGHT &&
                (on === undefined || letter.trim() === '' || on(x, y))
            )
            ? placed
            : null;
        },
        // What is to be kept clear of that the name could reach at all: what is within the line's own box, and as
        //  far to its side as the name may go. Most of a map's cities and other names are nowhere near.
        reach = size + Math.abs(aside),
        near = avoid.filter(
          (box) =>
            box.x <= lineRight + reach &&
            box.x + box.width >= lineLeft - reach &&
            box.y <= lineBottom + reach &&
            box.y + box.height >= lineTop - reach
        ),
        // How many letters would be over something to keep clear of.
        covered = (placed: PlacedLetter[]): number =>
          placed.filter(({ x, y }) =>
            near.some(
              (box) =>
                x >= box.x - size / 2 &&
                x <= box.x + box.width + size / 2 &&
                y >= box.y - size / 2 &&
                y <= box.y + box.height + size / 2
            )
          ).length,
        // How much the line turns under the name, from each letter to the next, past what a name reads well round
        //  (`TURN_FREE`), in steps large enough to tell apart (a sixth of a radian, about ten degrees): a name round
        //  a tight bend is hard to read.
        turned = (placed: PlacedLetter[]): number =>
          Math.round(
            Math.max(
              0,
              placed.slice(1).reduce((sum, { angle }, index) => {
                const turn = Math.abs(angle - placed[index]!.angle);

                return sum + Math.min(turn, Math.PI * 2 - turn);
              }, 0) - TURN_FREE
            ) * 6
          ),
        // Spread widest and about the line's middle first, so that is how the name goes unless another way is
        //  better: over fewer of what is to be avoided, or, as clear of those, on a straighter stretch, further
        //  along the line or less spread out. Then to either side of the line, where that is allowed.
        tried = [
          ...spans.flatMap((span) => {
            // How far the name's middle can be moved from the line's, each way, and stay on the line.
            const slack = (length - span) / 2;

            return (slack > 0 ? ALONG : [0]).map((part) =>
              placedAt(span, length / 2 + slack * part)
            );
          }),
          ...(near.length === 0 || !(aside > 0)
            ? []
            : [-aside, aside].map((across) =>
                placedAt(widest, length / 2, across)
              )),
        ].flatMap((placed) =>
          placed === null
            ? []
            : [{ placed, covered: covered(placed), turned: turned(placed) }]
        );

      return tried.length === 0
        ? null
        : tried.reduce((best, next) =>
            next.covered < best.covered ||
            (next.covered === best.covered && next.turned < best.turned)
              ? next
              : best
          ).placed;
    };

  for (const size of sizes) {
    if (!(size > 0) || natural * size > room) {
      continue;
    }

    const placed = atSize(size);

    if (placed !== null) {
      const left = Math.min(...placed.map(({ x }) => x)) - size,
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
    }
  }

  return null;
};

/**
 * A landmark's name along it: along the line through the places of the tiles seen of it (`spineOf`), where it can be
 *  written there (`placeName`). An area whose middle is no part of it (a sea seen all round an island, whose middle
 *  is the island) has its name along the longest way through it instead, as a course's is, so along one side of it:
 *  only where it is being off the landmark that keeps the name from its middle, so an area too little of which is
 *  seen to hold its name across still has none. Nothing where neither can hold the name.
 */
export const nameAlong = (
  points: readonly LabelPoint[],
  along: SpineOptions,
  name: Omit<NameOptions, 'spine'>
): PlacedName | null => {
  const spine = spineOf(points, along),
    placed = placeName({ ...name, spine });

  if (placed !== null || along.course || name.on === undefined) {
    return placed;
  }

  const { on, aside: _aside, ...anywhere } = name;

  return placeName({ ...anywhere, spine }) === null
    ? null
    : placeName({
        ...anywhere,
        on,
        spine: spineOf(points, { ...along, course: true }),
      });
};

/**
 * Where a name's letters are, each as a box as large as the letter is tall, for another name to keep clear of
 *  (`NameOptions.avoid`).
 */
export const lettersOf = ({ letters, size }: PlacedName): LabelBox[] =>
  letters
    .filter(({ letter }) => letter.trim() !== '')
    .map(({ x, y }) => ({
      x: x - size / 2,
      y: y - size / 2,
      width: size,
      height: size,
    }));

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

/**
 * How tall a name's letters may be, as parts of a tile, the largest that fits taken: an area's as large as fits, a
 *  course's never large. And how wide the dark edge round a letter is, as a part of how tall it is.
 */
export const LANDMARK_AREA_SIZES: readonly number[] = [
    0.95, 0.8, 0.66, 0.54, 0.44,
  ],
  LANDMARK_COURSE_SIZES: readonly number[] = [0.6, 0.5, 0.42],
  LANDMARK_EDGE = 0.2;

/** The font a name is written in, on either map: a map's serif, a water's name in italics. */
export const landmarkFont = (size: number, water: boolean): string =>
  `${water ? 'italic ' : ''}600 ${size}px Georgia, 'Times New Roman', serif`;

/** The colours a name is written in: pale over a dark edge, so it reads on any land, a water's name a paler blue. */
export const landmarkColours = (
  water: boolean
): { fill: string; edge: string } => ({
  fill: water ? 'rgba(214, 236, 255, 0.92)' : 'rgba(255, 250, 235, 0.92)',
  edge: water ? 'rgba(8, 32, 64, 0.7)' : 'rgba(24, 16, 8, 0.7)',
});
