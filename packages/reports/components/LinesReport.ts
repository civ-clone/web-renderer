import { canShowPlaces, showPlace } from '@civ-clone/ui-client/lib/mapPlaces';
import { escape, h } from '@civ-clone/ui-widgets/lib/html';
import { OpenedWith } from '@civ-clone/ui-platform/lib/opened';
import { ShownReport } from '@civ-clone/ui-client/lib/pluginReports';
import Window from '@civ-clone/ui-component-window/Window';
import { button } from '@civ-clone/ui-component-button/button';
import { drawLines } from '@civ-clone/ui-city/components/lib/drawnLines';
import { s } from '@dom111/element';
import { shownEntryLink } from './lib/entryLink';
import { t } from 'i18next';

/**
 * A plugin's report that says what it has to as data (#2184), in a window, for both interfaces. One that tells of
 *  somewhere has a button to show it on the map, beside Close.
 */
export class LinesReport extends Window {
  constructor({ lines, place = null, title, transport }: ShownReport) {
    // What its commands ask, closed with it.
    const asked = new OpenedWith(),
      drawn = drawLines(lines, shownEntryLink(transport), (opened) =>
        asked.keep(opened)
      );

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

    this.on('close', () => asked.end());
  }
}

export default LinesReport;
