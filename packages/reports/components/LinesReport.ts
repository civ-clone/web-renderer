import { canShowPlaces, showPlace } from '@civ-clone/ui-client/lib/mapPlaces';
import { escape, h } from '@civ-clone/ui-widgets/lib/html';
import { OpenedWith } from '@civ-clone/ui-platform/lib/opened';
import { ShownLine } from '@civ-clone/ui-client/lib/shownLines';
import { ShownReport } from '@civ-clone/ui-client/lib/pluginReports';
import Window from '@civ-clone/ui-component-window/Window';
import { button } from '@civ-clone/ui-component-button/button';
import { drawLines } from '@civ-clone/ui-city/components/lib/drawnLines';
import { s } from '@dom111/element';
import { shownEntryLink } from './lib/entryLink';
import { t } from 'i18next';

/** What a row or a button is about, whatever else it says now: the first cell of a row that has since been chosen still reads the same. */
const nameOf = (element: Element): string =>
  (element.firstElementChild ?? element).textContent ?? '';

/**
 * A plugin's report that says what it has to as data (#2184), in a window, for both interfaces. One that tells of
 *  somewhere has a button to show it on the map, beside Close.
 */
export class LinesReport extends Window {
  readonly #draw: (lines: ShownLine[]) => HTMLElement;
  #drawn: HTMLElement;

  constructor({ lines, place = null, title, transport }: ShownReport) {
    // What its commands ask, closed with it.
    const asked = new OpenedWith(),
      draw = (lines: ShownLine[]): HTMLElement =>
        drawLines(lines, shownEntryLink(transport), (opened) =>
          asked.keep(opened)
        ),
      drawn = draw(lines);

    super(
      escape(title),
      place === null || !canShowPlaces()
        ? drawn
        : s(
            // Its buttons stay in view as the rest scrolls.
            '<div class="action-window-content"></div>',
            drawn,
            s(
              '<footer></footer>',
              h(
                button(t('Window.close'), {
                  className: 'close-report',
                  hotkey: 'Escape',
                  variant: 'quiet',
                }),
                { click: () => this.close() }
              ),
              h(
                button(t('Actions.ShowOnMap.label'), {
                  className: 'show-on-map',
                }),
                {
                  click: () => {
                    this.close();
                    showPlace(place);
                  },
                }
              )
            )
          ),
      { classes: 'lines-report' }
    );

    this.#draw = draw;
    this.#drawn = drawn;
    this.on('close', () => asked.end());
  }

  /** Says `lines` in place of what it said, where it is and as far down as it was. */
  redraw(lines: ShownLine[]): void {
    const focused = this.#drawn.contains(document.activeElement)
        ? document.activeElement!
        : null,
      drawn = this.#draw(lines);

    this.#drawn.replaceWith(drawn);
    this.#drawn = drawn;

    // Whoever goes by the keyboard goes on from what they chose, if it's still there.
    if (focused !== null) {
      Array.from(drawn.querySelectorAll<HTMLElement>(focused.tagName))
        .find((other) => nameOf(other) === nameOf(focused))
        ?.focus();
    }
  }
}

export default LinesReport;
