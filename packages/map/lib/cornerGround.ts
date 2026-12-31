// The ground of a tileset that draws it by corners (`families.base.corners`, Civ3's): which pictures meet on a tile, and
//  where. Each picture is a tile's size, but its four corners are the middles of four tiles, so it lies across a quarter
//  of each. A tile draws its own quarter of the four round it, cut to its diamond, so it's drawn, redrawn and hidden on
//  its own as any other tile is.

import {
  GroundCorners,
  TilesetDescriptor,
  expandName,
} from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import { NeighbourDirection, Tile } from '@civ-clone/ui-protocol/types';
import { isSea, isSeen } from '@civ-clone/ui-client/lib/tileFacts';
import squareHash from './squareHash';

/** A picture of the ground: its sprite, and where its top left corner goes, in the tileset's own px from the tile's. */
export type GroundCorner = { at: { x: number; y: number }; sprite: string };

// The four pictures that meet on a tile, each centred on one of its corners: which way each of the picture's own four
//  tiles is from it, `null` for the tile itself, and where the picture goes, in tiles. On the staggered isometric grid,
//  whose tiles meet four to a corner.
const pictures: {
  tiles: (NeighbourDirection | null)[];
  across: number;
  down: number;
}[] = [
  // Its own north, west, east and south.
  { tiles: ['n', 'nw', 'ne', null], across: 0, down: -0.5 },
  { tiles: ['ne', null, 'e', 'se'], across: 0.5, down: 0 },
  { tiles: [null, 'sw', 'se', 's'], across: 0, down: 0.5 },
  { tiles: ['nw', 'w', null, 'sw'], across: -0.5, down: 0 },
];

/** A land terrain's ground, as the tileset calls it: its own, or the one it's drawn over (`base.under`). */
export const landGround = (
  { terrain: { _: terrain } }: Tile,
  { families: { base }, names }: TilesetDescriptor
): string => {
  const name = base.under?.[terrain] ?? terrain;

  return names.terrain[name] ?? name.toLowerCase();
};

// A tile's ground, by that tile alone, so that the four tiles round a corner all pick one picture for it. Water is coast
//  where the engine says so, as the sheets have land beside no other water. `null` for a tile not seen, or past an edge
//  of the world.
const groundOf = (
  tile: Tile,
  tileset: TilesetDescriptor,
  { water }: GroundCorners
): string | null =>
  !isSeen(tile)
    ? null
    : isSea(tile)
    ? tile.isCoast
      ? water.coast
      : water.named?.[tile.terrain._] ?? water.open
    : tile.isLand
    ? landGround(tile, tileset)
    : null;

const named = new WeakMap<GroundCorners, Map<string, string[]>>();

/**
 * Every picture of `grounds`, those to the north, west, east and south of it, any of which meets those round it: one
 *  from each sheet that has them all, or more where one ground is on a sheet of its own (`uniform`), or the one put
 *  together for them when no sheet has.
 */
export const cornerSprites = (
  corners: GroundCorners,
  grounds: readonly string[]
): readonly string[] => {
  const known = named.get(corners) ?? new Map<string, string[]>(),
    key = grounds.join('-'),
    kept = known.get(key);

  named.set(corners, known);

  if (kept !== undefined) {
    return kept;
  }

  const [first] = grounds,
    uniform = grounds.every((ground) => ground === first)
      ? corners.uniform?.[first!]
      : undefined,
    sprites = Object.entries(corners.sheets)
      // A ground a sheet has twice is two kinds of it, whose edges with another ground don't meet. Which kind a tile is
      //  can't be told from one picture, so such a sheet is only for that ground alone.
      .filter(([sheet, has]) =>
        uniform === undefined
          ? new Set(has).size === has.length
          : sheet === uniform
      )
      .flatMap(([sheet, has]) =>
        grounds
          .reduce<string[]>(
            (all, ground) =>
              all.flatMap((digits) =>
                has.flatMap((name, digit) =>
                  name === ground ? [`${digits}${digit}`] : []
                )
              ),
            ['']
          )
          .map((digits) => expandName(corners.sprite, { sheet, digits }))
      );

  if (sprites.length === 0) {
    sprites.push(expandName(corners.composed, { grounds: key }));
  }

  known.set(key, sprites);

  return sprites;
};

/** The four pictures of the ground that meet on `tile`, a seen one. */
export const cornerGround = (
  tile: Tile,
  tileset: TilesetDescriptor,
  corners: GroundCorners,
  neighbour: (direction: NeighbourDirection) => Tile
): GroundCorner[] =>
  pictures.map(({ tiles, across, down }) => {
    const round = tiles.map((way) => (way === null ? tile : neighbour(way))),
      grounds = round.map((tile) => groundOf(tile, tileset, corners)),
      // What isn't seen is drawn as if it were the first of them that is, which is the same for each tile that draws a
      //  part of this picture, and gives nothing away. The tile itself is seen.
      first = grounds.findIndex((ground) => ground !== null),
      seen = grounds[first]!,
      sprites = cornerSprites(
        corners,
        grounds.map((ground) => ground ?? seen)
      ),
      // Picked by where that same tile is in the world, and which of the four it is: again the same for each tile, and
      //  on the city screen's map, which knows where its tiles are in the world but not where one not seen would be.
      { x, y } = round[first]!.worldPosition ?? round[first]!;

    return {
      at: {
        x: across * tileset.tile.width,
        y: down * tileset.tile.height,
      },
      // A hash is under 1, so it's one of them.
      sprite:
        sprites[Math.floor(squareHash(x, y, 5 + first) * sprites.length)]!,
    };
  });

export default cornerGround;
