// Which river squares' rivers join on the 3D map (#1903). Civ1 and Civ2 say which squares have a river, not where it
//  runs, and the 2D map joins each to every neighbour with a river or water across an edge. Drawn as channels, that's
//  a ring round a sliver of land wherever three river squares each touch the other two, as they often do on the hex
//  grid, a mesh of channels through a bigger clump, and a mouth into every square of sea beside a square by the coast.
//
// So each network of river squares, joined as they touch, is joined as a river is: as a tree, with one mouth.
// - **Its mouth:** into the sea, where any of it meets the sea; or into a lake it meets; or, meeting neither, none. From
//   the square by that water that makes the longest river, the furthest any of the network is from it, into the square
//   of that water most straight on from the way the river comes to it.
// - **Its course:** from the mouth's square, on through the network, each square on to the neighbour most straight on
//   from the way the river came to it that's not yet joined, and back to take in any left, so a clump is a few long
//   rivers rather than many short ones. With no water, from the square that makes the longest river beside a square
//   never seen, which it may run on into, or of all of it.
// - **Lakes:** each other lake it meets joined once, at the first square beside it the course comes to.
// Pure: relief (`relief.ts`) lays out the courses on what this keeps.

/** A step from a square to one beside it, as relief lists them: how far across and down, and that square's place. */
export type Step = [dx: number, dy: number, there: number];

/** What's across a step: a river square, the sea, or a lake, by which body of water it is. */
export type Across = { river: true } | { river: false; lake: number | null };

/**
 * The most squares of a network looked at as its mouth's, or its start's, by how long a river each makes: past it, the
 *  first that many, by place, as only a made map has a network that big.
 */
export const MOST_LOOKED_AT = 32;

/**
 * Of each river square's steps (`stepsOf`, by place, each by its key), those its river keeps (#1903): every network of
 *  them joined as a tree, with one mouth, into the sea where it meets it, or else into a lake, and joined once to each
 *  other lake it meets. `across` says what each step's to; `beside` whether a square has one never seen beside it; and
 *  `way` which way a step runs on the ground (not a unit long).
 */
export const joinsOf = (
  stepsOf: ReadonlyMap<number, ReadonlyMap<string, Step>>,
  across: (there: number) => Across,
  beside: (at: number) => boolean,
  way: (at: number, step: Step) => readonly [number, number]
): Map<number, Map<string, Step>> => {
  const kept = new Map<number, Map<string, Step>>(),
    done = new Set<number>(),
    // Each square's river neighbours, by place, each with its steps to it.
    riversOf = (at: number): [number, Step][] =>
      [...(stepsOf.get(at)?.values() ?? [])]
        .filter((step) => across(step[2]).river)
        .map((step): [number, Step] => [step[2], step]),
    keep = (at: number, key: string, step: Step): void => {
      const steps = kept.get(at) ?? new Map<string, Step>();

      steps.set(key, step);
      kept.set(at, steps);
    },
    keyOf = (step: Step): string => `${step[0]},${step[1]}`,
    // How far the furthest of `network` is from `start`, in steps.
    reach = (start: number, network: ReadonlySet<number>): number => {
      const far = new Map([[start, 0]]),
        queue = [start];
      let most = 0;

      for (let next = 0; next < queue.length; next++) {
        const at = queue[next]!;

        riversOf(at).forEach(([there]) => {
          if (network.has(there) && !far.has(there)) {
            far.set(there, far.get(at)! + 1);
            most = Math.max(most, far.get(there)!);
            queue.push(there);
          }
        });
      }

      return most;
    },
    // Of `candidates`, the one that makes the longest river, and the first by place where two make one as long. Past
    //  `MOST_LOOKED_AT`, that many spread evenly through them, by place, so a big network's not only looked at along its
    //  top.
    longest = (candidates: number[], network: ReadonlySet<number>): number =>
      (candidates.length <= MOST_LOOKED_AT
        ? candidates
        : Array.from(
            { length: MOST_LOOKED_AT },
            (_, n) =>
              candidates[Math.floor((n * candidates.length) / MOST_LOOKED_AT)]!
          )
      )
        .map((at): [number, number] => [at, reach(at, network)])
        .reduce((best, each) => (each[1] > best[1] ? each : best))[0],
    dot = (a: readonly [number, number], b: readonly [number, number]) =>
      a[0] * b[0] + a[1] * b[1],
    unit = ([u, v]: readonly [number, number]): [number, number] => {
      const length = Math.hypot(u, v);

      // Ways that cancel out, as a neck of land's two coasts' do, to within rounding: none.
      return length < 1e-9 ? [0, 0] : [u / length, v / length];
    };

  [...stepsOf.keys()]
    .sort((a, b) => a - b)
    .forEach((origin) => {
      if (done.has(origin)) {
        return;
      }

      // The network, by place.
      const network = new Set([origin]),
        walk = [origin];

      for (let next = 0; next < walk.length; next++) {
        riversOf(walk[next]!).forEach(([there]) => {
          if (!network.has(there) && stepsOf.has(there)) {
            network.add(there);
            walk.push(there);
          }
        });
      }

      network.forEach((at) => done.add(at));

      const squares = [...network].sort((a, b) => a - b),
        waterOf = (at: number, lake: boolean): Step[] =>
          [...(stepsOf.get(at)?.values() ?? [])]
            .filter((step) => {
              const there = across(step[2]);

              return !there.river && (there.lake !== null) === lake;
            })
            // By place, then by way, so which is first where two would do as well hangs on neither the order the
            //  topology lists its directions in nor the order they're found.
            .sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]),
        bySea = squares.filter((at) => waterOf(at, false).length > 0),
        byLake = squares.filter((at) => waterOf(at, true).length > 0),
        intoLake = bySea.length === 0 && byLake.length > 0,
        mouthed = intoLake ? byLake : bySea,
        unseen = squares.filter(beside),
        start = longest(
          mouthed.length > 0 ? mouthed : unseen.length > 0 ? unseen : squares,
          network
        ),
        // The ways the mouth's square could run into its water: the river comes to it from the other way.
        mouths = mouthed.length > 0 ? waterOf(start, intoLake) : [],
        from: [number, number] =
          mouths.length > 0
            ? unit(
                mouths.reduce<[number, number]>(
                  ([u, v], step) => {
                    const [su, sv] = unit(way(start, step));

                    return [u - su, v - sv];
                  },
                  [0, 0]
                )
              )
            : [0, 0],
        joined = new Set([start]),
        // Each square on the course, and the way the river came to it, last first.
        stack: [number, [number, number]][] = [[start, from]],
        // The way the river leaves the mouth's square, by the first it comes from.
        first: { way: [number, number] | null } = { way: null },
        lakesJoined = new Set<number>();

      while (stack.length > 0) {
        const [at, came] = stack[stack.length - 1]!,
          onward = riversOf(at)
            .filter(([there]) => network.has(there) && !joined.has(there))
            .map(([there, step]): [number, Step, number] => [
              there,
              step,
              dot(unit(way(at, step)), came),
            ])
            // Most straight on first, and the first by place where two are as straight.
            .sort((a, b) => b[2] - a[2] || a[0] - b[0]);

        if (onward.length === 0) {
          stack.pop();

          continue;
        }

        const [there, step] = onward[0]!,
          on = unit(way(at, step));

        if (at === start && first.way === null) {
          first.way = on;
        }

        joined.add(there);
        // Both ends keep it, as each leaves its square the way its river goes through it: this step, and the one back
        //  (on a world so small it wraps to the same square either way, only that way, not round the world too).
        keep(at, keyOf(step), step);

        const back =
          stepsOf.get(there)!.get(`${-step[0]},${-step[1]}`) ??
          [...stepsOf.get(there)!.values()].find((each) => each[2] === at)!;

        keep(there, keyOf(back), back);
        stack.push([there, on]);
      }

      // Its mouth: the way most straight on from the river coming to it, so away from the first square it comes from.
      if (mouths.length > 0) {
        const comes: [number, number] =
            first.way === null ? [0, 0] : [-first.way[0], -first.way[1]],
          mouth = mouths
            .map((step): [Step, number] => [
              step,
              dot(unit(way(start, step)), comes),
            ])
            // The first by place, and by way, where two are as straight on (`waterOf`).
            .reduce((best, each) =>
              each[1] > best[1] + 1e-9 ? each : best
            )[0];

        keep(start, keyOf(mouth), mouth);

        const into = across(mouth[2]);

        if (!into.river && into.lake !== null) {
          lakesJoined.add(into.lake);
        }
      }

      // Each other lake it meets, once: from the first square by it, by place.
      squares.forEach((at) =>
        waterOf(at, true).forEach((step) => {
          const into = across(step[2]);

          if (
            !into.river &&
            into.lake !== null &&
            !lakesJoined.has(into.lake)
          ) {
            lakesJoined.add(into.lake);
            keep(at, keyOf(step), step);
          }
        })
      );

      // A square on its own, with no water beside it, keeps none, as before: a pool or a pond.
      squares.forEach((at) => {
        if (!kept.has(at)) {
          kept.set(at, new Map());
        }
      });
    });

  return kept;
};

export default joinsOf;
