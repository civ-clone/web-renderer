// Which of the links between squares with roads or railroads the 3D map draws (docs/3d-renderer.md §5.4). Each square
//  with a road joins every neighbour with one in the rules, so countryside built up with roads, as the AI's is, would
//  be a lattice of links criss-crossing every square. The map draws only enough of them that every square with one is
//  reached, as those it joins in the rules are: the fewest that do, the cheapest first, so it's a few long roads with
//  branches, as a road network grows, not a lattice. Those into a city are always drawn: it's where roads go. Pure:
//  `Land` gives it the links and their costs, by its squares' numbers, and draws only the joins it keeps.

/**
 * A link between two squares, by their numbers (from 0 to one fewer than the squares there are), as it costs to draw,
 *  and whether it's drawn whatever it costs.
 */
export type RouteLink = {
  a: number;
  b: number;
  cost: number;
  always: boolean;
};

/** The key of the link between the squares numbered `a` and `b`, whichever way round, of `count` squares. */
export const linkKey = (a: number, b: number, count: number): number =>
  Math.min(a, b) * count + Math.max(a, b);

/**
 * The links drawn of `links` (by `linkKey`), between `count` squares: those always drawn, and of the rest, the
 *  cheapest that join squares not yet joined by those drawn, so each set of squares joined in the rules is joined as
 *  one with as little as it takes, with no way round in a loop but through a city. Ties by their keys, so it's the same
 *  however they're given.
 */
export const drawnLinks = (
  links: readonly RouteLink[],
  count: number
): Set<number> => {
  const parent = new Int32Array(count).map((_, index) => index),
    root = (square: number): number => {
      let at = square;

      while (parent[at] !== at) {
        // Halving the way up as it goes, so it stays short.
        parent[at] = parent[parent[at]!]!;
        at = parent[at]!;
      }

      return at;
    },
    join = (a: number, b: number): boolean => {
      const ra = root(a),
        rb = root(b);

      if (ra === rb) {
        return false;
      }

      parent[Math.max(ra, rb)] = Math.min(ra, rb);

      return true;
    },
    drawn = new Set<number>(),
    keys = links.map(({ a, b }) => linkKey(a, b, count)),
    rest: number[] = [];

  links.forEach(({ a, b, always }, index) => {
    if (always) {
      join(a, b);
      drawn.add(keys[index]!);
    } else {
      rest.push(index);
    }
  });

  rest
    .sort(
      (one, other) =>
        links[one]!.cost - links[other]!.cost || keys[one]! - keys[other]!
    )
    .forEach((index) => {
      if (join(links[index]!.a, links[index]!.b)) {
        drawn.add(keys[index]!);
      }
    });

  return drawn;
};

/** A fraction from 0 to 1 of the link `key`'s own, the same wherever it's asked for. */
export const linkFraction = (key: number): number => {
  let hash = Math.imul(key % 0x100000000 ^ 0x811c9dc5, 0x01000193);

  hash = Math.imul(
    hash ^ Math.floor(key / 0x100000000) ^ (hash >>> 15),
    0x2c1b3c6d
  );
  hash = Math.imul(hash ^ (hash >>> 12), 0x297a2d39);

  return ((hash ^ (hash >>> 15)) >>> 0) / 0x100000000;
};

/** How much less a link along a trunk costs than any other, as a share: trunks are drawn first. */
export const TRUNK = 0.4;

/** How often a trunk runs, in rows and in columns: every third, or as near as fits round the world evenly. */
export const TRUNK_EVERY = 3;

/**
 * Whether the row or column numbered `index`, of `span`, is a trunk's: every `TRUNK_EVERY`th where that divides
 *  `span`, and otherwise as many as fit `TRUNK_EVERY` or more apart, as evenly as they go round, so no two meet at the
 *  world's seam two apart or less (on Civ1's world 80 wide, 78 and 0 would be, by every third alone; on one 52 wide,
 *  51 and 0).
 */
export const trunkLine = (index: number, span: number): boolean => {
  const lines = Math.max(1, Math.floor(span / TRUNK_EVERY));

  return (index * lines) % span < lines;
};

/**
 * How much less a link between two squares with railroads costs, as a share: less than any road's, so each railroad is
 *  joined along its own links before any road's, and none of its squares is left with no link of its railroad's drawn,
 *  as a railroad's drawn only along its links. Links into a city come first of all.
 */
export const RAIL = 0.1;

/** How much more a link costs at most, as a share, a seeded way: so links of the same cost aren't chosen in rows. */
export const LINK_JITTER = 0.3;

/**
 * Whether the link from the square at (`x`, `y`) to its neighbour `offset` away runs along a trunk, on a square grid
 *  `width` by `height`: along a trunk's row (no offset down) or column (none across), as `trunkLine` has them. On other
 *  grids, whose rows don't run straight, none does.
 */
export const onTrunk = (
  x: number,
  y: number,
  offset: readonly [number, number],
  square: boolean,
  [width, height]: readonly [number, number]
): boolean => {
  const [du, dv] = offset;

  return (
    square &&
    ((dv === 0 && du !== 0 && trunkLine(y, height)) ||
      (du === 0 && dv !== 0 && trunkLine(x, width)))
  );
};

/**
 * What drawing a link costs: how far apart its squares' middles are (`distance`), as a share of how far the nearest
 *  neighbour is, so a link across a corner costs more than one across an edge, on any grid; less along a trunk
 *  (`onTrunk`), so long straight roads are drawn first and the rest branch from them; far less between railroads
 *  (`RAIL`); and a little more, as `seed` (the link's own) has it.
 */
export const linkCost = (
  distance: number,
  trunk: boolean,
  rail: boolean,
  seed: number
): number =>
  distance * (trunk ? TRUNK : 1) * (rail ? RAIL : 1) * (1 + seed * LINK_JITTER);
