import { Registry } from '@civ-clone/ui-platform/lib/registry';
import { Unit } from '@civ-clone/ui-protocol/types';

/** What a line of a unit's details says: what it is, and its figure ("Spreads", "1 of 2"). */
export type UnitDetail = { label: string; value: string };

/**
 * A line a game's plugin adds to the active unit's details (#166), such as how many times a Missionary can still spread
 *  its religion: `row` says what it shows for a unit, from what the unit's data carries, or nothing for a unit it has
 *  nothing to show for. Both interfaces show them under the unit's square, in `order`, lowest first.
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

const isDetail = (detail: unknown): detail is UnitDetail => {
  const { label, value } = (detail ?? {}) as Partial<UnitDetail>;

  return typeof label === 'string' && typeof value === 'string';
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
        throw new TypeError(`${id} gave a line without a label and a value.`);
      }

      return [{ id, label: detail.label, value: detail.value }];
    } catch (error) {
      if (!failed.has(id)) {
        failed.add(id);
        console.error(error);
      }

      return [];
    }
  });

export default unitDetailRows;
