import { OpenedWith } from '@civ-clone/ui-platform/lib/opened';
import { ShownReport } from '@civ-clone/ui-client/lib/pluginReports';
import Window from '@civ-clone/ui-component-window/Window';
import { drawLines } from '@civ-clone/ui-city/components/lib/drawnLines';
import { escape } from '@civ-clone/ui-widgets/lib/html';
import { shownEntryLink } from './lib/entryLink';

/** A plugin's report that says what it has to as data (#2184), in a window, for both interfaces. */
export class LinesReport extends Window {
  constructor({ lines, title, transport }: ShownReport) {
    // What its commands ask, closed with it.
    const asked = new OpenedWith();

    super(
      escape(title),
      drawLines(lines, shownEntryLink(transport), (opened) =>
        asked.keep(opened)
      ),
      { classes: 'lines-report' }
    );

    this.on('close', () => asked.close());
  }
}

export default LinesReport;
