import checkList, { Check } from '@civ-clone/ui-widgets/lib/checkList';
import { s } from '@dom111/element';

/** One thing said under a story: what it is, and what it comes to, after an icon where it has one. */
export interface StoryPanelFact {
  label: string;
  value: string;
  icon?: Node;
}

/** The colours a story is set in, each any CSS colour: a light paper, with an ink and an accent that are dark on it. */
export interface StoryPanelColours {
  /** What it's written on. */
  paper: string;
  /** What it's written in. */
  ink: string;
  /** Its seal, its rules and its main button, whose words are in the paper's colour. */
  accent: string;
}

export interface StoryPanelOptions {
  /** What kind of thing it tells of, over the heading: "New objective". */
  kicker?: string;
  heading: string;
  /** Its paragraphs. */
  text: string[];
  /** What there is to do, each ticked once it's done. */
  checks?: Check[];
  /** An image's address, and what it shows, where that isn't said already. */
  picture?: { src: string; alt?: string };
  /** A character or two, stamped beside the heading, and the language they're in. */
  seal?: { text: string; lang?: string };
  facts?: StoryPanelFact[];
}

/**
 * A story (#2475): a picture across the top, the heading with what it is over it and a seal beside it, the paragraphs,
 *  and under a rule what there is to do and the facts of it. Each part but the heading is left out where there's nothing for it. Everything is
 *  set as text. It is drawn by `_story.scss` in the theme's colours, or in a style's own on whatever `dressStory` has
 *  dressed. It isn't a window, so that whatever tells a story can hold one.
 */
export const storyPanel = ({
  kicker,
  heading,
  text,
  picture,
  seal,
  checks = [],
  facts = [],
}: StoryPanelOptions): HTMLElement => {
  const element = s('<article class="story"></article>'),
    head = s('<header class="story-head"></header>'),
    titles = s('<div class="story-titles"></div>'),
    body = s('<div class="story-text"></div>');

  if (picture !== undefined) {
    const frame = s('<figure class="story-picture"></figure>'),
      image = document.createElement('img');

    // One that can't be had leaves the story as it is without one, rather than a hole at the head of it.
    image.addEventListener('error', () => {
      console.warn(`A story's picture couldn't be shown: ${picture.src}`);
      frame.remove();
    });
    image.alt = picture.alt ?? '';
    image.decoding = 'async';
    image.src = picture.src;
    frame.append(image);
    element.append(frame);
  }

  if (kicker !== undefined && kicker !== '') {
    const line = s('<p class="story-kicker"></p>');

    line.textContent = kicker;
    titles.append(line);
  }

  // A level under a window's title, which is an `h3`.
  const title = s('<h4 class="story-heading"></h4>');

  title.textContent = heading;
  titles.append(title);
  head.append(titles);

  if (seal !== undefined) {
    // Decoration: what it stands for is in the words.
    const stamp = s('<span class="story-seal" aria-hidden="true"></span>');

    stamp.textContent = seal.text;

    if (seal.lang !== undefined) {
      stamp.lang = seal.lang;
    }

    head.append(stamp);
  }

  text.forEach((words) => {
    const paragraph = s('<p></p>');

    paragraph.textContent = words;
    body.append(paragraph);
  });

  element.append(head, body);

  if (checks.length > 0) {
    const list = checkList(checks);

    list.classList.add('story-checks');
    element.append(list);
  }

  if (facts.length > 0) {
    const list = s('<dl class="story-facts"></dl>');

    facts.forEach(({ label, value, icon }) => {
      const row = s('<div></div>'),
        term = s('<dt></dt>'),
        said = s('<dd></dd>');

      term.textContent = label;
      said.append(...(icon === undefined ? [] : [icon, ' ']), value);
      row.append(term, said);
      list.append(row);
    });

    element.append(list);
  }

  return element;
};

/** Sets a story, and the window or whatever else holds it, in a style's own colours: `_story.scss` does the rest. */
export const dressStory = (
  holder: HTMLElement,
  { paper, ink, accent }: StoryPanelColours
): void => {
  holder.classList.add('story-dressed');
  holder.style.setProperty('--story-paper', paper);
  holder.style.setProperty('--story-ink', ink);
  holder.style.setProperty('--story-accent', accent);
};

export default storyPanel;
