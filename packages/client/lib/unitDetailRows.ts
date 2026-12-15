import { Registry } from '@civ-clone/ui-platform/lib/registry';
import { Unit } from '@civ-clone/ui-protocol/types';

/**
 * An icon in a unit's line (a promotion's, say): a sprite of the interface's art by its name (`promotions/combat`), as
 *  the city screen draws its yields' (`spriteIcon`), so the art the interface is drawn with gives it, a plugin's own
 *  included (`pluginArt`). `label` names it, as its tooltip and for a screen reader: the icon stands for the word. Where
 *  the art has no picture of it, `initial` is shown, or else the label's first letter.
 */
export type UnitDetailIcon = {
  sprite: string;
  label: string;
  initial?: string;
};

/**
 * What a line's figure is:
 *  - words ("1 of 2", "Experience 7 / 10");
 *  - a node of the plugin's own, put in as it is, which must be a new one each time `row` is asked, as a node can only
 *    be in one place;
 *  - a row of icons (`UnitDetailIcon`), in order: none is no line, as `null` is. One sprite each: a level shown as
 *    pips, say, is a sprite of its own for each level (`promotions/combat_2`), or a node.
 */
export type UnitDetailValue =
  | string
  | Element
  | Text
  | DocumentFragment
  | UnitDetailIcon[];

/** What a line of a unit's details says: what it is, and its figure ("Spreads", "1 of 2"). */
export type UnitDetail = { label: string; value: UnitDetailValue };

/**
 * A line a game's plugin adds to the active unit's details (#166), such as how many times a Missionary can still spread
 *  its religion: `row` says what it shows for a unit, from what the unit's data carries, or nothing for a unit it has
 *  nothing to show for. Both interfaces show them under the unit's square, in `order`, lowest first. `row` is asked
 *  whenever the unit is shown, to see whether its details have changed (`unitDetailsSignature`) and again to draw them
 *  when they have, so it should be cheap.
 */
export type UnitDetailRow = {
  order: number;
  row: (unit: Unit) => UnitDetail | null;
};

export const unitDetailRows = new Registry<UnitDetailRow>(
  'unit detail row',
  (entry, id): void => {
    const { order, row } = (entry ?? {}) as Partial<UnitDetailRow>;

    if (!Number.isFinite(order)) {
      throw new TypeError(`${id}'s order must be a number.`);
    }

    if (typeof row !== 'function') {
      throw new TypeError(`${id} must have a row function.`);
    }
  }
);

/** One of a unit's lines, as shown: which entry it's from, and what it says. */
export type ShownUnitDetail = UnitDetail & { id: string };

// The entries in order, kept as the registry changes rather than sorted afresh each time a unit is shown.
let sorted: [string, UnitDetailRow][] = [];

// The entries that have failed, each said once, rather than each time the details are drawn: again once they change.
const failed = new Set<string>();

unitDetailRows.onChange((): void => {
  failed.clear();
  sorted = unitDetailRows.entries().sort(([, a], [, b]) => a.order - b.order);
});

/**
 * Logs a failure, `prefix` before the error where given: once for each `key`, rather than each time the details are
 *  drawn, until the lines change. For a line that throws (its id), and for an interface that couldn't show a line it
 *  was given (a key of its own, `<id>:shown`, so each failure of a line is said once).
 */
export const unitDetailFailed = (
  key: string,
  error: unknown,
  prefix?: string
): void => {
  if (failed.has(key)) {
    return;
  }

  failed.add(key);

  if (prefix === undefined) {
    console.error(error);

    return;
  }

  console.error(prefix, error);
};

const isIcon = (icon: unknown): icon is UnitDetailIcon => {
  const { sprite, label, initial } = (icon ?? {}) as Partial<UnitDetailIcon>;

  return (
    typeof sprite === 'string' &&
    sprite !== '' &&
    typeof label === 'string' &&
    label !== '' &&
    (initial === undefined || typeof initial === 'string')
  );
};

// The nodes a line's figure can be: an element, text, or several in a fragment. Told by `nodeType`, which a node of
//  any document has, rather than by class.
const FIGURE_NODES = [1, 3, 11];

const isFigureNode = (
  value: unknown
): value is Element | Text | DocumentFragment =>
  value !== null &&
  typeof value === 'object' &&
  FIGURE_NODES.includes((value as { nodeType?: unknown }).nodeType as number) &&
  typeof (value as { cloneNode?: unknown }).cloneNode === 'function';

/** Whether `value` is a line's figure: words, a node, or a list of icons. */
export const isUnitDetailValue = (value: unknown): value is UnitDetailValue =>
  typeof value === 'string' ||
  isFigureNode(value) ||
  (Array.isArray(value) && value.every(isIcon));

// A node as its markup, whatever kind it is (an element, text, a fragment of several), from a copy, so the plugin's
//  own node stays where it is.
const markup = (node: Node): string => {
  const box = document.createElement('div');

  box.append(node.cloneNode(true));

  return box.innerHTML;
};

/**
 * `details` as text that changes when what they show does, for a window that redraws only when what it shows has
 *  changed: a node by its markup (or its text), which `JSON.stringify` alone would make `{}` of.
 */
export const unitDetailsSignature = (details: ShownUnitDetail[]): string =>
  JSON.stringify(
    details.map(({ id, label, value }) => [
      id,
      label,
      typeof value === 'string' || Array.isArray(value)
        ? value
        : { node: markup(value) },
    ])
  );

const isDetail = (detail: unknown): detail is UnitDetail => {
  const { label, value } = (detail ?? {}) as Partial<UnitDetail>;

  return typeof label === 'string' && isUnitDetailValue(value);
};

/**
 * `unit`'s lines, in order. One that fails, or gives something that isn't a label and a value, is logged and left out,
 *  so the rest of the details are drawn.
 */
export const unitDetailsFor = (unit: Unit): ShownUnitDetail[] =>
  sorted.flatMap(([id, entry]): ShownUnitDetail[] => {
    try {
      const detail = entry.row(unit);

      if (detail === null || detail === undefined) {
        return [];
      }

      if (!isDetail(detail)) {
        throw new TypeError(
          `${id} gave a line without a label and a value (words, a node or a list of icons).`
        );
      }

      // A row of no icons (a unit with no promotions) is no line, rather than a label beside nothing.
      if (Array.isArray(detail.value) && detail.value.length === 0) {
        return [];
      }

      return [{ id, label: detail.label, value: detail.value }];
    } catch (error) {
      unitDetailFailed(id, error);

      return [];
    }
  });

export default unitDetailRows;
