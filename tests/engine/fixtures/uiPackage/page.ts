// The test-only UI package's page part (#1823): what a plugin's page code looks like. Importing it changes nothing;
//  the page calls its default export with the game's scope as a game with the package starts, and all it registers
//  goes when the game is left.

import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { Unit } from '@civ-clone/ui-protocol/types';
import { citySections } from '@civ-clone/ui-client/lib/citySections';
import { registerPlayerAction as registerAction } from '@civ-clone/ui-client/lib/playerActionBehaviours';
import { registerReport as registerLinesReport } from '@civ-clone/ui-client/lib/pluginReports';
import { registerInteractionWords } from '@civ-clone/ui-client/lib/interactionWords';
import { registerOfferDeals } from '@civ-clone/ui-client/lib/offerDeals';
import { cityWindows } from '@civ-clone/ui-client/lib/cityWindows';
import { noticeLinks } from '@civ-clone/ui-client/lib/noticeLinks';
import { noticeStories } from '@civ-clone/ui-client/lib/noticeStories';
import { showBattleStanding } from '@civ-clone/ui-client/lib/battleStanding';
import { storyStyles } from '@civ-clone/ui-client/lib/stories';
import { registerTalksChoice } from '@civ-clone/ui-client/lib/talksChoices';
import PluginRequest from '@civ-clone/ui-protocol/Requests/PluginRequest';
import { yieldFigure } from '@civ-clone/ui-client/lib/playerStats';
import { playerStats } from '@civ-clone/ui-hud/components/PlayerDetails';
import { registerPlayerAction } from '@civ-clone/ui-hud/components/Actions';
import Action from '@civ-clone/ui-hud/components/Actions/Action';
import { openCarriedOrder } from '@civ-clone/ui-client/lib/carriedOrder';
import { registerReport } from '@civ-clone/ui-client/lib/reports';
import civilopediaKinds from '@civ-clone/ui-client/lib/civilopediaKinds';
import { squareTooltipRows } from '@civ-clone/ui-client/lib/squareTooltipRows';
import {
  cityMapExtents,
  cityTileActions,
} from '@civ-clone/ui-client/lib/cityMapTiles';

/** What the fixture's commands have done, in order: for the tests. */
export const done: string[] = [];

/** What the fixture's report window was opened with, each time: for the tests. */
export const opened: unknown[] = [];

export default (scope: GameScope): void => {
  // One of the player's actions, about a unit, which carries an order of the unit's (#2088): a halo it's owed, say. The
  //  turn waits for one earned in it, rather than end by itself.
  registerPlayerAction(scope, 'FixtureHaloOwed', {
    panel: 'primary',
    queue: 45,
    holdsAutoEndTurn: true,
    title: () => 'A halo',
    activate: ({ value }, context) =>
      void openCarriedOrder(value as Unit, 'FixtureTakeHalo', context),
    component: (action, { transport }) => new Action(action, transport),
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
  // One of the empire's stats in the top bar (#166): its faith, say, or nothing for a player with none.
  scope.register(playerStats, 'fixtureFaith', {
    order: 45,
    pill: () => null,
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
  // The same as data (#2184), importing nothing that draws: an action, a stat, a section of the city screen and a
  //  report, each interface drawing them its own way.
  registerAction(scope, 'FixtureBlessing', {
    panel: 'primary',
    queue: 46,
    title: () => 'A blessing',
    picture: { yield: 'Food' },
    activate: ({ value }, { complete }) => {
      done.push(`blessed ${(value as Unit).id}`);
      complete();
    },
  });
  scope.register(playerStats, 'fixtureZeal', {
    order: 46,
    figure: yieldFigure('FixtureZeal'),
  });
  scope.register(citySections, 'fixtureShrine', {
    column: 'yields',
    order: 1,
    title: () => 'Shrine',
    lines: (city) => [
      { kind: 'fact', label: 'Keeper', value: city.name },
      {
        kind: 'command',
        label: 'Light a candle',
        run: () => void done.push(`lit ${city.name}`),
      },
    ],
  });
  // A choice in the talks with a window of its own, what it says, and what it asks the package's worker part (#2133).
  registerInteractionWords(scope, 'FixturePilgrimage', () => 'Let us pray.');
  registerTalksChoice(scope, 'FixturePilgrimage', {
    open: ({ choice, transport }) => {
      void transport
        .request(new PluginRequest<string>('fixture:shrine', choice.id))
        .then((shrine) => done.push(`visited ${shrine}`));

      return { close: () => {}, on: () => {} };
    },
  });
  // A button on a held notice, which leads to what it tells of.
  scope.register(noticeLinks, 'fixtureShrine', ({ key }) =>
    key === 'Fixture.shrine'
      ? { label: 'See the shrine', does: () => void done.push('seen') }
      : null
  );
  // A notice of its own told as a story, and the style its stories have.
  scope.register(noticeStories, 'fixtureShrine', ({ key }) =>
    key === 'Fixture.shrine' ? { topic: 'shrine/founded' } : null
  );
  // What each unit has from where it stands, in a game whose battles are base-battle's, as a campaign shows it.
  showBattleStanding(scope, { Circle: 'Fixture.circle' });

  scope.register(storyStyles, 'fixtureShrine', {
    topics: ['shrine/'],
    seal: { text: 'S' },
  });
  // What another's city opens: here, those with a shrine.
  scope.register(cityWindows, 'fixtureShrine', ({ name }) =>
    name === 'Shrine' ? () => void done.push('entered') : null
  );
  // Whole deals between two people, put together in a window of its own.
  registerOfferDeals(scope, 'fixtureIndulgences', {
    words: () => 'an indulgence',
    open: () => ({ close: () => {}, on: () => {} }),
  });
  registerLinesReport(scope, 'fixtureShrines', {
    label: 'fixtureUiPackage:shrines',
    group: 'reports',
    lines: ({ player }) => [
      { kind: 'text', text: `Shrines: ${player.cities.length}` },
      {
        kind: 'command',
        label: 'Close them',
        confirm: { title: 'Shrines', body: 'Close every shrine?' },
        run: () => void done.push('closed'),
      },
      {
        kind: 'table',
        label: 'The world’s shrines',
        columns: ['Shrine', 'Relics', 'Pilgrims'],
        rows: [
          {
            cells: [
              'Holy <i>Well</i>',
              [
                {
                  text: 'Grail',
                  entry: { name: 'Shrine', kinds: ['concept'] },
                },
                { text: 'Bell', picture: { yield: 'Trade' } },
              ],
              900,
            ],
          },
          { cells: ['Barrow', null, null] },
          { cells: ['Cairn', null, 12345.5], own: true },
        ],
      },
    ],
  });
};
