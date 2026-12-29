// The game's own keys on the map (#1270), beside a unit's (`unitActionKeys`): what `GameKeyboard` answers, and what the
//  How to play help lists, from this one table, so the help can't show a key the game doesn't answer. A unit's orders
//  and moves are `unitActionKeys`', and a window's own keys (a city's, a list's filter) its own.

/** The key for each of the game's commands on the map, as `mappedKey` gives it. */
export const gameKeys = {
  // The leader screens (Civilization's F1 to F9) and the Civilopedia.
  cityStatus: 'F1',
  militaryReport: 'F2',
  intelligenceReport: 'F3',
  happinessReport: 'F4',
  tradeReport: 'F5',
  scienceReport: 'F6',
  wondersReport: 'F7',
  topCities: 'F8',
  civilizationScore: 'F9',
  civilopedia: '?',
  // The map.
  findCity: '/',
  centre: 'c',
  toggleUnits: 't',
  toggleYields: 'y',
  // Only where a game's plugins mark tiles (`tileMarks`).
  toggleTileIcons: 'v',
  // Only where a game's map has landmarks (`landmarkNames`): their names on the map.
  toggleLandmarkNames: 'n',
  // Civilization V's: only a map with lines of its own to draw does anything (the 3D map, not offered).
  toggleGrid: 'g',
  zoomIn: 'z',
  zoomOut: 'x',
  // The turn.
  wait: 'w',
  endTurn: 'Enter',
  firstAction: 'Tab',
  tradeRates: '+',
  tradeRatesDown: '-',
  saveGame: 'S',
} as const;

export type GameCommand = keyof typeof gameKeys;

/** The map's zoom (#1101), a tenth at a time: Civilization II's keys. `+` and `-` are the trade rates'. */
export const zoomKeys: { [key: string]: number } = {
  [gameKeys.zoomIn]: 1,
  [gameKeys.zoomOut]: -1,
};

/**
 * What the How to play help lists, in its order: each command it names, with the keys that do it. Commands of a map
 *  that turns or draws its grid's lines (the 3D map, not offered) and the cheats aren't listed. The help leaves out
 *  `toggleTileIcons` in a game with no tile marks, and `toggleLandmarkNames` in one whose map has no landmarks.
 */
export const helpCommands: GameCommand[][] = [
  ['endTurn'],
  ['wait'],
  ['centre'],
  ['findCity'],
  ['zoomIn', 'zoomOut'],
  ['toggleUnits'],
  ['toggleYields'],
  ['toggleTileIcons'],
  ['toggleLandmarkNames'],
  ['firstAction'],
  ['tradeRates', 'tradeRatesDown'],
  ['civilopedia'],
  ['cityStatus'],
  ['militaryReport'],
  ['intelligenceReport'],
  ['happinessReport'],
  ['tradeReport'],
  ['scienceReport'],
  ['wondersReport'],
  ['topCities'],
  ['civilizationScore'],
  ['saveGame'],
];

// The game's keys `gameKeys` doesn't list, which `GameKeyboard` answers after a unit's: those that turn a map that
//  turns (the 3D map's), and the two that turn the cheats on (Shift+5 then Shift+6, as a US keyboard types them).
export const otherGameKeys: readonly string[] = ['[', ']', '\\', '%', '^'];

/** Lists the keys of one kind the game's plugins can add to (a unit's orders, the reports'), each with what it does. */
export type KeyLister = () => [key: string, what: string][];

const listers = new Map<string, KeyLister>();

/** Adds the keys of `kind` to those `keyTaken` looks through: once for a kind, by the registry that keeps them. */
export const addKeyLister = (kind: string, lister: KeyLister): void => {
  listers.set(kind, lister);
};

/**
 * What already answers `key` other than what `kind` keeps, or null for nothing (#166): the game's own keys, as
 *  `gameKeys` and `otherGameKeys` have them, and each other kind's. A key registry asks before adding a key, so a key
 *  isn't answered twice, or never reached.
 */
export const keyTaken = (key: string, kind: string): string | null => {
  const command = (Object.keys(gameKeys) as GameCommand[]).find(
    (command) => gameKeys[command] === key
  );

  if (command !== undefined) {
    return command;
  }

  if (otherGameKeys.includes(key)) {
    return 'the map or the cheats';
  }

  for (const [other, lister] of listers) {
    if (other === kind) {
      continue;
    }

    const found = lister().find(([listed]) => listed === key);

    if (found !== undefined) {
      return found[1];
    }
  }

  return null;
};

export default gameKeys;
