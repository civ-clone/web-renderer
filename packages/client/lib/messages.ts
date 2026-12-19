import { Opened, closesWithGame } from '@civ-clone/ui-platform/lib/opened';
import { defineSlot } from '@civ-clone/ui-platform/lib/interfaceMode';

// What the game asks the player, and what it tells them (#2236): said here as data, and drawn by the interface's
//  `messages` slot. What's asked, and what each answer does, is the business of whoever asks. All of it is text, in the
//  player's language, which may have yield marks in it (`yieldMark`): never markup.

/** Something to agree to, or not. */
export interface Question {
  title: string;
  text: string;
  /** What agreeing says, "Break treaty" say: by default "OK". */
  yes?: string;
  /** What declining says: by default "Cancel". */
  no?: string;
  /** Done once the player agrees, with the question gone, so that what it opens isn't behind it. */
  onYes: () => void;
}

/** One way to answer a notice. It goes, and then `does` is done, where there's something to do. */
export interface NoticeAnswer {
  label: string;
  does?: () => void;
  /** The one that backs out, as Escape does. */
  cancel?: boolean;
}

/** Something to read, with answers where it has some. */
export interface Notice {
  title: string;
  /** A paragraph, or one for each. */
  text: string | string[];
  /** The ways to answer, the main one first. With none it's read, and closed. */
  answers?: NoticeAnswer[];
  /** Whether it stays until it's answered. */
  mustAnswer?: boolean;
  /** Over everything else, which waits until it's gone. */
  modal?: boolean;
  /** Which notice it is, for an interface that shows some its own way: `pick-tile` is answered on the map, so it's best
   *  kept out of the map's way. */
  name?: 'pick-tile' | 'welcome';
}

export interface Messages {
  ask(question: Question): Opened;
  tell(notice: Notice): Opened;
}

// The interface's `messages` slot, which each interface in `interfaces/` fills.
export const messages = defineSlot<Messages>('messages');

/** Asks the player something. */
export const ask = (question: Question): Opened =>
  closesWithGame(messages.current().ask(question));

/** Tells the player something. */
export const tell = (notice: Notice): Opened =>
  closesWithGame(messages.current().tell(notice));
