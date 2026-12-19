import { Registry } from '@civ-clone/ui-platform/lib/registry';
import { City, Tile } from '@civ-clone/ui-protocol/types';
import { PicturedText } from './shownLines';

/** What a row says: words, with a picture before them where that helps. Or a DOM page's plugin draws that itself. */
export type SquareTooltipText = string | PicturedText | Node;

/** A row of a tooltip: what it's about, and what it says. */
export type SquareTooltipRow = [
  label: SquareTooltipText,
  value: SquareTooltipText
];

/**
 * What a provider can ask about the square, worked out only if it asks: `holder()` is the city whose territory
 *  (`City.territory`) takes in the square, as the page knows the cities, or none. Who holds it, whether or not the
 *  city is known, is the square's own `holder`.
 */
export type SquareTooltipContext = {
  holder(): City | null;
};

const noContext: SquareTooltipContext = { holder: () => null };

/**
 * Rows a game's plugin adds to the tooltip over a map square (#1992), such as who holds it. `rows` gets the square as
 *  the page last saw it, the id of the player looking, and what else it can ask (`context`), and gives the rows to add,
 *  or none. They follow the square's
 *  own rows, in `order`, lowest first. A square never seen has no tooltip, so `rows` is never asked about one.
 */
export type SquareTooltipRows = {
  order: number;
  rows: (
    tile: Tile,
    playerId: string | null,
    context: SquareTooltipContext
  ) => SquareTooltipRow[];
};

export const squareTooltipRows = new Registry<SquareTooltipRows>(
  'square tooltip rows',
  (entry, id): void => {
    const { order, rows } = (entry ?? {}) as Partial<SquareTooltipRows>;

    if (!Number.isFinite(order)) {
      throw new TypeError(`${id}'s order must be a number.`);
    }

    if (typeof rows !== 'function') {
      throw new TypeError(`${id} must have a rows function.`);
    }
  }
);

// The entries in order, kept as the registry changes rather than sorted afresh each time a tooltip opens.
let sorted: [string, SquareTooltipRows][] = [];

// The entries that have failed, each said once rather than each time a tooltip opens: again once the entries change.
const failed = new Set<string>();

squareTooltipRows.onChange((): void => {
  failed.clear();
  sorted = squareTooltipRows
    .entries()
    .sort(([, a], [, b]) => a.order - b.order);
});

const isNode = (value: unknown): value is Node =>
  typeof Node !== 'undefined' && value instanceof Node;

// A picture there's something to draw of, or none.
const isPicture = (value: unknown): boolean =>
  value === undefined ||
  ['yield', 'sprite'].some(
    (key) =>
      typeof (value as { [key: string]: unknown } | null)?.[key] === 'string'
  );

const isText = (value: unknown): value is SquareTooltipText =>
  typeof value === 'string' ||
  isNode(value) ||
  (typeof (value as PicturedText | null)?.text === 'string' &&
    isPicture((value as PicturedText).picture));

const isRow = (row: unknown): row is SquareTooltipRow =>
  Array.isArray(row) && row.length === 2 && row.every(isText);

/**
 * The plugins' rows for `tile`, in order. One that fails, or gives something that isn't rows, is logged and left out,
 *  so the rest of the tooltip is drawn.
 */
export const pluginSquareRows = (
  tile: Tile,
  playerId: string | null,
  context: SquareTooltipContext = noContext
): SquareTooltipRow[] => {
  // Worked out once, if a provider asks.
  let holder: { city: City | null } | null = null;

  const once: SquareTooltipContext = {
    holder: (): City | null => {
      if (holder === null) {
        try {
          holder = { city: context.holder() };
        } catch (error) {
          // Said once, as its own failure rather than each asking provider's, and no one's after it.
          console.error("The square's holder couldn't be worked out:", error);
          holder = { city: null };
        }
      }

      return holder.city;
    },
  };

  return sorted.flatMap(([id, entry]): SquareTooltipRow[] => {
    try {
      const rows = entry.rows(tile, playerId, once);

      if (!Array.isArray(rows) || !rows.every(isRow)) {
        throw new TypeError(
          `${id} gave something other than rows of a label and a value.`
        );
      }

      return rows;
    } catch (error) {
      if (!failed.has(id)) {
        failed.add(id);
        console.error(`The ${id} square tooltip rows failed:`, error);
      }

      return [];
    }
  });
};

export default squareTooltipRows;
