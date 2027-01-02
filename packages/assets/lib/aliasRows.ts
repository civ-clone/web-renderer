import { SpriteAliases } from './pluginArt';

// What makes up a game's own list of pictures to borrow (`spriteAliases`), from rows of `[theirs, ...ours]`: the picture
//  a pack has, and each of the classes that borrow it.

type Rows = readonly (readonly [string, ...string[]])[];

// Each grid's edges, and what its packs put between two of them.
const grids: [string[], string][] = [
    [['n', 'e', 's', 'w'], ''],
    [['ne', 'se', 'sw', 'nw'], '-'],
    [['ne', 'e', 'se', 'sw', 'w', 'nw'], '-'],
  ],
  // Every choice of `edges`, in order.
  choices = (edges: string[]): string[][] =>
    edges.reduce<string[][]>(
      (chosen, edge) => [...chosen, ...chosen.map((some) => [...some, edge])],
      [[]]
    ),
  // The end of the name of each picture of a terrain.
  endings = [
    ...new Set([
      ...grids.flatMap(([edges, join]) =>
        choices(edges).map((some) =>
          some.length === 0 ? '' : `_${some.join(join)}`
        )
      ),
      '_v1',
      '_v2',
      '_flavour_1',
      '_flavour_2',
    ]),
  ];

/** A picture in `directory` for each of `rows`' classes. */
export const aliasesFor = (directory: string, rows: Rows): SpriteAliases =>
  Object.fromEntries(
    rows.flatMap(([target, ...names]) =>
      names.map((name) => [
        `${directory}/${name.toLowerCase()}`,
        `${directory}/${target}`,
      ])
    )
  );

/** Every picture of each of `rows`' terrains, which join to more of themselves on any of their edges. */
export const groundAliasesFor = (rows: Rows): SpriteAliases =>
  Object.fromEntries(
    rows.flatMap(([target, ...names]) =>
      names.flatMap((name) =>
        endings.map((ending) => [
          `terrain/${name.toLowerCase()}${ending}`,
          `terrain/${target}${ending}`,
        ])
      )
    )
  );
