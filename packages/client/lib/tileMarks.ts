import { isSeen } from './tileFacts';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import { TileMarkLook } from './tileMarkLook';
import { Tile } from '@civ-clone/ui-protocol/types';

/**
 * A tile as a mark is given it: the page's, with whatever fields its game's plugins have it sent (`deposit`), read
 *  without a cast.
 */
export type MarkedTile = Tile & { readonly [field: string]: unknown };

/**
 * A mark a game's plugin puts on a tile, on both maps: a deposit, say. `mark` says how it looks for a tile, from what
 *  the tile's data carries, or `null` for one it doesn't mark. Read whenever the tile is drawn, so it should be cheap.
 *  The maps know nothing of what it means. Each is a small badge in the tile's lower left corner, the next beside it, in
 *  `order`, lowest first, as many as fit across the tile; or, on the 2D map in a pack that has the look's `sprite`, drawn
 *  over the tile as a special is, and on the 3D map, with the look's `special`, as that. One drawn so has its badge as
 *  well only while the player has the icons shown (`tileIcons`). On the 2D map a badge is over the land and the yields
 *  and under the units and cities; on the city screen's, over those too.
 *  Register marks as the game starts: one registered later shows on a tile as it's next drawn.
 */
export type TileMark = {
  order: number;
  mark: (tile: MarkedTile) => TileMarkLook | null;
};

export const tileMarks = new Registry<TileMark>('tile mark', (entry, id) => {
  const { order, mark } = (entry ?? {}) as Partial<TileMark>;

  if (!Number.isFinite(order)) {
    throw new TypeError(`${id}'s order must be a number.`);
  }

  if (typeof mark !== 'function') {
    throw new TypeError(`${id} must have a mark function.`);
  }
});

// The entries in order, kept as the registry changes rather than sorted afresh for every tile drawn.
let sorted: [string, TileMark][] = [];

// The entries, and the looks, that have failed, each said once rather than for every tile drawn: again once they change.
const failed = new Set<string>();

tileMarks.onChange((): void => {
  failed.clear();
  sorted = tileMarks.entries().sort(([, a], [, b]) => a.order - b.order);
});

const failedOnce = (id: string, error: unknown): void => {
  if (!failed.has(id)) {
    failed.add(id);
    console.error(`The tile mark ${id} couldn't be drawn:`, error);
  }
};

/** Whether any mark is registered: with none, the maps ask nothing of a tile. */
export const hasTileMarks = (): boolean => sorted.length > 0;

/**
 * `tile`'s marks, in order. One that fails, or gives something that isn't a look, is logged once and left out, so the
 *  rest are drawn. None on a tile never seen.
 */
export const tileMarksFor = (tile: Tile): TileMarkLook[] =>
  !isSeen(tile)
    ? []
    : sorted.flatMap(([id, { mark }]) => {
        try {
          const look = mark(tile as MarkedTile);

          if (look === null || look === undefined) {
            return [];
          }

          if (typeof look.id !== 'string' || typeof look.draw !== 'function') {
            throw new TypeError('it has no id, or nothing to draw it.');
          }

          const names = look.sprite?.name;

          if (
            look.sprite !== undefined &&
            typeof names !== 'string' &&
            !(
              Array.isArray(names) &&
              names.length > 0 &&
              names.every((name) => typeof name === 'string')
            )
          ) {
            throw new TypeError('its sprite has no name.');
          }

          const insteadOf = look.sprite?.insteadOf;

          if (
            insteadOf !== undefined &&
            (!Array.isArray(insteadOf) ||
              !insteadOf.every((name) => typeof name === 'string'))
          ) {
            throw new TypeError(
              "its sprite's insteadOf must be a list of specials' names."
            );
          }

          if (
            look.special !== undefined &&
            (typeof look.special !== 'string' ||
              !/^[A-Z]\w*$/.test(look.special))
          ) {
            throw new TypeError("its special must be a feature's class name.");
          }

          return [look];
        } catch (error) {
          failedOnce(id, error);

          return [];
        }
      });

/** Draws `look` onto `context` in the square `size` px across at `x`, `y`, and nowhere else. One that fails is logged once. */
export const drawTileMark = (
  context: CanvasRenderingContext2D,
  look: TileMarkLook,
  x: number,
  y: number,
  size: number
): void => {
  context.save();

  try {
    context.beginPath();
    context.rect(x, y, size, size);
    context.clip();
    context.translate(x, y);
    context.scale(size, size);
    look.draw(context);
  } catch (error) {
    failedOnce(look.id, error);
  } finally {
    context.restore();
  }
};
