// One game's start, out of `Renderer.ts` (#344): `GameSession#start` registers every game receiver before it returns
//  (so a `gameDataPatch` or `turnStarted` the worker sends straight after `gameData` is never lost), in the order
//  `Renderer` always registered them; a patch that arrives straight after `gameData` is applied; `turnStarted`
//  renders at once rather than next frame; the welcome window opens only for a new game; `clearKeys`, which the
//  choice windows call, reaches the game's active unit controller once there is one; and `pagehide` runs every
//  disposer, the page's first, and leaves the session alone when the page is kept in the back/forward cache; a game
//  is taken down once, however it is asked (#673).

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';
import './lib/classicInterface';
import './lib/grids';
import './lib/artPacks';

import {
  canHandOverGame,
  handOverGame,
} from '@civ-clone/ui-client/lib/gameHandOver';
import {
  chooseMapTileset,
  installTilesets,
} from '@civ-clone/ui-assets/lib/tilesets';
import { DataPatch } from '@civ-clone/ui-protocol/types';
import i18next from 'i18next';
import ActiveUnitController from '@civ-clone/ui-client/game/ActiveUnitController';
import GameSession from '@civ-clone/ui-game/GameSession';
import startHelpKey from '@civ-clone/ui-game/lib/startHelpKey';
import {
  observerCityOpener,
  playerCityOpener,
} from '@civ-clone/ui-client/lib/cityOpeners';
import { ObserverState } from '@civ-clone/ui-protocol/observer';
import Portal from '@civ-clone/ui-map/components/Portal';
import { City as CityData, Player, Tile } from '@civ-clone/ui-protocol/types';
import { canShowPlaces, showPlace } from '@civ-clone/ui-client/lib/mapPlaces';
import { cityWindows } from '@civ-clone/ui-client/lib/cityWindows';
import { MapView2D } from '@civ-clone/ui-game/MapView2D';
import DebugFlags from '@civ-clone/ui-client/debug/DebugFlags';
import HaltedUnits from '@civ-clone/ui-client/lib/haltedUnits';
import { t } from 'i18next';
import { setHosting } from '@civ-clone/ui-client/lib/hosting';
import {
  forgetMap3dHere,
  map3dHere,
} from '@civ-clone/ui-client/lib/map3dChoice';
import Notices from '@civ-clone/ui-client/game/Notices';
import Notifications from '@civ-clone/ui-hud/components/Notifications';
import NotificationBar from '@civ-clone/ui-game/app/NotificationBar';
import Transport from '@civ-clone/ui-client/Transport';
import { PlayerTradeRates } from '@civ-clone/ui-protocol/types';
import { openTradeRates as openRates } from '@civ-clone/ui-client/lib/tradeRates';
import Window from '@civ-clone/ui-component-window/Window';
import appElements from '@civ-clone/ui-game/app/elements';
import gameScreen from '@civ-clone/ui-hud/components/gameScreen';
import {
  applyInterface,
  currentInterface,
  registerInterface,
} from '@civ-clone/ui-platform/lib/interfaceMode';
import { closeViewWindows } from '@civ-clone/ui-client/lib/reports';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import pluginArt from '@civ-clone/ui-assets/lib/pluginArt';
import { spritesGeneration } from '@civ-clone/ui-assets/lib/getPreloadedImage';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import UnitDetails from '@civ-clone/ui-interface-classic/components/UnitDetails';
import { playerActions } from '@civ-clone/ui-client/lib/playerActions';
import { setUiPageParts } from '@civ-clone/ui-game/lib/uiPackages';
import {
  OpenPlayerAction,
  performWithPrompts,
  unitActionPrompts,
} from '@civ-clone/ui-client/lib/unitActionPrompts';
import { ObjectMap, PlainObject } from '@civ-clone/core-data-object/DataObject';
import { setCampaigns } from '@civ-clone/ui-client/lib/campaigns';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';

// What is looked at is the window both interfaces draw them as.
const openTradeRates = (...args: Parameters<typeof openRates>): Window =>
  openRates(...args) as unknown as Window;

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
    process.stderr.write(`FAIL gameSession: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

// No IndexedDB under node: every picture is its path.
(assetStore as any).get = (path: string) =>
  Promise.resolve({ name: path, uri: path });
(assetStore as any).spriteURL = (path: string) => Promise.resolve(path);

// linkedom's canvas has no context: one that ignores everything.
(globalThis as any).HTMLCanvasElement.prototype.getContext = () =>
  new Proxy({} as { [key: string]: any }, {
    get: (target, name: string) =>
      name in target
        ? target[name]
        : name === 'measureText'
        ? (text: string) => ({ width: String(text).length * 10 })
        : name === 'getImageData'
        ? () => ({ data: new Uint8ClampedArray(4) })
        : () => {},
    set: (target, name: string, value) => {
      target[name] = value;

      return true;
    },
  });

// The map's blink tick, which would otherwise keep node running.
const intervals: number[] = [],
  clearedIntervals: number[] = [];

Object.assign(window, {
  setInterval: () => intervals.push(intervals.length + 1),
  clearInterval: (reference: number) => clearedIntervals.push(reference),
});

// Frames run only when the test says so.
const frames = new Map<number, () => void>(),
  cancelledFrames: number[] = [];
let nextFrame = 1;

Object.assign(globalThis, {
  requestAnimationFrame: (callback: () => void): number => {
    const handle = nextFrame++;

    frames.set(handle, callback);

    return handle;
  },
  cancelAnimationFrame: (handle: number): void => {
    if (frames.delete(handle)) {
      cancelledFrames.push(handle);
    }
  },
});

// The leave guard's history entry.
(globalThis as any).history = { pushState: () => {}, go: () => {} };
(globalThis as any).location = { href: 'http://127.0.0.1/' };

const ref = (id: string) => ({ '#ref': id });

const makeMap = (
  turn: number,
  unitOnTile: number | null = null,
  cityOnTile: number | null = null
): ObjectMap => {
  const objects: ObjectMap['objects'] = {
    'Player-1': {
      _: 'Player',
      id: 'Player-1',
      actions: [],
      cities: cityOnTile === null ? [] : [ref('City-1')],
      civilization: ref('Civilization-1'),
      government: ref('Government-1'),
      research: ref('Research-1'),
      treasuries: [{ yield: { _: 'Gold' }, value: 30 }],
      units: unitOnTile === null ? [] : [ref('Unit-1')],
      world: ref('World-1'),
    },
    'Civilization-1': {
      _: 'Egyptian',
      id: 'Civilization-1',
      attributes: [],
      leader: { _: 'RamessesII' },
    },
    'Government-1': {
      _: 'PlayerGovernment',
      id: 'Government-1',
      current: { _: 'Despotism' },
      anarchyTurns: null,
    },
    'Research-1': {
      _: 'PlayerResearch',
      id: 'Research-1',
      complete: [{ _: 'Alphabet' }],
      cost: { value: 10 },
      progress: { value: 0 },
      researching: null,
    },
    'World-1': {
      _: 'PlayerWorld',
      id: 'World-1',
      width: 2,
      height: 1,
      tiles: [ref('Tile-0'), ref('Tile-1')],
    },
    'Turn-1': { _: 'Turn', id: 'Turn-1', value: turn },
    'Year-1': { _: 'Year', id: 'Year-1', value: -4000 + turn * 20 },
  };

  [0, 1].forEach((x) => {
    objects[`Tile-${x}`] = {
      _: 'PlayerTile',
      id: `Tile-${x}`,
      x,
      y: 0,
      city: null,
      goodyHut: null,
      improvements: [],
      isCoast: false,
      isLand: true,
      isWater: false,
      terrain: { _: 'Unknown', features: [] },
      units: [],
      workedBy: null,
      yields: [],
    };
  });

  if (cityOnTile !== null) {
    objects['City-1'] = {
      _: 'City',
      id: 'City-1',
      name: 'Thebes',
      build: { building: null, cost: { value: 0 }, progress: { value: 0 } },
      growth: { size: 1, cost: { value: 20 }, progress: { value: 0 } },
      improvements: [],
      specialists: [],
      yields: [],
      player: ref('Player-1'),
      originalPlayer: ref('Player-1'),
      tile: ref(`Tile-${cityOnTile}`),
    };
  }

  if (unitOnTile !== null) {
    objects['Unit-1'] = {
      _: 'Settlers',
      id: 'Unit-1',
      actions: [],
      city: null,
      player: ref('Player-1'),
      tile: ref(`Tile-${unitOnTile}`),
    };
  }

  return {
    hierarchy: {
      difficulty: null,
      player: ref('Player-1'),
      turn: ref('Turn-1'),
      year: ref('Year-1'),
    },
    objects,
  };
};

const update = (id: string, value: PlainObject): DataPatch => ({
  [id]: { type: 'update', value: { hierarchy: value, objects: {} } },
});

// The worker, by hand: what is registered, in order, what is sent, and which disposers run.
type Handler = (data: any) => void;

const receivers: Array<[string, Handler]> = [],
  disposed: string[] = [],
  sent: Array<[string, unknown]> = [],
  requested: Array<[string, unknown[]]> = [];

const transport = {
  receive: (name: string, handler: Handler) => {
    receivers.push([name, handler]);

    return (): void => {
      disposed.push(name);
    };
  },
  receiveOnce: () => {},
  send: (name: string, data: unknown) => sent.push([name, data]),
  // A request never answered: what was asked is what the checks read.
  request: (request: { channel(): string; args(): unknown[] }) => {
    requested.push([request.channel(), request.args()]);

    return new Promise(() => {});
  },
} as unknown as Transport;

const deliver = (name: string, data?: unknown): void =>
  receivers
    .filter(([receiving]) => receiving === name)
    .forEach(([, handler]) => handler(data));

const run = async (): Promise<void> => {
  await i18next.init({
    lng: 'en',
    resources: {
      en: {
        translation: {
          Game: {
            waiting: 'Waiting for the other civilizations',
            'carrying-over': 'Carrying the game over',
          },
          GameDetails: { turn: 'Turn {{turn}}' },
          Welcome: {
            'you-have-risen': 'You have risen',
            'your-people-have-knowledge-of': 'Knowledge of {{advances}}',
            'start-helped': {
              both: 'Settlers and {{advances}}',
            },
          },
        },
      },
    },
  });

  document.body.insertAdjacentHTML(
    'beforeend',
    `<div id="mainmenu"></div>
<div id="game"></div>
<div id="notification"></div>`
  );

  const elements = appElements(),
    transportDisposers: Array<() => void> = [
      // The page's own, registered before the game: run first.
      (): void => {
        disposed.push('page');
      },
    ];

  let gameStarted = false;

  const session = new GameSession({
    elements,
    transport,
    notifications: new Notifications(),
    notices: new Notices(),
    haltedUnits: new HaltedUnits(),
    debugFlags: new DebugFlags(false),
    notificationBar: new NotificationBar(elements.notificationArea),
    pendingSave: null,
    cheatsEnabled: false,
    setGameStarted: (): void => {
      gameStarted = true;
    },
    transportDisposers,
  });

  const consoleError = console.error,
    errors: unknown[] = [];

  console.error = (...args: unknown[]) => errors.push(args);

  // What reaches the active unit's controller of the keys `clearKeys` forgets.
  const controllerClearKeys = ActiveUnitController.prototype.clearKeys;
  let keysCleared = 0;

  ActiveUnitController.prototype.clearKeys = function (
    this: ActiveUnitController
  ): void {
    keysCleared++;

    controllerClearKeys.call(this);
  };

  // A choice window can open before any game: there is no controller yet.
  session.clearKeys();

  expect('clearKeys before the game has started does nothing', keysCleared, 0);

  // The game's UI packages, as the worker names them (#1823): their page parts are started through the game's scope.
  const startedWith: unknown[] = [],
    firstMap = makeMap(1);

  setUiPageParts({
    '@civ-clone/ui-session-test': (scope) => startedWith.push(scope),
    '@civ-clone/ui-not-in-this-game': (scope) => startedWith.push(scope),
  });
  (firstMap.hierarchy as PlainObject).uiPackages = [
    '@civ-clone/ui-session-test',
  ];
  // What a poor start was given (#1781), which the welcome says.
  (firstMap.hierarchy as PlainObject).startHelp = {
    settlers: true,
    advances: ['Alphabet', 'Pottery'],
  };

  // The game's portal, taken as it's first listened to.
  const portalOn = Portal.prototype.on;
  let gamePortal: any = null;

  Portal.prototype.on = function (this: Portal, ...args: any[]): any {
    gamePortal ??= this;

    return (portalOn as any).apply(this, args);
  } as any;

  session.start(firstMap);

  Portal.prototype.on = portalOn;

  expect(
    "the page part of each UI package the game has is started through the game's scope, and no other",
    startedWith.length === 1 && startedWith[0] === session.scope(),
    true
  );

  setUiPageParts({});

  session.clearKeys();

  expect("clearKeys reaches the game's active unit controller", keysCleared, 1);

  ActiveUnitController.prototype.clearKeys = controllerClearKeys;

  // Synchronously, before anything else runs.
  expect(
    'every game receiver is registered before start returns, in the order Renderer registered them',
    receivers.map(([name]) => name),
    [
      'gameData',
      'actionHandled',
      'notification',
      'turnEnded',
      'turnStarted',
      'gameDataPatch',
      'gameNotification',
      'battle',
      'mapEvent',
      'unitHalted',
      'embassyEstablished',
      'meetWithPerson',
      'investigateCity',
      'handOverGame',
      'saveFailed',
      'passOn',
    ]
  );
  expect(
    "the page's disposers stay first, then the screen's (#2184), the help's (#1295), the render frame's, the state's, one per receiver, the plugins' art's and their late sprites' (#1822, #1929) and what they borrow's (#2353), what shows a window's place on the map, what opens the player's actions for a unit order's window and what draws once it lets go of the map (#2343), and the map's art's and the hand-over's, and the trade rates window's close (#1058), and what follows the player's objectives and their landmarks (#2124)",
    transportDisposers.length,
    1 + 1 + 3 + 16 + 1 + 3 + 1 + 1 + 1 + 2 + 1 + 1 + 1
  );
  expect('nothing went wrong starting', errors, []);

  // A held notice's "Show on map" (#2287): what covers the map is closed, then the place is brought into view.
  const over = new Window('A report', 'Body'),
    shownAt: number[][] = [],
    setCenter = gamePortal.setCenter;

  gamePortal.setCenter = (x: number, y: number) => shownAt.push([x, y]);
  gamePortal.emit('show-place', 1, 0);
  gamePortal.setCenter = setCenter;

  expect(
    'showing a place closes the windows over the map and centres on it',
    [over.element().isConnected, shownAt],
    [false, [[1, 0]]]
  );

  // The same for a window that tells of somewhere, which has no map of its own.
  const report = new Window('A report', 'Body');

  gamePortal.setCenter = (x: number, y: number) => shownAt.push([x, y]);
  showPlace({ x: 2, y: 1 });
  gamePortal.setCenter = setCenter;

  expect(
    'and so does showing a window’s',
    [canShowPlaces(), report.element().isConnected, shownAt.slice(1)],
    [true, false, [[2, 1]]]
  );
  expect('the game has started', gameStarted, true);
  expect(
    'the game area is shown',
    elements.gameArea.classList.contains('active'),
    true
  );
  expect(
    'the waiting banner is in the map, empty',
    document.querySelector('#map > .waiting')?.textContent,
    ''
  );
  expect(
    'a new game is welcomed',
    document.querySelectorAll('.welcome').length,
    1
  );
  expect(
    'the welcome lists the starting advances and the ones the player has',
    document.querySelector('.welcome p:nth-child(2)')?.textContent,
    'Knowledge of Irrigation,Mining,Roads,Alphabet'
  );
  // The line each kind of help is given (#1781).
  expect(
    'a second Settlers, advances, or both',
    [
      { settlers: true, advances: [] },
      { settlers: false, advances: ['Alphabet'] },
      { settlers: true, advances: ['Alphabet'] },
    ].map(startHelpKey),
    [
      'Welcome.start-helped.settlers',
      'Welcome.start-helped.advances',
      'Welcome.start-helped.both',
    ]
  );
  expect(
    'and what a poor start was given (#1781)',
    document.querySelector('.welcome p:nth-child(3)')?.textContent,
    'Settlers and Alphabet,Pottery'
  );
  expect(
    'the game menu is built',
    document.querySelectorAll('#game-menu button').length,
    1
  );
  expect(
    'the first render waits for a frame',
    document.getElementById('gameDetails')?.textContent,
    ''
  );
  expect('one frame is asked for', frames.size, 1);

  // Queued behind `gameData`: the patch is applied to the map `start` was given.
  deliver('gameDataPatch', [
    update('Turn-1', { _: 'Turn', id: 'Turn-1', value: 2 }),
  ]);

  expect('the patch asks for no second frame', frames.size, 1);

  // `turnStarted` renders now, cancelling the frame.
  deliver('turnStarted');

  expect(
    'turnStarted renders at once, with the patched turn',
    document.querySelector('#gameDetails .turn')?.textContent,
    'Turn 2'
  );
  expect('and cancels the frame it replaces', cancelledFrames, [1]);
  expect('so no frame is left', frames.size, 0);
  expect(
    "with no unit active, the unit's section is hidden rather than empty",
    (document.querySelector('[data-section="unit"]') as HTMLElement).hidden,
    true
  );

  // The map's art chosen again during the game (#1118): the map is drawn with it at once, and again as it goes back.
  //  The pixel art in place of Civ1's has the interface follow other art (`mapArtChangesInterface`), so the game is
  //  carried over to a new page for it, as for a theme with other art; Civ1's again doesn't, as the interface still
  //  follows the theme's on this page.
  {
    const { redrawArt } = MapView2D.prototype,
      redrawn: string[] = [],
      before = sent.length;

    MapView2D.prototype.redrawArt = function (
      this: MapView2D
    ): ReturnType<typeof redrawArt> {
      const result = redrawArt.call(this);

      redrawn.push(result);

      return result;
    };

    installTilesets({});
    chooseMapTileset('square', 'civ1-pixelart');
    // Not the grid's art: nothing to redraw.
    options.set('autosave', '5');
    chooseMapTileset('square', '');

    MapView2D.prototype.redrawArt = redrawArt;
    // Civ1's alone again, as the rest expects: no hex art to draw a hex world with.
    installTilesets({
      'civ1-pixelart': { complete: false, metadata: null },
      'hex-pixelart': { complete: false, metadata: null },
    });

    expect(
      "choosing the grid's art draws the map with it, and choosing back again",
      redrawn,
      ['redrawn', 'redrawn']
    );
    expect(
      "the pixel art in place of Civ1's carries the game over to a new page, for its interface, once",
      sent.slice(before),
      [['save', { name: 'hand-over', handOver: true }]]
    );

    // Handed back, for what follows.
    deliver('saveFailed', { message: 'full', handOver: true });
  }

  // A game's plugins' art that arrives once the game's drawn (#1910): the Active Unit panel is shown its unit again,
  //  with the sprites it now has.
  {
    const { update } = UnitDetails.prototype,
      scope = new GameScope(),
      shownWith: number[] = [],
      before = spritesGeneration();

    UnitDetails.prototype.update = function (this: UnitDetails, unit): void {
      shownWith.push(spritesGeneration());
      update.call(this, unit);
    };

    scope.register(pluginArt, 'fixtureSessionArt', {
      packs: ['civ1'],
      sprites: {
        'unit/fixture': () => Promise.resolve(document.createElement('canvas')),
      },
    });
    await assetStore.pluginArtReady;
    await Promise.resolve();

    expect(
      "the unit's panel is shown again once a plugin's art has loaded",
      [spritesGeneration() > before, shownWith.includes(spritesGeneration())],
      [true, true]
    );

    UnitDetails.prototype.update = update;
    scope.dispose();
    await assetStore.pluginArtReady;
  }

  // The game carried over to a new page (#1118), for a theme's new interface art: saved for the page that replaces
  //  this one, once at a time, and again once a save has failed.
  {
    const before = sent.length;

    expect(
      "a game of the player's own can be handed over, once at a time",
      [canHandOverGame(), handOverGame(), handOverGame()],
      [true, true, false]
    );
    expect(
      "saved for the hand-over, not as a save of the player's",
      sent.slice(before),
      [['save', { name: 'hand-over', handOver: true }]]
    );

    const banner = (): string | null | undefined =>
      document.querySelector('#map > .waiting')?.textContent;

    expect(
      'and the game waits while it is, as anything done now would be lost with the page',
      [banner(), handOverGame()],
      ['Carrying the game over', false]
    );

    // The player's own save failing while the hand-over's is on its way doesn't hand the game back.
    deliver('saveFailed', { message: "the player's" });

    expect(
      "the player's own save failing leaves the hand-over waiting",
      banner(),
      'Carrying the game over'
    );

    deliver('saveFailed', { message: 'full', handOver: true });

    expect(
      'a save that failed hands the game back, to try again',
      [banner(), handOverGame()],
      ['', true]
    );

    deliver('saveFailed', { message: 'full', handOver: true });
  }

  // Art whose units and cities stack the other way from the layers built needs a new page (#1144): the game is carried
  //  over to one, or, where it can't be now, the player is told the art waits for the next load. The save comes back
  //  on `handOverGame` to be handed over (`handOverSave`): where it can't be, that's said and the game goes on.
  {
    const { redrawArt } = MapView2D.prototype,
      { alert } = window,
      alerted: string[] = [],
      banner = (): string | null | undefined =>
        document.querySelector('#map > .waiting')?.textContent,
      before = sent.length;

    MapView2D.prototype.redrawArt = (): ReturnType<typeof redrawArt> =>
      'reload';
    window.alert = (message: string): void => {
      alerted.push(message);
    };

    chooseMapTileset('square', 'civ1-pixelart');

    const carried = sent.slice(before);

    elements.notificationArea.textContent = '';
    // Being carried over already: this one waits.
    chooseMapTileset('square', '');

    const said = elements.notificationArea.textContent;

    // Storage that refuses: the stand-in's never answers.
    const { indexedDB } = globalThis as { indexedDB?: unknown };

    (globalThis as { indexedDB?: unknown }).indexedDB = {
      open: (): never => {
        throw new Error('blocked');
      },
    };

    // What's been raised this turn is kept for the new page (#2107), and dropped as the game doesn't go.
    const kept: string[] = [],
      session = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage'),
      keeps = (what: string) => (key: string) =>
        void (key === 'civ-clone:raised-actions' && kept.push(what));

    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      value: {
        getItem: () => null,
        setItem: keeps('kept'),
        removeItem: keeps('dropped'),
      },
    });

    deliver('handOverGame', { data: 'a save' });
    await new Promise((resolve) => setTimeout(resolve, 0));

    (globalThis as { indexedDB?: unknown }).indexedDB = indexedDB;

    if (session) {
      Object.defineProperty(globalThis, 'sessionStorage', session);
    } else {
      delete (globalThis as { sessionStorage?: unknown }).sessionStorage;
    }

    expect(
      'a hand-over keeps what was raised this turn, and drops it where the game stays',
      kept,
      ['kept', 'dropped']
    );

    // The refusal is logged as the game is handed back: expected here.
    const logged = errors.splice(0);

    expect(
      "art that needs a new page carries the game over to one, and where it can't be now, says the art waits for the next load; a hand-over that can't be stored is said, and the game handed back",
      [carried, said, alerted, logged.length, banner(), handOverGame()],
      [
        [['save', { name: 'hand-over', handOver: true }]],
        'Game.art-next-load',
        ['SavedGame.could-not-carry-over'],
        1,
        '',
        true,
      ]
    );

    deliver('saveFailed', { message: 'full', handOver: true });
    MapView2D.prototype.redrawArt = redrawArt;
    window.alert = alert;
  }

  // What a unit order's own window opens first (`openPlayerAction`), as the session provides it: the research choice,
  //  where the player must choose one; complete once it's answered and the worker has handled the answer, so the order
  //  sent then is acted on with the advance chosen. Nothing for an action handled elsewhere, or while waiting.
  let openAction: OpenPlayerAction | null = null;

  const unregisterOrder = unitActionPrompts.register('SessionOrder', {
      prompt: ({ openPlayerAction }): void => {
        openAction = openPlayerAction;
      },
    }),
    playerNow = makeMap(2).objects['Player-1'] as PlainObject,
    researchAction = (id: string, name: string, value: unknown) => ({
      _: name,
      id,
      value,
    });

  performWithPrompts(
    { id: 'Unit-1', player: {} } as any,
    { _: 'SessionOrder' } as any,
    [],
    () => {}
  );
  deliver('gameDataPatch', [
    {
      'Player-1': {
        type: 'update',
        value: {
          hierarchy: {
            ...playerNow,
            mandatoryActions: [ref('Action-1')],
            actions: [ref('Action-2')],
          },
          objects: {
            'Action-1': researchAction('Action-1', 'ChooseResearch', {
              ...(makeMap(2).objects['Research-1'] as PlainObject),
              available: [{ _: 'Pottery' }, { _: 'Masonry' }],
            }),
            'Action-2': researchAction('Action-2', 'ChangeSpecialist', {}),
          },
        },
      },
    },
  ]);

  {
    const completed: string[] = [],
      before = sent.length,
      researchList = (): Element | undefined =>
        Array.from(document.querySelectorAll('dialog.window[open]')).find(
          (window) =>
            window.querySelector('h3')?.textContent ===
            'Actions.ChooseResearch.title'
        );

    expect(
      'an action handled elsewhere, or not offered, is not opened',
      [
        openAction!('ChangeSpecialist', () => completed.push('elsewhere')),
        openAction!('ChooseGovernment'),
      ],
      [false, false]
    );
    expect(
      'the research choice the player is offered opens',
      [
        openAction!('ChooseResearch', () => completed.push('chosen')),
        researchList() !== undefined,
      ],
      [true, true]
    );

    // The interface's list, answered with its first advance: linkedom's list has none chosen.
    const list = researchList()!.querySelector('select')!;

    Object.defineProperty(list, 'value', { value: 'Pottery' });
    list.dispatchEvent(
      new (globalThis as any).KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
      })
    );

    expect(
      'answered, the advance goes to the worker, but it is not complete before the worker has handled it',
      [sent.slice(before), completed],
      [
        [
          [
            'action',
            { name: 'ChooseResearch', id: 'Research-1', chosen: 'Pottery' },
          ],
        ],
        [],
      ]
    );

    deliver('actionHandled', { name: 'ChooseResearch', id: 'Research-1' });

    expect('and complete once it has', completed, ['chosen']);

    deliver('turnEnded');

    expect(
      'nothing is opened while waiting for the turn',
      openAction!('ChooseResearch', () => completed.push('waiting')),
      false
    );

    unregisterOrder();
    // What the opener listened for, stopped once it was answered.
    disposed.splice(0);
  }

  deliver('turnEnded');

  expect(
    'nothing is handed over while the other civilizations move',
    handOverGame(),
    false
  );

  expect(
    'turnEnded fills the waiting banner',
    document.querySelector('#map > .waiting')?.textContent,
    'Waiting for the other civilizations'
  );

  deliver('gameNotification', {
    bubble: true,
    key: 'SomethingHappened',
    data: {},
  });

  expect('a notice asks for a frame', frames.size, 1);

  // A page kept in the back/forward cache comes back as it was.
  const persisted = new Event('pagehide');

  Object.defineProperty(persisted, 'persisted', { value: true });
  window.dispatchEvent(persisted);

  expect('a kept page disposes nothing', disposed, []);

  window.dispatchEvent(new Event('pagehide'));

  expect(
    "pagehide runs every disposer, the page's first, then the game's in the order they were added",
    disposed,
    [
      'page',
      'gameData',
      'actionHandled',
      'notification',
      'turnEnded',
      'turnStarted',
      'gameDataPatch',
      'gameNotification',
      'battle',
      'mapEvent',
      'unitHalted',
      'embassyEstablished',
      'meetWithPerson',
      'investigateCity',
      'handOverGame',
      'saveFailed',
      'passOn',
    ]
  );
  expect('the pending frame is cancelled', frames.size, 0);
  expect('and there is no game to hand over', canHandOverGame(), false);
  expect("the map's tick is stopped", clearedIntervals.length > 0, true);

  console.error = consoleError;

  expect('nothing went wrong playing', errors, []);

  // A loaded game is not welcomed.
  document.querySelectorAll('.welcome').forEach((welcome) => welcome.remove());

  // Left for the menu with the page staying (#673): taken down there and then, a disposer that throws not stopping the
  //  rest, and not again when the page goes.
  const left: string[] = [],
    leftDisposers: Array<() => void> = [
      (): void => {
        left.push('page');
      },
      (): void => {
        throw new Error('a disposer that throws');
      },
      (): void => {
        left.push('after the throw');
      },
    ],
    loaded = new GameSession({
      elements,
      transport,
      notifications: new Notifications(),
      notices: new Notices(),
      haltedUnits: new HaltedUnits(),
      debugFlags: new DebugFlags(false),
      notificationBar: new NotificationBar(elements.notificationArea),
      pendingSave: 'a save',
      cheatsEnabled: false,
      setGameStarted: (): void => {},
      transportDisposers: leftDisposers,
    });

  // A plugin's sprite that comes long after the rest (#1929), as the store would tell of it.
  const { onPluginArtLate } = assetStore,
    { redrawSprites } = MapView2D.prototype,
    lateArt = new Set<() => void>();
  let spritesRedrawn = 0;

  assetStore.onPluginArtLate = (handler: () => void): (() => void) => {
    lateArt.add(handler);

    return () => void lateArt.delete(handler);
  };

  loaded.start(makeMap(1));

  MapView2D.prototype.redrawSprites = (): void => void spritesRedrawn++;
  lateArt.forEach((handler) => handler());
  await assetStore.pluginArtReady;
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(
    'a plugin’s sprite that comes late has the map drawn again with it',
    spritesRedrawn,
    1
  );

  MapView2D.prototype.redrawSprites = redrawSprites;
  assetStore.onPluginArtLate = onPluginArtLate;

  expect(
    'a loaded game is not welcomed',
    document.querySelectorAll('.welcome').length,
    0
  );

  const said = console.error;

  console.error = (): void => {};

  loaded.dispose();

  console.error = said;

  const leftOnce = left.length;

  expect('and no longer hears of late sprites once it’s left', lateArt.size, 0);

  expect(
    "a game left is taken down at once, the page's disposers first, past one that throws",
    [left.slice(0, 1), left.includes('after the throw'), leftDisposers.length],
    [['page'], true, 0]
  );

  loaded.dispose();
  window.dispatchEvent(new Event('pagehide'));

  expect(
    'and not again, asked twice or as the page goes',
    left.length,
    leftOnce
  );

  // An interface whose screen can't be laid out (#2184): said, with nothing of the game begun.
  {
    const manifest = currentInterface(),
      logged: unknown[] = [],
      shout = console.error;
    let begun = false;

    gameScreen.provide('broken', () => {
      throw new Error('No room for a map.');
    });
    registerInterface({
      ...manifest,
      id: 'broken',
      slots: { ...manifest.slots, gameScreen: 'broken' },
    });
    applyInterface('broken', null);
    console.error = (error: unknown): void => void logged.push(error);

    new GameSession({
      elements,
      transport,
      notifications: new Notifications(),
      notices: new Notices(),
      haltedUnits: new HaltedUnits(),
      debugFlags: new DebugFlags(false),
      notificationBar: new NotificationBar(elements.notificationArea),
      pendingSave: null,
      cheatsEnabled: false,
      setGameStarted: (): void => {
        begun = true;
      },
      transportDisposers: [],
    }).start(makeMap(1));

    console.error = shout;

    const failure = document.querySelector('dialog.start-failure');

    expect(
      "a screen that can't be laid out is said, and the game hasn't begun",
      [
        failure?.textContent?.includes('No room for a map.'),
        logged.length,
        begun,
        document.querySelectorAll('.welcome').length,
      ],
      [true, 1, false, 0]
    );

    failure?.remove();

    // One laid out, for a game that fails before its map is made: never started, and gone with the game. The map's
    //  canvas has been measured by then, on the page.
    const gone: string[] = [],
      disposers: (() => void)[] = [],
      { prototype } = HTMLElement,
      measured = Object.getOwnPropertyDescriptor(prototype, 'offsetWidth');
    let canvas: HTMLCanvasElement | null = null;

    applyInterface(manifest.id, null);

    const layOut = gameScreen.current();

    gameScreen.provide('broken', (host) => {
      const screen = layOut(host);

      canvas = screen.map.canvas;
      canvas.getContext = () => {
        throw new Error('No map.');
      };

      return {
        ...screen,
        start: () => void gone.push('started'),
        dispose: () => {
          gone.push('screen');
          screen.dispose();
        },
      };
    });
    applyInterface('broken', null);
    logged.splice(0);
    console.error = (error: unknown): void => void logged.push(String(error));
    Object.defineProperty(prototype, 'offsetWidth', {
      configurable: true,
      get(this: HTMLElement): number {
        return this.isConnected ? 640 : 0;
      },
    });

    const stopped = new GameSession({
      elements,
      transport,
      notifications: new Notifications(),
      notices: new Notices(),
      haltedUnits: new HaltedUnits(),
      debugFlags: new DebugFlags(false),
      notificationBar: new NotificationBar(elements.notificationArea),
      pendingSave: 'a save',
      cheatsEnabled: false,
      setGameStarted: (): void => {},
      transportDisposers: disposers,
    });

    stopped.start(makeMap(1));
    stopped.meeting(null);
    stopped.dispose();
    console.error = shout;

    if (measured === undefined) {
      delete (prototype as { offsetWidth?: number }).offsetWidth;
    } else {
      Object.defineProperty(prototype, 'offsetWidth', measured);
    }

    expect(
      'a screen laid out for a game that fails before its map is made is measured, never started, and goes with the game',
      [
        logged,
        (canvas as HTMLCanvasElement | null)?.width,
        gone,
        disposers.length,
      ],
      [['Error: No map.'], 640, ['screen'], 0]
    );

    applyInterface('classic', null);
  }

  // A game whose rules start on the 3D map, started on a page that has drawn the 2D one (`setRuleSetMap`): carried over
  //  to a page that can draw it, once. Chosen during the game, the map is Options' to carry it over for.
  {
    const carried = (map: string, hosted: boolean = false): unknown[] => {
      const before = sent.length,
        disposers: (() => void)[] = [];

      forgetMap3dHere();
      options.set('map', '2d');
      map3dHere();
      options.set('map', map);
      setHosting(
        hosted
          ? {
              guests: () => ['guest'],
              name: () => '',
              settingUp: () => {},
              waiting: () => {},
            }
          : null
      );

      new GameSession({
        elements,
        transport,
        notifications: new Notifications(),
        notices: new Notices(),
        haltedUnits: new HaltedUnits(),
        debugFlags: new DebugFlags(false),
        notificationBar: new NotificationBar(elements.notificationArea),
        pendingSave: 'a save',
        cheatsEnabled: false,
        setGameStarted: (): void => {},
        transportDisposers: disposers,
      }).start(makeMap(1));

      const saves = (): unknown[] =>
          sent.slice(before).filter(([channel]) => channel === 'save'),
        early = saves().length;

      deliver('turnStarted', {});

      // Nothing can be done once the save is asked for, as it would be lost with the page.
      const held = document.body.textContent!.includes(t('Game.carrying-over'));

      options.set('map', '3d');
      deliver('saveFailed', { message: 'full', handOver: true });
      deliver('turnStarted', {});
      setHosting(null);
      disposers.splice(0).forEach((dispose) => dispose());
      receivers.splice(0);

      return [early, held, saves()];
    };

    expect(
      "a game on another map than the page has drawn is carried over to a new one on its first turn, once, with no orders taken meanwhile, and not from under a host's guests",
      [carried('3d'), carried('2d'), carried('3d', true)],
      [
        [0, true, [['save', { name: 'hand-over', handOver: true }]]],
        [0, false, []],
        [0, false, []],
      ]
    );

    forgetMap3dHere();
    options.set('map', '2d');
  }

  // A new game opens on the player's start, once (#705), and a loaded one where it is.
  const mapViewCentre = MapView2D.prototype.centre,
    centred: string[] = [],
    startWith = (
      pendingSave: string | null,
      cityOnTile: number | null = null
    ): void => {
      receivers.splice(0);
      centred.length = 0;

      new GameSession({
        elements,
        transport,
        notifications: new Notifications(),
        notices: new Notices(),
        haltedUnits: new HaltedUnits(),
        debugFlags: new DebugFlags(false),
        notificationBar: new NotificationBar(elements.notificationArea),
        pendingSave,
        cheatsEnabled: false,
        setGameStarted: (): void => {},
        transportDisposers: [],
      }).start(makeMap(1, 1, cityOnTile));
    };

  MapView2D.prototype.centre = function (this: MapView2D, tile: Tile): void {
    centred.push(`${tile.x},${tile.y}`);
  };

  startWith(null);

  expect('the map waits for the first turn', centred, []);

  deliver('turnStarted');

  expect("a new game's first turn centres on the start", centred, ['1,0']);

  deliver('turnEnded');
  deliver('turnStarted');

  expect('and no later turn does', centred, ['1,0']);

  // A loaded one on the player's first city, or with none their first unit, rather than the map's corner (#826).
  startWith('a save', 0);
  deliver('turnStarted');

  expect("a loaded game opens on the player's first city", centred, ['0,0']);

  deliver('turnEnded');
  deliver('turnStarted');

  expect('and only on its first turn', centred, ['0,0']);

  startWith('a save');
  deliver('turnStarted');

  expect('a loaded game with no city opens on the first unit', centred, [
    '1,0',
  ]);

  MapView2D.prototype.centre = mapViewCentre;
  document.querySelectorAll('.welcome').forEach((welcome) => welcome.remove());

  // A game's objectives (#2124), as the session follows them: what is said of them, to whom and when.
  const objective = (id: string, status: string) => ({
      id,
      group: 'fixture',
      status,
      condition: { type: 'cities-owned', count: 1 },
      progress: { current: 0, target: status === 'locked' ? 0 : 1 },
      requires: [],
      reward: null,
      endsGame: null,
      completedTurn: null,
      failedTurn: null,
    }),
    storyWith = (turn: number, first: string, second: string): ObjectMap => {
      const map = makeMap(turn);

      Object.assign(map.objects['Player-1']!, {
        objectives: [objective('one', first), objective('two', second)],
      });

      return map;
    },
    objectivesSaid = (
      pendingSave: string | null,
      turn: number,
      observer?: () => ObserverState
    ): string[][] => {
      const said: string[] = [],
        notices = new Notices(),
        steps: string[][] = [];

      notices.add = (notification): void =>
        void said.push(`${notification.key} ${notification.data?.objective}`);
      receivers.splice(0);

      const followed = new GameSession({
        elements,
        transport,
        notifications: new Notifications(),
        notices,
        haltedUnits: new HaltedUnits(),
        debugFlags: new DebugFlags(false),
        notificationBar: new NotificationBar(elements.notificationArea),
        pendingSave,
        cheatsEnabled: false,
        setGameStarted: (): void => {},
        transportDisposers: [],
        ...(observer === undefined ? {} : { observer }),
      });

      followed.start(storyWith(turn, 'active', 'locked'));
      // What starting said, with the page ready for a notice.
      steps.push(said.splice(0));
      // The same again, as each turn sends it, then the first done.
      deliver('gameData', storyWith(turn + 1, 'active', 'locked'));
      steps.push(said.splice(0));
      deliver('gameData', storyWith(turn + 1, 'complete', 'active'));
      steps.push(said.splice(0));
      followed.dispose();
      document
        .querySelectorAll('.welcome')
        .forEach((welcome) => welcome.remove());

      return steps;
    },
    changed = ['Objective.completed one', 'Objective.active two'];

  expect(
    'a new game says the objective it starts with once it is drawn, nothing while it stays the same, and each change once',
    objectivesSaid(null, 1),
    [['Objective.active one'], [], changed]
  );
  expect(
    'a loaded game says nothing of what it was left with, and then each change',
    objectivesSaid('a save', 7),
    [[], [], changed]
  );
  expect(
    'nor does a game with no save that is met part of the way through, as one joined from another page is',
    objectivesSaid(null, 7),
    [[], [], changed]
  );
  expect(
    'and a watcher is told nothing at all',
    objectivesSaid(null, 1, () => ({
      players: [
        { id: 'Player-1', civilization: 'Egyptian', leader: 'RamessesII' },
      ],
      view: { kind: 'players', playerIds: ['Player-1'] },
      paused: false,
    })),
    [[], [], []]
  );

  // A world on a grid that can't be drawn here (#89): said, and back to the menu, with no game started.
  const alerts: string[] = [];
  let reloads = 0,
    hexStarted = false;

  Object.assign(window, {
    alert: (message: string) => alerts.push(message),
    location: { reload: () => reloads++ },
  });

  // A campaign's chapter is a new game, but its briefing has already said who you are.
  document.querySelectorAll('.welcome').forEach((welcome) => welcome.remove());

  const chapterMap = makeMap(1),
    start = (map: ReturnType<typeof makeMap>): void =>
      new GameSession({
        elements,
        transport,
        notifications: new Notifications(),
        notices: new Notices(),
        haltedUnits: new HaltedUnits(),
        debugFlags: new DebugFlags(false),
        notificationBar: new NotificationBar(elements.notificationArea),
        pendingSave: null,
        cheatsEnabled: false,
        setGameStarted: (): void => {},
        transportDisposers: [],
      }).start(map);

  (chapterMap.hierarchy as PlainObject).campaign = {
    id: 'fixture-campaign',
    chapter: 'landing',
  };
  setCampaigns([
    {
      id: 'fixture-campaign',
      chapters: [{ id: 'landing', set: 'fixture', seat: 'Egyptian' }],
    },
  ]);
  start(chapterMap);

  expect(
    'a chapter of a campaign is not welcomed',
    document.querySelectorAll('.welcome').length,
    0
  );

  start(makeMap(1));
  setCampaigns([]);

  expect(
    'and any other new game is',
    document.querySelectorAll('.welcome').length,
    1
  );

  document.querySelectorAll('.welcome').forEach((welcome) => welcome.remove());

  const hexMap = makeMap(1),
    receiversBefore = receivers.length;

  Object.assign(hexMap.objects['World-1'], { topologyId: 'hex-odd-r' });

  new GameSession({
    elements,
    transport,
    notifications: new Notifications(),
    notices: new Notices(),
    haltedUnits: new HaltedUnits(),
    debugFlags: new DebugFlags(false),
    notificationBar: new NotificationBar(elements.notificationArea),
    pendingSave: 'a save',
    cheatsEnabled: false,
    setGameStarted: (): void => {
      hexStarted = true;
    },
    transportDisposers: [],
  }).start(hexMap);

  expect(
    'a world on a grid that cannot be drawn is said, and the page goes back to the menu',
    [alerts, reloads],
    [['SavedGame.needs-grid'], 1]
  );
  expect(
    'with no game started and nothing registered',
    [hexStarted, receivers.length - receiversBefore],
    [false, 0]
  );

  // Auto end of turn sends End Turn once, until the worker answers it (#151): the patch that comes with the answer still
  //  has End Turn as the only thing left, and a second one could end the next turn before it started.
  receivers.splice(0);
  sent.splice(0);
  options.set('autoEndOfTurn', true);

  const endTurnMap = makeMap(1),
    endTurns = (): number =>
      sent.filter(
        ([name, data]) => name === 'action' && (data as any)?.name === 'EndTurn'
      ).length;

  Object.assign(endTurnMap.objects['Player-1'], {
    actions: [ref('EndTurn-1')],
    mandatoryActions: [ref('EndTurn-1')],
  });
  endTurnMap.objects['EndTurn-1'] = { _: 'EndTurn', id: 'EndTurn-1' };

  new GameSession({
    elements,
    transport,
    notifications: new Notifications(),
    notices: new Notices(),
    haltedUnits: new HaltedUnits(),
    debugFlags: new DebugFlags(false),
    notificationBar: new NotificationBar(elements.notificationArea),
    pendingSave: 'a save',
    cheatsEnabled: false,
    setGameStarted: (): void => {},
    transportDisposers: [],
  }).start(endTurnMap);

  deliver('turnStarted');

  expect('with only End Turn left, the turn is ended', endTurns(), 1);

  deliver('gameDataPatch', [
    update('Turn-1', { _: 'Turn', id: 'Turn-1', value: 1 }),
  ]);

  expect('the patch before its answer sends no second End Turn', endTurns(), 1);

  // Refused, as while talks are open (#491), in the order the worker sends it: the patch, the answer, then one more
  //  patch, which ends the turn again.
  deliver('gameDataPatch', [
    update('Turn-1', { _: 'Turn', id: 'Turn-1', value: 1 }),
  ]);
  deliver('actionHandled', { name: 'EndTurn' });

  expect('the answer alone sends nothing', endTurns(), 1);

  deliver('gameDataPatch', []);

  expect(
    'the patch after a refused End Turn ends the turn again',
    endTurns(),
    2
  );

  // Accepted: the patch, the answer and `turnEnded`.
  deliver('gameDataPatch', [
    update('Turn-1', { _: 'Turn', id: 'Turn-1', value: 2 }),
  ]);
  deliver('actionHandled', { name: 'EndTurn' });
  deliver('turnEnded');
  deliver('gameDataPatch', [
    update('Turn-1', { _: 'Turn', id: 'Turn-1', value: 2 }),
  ]);

  expect('not while waiting for the other civilizations', endTurns(), 2);

  deliver('turnStarted');

  expect('the next turn, with only End Turn left, is ended', endTurns(), 3);

  // That End Turn is never answered, as when it reached the worker before the turn was handed over: the next turn
  //  starts all the same, and is ended (#151).
  deliver('turnEnded');
  deliver('turnStarted');

  expect(
    'an End Turn never answered does not stop the next turn being ended',
    endTurns(),
    4
  );

  // The trade rates window holds the turn while it's open, and while rates it sent are unanswered: the figures until the
  //  answer are from before them, and moving them may have cleared the disorder that held the turn (#1058).
  deliver('turnEnded');

  const ratesWindow = openTradeRates(
    {
      id: 'PlayerTradeRates-1',
      all: [
        { _: 'Tax', value: 40 },
        { _: 'Luxuries', value: 0 },
        { _: 'Research', value: 60 },
      ],
    } as unknown as PlayerTradeRates,
    transport
  );

  deliver('turnStarted');

  expect('not while the trade rates window is open', endTurns(), 4);

  const luxuries = ratesWindow
    .element()
    .querySelectorAll('input[type="number"]')[1] as HTMLInputElement;

  luxuries.value = '20';
  luxuries.dispatchEvent(new Event('input'));
  (
    ratesWindow.element().querySelector('footer .btn-primary') as HTMLElement
  ).click();
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(
    'nor once it closes, while the rates it sent are unanswered',
    endTurns(),
    4
  );

  deliver('gameDataPatch', []);

  expect('nor on a patch before their answer', endTurns(), 4);

  deliver('actionHandled', { name: 'AdjustTradeRates' });

  expect('once they are answered, the turn is ended', endTurns(), 5);

  // That End Turn is on its way: a trade rates window opened now holds its moves rather than send them after it, and
  //  sends them once End Turn is refused and the turn goes on (#1169).
  const rateSends = (): number =>
      sent.filter(
        ([name, data]) =>
          name === 'action' && (data as any)?.name === 'AdjustTradeRates'
      ).length,
    rateSendsBefore = rateSends(),
    gapWindow = openTradeRates(
      {
        id: 'PlayerTradeRates-1',
        all: [
          { _: 'Tax', value: 40 },
          { _: 'Luxuries', value: 20 },
          { _: 'Research', value: 40 },
        ],
      } as unknown as PlayerTradeRates,
      transport
    ),
    gapTax = gapWindow
      .element()
      .querySelector('input[type="number"]') as HTMLInputElement;

  gapTax.value = '10';
  gapTax.dispatchEvent(new Event('input'));
  await new Promise((resolve) => setTimeout(resolve, 250));

  const heldWhileEnding = rateSends() - rateSendsBefore;

  deliver('actionHandled', { name: 'EndTurn' });
  await new Promise((resolve) => setTimeout(resolve, 250));

  expect(
    'a window opened while End Turn is on its way holds its moves, and sends them once it is refused',
    [heldWhileEnding, rateSends() - rateSendsBefore],
    [0, 1]
  );

  // Its rates answered and the window closed, the turn is ended again; a window opened now and closed with a move held
  //  sends nothing once the End Turn's answer says the turn has ended.
  deliver('gameDataPatch', []);
  deliver('actionHandled', { name: 'AdjustTradeRates' });
  (
    gapWindow.element().querySelector('footer .btn-primary') as HTMLElement
  ).click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  // OK sent the rates again, as the engine's patches never showed them taken here: answered too.
  deliver('actionHandled', { name: 'AdjustTradeRates' });

  const endTurnsBeforeAccepted = endTurns(),
    acceptedWindow = openTradeRates(
      {
        id: 'PlayerTradeRates-1',
        all: [
          { _: 'Tax', value: 10 },
          { _: 'Luxuries', value: 20 },
          { _: 'Research', value: 70 },
        ],
      } as unknown as PlayerTradeRates,
      transport
    ),
    acceptedTax = acceptedWindow
      .element()
      .querySelector('input[type="number"]') as HTMLInputElement,
    rateSendsBeforeAccepted = rateSends();

  acceptedTax.value = '60';
  acceptedTax.dispatchEvent(new Event('input'));
  (
    acceptedWindow.element().querySelector('footer .btn-primary') as HTMLElement
  ).click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  deliver('actionHandled', { name: 'EndTurn', turnEnded: true });
  await new Promise((resolve) => setTimeout(resolve, 250));
  deliver('turnEnded');

  expect(
    'closed before an End Turn that ends the turn, its rates are not sent after it',
    [endTurnsBeforeAccepted, rateSends() - rateSendsBeforeAccepted],
    [6, 0]
  );

  // An action raised by the player's last order, which has the turn wait for it (`holdsAutoEndTurn`, #2088), as a
  //  promotion won with a last move is: held until it's taken. One kept from the turn before doesn't hold it.
  {
    const unregister = playerActions.register('FixtureRaised', {
        panel: 'primary',
        queue: 45,
        holdsAutoEndTurn: true,
      }),
      playerOffered = (mandatory: string, ...raised: string[]): DataPatch => ({
        'Player-1': {
          type: 'update',
          value: {
            hierarchy: {
              ...(endTurnMap.objects['Player-1'] as PlainObject),
              actions: [
                ref(`${mandatory}-1`),
                ...raised.map((id) => ref(`FixtureRaised-${id}`)),
              ],
              mandatoryActions: [ref(`${mandatory}-1`)],
            },
            objects: {
              [`${mandatory}-1`]: { _: mandatory, id: `${mandatory}-1` },
              ...Object.fromEntries(
                raised.map((id) => [
                  `FixtureRaised-${id}`,
                  {
                    _: 'FixtureRaised',
                    id: `FixtureRaised-${id}`,
                    value: { id },
                  },
                ])
              ),
            },
          },
        },
      }),
      before = endTurns(),
      ended = (): number => endTurns() - before;

    deliver('gameDataPatch', [playerOffered('FixtureMandatory', 'kept')]);
    deliver('turnStarted');
    deliver('gameDataPatch', [playerOffered('FixtureMandatory', 'kept')]);
    deliver('turnEnded');
    deliver('gameDataPatch', [
      update('Turn-1', { _: 'Turn', id: 'Turn-1', value: 40 }),
    ]);
    // As the worker has it: what the rivals' turns came to, then the turn.
    deliver('gameDataPatch', [playerOffered('EndTurn', 'kept', 'won')]);
    deliver('turnStarted');

    const held = ended();

    deliver('gameDataPatch', [playerOffered('EndTurn', 'kept')]);

    expect(
      'the turn waits for an action the last order raised, until it is taken, and not for one kept from the turn before',
      [held, ended()],
      [0, 1]
    );

    deliver('actionHandled', { name: 'EndTurn', turnEnded: true });
    deliver('turnEnded');
    unregister();
  }

  options.set('autoEndOfTurn', false);

  // A watcher's notices (#607, #613): no End Turn clears them, so a turn's are kept until the turn after it has come,
  //  and a change of view, which sends a whole game's data, clears them all.
  receivers.splice(0);
  sent.splice(0);

  const watcherNotices = new Notices(),
    noticesShown = (): number =>
      watcherNotices.actions({
        player: { cities: [], civilization: null },
      } as any).length;

  let watched: ObserverState = {
    players: [
      { id: 'Player-1', civilization: 'Egyptian', leader: 'RamessesII' },
    ],
    view: { kind: 'players', playerIds: ['Player-1'] },
    paused: false,
  };

  new GameSession({
    elements,
    transport,
    notifications: new Notifications(),
    notices: watcherNotices,
    haltedUnits: new HaltedUnits(),
    debugFlags: new DebugFlags(false),
    notificationBar: new NotificationBar(elements.notificationArea),
    pendingSave: null,
    cheatsEnabled: false,
    setGameStarted: (): void => {},
    transportDisposers: [],
    observer: () => watched,
  }).start(makeMap(1));

  deliver('gameNotification', {
    bubble: true,
    key: 'SomethingHappened',
    data: {},
  });
  deliver('gameDataPatch', [
    update('Turn-1', { _: 'Turn', id: 'Turn-1', value: 1 }),
  ]);

  expect(
    'a watcher keeps a notice through the turn it came in',
    noticesShown(),
    1
  );

  // The turn's data comes after what it told of: the notice stays for that turn, and goes with the next.
  deliver('gameDataPatch', [
    update('Turn-1', { _: 'Turn', id: 'Turn-1', value: 2 }),
  ]);

  expect(
    "the turn's own data arriving keeps the notice, for the pause between turns",
    noticesShown(),
    1
  );

  deliver('gameNotification', {
    bubble: true,
    key: 'SomethingElse',
    data: {},
  });
  deliver('gameDataPatch', [
    update('Turn-1', { _: 'Turn', id: 'Turn-1', value: 3 }),
  ]);

  expect(
    "the next turn's data drops the earlier turn's notice and keeps its own",
    noticesShown(),
    1
  );

  deliver('gameData', makeMap(3));

  expect(
    "a change of view, which sends a whole game's data, clears them all",
    noticesShown(),
    0
  );

  // A civilization watched destroyed (#1854): the worker tells of it, and then changes the view itself.
  const loss = (): void =>
      deliver('gameNotification', { bubble: true, key: 'CityLost', data: {} }),
    state = (players: string[], watched: string): ObserverState => ({
      players: players.map((id) => ({
        id,
        civilization: 'Egyptian',
        leader: null,
      })),
      view: { kind: 'players', playerIds: [watched] },
      paused: false,
    });

  loss();
  // Another has come into the game in their place meanwhile, with the view not yet changed.
  deliver('observer', state(['Player-2', 'Player-3'], 'Player-1'));
  deliver('observer', state(['Player-2', 'Player-3'], 'Player-2'));
  deliver('gameData', makeMap(3));

  expect(
    'a view changed because the civilization watched is destroyed keeps the news of it',
    noticesShown(),
    1
  );

  deliver('observer', state(['Player-2', 'Player-3'], 'Player-3'));
  deliver('gameData', makeMap(3));

  expect('and the watcher changing it clears them again', noticesShown(), 0);

  // The reports that are one civilization's go with the whole map, which is nobody's game.
  {
    const scores = (): number =>
        document.querySelectorAll('dialog.civilization-score-report').length,
      pressF9 = (): number => {
        document.dispatchEvent(
          Object.assign(new KeyboardEvent('keydown', { key: 'F9' }), {
            code: 'F9',
          })
        );

        return scores();
      },
      view = (next: ObserverState['view']): void => {
        watched = { ...watched, view: next };
        deliver('observer', watched);
      };

    // The earlier games' pages listen still, each opening its own.
    const others = pressF9() - 1;

    view({ kind: 'world' });

    const shut = scores(),
      refused = pressF9() - others;

    view({ kind: 'players', playerIds: ['Player-1'] });
    closeViewWindows();

    expect(
      "a civilization's report closes as the whole map is watched, can't be opened over it, and can again after",
      [shut, refused, pressF9() - others],
      [0, 0, 1]
    );

    closeViewWindows();
    requested.length = 0;

    // The menu is given the view too: the last button is this game's.
    const listed = (): boolean => {
      const buttons = document.querySelectorAll('#game-menu button');

      buttons[buttons.length - 1]!.dispatchEvent(
        new Event('click', { bubbles: true })
      );

      const items = Array.from(document.querySelectorAll('[role="menuitem"]')),
        trade = items.some(
          ({ textContent }) => textContent === 'GameMenu.trade-report'
        );

      expect(
        'the menu is open',
        items.some(
          ({ textContent }) => textContent === 'GameMenu.wonders-report'
        ),
        true
      );
      items.forEach((item) => item.remove());

      return trade;
    };

    const before = listed();

    view({ kind: 'world' });

    expect(
      "the menu lists a civilization's reports, and not with the whole map watched",
      [before, listed()],
      [true, false]
    );

    document.dispatchEvent(
      Object.assign(new KeyboardEvent('keydown', { key: 'F7' }), { code: 'F7' })
    );

    const wonders = (): number =>
        document.querySelectorAll('dialog.wonders-report').length,
      openedThere = wonders();

    watched = { ...watched, paused: true };
    deliver('observer', watched);

    expect(
      'a report opened over the whole map stays as the game is paused',
      [openedThere > 0, wonders()],
      [true, openedThere]
    );

    view({ kind: 'players', playerIds: ['Player-1'] });

    const left = wonders();

    pressF9();

    const ofOne = scores();

    view({ kind: 'players', playerIds: ['Player-1', 'Player-2'] });

    const ofTwo = scores();

    pressF9();
    view({ kind: 'players', playerIds: ['Player-2'] });

    expect(
      'and closes as a civilization is watched instead, as theirs does with another added, or one in place of two',
      [left, ofOne > 0, ofTwo, scores()],
      [0, true, 0, 0]
    );

    requested.length = 0;
    view({ kind: 'players', playerIds: ['Player-1'] });
  }

  // How a city opens (#613): a player's own from the page's data, a watcher's by asking the worker for it, when it is
  //  a civilisation watched's, or any city of the whole map.
  const portalFor = (playerId: string): Portal =>
      ({
        playerId: () => playerId,
        transport: () => transport,
      } as unknown as Portal),
    cityOf = (playerId: string): CityData =>
      ({
        id: `City-${playerId}`,
        player: { id: playerId },
        tile: { x: 3, y: 4 },
      } as unknown as CityData),
    watching = (view: ObserverState['view']) =>
      observerCityOpener(transport, () => ({
        players: [],
        view,
        paused: false,
      }));

  expect(
    'a player opens their own cities and no others',
    [
      playerCityOpener().opens(cityOf('Player-1'), portalFor('Player-1')),
      playerCityOpener().opens(cityOf('Player-2'), portalFor('Player-1')),
    ],
    [true, false]
  );
  const viewer = { id: 'Player-1' } as unknown as Player,
    opener = playerCityOpener(() => viewer),
    opened: string[] = [],
    logged: unknown[] = [];

  const leaves = [
    cityWindows.register('broken', () => {
      throw new Error('broken');
    }),
    cityWindows.register('fixture', (city, { player }) =>
      city.player.id === 'Player-2'
        ? () => void opened.push(`${city.id} for ${player.id}`)
        : null
    ),
  ];

  console.error = (...args: unknown[]): void => void logged.push(args[0]);
  opener.open(cityOf('Player-2'), portalFor('Player-1'));
  expect(
    'and another’s where a plugin opens something for it, past one that fails',
    [
      opener.opens(cityOf('Player-2'), portalFor('Player-1')),
      opener.opens(cityOf('Player-3'), portalFor('Player-1')),
      opened,
      new Set(logged).size,
    ],
    [true, false, ['City-Player-2 for Player-1'], 1]
  );
  console.error = consoleError;
  leaves.forEach((leave) => leave());

  expect(
    "a watcher opens the watched civilisations' cities and no others",
    [
      watching({ kind: 'players', playerIds: ['Player-1'] }).opens(
        cityOf('Player-1'),
        portalFor('Player-1')
      ),
      watching({ kind: 'players', playerIds: ['Player-1'] }).opens(
        cityOf('Player-2'),
        portalFor('Player-1')
      ),
      watching({ kind: 'world' }).opens(
        cityOf('Player-2'),
        portalFor('Player-1')
      ),
    ],
    [true, false, true]
  );

  watching({ kind: 'world' }).open(cityOf('Player-2'), portalFor('Player-1'));

  expect(
    'a watcher opening a city asks the worker for the city on its square',
    requested,
    [['observeCity', [{ x: 3, y: 4 }]]]
  );

  // The active unit's card (#743): the classic one and the strip at the bottom left, or under the new interface the
  //  card with the unit's actions in it, and no strip.
  expect(
    'the classic interface keeps the classic card and the actions strip',
    [
      document.getElementById('unitInfo')?.classList.contains('ui-unit-card'),
      document.getElementById('unit-actions') !== null,
    ],
    [false, true]
  );

  applyInterface('modern', null);

  new GameSession({
    elements,
    transport,
    notifications: new Notifications(),
    notices: new Notices(),
    haltedUnits: new HaltedUnits(),
    debugFlags: new DebugFlags(false),
    notificationBar: new NotificationBar(elements.notificationArea),
    pendingSave: 'a save',
    cheatsEnabled: false,
    setGameStarted: (): void => {},
    transportDisposers: [],
  }).start(makeMap(1));

  expect(
    'the new interface puts the actions in the card, and the strip goes',
    [
      document.getElementById('unitInfo')?.classList.contains('ui-unit-card'),
      document.querySelectorAll('#unitInfo > .ui-unit-card-actions').length,
      document.getElementById('unit-actions'),
    ],
    [true, 1, null]
  );

  applyInterface('classic', null);

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL gameSession: ${
        failures.length
      } of ${checks} checks\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS gameSession: ${checks} checks\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL gameSession: ${error.stack ?? error}\n`);
  process.exit(1);
});
