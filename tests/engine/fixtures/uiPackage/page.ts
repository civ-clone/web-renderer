// The test-only UI package's page part (#1823): what a plugin's page code looks like. Importing it changes nothing;
//  the page calls its default export with the game's scope as a game with the package starts, and all it registers
//  goes when the game is left.

import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import civilopediaKinds from '@civ-clone/ui-reports/components/lib/civilopediaKinds';
import { registerReport } from '@civ-clone/ui-reports/components/reports';
import { squareTooltipRows } from '@civ-clone/ui-hud/components/Map/squareTooltipRows';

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
  // A kind of Civilopedia entry of its own: where its section comes in the index, and how its entries are named.
  scope.register(civilopediaKinds, 'fixtureLore', {
    order: 110,
    name: (name) => `Lore of ${name}`,
  });
  // A row in the tooltip over a square (#1992): who holds it, say.
  scope.register(squareTooltipRows, 'fixtureHolder', {
    order: 1,
    rows: (tile) =>
      tile.x === 0 && tile.y === 0 ? [['Held by', 'Fixture']] : [],
  });
};
