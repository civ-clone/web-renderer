// Where a square's roads and railroads meet (docs/3d-renderer.md §5.4, #1383): at its middle, or, on a mountain whose
//  peak stands there, off it, on its lower flank, so a road across a mountain goes round its peak rather than over it.
//  Pure: `Land` gives it where each of its routes leaves the square and the land's height, and carries what it says on
//  the square's overlay (`SquareOverlay#junction`), so what's drawn and the way units walk along it agree.

/** How far from a square's middle its routes may meet, on rings this far out, in world units. */
export const JUNCTION_RINGS = [0.1, 0.18, 0.26];

/** How many places round each ring are tried. */
export const JUNCTION_ANGLES = 12;

/** How many points along the way from a place to where a route leaves the square its land's read at. */
export const JUNCTION_SAMPLES = 8;

/**
 * How much lower the highest ground its routes cross must be, in world units, for them to meet off the square's
 *  middle: on gentler land, flat or a hill's low middle between its knolls, they meet at the middle, as they always
 *  have, and a little change to the land beside it doesn't swing them from one side to the other. On about a third of
 *  hill squares, a route's way out crosses a knoll's flank, and they meet beside the middle, so it goes round.
 */
export const JUNCTION_GAIN = 0.06;

/** How much a place's routes' length counts against it, per world unit, so of two as low, the nearer's taken. */
export const JUNCTION_LENGTH = 0.05;

/**
 * Where the routes on a square whose middle is `centre` meet, as an offset from it: each route leaves the square at
 *  one of `ends` (halfway to a neighbour's middle), and the land's `heightAt`. The place, the middle or one round it on
 *  `JUNCTION_RINGS`, whose routes, straight to each end, cross the lowest ground at their highest, and are shortest;
 *  but the middle, `[0, 0]`, unless another's at least `JUNCTION_GAIN` lower. Ties by where they're tried.
 */
export const junctionOf = (
  centre: readonly [number, number],
  ends: readonly (readonly [number, number])[],
  heightAt: (u: number, v: number) => number
): [number, number] => {
  if (ends.length === 0) {
    return [0, 0];
  }

  // The highest ground the routes from (`u`, `v`) cross, and how long they are in all: read no further once their
  //  score (`JUNCTION_LENGTH` for each unit of their length over the highest) reaches `beat`, as the highest only grows
  //  from there and it can't be taken (#1506), so its highest is then only as high as read.
  const crossed = (u: number, v: number, beat = Infinity): [number, number] => {
      const length = ends.reduce(
          (sum, [eu, ev]) => sum + Math.hypot(eu - u, ev - v),
          0
        ),
        // As the place's taken: its score's worked out the same way, so it's never taken on a partial highest.
        score = JUNCTION_LENGTH * length;
      let highest = -Infinity;

      for (const [eu, ev] of ends) {
        for (let step = 0; step <= JUNCTION_SAMPLES; step++) {
          const t = step / JUNCTION_SAMPLES;

          highest = Math.max(
            highest,
            heightAt(u + (eu - u) * t, v + (ev - v) * t)
          );

          if (highest + score >= beat) {
            return [highest, length];
          }
        }
      }

      return [highest, length];
    },
    [middleHighest, middleLength] = crossed(...centre),
    // However it goes, every route reaches its end: no place's routes cross lower ground than the highest of those.
    lowest = Math.max(...ends.map(([eu, ev]) => heightAt(eu, ev)));

  if (middleHighest - lowest < JUNCTION_GAIN) {
    return [0, 0];
  }

  let best: [number, number] = [0, 0],
    bestHighest = middleHighest,
    bestScore = middleHighest + JUNCTION_LENGTH * middleLength;

  JUNCTION_RINGS.forEach((radius) => {
    for (let at = 0; at < JUNCTION_ANGLES; at++) {
      const angle = (at * 2 * Math.PI) / JUNCTION_ANGLES,
        du = Math.cos(angle) * radius,
        dv = Math.sin(angle) * radius,
        [highest, length] = crossed(centre[0] + du, centre[1] + dv, bestScore),
        score = highest + JUNCTION_LENGTH * length;

      if (score < bestScore) {
        best = [du, dv];
        bestHighest = highest;
        bestScore = score;
      }
    }
  });

  return middleHighest - bestHighest >= JUNCTION_GAIN ? best : [0, 0];
};
