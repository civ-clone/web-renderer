import { h } from '@civ-clone/ui-widgets/lib/html';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { s } from '@dom111/element';
import { t } from 'i18next';

/**
 * A warning on a cell, as a colour rather than a word (#744): `negative` for a loss, `warn` for a risk, `positive` for
 *  good news (a city celebrating).
 */
export type ReportTone = 'negative' | 'warn' | 'positive' | null;

export type ReportCell = string | number | Node | null;

export interface ReportColumn<Row> {
  // Names the column, so its sort is kept across redraws.
  key: string;
  // The heading, in words. With an `icon`, the words are for a screen reader and the tooltip.
  heading: string;
  icon?: () => Node;
  // A number is right-aligned in tabular figures, and drawn in the locale's format. A meter is a figure with a bar.
  kind?: 'text' | 'number' | 'meter';
  // The row's header cell: what a screen reader names the row by.
  header?: boolean;
  // What the cell shows; nothing for an `action` column, whose button the table makes.
  cell?: (row: Row) => ReportCell;
  // A row's one action (View): a quiet button with a short `label`, named for a screen reader and the tooltip by
  //  `name`, or none for a row `name` gives `null`. It's made once for each row and kept across redraws, so it keeps
  //  the focus, and a window it opened can give the focus back to it; `run` is given the row as it is when clicked.
  action?: {
    label: string;
    name: (row: Row) => string | null;
    run: (row: Row) => void;
  };
  // What the column sorts by. Without one, the column can't be sorted.
  sortValue?: (row: Row) => number | string;
  // Which way the first click sorts: most first for a number or a meter, A to Z for words, unless it says.
  sortFirst?: ReportSort['direction'];
  tone?: (row: Row) => ReportTone;
}

export interface ReportSort {
  key: string;
  direction: 'ascending' | 'descending';
}

export interface ReportTableOptions<Row> {
  columns: ReportColumn<Row>[];
  // Names a row, so it keeps the focus when the table is redrawn.
  rowKey: (row: Row) => string;
  // What clicking a row, or Enter on it, opens: the city, or the unit's Civilopedia entry. Without it, rows are text.
  open?: (row: Row) => void;
  // A row of the player's own, among everyone's (a Wonder of yours, #992): marked as the sidebar's Power list marks
  //  yours, and named so for a screen reader (`aria-current`).
  current?: (row: Row) => boolean;
  // The footer, by column key; the first column says what it is unless it's given. `null` for no footer.
  totals?: (rows: Row[]) => { [key: string]: ReportCell } | null;
  caption?: string;
  // Names the table for a screen reader when it has no caption, as the only table in its window.
  label?: string;
  // A class to pick the table out by, as a window with two does to filter only one.
  className?: string;
  sort?: ReportSort | null;
}

// A row as drawn: kept from one update to the next by its key, so a window that opened from it (the city, #744) can
//  give the focus back to it, and its handlers always open its latest data.
interface RowEntry<Row> {
  element: HTMLTableRowElement;
  row: Row;
  index: number;
  // Each `action` column's button, by its key.
  actions: Map<string, HTMLButtonElement>;
}

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

// Equal values tie outright, `Infinity` (never) included, which `Infinity - Infinity` would make `NaN`.
const compare = (a: number | string, b: number | string): number =>
  a === b
    ? 0
    : typeof a === 'number' && typeof b === 'number'
    ? a - b
    : collator.compare(String(a), String(b));

const fill = (cell: HTMLElement, content: ReportCell, kind?: string): void => {
  if (content === null) {
    return;
  }

  if (content instanceof Node) {
    cell.append(content);

    return;
  }

  cell.textContent =
    kind === 'number' && typeof content === 'number'
      ? localeProvider.number(content)
      : String(content);
};

/**
 * The one table every report is drawn with under the new interface (#744): headers that sort when clicked, with the
 *  sorted one marked, numbers right-aligned in tabular figures, warnings as a colour on the cell, rows that open their
 *  item, and a totals row. The sort is kept across `update()`, so a report that follows the game stays in the order the
 *  player chose. Drawn by `_report-table.scss` from the theme's tokens.
 */
export class ReportTable<Row> {
  #body: HTMLTableSectionElement = document.createElement('tbody');
  #columns: ReportColumn<Row>[];
  #current: ((row: Row) => boolean) | null;
  #foot: HTMLTableSectionElement = document.createElement('tfoot');
  #headings: Map<string, HTMLTableCellElement> = new Map();
  #open: ((row: Row) => void) | null;
  #rowKey: (row: Row) => string;
  #rows: RowEntry<Row>[] = [];
  #sort: ReportSort | null;
  // The order it opened in, which a third click on a sorted heading goes back to (#998).
  #opening: ReportSort | null;
  #table: HTMLTableElement = document.createElement('table');
  #totals: NonNullable<ReportTableOptions<Row>['totals']> | null;

  constructor({
    columns,
    rowKey,
    open,
    current,
    totals,
    caption,
    label,
    className,
    sort = null,
  }: ReportTableOptions<Row>) {
    this.#columns = columns;
    this.#open = open ?? null;
    this.#current = current ?? null;
    this.#rowKey = rowKey;
    this.#sort = sort;
    this.#opening = sort;
    this.#totals = totals ?? null;

    this.#table.className = 'ui-report-table';

    if (className) {
      this.#table.classList.add(className);
    }

    if (label && !caption) {
      this.#table.setAttribute('aria-label', label);
    }

    // Made, not parsed: a `<caption>` parsed outside a table is dropped.
    if (caption) {
      const element = document.createElement('caption');

      element.textContent = caption;

      this.#table.append(element);
    }

    const head = document.createElement('thead'),
      headRow = document.createElement('tr');

    headRow.append(...columns.map((column) => this.#heading(column)));
    head.append(headRow);

    this.#table.append(head, this.#body, this.#foot);

    this.#markSort();
  }

  element(): HTMLTableElement {
    return this.#table;
  }

  /** The column it's sorted by, if any. */
  sort(): ReportSort | null {
    return this.#sort;
  }

  /**
   * Sorts by `key`, the column's first way (see `sortFirst`), or the other way on a second click. A third click goes
   *  back to the order the table opened in (#998), such as Civ1's order for the Wonders, unless that order is this
   *  column's, when the clicks just turn it round.
   */
  sortBy(key: string, direction?: ReportSort['direction']): void {
    const column = this.#columns.find((column) => column.key === key);

    if (!column?.sortValue) {
      return;
    }

    const first =
      column.sortFirst ??
      (column.kind === undefined || column.kind === 'text'
        ? 'ascending'
        : 'descending');

    if (
      direction === undefined &&
      this.#sort?.key === key &&
      this.#sort.direction !== first &&
      this.#opening?.key !== key
    ) {
      this.#sort = this.#opening;
    } else {
      this.#sort = {
        key,
        direction:
          direction ??
          (this.#sort?.key === key
            ? this.#sort.direction === 'ascending'
              ? 'descending'
              : 'ascending'
            : first),
      };
    }

    this.#markSort();
    this.#order();
  }

  /**
   * Draws `rows`, in the order chosen. A row whose key was drawn before keeps its element, with its cells redrawn, so the
   *  focus stays on it and a window it opened can give the focus back.
   */
  update(rows: Row[]): void {
    const focused = document.activeElement,
      previous = new Map(
        this.#rows.map((entry) => [this.#rowKey(entry.row), entry])
      );

    this.#rows = rows.map((row, index) => {
      const key = this.#rowKey(row),
        // A key given twice gets a row of its own the second time, rather than sharing the first's.
        entry = previous.get(key) ?? this.#entry(row);

      previous.delete(key);

      entry.row = row;
      entry.index = index;
      entry.element.replaceChildren(...this.#cells(entry));

      if (this.#current?.(row)) {
        entry.element.setAttribute('aria-current', 'true');
      } else {
        entry.element.removeAttribute('aria-current');
      }

      return entry;
    });

    this.#order();
    this.#drawTotals(rows);

    // Moving a row in the document takes the focus off it, so it goes back where it was.
    if (
      focused instanceof HTMLElement &&
      document.activeElement !== focused &&
      focused.isConnected &&
      this.#body.contains(focused)
    ) {
      focused.focus();
    }
  }

  #heading(column: ReportColumn<Row>): HTMLTableCellElement {
    const cell = document.createElement('th'),
      label = column.icon
        ? s(
            '<span class="ui-report-table-heading"></span>',
            column.icon(),
            s('<span class="visually-hidden"></span>', column.heading)
          )
        : s('<span class="ui-report-table-heading"></span>', column.heading);

    cell.scope = 'col';
    cell.classList.add(`ui-report-table-${column.kind ?? 'text'}`);

    // The name column stays in view as a wide table scrolls sideways (#2014).
    if (column.header) {
      cell.classList.add('ui-report-table-name');
    }

    if (column.icon) {
      cell.title = column.heading;
    }

    if (column.sortValue) {
      cell.append(
        h(
          s(
            '<button type="button" class="btn-bare ui-report-table-sort"></button>',
            label,
            s(
              '<span class="ui-report-table-sort-mark" aria-hidden="true"></span>'
            )
          ),
          {
            click: () => this.sortBy(column.key),
          }
        )
      );
    } else {
      cell.append(label);
    }

    this.#headings.set(column.key, cell);

    return cell;
  }

  #markSort(): void {
    this.#headings.forEach((cell, key) => {
      if (this.#sort?.key === key) {
        cell.setAttribute('aria-sort', this.#sort.direction);
      } else {
        cell.removeAttribute('aria-sort');
      }
    });
  }

  // Rows are moved, never rebuilt, so the filter's hidden rows stay hidden (#661).
  #order(): void {
    const column = this.#columns.find(({ key }) => key === this.#sort?.key),
      sortValue = column?.sortValue,
      sign = this.#sort?.direction === 'descending' ? -1 : 1,
      ordered = sortValue
        ? [...this.#rows].sort(
            (a, b) =>
              sign * compare(sortValue(a.row), sortValue(b.row)) ||
              a.index - b.index
          )
        : this.#rows;

    // Only when the order has changed: moving a row takes the focus off it.
    if (
      ordered.length !== this.#body.children.length ||
      ordered.some(
        ({ element }, index) => this.#body.children[index] !== element
      )
    ) {
      this.#body.replaceChildren(...ordered.map(({ element }) => element));
    }
  }

  #cells(entry: RowEntry<Row>): HTMLTableCellElement[] {
    const { row } = entry;

    return this.#columns.map((column) => {
      const cell = document.createElement(column.header ? 'th' : 'td'),
        tone = column.tone?.(row) ?? null;

      if (column.header) {
        cell.setAttribute('scope', 'row');
        cell.classList.add('ui-report-table-name');
      }

      cell.classList.add(`ui-report-table-${column.kind ?? 'text'}`);
      cell.dataset.column = column.key;

      if (tone !== null) {
        cell.classList.add(`ui-report-table-${tone}`);
      }

      if (column.action) {
        const name = column.action.name(row);

        if (name !== null) {
          cell.append(this.#action(entry, column.key, column.action, name));
        }

        return cell;
      }

      fill(cell, column.cell?.(row) ?? null, column.kind);

      return cell;
    });
  }

  // The row's button for an `action` column, made the first time and kept after; its click stays its own, rather than
  //  also choosing the row.
  #action(
    entry: RowEntry<Row>,
    key: string,
    { label, run }: NonNullable<ReportColumn<Row>['action']>,
    name: string
  ): HTMLButtonElement {
    let button = entry.actions.get(key);

    if (button === undefined) {
      button = h(
        s<HTMLButtonElement>(
          '<button type="button" class="btn-quiet ui-report-row-action"></button>',
          label
        ),
        {
          click: (event: MouseEvent) => {
            event.stopPropagation();

            run(entry.row);
          },
        }
      );

      entry.actions.set(key, button);
    }

    button.setAttribute('aria-label', name);
    button.title = name;

    return button;
  }

  /** The table row for `key` (see `rowKey`), or `null` for one that isn't shown. */
  rowElement(key: string): HTMLTableRowElement | null {
    return (
      this.#rows.find(({ row }) => this.#rowKey(row) === key)?.element ?? null
    );
  }

  #entry(row: Row): RowEntry<Row> {
    const entry: RowEntry<Row> = {
        element: document.createElement('tr'),
        row,
        index: 0,
        actions: new Map(),
      },
      open = this.#open;

    if (open !== null) {
      entry.element.classList.add('ui-report-table-opens');
      entry.element.setAttribute('tabindex', '0');

      h(entry.element, {
        click: () => open(entry.row),
        keydown: (event: KeyboardEvent) => {
          if (event.target !== entry.element || event.key !== 'Enter') {
            return;
          }

          event.preventDefault();

          open(entry.row);
        },
      });
    }

    return entry;
  }

  #drawTotals(rows: Row[]): void {
    if (this.#totals === null) {
      return;
    }

    const totals = this.#totals(rows),
      element = document.createElement('tr');

    if (totals === null) {
      this.#foot.replaceChildren();

      return;
    }

    element.append(
      ...this.#columns.map((column, index) => {
        const cell = document.createElement(index === 0 ? 'th' : 'td'),
          content =
            column.key in totals
              ? totals[column.key]!
              : index === 0
              ? t('ReportTable.total')
              : null;

        if (index === 0) {
          cell.setAttribute('scope', 'row');
        }

        // Under the name column, as the rows' names are.
        if (column.header) {
          cell.classList.add('ui-report-table-name');
        }

        cell.classList.add(`ui-report-table-${column.kind ?? 'text'}`);

        fill(cell, content, column.kind);

        return cell;
      })
    );

    this.#foot.replaceChildren(element);
  }
}

export default ReportTable;
