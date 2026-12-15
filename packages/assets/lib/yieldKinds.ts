import { Registry } from '@civ-clone/ui-platform/lib/registry';
import { groupIcons } from './groupIcons';

/**
 * How the page shows a kind of yield (#1820), by the yield's group name from the engine (`Food`, `Gold`, a plugin's
 *  `Faith`): `icon`, the interface's sprite for it (`city/food`), if it has one; `row`, whether the city screen gives
 *  it a row of its own with a bar, as Food and Trade have; and `order`, where among those rows, lowest first. A yield
 *  with no entry, or no icon, is still shown: by name in the city screen, with its initial in place of an icon.
 *
 * `drawn`, a plugin's drawing of it in code for the 3D map (#1463), as the built-in yields have theirs
 *  (`@civ-clone/ui-client/lib/drawnIcons`): `draw` draws it in a box one unit across, from its top left, `y` down the
 *  page, and `version` says which drawing it is, so a picture of an older one isn't used. On that map it stands in
 *  for the pack's icon on the land, and for `icon` in every screen. A built-in yield keeps its own.
 */
export type YieldKind = {
  icon?: string;
  order: number;
  row: boolean;
  drawn?: YieldDrawing;
};

/** A yield's drawing in code (`YieldKind.drawn`). */
export type YieldDrawing = {
  version: string;
  draw: (context: CanvasRenderingContext2D) => void;
};

/**
 * Refuses `drawn`, `name`'s drawing in code (a yield's, `YieldKind.drawn`, or an order mark's, `OrderMark.drawn`),
 *  unless it's left out or has a draw function and a version of letters, digits, dots, dashes or underscores, as the
 *  version is part of the key its picture is kept by.
 */
export const checkDrawing = (drawn: unknown, name: string): void => {
  if (drawn === undefined) {
    return;
  }

  const { draw, version } = (drawn ?? {}) as Partial<YieldDrawing>;

  if (
    typeof drawn !== 'object' ||
    drawn === null ||
    typeof draw !== 'function' ||
    typeof version !== 'string' ||
    !/^[A-Za-z0-9._-]+$/.test(version)
  ) {
    throw new TypeError(
      `${name}'s drawing must have a draw function and a version of letters, digits, dots, dashes or underscores.`
    );
  }
};

export const yieldKinds = new Registry<YieldKind>(
  'yield kind',
  (kind, id): void => {
    const { icon, order, row, drawn } = (kind ?? {}) as Partial<YieldKind>;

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

    checkDrawing(drawn, id);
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

/** A plugin's drawing of a yield in code, by its group's name (`YieldKind.drawn`), or null for one with none. */
export const yieldDrawing = (name: string): YieldDrawing | null =>
  yieldKinds.get(name)?.drawn ?? null;

/** The yields the city screen gives a row of its own, in order. */
export const yieldRowNames = (): string[] =>
  yieldKinds
    .entries()
    .filter(([, { row }]) => row)
    .sort(([, a], [, b]) => a.order - b.order)
    .map(([name]) => name);

export default yieldKinds;
