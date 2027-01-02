import {
  Picture,
  ShownCell,
  ShownEntry,
  ShownLine,
  ShownProgress,
  ShownTable,
  Tone,
} from '@civ-clone/ui-client/lib/shownLines';
import { ask } from '@civ-clone/ui-client/lib/messages';
import ReportTable from '@civ-clone/ui-component-report-table/ReportTable';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { Opened } from '@civ-clone/ui-platform/lib/opened';
import checkList from '@civ-clone/ui-widgets/lib/checkList';
import { drawStory } from './drawnStory';
import { escape } from '@civ-clone/ui-widgets/lib/html';
import { button } from '@civ-clone/ui-component-button/button';
import { progressBar } from '@civ-clone/ui-component-progress-bar/ProgressBar';
import { s } from '@dom111/element';
import { t } from 'i18next';
import { renderAmounts, spriteIcon, turnsText, yieldIcon } from './cityYields';
import { turnsAt } from '@civ-clone/ui-client/lib/cityTurns';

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

// A picture in a plugin's lines: a yield's, which may stand alone by an amount ("+6"), named on hover and to a screen
//  reader, as an image rather than a decoration. Not in `drawPicture`, whose callers (the top bar's pills, an action's
//  button) name what's drawn on what holds it.
const drawLinePicture = (picture: Picture): HTMLElement => {
  const icon = drawPicture(picture);

  if ('yield' in picture) {
    const name = t(`${picture.yield}.name`, {
      defaultValue: picture.yield,
      ns: 'yield',
    });

    icon.title = name;
    icon.removeAttribute('aria-hidden');
    icon.setAttribute('role', 'img');
    icon.setAttribute('aria-label', name);
  }

  return icon;
};

/** Puts `content` in `element`, after its picture where it has one. */
export const withText = (
  element: HTMLElement,
  content: string | Node,
  picture?: Picture
): HTMLElement => {
  element.append(
    ...(picture === undefined ? [] : [drawLinePicture(picture), ' ']),
    content
  );

  return element;
};

// Marks `element` as good or bad news, where it's either.
const withTone = (element: HTMLElement, tone?: Tone | null): HTMLElement => {
  if (tone != null) {
    element.dataset.tone = tone;
  }

  return element;
};

// The amount a cell says, or null where that isn't what it says.
const amountOf = (cell: ShownCell): number | null =>
  typeof cell === 'number'
    ? cell
    : cell !== null && typeof cell === 'object' && 'amount' in cell
    ? cell.amount
    : null;

// What a cell is sorted by: an amount as one, what it names as it reads, and nothing as no words.
const sortedBy = (cell: ShownCell): string | number =>
  Array.isArray(cell)
    ? cell.map(({ text }) => text).join(', ')
    : typeof cell === 'string'
    ? cell
    : amountOf(cell) ?? '';

const drawAmount = (amount: number): string =>
  localeProvider.number(amount, { maximumFractionDigits: 2 });

const drawTable = (
  { columns, label, rows }: ShownTable,
  drawEntry: DrawEntry
): HTMLElement => {
  const drawCell = (cell: ShownCell): string | number | Node | null =>
      Array.isArray(cell)
        ? s(
            '<span class="ui-report-table-list"></span>',
            ...cell.flatMap(({ entry, picture, text, tone }, index) => [
              ...(index > 0 ? [', '] : []),
              withTone(
                withText(
                  s('<span></span>'),
                  entry === undefined ? text : drawEntry(entry, text),
                  picture
                ),
                tone
              ),
            ])
          )
        : typeof cell === 'number'
        ? drawAmount(cell)
        : cell !== null && typeof cell === 'object'
        ? withTone(s('<span></span>', drawAmount(cell.amount)), cell.tone)
        : cell,
    table = new ReportTable<{ row: ShownTable['rows'][number]; key: string }>({
      columns: columns.map((heading, column) => ({
        key: String(column),
        heading,
        header: column === 0,
        // Amounts, if that's all it says.
        kind:
          rows.some(({ cells }) => amountOf(cells[column] ?? null) !== null) &&
          rows.every(
            ({ cells }) =>
              cells[column] == null || amountOf(cells[column]!) !== null
          )
            ? 'number'
            : 'text',
        cell: ({ row }) => drawCell(row.cells[column] ?? null),
        sortValue: ({ row }) => sortedBy(row.cells[column] ?? null),
      })),
      current: ({ row }) => row.own === true,
      label,
      rowKey: ({ key }) => key,
      ...(rows.some(({ open }) => open !== undefined)
        ? { open: ({ row }) => row.open?.() }
        : {}),
    });

  table.update(rows.map((row, index) => ({ row, key: String(index) })));

  return table.element();
};

// A meter, as the city screen's food and production are drawn: its name, the bar and the figures, which say all the bar
//  does, so it's decorative.
const drawProgress = ({
  capacity: given,
  label,
  perTurn,
  stored,
  yield: group,
}: ShownProgress): HTMLElement => {
  // A goal of nothing, or of no count, is no goal: the amount alone.
  const capacity =
    given !== null && Number.isFinite(given) && given > 0 ? given : null;

  return s(
    '<div class="shown-progress"></div>',
    withText(s('<span class="shown-label"></span>'), label),
    ...(capacity === null
      ? []
      : [progressBar({ group, stored, capacity, perTurn })]),
    renderAmounts(
      group,
      stored,
      capacity,
      perTurn,
      capacity === null
        ? null
        : turnsText(
            turnsAt(
              { cost: { value: capacity }, progress: { value: stored } },
              perTurn
            )
          )
    )
  );
};

const drawLine = (
  line: ShownLine,
  drawEntry: DrawEntry,
  keep: KeepOpened,
  // The pictures of the stories above it.
  shown: Set<string>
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
        withTone(
          withText(
            s('<strong></strong>'),
            line.entry === undefined
              ? line.value
              : drawEntry(line.entry, line.value),
            line.picture
          ),
          line.tone
        )
      );

    case 'meter': {
      const { amount, label, marks = [], most, tone = null, value } = line,
        isBelow = amount < 0;

      // The bar is decorative: what it shows is said beside it.
      return s(
        '<div class="shown-meter"></div>',
        withText(s('<span class="shown-label"></span>'), label),
        ' ',
        withText(s('<strong></strong>'), value),
        progressBar({
          group: null,
          stored: Math.abs(amount),
          capacity: most,
          perTurn: 0,
          marks: isBelow ? [] : marks,
          tone: isBelow ? 'negative' : tone,
        })
      );
    }

    case 'list':
      return s(
        '<ul></ul>',
        ...line.items.map((item) => withText(s('<li></li>'), item))
      );

    case 'story':
      return drawStory(line, undefined, shown);

    case 'checks':
      return checkList(line.items);

    case 'progress':
      return drawProgress(line);

    case 'table':
      return drawTable(line, drawEntry);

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

        keep(ask({ title: confirm.title, text: confirm.body, onYes: run }));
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
): HTMLElement => {
  const shown = new Set<string>();

  return s(
    '<div class="shown-lines"></div>',
    ...lines.map((line) => drawLine(line, drawEntry, keep, shown))
  );
};
