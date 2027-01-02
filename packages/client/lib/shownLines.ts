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

/** Whether what some words say is good or bad news. */
export type Tone = 'positive' | 'negative';

/** Some words, after a picture of what they're about. */
export type PicturedText = {
  text: string;
  picture?: Picture;
  tone?: Tone | null;
};

/** An amount that is good or bad news: sorted and lined up as any other. */
export type TonedAmount = { amount: number; tone: Tone | null };

/**
 * What a table's cell says: words, an amount, or the things it names, one after another (a religion's beliefs), each
 *  with its picture or its Civilopedia entry where it has one. `null` says nothing.
 */
export type ShownCell =
  | string
  | number
  | TonedAmount
  | (PicturedText & { entry?: ShownEntry })[]
  | null;

/**
 * A table: a cell in each row for each of its `columns`, the first naming the row. An interface may let the player sort
 *  it by any column. `own` marks the rows that are the player's, among everyone's. `open` is what choosing a row does (a
 *  window about what it names): in a table where some do, all should.
 */
export type ShownTable = {
  kind: 'table';
  /** What it's a table of, for a screen reader. */
  label: string;
  columns: string[];
  rows: { cells: ShownCell[]; own?: boolean; open?: () => void }[];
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
 *  `capacity` (or one that isn't above 0), there's no bar: just the amount and what each turn adds.
 */
export type ShownProgress = {
  kind: 'progress';
  label: string;
  yield: string;
  stored: number;
  capacity: number | null;
  perTurn: number;
};

/**
 * An amount as a bar, on its way from 0 to the `most` it can be, with a mark at each of `marks` (what the amount has to
 *  reach for something). One below 0 is drawn as how far below it is, as bad news, with no marks. `value` is the amount
 *  in words, said beside it.
 */
export type ShownMeter = {
  kind: 'meter';
  label: string;
  value: string;
  amount: number;
  most: number;
  marks?: number[];
  tone?: Tone | null;
};

/** One thing of several to do, and whether it's done. */
export type ShownCheck = { text: string; done: boolean };

/**
 * Something told as a story is (`client/lib/stories`), in the style and with the picture and the seal its `topic` has. A
 *  report with one is set in the first one's colours throughout.
 */
export type ShownStory = {
  kind: 'story';
  topic: string;
  kicker?: string;
  heading: string;
  text: string[];
  checks?: ShownCheck[];
  facts?: { label: string; value: string; picture?: Picture }[];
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
      tone?: Tone | null;
    }
  | { kind: 'list'; items: string[] }
  /** What there is to do, each ticked once it's done. For reading: nothing in it can be pressed. */
  | { kind: 'checks'; items: ShownCheck[] }
  | ShownStory
  | ShownProgress
  | ShownMeter
  | ShownTable
  | ShownCommand;
