// The test-only UI package's page part (#1823): what a plugin's page code looks like. Importing it changes nothing;
//  the page calls its default export with the game's scope as a game with the package starts, and all it registers
//  goes when the game is left.

import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { registerReport } from '@civ-clone/ui-reports/components/reports';
import civilopediaKinds from '@civ-clone/ui-reports/components/lib/civilopediaKinds';
import { squareTooltipRows } from '@civ-clone/ui-hud/components/Map/squareTooltipRows';
import {
  cityMapExtents,
  cityTileActions,
} from '@civ-clone/ui-city/components/lib/cityMapTiles';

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
  // A kind of Civilopedia entry of its own, listed after the units, and its entries' names.
  scope.register(civilopediaKinds, 'fixtureRelic', {
    order: 55,
    name: (name) => `Relic: ${name}`,
  });
  // A row in the tooltip over a square (#1992): who holds it, say.
  scope.register(squareTooltipRows, 'fixtureHolder', {
    order: 1,
    rows: (tile) =>
      tile.x === 0 && tile.y === 0 ? [['Held by', 'Fixture']] : [],
  });
  // A tile beyond a city's own on its map, and what a click on it does (#1976): buying it, say.
  scope.register(cityMapExtents, 'fixtureRing', {
    order: 1,
    tiles: () => [{ x: 0, y: 0 }],
  });
  scope.register(cityTileActions, 'fixtureBuy', {
    order: 1,
    action: (tile) =>
      tile.x === 0 && tile.y === 0
        ? { enabled: true, label: 'Buy', run: () => {} }
        : null,
  });
};
