// Scenarios, from the main menu (#2353): offered in both interfaces' menus only while there is a scenario this page can
//  draw; which scenario, then who to play as, then the difficulty level, in each interface's own list; Start sends the
//  scenario's rule set, then its own seats with the one chosen a person's, and nothing the scenario fixes; and nothing
//  New Game remembers is touched. And a scenario that refused its opening (#2370): said plainly, with only the way back
//  to the menu.
//
// Run over the fake store (`tools/saved-game.js`), for the saves the menu reads.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import { document } from './lib/dom';
import './lib/interfaces';
import './lib/grids';
import './lib/artPacks';
import './lib/selectValue';

// What New Game keeps, as a browser keeps it.
const stored = new Map<string, string>();

(globalThis as any).localStorage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => void stored.set(key, value),
  removeItem: (key: string) => void stored.delete(key),
};

import MainMenu from '@civ-clone/ui-interface-classic/components/MainMenu';
import TitleMenu from '@civ-clone/ui-interface-modern/components/TitleMenu';
import Request from '@civ-clone/core-data-client/Request';
import Transport from '@civ-clone/ui-client/Transport';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { resetStore } from './lib/FakeStore';
import { join } from 'node:path';
import { provideSaveLoader } from '@civ-clone/ui-menus/lib/savedGame';
import { readFileSync } from 'node:fs';
import setCityFounder from '@civ-clone/ui-client/lib/cityFounder';
import {
  deleteSave,
  keepSave,
  listSaves,
} from '@civ-clone/ui-client/lib/browserSaves';
import { setBuild } from '@civ-clone/ui-client/lib/build';
import {
  addMainMenuExtra,
  mainMenuExtras,
  provideMainMenuReturn,
} from '@civ-clone/ui-client/lib/mainMenu';
import { provideStartPreparation } from '@civ-clone/ui-client/lib/startPreparation';
import openGameOver, {
  openScenarioRefused,
} from '@civ-clone/ui-client/lib/gameOver';
import { GameOverDetails } from '@civ-clone/ui-protocol/reports';
import { tipText } from '@civ-clone/ui-menus/components/GameTips';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import refusedScenario from '@civ-clone/ui-game/lib/refusedScenario';
import gameMenuEntries from '@civ-clone/ui-client/lib/gameMenu';
import partitionActions from '@civ-clone/ui-client/lib/playerActionPanels';
import {
  forgetGameLacks,
  gameLacks,
  loadGameLacks,
  setGameLacks,
} from '@civ-clone/ui-client/lib/gameLacks';
import {
  beginProgress,
  endAllProgress,
} from '@civ-clone/ui-platform/lib/progress';
import {
  SCENARIO_REFUSED,
  isScenarioDescription,
  scenarioOptions,
  scenarioSeats,
} from '@civ-clone/ui-protocol/lib/scenario';
import {
  hasScenarios,
  scenarioChoices,
  scenariosAsked,
  setScenarios,
} from '@civ-clone/ui-menus/lib/scenarios';
import askScenario, {
  scenariosMenuExtra,
} from '@civ-clone/ui-menus/components/scenarios';
import { askNewGame } from '@civ-clone/ui-menus/components/newGame';
import { setUnofferedSets } from '@civ-clone/ui-menus/lib/pluginSets';
import { ruleSetMapTileset } from '@civ-clone/ui-assets/lib/tilesets';

setBuild({ version: '0.0.0@test', musicWorkletUrl: 'dist/musicWorklet.js' });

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
    process.stderr.write(`FAIL scenarios: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: {
    storage: {
      persisted: async (): Promise<boolean> => false,
      persist: async (): Promise<boolean> => true,
    },
  },
});

assetStore.hasAllAssets = async (): Promise<boolean> => true;
assetStore.importedCount = async (): Promise<number> => 289;

const settle = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

// The scenario as the worker tells of it, and as civ.one's build has it.
const SEATS = [
    { civilization: 'Wei', leader: 'CaoCao', choosable: true },
    { civilization: 'Hebei', leader: 'YuanShao', choosable: true },
    // One only the computer plays.
    { civilization: 'Shu', leader: 'LiuBei', choosable: false },
    { civilization: 'Wu', leader: 'SunQuan', choosable: true },
  ],
  SCENARIO = { seats: SEATS, topologyId: 'square' };

/** A page's transport to a worker with civ.one's default rules and the one scenario. Everything is in `log`. */
const fakeWorker = (chosen: string | null = null) => {
  const log: [string, unknown][] = [],
    worker = { chosen, levels: ['Chieftain', 'Warlord', 'Prince', 'King'] },
    transport = {
      replace: (): void => {
        log.push(['replace', worker.chosen]);
        worker.chosen = null;
      },
      send: (channel: string, data: unknown): void => {
        log.push([`send:${channel}`, data]);
      },
      receive: (): (() => void) => () => {},
      receiveOnce: (): (() => void) => () => {},
      request: (request: Request): Promise<unknown> => {
        const [args] = request.args();

        log.push([request.channel(), args]);

        switch (request.channel()) {
          case 'pluginSets':
            return Promise.resolve({
              sets: [
                {
                  id: 'civ1-enhanced',
                  tileset: null,
                  tilesets: [],
                  original: null,
                },
                // New Game doesn't offer it, and it isn't a scenario: never listed as one.
                {
                  id: 'hidden-rules',
                  tileset: null,
                  tilesets: [],
                  original: null,
                  offered: false,
                },
                {
                  id: 'three-kingdoms',
                  tileset: null,
                  tilesets: [],
                  original: null,
                  offered: false,
                  scenario: SCENARIO,
                },
              ],
              default: 'civ1-enhanced',
              chosen: worker.chosen,
            });
          case 'choosePluginSet':
            if (worker.chosen !== null) {
              return Promise.reject(new Error('loaded already'));
            }

            worker.chosen =
              typeof args === 'string' ? args : (args as { id: string }).id;

            return Promise.resolve(worker.chosen);
          case 'difficulties':
            worker.chosen ??= 'civ1-enhanced';

            return Promise.resolve(
              worker.levels.map((name, level) => ({ name, level }))
            );
          case 'setOptions':
            return Promise.resolve(null);
          default:
            return new Promise(() => {});
        }
      },
    } as unknown as Transport;

  return { log, transport, worker };
};

const text = (element: Element | null | undefined): string =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim(),
  top = (): HTMLElement =>
    Array.from(document.querySelectorAll<HTMLElement>('dialog[open]')).pop()!,
  closeAll = (): void =>
    document
      .querySelectorAll('dialog')
      .forEach((dialog: Element) => dialog.remove()),
  title = (): string =>
    text(top()?.querySelector('header')).replace(/Close$/, ''),
  // The new interface's list: each row's name and the line beneath it, and the button that chooses.
  modern = {
    rows: (): (string | null)[][] =>
      Array.from(top().querySelectorAll('.ui-choice-row')).map((row) => [
        row.querySelector('.ui-choice-name')?.textContent ?? null,
        row.querySelector('.ui-choice-meta')?.textContent ?? null,
      ]),
    primary: (): string | null =>
      top().querySelector('.btn-primary')?.textContent ?? null,
    choose: (name: string): void => {
      const row = Array.from(
        top().querySelectorAll<HTMLElement>('.ui-choice-row')
      ).find((row) => text(row.querySelector('.ui-choice-name')) === name)!;

      row.click();
      (top().querySelector('.btn-primary') as HTMLButtonElement).click();
    },
  },
  // The classic one: a line each.
  classic = {
    rows: (): string[] =>
      Array.from(top().querySelectorAll('option')).map((option) =>
        text(option)
      ),
    choose: (value: string): void => {
      const select = top().querySelector('select') as HTMLSelectElement;

      select.value = value;
      select.dispatchEvent(
        new (globalThis as any).KeyboardEvent('keydown', {
          bubbles: true,
          key: 'Enter',
        })
      );
    },
  };

const openMenus = async (
  transport: Transport
): Promise<{
  modern: HTMLElement;
  classic: HTMLElement;
  remove: () => void;
}> => {
  document.body.innerHTML = '';

  const modern = document.createElement('div'),
    classic = document.createElement('div');

  document.body.append(modern, classic);

  const title = new TitleMenu(modern, transport),
    main = new MainMenu(classic, transport);

  await settle();

  return {
    modern,
    classic,
    remove: (): void => {
      title.remove();
      main.remove();
    },
  };
};

const modernItems = (element: HTMLElement): string[] =>
    Array.from(element.querySelectorAll('.ui-title-menu-item')).map(
      (item) => (item as HTMLElement).dataset.item ?? ''
    ),
  classicButtons = (element: HTMLElement): string[] =>
    Array.from(element.querySelectorAll('nav button'))
      .filter((button) => !(button as HTMLElement).hidden)
      .map((button) => button.textContent ?? '');

(async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  addFormatters(i18next);
  await import('./lib/strings');
  // The installed scenario's own names, as the page loads them with every UI package's.
  await import('@civ-clone/ui-three-kingdoms/translations/en');
  resetStore();

  // What a scenario is, as the worker and the build hold a set's `scenario` to.
  expect(
    'a scenario is its seats, each a civilization, a leader where it has one and whether a person may play it, and its grid where it says: anything else is none',
    [
      isScenarioDescription(SCENARIO),
      isScenarioDescription({
        seats: [{ civilization: 'Wei', choosable: true }],
      }),
      isScenarioDescription(null),
      isScenarioDescription({ seats: [] }),
      isScenarioDescription({ seats: [{ civilization: 'Wei' }] }),
      isScenarioDescription({
        seats: [{ civilization: 'Wei', leader: '', choosable: true }],
      }),
      isScenarioDescription({ seats: [SEATS[0], SEATS[0]] }),
      isScenarioDescription({ seats: SEATS, topologyId: 4 }),
    ],
    [true, true, false, false, false, false, false, false]
  );
  expect(
    'its seats as the game is sent them: all of them, in its order, the one chosen a person’s; all the computer’s for a watched game; and never one a person may not play, or one it hasn’t',
    [
      scenarioSeats(SCENARIO, 'Wu'),
      scenarioSeats(SCENARIO, null).map(({ kind }) => kind),
      ['Shu', 'Roman'].map((playAs) => {
        try {
          scenarioSeats(SCENARIO, playAs);

          return null;
        } catch (error) {
          return (error as Error).message;
        }
      }),
    ],
    [
      [
        { kind: 'computer', civilization: 'Wei', leader: 'CaoCao' },
        { kind: 'computer', civilization: 'Hebei', leader: 'YuanShao' },
        { kind: 'computer', civilization: 'Shu', leader: 'LiuBei' },
        { kind: 'human', civilization: 'Wu', leader: 'SunQuan' },
      ],
      ['computer', 'computer', 'computer', 'computer'],
      [
        '"Shu" isn\'t a seat of this scenario a person may play.',
        '"Roman" isn\'t a seat of this scenario a person may play.',
      ],
    ]
  );
  expect(
    'and its options: the level, every rule set as it starts, and the seats; no size, grid, edges or number of players',
    Object.keys(scenarioOptions(SCENARIO, 'Wei', 'King')).sort(),
    ['difficulty', 'ruleSets', 'seats']
  );

  // The menu's item, as the page's entry adds it.
  const started: string[] = [];
  let menuTransport = fakeWorker().transport;

  // The page's address, as the menu reads it: asking for scenarios, until a check below takes that away.
  let search = '?scenarios=1';

  addMainMenuExtra(
    scenariosMenuExtra(
      () => menuTransport,
      () => search
    )
  );

  provideStartPreparation(async (grid): Promise<boolean> => {
    started.push(grid);

    return true;
  });

  for (const [interfaceName] of [['modern'], ['classic']] as const) {
    applyInterface(interfaceName, null);

    setScenarios([]);

    {
      const menus = await openMenus(menuTransport);

      expect(
        `${interfaceName}: with no scenario installed, neither menu offers Scenarios`,
        [
          modernItems(menus.modern).includes('scenarios'),
          classicButtons(menus.classic).includes('Scenarios'),
          mainMenuExtras().length,
        ],
        [false, false, 0]
      );

      menus.remove();
    }

    // One whose own art isn't here is none to play.
    setScenarios([{ id: 'elsewhere', tilesets: ['art-nobody-has'] }]);

    expect(
      `${interfaceName}: nor with only a scenario whose own art isn't here`,
      [hasScenarios(), mainMenuExtras().length],
      [false, 0]
    );

    setScenarios([
      { id: 'elsewhere', tilesets: ['art-nobody-has'] },
      { id: 'three-kingdoms', tilesets: [] },
    ]);

    const { log, transport } = fakeWorker();

    menuTransport = transport;
    stored.clear();
    stored.set(
      'civ.newGame',
      JSON.stringify({
        'civ1-enhanced': { topologyId: 'hex-odd-r', size: 'huge', players: 3 },
      })
    );
    stored.set('civ.difficulty', 'Warlord');
    started.length = 0;

    // Not offered yet (#2353): without `?scenarios=1` in the address neither menu has the item, and S does nothing.
    for (const without of ['', '?scenarios=0', '?p2p=1']) {
      search = without;

      // A scenario's game kept in the browser is still there to go on with: Continue asks nothing of the address.
      await keepSave(
        'Shu, turn 3',
        new Blob(['']),
        'autosave',
        () => {},
        () => Date.now(),
        { civilization: 'Shu', turn: 3, year: 202 }
      );

      const menus = await openMenus(transport),
        before = log.length;

      document.body.dispatchEvent(
        new (globalThis as any).KeyboardEvent('keydown', {
          key: 's',
          bubbles: true,
          cancelable: true,
        })
      );

      await settle();

      expect(
        `${interfaceName}: with a scenario to play but '${without}' as the address, Continue still leads for a saved game, neither menu offers Scenarios, and S asks the worker nothing`,
        [
          scenariosAsked(without),
          modernItems(menus.modern)[0],
          modernItems(menus.modern).includes('scenarios'),
          classicButtons(menus.classic).includes('Scenarios'),
          mainMenuExtras().length,
          log.length - before,
        ],
        [false, 'continue', false, false, 0, 0]
      );

      menus.remove();
      await deleteSave((await listSaves())[0]!.savedAt);
    }

    // And a real game of the scenario, saved by the engine's own suite (`threeKingdoms`'s `play`, kept as a fixture),
    //  goes on from Continue with no `?scenarios=1`: its seats are shown, and it is loaded as the scenario's set.
    if (interfaceName === 'modern') {
      search = '';

      const loads: { pluginSet: unknown; seats: unknown }[] = [];

      provideSaveLoader((load): void => {
        loads.push({
          pluginSet: JSON.parse(load.data).pluginSet,
          seats: load.seats,
        });
      });

      await keepSave(
        'Shu, turn 22',
        new Blob([
          readFileSync(
            join(
              process.cwd(),
              'tests',
              'ui',
              'fixtures',
              'three-kingdoms-save.json.gz'
            )
          ),
        ]),
        'autosave',
        () => {},
        () => Date.now(),
        { civilization: 'Shu', turn: 22, year: 210.5 }
      );

      // A worker of its own, which says which computer players there are, as the seats' window asks.
      const other = fakeWorker().transport,
        menus = await openMenus({
          ...other,
          request: (request: Request): Promise<unknown> =>
            request.channel() === 'aiClients'
              ? Promise.resolve(['SimpleAIClient'])
              : other.request(request),
        } as unknown as Transport);

      document.body.dispatchEvent(
        new (globalThis as any).KeyboardEvent('keydown', {
          key: 'c',
          bubbles: true,
          cancelable: true,
        })
      );

      // The save is unpacked and read first, which takes as long as it takes: waited for, not timed.
      const waitFor = async (there: () => boolean): Promise<void> => {
        for (let tries = 0; tries < 400 && !there(); tries++) {
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
      };

      await waitFor(
        () => document.querySelector('.resume-game-window') !== null
      );

      const seats = document.querySelector('.resume-game-window'),
        civilizations = Array.from(
          seats?.querySelectorAll('table.seats tbody tr') ?? []
        ).map((row) => row.querySelector('td')?.textContent);

      (seats?.querySelector('button.resume') as HTMLButtonElement)?.click();

      await waitFor(() => loads.length > 0);

      expect(
        'with no ?scenarios=1, Continue shows the seats of a saved game of the Three Kingdoms and loads it, as the scenario it is',
        [
          modernItems(menus.modern).includes('scenarios'),
          civilizations.length,
          loads.map(({ pluginSet }) => pluginSet),
        ],
        [false, 4, ['three-kingdoms']]
      );

      provideSaveLoader(null);
      menus.remove();
      document.querySelector('.resume-game-window')?.remove();
      await deleteSave((await listSaves())[0]!.savedAt);
    }

    search = '?scenarios=1';

    const kept = JSON.stringify([...stored]),
      menus = await openMenus(transport);
    let removed = 0;

    expect(
      `${interfaceName}: with one this page can draw, both menus offer Scenarios, after Earth and before Load`,
      [
        modernItems(menus.modern),
        menus.modern
          .querySelector('[data-item="scenarios"]')
          ?.getAttribute('aria-keyshortcuts'),
        text(menus.modern.querySelector('[data-item="scenarios"] .key')),
        classicButtons(menus.classic).includes('Scenarios'),
      ],
      [
        [
          'new-game',
          'earth',
          'scenarios',
          'load-game',
          'hall-of-fame',
          'how-to-play',
          'options',
        ],
        'S',
        'S',
        true,
      ]
    );

    // Opened as a player opens it: the new menu's by its key, the classic one's by its button.
    if (interfaceName === 'modern') {
      document.body.dispatchEvent(
        new (globalThis as any).KeyboardEvent('keydown', {
          key: 's',
          bubbles: true,
          cancelable: true,
        })
      );
    } else {
      (
        Array.from(menus.classic.querySelectorAll('nav button')).find(
          (button) => button.textContent === 'Scenarios'
        ) as HTMLButtonElement
      ).click();
    }

    await settle();

    // The menus' own `finished` takes the menu away: here, counted through a second opening below.
    expect(
      `${interfaceName}: it asks the worker what it has, for the art here, loading nothing, and lists the scenarios it tells of: the one, still shown, by its name and its own description, and no set that isn't a scenario`,
      [
        log.map(([channel]) => channel),
        title(),
        // With what the scenario's own package says of it, where the interface has room for it.
        interfaceName === 'modern'
          ? modern
              .rows()
              .map(([name, description]) => [
                name,
                String(description).slice(0, 21),
              ])
          : classic.rows(),
        interfaceName === 'modern' ? modern.primary() : null,
      ],
      [
        ['pluginSets'],
        'Which scenario?',
        interfaceName === 'modern'
          ? [['Three Kingdoms', 'China from 200 to 280']]
          : ['Three Kingdoms'],
        interfaceName === 'modern' ? 'Play Three Kingdoms' : null,
      ]
    );

    if (interfaceName === 'modern') {
      modern.choose('Three Kingdoms');
    } else {
      classic.choose('three-kingdoms');
    }

    await settle();

    expect(
      `${interfaceName}: then who to play as: each seat a person may take, by its power and leader, and not the computer's own`,
      [
        title(),
        interfaceName === 'modern' ? modern.rows() : classic.rows(),
        log.map(([channel]) => channel),
      ],
      [
        'Play as…',
        interfaceName === 'modern'
          ? [
              ['Wei', 'Cao Cao'],
              ['Hebei', 'Yuan Shao'],
              ['Wu', 'Sun Quan'],
            ]
          : ['Wei (Cao Cao)', 'Hebei (Yuan Shao)', 'Wu (Sun Quan)'],
        ['pluginSets'],
      ]
    );

    if (interfaceName === 'modern') {
      modern.choose('Wu');
    } else {
      classic.choose('Wu');
    }

    await settle();

    expect(
      `${interfaceName}: the worker is given the scenario's rules, and asked their levels: the list starts on the level played last`,
      [
        log.map(([channel]) => channel),
        log.find(([channel]) => channel === 'choosePluginSet')?.[1],
        title(),
        interfaceName === 'modern'
          ? text(
              top().querySelector(
                '.ui-choice-row[aria-selected="true"] .ui-choice-name'
              )
            ).includes('Warlord')
          : (top().querySelector('select') as HTMLSelectElement).value ===
            'Warlord',
        // It names no art of its own, so its map is drawn with the player's choice for its grid.
        ruleSetMapTileset('square'),
      ],
      [
        ['pluginSets', 'choosePluginSet', 'difficulties'],
        'three-kingdoms',
        'Difficulty level',
        true,
        null,
      ]
    );

    if (interfaceName === 'modern') {
      const row = Array.from(
        top().querySelectorAll<HTMLElement>('.ui-choice-row')
      ).find((row) => text(row).includes('King'))!;

      row.click();
      (top().querySelector('.btn-primary') as HTMLButtonElement).click();
    } else {
      classic.choose('King');
    }

    await settle();

    expect(
      `${interfaceName}: Start sends the level and the scenario's own seats, the one chosen a person's and the rest the computer's, with nothing the scenario fixes, readies the art for its grid, and starts`,
      [log.slice(3), started],
      [
        [
          [
            'setOptions',
            {
              seats: [
                { kind: 'computer', civilization: 'Wei', leader: 'CaoCao' },
                {
                  kind: 'computer',
                  civilization: 'Hebei',
                  leader: 'YuanShao',
                },
                { kind: 'computer', civilization: 'Shu', leader: 'LiuBei' },
                { kind: 'human', civilization: 'Wu', leader: 'SunQuan' },
              ],
              difficulty: 'King',
              ruleSets: [],
            },
          ],
          ['send:start', null],
        ],
        ['square'],
      ]
    );
    expect(
      `${interfaceName}: nothing New Game remembers is touched: not the game last started, nor how, nor the level`,
      JSON.stringify([...stored]),
      kept
    );
    expect(
      `${interfaceName}: and the menu it was opened from has gone, as for any new game`,
      // Taken out of the page a moment later: no longer the active menu, at once.
      (interfaceName === 'modern'
        ? menus.modern
        : menus.classic
      ).classList.contains('active'),
      false
    );

    menus.remove();
    closeAll();

    // From a page that can't be told to take the menu away, a second start counts it.
    {
      const again = fakeWorker('civ1-enhanced');

      askScenario(again.transport, () => void removed++);
      await settle();
      (interfaceName === 'modern'
        ? (): void => modern.choose('Three Kingdoms')
        : (): void => classic.choose('three-kingdoms'))();
      await settle();
      (interfaceName === 'modern'
        ? (): void => modern.choose('Wei')
        : (): void => classic.choose('Wei'))();
      await settle();

      expect(
        `${interfaceName}: a worker that has other rules already is replaced with a new one for the scenario's`,
        again.log.map(([channel, data]) =>
          channel === 'replace' || channel === 'choosePluginSet'
            ? [channel, data]
            : channel
        ),
        [
          'pluginSets',
          ['replace', 'civ1-enhanced'],
          ['choosePluginSet', 'three-kingdoms'],
          'difficulties',
        ]
      );

      (interfaceName === 'modern'
        ? (): void => {
            (top().querySelector('.btn-primary') as HTMLButtonElement).click();
          }
        : (): void => classic.choose('Warlord'))();
      await settle();

      expect(
        `${interfaceName}: and what takes the menu away is called once, before the game is started`,
        [
          removed,
          again.log.slice(-2).map(([channel]) => channel),
          (again.log.find(([channel]) => channel === 'setOptions')?.[1] as any)
            ?.seats[0],
        ],
        [
          1,
          ['setOptions', 'send:start'],
          { kind: 'human', civilization: 'Wei', leader: 'CaoCao' },
        ]
      );

      closeAll();
    }

    // After a scenario, New Game is as it was: the worker's scenario is replaced, and the default is what's offered.
    {
      const after = fakeWorker('three-kingdoms');

      setUnofferedSets(['three-kingdoms']);
      askNewGame(after.transport, undefined, () => {});
      await settle();

      expect(
        `${interfaceName}: New Game after a scenario doesn't list it`,
        [
          title(),
          (interfaceName === 'modern'
            ? modern.rows().map(([name]) => name)
            : classic.rows()
          ).some((row) => /three|kingdoms/i.test(row ?? '')),
        ],
        ['Which game?', false]
      );

      setUnofferedSets([]);
      closeAll();
    }

    expect(
      `${interfaceName}: and its choices are still as they were kept`,
      JSON.stringify([...stored]),
      kept
    );

    // A scenario that refused its opening (#2370).
    {
      const leaving: string[] = [],
        details: GameOverDetails = {
          id: 'GameResult-1',
          reason: SCENARIO_REFUSED,
          you: { civilization: 'Wei', leader: 'CaoCao' },
          winner: null,
          turn: 0,
          year: 190,
          difficulty: 'King',
          score: null,
          rating: null,
          famousLeader: null,
          discovery: null,
          scoringComplete: false,
          keepPlaying: false,
        };

      provideMainMenuReturn((): void => {
        leaving.push('menu');
        closeAll();
      });

      const hallBefore = stored.get('civ.hallOfFame') ?? null,
        opened = openScenarioRefused(details, {
          leaving: () => void leaving.push('leaving'),
        });

      await settle();

      const refusedWindow = top();

      expect(
        `${interfaceName}: a refused scenario is said plainly, in its package's words, with no score, rating or Hall of Fame, and only the way back to the menu`,
        [
          text(refusedWindow.querySelector('header')).replace(/Close$/, ''),
          text(refusedWindow.querySelector('.ending')),
          refusedWindow.querySelector('table') === null,
          refusedWindow.querySelector('.rating') === null,
          Array.from(refusedWindow.querySelectorAll('footer button')).map(
            (button) => button.textContent
          ),
          stored.get('civ.hallOfFame') ?? null,
        ],
        [
          'The scenario could not be set up',
          'The opening position could not be placed, so this game cannot be played. Start the scenario again with every one of its powers in the game.',
          true,
          true,
          ['Main menu'],
          hallBefore,
        ]
      );

      (
        refusedWindow.querySelector('footer button') as HTMLButtonElement
      ).click();
      // And whatever closes it afterwards doesn't leave twice.
      opened.close();
      await settle();

      expect(
        `${interfaceName}: its button goes back to the main menu, once`,
        leaving,
        ['leaving', 'menu']
      );

      provideMainMenuReturn(null);
      closeAll();
    }
  }

  // The page's own words for a refusal, where the scenario's package gives none.
  {
    const kept = {
      title: i18next.getResource(
        'en',
        'default',
        'GameOver.scenario-refused.title'
      ),
      body: i18next.getResource(
        'en',
        'default',
        'GameOver.scenario-refused.body'
      ),
    };

    expect(
      'the installed scenario’s package words the refusal itself',
      [typeof kept.title, typeof kept.body],
      ['string', 'string']
    );
    expect(
      'and the page has words of its own for one that doesn’t',
      [
        i18next.t('ScenarioRefused.title'),
        i18next.t('ScenarioRefused.body'),
        i18next.t('GameOver.another-refusal.title', {
          defaultValue: i18next.t('ScenarioRefused.title'),
        }),
      ],
      [
        'The scenario could not be set up',
        'Its opening position could not be placed, so this game cannot be played.',
        'The scenario could not be set up',
      ]
    );
  }

  // The page's part when a scenario is refused (#2370), as its start wires it: what the worker sends, in its order.
  {
    const done: string[] = [],
      details = (reason: string): GameOverDetails =>
        ({
          id: 'GameResult-1',
          reason,
          you: { civilization: 'Wei', leader: 'CaoCao' },
          winner: null,
          turn: 0,
          year: 190,
          difficulty: 'King',
          score: null,
          rating: null,
          famousLeader: null,
          discovery: null,
          scoringComplete: false,
          keepPlaying: false,
        } as GameOverDetails),
      // What a new game says it waits for, as it is started.
      waiting = beginProgress('Loading.world');

    provideMainMenuReturn((): void => {
      done.push('menu');
      closeAll();
    });

    const refusal = refusedScenario({
        tell: (told): void => {
          done.push('told');
          openScenarioRefused(told, {
            leaving: () => void done.push('leaving'),
          });
        },
        stopWaiting: (): void => {
          done.push('stopped waiting');
          endAllProgress();
        },
      }),
      // The page's two receivers.
      gameOver = (told: GameOverDetails): void => {
        if (refusal.heard(told)) {
          return;
        }

        done.push(`ending ${told.reason}`);
      },
      gameData = (): void => {
        if (refusal.refused()) {
          return;
        }

        done.push('drawn');
      };

    gameOver(details(SCENARIO_REFUSED));
    await settle();

    const told = top();

    // Whatever else is sent of a game that never began.
    gameData();
    gameOver(details(SCENARIO_REFUSED));
    gameOver(details('date'));

    expect(
      'the page, told a scenario was refused before any game arrives, stops waiting for the world and says so once; a game sent after it isn’t drawn, and no other ending is shown over it',
      [
        done,
        text(told.querySelector('header')).replace(/Close$/, ''),
        document.querySelectorAll('dialog[open]').length,
      ],
      [['stopped waiting', 'told'], 'The scenario could not be set up', 1]
    );

    (told.querySelector('footer button') as HTMLButtonElement).click();
    await settle();

    expect(
      'and its button leaves for the main menu',
      [done.slice(2), document.querySelectorAll('dialog[open]').length],
      [['leaving', 'menu'], 0]
    );

    // An ordinary ending is the page's to show, and its game to draw.
    const ordinary = refusedScenario({
      tell: (): void => void done.push('told again'),
      stopWaiting: (): void => void done.push('stopped again'),
    });

    expect(
      'an ending that isn’t a refusal is left to the page, and its game is drawn',
      [ordinary.heard(details('date')), ordinary.refused(), done.length],
      [false, false, 4]
    );

    provideMainMenuReturn(null);
    waiting.end();
  }

  // What a game has none of (#2353): the Game menu leaves out the report that is only about it.
  {
    const reports = (): string[] =>
      gameMenuEntries({ nobodys: false, spaceship: false }).reports.map(
        ({ label }) => label
      );

    setGameLacks([]);

    const ordinary = reports();

    setGameLacks(['wonders']);

    expect(
      'a game with no Wonders has no Wonders of the World in its Game menu, and every other report; an ordinary game has them all',
      [
        ordinary.includes('GameMenu.wonders-report'),
        reports(),
        gameLacks('wonders'),
        gameLacks(undefined),
      ],
      [
        true,
        ordinary.filter((label) => label !== 'GameMenu.wonders-report'),
        true,
        false,
      ]
    );

    // And a game with one government to rule by offers no revolution, among the player's other actions.
    const offered = (): string[] =>
      partitionActions(
        [
          { _: 'AdjustTradeRates' },
          { _: 'Revolution' },
          { _: 'EndTurn' },
        ] as never[],
        [],
        false
      ).secondary.map(({ _ }) => _);

    setGameLacks(['governments']);

    const without = offered();

    forgetGameLacks();

    expect(
      'a game with one government offers no revolution; an ordinary game does',
      [without, offered()],
      [['AdjustTradeRates'], ['AdjustTradeRates', 'Revolution']]
    );

    expect('and it is forgotten with the game', reports(), ordinary);

    // As the page asks: the worker's answer is what it goes by, and one from a game left meanwhile is passed over.
    const worker = (answer: unknown, founders: unknown = []) =>
        ({
          request: (request: Request): Promise<unknown> =>
            Promise.resolve(
              request.channel() === 'cityFounders' ? founders : answer
            ),
        } as never),
      late = loadGameLacks(worker(['wonders'])),
      current = loadGameLacks(worker(['governments'])),
      settled = [await late, await current];

    expect(
      "the page goes by its own game's worker's answer, and says whether anything is lacking, for a redraw",
      [settled, gameLacks('governments'), gameLacks('wonders'), offered()],
      [[false, true], true, false, ['AdjustTradeRates']]
    );
    expect(
      'a worker that cannot say, or an ordinary game, lacks nothing',
      [
        await loadGameLacks({
          request: (): Promise<unknown> => Promise.reject(new Error('no')),
        } as never),
        await loadGameLacks(worker([])),
        gameLacks('governments'),
      ],
      [false, false, false]
    );

    forgetGameLacks();

    // One transport outlives its games: an answer that comes after its game was left says nothing of the next game,
    //  asked of the same transport.
    {
      const answers: ((answer: unknown) => void)[] = [],
        same = {
          request: (request: Request): Promise<unknown> =>
            request.channel() === 'cityFounders'
              ? Promise.resolve([])
              : new Promise((resolve) => answers.push(resolve)),
        } as never,
        left = loadGameLacks(same);

      forgetGameLacks();

      const next = loadGameLacks(same);

      answers[1]!([]);
      answers[0]!(['wonders']);

      expect(
        "an answer about a game that was left, come late from the transport the next game has too, isn't taken for the next game's",
        [await left, await next, gameLacks('wonders')],
        [false, false, false]
      );

      forgetGameLacks();
    }

    // A founder's name is put into the words as it is, as other names are: its marks aren't written as HTML's.
    setCityFounder("Pioneers & O'Neill's");

    expect(
      'a founder whose name has an ampersand and an apostrophe is named with them',
      i18next.t('GameTip.expand').slice(0, 66),
      "More cities mean more of everything. Build Pioneers & O'Neill's to"
    );

    setCityFounder(null);

    // What the help calls the unit that founds cities, and whether it sends a city in disorder to a Temple (#2353).
    const help = (): string[] => [
      tipText('expand'),
      tipText('disorder'),
      plainText('HowToPlay.first.city').slice(0, 42),
      plainText('JoinCity.too-large.body', { city: 'Chengdu', size: 8 }),
      plainText('Welcome.start-helped.settlers'),
      plainText('City.abandoned.body', {
        city: 'Chengdu',
        ns: 'notification',
      }).replace(/^.*abandoned/, 'abandoned'),
    ];

    expect(
      'the help names Settlers, and a Temple, in a game of Civilization',
      help(),
      [
        'More cities mean more of everything. Build Settlers to found them, and to farm, mine and build roads on the land between.',
        'A city in disorder builds nothing. Open it and make some of its people entertainers, or build a Temple there.',
        'Settlers build cities: with your Settlers ',
        'Chengdu is too large for Settlers to join. Only cities smaller than size 8 can be joined.',
        'To make up for a poor start, you have been given a second Settlers unit.',
        'abandoned as its Settlers set out.',
      ]
    );

    await loadGameLacks(worker(['temple', 'wonders'], ['Migrants']));
    await settle();

    expect(
      'and the unit its worker says founds cities, and no Temple, in a game with neither',
      help(),
      [
        'More cities mean more of everything. Build Migrants to found them, and to farm, mine and build roads on the land between.',
        'A city in disorder builds nothing. Open it and make some of its people entertainers.',
        'Migrants build cities: with your Migrants ',
        'Chengdu is too large for Migrants to join. Only cities smaller than size 8 can be joined.',
        'To make up for a poor start, you have been given a second Migrants unit.',
        'abandoned as its Migrants set out.',
      ]
    );

    forgetGameLacks();

    expect(
      'and Settlers again once that game is left',
      help()[0]?.includes('Build Settlers'),
      true
    );
  }

  // A scenario's own ending (#2353): a reason the page has never heard of.
  {
    const ending: GameOverDetails = {
        id: 'GameResult-1',
        reason: 'fixture-ending',
        you: { civilization: 'Wei', leader: 'CaoCao' },
        winner: null,
        turn: 91,
        year: 280,
        difficulty: 'King',
        score: {
          terms: [{ term: 'citizens', value: 12 }],
          bonus: null,
          total: 12,
          scoringComplete: false,
        } as any,
        // As the worker sends a scenario's: scored, and not rated.
        rating: null,
        famousLeader: null,
        discovery: null,
        scoringComplete: false,
        keepPlaying: true,
      },
      { transport } = fakeWorker(),
      shownEnding = (): unknown[] => {
        openGameOver(ending, transport, { leaving: () => {} });

        const opened = top(),
          shown = [
            text(opened.querySelector('header')).replace(/Close$/, ''),
            text(opened.querySelector('.ending')),
            text(opened.querySelector('.content h3')).replace(/\D+/g, ''),
            opened.querySelector('.rating') === null,
            Array.from(opened.querySelectorAll('footer button')).map(
              (button) => button.textContent
            ),
            stored.get('civ.hallOfFame') ?? null,
          ];

        closeAll();

        return shown;
      };

    stored.delete('civ.hallOfFame');

    expect(
      'an ending the page has no words for is said plainly, not as Civilization’s last year: with its score, no rating, and no place in the Hall of Fame',
      shownEnding(),
      [
        'The game has ended',
        'The game ends in 280 CE, with Cao Cao leading the Wei.',
        // Its score's heading.
        '12',
        true,
        ['Keep playing', 'Main menu'],
        null,
      ]
    );

    i18next.addResources('en', 'default', {
      'GameOver.fixture-ending.title': 'The realm is divided',
      'GameOver.fixture-ending.body':
        '{{leader}} of the {{nation}} holds what he holds in {{year}}.',
    });

    expect(
      'and in its package’s own words, where it gives them',
      shownEnding().slice(0, 2),
      [
        'The realm is divided',
        'Cao Cao of the Wei holds what he holds in 280 CE.',
      ]
    );

    // Three Kingdoms' own ending (core-scenario 0.1.1's `scenario-ended`), in the words its UI package brings: through
    //  the same path as any reason the page has never heard of.
    await import('@civ-clone/ui-three-kingdoms/translations/en');

    ending.reason = 'scenario-ended';
    stored.delete('civ.hallOfFame');

    expect(
      'Three Kingdoms’ last year is said in its own words, with its score, no rating and no place in the Hall of Fame',
      shownEnding(),
      [
        'The age of the Three Kingdoms is over',
        'In 280 CE Jin has reunified the realm, and the age of the Three Kingdoms is over. Cao Cao of Wei held out to the end.',
        '12',
        true,
        ['Keep playing', 'Main menu'],
        null,
      ]
    );
  }

  expect(
    'the scenarios in a worker’s answer are the sets that say they are one, and New Game doesn’t offer',
    scenarioChoices({
      sets: [
        { id: 'a', tileset: null, tilesets: [], original: null },
        {
          id: 'b',
          tileset: null,
          tilesets: [],
          original: null,
          offered: false,
        },
        {
          id: 'c',
          tileset: null,
          tilesets: [],
          original: null,
          offered: false,
          scenario: SCENARIO,
        },
      ],
      default: 'a',
      chosen: null,
    } as any).map(({ id }) => id),
    ['c']
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL scenarios (${failures.length} of ${checks} checks)\n${failures
        .map((failure) => `  ${failure}`)
        .join('\n')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS scenarios (${checks} checks)\n`);
  process.exit(0);
})().catch((error) => {
  process.stderr.write(`${error?.stack ?? error}\n`);
  process.exit(1);
});
