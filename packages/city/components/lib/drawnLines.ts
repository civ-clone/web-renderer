import {
  Picture,
  ShownEntry,
  ShownLine,
} from '@civ-clone/ui-client/lib/shownLines';
import ConfirmationWindow from '@civ-clone/ui-component-window/ConfirmationWindow';
import { Opened } from '@civ-clone/ui-platform/lib/opened';
import { escape } from '@civ-clone/ui-widgets/lib/html';
import { button } from '@civ-clone/ui-component-button/button';
import { s } from '@dom111/element';
import { spriteIcon, yieldIcon } from './cityYields';

// A plugin's lines (`client/lib/shownLines`, #2184) drawn, for a section of the city screen and for a report: shared by
//  the interfaces, which put them where they want them. What they say is set as text.

/** Draws a name as a link to its Civilopedia entry. */
export type DrawEntry = (entry: ShownEntry, label: string) => Node;

/** Takes what's been opened, to close it with what opened it. */
export type KeepOpened = (opened: Opened) => unknown;

/** One of `Picture`'s pictures, as an icon. Decorative: what it's of is said beside it. */
export const drawPicture = (picture: Picture): HTMLElement =>
  'yield' in picture
    ? yieldIcon(picture.yield)
    : spriteIcon(picture.sprite, picture.initial);

const withText = (
  element: HTMLElement,
  content: string | Node,
  picture?: Picture
): HTMLElement => {
  element.append(
    ...(picture === undefined ? [] : [drawPicture(picture), ' ']),
    content
  );

  return element;
};

const drawLine = (
  line: ShownLine,
  drawEntry: DrawEntry,
  keep: KeepOpened
): HTMLElement => {
  switch (line.kind) {
    case 'heading':
      return withText(s('<h4></h4>'), line.text);

    case 'text':
      return withText(s('<p></p>'), line.text, line.picture);

    case 'fact':
      return s(
        '<p class="shown-fact"></p>',
        withText(s('<span class="shown-label"></span>'), line.label),
        ' ',
        withText(
          s('<strong></strong>'),
          line.entry === undefined
            ? line.value
            : drawEntry(line.entry, line.value),
          line.picture
        )
      );

    case 'list':
      return s(
        '<ul></ul>',
        ...line.items.map((item) => withText(s('<li></li>'), item))
      );

    case 'command': {
      const { confirm, disabled = false, label, run } = line,
        element = button(escape(label), { variant: 'secondary' });

      element.disabled = disabled;

      // Done at a press: the keyboard is never moved onto it from another that has gone (`keepFocus`).
      if (confirm === undefined) {
        element.dataset.destructive = '';
      }

      element.addEventListener('click', () => {
        if (confirm === undefined) {
          run();

          return;
        }

        keep(
          new ConfirmationWindow(
            escape(confirm.title),
            escape(confirm.body),
            run
          )
        );
      });

      return element;
    }

    default:
      throw new TypeError(
        `'${String((line as { kind?: unknown }).kind)}' is no kind of line.`
      );
  }
};

/** `keep` is given each question a command asks first, to close with whatever the lines are shown in. */
export const drawLines = (
  lines: ShownLine[],
  drawEntry: DrawEntry,
  keep: KeepOpened
): HTMLElement =>
  s(
    '<div class="shown-lines"></div>',
    ...lines.map((line) => drawLine(line, drawEntry, keep))
  );
