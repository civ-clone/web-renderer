// The test-only UI package's page part (#1823): what a plugin's page code looks like. Importing it changes nothing;
//  the page calls its default export with the game's scope as a game with the package starts, and all it registers
//  goes when the game is left.

import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { registerReport } from '@civ-clone/ui-reports/components/reports';

/** What the fixture's report window was opened with, each time: for the tests. */
export const opened: unknown[] = [];

export default (scope: GameScope): void => {
  registerReport(scope, 'fixtureFaith', {
    label: 'fixtureUiPackage:faith',
    group: 'reports',
    key: 'F10',
    open: (context) => {
      opened.push(context);
    },
  });
};
