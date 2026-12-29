import gameKeys, { GameCommand, addKeyLister, keyTaken } from './gameKeys';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import { directionKeyTables } from './unitActionKeys';

// The reports, and the reference windows opened beside them, as the Game menu lists them and their keys open them
//  (#166): pure data, here so the keys can be checked against a unit's orders'. What opens each is the reports'
//  (`reportOpeners` in `@civ-clone/ui-client/lib/reports`); `registerReport` adds both for a game.

export type ReportEntry = {
  /** The translation key of its name in the Game menu. */
  label: string;
  /** The Game menu's group it's listed in. */
  group: 'reports' | 'reference';
  /** The key that opens it, as `mappedKey` gives it (`F1`), or none. */
  key?: string;
  /**
   * Whether it's of the world rather than of one civilization, as the Wonders of the World is. Any other is one civilization's, and isn't
   *  offered while the whole map is watched, which is nobody's game.
   */
  everyones?: boolean;
  /**
   * What a game must have for it to be offered, by the name the worker says a game lacks it by (`gameLacks`): the
   *  Wonders of the World needs `wonders` (#2353). Offered in any game where this isn't given.
   */
  needs?: string;
};

const groups = ['reports', 'reference'],
  // The keys that move a unit, on any grid, and the one that closes a window or gives up choosing a square.
  movingKeys = new Set([
    ...Object.values(directionKeyTables).flatMap((table) => Object.keys(table)),
    'Escape',
  ]),
  // Held with other keys rather than pressed: Shift would open it with every capital, and the game takes no key with
  //  the others (`InputController`), so it would never open.
  modifierKeys = new Set([
    'Shift',
    'Control',
    'Alt',
    'AltGraph',
    'Meta',
    'OS',
    'CapsLock',
    'Fn',
  ]),
  // The reports the game has always had, whose keys are the game's commands of the same names.
  builtIn = new Set<string>([
    'cityStatus',
    'militaryReport',
    'intelligenceReport',
    'happinessReport',
    'tradeReport',
    'scienceReport',
    'wondersReport',
    'topCities',
    'civilizationScore',
    'civilopedia',
  ]);

/**
 * Each report by its id: the built-in ones' are the game's commands that open them (`gameKeys`), as How to play names
 *  them. A game's plugin adds its own report through its scope. Refused: a group there isn't, and a key something else
 *  answers, a unit's order, another report, a move or Escape, which would never reach it or would take it over.
 */
export const reportEntries = new Registry<ReportEntry>(
  'report',
  (entry, id): void => {
    const { label, group, key, everyones } = (entry ??
      {}) as Partial<ReportEntry>;

    if (typeof label !== 'string' || label === '') {
      throw new TypeError(`${id}'s label must be a translation key.`);
    }

    if (!groups.includes(group as string)) {
      throw new TypeError(
        `${id}'s group must be one of ${groups.join(', ')}, not ${String(
          group
        )}.`
      );
    }

    if (everyones !== undefined && typeof everyones !== 'boolean') {
      throw new TypeError(`${id}'s everyones must be true or false.`);
    }

    if (key === undefined) {
      return;
    }

    if (typeof key !== 'string' || key === '') {
      throw new TypeError(`${id}'s key must be a key's name.`);
    }

    // A built-in report's key is the game's command of the same name.
    const taken =
        builtIn.has(id) && gameKeys[id as GameCommand] === key
          ? null
          : keyTaken(key, 'report'),
      other = reportEntries
        .entries()
        .find(([, existing]) => existing.key === key)?.[0];

    if (
      taken !== null ||
      other !== undefined ||
      movingKeys.has(key) ||
      modifierKeys.has(key)
    ) {
      throw new TypeError(
        `${id}'s key, ${key}, is ${taken ?? other ?? 'a move or a modifier'}'s.`
      );
    }
  }
);

(
  [
    ['cityStatus', 'GameMenu.city-status'],
    ['militaryReport', 'GameMenu.military-report'],
    ['intelligenceReport', 'GameMenu.intelligence-report'],
    ['happinessReport', 'GameMenu.happiness-report'],
    ['tradeReport', 'GameMenu.trade-report'],
    ['scienceReport', 'GameMenu.science-report'],
    ['wondersReport', 'GameMenu.wonders-report'],
    ['topCities', 'GameMenu.top-cities'],
    ['civilizationScore', 'GameMenu.civilization-score'],
  ] as [GameCommand, string][]
).forEach(([id, label]) =>
  reportEntries.register(id, {
    label,
    group: 'reports',
    key: gameKeys[id],
    everyones: id === 'wondersReport' || id === 'topCities',
    ...(id === 'wondersReport' ? { needs: 'wonders' } : {}),
  })
);

// Civ1 opened its Civilopedia from the menu alone (#183): its key is ours.
reportEntries.register('civilopedia', {
  label: 'GameMenu.civilopedia',
  group: 'reference',
  key: gameKeys.civilopedia,
  everyones: true,
});

addKeyLister('report', () =>
  reportEntries
    .entries()
    .flatMap(([id, { key }]): [string, string][] =>
      key === undefined ? [] : [[key, id]]
    )
);

/** The report `key` opens, or none. */
export const reportForKey = (key: string): string | null =>
  reportEntries.entries().find(([, entry]) => entry.key === key)?.[0] ?? null;

export default reportEntries;
