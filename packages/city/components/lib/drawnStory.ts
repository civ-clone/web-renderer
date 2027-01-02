import {
  Story,
  storyPicture,
  storyStyle,
} from '@civ-clone/ui-client/lib/stories';
import {
  dressStory,
  storyPanel,
} from '@civ-clone/ui-component-story/storyPanel';
import { drawPicture } from './drawnLines';

// A story (#2475) drawn with the picture and the seal its topic has, for a notice's window and for a report.

export type ToldStory = Story & { heading: string; text: string[] };

/**
 * `close` closes what it's told in, before what is chosen is done. A picture in `shown`, those of the stories told
 *  above it in the same place, isn't shown again, and this one's is added.
 */
export const drawStory = (
  {
    topic,
    kicker,
    heading,
    text,
    checks = [],
    facts = [],
    choices = [],
  }: ToldStory,
  close: () => void = () => {},
  shown: Set<string> = new Set()
): HTMLElement => {
  const own = storyPicture(topic),
    picture = own !== null && shown.has(own.src) ? null : own,
    seal = storyStyle(topic)?.seal;

  if (own !== null) {
    shown.add(own.src);
  }

  return storyPanel({
    ...(kicker === undefined ? {} : { kicker }),
    heading,
    text,
    ...(picture === null ? {} : { picture }),
    ...(seal === undefined ? {} : { seal }),
    checks,
    facts: facts.map(({ label, value, picture: icon }) => ({
      label,
      value,
      ...(icon === undefined ? {} : { icon: drawPicture(icon) }),
    })),
    choices: choices.map(({ label, detail, state, does }) => ({
      label,
      ...(detail === undefined ? {} : { detail }),
      state,
      choose: (): void => {
        close();
        does();
      },
    })),
  });
};

/** Sets what holds a story in its topic's colours, or in the theme's own where it has none, or there's no story. */
export const dressForStory = (
  holder: HTMLElement,
  topic: string | null
): void =>
  dressStory(
    holder,
    topic === null ? null : storyStyle(topic)?.colours ?? null
  );

export default drawStory;
