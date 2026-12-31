import { Picture, ShownCheck } from './shownLines';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import bundledFile from '@civ-clone/ui-platform/lib/bundledFile';

// How a story is told (#2475): a notice that says more than what happened, as an objective's does. What it says is a
//  notice's (`messages`), and this is what goes with it, as data, for whichever interface draws it: what it's about, the
//  facts under it, and the style and pictures a plugin brings for it. Nothing here is of objectives, or of any one
//  scenario: whatever has a story to tell gives it a topic, and a plugin dresses that topic.

/** Something said under a story, "Reward", "50 gold", with its picture. */
export type StoryFact = { label: string; value: string; picture?: Picture };

/**
 * Something a story leads to, chosen from a list under it, as a campaign's chapters are: what it's called, a line about
 *  it, and how it stands. One that is `locked` can't be chosen yet, and says so.
 */
export type StoryChoice = {
  label: string;
  detail?: string;
  state: 'done' | 'open' | 'locked';
  does: () => void;
};

/** What makes a notice a story. */
export interface Story {
  /**
   * What it tells of, as a path, which its style and its picture are found by: `objective/<id>/completed`. Whoever
   *  tells it says what its topics are.
   */
  topic: string;
  /** What kind of thing it is, in the player's language: "New objective". */
  kicker?: string;
  /** What it's called, where the notice's title says more than that. By default the notice's title. */
  heading?: string;
  /** What there is to do, each ticked once it's done, said over the facts. */
  checks?: ShownCheck[];
  facts?: StoryFact[];
  /** What it leads to, over the facts. Choosing one closes the story, and then does it. */
  choices?: StoryChoice[];
}

/** A picture for a story: an image's address, a file's or a data URL, and what it shows if the words don't say. */
export type StoryPicture = { src: string; alt?: string };

/**
 * What a story is written on, what in, and the colour of its seal and rules: each a CSS colour, the paper light, and
 *  the ink and the accent dark on it.
 */
export type StoryColours = { paper: string; ink: string; accent: string };

/**
 * How a plugin has the stories about something told. `topics` are what their topics begin with, a whole part or more of
 *  the path or the start of one (`objective/three-kingdoms-`). Where two styles suit a story, the longer beginning has
 *  it. A `seal` is a character or two stamped beside the heading. `pictures` are by topic, each for every topic under
 *  it too: `objective/x` for `objective/x/completed`, unless that has one of its own.
 */
export type StoryStyle = {
  topics: string[];
  colours?: StoryColours;
  seal?: { text: string; lang?: string };
  pictures?: { [topic: string]: StoryPicture };
};

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value !== '';

/** The styles the game's plugins bring, through the game's `GameScope`. */
export const storyStyles = new Registry<StoryStyle>(
  'story style',
  (style, id): void => {
    const { topics, colours, seal, pictures } = (style ??
      {}) as Partial<StoryStyle>;

    if (
      !Array.isArray(topics) ||
      topics.length === 0 ||
      !topics.every(isText)
    ) {
      throw new TypeError(`${id} must say what topics it is for.`);
    }

    if (
      colours !== undefined &&
      ![colours?.paper, colours?.ink, colours?.accent].every(isText)
    ) {
      throw new TypeError(
        `${id}'s colours must be a paper, an ink and an accent.`
      );
    }

    if (seal !== undefined && !isText(seal?.text)) {
      throw new TypeError(`${id}'s seal must say something.`);
    }

    if (
      pictures !== undefined &&
      (typeof pictures !== 'object' ||
        pictures === null ||
        !Object.values(pictures).every((picture) => isText(picture?.src)))
    ) {
      throw new TypeError(
        `${id}'s pictures must each have an image's address.`
      );
    }
  }
);

/** The style for a story about `topic`: the one whose beginning is the longest, or null where none suits it. */
export const storyStyle = (topic: string): StoryStyle | null => {
  let found: StoryStyle | null = null,
    longest = 0;

  storyStyles.entries().forEach(([, style]) =>
    style.topics.forEach((start) => {
      if (topic.startsWith(start) && start.length > longest) {
        found = style;
        longest = start.length;
      }
    })
  );

  return found;
};

/**
 * The picture for a story about `topic`: its own, or the nearest above it's, from whichever style has one, or null. Its
 *  address is one the page can ask for (`bundledFile`).
 */
export const storyPicture = (topic: string): StoryPicture | null => {
  const styles = storyStyles.entries().map(([, style]) => style);

  for (
    let path = topic;
    path !== '';
    path = path.slice(0, Math.max(0, path.lastIndexOf('/')))
  ) {
    for (const { pictures } of styles) {
      if (
        pictures !== undefined &&
        Object.prototype.hasOwnProperty.call(pictures, path)
      ) {
        const picture = pictures[path]!;

        return { ...picture, src: bundledFile(picture.src) };
      }
    }
  }

  return null;
};

export default storyStyles;
