// What's round the map, under the classic interface: the screen it lays out (`gameScreen`), given what `ScreenModel`
//  says of the game. The actions that go with ending the turn fill the end-turn panel, in priority order, and the others
//  the secondary one; both lose the player's while waiting; the active unit has its action buttons (none while waiting);
//  and the game and player details follow the data. The notices are the page's real `Notices`, which the end of a turn
//  clears.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';
import './lib/classicInterface';
import './lib/artPacks';

import {
  GameData,
  PlayerAction,
  Tile,
  Unit,
} from '@civ-clone/ui-protocol/types';
import Notices from '@civ-clone/ui-client/game/Notices';
import ScreenModel from '@civ-clone/ui-client/game/ScreenModel';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import endTurn from '@civ-clone/ui-client/lib/endTurn';
import i18next from 'i18next';
import startScreen from './lib/startScreen';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

// A suite that stops before its checks would otherwise pass in silence (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL hud: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

// No IndexedDB under node: every action's picture is its path, so the buttons appear once the promise settles.
(assetStore as any).get = (path: string) =>
  Promise.resolve({ name: path, uri: path });
(assetStore as any).spriteURL = (path: string) => Promise.resolve(path);

// linkedom's canvas has no context, so the unit action pictures are skipped.
(globalThis as any).HTMLCanvasElement.prototype.getContext = () => null;

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const run = async (): Promise<void> => {
  await i18next.init({
    lng: 'en',
    resources: {
      en: {
        translation: {
          GameDetails: {
            turn: 'Turn {{turn}}',
            year: '{{year}} CE',
          },
          PlayerDetails: {
            header: '{{leader}} of the {{nation}}',
            Treasury: {
              value: '{{value}} gold',
            },
          },
        },
      },
    },
  });

  document.body.insertAdjacentHTML('beforeend', '<div id="game"></div>');

  const element = (id: string) => document.getElementById(id) as HTMLElement,
    noticesReadWith: GameData[] = [],
    tilesLookedUp: string[] = [],
    unitTile = { id: 'Tile-3-4', x: 3, y: 4 } as unknown as Tile,
    // The page's own: held until the turn they were shown in ends.
    notices = new Notices(),
    noticeActions = notices.actions.bind(notices);

  notices.actions = (data: GameData) => {
    noticesReadWith.push(data);

    return noticeActions(data);
  };
  notices.add({ bubble: true, key: 'SomethingHappened', data: {} });

  const model = new ScreenModel({
      notices,
      world: {
        get: (x: number, y: number): Tile => {
          tilesLookedUp.push(`${x},${y}`);

          return unitTile;
        },
      },
    }),
    screen = startScreen(element('game'), {
      dismiss: (action) => model.dismiss(action),
    }),
    build = (data: GameData, active: Unit | null, waiting: boolean): void =>
      screen.update(model.state(data, active, waiting)),
    actionArea = element('actions'),
    secondaryActionArea = element('other-actions'),
    unitActionArea = element('unit-actions'),
    gameInfo = element('gameDetails'),
    playerInfo = element('playerDetails');

  const action = (name: string, value: any = {}): PlayerAction =>
      ({ _: name, id: `${name}-1`, value } as unknown as PlayerAction),
    gameData = (turn: number, gold: number): GameData =>
      ({
        difficulty: null,
        player: {
          id: 'Player-1',
          actions: [
            action('AdjustTradeRates', {
              all: [
                { _: 'Tax', value: 30 },
                { _: 'Luxuries', value: 0 },
                { _: 'Research', value: 70 },
              ],
            }),
            action('EndTurn'),
            action('ActiveUnit'),
            action('CityBuild', { city: { name: 'Thebes' } }),
            action('Revolution'),
            action('ChooseResearch'),
          ],
          cities: [],
          civilization: {
            _: 'Egyptian',
            leader: { _: 'RamessesII' },
            attributes: [],
          },
          government: { current: { _: 'Despotism' }, anarchyTurns: null },
          research: {
            complete: [],
            cost: { value: 10 },
            progress: { value: 0 },
            researching: null,
          },
          treasuries: [{ yield: { _: 'Gold' }, value: gold }],
        },
        turn: { value: turn },
        year: { value: 1000 + turn },
      } as unknown as GameData),
    unit = (id: string): Unit =>
      ({
        id,
        tile: { x: 3, y: 4 },
        actions: [
          { _: 'Fortify', to: { id: 'Tile-3-4' } },
          { _: 'Sleep', to: { id: 'Tile-3-4' } },
        ],
        player: { civilization: { _: 'Egyptian' } },
      } as unknown as Unit);

  const panel = (area: HTMLElement) =>
      Array.from(area.children).map((child) =>
        Array.from(child.querySelector('button')?.classList ?? []).filter(
          (name) =>
            !['large', 'small', 'gradient'].includes(name) &&
            !name.startsWith('btn-')
        )
      ),
    unitButtons = () =>
      Array.from(unitActionArea.querySelectorAll('button')).map((button) =>
        button.className.replace(/\bbtn-\S+ |unit-action /g, '')
      );

  const first = gameData(1, 30);

  build(first, unit('Settlers-1'), false);

  await settle();

  expect(
    'the end-turn panel holds the primary actions and the notice, lowest priority first',
    panel(actionArea),
    [['notice'], ['cityBuild'], ['chooseResearch'], ['endTurn']]
  );
  expect(
    'the secondary panel holds the rest, in the player order',
    panel(secondaryActionArea),
    [['adjustTradeRates'], ['revolution']]
  );
  expect('the notices are read with the data given', noticesReadWith, [first]);
  expect('the active unit has its buttons', unitButtons(), [
    'Fortify',
    'Sleep',
  ]);
  expect('its tile is looked up in the world', tilesLookedUp, ['3,4']);
  expect(
    'the game details are built from the data given',
    gameInfo.textContent,
    '1001 CETurn 1'
  );
  expect(
    'the player details are built from the data given',
    [
      playerInfo.querySelector('h3')?.textContent,
      playerInfo.querySelector('.gold .value')?.textContent,
    ],
    ['RamessesII of the Egyptian', '30 gold']
  );

  build(gameData(2, 45), unit('Settlers-1'), true);

  await settle();

  expect(
    'while waiting, only the notice is on the end-turn panel',
    panel(actionArea),
    [['notice']]
  );
  expect(
    'while waiting, the secondary panel is empty',
    panel(secondaryActionArea),
    []
  );
  expect('while waiting, the unit has no buttons', unitButtons(), []);
  expect('nor is its tile looked up', tilesLookedUp, ['3,4']);
  expect(
    'the game details follow the data',
    gameInfo.textContent,
    '1002 CETurn 2'
  );
  expect(
    'the player details follow the data',
    playerInfo.querySelector('.gold .value')?.textContent,
    '45 gold'
  );

  // The turn ends: the notices shown in it go with it.
  endTurn({ send: () => {} } as any);

  build(gameData(3, 45), null, false);

  await settle();

  expect(
    'once the turn has ended, its notice is gone from the end-turn panel',
    panel(actionArea).flat().includes('notice'),
    false
  );
  expect('no active unit, no buttons', unitButtons(), []);
  expect('no active unit, no tile looked up', tilesLookedUp, ['3,4']);
  expect(
    'the turn is played again: the end-turn button is back',
    panel(actionArea).pop(),
    ['endTurn']
  );

  const orb = actionArea.querySelector('button') as HTMLElement;
  let focused = false;

  // Nothing here keeps the focus.
  orb.focus = () => {
    focused = true;
  };
  screen.focusFirstAction();

  expect(
    'Tab goes to the first of the orbs',
    [screen.hasFirstAction(), focused],
    [true, true]
  );

  // A player sent no Revolution among their actions, as a Despot with no other government to choose is sent none in
  //  a scenario's game (#2353): no round button for it, and the government is said and is nothing to press.
  const noOther = gameData(4, 30);

  noOther.player.actions = noOther.player.actions.filter(
    ({ _ }) => _ !== 'Revolution'
  );

  const dialogs = document.querySelectorAll('dialog').length;

  build(noOther, unit('Settlers-1'), false);

  await settle();

  const governmentShown = playerInfo.querySelector('.government');

  (governmentShown as HTMLElement | null)?.click();

  await settle();

  expect(
    'with no Revolution among the actions the page is sent, there is no Revolution button, and the government is said as plain words that open nothing',
    [
      panel(secondaryActionArea),
      playerInfo.querySelector('button.revolution, button.government'),
      governmentShown !== null && governmentShown.tagName !== 'BUTTON',
      governmentShown?.textContent?.includes('Revolution'),
      document.querySelectorAll('dialog').length - dialogs,
    ],
    [[['adjustTradeRates']], null, true, false, 0]
  );

  finished = true;
};

run()
  .catch((error) => {
    failures.push(`threw: ${error?.stack ?? error}`);

    finished = true;
  })
  .then(() => {
    if (failures.length > 0) {
      process.stderr.write(
        `FAIL hud: ${
          failures.length
        } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
      );
      process.exitCode = 1;

      return;
    }

    process.stdout.write(`PASS hud: ${checks} checks\n`);
  });
