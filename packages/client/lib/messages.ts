import { Opened, closesWithGame } from '@civ-clone/ui-platform/lib/opened';
import { Story } from './stories';
import { defineSlot } from '@civ-clone/ui-platform/lib/interfaceMode';

// What the game asks the player, and what it tells them (#2236): said here as data, and drawn by the interface's
//  `messages` slot. What's asked, and what each answer does, is the business of whoever asks. All of it is text, in the
//  player's language, which may have yield marks in it (`yieldMark`), and in a tip key marks (`keyMark`, drawn as key
//  caps): never markup.

/** Something to agree to, or not. */
export interface Question {
  title: string;
  text: string;
  /** What agreeing says, "Break treaty" say: by default "OK". */
  yes?: string;
  /** What declining says: by default "Cancel". */
  no?: string;
  /** Over everything else, which waits until it's gone. */
  modal?: boolean;
  /** Which question it is, for an interface that shows some its own way. */
  name?: 'repair-save';
  /** Done once the player agrees, with the question gone, so that what it opens isn't behind it. */
  onYes: () => void;
}

/** Something to be called, in the player's own words. */
export interface TextQuestion {
  title: string;
  /** What's being asked for. */
  label: string;
  /** What it starts with. */
  value: string;
  maxLength: number;
  /** Given what was typed, trimmed, with the question gone. Not called for nothing at all, unless `emptyAllowed`. */
  onGiven: (text: string) => void;
  /** Whether nothing at all is an answer too, as it is for a unit's name, which it takes away (#2301). */
  emptyAllowed?: boolean;
  /** Which question it is, for an interface that shows some its own way. */
  name?: 'city-name' | 'unit-name';
}

/** One way to answer a notice. It goes, and then `does` is done, where there's something to do. */
export interface NoticeAnswer {
  label: string;
  does?: () => void;
  /** The one that backs out, as Escape does. */
  cancel?: boolean;
  /** Only by choosing it: not what Enter does, though it's the first. For one that a key pressed again, for what was
   *  there before, mustn't give. */
  onlyChosen?: boolean;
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
   *  kept out of the map's way; `hand-over` is read while two players change places at one page, so the game behind it
   *  is covered. */
  name?: 'pick-tile' | 'welcome' | 'hand-over';
  /** A tip (#1295), and which: it can be told that no more are wanted, which is done as it closes. */
  tip?: { name: string; stopLabel: string; stop: () => void };
  /** What makes it a story (#2475), told with a heading, a picture and a style where a plugin brings them. An
   *  interface that draws none shows the title and the text, and says the facts. A tip isn't told as one. */
  story?: Story;
}

export interface Messages {
  ask(question: Question): Opened;
  askText(question: TextQuestion): Opened;
  tell(notice: Notice): Opened;
}

// The interface's `messages` slot, which each interface in `interfaces/` fills.
export const messages = defineSlot<Messages>('messages');

/** Asks the player something. */
export const ask = (question: Question): Opened =>
  closesWithGame(messages.current().ask(question));

/** Asks the player for some words. */
export const askText = ({ onGiven, ...question }: TextQuestion): Opened =>
  closesWithGame(
    messages.current().askText({
      ...question,
      onGiven: (given) => {
        const text = given.trim();

        if (text !== '' || question.emptyAllowed === true) {
          onGiven(text);
        }
      },
    })
  );

/** Tells the player something. */
export const tell = (notice: Notice): Opened =>
  closesWithGame(messages.current().tell(notice));
