// Which way rivers flow on the 3D map (#1509, #1365). Civ1 and Civ2 say where a river is, but not which way it runs,
//  so it's worked out from the rivers as they join: each river's network of squares drains to the sea, where any of
//  it meets the sea; or, with none, to a lake it meets; or, meeting neither, to its lowest square. Each course runs
//  down from the square further from where it drains, by how many squares that is, to the one nearer. Pure: relief
//  (`relief.ts`) gives each course its way, and its water's laid with it (`ribbons.ts`).

/**
 * A course as the rivers join, by the squares' places (`y * width + x`): from the square that makes it (`from`) to the
 *  river square it joins (`to`), or into the water square it runs into as a mouth (`water`), or, with neither, a pool
 *  or a pond; and its `level` at its `from` end, and at its `to` end (`toLevel`), where it joins a river square.
 */
export type Link = {
  key: string;
  from: number;
  to: number | null;
  water: number | null;
  level: number;
  toLevel: number;
};

/**
 * Which way each course of `links` flows, by its key: 1 from its `from` end to its other, -1 the other way, and 0 where
 *  it's still, as a pool or a pond is, or where its ends are as far from where their network drains (a divide, or a
 *  link between two ways down that are as long as each other). A mouth into the sea runs into it; one into a lake (by
 *  `lake`) runs into it where its network has no mouth into the sea, and out of it where it has, as the lake drains
 *  through the river to the sea.
 */
export const flowsOf = (
  links: readonly Link[],
  lake: (at: number) => boolean
): Map<string, -1 | 0 | 1> => drainageOf(links, lake, false).flows;

/**
 * As many squares as `drainageOf` counts draining through a square, at most: past it, a square's count stops there
 *  (#1589). As far past the most a river's width is told by (`RIVER_WIDTHS`, 12) as keeps every width as it is, and
 *  short of where a great clump of river squares, as only a made map has, would count each square's whole upstream.
 */
export const DRAINAGE_CAP = 64;

/**
 * How the rivers of `links` drain (#1572): which way each course flows (`flows`, as `flowsOf` says), and how many river
 *  squares drain through each (`through`), itself and every one upstream of it, each counted once. A square's water
 *  flows into every neighbour a step nearer to where its network drains, so it's counted in each of them, and through a
 *  block of rivers, every square joined to every one beside it (as none is now, its network a tree, `joins.ts`, but
 *  links passed in still may be), no river's narrower downstream and none counts more
 *  than its network. A network meeting neither the sea nor a lake, which drains to its lowest square by the levels its
 *  courses give their ends, has 1 through each: where it goes is unknown, most likely through squares not yet seen, so
 *  it's no bigger anywhere, and how much drains through each square never hangs on the levels. With `counted` false (as
 *  `flowsOf` passes), it works out only the flows, and `through` is empty.
 */
export const drainageOf = (
  links: readonly Link[],
  lake: (at: number) => boolean,
  counted = true
): { flows: Map<string, -1 | 0 | 1>; through: Map<number, number> } => {
  const flows = new Map<string, -1 | 0 | 1>(),
    joined = new Map<number, number[]>(),
    // Each square's mouths: whether into the sea, by each.
    mouths = new Map<number, boolean[]>(),
    // Each square's level, the lowest any course gives its end there.
    levels = new Map<number, number>(),
    join = (a: number, b: number): void => {
      joined.set(a, [...(joined.get(a) ?? []), b]);
    },
    levelled = (at: number, level: number): void => {
      levels.set(at, Math.min(levels.get(at) ?? Infinity, level));
    };

  links.forEach(({ from, to, water, level, toLevel }) => {
    joined.set(from, joined.get(from) ?? []);
    levelled(from, level);

    if (to !== null) {
      // A square only ever at a course's far end has its level from there.
      levelled(to, toLevel);
      joined.set(to, joined.get(to) ?? []);
      join(from, to);
      join(to, from);
    }

    if (water !== null) {
      mouths.set(from, [...(mouths.get(from) ?? []), !lake(water)]);
    }
  });

  // How many squares each is from where its network drains.
  const distance = new Map<number, number>(),
    toSea = new Map<number, boolean>(),
    // Whether each square's network meets the sea or a lake.
    drains = new Map<number, boolean>();

  [...joined.keys()]
    .sort((a, b) => a - b)
    .forEach((start) => {
      if (distance.has(start)) {
        return;
      }

      // The network: every square joined to this one.
      const network = [start],
        seen = new Set([start]);

      for (let next = 0; next < network.length; next++) {
        (joined.get(network[next]!) ?? []).forEach((there) => {
          if (!seen.has(there)) {
            seen.add(there);
            network.push(there);
          }
        });
      }

      const seaward = network.filter((at) =>
          (mouths.get(at) ?? []).some(Boolean)
        ),
        lakeward = network.filter((at) => mouths.has(at)),
        lowest = network.reduce((low, at) =>
          (levels.get(at) ?? Infinity) < (levels.get(low) ?? Infinity)
            ? at
            : low
        ),
        sinks =
          seaward.length > 0
            ? seaward
            : lakeward.length > 0
            ? lakeward
            : [lowest],
        queue = [...sinks];

      sinks.forEach((at) => distance.set(at, 0));
      network.forEach((at) => {
        toSea.set(at, seaward.length > 0);
        drains.set(at, lakeward.length > 0);
      });

      for (let next = 0; next < queue.length; next++) {
        const at = queue[next]!,
          out = distance.get(at)! + 1;

        (joined.get(at) ?? []).forEach((there) => {
          if (!distance.has(there)) {
            distance.set(there, out);
            queue.push(there);
          }
        });
      }
    });

  links.forEach(({ key, from, to, water }) => {
    if (to !== null) {
      const a = distance.get(from)!,
        b = distance.get(to)!;

      flows.set(key, b < a ? 1 : a < b ? -1 : 0);
    } else if (water !== null) {
      // Into the sea, or into a lake its network drains to; out of a lake its network drains from to the sea.
      flows.set(key, !lake(water) || !toSea.get(from) ? 1 : -1);
    } else {
      flows.set(key, 0);
    }
  });

  // How many squares drain through each: itself and every square upstream of it, each counted once. From the furthest
  //  from where it drains in, each takes those draining into every neighbour a step further out, as its water flows
  //  into each of its nearer neighbours, so no river is narrower downstream. Along a single line of squares each takes
  //  on the set of the one above it rather than copying it, and a set is let go once every square it drains into has
  //  taken it, so a long river costs as much as its length.
  //  Past `DRAINAGE_CAP`, a square's set is `FULL`, which every square it drains into takes on in turn, so a great
  //  clump of river squares costs as much as its size, not its size squared.
  const FULL = new Set<number>(),
    upstream = new Map<number, Set<number>>(),
    through = new Map<number, number>(),
    stepOut = (at: number, by: number) => [
      ...new Set(
        (joined.get(at) ?? []).filter(
          (there) => distance.get(there) === distance.get(at)! + by
        )
      ),
    ],
    // How many squares are still to take each square's set.
    takers = new Map<number, number>(),
    furthestFirst = counted
      ? [...distance.keys()].sort(
          (a, b) => distance.get(b)! - distance.get(a)! || a - b
        )
      : [];

  furthestFirst.forEach((at) => {
    if (drains.get(at) !== true) {
      through.set(at, 1);

      return;
    }

    const feeders = stepOut(at, 1),
      only = feeders.length === 1 ? feeders[0]! : null;
    // Full, where any square draining into it is: past `DRAINAGE_CAP`, it's counted no further.
    let here = feeders.some((there) => upstream.get(there) === FULL)
      ? FULL
      : only !== null && takers.get(only) === 1
      ? upstream.get(only)!
      : new Set<number>();

    feeders.forEach((there) => {
      if (here !== FULL && upstream.get(there) !== here) {
        upstream.get(there)!.forEach((n) => here.add(n));
      }

      const left = takers.get(there)! - 1;

      takers.set(there, left);

      if (left === 0) {
        upstream.delete(there);
      }
    });

    if (here !== FULL) {
      here.add(at);

      if (here.size >= DRAINAGE_CAP) {
        here = FULL;
      }
    }

    upstream.set(at, here);
    takers.set(at, stepOut(at, -1).length);
    through.set(at, here === FULL ? DRAINAGE_CAP : here.size);
  });

  return { flows, through };
};

export default flowsOf;
