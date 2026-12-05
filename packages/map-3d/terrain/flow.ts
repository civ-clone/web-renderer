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
): Map<string, -1 | 0 | 1> => drainageOf(links, lake).flows;

/**
 * How the rivers of `links` drain (#1572): which way each course flows (`flows`, as `flowsOf` says), and how many river
 *  squares drain through each (`through`), itself and every one upstream of it. Each square drains on through one
 *  neighbour a step nearer to where its network drains, the first by its place where there are several, so a block of
 *  rivers, every square joined to every one beside it, still drains as a tree; a square with none (where its network
 *  drains, or a divide) drains no further. A network meeting neither the sea nor a lake, which drains to its lowest
 *  square by the levels its courses give their ends, has 1 through each: where it goes is unknown, most likely through
 *  squares not yet seen, so it's no bigger anywhere, and how much drains through each square never hangs on the levels.
 */
export const drainageOf = (
  links: readonly Link[],
  lake: (at: number) => boolean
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

  // How many squares drain through each: from the furthest from where it drains in, each adding its own to the one it
  //  drains on through. A square with more than one nearer neighbour flows into each of them, so the others are
  //  raised to at least its count too, and no river is narrower downstream.
  const through = new Map<number, number>(),
    floor = new Map<number, number>(),
    furthestFirst = [...distance.keys()].sort(
      (a, b) => distance.get(b)! - distance.get(a)! || a - b
    );

  furthestFirst.forEach((at) => {
    const here = Math.max((through.get(at) ?? 0) + 1, floor.get(at) ?? 0),
      out = distance.get(at)! - 1,
      [on, ...others] = (joined.get(at) ?? [])
        .filter((there) => distance.get(there) === out)
        .sort((a, b) => a - b);

    through.set(at, here);

    if (on !== undefined && drains.get(at) === true) {
      through.set(on, (through.get(on) ?? 0) + here);
      others.forEach((there) =>
        floor.set(there, Math.max(floor.get(there) ?? 0, here))
      );
    }
  });

  return { flows, through };
};

export default flowsOf;
