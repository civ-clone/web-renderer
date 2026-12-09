import { Registry } from '@civ-clone/ui-platform/lib/registry';
import { groupIcons } from './groupIcons';

/**
 * How the page shows a kind of yield (#1820), by the yield's group name from the engine (`Food`, `Gold`, a plugin's
 *  `Faith`): `icon`, the interface's sprite for it (`city/food`), if it has one; `row`, whether the city screen gives
 *  it a row of its own with a bar, as Food and Trade have; and `order`, where among those rows, lowest first. A yield
 *  with no entry, or no icon, is still shown: by name in the city screen, with its initial in place of an icon.
 */
export type YieldKind = {
  icon?: string;
  order: number;
  row: boolean;
};

export const yieldKinds = new Registry<YieldKind>(
  'yield kind',
  (kind, id): void => {
    const { icon, order, row } = (kind ?? {}) as Partial<YieldKind>;

    // The engine's name for the yield's class, as it's sent: a word, which the page puts in attributes as it is.
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(id)) {
      throw new TypeError(`${id} isn't a yield's class name.`);
    }

    if (icon !== undefined && (typeof icon !== 'string' || icon === '')) {
      throw new TypeError(`${id}'s icon must be a sprite's path.`);
    }

    if (!Number.isFinite(order)) {
      throw new TypeError(`${id}'s order must be a number.`);
    }

    if (typeof row !== 'boolean') {
      throw new TypeError(`${id}'s row must be true or false.`);
    }
  }
);

// The built-in yields, the city screen's rows in the order they have always had.
(
  [
    ['Food', 10, true],
    ['Production', 20, true],
    ['Trade', 30, true],
    ['Luxuries', 40, true],
    ['Gold', 50, true],
    ['Research', 60, true],
    ['Pollution', 70, false],
    ['Unhappiness', 80, false],
  ] as [string, number, boolean][]
).forEach(([name, order, row]) =>
  yieldKinds.register(name, { icon: groupIcons[name], order, row })
);

/** The interface's sprite for a yield, by its group's name, or undefined for one with none. */
export const yieldIconPath = (name: string): string | undefined =>
  yieldKinds.get(name)?.icon;

/** The yields the city screen gives a row of its own, in order. */
export const yieldRowNames = (): string[] =>
  yieldKinds
    .entries()
    .filter(([, { row }]) => row)
    .sort(([, a], [, b]) => a.order - b.order)
    .map(([name]) => name);

export default yieldKinds;
