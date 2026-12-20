// Which way a path through a square leaves its middle towards each neighbour it joins (docs/3d-renderer.md §5.3,
//  §5.4): so a road, a railroad or a river through a square is one smooth curve, not two lines meeting at an angle
//  there. Pure: roads' and railroads' halves (`overlay/overlayMesh.ts`) and rivers' courses (`terrain/relief.ts`) each
//  ask it of their own ways.

/** Where a square is, for the ways out of it: its middle, its neighbours' and a number of its own. */
export type WayPlace = {
  centre: readonly [number, number];
  // The middle of the neighbour `offset` away, at the copy of the world nearest this square.
  toward(offset: readonly [number, number]): readonly [number, number];
  seed: number;
};

/** A seeded fraction from 0 to 1, the `n`th for a square's `seed`. */
export const seededFraction = (seed: number, n: number): number => {
  let h = Math.imul(seed ^ Math.imul(n + 1, 0x9e3779b1), 0x85ebca6b);

  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;

  return (h >>> 0) / 4294967296;
};

/** A number of the square's own for each way out of it, by its offset (each part from -3 to 3). */
export const wayIndex = ([du, dv]: readonly [number, number]): number =>
  300 + (du + 3) * 7 + (dv + 3);

/** Halfway from a square's middle to its neighbour `offset` away's: where the two squares' halves of a path meet. */
export const halfwayTo = (
  place: Pick<WayPlace, 'centre' | 'toward'>,
  offset: readonly [number, number]
): [number, number] => {
  const [u, v] = place.centre,
    [nu, nv] = place.toward(offset);

  return [(u + nu) / 2, (v + nv) / 2];
};

/**
 * How a path's ways through a square are bent: how far a way through sways, and how far any leaves its own way; and
 *  where on the square they meet, if not its middle.
 */
export type Leaving = {
  // How far a way through the middle turns from the straight line between the two ways it joins there, at most,
  //  either way, in radians: a seeded sway.
  sway: number;
  // How far a way through may leave the middle off the straight line to the way it's leaving by, at most, in
  //  radians: its sway's no more than lets both its halves keep to it. Unbounded where it's not given.
  turn?: number;
  // The sharpest turn a way through may make, as the least angle between the two ways it joins, in radians: a
  //  right angle's turn where it's not given (a sharper turn's no way through, but a hairpin). A river's sweeps round
  //  sharper turns, as a road doesn't.
  sharpest?: number;
  // Where its ways meet, off the square's middle (on a mountain, beside its peak: `junctionOf`), as a point on the
  //  ground, as `WayPlace#centre` is (not an offset from it, as `SquareOverlay#junction` is): which ways are paired is
  //  as from the middle, but each way's line, and so how it leaves, is from there. The middle where it's not given.
  from?: readonly [number, number];
  // Where each way leaves the square, where that's not halfway to the neighbour (beside a river: `bankEnd`): each
  //  way's line is drawn to there.
  end?: (way: readonly [number, number]) => readonly [number, number] | null;
  // Each way through's line as it's to be, given its line from the way `from` to the way `to` (beside a river, kept
  //  off its water: `offTheRivers`), or none, where it can't be one curve: both its halves then leave as with no way
  //  through. Worked out once a pair, so both its halves have the same.
  adjust?: (
    line: [number, number],
    from: readonly [number, number],
    to: readonly [number, number]
  ) => [number, number] | null;
  // And a way left over's, given the way it leaves by and its own way (`offset`).
  adjustLeft?: (
    way: [number, number],
    offset: readonly [number, number]
  ) => [number, number] | null;
};

// The angle between two unit ways, in radians.
const between = (
  a: readonly [number, number],
  b: readonly [number, number]
): number => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1])));

/**
 * Which way the path out of a square towards its neighbour `offset` away leaves the square's middle, as a unit, given
 *  all the ways (`ways`) its paths leave it: so the two halves of a way through the square are one smooth curve. Its
 *  ways are paired, the most nearly opposite first, where they turn no more sharply than `Leaving#sharpest` (a right
 *  angle, where it's not given: a sharper turn's no way through, but a hairpin): each pair's halves leave the middle back to back, along the line from one way to the other,
 *  swayed a seeded way (`Leaving#sway`, no more than `Leaving#turn` allows). A way left over leaves it halfway between
 *  its own way and the nearer way of the pairs', so it merges into the way through rather than meeting it square on;
 *  or, with no way through it can merge into, nothing: it's the path's own to bend. The same for every way out of the
 *  square, whichever's asked for, so the halves of a way through agree.
 */
export const leavingWay = (
  place: WayPlace,
  offset: readonly [number, number],
  ways: readonly (readonly [number, number])[],
  {
    sway: most,
    turn = Infinity,
    sharpest = Math.PI / 2,
    from,
    end,
    adjust,
    adjustLeft,
  }: Leaving
): [number, number] | null => {
  const [u, v] = place.centre,
    // The unit way from (`fu`, `fv`) to where `way` leaves the square, halfway or where it says, or nothing where
    //  they're one.
    unitTo = (
      way: readonly [number, number],
      fu: number,
      fv: number,
      ends = false
    ): readonly [number, number] | null => {
      const [mu, mv] = (ends ? end?.(way) : null) ?? halfwayTo(place, way),
        length = Math.hypot(mu - fu, mv - fv);

      return length === 0 ? null : [(mu - fu) / length, (mv - fv) / length];
    },
    // Each way, once, as the unit way from the middle to where it leaves the square, by its key; and from where they
    //  meet, which their lines are drawn from.
    out = [
      ...new Map(
        [...ways, offset].map((way): [number, readonly [number, number]] => [
          wayIndex(way),
          way,
        ])
      ).entries(),
    ]
      .sort(([a], [b]) => a - b)
      .flatMap(([key, way]) => {
        const fromMiddle = unitTo(way, u, v),
          fromMeeting =
            from === undefined && end === undefined
              ? fromMiddle
              : unitTo(way, ...(from ?? place.centre), true);

        return fromMiddle === null || fromMeeting === null
          ? []
          : [{ key, offset: way, way: fromMiddle, line: fromMeeting }];
      }),
    mine = out.find(({ key }) => key === wayIndex(offset));

  if (mine === undefined) {
    return null;
  }

  const dot = (a: readonly [number, number], b: readonly [number, number]) =>
      a[0] * b[0] + a[1] * b[1],
    // Every two ways that turn no more sharply than `sharpest` allows, the most nearly opposite first.
    least = Math.cos(sharpest) + 1e-9,
    candidates = out
      .flatMap((a, index) =>
        out.slice(index + 1).map((b) => ({ a, b, dot: dot(a.way, b.way) }))
      )
      .filter(({ dot }) => dot <= least)
      .sort(
        (one, other) =>
          one.dot - other.dot ||
          one.a.key - other.a.key ||
          one.b.key - other.b.key
      ),
    paired = new Set<number>(),
    // Each pair's line through the middle, from its first way to its second, swayed.
    through: { a: number; b: number; line: [number, number] | null }[] = [];

  candidates.forEach(({ a, b }) => {
    if (paired.has(a.key) || paired.has(b.key)) {
      return;
    }

    paired.add(a.key);
    paired.add(b.key);

    const lu = b.line[0] - a.line[0],
      lv = b.line[1] - a.line[1],
      size = Math.hypot(lu, lv),
      [su, sv] = [lu / size, lv / size] as const,
      // As far as it may sway and keep each half within `turn` of its own way: swaying turns one half further from
      //  its way and the other nearer, so the further's what bounds it.
      room = Math.max(
        0,
        Math.min(
          turn - between([su, sv], b.line),
          turn - between([-su, -sv], a.line)
        )
      ),
      sway = Math.max(
        -room,
        Math.min(
          room,
          (seededFraction(place.seed, a.key * 100 + b.key) * 2 - 1) * most
        )
      ),
      cos = Math.cos(sway),
      sin = Math.sin(sway),
      line: [number, number] = [su * cos - sv * sin, su * sin + sv * cos];

    through.push({
      a: a.key,
      b: b.key,
      line: adjust === undefined ? line : adjust(line, a.offset, b.offset),
    });
  });

  const pair = through.find(({ a, b }) => a === mine.key || b === mine.key);

  if (pair !== undefined) {
    return pair.line === null
      ? null
      : pair.b === mine.key
      ? pair.line
      : [-pair.line[0], -pair.line[1]];
  }

  // Left over: into the nearer way through, where one goes on nearly its own way.
  const nearest = through
    .flatMap(({ line }) =>
      line === null ? [] : [line, [-line[0], -line[1]] as [number, number]]
    )
    .sort((one, other) => dot(other, mine.line) - dot(one, mine.line))[0];

  if (nearest === undefined || dot(nearest, mine.line) < 0) {
    return null;
  }

  const mu = mine.line[0] + nearest[0],
    mv = mine.line[1] + nearest[1],
    size = Math.hypot(mu, mv);

  return size === 0
    ? null
    : adjustLeft === undefined
    ? [mu / size, mv / size]
    : adjustLeft([mu / size, mv / size], offset);
};
