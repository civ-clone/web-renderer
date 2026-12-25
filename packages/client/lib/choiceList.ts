import { CivilopediaKind } from '@civ-clone/ui-protocol/civilopedia';
import { Opened, closesWithGame } from '@civ-clone/ui-platform/lib/opened';
import Transport from '../Transport';
import { defineSlot } from '@civ-clone/ui-platform/lib/interfaceMode';

// A list of plain rows, the classic list or the choice window (#745). Apart from `choices.ts` so that what imports it
//  (the arrival prompts, the engine's lists) doesn't load the build list and the unit sprites with it. What a list says
//  is data (#2184): each interface draws it, so nothing here is a node.

/** One figure on a row: `label` says what it is, and `yield`, where it's an amount of one, which (`Research`). */
export interface ListFact {
  label: string;
  value: string;
  yield?: string;
}

/** One thing to choose. */
export interface ListRow {
  // What `onChoose` is given: unique in the list.
  value: string;
  // The name, already translated.
  label: string;
  // A line under the name, for an interface with room for one.
  meta?: string | null;
  facts?: ListFact[];
  // What the button that chooses says while this row is chosen ("Adopt Monarchy"); by default "Choose".
  primary?: string;
}

/** A line over a list, and who says it, where somebody does (the talks). */
export interface ListLine {
  text: string;
  speaker?: string | null;
}

/** The Civilopedia's entries about a list's rows, for an interface with room to show the chosen one's. */
export interface ListEntries {
  transport: Transport;
  kinds: CivilopediaKind[];
  // The class name or save key of a row's entry, by the row's value, or `null` for none. By default the value itself.
  nameOf?: (value: string) => string | null;
}

export interface ChoiceListOptions {
  // Over the list: the question, or why it has opened, as text, which may have yield marks in it (`yieldMark`). An empty
  //  string is no intro.
  intro?: string | ListLine[] | null;
  // The row chosen as the list opens. By default the first.
  chosen?: string | null;
  // Whether the list can be left with nothing chosen.
  canClose?: boolean;
  // Whether a list of one row answers itself, never shown, as it does unless this is false: for one whose only row is
  //  still something to read before it's chosen (the one scenario there is, #2353).
  autoChooseSingle?: boolean;
  // Over everything else, which waits for the answer.
  modal?: boolean;
  // The window's classes, for its eyebrow.
  classes?: string[];
  entries?: ListEntries | null;
  // What a list that shows each row as one line of text says for it, where that says more than the name ("Alphabet (5
  //  turns)"): such a list has no room for `facts` or `entries`.
  plainLabel?: (row: ListRow) => string;
  // What a list of plain rows says over it, where the title alone is the question for one that shows more ("Please
  //  choose…"). By default `intro`.
  plainIntro?: string | ListLine[] | null;
}

/** What the list is to whoever opened it, whichever interface shows it. */
export interface ChoiceList extends Opened {
  /** Whether it answered itself as it opened, having only one row. */
  autoChosen(): boolean;
}

export type OpenChoice = (
  title: string,
  rows: ListRow[],
  onChoose: (value: string) => void,
  options?: ChoiceListOptions
) => ChoiceList;

// The interface's `choiceList` slot (#824), which each interface in `interfaces/` fills (#825).
export const choiceList = defineSlot<OpenChoice>('choiceList');

/** Any other list (research, government, the ones the engine asks). */
export const openChoice: OpenChoice = (title, rows, onChoose, options) =>
  closesWithGame(choiceList.current()(title, rows, onChoose, options));
