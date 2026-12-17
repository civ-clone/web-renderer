// The test-only UI package's page part (#1823): what a plugin's page code looks like. Importing it changes nothing;
//  the page calls its default export with the game's scope as a game with the package starts, and all it registers
//  goes when the game is left.

import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { PlayerAction, Unit } from '@civ-clone/ui-protocol/types';
import {
  PlayerActionContext,
  registerPlayerAction,
} from '@civ-clone/ui-hud/components/Actions';
import Action from '@civ-clone/ui-hud/components/Actions/Action';
import { openCarriedOrder } from '@civ-clone/ui-hud/lib/carriedOrder';
import { registerReport } from '@civ-clone/ui-reports/components/reports';
import civilopediaKinds from '@civ-clone/ui-reports/components/lib/civilopediaKinds';
import { squareTooltipRows } from '@civ-clone/ui-hud/components/Map/squareTooltipRows';
import {
  cityMapExtents,
  cityTileActions,
} from '@civ-clone/ui-city/components/lib/cityMapTiles';

/** What the fixture's report window was opened with, each time: for the tests. */
export const opened: unknown[] = [];

// One of the player's actions, about a unit, which carries an order of the unit's (#2088): a halo it's owed, say.
class FixtureHaloOwed extends Action {
  #context: PlayerActionContext;

  constructor(action: PlayerAction, context: PlayerActionContext) {
    super(action, context.transport);

    this.#context = context;
  }

  override activate(): void {
    void openCarriedOrder(
      this.value() as Unit,
      'FixtureTakeHalo',
      this.#context
    );
  }
}

export default (scope: GameScope): void => {
  // The turn waits for one earned in it, rather than end by itself.
  registerPlayerAction(scope, 'FixtureHaloOwed', {
    panel: 'primary',
    queue: 45,
    holdsAutoEndTurn: true,
    component: (action, context) => new FixtureHaloOwed(action, context),
  });
  registerReport(scope, 'fixtureFaith', {
    label: 'fixtureUiPackage:faith',
    group: 'reports',
    key: 'F10',
    open: (context) => {
      opened.push(context);

      return null;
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
