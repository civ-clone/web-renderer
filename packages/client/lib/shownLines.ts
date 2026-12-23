import { CivilopediaKind } from '@civ-clone/ui-protocol/civilopedia';

// What a game's plugin has the page show (#2184), as data: a city screen's section and a report are lines like these,
//  which each interface draws its own way. No page is needed to make them. Every string is text, not markup, already in
//  the player's language.

/**
 * A picture, by what it's of: one of the yields (`Faith`), or one of the interface's sprites by its name, which a
 *  plugin brings through `pluginArt`. `initial` stands in for a sprite the art in use hasn't.
 */
export type Picture = { yield: string } | { sprite: string; initial?: string };

/** The Civilopedia entry some words are the name of: by its class's name, among the kinds it could be. */
export type ShownEntry = { name: string; kinds: CivilopediaKind[] };

/** Some words, after a picture of what they're about. */
export type PicturedText = { text: string; picture?: Picture };

/**
 * What a table's cell says: words, an amount, or the things it names, one after another (a religion's beliefs), each
 *  with its picture or its Civilopedia entry where it has one. `null` says nothing.
 */
export type ShownCell =
  | string
  | number
  | (PicturedText & { entry?: ShownEntry })[]
  | null;

/**
 * A table: a cell in each row for each of its `columns`, the first naming the row. An interface may let the player sort
 *  it by any column. `own` marks the rows that are the player's, among everyone's.
 */
export type ShownTable = {
  kind: 'table';
  /** What it's a table of, for a screen reader. */
  label: string;
  columns: string[];
  rows: { cells: ShownCell[]; own?: boolean }[];
};

/** Something the player can do. With `confirm`, they're asked first. */
export type ShownCommand = {
  kind: 'command';
  label: string;
  run: () => void;
  confirm?: { title: string; body: string };
  disabled?: boolean;
};

/**
 * How far something is towards its goal, as the city screen's food and production meters show it: a bar, then the
 *  amount stored out of what's needed, what each turn adds and the turns left. `yield` is the group it's counted in
 *  (`Food`, a plugin's `GreatPersonPoints`), which gives the bar its colour and the amount its icon. With no
 *  `capacity` (or one that isn't above 0), there's no bar: just the amount and what each turn adds. For a city screen's
 *  section: a report doesn't style it.
 */
export type ShownProgress = {
  kind: 'progress';
  label: string;
  yield: string;
  stored: number;
  capacity: number | null;
  perTurn: number;
};

export type ShownLine =
  | { kind: 'heading'; text: string }
  | { kind: 'text'; text: string; picture?: Picture }
  /** What something is: `Follows`, `Buddhism`. */
  | {
      kind: 'fact';
      label: string;
      value: string;
      picture?: Picture;
      entry?: ShownEntry;
    }
  | { kind: 'list'; items: string[] }
  | ShownProgress
  | ShownTable
  | ShownCommand;
