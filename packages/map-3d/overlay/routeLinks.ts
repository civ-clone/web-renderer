// Which of the links between squares with roads or railroads the 3D map draws (docs/3d-renderer.md §7.3). Each square
//  with a road joins every neighbour with one in the rules, so countryside built up with roads, as the AI's is, would
//  be a lattice of links criss-crossing every square. The map draws only enough of them that every square with one is
//  reached, as those it joins in the rules are: the fewest that do, the cheapest first, so it's a few long roads with
//  branches, as a road network grows, not a lattice. Those into a city are always drawn: it's where roads go. Pure:
//  `Land` gives it the links and their costs, and draws only the joins it keeps.

/** A link between two squares, by their keys (`x,y`), as it costs to draw, and whether it's drawn whatever it costs. */
export type RouteLink = {
  a: string;
  b: string;
  cost: number;
  always: boolean;
};

/** The key of the link between the squares `a` and `b`, whichever way round. */
export const linkKey = (a: string, b: string): string =>
  a < b ? `${a}|${b}` : `${b}|${a}`;

/**
 * The links drawn of `links` (by `linkKey`): those always drawn, and of the rest, the cheapest that join squares not
 *  yet joined by those drawn, so each set of squares joined in the rules is joined as one with as little as it takes,
 *  with no way round in a loop but through a city. Ties by their keys, so it's the same however they're given.
 */
export const drawnLinks = (links: readonly RouteLink[]): Set<string> => {
  const parent = new Map<string, string>(),
    root = (key: string): string => {
      let at = key;

      while (parent.has(at) && parent.get(at) !== at) {
        const up = parent.get(at)!;

        // Halving the way up as it goes, so it stays short.
        parent.set(at, parent.get(up) ?? up);
        at = up;
      }

      return at;
    },
    join = (a: string, b: string): boolean => {
      const ra = root(a),
        rb = root(b);

      if (ra === rb) {
        return false;
      }

      parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb);

      return true;
    },
    drawn = new Set<string>();

  links
    .filter(({ always }) => always)
    .forEach(({ a, b }) => {
      join(a, b);
      drawn.add(linkKey(a, b));
    });

  links
    .filter(({ always }) => !always)
    .map((link) => ({ ...link, key: linkKey(link.a, link.b) }))
    .sort((one, other) =>
      one.cost !== other.cost
        ? one.cost - other.cost
        : one.key < other.key
        ? -1
        : one.key > other.key
        ? 1
        : 0
    )
    .forEach(({ a, b, key }) => {
      if (join(a, b)) {
        drawn.add(key);
      }
    });

  return drawn;
};

/** A fraction from 0 to 1 of the link `key`'s own (FNV-1a over its characters), the same wherever it's asked for. */
export const linkFraction = (key: string): number => {
  let hash = 0x811c9dc5;

  for (let index = 0; index < key.length; index++) {
    hash = Math.imul(hash ^ key.charCodeAt(index), 0x01000193);
  }

  return (hash >>> 0) / 0x100000000;
};

/** How much less a link along a trunk costs than any other, as a share: trunks are drawn first. */
export const TRUNK = 0.4;

/** How often a trunk runs, in rows and in columns: every third. */
export const TRUNK_EVERY = 3;

/** How much more a link costs at most, as a share, a seeded way: so links of the same cost aren't chosen in rows. */
export const LINK_JITTER = 0.3;

/**
 * What drawing the link from the square at (`x`, `y`) to its neighbour `offset` away costs: how far apart they are,
 *  by the offset, so a diagonal costs more than a square beside it; less along a trunk, a row (no offset across) every
 *  `TRUNK_EVERY` rows or a column (none down) every `TRUNK_EVERY` columns, so long straight roads are drawn first and
 *  the rest branch from them; and a little more, as `seed` (the link's own) has it.
 */
export const linkCost = (
  x: number,
  y: number,
  offset: readonly [number, number],
  seed: number
): number => {
  const [du, dv] = offset,
    trunk =
      (dv === 0 && du !== 0 && y % TRUNK_EVERY === 0) ||
      (du === 0 && dv !== 0 && x % TRUNK_EVERY === 0);

  return Math.hypot(du, dv) * (trunk ? TRUNK : 1) * (1 + seed * LINK_JITTER);
};
