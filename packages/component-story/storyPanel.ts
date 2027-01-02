import checkList, { Check } from '@civ-clone/ui-widgets/lib/checkList';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';
import { h } from '@civ-clone/ui-widgets/lib/html';
import { s } from '@dom111/element';
import { t } from 'i18next';

/** One thing said under a story: what it is, and what it comes to, after an icon where it has one. */
export interface StoryPanelFact {
  label: string;
  value: string;
  icon?: Node;
}

/** Something to choose under a story: what it's called, a line about it, and whether it's done or can't be yet. */
export interface StoryPanelChoice {
  label: string;
  detail?: string;
  state: 'done' | 'open' | 'locked';
  choose: () => void;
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
  /** What it leads to, each a button. */
  choices?: StoryPanelChoice[];
}

// How a choice stands, as a mark before it: ticked, open or locked. The mark says so to a screen reader.
const choiceMark = (state: StoryPanelChoice['state']): HTMLElement => {
  const mark = s(
    state === 'locked'
      ? `<span class="story-choice-lock" role="img">${glyph('lock')}</span>`
      : '<span class="check-mark" role="img"></span>'
  );

  mark.classList.toggle('checked', state === 'done');
  mark.setAttribute(
    'aria-label',
    t(
      state === 'done'
        ? 'CheckList.done'
        : state === 'locked'
        ? 'CheckList.locked'
        : 'CheckList.to-do'
    )
  );

  return mark;
};

// Enter on a choice chooses it, once however long it's held, and goes no further: the window it's told in would close on
//  it, with nothing chosen (`NotificationWindow`).
const enterChooses =
  (choose: () => void) =>
  (event: KeyboardEvent): void => {
    if (event.key !== 'Enter') {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    if (!event.repeat) {
      choose();
    }
  };

const choiceList = (choices: StoryPanelChoice[]): HTMLElement =>
  s(
    '<ul class="check-list story-choices" role="list"></ul>',
    ...choices.map(({ label, detail, state, choose }) => {
      const button = s<HTMLButtonElement>(
          '<button type="button" class="btn-bare story-choice"></button>',
          choiceMark(state)
        ),
        words = s('<span class="story-choice-words"></span>'),
        name = s('<span class="story-choice-name"></span>'),
        locked = state === 'locked',
        chosen = locked ? (): void => {} : choose;

      name.textContent = label;
      words.append(name);

      if (detail !== undefined && detail !== '') {
        const line = s('<span class="story-choice-detail"></span>');

        line.textContent = detail;
        words.append(line);
      }

      button.append(words);

      // Come to with the keyboard as the others are, so that it's read, though choosing it does nothing.
      if (locked) {
        button.setAttribute('aria-disabled', 'true');
      }

      return s(
        '<li></li>',
        h(button, { click: chosen, keydown: enterChooses(chosen) })
      );
    })
  );

/**
 * A story (#2475): a picture across the top, the heading with what it is over it and a seal beside it, the paragraphs,
 *  and under a rule what there is to do, what it leads to and the facts of it. Each part but the heading is left out
 *  where there's nothing for it. Everything is set as text. It is drawn by `_story.scss` in the theme's colours, or in
 *  a style's own on whatever `dressStory` has dressed. It isn't a window, so that whatever tells a story can hold one.
 */
export const storyPanel = ({
  kicker,
  heading,
  text,
  picture,
  seal,
  checks = [],
  facts = [],
  choices = [],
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
    // With the rest of it, where it's here already (`fetchStoryPictures`), rather than a moment after.
    image.decoding = 'sync';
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

  if (choices.length > 0) {
    element.append(choiceList(choices));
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

/**
 * Sets a story, and the window or whatever else holds it, in a style's own colours: `_story.scss` does the rest. With
 *  none, it goes back to the theme's.
 */
export const dressStory = (
  holder: HTMLElement,
  colours: StoryPanelColours | null
): void => {
  holder.classList.toggle('story-dressed', colours !== null);
  (['paper', 'ink', 'accent'] as const).forEach((part) => {
    if (colours === null) {
      holder.style.removeProperty(`--story-${part}`);
    } else {
      holder.style.setProperty(`--story-${part}`, colours[part]);
    }
  });
};

export default storyPanel;
