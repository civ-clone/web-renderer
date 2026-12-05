// Lakes on the 3D map (#1509): water the engine says is the sea's, as Civ1 and Civ2 have no lakes of their own, but
//  that's a small body closed in by land, so it's drawn as a lake rather than as the sea (`water.ts`), in the same
//  water as rivers and ponds (`riverMaterial.ts`).

/**
 * How deep a lake's floor is under the middle of each of its squares beside land, in world units: deeper than the
 *  sea's at its shore (`seaFloor`), as most of a lake that size is at its shore, so it shelves from its banks to its
 *  middle rather than lying flat. No deeper, or the land round a small lake falls steeply enough to be rock. Further
 *  from land (a 3×3 lake's middle), as deep as the sea is as far out, where that's deeper (#1530).
 */
export const LAKE_FLOOR = -0.05;

/** The most squares a lake is: a body of water any bigger is the sea's, however closed in. */
export const LAKE_MOST = 9;

/**
 * Which squares are a lake, by their place (`y * width + x`): each body of water, its squares joined as the topology's
 *  neighbours join them (`neighbours`, by place), that's no more than `most` squares, and has no square never seen
 *  (`unknown`) beside it, as that could be more of it, or the sea's, nor a square at the edge of a world that doesn't
 *  wrap there (`atEdge`), as the sea could carry on past it (#1531). Water is `water`, by place.
 */
export const lakesOf = (
  water: readonly boolean[],
  unknown: readonly boolean[],
  neighbours: (at: number) => readonly number[],
  atEdge: (at: number) => boolean = () => false,
  most = LAKE_MOST
): boolean[] => {
  const lake = water.map(() => false),
    looked = water.map(() => false);

  water.forEach((isWater, start) => {
    if (!isWater || looked[start]) {
      return;
    }

    // The whole body, walked out from here, and whether it's closed in.
    const body = [start];
    let closed = true;

    looked[start] = true;

    for (let next = 0; next < body.length; next++) {
      if (atEdge(body[next]!)) {
        closed = false;
      }

      neighbours(body[next]!).forEach((at) => {
        if (unknown[at]) {
          closed = false;
        } else if (water[at] && !looked[at]) {
          looked[at] = true;
          body.push(at);
        }
      });
    }

    if (closed && body.length <= most) {
      body.forEach((at) => {
        lake[at] = true;
      });
    }
  });

  return lake;
};

export default lakesOf;
