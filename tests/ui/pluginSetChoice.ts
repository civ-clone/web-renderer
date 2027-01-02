// Which game a new game is (#668): civ.one's own, or Civ2's rules, drawn with Civ2's art where the player has imported
//  it from their own copy, and otherwise with civ.one's isometric pixel art. With no art installed beyond the
//  interface's New Game, Earth and the setup ask the worker nothing new and look exactly as they did; with the pixel art
//  or Civ2's, New Game asks which game first, and Civ2's is played on the isometric grid, with no grid question and no
//  Earth. A worker plays one set of plugins, so a game other than the one it has loaded gets a new worker
//  (`ReplaceableTransport`), which everything listening goes on hearing from.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import { document } from './lib/dom';
import './lib/grids';
import './lib/interfaces';
import './lib/classicInterface';
import './lib/artPacks';

import {
  TransportDataMap,
  TransportReceiveHandler,
} from '@civ-clone/core-data-client/Transport';
import { askEarth, askNewGame } from '@civ-clone/ui-menus/components/newGame';

// What each game was last started with (#1247), kept as a browser keeps it.
const stored = new Map<string, string>();

(globalThis as any).localStorage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => void stored.set(key, value),
};

const noSetup = (): void => {};
import GameSetup from '@civ-clone/ui-client/lib/gameSetup';
import GameSetupForm from '@civ-clone/ui-interface-modern/components/GameSetupForm';
import GameSetupWindow from '@civ-clone/ui-interface-classic/components/GameSetupWindow';
import { madeUpChoices } from './lib/worldChoices';
import { PackMetadata } from '@civ-clone/ui-assets/lib/packs';
import {
  RequestFailed,
  disposedMessage,
} from '@civ-clone/core-data-client/AbstractTransport';
import {
  addOnsToKeep,
  lastNewGame,
  rememberAddOns,
  rememberNewGame,
} from '@civ-clone/ui-client/lib/lastNewGame';
import ReplaceableTransport from '@civ-clone/ui-client/ReplaceableTransport';
import Request from '@civ-clone/core-data-client/Request';
import Transport from '@civ-clone/ui-client/Transport';
import setupSwitch from '@civ-clone/ui-menus/lib/setupSwitch';
import civ3Asked from '@civ-clone/ui-client/lib/civ3';
import civ4Asked from '@civ-clone/ui-client/lib/civ4';
import { instance as optionsRegistry } from '@civ-clone/ui-platform/GameOptionsRegistry';
import i18next from 'i18next';
import {
  installTilesets,
  mapTileset,
  ruleSetMapTileset,
  setRuleSetTileset,
} from '@civ-clone/ui-assets/lib/tilesets';
import supportedTopologies from '@civ-clone/ui-map/lib/supportedTopologies';
import {
  followSavedRuleSet,
  gameChoices,
  mayOfferOtherGames,
  playGame,
  requestGameSetupData,
  preselectedGame,
  setInstalledAddOns,
  setAskedForSets,
  setUnofferedSets,
  setupGames,
  usableAddOns,
} from '@civ-clone/ui-menus/lib/pluginSets';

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
    process.stderr.write(
      `FAIL pluginSetChoice: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

// linkedom's `<select>` `value` is read-only, where a browser's selects the option.
const selectPrototype = (globalThis as any).HTMLSelectElement.prototype,
  selectValue = Object.getOwnPropertyDescriptor(selectPrototype, 'value')!;

Object.defineProperty(selectPrototype, 'value', {
  configurable: true,
  get(this: HTMLSelectElement) {
    return selectValue.get!.call(this);
  },
  set(this: HTMLSelectElement, value: string) {
    Array.from(this.querySelectorAll('option')).forEach((option) =>
      option.toggleAttribute('selected', option.getAttribute('value') === value)
    );
  },
});

const settle = async (): Promise<void> => {
  for (let index = 0; index < 20; index++) {
    await Promise.resolve();
  }
};

const text = (element: Element | null): string =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim(),
  openDialogs = () => Array.from(document.querySelectorAll('dialog[open]')),
  latest = () => {
    const dialogs = openDialogs();

    return dialogs[dialogs.length - 1] as HTMLElement;
  },
  shown = () => ({
    title: text(latest()?.querySelector('header') ?? null).replace(
      /Close$/,
      ''
    ),
    options: Array.from(latest()?.querySelectorAll('option') ?? []).map(text),
  }),
  choose = (value: string) => {
    const select = latest().querySelector('select') as HTMLSelectElement;

    Array.from(select.querySelectorAll('option')).forEach((option) =>
      option.toggleAttribute('selected', option.getAttribute('value') === value)
    );
    select.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' })
    );
  },
  closeAll = () => openDialogs().forEach((dialog) => dialog.remove()),
  // The setup's games (#1248): a card each, and the chosen game's Original and Enhanced rules beneath it.
  gameCards = (root: Element | undefined): HTMLInputElement[] =>
    Array.from(root?.querySelectorAll('input[name=rule-game]') ?? []),
  // The set the setup is for: its rules' radio button where the game has two, and its card's otherwise.
  setupSet = (root: Element | undefined): string | undefined =>
    (
      [
        ...(root?.querySelectorAll<HTMLInputElement>(
          'input[name=rule-variant]'
        ) ?? []),
      ].find(({ checked }) => checked) ??
      gameCards(root).find(({ checked }) => checked)
    )?.value,
  // Ticks or clears the rule set `id`'s checkbox in the setup, as a player does.
  tick2 = (root: Element, id: string): void => {
    const box = root.querySelector(
      `input[data-rule-set="${id}"]`
    ) as HTMLInputElement;

    box.checked = !box.checked;
    box.dispatchEvent(new Event('change'));
  },
  // Picks the set `id` in the setup, as a player does: its rules' radio button, or its game's card.
  pickSet = (root: Element, id: string): HTMLInputElement => {
    const control = [
      ...root.querySelectorAll<HTMLInputElement>(
        'input[name=rule-variant], input[name=rule-game]'
      ),
    ].find(({ value }) => value === id)!;

    control.checked = true;
    control.dispatchEvent(new Event('change'));

    return control;
  };

/**
 * A page's transport to a worker civ.one's way: which sets there are for the art named, the one loaded, and a new
 *  worker on `replace`, which has loaded none. Everything asked, sent and replaced is in `log`.
 */
const fakeWorkers = () => {
  const log: [string, unknown][] = [],
    // `refuse` names a set `choosePluginSet` fails for, as a worker that can't load it answers; `broken` makes every
    //  request throw, as a page that can't reach its worker would.
    worker = {
      chosen: null as string | null,
      refuse: null as string | null,
      broken: false,
      // `choosePluginSet` waits on it, when given.
      hold: null as Promise<void> | null,
      // A rule set the rule sets' answer says is in a conflict, when given (#954).
      conflict: null as string | null,
      // The rule sets' answer waits on it, when given.
      holdRules: null as Promise<void> | null,
      // What the game's rules offer about its world.
      choices: [] as object[],
      // The add-ons the worker offers (#1817), none by default: with none, its answer says nothing of them, as a worker
      //  or a build without any does. `chosenAddOns` are those fixed with `chosen`.
      addOns: [] as { id: string; sets: string[]; conflictsWith: string[] }[],
      chosenAddOns: [] as string[],
      // Each set's core add-ons, those its rules are played with, by set: none by default.
      core: {} as { [set: string]: string[] },
      // And those a new game of it has ticked unless they're cleared (#2298), by set: none by default.
      defaults: {} as { [set: string]: string[] },
      // Only the default set, with no original rules beside it: one game, and nothing else to choose.
      single: false,
      // A set New Game doesn't offer (#2352), `scenario`, told to the page beside the rest, saying so: with the art
      //  packs it is drawn with, when it has its own, only to a page that has one of them, as any set is.
      unoffered: false,
      unofferedTilesets: [] as string[],
    },
    // Each with its art in the order it prefers it, as civ.one's are: Civ2's own, then the isometric pixel art, then the
    //  square and hex pixel art, for Civ2 on those grids (#1249).
    sets = [
      { id: 'civ1', tilesets: [] as string[], original: null },
      // Civ1 with civ.one's fixes and additions, whose original rules are `civ1` (#1248).
      { id: 'civ1-enhanced', tilesets: [] as string[], original: 'civ1' },
      {
        id: 'civ2',
        tilesets: ['civ2', 'iso-pixelart', 'civ1-pixelart', 'hex-pixelart'],
        original: null,
      },
      // Civ2 with civ.one's fixes, whose original rules are `civ2` (#1248).
      {
        id: 'civ2-enhanced',
        tilesets: ['civ2', 'iso-pixelart', 'civ1-pixelart', 'hex-pixelart'],
        original: 'civ2',
      },
    ],
    levels = {
      civ1: ['Chieftain', 'Warlord', 'Prince', 'King', 'Emperor'],
      'civ1-enhanced': ['Chieftain', 'Warlord', 'Prince', 'King', 'Emperor'],
      civ2: ['Chieftain', 'Warlord', 'Prince', 'King', 'Emperor', 'Deity'],
      'civ2-enhanced': [
        'Chieftain',
        'Warlord',
        'Prince',
        'King',
        'Emperor',
        'Deity',
      ],
    } as { [id: string]: string[] },
    // What a setup request loads: the set chosen, or the default.
    load = (): string => (worker.chosen ??= 'civ1-enhanced'),
    transport = {
      replace: (): void => {
        log.push(['replace', worker.chosen]);
        worker.chosen = null;
        worker.chosenAddOns = [];
      },
      request: (request: Request): Promise<unknown> => {
        const [args] = request.args();

        log.push([request.channel(), args]);

        if (worker.broken) {
          throw new Error('no worker');
        }

        switch (request.channel()) {
          case 'pluginSets':
            return Promise.resolve({
              ...(worker.addOns.length === 0
                ? {}
                : {
                    addOns: worker.addOns,
                    chosenAddOns: worker.chosenAddOns,
                    chosenAlso: [],
                  }),
              sets: sets
                .filter(({ id }) => !worker.single || id === 'civ1-enhanced')
                .map(({ id, tilesets, original }) => ({
                  id,
                  tilesets,
                  original,
                  tileset:
                    tilesets.find((tileset) =>
                      (args as string[]).includes(tileset)
                    ) ?? null,
                }))
                .filter(
                  ({ tilesets, tileset }) =>
                    tilesets.length === 0 || tileset !== null
                )
                .map(({ id, tilesets, tileset, original }) => ({
                  id,
                  tileset,
                  // Every pack of its own the page has (#1249).
                  tilesets: tilesets.filter((id) =>
                    (args as string[]).includes(id)
                  ),
                  original: worker.single ? null : original,
                  ...(worker.core[id] === undefined
                    ? {}
                    : { coreAddOns: worker.core[id] }),
                  ...(worker.defaults[id] === undefined
                    ? {}
                    : { defaultAddOns: worker.defaults[id] }),
                }))
                .concat(
                  worker.unoffered &&
                    (worker.unofferedTilesets.length === 0 ||
                      worker.unofferedTilesets.some((id) =>
                        (args as string[]).includes(id)
                      ))
                    ? [
                        {
                          id: 'scenario',
                          tileset:
                            worker.unofferedTilesets.find((id) =>
                              (args as string[]).includes(id)
                            ) ?? null,
                          tilesets: worker.unofferedTilesets.filter((id) =>
                            (args as string[]).includes(id)
                          ),
                          original: null,
                          offered: false,
                        } as any,
                      ]
                    : []
                ),
              default: 'civ1-enhanced',
              chosen: worker.chosen,
            });
          case 'choosePluginSet': {
            // A set by its id, or with add-ons ticked (#1817) as `{ id, addOns }`.
            const id =
                typeof args === 'string' ? args : (args as { id: string }).id,
              ticked =
                typeof args === 'string'
                  ? []
                  : [...(args as { addOns: string[] }).addOns].sort();

            if (worker.refuse === id) {
              return Promise.reject(
                new RequestFailed('choosePluginSet', 'could not load')
              );
            }

            if (
              worker.chosen !== null &&
              (worker.chosen !== id ||
                JSON.stringify(worker.chosenAddOns) !== JSON.stringify(ticked))
            ) {
              return Promise.reject(new Error('loaded already'));
            }

            worker.chosen = id;
            worker.chosenAddOns = ticked;

            return (worker.hold ?? Promise.resolve()).then(() => id);
          }
          case 'difficulties':
            return Promise.resolve(
              levels[load()]!.map((name, level) => ({ name, level }))
            );
          case 'civilizations':
            load();

            return Promise.resolve([
              { name: 'Babylonian', leaders: ['Hammurabi'] },
              { name: 'Roman', leaders: ['JuliusCaesar'] },
              { name: 'Zulu', leaders: ['Shaka'] },
            ]);
          case 'aiClients':
            load();

            return Promise.resolve(['SimpleAIClient']);
          // Civ1's own set, and with its enhanced rules, their set with one of its fixes (#1248).
          // The choices it is asked with and the one change, as the sets it knows hold them.
          case 'ruleSets': {
            const query = args as {
                choices: { id: string; value: boolean }[];
                change?: { id: string; value: boolean };
              } | null,
              known =
                load() === 'civ1-enhanced'
                  ? [
                      'civ1-enhanced',
                      'civ1-enhanced:obsolete-builds',
                      'civ1-enhanced:ages',
                      'civ1-enhanced:research-cost-by-age',
                      'civ1-unit:obsolescence',
                    ]
                  : load() === 'civ1'
                  ? ['civ1-unit:obsolescence']
                  : [],
              choices = [
                ...(query?.choices ?? []),
                ...(query?.change ? [query.change] : []),
              ]
                .filter(({ id }) => known.includes(id))
                // The last word on each.
                .filter(
                  ({ id }, index, all) =>
                    !all.slice(index + 1).some((later) => later.id === id)
                ),
              set = (id: string, members: any[] = [], state?: 'mixed') => ({
                id,
                kind: 'set',
                state:
                  state ??
                  (choices.find((choice) => choice.id === id)?.value === false
                    ? 'off'
                    : 'on'),
                active: true,
                switchable: true,
                members,
              }),
              own = set('civ1-unit:obsolescence');

            return (worker.holdRules ?? Promise.resolve()).then(() => ({
              sets:
                load() === 'civ1-enhanced'
                  ? [
                      set('civ1-enhanced', [
                        set('civ1-enhanced:obsolete-builds'),
                        // Some of what is beneath it on.
                        set(
                          'civ1-enhanced:ages',
                          [set('civ1-enhanced:research-cost-by-age')],
                          'mixed'
                        ),
                      ]),
                      own,
                    ]
                  : load() === 'civ1'
                  ? [own]
                  : [],
              choices,
              problems:
                worker.conflict === null
                  ? []
                  : [
                      {
                        kind: 'conflict',
                        ids: [worker.conflict, 'civ1-unit:obsolescence'],
                        message: 'They conflict.',
                        blocking: true,
                      },
                    ],
            }));
          }
          // Civ2's rules offer their own sizes, as civ2-world registers them (#1175); Civ1's offer none.
          case 'worldSizes':
            return Promise.resolve(
              load().startsWith('civ2')
                ? { ...civ2WorldSizes, choices: worker.choices }
                : { sizes: [], custom: null }
            );
          default:
            return Promise.resolve({});
        }
      },
      send: (channel: string, data: unknown): void => {
        log.push([channel, data]);
      },
    } as unknown as Transport;

  return { log, transport, worker };
};

// The world sizes Civ2's rules offer (#1175): Small, Normal and Large, with 3 to 7 civilizations.
const civ2Players = { minPlayers: 3, maxPlayers: 7, players: 7 },
  civ2WorldSizes = {
    sizes: (
      [
        ['small', 40, 50],
        ['normal', 50, 80],
        ['large', 75, 120],
      ] as const
    ).map(([key, width, height]) => ({
      key,
      topologyId: 'staggered-iso',
      width,
      height,
      ...civ2Players,
      // Civ2's own Earth comes in each size (#1176).
      earth: true,
    })),
    custom: {
      topologyId: 'staggered-iso',
      minWidth: 20,
      maxWidth: 250,
      minHeight: 20,
      maxHeight: 250,
      minArea: 1000,
      maxArea: 10000,
      ...civ2Players,
    },
  };

const channels = (log: [string, unknown][]): string[] =>
  log.map(([channel]) => channel);

// Civ2's art, as an import leaves it (#97): its flags' colours are what its cities are drawn with.
const civ2Metadata: PackMetadata = {
  anchors: {},
  colours: {
    flag: [
      { primary: [250, 1, 2], secondary: [160, 3, 4] },
      { primary: [0, 0, 250], secondary: [0, 0, 160] },
    ],
  } as PackMetadata['colours'],
};

(async () => {
  await i18next.init({ lng: 'en', defaultNS: 'default', ns: ['default'] });
  await import('./lib/strings');

  // ReplaceableTransport: a new worker in the old one's place, heard from as the old one was. The workers' transports
  //  here have no `dispose`, so what is rejected on `replace` is rejected by the replaceable transport itself.
  {
    type Message = { channel: string; data: unknown };

    const workers: {
        sent: Message[];
        listeners: Map<string, TransportReceiveHandler<any>[]>;
        ended: boolean;
      }[] = [],
      connect = () => {
        const worker = {
          sent: [] as Message[],
          listeners: new Map<string, TransportReceiveHandler<any>[]>(),
          ended: false,
        };

        workers.push(worker);

        const listen = (channel: string, handler: any) => {
          worker.listeners.set(channel, [
            ...(worker.listeners.get(channel) ?? []),
            handler,
          ]);

          return () =>
            worker.listeners.set(
              channel,
              (worker.listeners.get(channel) ?? []).filter(
                (other) => other !== handler
              )
            );
        };

        return {
          transport: {
            receive: listen,
            receiveOnce: (channel: string, handler: any) => {
              const stop = listen(channel, (data: unknown) => {
                stop();
                handler(data);
              });

              return stop;
            },
            // A request on `hang` is never answered: the worker has gone quiet.
            // `throw` throws as it is asked.
            request: (request: Request) => {
              if (request.channel() === 'throw') {
                throw new Error('thrown at once');
              }

              return request.channel() === 'hang'
                ? new Promise(() => {})
                : Promise.resolve(workers.indexOf(worker));
            },
            reply: () => {},
            send: (channel: string, data: unknown) =>
              worker.sent.push({ channel, data }),
          } as any,
          end: () => {
            worker.ended = true;
          },
        };
      },
      say = (index: number, channel: string, data: unknown) =>
        (workers[index]!.listeners.get(channel) ?? []).forEach((handler) =>
          handler(data)
        ),
      replaceable = new ReplaceableTransport<TransportDataMap>(connect, {
        replay: ['setOption'],
      }),
      heard: string[] = [];

    replaceable.receive('notification', (data) => heard.push(`n:${data}`));

    const stop = replaceable.receive('gameData', (data) =>
      heard.push(`g:${data}`)
    );

    replaceable.receiveOnce('workerError', (data) => heard.push(`e:${data}`));
    replaceable.receiveOnce('alive', (data) => heard.push(`a:${data}`));
    replaceable.send('setOption', { name: 'automateLocalPlayer', value: true });
    replaceable.send('setOption', { name: 'other', value: 1 });
    replaceable.send('setOption', {
      name: 'automateLocalPlayer',
      value: false,
    });
    replaceable.send('action', 'not replayed');

    // A request whose transport throws as it's asked rejects with that, and isn't left waiting for `replace`.
    const thrown = await replaceable.request(new Request('throw', null)).then(
      () => 'answered',
      (error: Error) =>
        `${error instanceof RequestFailed ? 'RequestFailed' : 'Error'}: ${
          error.message
        }`
    );

    // Waiting on the old worker as it is replaced.
    const hanging = replaceable.request(new Request('hang', null)).then(
      () => 'answered',
      (error: Error) =>
        `${error instanceof RequestFailed ? 'RequestFailed' : 'Error'}: ${
          error.message
        }`
    );

    say(0, 'notification', 'one');
    // A once that has fired before the replacement isn't listened to again.
    say(0, 'alive', 'before');
    stop();
    say(0, 'gameData', 'stopped');

    replaceable.replace();

    say(0, 'notification', 'from the old worker');
    say(1, 'notification', 'two');
    say(1, 'gameData', 'still stopped');
    say(1, 'alive', 'after');
    say(1, 'workerError', 'once');
    say(1, 'workerError', 'twice');

    expect(
      'replaced, the old worker is ended, and everything still listening hears the new one, a once only once, and one that had fired not again',
      [
        workers.map(({ ended }) => ended),
        heard,
        await replaceable.request(new Request('anything', null)),
      ],
      [[true, false], ['n:one', 'a:before', 'n:two', 'e:once'], 1]
    );
    expect(
      'a request still waiting on the old worker is rejected, as a request the page has been told of, though its transport has no dispose; one that threw at once rejected with its own error',
      [await hanging, thrown],
      [`RequestFailed: ${disposedMessage}`, 'Error: thrown at once']
    );
    expect(
      'and the new worker is told again the last value of each option the page sent the old one, and nothing else',
      workers[1]!.sent,
      [
        { channel: 'setOption', data: { name: 'other', value: 1 } },
        {
          channel: 'setOption',
          data: { name: 'automateLocalPlayer', value: false },
        },
      ]
    );
  }

  // Without Civ2's art: nothing new is asked of the worker, and New Game offers the one game (#1247).
  {
    const { log, transport } = fakeWorkers();

    expect(
      "without art beyond Civ1's there's no other game to offer",
      mayOfferOtherGames(),
      false
    );

    askNewGame(transport, undefined, noSetup);
    await settle();

    expect(
      'New Game asks the worker nothing, and offers Civilization and Customize…',
      [channels(log), shown()],
      [
        [],
        {
          title: 'Which game?',
          options: [
            'Civilization: A normal world on the square grid, 7 civilizations',
            'Customize…',
          ],
        },
      ]
    );

    closeAll();

    const setup = await GameSetupWindow.ask(transport);

    expect(
      'and the setup asks only what it always has, with no game to choose',
      [channels(log), gameCards(setup.element()).length === 0],
      [
        [
          'civilizations',
          'aiClients',
          'difficulties',
          'ruleSets',
          'getOptions',
          'leaderScales',
        ],
        true,
      ]
    );

    setup.close();
    closeAll();
    log.length = 0;

    askEarth(transport);
    await settle();

    expect(
      "and Play Earth asks nothing either, and offers Civ1's square Earth",
      [channels(log), shown()],
      [
        [],
        {
          title: 'How big a world?',
          options: ['Normal (80 × 50)', 'Large (104 × 65)', 'Huge (128 × 80)'],
        },
      ]
    );

    closeAll();
  }

  // A set New Game doesn't offer (#2352), such as a scenario's: the worker tells the page of it, saying so, and the page
  //  never lists it. A worker that has played one, or loaded a save of one, is replaced for an ordinary game, which is
  //  the default unless another is picked.
  {
    const choices = gameChoices({
      sets: [
        { id: 'civ1', tileset: null, original: null },
        { id: 'civ1-enhanced', tileset: null, original: 'civ1' },
        { id: 'scenario', tileset: null, original: null, offered: false },
      ],
      default: 'civ1-enhanced',
      chosen: 'scenario',
    });

    expect(
      "a set New Game doesn't offer is none of its games or of the setup's sets, and never the game preselected, though the worker has it or it is the one asked for",
      [
        choices.games.map(({ id }) => id),
        choices.sets.map(({ id }) => id),
        choices.chosen,
        preselectedGame(choices),
        preselectedGame(choices, 'scenario'),
        preselectedGame(choices, 'scenario', choices.sets),
      ],
      [
        ['civ1-enhanced'],
        ['civ1', 'civ1-enhanced'],
        'scenario',
        'civ1-enhanced',
        'civ1-enhanced',
        'civ1-enhanced',
      ]
    );

    // One the page's address asks for (`?civ3=1`) is offered as any other game is.
    setAskedForSets(['scenario']);

    expect(
      "a set New Game doesn't offer is offered where the page's address asks for it, and only that one",
      gameChoices({
        sets: [
          { id: 'civ1-enhanced', tileset: null, original: null },
          { id: 'scenario', tileset: 'civ2', original: null, offered: false },
          { id: 'another', tileset: 'civ2', original: null, offered: false },
        ],
        default: 'civ1-enhanced',
        chosen: null,
      }).games.map(({ id }) => id),
      ['civ1-enhanced', 'scenario']
    );
    setAskedForSets([]);

    expect(
      'the address asks for Civilization III with `civ3=1`, and nothing else does',
      ['?civ3=1', '?a=b&civ3=1', '?civ3=0', '?civ3', '', '?civ31=1'].map(
        civ3Asked
      ),
      [true, true, false, false, false, false]
    );
    expect(
      'and for Civilization IV with `civ4=1`, one or both',
      ['?civ4=1', '?civ3=1&civ4=1', '?civ3=1', '?civ4=0', '?civ4', ''].map(
        (address) => [civ3Asked(address), civ4Asked(address)]
      ),
      [
        [false, true],
        [true, true],
        [true, false],
        [false, false],
        [false, false],
        [false, false],
      ]
    );

    // One that is an offered game's rules played another way names that game as its original, which stays a game.
    const withOriginal = gameChoices({
      sets: [
        { id: 'civ1-enhanced', tileset: null, original: null },
        { id: 'civ2', tileset: 'civ2', original: null },
        { id: 'scenario', tileset: 'civ2', original: 'civ2', offered: false },
      ],
      default: 'civ1-enhanced',
      chosen: null,
    });

    expect(
      "a game that a set New Game doesn't offer names as its original rules is still listed, as a game of its own",
      [
        withOriginal.games.map(({ id }) => id),
        setupGames(withOriginal).games,
        setupGames(withOriginal).originals,
      ],
      [['civ1-enhanced', 'civ2'], ['civ1-enhanced', 'civ2'], {}]
    );

    expect(
      'with no such set installed, no add-on and no art, the worker is asked nothing',
      mayOfferOtherGames(),
      false
    );

    setUnofferedSets(['scenario']);

    expect(
      'with one installed the worker is asked which game it has, as it may have played it',
      mayOfferOtherGames(),
      true
    );

    for (const [name, ask] of [
      ['classic', GameSetupWindow.ask.bind(GameSetupWindow)],
      ['modern', GameSetupForm.ask.bind(GameSetupForm)],
    ] as const) {
      closeAll();

      const { log, transport, worker } = fakeWorkers();

      worker.unoffered = true;
      worker.chosen = 'scenario';

      await ask(transport, () => {});

      const setup = openDialogs().find((dialog) =>
        dialog.classList.contains('game-setup-window')
      );

      expect(
        `${name}: the setup opened on a worker that has a set New Game doesn't offer replaces it, is for the default, and lists no such game or rules`,
        [
          log.filter(([channel]) => channel === 'replace'),
          channels(log).includes('choosePluginSet'),
          worker.chosen,
          setupSet(setup),
          Array.from(
            setup?.querySelectorAll<HTMLInputElement>(
              'input[name=rule-variant], input[name=rule-game]'
            ) ?? []
          ).some(({ value }) => value === 'scenario'),
          /scenario/i.test(text(setup ?? null)),
        ],
        [
          [['replace', 'scenario']],
          false,
          'civ1-enhanced',
          'civ1-enhanced',
          false,
          false,
        ]
      );
    }

    closeAll();

    // Quick start and Earth: what the last game was played with is never taken for the game to play.
    {
      const { log, transport, worker } = fakeWorkers();

      worker.unoffered = true;
      worker.chosen = 'scenario';
      stored.clear();
      stored.set(
        'civ.newGame',
        JSON.stringify({
          scenario: { topologyId: 'square', size: 'huge', players: 3 },
        })
      );

      askNewGame(transport, undefined, noSetup);
      await settle();

      const offered = shown().options;

      choose('civ1-enhanced');
      await settle();

      expect(
        "New Game doesn't list it, and its quick start plays the default on a new worker, not the set the last game was played with",
        [
          offered.some((option) => /scenario/i.test(option)),
          log.filter(([channel]) => channel === 'replace'),
          channels(log).includes('choosePluginSet'),
          worker.chosen,
          shown().title,
        ],
        [
          false,
          [['replace', 'scenario']],
          false,
          'civ1-enhanced',
          'Difficulty level',
        ]
      );

      closeAll();

      const earth = fakeWorkers();

      earth.worker.unoffered = true;
      earth.worker.chosen = 'scenario';
      askEarth(earth.transport);
      await settle();

      expect(
        'Earth plays the default on a new worker too, and asks how big a world',
        [
          earth.log.filter(([channel]) => channel === 'replace'),
          channels(earth.log).includes('choosePluginSet'),
          shown().title,
        ],
        [[['replace', 'scenario']], false, 'How big a world?']
      );

      closeAll();
      stored.clear();
    }

    setUnofferedSets([]);
  }

  // Add-ons (#1817): plugins a game can be played with on top of its set, ticked in the setup's Rules section. A game
  //  with them is another game as the worker sees it: a worker of its own, told the add-ons first.
  {
    const offer = [
      {
        id: 'religion',
        sets: ['civ1-enhanced'],
        conflictsWith: [] as string[],
      },
      { id: 'fame', sets: ['civ1-enhanced'], conflictsWith: [] as string[] },
      // Can't be played with Religion, from either one's word.
      { id: 'schism', sets: ['civ1-enhanced'], conflictsWith: ['religion'] },
      // Offered on Civ2's rules only.
      { id: 'senate', sets: ['civ2-enhanced'], conflictsWith: [] as string[] },
    ];

    i18next.addResources('en', 'addon', {
      'religion.name': 'Religion',
      'religion.description': 'Faiths spread between cities.',
    });

    // Nothing installed, nothing offered: the setup asks and shows what it always has.
    setInstalledAddOns([]);
    expect(
      'with no add-ons installed and no art there is no other game to offer',
      mayOfferOtherGames(),
      false
    );

    // playGame: the worker is reused only for the game it has.
    {
      const sets = gameChoices({
          sets: [{ id: 'civ1-enhanced', tileset: null }],
          default: 'civ1-enhanced',
          chosen: null,
        }),
        played = async (
          id: string,
          fixed: [string | null, string[]],
          addOns?: string[],
          replaceable = true
        ): Promise<string[]> => {
          const sent: string[] = [],
            transport = {
              request: (request: Request): Promise<unknown> => {
                sent.push(
                  `${request.channel()} ${JSON.stringify(request.args()[0])}`
                );

                return Promise.resolve(id);
              },
              ...(replaceable
                ? { replace: (): void => void sent.push('replace') }
                : {}),
            } as unknown as Transport;

          await playGame(
            transport,
            id,
            { ...sets, chosen: fixed[0], chosenAddOns: fixed[1] },
            addOns
          );

          return sent;
        };

      expect(
        'the answer without add-ons says none are offered or fixed',
        [sets.addOns, sets.chosenAddOns, sets.chosenAlso],
        [[], [], []]
      );
      expect(
        'nothing fixed, the default and no add-ons: nothing is sent, as it always was',
        await played('civ1-enhanced', [null, []]),
        []
      );
      expect(
        'nothing fixed, the default with add-ons: they are chosen, sorted, with no new worker',
        await played('civ1-enhanced', [null, []], ['religion', 'fame']),
        ['choosePluginSet {"id":"civ1-enhanced","addOns":["fame","religion"]}']
      );
      expect(
        'the same set and add-ons fixed, in any order: the worker is reused',
        await played(
          'civ1-enhanced',
          ['civ1-enhanced', ['fame', 'religion']],
          ['religion', 'fame']
        ),
        []
      );
      expect(
        'the same set with other add-ons fixed: a new worker, told them first',
        await played(
          'civ1-enhanced',
          ['civ1-enhanced', ['fame']],
          ['religion']
        ),
        [
          'replace',
          'choosePluginSet {"id":"civ1-enhanced","addOns":["religion"]}',
        ]
      );
      expect(
        'add-ons fixed and none wanted: a new worker, and the default asks nothing more of it',
        await played('civ1-enhanced', ['civ1-enhanced', ['fame']]),
        ['replace']
      );
      expect(
        'another set fixed: a new worker, told the set',
        await played('civ2-enhanced', ['civ1-enhanced', []], ['senate']),
        [
          'replace',
          'choosePluginSet {"id":"civ2-enhanced","addOns":["senate"]}',
        ]
      );
      expect(
        'a transport that cannot be replaced refuses a game other than the one it has',
        await played(
          'civ1-enhanced',
          ['civ1-enhanced', ['fame']],
          [],
          false
        ).then(
          () => 'played',
          (error) => String(error.message).startsWith('The civ1-enhanced')
        ),
        true
      );
    }

    // The map its rules start on (Civilization IV's is 3D), told before anything of the game is asked for.
    {
      const sets = [
          { id: 'flat', tileset: null },
          { id: 'deep', tileset: null, map: '3d' as const },
        ],
        transport = {
          request: async (request: Request) =>
            request.channel() === 'pluginSets'
              ? { sets, default: 'flat', chosen: null }
              : null,
        } as unknown as Transport,
        on = (): unknown => optionsRegistry.get('map'),
        canvas = document.createElement.bind(document),
        played = async (id: string): Promise<unknown> => {
          await playGame(transport, id, {
            sets,
            default: 'flat',
            chosen: null,
          });

          return on();
        },
        loaded = async (id: unknown): Promise<unknown> => {
          await followSavedRuleSet(transport, id, 'square');

          return on();
        };

      // A browser that can draw it.
      document.createElement = ((name: string) =>
        name === 'canvas'
          ? { getContext: () => ({ getExtension: () => null }) }
          : canvas(name)) as typeof document.createElement;

      const maps = [
        await played('deep'),
        await played('flat'),
        await loaded('deep'),
        await loaded('flat'),
        await loaded('deep'),
        await loaded(undefined),
      ];

      document.createElement = canvas;

      expect(
        "a new game, and a save, are on the map their rules start on, and the next on the page's usual",
        maps,
        ['3d', '2d', '3d', '2d', '3d', '2d']
      );
    }

    // A save is loaded on a worker that has fixed nothing: the page's part only asks which sets there are, which fixes
    //  none (`pluginSets`), so whichever composition the save names is the one the worker then fixes.
    {
      const { log, transport } = fakeWorkers();

      await followSavedRuleSet(transport, 'civ1-enhanced', 'square');

      expect(
        "following a save's rules fixes nothing in the worker, whatever add-ons the save has",
        channels(log).filter((channel) => channel !== 'pluginSets'),
        []
      );
    }

    // The usable add-ons: those the set offers, none that conflicts with one kept before it.
    {
      const choices = gameChoices({
        sets: [{ id: 'civ1-enhanced', tileset: null }],
        default: 'civ1-enhanced',
        chosen: null,
        addOns: offer,
      });

      expect(
        'a conflicting add-on is dropped, as is one the set does not offer or there is not',
        [
          usableAddOns(choices, 'civ1-enhanced', [
            'schism',
            'religion',
            'senate',
            'nothing',
            'fame',
          ]),
          usableAddOns(choices, 'civ1-enhanced', ['religion', 'schism']),
          usableAddOns({ addOns: offer }, 'civ2-enhanced', ['senate']),
        ],
        [['schism', 'fame'], ['religion'], ['senate']]
      );

      const withCore = gameChoices({
        sets: [{ id: 'civ1-enhanced', tileset: null, coreAddOns: ['schism'] }],
        default: 'civ1-enhanced',
        chosen: null,
        addOns: offer,
      });

      expect(
        "a set's core add-ons are always usable, first, and one that can't be played with them is dropped",
        [
          usableAddOns(withCore, 'civ1-enhanced'),
          usableAddOns(withCore, 'civ1-enhanced', ['religion', 'fame']),
        ],
        [['schism'], ['schism', 'fame']]
      );
    }

    // Default add-ons (#2298): ticked for a new game of the set unless the player has cleared them.
    {
      const withDefaults = gameChoices({
          sets: [
            { id: 'civ1-enhanced', tileset: null, defaultAddOns: ['fame'] },
            { id: 'civ1', tileset: null },
          ],
          default: 'civ1-enhanced',
          chosen: null,
          addOns: offer.map((addOn) =>
            addOn.id === 'fame'
              ? { ...addOn, sets: ['civ1-enhanced', 'civ1'] }
              : addOn
          ),
        }),
        played = async (id: string, addOns: string[]): Promise<string[]> => {
          const sent: string[] = [],
            transport = {
              request: (request: Request): Promise<unknown> => {
                sent.push(
                  `${request.channel()} ${JSON.stringify(request.args()[0])}`
                );

                return Promise.resolve(id);
              },
            } as unknown as Transport;

          await playGame(transport, id, withDefaults, addOns);

          return sent;
        };

      expect(
        "a set's default add-ons are usable unless cleared, after its core ones and before the rest",
        [
          usableAddOns(withDefaults, 'civ1-enhanced'),
          usableAddOns(withDefaults, 'civ1-enhanced', [], ['fame']),
          usableAddOns(withDefaults, 'civ1-enhanced', ['religion']),
          usableAddOns(withDefaults, 'civ1'),
          usableAddOns(withDefaults, 'civ1', ['fame']),
        ],
        [['fame'], [], ['fame', 'religion'], [], ['fame']]
      );
      expect(
        'the default with its default add-ons: they are chosen with it, so the setup fixes them',
        await played('civ1-enhanced', ['fame']),
        ['choosePluginSet {"id":"civ1-enhanced","addOns":["fame"]}']
      );
      expect(
        'the default with them cleared: none is asked for, not the set alone',
        await played('civ1-enhanced', []),
        ['choosePluginSet {"id":"civ1-enhanced","addOns":[]}']
      );
      expect(
        'another set without add-ons of its own, and none wanted, is asked for by its id, as it always was',
        await played('civ1', []),
        ['choosePluginSet "civ1"']
      );
      expect(
        "what is kept of a game's add-ons: not its rules' defaults, which come with them, and those cleared",
        [
          addOnsToKeep(['fame', 'religion'], ['fame']),
          addOnsToKeep(['religion'], ['fame']),
          // One kept ticked from rules that don't have it as a default stays kept; one cleared on other rules stays
          //  cleared.
          addOnsToKeep(['fame'], ['fame'], { addOns: ['fame'] }),
          addOnsToKeep([], [], { clearedAddOns: ['fame'] }),
          addOnsToKeep(['fame'], ['fame'], { clearedAddOns: ['fame'] }),
        ],
        [
          { addOns: ['religion'], clearedAddOns: [] },
          { addOns: ['religion'], clearedAddOns: ['fame'] },
          { addOns: ['fame'], clearedAddOns: [] },
          { addOns: [], clearedAddOns: ['fame'] },
          { addOns: [], clearedAddOns: [] },
        ]
      );
    }

    // With an add-on installed, and no art: the worker is asked, one game is still something to tick on.
    setInstalledAddOns(['religion', 'fame', 'schism', 'senate']);
    expect('an installed add-on may be offered', mayOfferOtherGames(), true);

    for (const [name, ask] of [
      ['classic', GameSetupWindow.ask.bind(GameSetupWindow)],
      ['modern', GameSetupForm.ask.bind(GameSetupForm)],
    ] as const) {
      closeAll();

      const { log, transport, worker } = fakeWorkers(),
        setups = () =>
          openDialogs().filter((dialog) =>
            dialog.classList.contains('game-setup-window')
          ),
        rows = (root: Element | undefined) =>
          Array.from(
            root?.querySelectorAll<HTMLInputElement>('input[data-add-on]') ?? []
          ),
        tickAddOn = async (id: string): Promise<void> => {
          const box = rows(setups()[0]).find(
            ({ dataset }) => dataset.addOn === id
          )!;

          box.checked = !box.checked;
          box.dispatchEvent(new Event('change'));

          for (let index = 0; index < 10; index++) {
            await settle();
          }
        },
        state = (root: Element | undefined) =>
          rows(root).map((box) => [
            box.dataset.addOn,
            box.checked,
            // Held, and still in the tab order, for its note to be read (#2043).
            box.getAttribute('aria-disabled') === 'true' && !box.disabled,
          ]),
        // Whether a click on the add-on's checkbox does what it does anywhere else.
        takesClick = (id: string): boolean =>
          rows(setups()[0])
            .find(({ dataset }) => dataset.addOn === id)!
            .dispatchEvent(
              new Event('click', { bubbles: true, cancelable: true })
            );

      worker.single = true;
      worker.addOns = offer;

      await ask(transport, () => {});

      expect(
        `${name}: with add-ons offered and one game, the setup asks the worker which, plays the default as it was, and lists the add-ons above the rules, none ticked`,
        [
          channels(log).slice(0, 2),
          channels(log).includes('choosePluginSet'),
          setups().length,
          // Offered for this set only.
          state(setups()[0]),
          rows(setups()[0]).every(
            (box) => box.type === 'checkbox' && box.closest('label') !== null
          ),
          gameCards(setups()[0]).length,
        ],
        [
          ['pluginSets', 'civilizations'],
          false,
          1,
          [
            ['religion', false, false],
            ['fame', false, false],
            ['schism', false, false],
          ],
          true,
          1,
        ]
      );

      const [religion, fame] = rows(setups()[0]);

      expect(
        `${name}: each has its name and description from the translations, or its id`,
        [
          text(religion!.closest('label')),
          text(
            setups()[0]!.querySelector(
              `#${religion!.getAttribute('aria-describedby')}`
            )
          ),
          text(fame!.closest('label')),
          fame!.hasAttribute('aria-describedby'),
        ],
        ['Religion', 'Faiths spread between cities.', 'fame', false]
      );

      // Some other choices, which a switch keeps.
      const difficulty = setups()[0]!.querySelector(
          'select[name=difficulty]'
        ) as HTMLSelectElement,
        seatName = setups()[0]!.querySelector(
          'input[name="name"]'
        ) as HTMLInputElement | null;

      difficulty.value = 'King';
      difficulty.dispatchEvent(new Event('change'));

      if (seatName !== null) {
        seatName.value = 'Dom';
        seatName.dispatchEvent(new Event('input', { bubbles: true }));
      }

      const elementFocus = HTMLElement.prototype.focus,
        ownInputFocus = Object.prototype.hasOwnProperty.call(
          HTMLInputElement.prototype,
          'focus'
        )
          ? HTMLInputElement.prototype.focus
          : null;
      let focused: HTMLElement | null = null;

      HTMLElement.prototype.focus = function (this: HTMLElement) {
        focused = this;
      };

      if (ownInputFocus !== null) {
        HTMLInputElement.prototype.focus = HTMLElement.prototype.focus;
      }

      log.length = 0;
      await tickAddOn('religion');

      HTMLElement.prototype.focus = elementFocus;

      if (ownInputFocus !== null) {
        HTMLInputElement.prototype.focus = ownInputFocus;
      }

      const replaced = channels(log).indexOf('replace');

      expect(
        `${name}: ticking an add-on replaces the worker, and choosing the set with it is the first request the new worker gets`,
        [
          replaced,
          log[replaced + 1],
          worker.chosen,
          worker.chosenAddOns,
          setups().length,
        ],
        [
          1,
          ['choosePluginSet', { id: 'civ1-enhanced', addOns: ['religion'] }],
          'civ1-enhanced',
          ['religion'],
          1,
        ]
      );

      expect(
        `${name}: the new setup has it ticked, the add-on it can't be played with held, taking no click, and saying so, the other choices kept, and the keyboard on the checkbox`,
        [
          state(setups()[0]),
          ['religion', 'fame', 'schism'].map(takesClick),
          text(
            setups()[0]!.querySelector(
              `#${rows(setups()[0])[2]!
                .getAttribute('aria-describedby')!
                .split(' ')
                .pop()}`
            )
          ),
          (
            setups()[0]!.querySelector(
              'select[name=difficulty]'
            ) as HTMLSelectElement
          ).value,
          seatName === null
            ? 'Dom'
            : (
                setups()[0]!.querySelector(
                  'input[name="name"]'
                ) as HTMLInputElement
              ).value,
          (focused as HTMLInputElement | null)?.dataset?.addOn,
          (focused as HTMLElement | null)?.isConnected,
        ],
        [
          [
            ['religion', true, false],
            ['fame', false, false],
            ['schism', false, true],
          ],
          [true, true, false],
          'Can’t be played with Religion.',
          'King',
          'Dom',
          'religion',
          true,
        ]
      );

      // Another add-on as well: a new worker again, told both, sorted.
      log.length = 0;
      await tickAddOn('fame');

      expect(
        `${name}: ticking a second one asks for both`,
        [
          channels(log).filter((channel) =>
            ['replace', 'choosePluginSet'].includes(channel)
          ),
          worker.chosenAddOns,
          state(setups()[0]).map(([, checked]) => checked),
        ],
        [
          ['replace', 'choosePluginSet'],
          ['fame', 'religion'],
          [true, true, false],
        ]
      );

      // Clearing them all: a new worker, which the default needs nothing more told.
      await tickAddOn('religion');
      log.length = 0;
      await tickAddOn('fame');

      expect(
        `${name}: clearing the last replaces the worker too, and the default is left to load as it always was`,
        [
          channels(log).filter((channel) =>
            ['replace', 'choosePluginSet'].includes(channel)
          ),
          worker.chosen,
          worker.chosenAddOns,
          state(setups()[0]).map(([, checked, disabled]) => [
            checked,
            disabled,
          ]),
        ],
        [
          ['replace'],
          'civ1-enhanced',
          [],
          [
            [false, false],
            [false, false],
            [false, false],
          ],
        ]
      );

      // A new worker for a game that can't be loaded: the setup is the one it was.
      worker.refuse = 'civ1-enhanced';
      log.length = 0;
      await tickAddOn('fame');

      expect(
        `${name}: an add-on the worker can't load leaves the setup as it was, unticked`,
        [setups().length, state(setups()[0]).map(([, checked]) => checked)],
        [1, [false, false, false]]
      );

      worker.refuse = null;
      closeAll();
    }

    // A set's core add-ons (those its rules are played with) are ticked, can't be cleared, and say why.
    for (const [name, ask] of [
      ['classic', GameSetupWindow.ask.bind(GameSetupWindow)],
      ['modern', GameSetupForm.ask.bind(GameSetupForm)],
    ] as const) {
      closeAll();
      stored.clear();

      const { log, transport, worker } = fakeWorkers(),
        setup = () =>
          openDialogs().find((dialog) =>
            dialog.classList.contains('game-setup-window')
          ),
        boxes = () =>
          Array.from(
            setup()?.querySelectorAll<HTMLInputElement>('input[data-add-on]') ??
              []
          );

      worker.single = true;
      worker.addOns = offer;
      worker.core = { 'civ1-enhanced': ['fame'] };

      await ask(transport, () => {});

      const fame = boxes().find(({ dataset }) => dataset.addOn === 'fame');

      expect(
        `${name}: a core add-on is chosen with the set, ticked and fixed, and says it's part of the rules`,
        [
          log.find(([channel]) => channel === 'choosePluginSet'),
          boxes().map((box) => [
            box.dataset.addOn,
            box.checked,
            box.getAttribute('aria-disabled') === 'true',
          ]),
          text(
            setup()?.querySelector(
              `#${fame?.getAttribute('aria-describedby')?.split(' ').pop()}`
            ) ?? null
          ),
        ],
        [
          ['choosePluginSet', { id: 'civ1-enhanced', addOns: ['fame'] }],
          [
            ['religion', false, false],
            ['fame', true, true],
            ['schism', false, false],
          ],
          'Part of these rules.',
        ]
      );

      closeAll();
    }

    // A set's default add-ons (#2298) are ticked for a new game, can be cleared, and stay cleared once they are.
    for (const [name, ask] of [
      ['classic', GameSetupWindow.ask.bind(GameSetupWindow)],
      ['modern', GameSetupForm.ask.bind(GameSetupForm)],
    ] as const) {
      const opened = async (): Promise<
        [unknown, (string | boolean | undefined)[][]]
      > => {
        closeAll();

        const { log, transport, worker } = fakeWorkers();

        worker.single = true;
        worker.addOns = offer;
        worker.defaults = { 'civ1-enhanced': ['fame'] };

        await ask(transport, () => {});

        const boxes = Array.from(
          openDialogs()
            .find((dialog) => dialog.classList.contains('game-setup-window'))
            ?.querySelectorAll<HTMLInputElement>('input[data-add-on]') ?? []
        ).map((box) => [
          box.dataset.addOn,
          box.checked,
          box.getAttribute('aria-disabled') === 'true',
        ]);

        closeAll();

        return [log.find(([channel]) => channel === 'choosePluginSet'), boxes];
      };

      stored.clear();
      // A game last started before the default was one: what it kept says nothing of it.
      rememberAddOns('civ1-enhanced', []);

      expect(
        `${name}: a default add-on is ticked, and can be cleared, for a game started before it was one`,
        await opened(),
        [
          ['choosePluginSet', { id: 'civ1-enhanced', addOns: ['fame'] }],
          [
            ['religion', false, false],
            ['fame', true, false],
            ['schism', false, false],
          ],
        ]
      );

      stored.clear();
      rememberAddOns('civ1-enhanced', [], undefined, ['fame']);

      expect(
        `${name}: a default add-on the player cleared stays cleared`,
        await opened(),
        [
          ['choosePluginSet', { id: 'civ1-enhanced', addOns: [] }],
          [
            ['religion', false, false],
            ['fame', false, false],
            ['schism', false, false],
          ],
        ]
      );
    }

    // Quick start and Earth play the default with the add-ons the last game had, where they are still offered.
    {
      const { log, transport, worker } = fakeWorkers();

      worker.single = true;
      worker.addOns = offer;
      stored.clear();
      stored.set(
        'civ.newGame',
        JSON.stringify({
          'civ1-enhanced': {
            topologyId: 'square',
            size: 'normal',
            players: 7,
            addOns: ['fame', 'schism', 'religion', 'senate', 'gone'],
          },
        })
      );

      askNewGame(transport, undefined, noSetup);
      await settle();
      choose('civ1-enhanced');
      await settle();

      expect(
        "New Game's quick start plays the add-ons the game had, where offered and without a clash, chosen first",
        [
          log.find(([channel]) => channel !== 'pluginSets'),
          worker.chosenAddOns,
          shown().title,
        ],
        [
          [
            'choosePluginSet',
            { id: 'civ1-enhanced', addOns: ['fame', 'schism'] },
          ],
          ['fame', 'schism'],
          'Difficulty level',
        ]
      );

      closeAll();

      const earth = fakeWorkers();

      earth.worker.single = true;
      earth.worker.addOns = offer;
      askEarth(earth.transport);
      await settle();

      expect(
        'Earth plays the same, and asks how big a world',
        [
          earth.log.find(([channel]) => channel !== 'pluginSets'),
          shown().title,
        ],
        [
          [
            'choosePluginSet',
            { id: 'civ1-enhanced', addOns: ['fame', 'schism'] },
          ],
          'How big a world?',
        ]
      );

      closeAll();
      stored.clear();

      // Without any remembered, they play as they always have.
      const plain = fakeWorkers();

      plain.worker.single = true;
      plain.worker.addOns = offer;
      askNewGame(plain.transport, undefined, noSetup);
      await settle();
      choose('civ1-enhanced');
      await settle();

      expect(
        'with none remembered the default is left to load with the first question, as ever',
        [channels(plain.log).includes('choosePluginSet'), plain.worker.chosen],
        [false, 'civ1-enhanced']
      );

      closeAll();
    }

    // The add-ons a setup carries to the next are kept by game: this game's as they are ticked, with those kept for
    //  its other rules, and another game's left alone, so that a look at one neither unticks nor ticks the other's.
    {
      const data = (
          id: string,
          addOns: {
            id: string;
            ticked: boolean;
            core?: boolean;
            default?: boolean;
            conflictsWith: string[];
          }[]
        ) =>
          ({
            aiClients: ['SimpleAIClient'],
            civilizations: [],
            difficulties: [],
            existing: {},
            game: {
              id,
              games: ['civ1-enhanced', 'civ2-enhanced'],
              originals: { 'civ1-enhanced': 'civ1' },
              grid: null,
              addOns,
            },
          } as any),
        religion = (ticked: boolean) => [
          { id: 'religion', ticked, conflictsWith: [] },
          { id: 'fame', ticked: false, conflictsWith: [] },
        ],
        senate = [{ id: 'senate', ticked: true, conflictsWith: [] }],
        kept = { 'civ1-enhanced': ['religion'] };

      expect(
        'a setup carries the add-ons ticked, by game; one cleared carries none; rules that offer none keep what the game had, and say nothing of a game nothing was ticked for',
        [
          new GameSetup(data('civ1-enhanced', religion(true)), {}).carried()
            .addOns,
          new GameSetup(data('civ1-enhanced', religion(false)), {
            addOns: kept,
          }).carried({ addOns: kept }).addOns,
          new GameSetup(data('civ1', []), { addOns: kept }).carried({
            addOns: kept,
          }).addOns,
          new GameSetup(data('civ1', []), {
            addOns: { 'civ2-enhanced': [] },
          }).carried({ addOns: { 'civ2-enhanced': [] } }).addOns,
          'addOns' in new GameSetup(data('civ1', []), {}).carried(),
        ],
        [
          { 'civ1-enhanced': ['religion'] },
          { 'civ1-enhanced': [] },
          { 'civ1-enhanced': ['religion'] },
          { 'civ2-enhanced': [] },
          false,
        ]
      );

      const other = new GameSetup(data('civ2-enhanced', senate), {
        addOns: kept,
      });

      expect(
        "another game's setup keeps this one's add-ons beside its own, as a tick there does, and has none of its own until it is shown",
        [
          other.carried({ addOns: kept }).addOns,
          other.keptAddOns({ addOns: kept }, []),
          'civ2-enhanced' in
            new GameSetup(data('civ1-enhanced', religion(true)), {}).carried()
              .addOns!,
        ],
        [
          { 'civ1-enhanced': ['religion'], 'civ2-enhanced': ['senate'] },
          { 'civ1-enhanced': ['religion'], 'civ2-enhanced': [] },
          false,
        ]
      );

      const core = (before: string[]) =>
        new GameSetup(
          data('civ1-enhanced', [
            { id: 'religion', ticked: true, conflictsWith: [] },
            { id: 'fame', ticked: true, core: true, conflictsWith: [] },
          ]),
          { addOns: { 'civ1-enhanced': before } }
        ).keptAddOns({ addOns: { 'civ1-enhanced': before } });

      expect(
        "a core add-on comes with the rules and isn't carried to the game's other rules as a tick, unless it was ticked there",
        [core([]), core(['fame'])],
        [
          { 'civ1-enhanced': ['religion'] },
          { 'civ1-enhanced': ['religion', 'fame'] },
        ]
      );

      // What a start remembers, through the setup's own start.
      const started = async (
        setup: GameSetup,
        before?: unknown
      ): Promise<unknown> => {
        stored.clear();

        if (before !== undefined) {
          stored.set(
            'civ.newGame',
            JSON.stringify({ 'civ1-enhanced': before })
          );
        }

        await setup.start({
          request: () => Promise.resolve(undefined),
          send: () => {},
        } as unknown as Transport);

        const all = JSON.parse(stored.get('civ.newGame') ?? '{}');

        stored.clear();

        return all['civ1-enhanced'] ?? null;
      };

      const last = { topologyId: 'square', size: 'normal', players: 7 },
        ticked = (await started(
          new GameSetup(data('civ1-enhanced', religion(true)), {})
        )) as any,
        cleared = (await started(
          new GameSetup(data('civ1-enhanced', religion(false)), {
            addOns: kept,
          }),
          { ...last, addOns: ['religion'] }
        )) as any,
        // Cleared in the enhanced rules' setup, then started with the original rules, which offer none.
        original = (await started(
          new GameSetup(data('civ1', []), { addOns: { 'civ1-enhanced': [] } }),
          { ...last, addOns: ['religion'] }
        )) as any,
        // Nothing ticked or cleared for it: the original rules keep what the enhanced rules were last played with.
        untouched = (await started(new GameSetup(data('civ1', []), {}), {
          ...last,
          addOns: ['religion'],
        })) as any,
        earth = new GameSetup(data('civ1-enhanced', religion(true)), {
          earth: true,
        }),
        onEarth = (await started(earth, { ...last, addOns: [] })) as any,
        never = (await started(
          new GameSetup(data('civ1', []), {}),
          last
        )) as any,
        // Opened afresh on rules that offer some: what the game's other rules had, which these don't offer, is kept.
        others = (await started(
          new GameSetup(data('civ1-enhanced', religion(true)), {}),
          { ...last, addOns: ['x', 'religion'] }
        )) as any;

      expect(
        'a start remembers the add-ons ticked; cleared, none, and still none when started with rules that offer none; untouched, what the game had; on Earth, only the add-ons; and those of its other rules are kept',
        [
          ticked?.addOns,
          cleared?.addOns,
          original?.addOns,
          untouched?.addOns,
          [earth.earth, onEarth],
          others?.addOns,
        ],
        [
          ['religion'],
          [],
          [],
          ['religion'],
          [true, { ...last, addOns: ['religion'] }],
          ['x', 'religion'],
        ]
      );
      expect(
        'a start of a game that never had an add-on writes nothing of them',
        never !== null && 'addOns' in never,
        false
      );

      // Default add-ons (#2298): left ticked, they come with the rules and aren't kept as ticked; cleared, they're kept
      //  as cleared, and the original rules, which have none, leave that as it was.
      const withDefault = (on: boolean) =>
          data('civ1-enhanced', [
            { id: 'religion', ticked: false, conflictsWith: [] },
            { id: 'fame', ticked: on, default: true, conflictsWith: [] },
          ]),
        leftTicked = (await started(
          new GameSetup(withDefault(true), {})
        )) as any,
        clearedDefault = (await started(
          new GameSetup(withDefault(false), {})
        )) as any,
        originalAfter = (await started(new GameSetup(data('civ1', []), {}), {
          ...last,
          addOns: [],
          clearedAddOns: ['fame'],
        })) as any;

      expect(
        'a start keeps a default add-on left ticked as nothing, and one cleared as cleared; rules without it leave that be',
        [
          [leftTicked?.addOns, leftTicked?.clearedAddOns],
          [clearedDefault?.addOns, clearedDefault?.clearedAddOns],
          originalAfter?.clearedAddOns,
        ],
        [[[], []], [[], ['fame']], ['fame']]
      );
    }

    // A setup opened afresh is ticked as the game was last started, as quick start plays it, and not unticked.
    {
      const { log, transport, worker } = fakeWorkers();

      worker.single = true;
      worker.addOns = offer;
      stored.clear();
      stored.set(
        'civ.newGame',
        JSON.stringify({
          'civ1-enhanced': {
            topologyId: 'square',
            size: 'normal',
            players: 7,
            addOns: ['religion', 'gone'],
          },
        })
      );

      const fresh = await requestGameSetupData(transport, {}),
        // Cleared in a setup before: it stays cleared, whatever the game was last started with.
        again = fakeWorkers();

      again.worker.single = true;
      again.worker.addOns = offer;

      const clearedBefore = await requestGameSetupData(again.transport, {
        addOns: { 'civ1-enhanced': [] },
      });

      expect(
        'a setup opened afresh has the add-ons the game was last started with, chosen before anything else is asked; cleared in a setup before, they stay cleared',
        [
          fresh.game?.addOns.filter(({ ticked }) => ticked).map(({ id }) => id),
          clearedBefore.game?.addOns.some(({ ticked }) => ticked),
          log.find(([channel]) => channel !== 'pluginSets'),
        ],
        [
          ['religion'],
          false,
          ['choosePluginSet', { id: 'civ1-enhanced', addOns: ['religion'] }],
        ]
      );

      stored.clear();
    }

    // What a game was last started with keeps its add-ons, and a game that had none stored has none.
    {
      const kept = new Map<string, string>(),
        storage = () => ({
          getItem: (key: string) => kept.get(key) ?? null,
          setItem: (key: string, value: string) => void kept.set(key, value),
        });

      rememberNewGame(
        'civ1-enhanced',
        { topologyId: 'square', size: 'normal', players: 7, addOns: ['fame'] },
        storage
      );
      rememberNewGame(
        'civ2-enhanced',
        { topologyId: 'staggered-iso', size: 'normal', players: 7 },
        storage
      );

      expect(
        'the add-ons a game was last started with are remembered with it',
        [
          lastNewGame('civ1-enhanced', storage).addOns,
          'addOns' in lastNewGame('civ2-enhanced', storage),
        ],
        [['fame'], false]
      );

      // Started on Earth: the add-ons are what it's played with next time, and the rest is as it was.
      rememberAddOns('civ1-enhanced', ['religion'], storage, undefined, 0);
      rememberAddOns('civ5', [], storage);

      expect(
        'the add-ons and city states of a game started on a map New Game does not offer are remembered, and nothing else of it',
        [lastNewGame('civ1-enhanced', storage), lastNewGame('civ5', storage)],
        [
          {
            topologyId: 'square',
            size: 'normal',
            players: 7,
            cityStates: 0,
            addOns: ['religion'],
          },
          { addOns: [] },
        ]
      );
    }

    setInstalledAddOns([]);
    closeAll();
  }

  // With only civ.one's own art, the pixel art that ships with it: which game first, and Civ2's drawn with the
  //  isometric pixel art.
  installTilesets({});

  {
    const { log, transport, worker } = fakeWorkers();

    expect(
      'with the pixel art there may be another game',
      mayOfferOtherGames(),
      true
    );

    askNewGame(transport, undefined, noSetup);
    await settle();

    expect(
      'New Game asks which game first, asking with the pixel art there, and offers Civ2',
      [log, shown()],
      [
        [
          [
            'pluginSets',
            ['civ1', 'civ1-pixelart', 'hex-pixelart', 'iso-pixelart'],
          ],
        ],
        {
          title: 'Which game?',
          options: [
            'Civilization: A normal world on the square grid, 7 civilizations',
            'Civilization II: A normal world on the isometric grid, 7 civilizations',
            'Customize…',
          ],
        },
      ]
    );

    choose('civ2-enhanced');
    await settle();

    expect(
      'Civ2 is loaded and played on the isometric grid, drawn with the isometric pixel art: no grid or size asked, only the difficulty',
      [
        log.slice(1),
        worker.chosen,
        mapTileset('staggered-iso').id,
        shown().title,
      ],
      [
        [
          ['choosePluginSet', 'civ2-enhanced'],
          ['worldSizes', null],
          ['difficulties', null],
        ],
        'civ2-enhanced',
        'iso-pixelart',
        'Difficulty level',
      ]
    );

    closeAll();
  }

  // A save of a set New Game doesn't offer (#2352) is loaded as any save is: the page follows its rules' art from what
  //  the worker says of the set, which it still tells the page of, saying it isn't offered.
  {
    const followed = async (
      tilesets: string[]
    ): Promise<[string | null, string | null, string[]]> => {
      const { log, transport, worker } = fakeWorkers();

      worker.unoffered = true;
      worker.unofferedTilesets = tilesets;
      setRuleSetTileset('iso-pixelart');

      const failure = await followSavedRuleSet(
        transport,
        'scenario',
        'staggered-iso'
      ).then(
        () => null,
        (error: Error) => error.message
      );

      return [
        failure === null ? null : failure.replace(/scenario/g, '…'),
        ruleSetMapTileset('staggered-iso')?.id ?? null,
        channels(log).filter((channel) => channel !== 'pluginSets'),
      ];
    };

    expect(
      "a save of a set New Game doesn't offer has its map drawn as its rules say, and fixes nothing in the worker: with no art of its own, as the player chose; with art that is here, with that; and with art that isn't, it is refused, saying which to import",
      [
        await followed([]),
        await followed(['iso-pixelart']),
        await followed(['civ2']),
      ],
      [
        [null, null, []],
        [null, 'iso-pixelart', []],
        [
          i18next
            .t('SavedGame.needs-rules-art', {
              game: '…',
              tileset: 'Civilization II',
            })
            .replace(/scenario/g, '…'),
          null,
          [],
        ],
      ]
    );

    setRuleSetTileset(null);
  }

  // A save's rules are named where New Game never names them, such as when their art is missing.
  expect(
    'a save says which game it is, its original rules and none as a preview',
    ['civ1', 'civ1-enhanced', 'civ2', 'civ2-enhanced'].map((id) =>
      i18next
        .t('SavedGame.rules-art-unknown', {
          game: i18next.t(`PluginSet.${id}`),
          error: '…',
        })
        .replace(/, and .*/, '')
    ),
    [
      'That save is a game of Civilization, original rules',
      'That save is a game of Civilization',
      'That save is a game of Civilization II, original rules',
      'That save is a game of Civilization II',
    ]
  );

  installTilesets({ civ2: { complete: true, metadata: civ2Metadata } });

  // With it: which game first.
  {
    const { log, transport, worker } = fakeWorkers();

    expect("with Civ2's art imported there may be", mayOfferOtherGames(), true);

    stored.clear();
    askNewGame(transport, undefined, noSetup);
    await settle();

    expect(
      'New Game offers each game, saying what it starts with, then Customize…, after asking with the art imported',
      [log, shown()],
      [
        [
          [
            'pluginSets',
            ['civ1', 'civ2', 'civ1-pixelart', 'hex-pixelart', 'iso-pixelart'],
          ],
        ],
        {
          title: 'Which game?',
          options: [
            'Civilization: A normal world on the square grid, 7 civilizations',
            'Civilization II: A normal world on the isometric grid, 7 civilizations',
            'Customize…',
          ],
        },
      ]
    );

    choose('civ2-enhanced');
    await settle();

    expect(
      'Civ2 is loaded in the worker, and asks only the difficulty, its six levels, with Prince selected',
      [
        log.slice(1),
        worker.chosen,
        shown().title,
        shown().options.length,
        latest().querySelector('option[selected]')?.getAttribute('value'),
      ],
      [
        [
          ['choosePluginSet', 'civ2-enhanced'],
          ['worldSizes', null],
          ['difficulties', null],
        ],
        'civ2-enhanced',
        'Difficulty level',
        6,
        'Prince',
      ]
    );

    choose('Prince');
    await settle();
    await settle();

    const started = () =>
      (({ topologyId, width, height, players, difficulty }) => [
        topologyId,
        width,
        height,
        players,
        difficulty,
      ])(
        log.find(([channel]) => channel === 'setOptions')?.[1] as {
          [key: string]: unknown;
        }
      );

    expect(
      "and the game starts on Civ2's own grid at its Normal size, with its 7 civilizations",
      started(),
      ['staggered-iso', 50, 80, 7, 'Prince']
    );
    expect(
      'and is kept for next time',
      JSON.parse(stored.get('civ.newGame') ?? '{}'),
      {
        'civ2-enhanced': {
          topologyId: 'staggered-iso',
          size: 'normal',
          players: 7,
        },
      }
    );

    closeAll();
    log.length = 0;

    // Civilization last started on a large hex world with 12 civilizations, more than a large world has room for, and
    //  Civilization II on a small world with 7, which its own small world has room for, if the page's doesn't.
    stored.set(
      'civ.newGame',
      JSON.stringify({
        'civ2-enhanced': {
          topologyId: 'staggered-iso',
          size: 'small',
          players: 7,
        },
        'civ1-enhanced': {
          topologyId: 'hex-odd-r',
          size: 'large',
          players: 12,
        },
      })
    );

    // Civilization now: the worker has Civ2's plugins, so it is replaced, and the new one loads the default as always.
    askNewGame(transport, undefined, noSetup);
    await settle();

    expect(
      'asked again, New Game starts on the game chosen last, each saying what it starts with as last time',
      [
        latest().querySelector('option[selected]')?.getAttribute('value'),
        shown().options.slice(0, 2),
      ],
      [
        'civ2-enhanced',
        [
          'Civilization: A large world on the hex grid, 10 civilizations',
          'Civilization II: A small world on the isometric grid, 7 civilizations',
        ],
      ]
    );

    choose('civ1-enhanced');
    await settle();

    expect(
      "choosing Civilization after Civ2 replaces the worker, asks the new one for its sizes, of which Civ1's rules have none, and then the difficulty",
      [log.slice(1), worker.chosen, shown().title],
      [
        [
          ['replace', 'civ2-enhanced'],
          ['worldSizes', null],
          ['difficulties', null],
        ],
        'civ1-enhanced',
        'Difficulty level',
      ]
    );

    choose('Prince');
    await settle();
    await settle();

    expect(
      'and it starts on the grid and size it had last, with as many civilizations as that size has room for',
      started(),
      ['hex-odd-r', 97, 70, 10, 'Prince']
    );

    closeAll();
    log.length = 0;

    // Civilization II last started on the square grid (#1249): on it again, at Civilization's size there, with as many
    //  civilizations as Civ2 has room for.
    stored.set(
      'civ.newGame',
      JSON.stringify({
        'civ2-enhanced': { topologyId: 'square', size: 'huge', players: 7 },
      })
    );

    askNewGame(transport, undefined, noSetup);
    await settle();

    expect(
      'Civilization II says it starts on the square grid, as it was last',
      shown().options[1],
      'Civilization II: A huge world on the square grid, 7 civilizations'
    );

    choose('civ2-enhanced');
    await settle();
    choose('Prince');
    await settle();
    await settle();

    expect(
      "and starts there, on Civilization's huge square world, with Civ2's 7 civilizations",
      started(),
      ['square', 128, 80, 7, 'Prince']
    );

    closeAll();

    // Every choice its rules offer about the world is left random, and said to be: the worker may have what a game
    //  before gave it.
    log.length = 0;
    worker.choices = madeUpChoices;

    askNewGame(transport, undefined, noSetup);
    await settle();
    choose('civ2-enhanced');
    await settle();
    choose('Prince');
    await settle();
    await settle();

    const { seas, wind } = log.find(
      ([channel]) => channel === 'setOptions'
    )![1] as { [option: string]: unknown };

    expect(
      'Civilization II starts with every choice about its world unset',
      // As text: undefined would tell the worker nothing.
      [String(seas), String(wind)],
      ['null', 'null']
    );

    worker.choices = [];
    closeAll();

    // Civilization II last started on a grid that can't be drawn now (#1266), at a size its own grid doesn't have: it
    //  starts on its own at its usual size, and says so.
    log.length = 0;
    stored.set(
      'civ.newGame',
      JSON.stringify({
        'civ2-enhanced': { topologyId: 'undrawn', size: 'huge', players: 3 },
      })
    );

    askNewGame(transport, undefined, noSetup);
    await settle();

    const undrawnSaid = shown().options[1];

    choose('civ2-enhanced');
    await settle();
    choose('Prince');
    await settle();
    await settle();

    expect(
      "last on a grid that can't be drawn now, Civilization II says, and starts at, its own grid's usual size and civilizations",
      [undrawnSaid, started()],
      [
        'Civilization II: A normal world on the isometric grid, 7 civilizations',
        ['staggered-iso', 50, 80, 7, 'Prince'],
      ]
    );

    closeAll();

    // Earth with Civ2 to play (#1176): which game first, then that game's Earth.
    worker.chosen = 'civ2-enhanced';
    log.length = 0;

    askEarth(transport);
    await settle();

    expect(
      'Earth with Civ2 to play asks which game, starting on the one chosen last',
      [
        channels(log),
        shown(),
        latest().querySelector('option[selected]')?.getAttribute('value'),
      ],
      [
        ['pluginSets'],
        {
          title: 'Which game?',
          options: ['Civilization', 'Civilization II'],
        },
        'civ2-enhanced',
      ]
    );

    const playEarth = async (
      game: string,
      grid?: string
    ): Promise<{ [key: string]: any }> => {
      log.length = 0;
      choose(game);
      await settle();

      // Civilization's Earth on the grid chosen, where both it's on can be drawn (#1555).
      const grids = grid === undefined ? null : shown();

      if (grid !== undefined) {
        choose(grid);
        await settle();
      }

      const sizes = shown();

      choose('normal');
      await settle();
      choose(latest().querySelector('option')!.getAttribute('value')!);
      await settle();
      choose(
        latest().querySelector('option[selected]')!.getAttribute('value')!
      );
      await settle();

      return {
        asked: channels(log).filter((channel) =>
          ['replace', 'choosePluginSet', 'worldSizes'].includes(channel)
        ),
        sizes,
        grids,
        options: log.find(([channel]) => channel === 'setOptions')?.[1],
      };
    };

    const civ1 = await playEarth('civ1-enhanced', 'square');

    expect(
      "Civilization's Earth is Civ1's, on the square grid when it's chosen, from a new worker, as it always was",
      [
        civ1.asked,
        civ1.grids,
        civ1.sizes,
        (({ earth, topologyId, width, height }) => [
          earth,
          topologyId,
          width,
          height,
        ])(civ1.options),
      ],
      [
        ['replace', 'worldSizes'],
        { title: 'Which map grid?', options: ['Square', 'Hex'] },
        {
          title: 'How big a world?',
          options: ['Normal (80 × 50)', 'Large (104 × 65)', 'Huge (128 × 80)'],
        },
        [true, 'square', 80, 50],
      ]
    );

    closeAll();

    askEarth(transport);
    await settle();

    const civ1Hex = await playEarth('civ1-enhanced', 'hex-odd-r');

    expect(
      "Civilization's Earth on the hex grid comes in each size (#1555), and is sent as Civilization's",
      [
        civ1Hex.sizes,
        (({ earth, topologyId, width, height }) => [
          earth,
          topologyId,
          width,
          height,
        ])(civ1Hex.options),
      ],
      [
        {
          title: 'How big a world?',
          options: [
            'Tiny (56 × 36)',
            'Small (66 × 42)',
            'Normal (80 × 52)',
            'Large (104 × 64)',
            'Huge (128 × 80)',
          ],
        },
        [true, 'hex-odd-r', 80, 52],
      ]
    );

    closeAll();

    // With art for hex alone (#1161): Civilization's Earth is on the hex grid, with no grid question.
    const notImported = { complete: false, metadata: null };

    installTilesets({
      civ1: notImported,
      'civ1-pixelart': notImported,
      'iso-pixelart': notImported,
    });

    askEarth(transport);
    await settle();

    const hexAlone = await playEarth('civ1-enhanced');

    expect(
      "with art for hex alone, Civilization's Earth asks no grid and is on the hex grid (#1161, #1555)",
      [
        supportedTopologies(),
        hexAlone.sizes.title,
        (({ earth, topologyId, width, height }) => [
          earth,
          topologyId,
          width,
          height,
        ])(hexAlone.options),
      ],
      [['hex-odd-r'], 'How big a world?', [true, 'hex-odd-r', 80, 52]]
    );

    closeAll();
    installTilesets({});

    askEarth(transport);
    await settle();

    const civ2 = await playEarth('civ2-enhanced');

    expect(
      "Civilization II's Earth is its own, in its three sizes, on its own grid",
      [
        civ2.asked,
        civ2.sizes,
        (({ earth, topologyId, width, height }) => [
          earth,
          topologyId,
          width,
          height,
        ])(civ2.options),
      ],
      [
        ['replace', 'choosePluginSet', 'worldSizes'],
        {
          title: 'How big a world?',
          options: ['Small (40 × 50)', 'Normal (50 × 80)', 'Large (75 × 120)'],
        },
        [true, 'staggered-iso', 50, 80],
      ]
    );

    closeAll();

    // A game whose rules have sizes but no Earth: the player is told, and nothing more is asked.
    const withEarth = civ2WorldSizes.sizes.map((size) => size.earth);

    civ2WorldSizes.sizes.forEach((size) => (size.earth = false));
    worker.chosen = 'civ2-enhanced';

    askEarth(transport);
    await settle();
    choose('civ2-enhanced');
    await settle();

    expect(
      'Earth for a game whose rules have no Earth says so, in a window',
      openDialogs()
        .filter((dialog) => dialog.classList.contains('notificationWindow'))
        .map((dialog) => text(dialog.querySelector('p'))),
      ['That game couldn’t be set up: it has no Earth map.']
    );

    civ2WorldSizes.sizes.forEach(
      (size, index) => (size.earth = withEarth[index]!)
    );
    closeAll();
  }

  // The setup, both interfaces': the game to choose, and Civ2's on its own grid.
  for (const [name, Setup] of [
    ['classic', GameSetupWindow],
    ['modern', GameSetupForm],
  ] as const) {
    const { log, transport, worker } = fakeWorkers(),
      setup = await Setup.ask(transport, () => {}, { pluginSet: 'civ2' }),
      element = setup.element();

    expect(
      `${name}: the setup for Civ2's original rules has the games to choose, Civilization II chosen, on its Original rules, and loads them before asking the rest`,
      [
        gameCards(element).map((card) => [
          card.value,
          text(card.closest('label')),
          card.checked,
        ]),
        setupSet(element),
        channels(log).slice(0, 3),
        worker.chosen,
      ],
      [
        [
          ['civ1-enhanced', 'Civilization', false],
          ['civ2-enhanced', 'Civilization II', true],
        ],
        'civ2',
        ['pluginSets', 'choosePluginSet', 'civilizations'],
        'civ2',
      ]
    );
    expect(
      `${name}: on its own isometric grid first, the square and hex grids its pixel art is for to choose too (#1249), and Civ2's own Earth`,
      [
        [
          Array.from(
            element.querySelectorAll('select[name=topologyId] option'),
            (option) => option.getAttribute('value')
          ),
          (
            element.querySelector(
              'select[name=topologyId]'
            ) as HTMLSelectElement
          ).value,
        ],
        Array.from(
          element.querySelectorAll('select[name=map] option'),
          (option) => option.getAttribute('value')
        ).some((value) => (value ?? '').startsWith('earth:')),
        element.querySelectorAll('select[name=difficulty] option').length,
      ],
      [[['square', 'staggered-iso', 'hex-odd-r'], 'staggered-iso'], true, 6]
    );
    expect(
      `${name}: its sizes are Civ2's own, from its rules, starting on Normal, which is what its inputs hold`,
      [
        Array.from(
          element.querySelectorAll('select[name=map] option'),
          (option) => [option.getAttribute('value'), text(option)]
        ),
        (element.querySelector('select[name=map]') as HTMLSelectElement).value,
        (element.querySelector('input[name=width]') as HTMLInputElement).value,
        (element.querySelector('input[name=height]') as HTMLInputElement).value,
      ],
      [
        [
          ['size:small', 'Small (40 × 50)'],
          ['size:normal', 'Normal (50 × 80)'],
          ['size:large', 'Large (75 × 120)'],
          ['earth:small', 'Earth, Small (40 × 50)'],
          ['earth:normal', 'Earth, Normal (50 × 80)'],
          ['earth:large', 'Earth, Large (75 × 120)'],
        ],
        'size:normal',
        '50',
        '80',
      ]
    );

    // On the square grid (#1249): Civilization's sizes, as many civilizations as Civ2 has room for, and Civ2's Earth,
    //  which stays on its own grid.
    {
      const grid = element.querySelector(
        'select[name=topologyId]'
      ) as HTMLSelectElement;

      grid.value = 'square';
      grid.dispatchEvent(new Event('change'));
      await settle();

      expect(
        `${name}: on the square grid, Civilization's sizes and Civ2's Earth`,
        Array.from(
          element.querySelectorAll('select[name=map] option'),
          (option) => option.getAttribute('value')
        ),
        [
          'size:tiny',
          'size:small',
          'size:normal',
          'size:large',
          'size:huge',
          'earth:small',
          'earth:normal',
          'earth:large',
        ]
      );

      const map = element.querySelector(
        'select[name=map]'
      ) as HTMLSelectElement;

      map.value = 'size:huge';
      map.dispatchEvent(new Event('change'));
      await settle();

      expect(
        `${name}: a huge square world for Civ2 is Civilization's, 128 by 80 squares`,
        [
          (element.querySelector('input[name=width]') as HTMLInputElement)
            .value,
          (element.querySelector('input[name=height]') as HTMLInputElement)
            .value,
        ],
        ['128', '80']
      );

      grid.value = 'staggered-iso';
      grid.dispatchEvent(new Event('change'));
      map.value = 'size:normal';
      map.dispatchEvent(new Event('change'));
      await settle();
    }

    // What each level means, in the modern form: the toughest is the last the rules send, whatever it's called.
    if (name === 'modern') {
      const difficulty = element.querySelector(
          'select[name=difficulty]'
        ) as HTMLSelectElement,
        hint = (level: string): string => {
          difficulty.value = level;
          difficulty.dispatchEvent(new Event('change'));

          return text(element.querySelector('.ui-field-hint'));
        };

      expect(
        'modern: under Civ2 the toughest is Deity, and Emperor is only very hard; Chieftain is still the easiest',
        [hint('Chieftain'), hint('Emperor'), hint('Deity')],
        [
          'The easiest level, for learning the game.',
          'A very hard game, for an expert player.',
          'The toughest level, for experts.',
        ]
      );
    }

    // Civ2's Earth, at its Small (#1248): Civilization's Earth has no Small, and is square.
    const map = element.querySelector('select[name=map]') as HTMLSelectElement;

    map.value = 'earth:small';
    map.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();

    log.length = 0;

    pickSet(element, 'civ1-enhanced');

    for (let index = 0; index < 5; index++) {
      await settle();
    }

    const reopened = openDialogs().filter((dialog) =>
      dialog.classList.contains('game-setup-window')
    );

    expect(
      `${name}: choosing Civilization replaces the worker and opens the setup again for it, with Earth and its five levels`,
      [
        channels(log).slice(0, 2),
        reopened.length,
        setupSet(reopened[0]),
        Array.from(
          reopened[0]?.querySelectorAll('select[name=map] option') ?? [],
          (option) => option.getAttribute('value')
        ).some((value) => (value ?? '').startsWith('earth:')),
        reopened[0]?.querySelectorAll('select[name=difficulty] option').length,
      ],
      [['pluginSets', 'replace'], 1, 'civ1-enhanced', true, 5]
    );
    expect(
      `${name}: Civ2's Earth at its Small switched to Civilization is Civilization's own Earth, on the square grid, at its own size, and no grid of Civ2's is carried`,
      [
        (reopened[0]?.querySelector('select[name=map]') as HTMLSelectElement)
          ?.value,
        (
          reopened[0]?.querySelector(
            'select[name=topologyId]'
          ) as HTMLSelectElement | null
        )?.value,
      ],
      ['earth:normal', 'square']
    );

    if (name === 'modern') {
      const difficulty = reopened[0]!.querySelector(
        'select[name=difficulty]'
      ) as HTMLSelectElement;

      difficulty.value = 'Emperor';
      difficulty.dispatchEvent(new Event('change'));

      expect(
        "modern: under Civ1's rules Emperor is the toughest, as it always said",
        text(reopened[0]!.querySelector('.ui-field-hint')),
        'The toughest level, for experts.'
      );
    }

    closeAll();
  }

  // A game's Original and Enhanced rules (#1248), both interfaces': beneath the chosen game's card, Enhanced to start
  //  with and its own fixes beneath it; Original is the game's original set, another setup on a worker of its own,
  //  under the same card.
  for (const [name, Setup] of [
    ['classic', GameSetupWindow],
    ['modern', GameSetupForm],
  ] as const) {
    const { log, transport, worker } = fakeWorkers(),
      setups = () =>
        openDialogs().filter((dialog) =>
          dialog.classList.contains('game-setup-window')
        ),
      variants = (root: Element | undefined) =>
        Array.from(
          root?.querySelectorAll<HTMLInputElement>(
            'input[name=rule-variant]'
          ) ?? [],
          (control) => [
            control.value,
            text(control.closest('label')),
            control.checked,
          ]
        ),
      // The rule sets drawn beneath Enhanced, and those after it.
      beneath = (root: Element | undefined) => [
        Array.from(
          root?.querySelectorAll('.rule-variant-sets .rule-set-name') ?? [],
          text
        ),
        Array.from(
          root?.querySelectorAll(
            '.rule-game-rules > div > .rule-sets > .rule-set > label .rule-set-name'
          ) ?? [],
          text
        ),
      ];

    closeAll();
    await Setup.ask(transport, () => {});

    expect(
      `${name}: Civilization is chosen, on its Enhanced rules, with their fixes beneath and its own set after`,
      [
        gameCards(setups()[0]).map((card) => [
          card.value,
          text(card.closest('label')),
          card.checked,
        ]),
        variants(setups()[0]),
        beneath(setups()[0]),
        // The enhanced rules' own set is Enhanced, not a checkbox of its own; its changes are folded beneath it.
        setups()[0]?.querySelector('[data-rule-set="civ1-enhanced"]') ?? null,
        text(
          setups()[0]?.querySelector('.rule-variant-changes > summary') ?? null
        ),
      ],
      [
        [
          ['civ1-enhanced', 'Civilization', true],
          ['civ2-enhanced', 'Civilization II', false],
        ],
        [
          ['civ1', 'Original rules', false],
          ['civ1-enhanced', 'Enhanced rules', true],
        ],
        [
          [
            'civ1-enhanced:obsolete-builds',
            'civ1-enhanced:ages',
            'civ1-enhanced:research-cost-by-age',
          ],
          ['civ1-unit:obsolescence'],
        ],
        null,
        // One with only some of what is beneath it on counts as on.
        'Changes from the original: 2 of 2 on',
      ]
    );

    // What the player has set before switching: the map, the level, the land, the first seat's civilization and the
    //  second's AI, a change switched off under Enhanced, and a set both rules have switched off.
    const before = setups()[0]!,
      field = <T extends HTMLElement>(selector: string): T =>
        before.querySelector(selector) as T,
      changeTo = (selector: string, value: string): void => {
        const element = field<HTMLSelectElement | HTMLInputElement>(selector);

        element.value = value;
        element.dispatchEvent(new Event('change', { bubbles: true }));
        element.dispatchEvent(new Event('input', { bubbles: true }));
      },
      tick = (id: string): void => {
        const box = field<HTMLInputElement>(`input[data-rule-set="${id}"]`);

        box.checked = !box.checked;
        box.dispatchEvent(new Event('change'));
      };

    changeTo('select[name=map]', 'size:large');
    changeTo('select[name=difficulty]', 'King');
    changeTo('input[name=landCoverage]', '0.55');
    tick('civ1-enhanced:obsolete-builds');
    tick('civ1-unit:obsolescence');
    await settle();

    const seatSelects = (root: Element, name: string) =>
      Array.from(
        root.querySelectorAll<HTMLSelectElement>(`select[name^="${name}"]`)
      );

    changeTo('select[name^="civilization"]', 'Roman');
    await settle();

    // The test page's `focus` does nothing: what is focused is noted instead.
    //  Every element's, the dialogs' too: closing a window focuses the one beneath it, and the radio button has to be
    //  the last thing focused.
    const elementFocus = HTMLElement.prototype.focus,
      ownInputFocus = Object.prototype.hasOwnProperty.call(
        HTMLInputElement.prototype,
        'focus'
      )
        ? HTMLInputElement.prototype.focus
        : null;
    let focused: HTMLElement | null = null;

    HTMLElement.prototype.focus = function (this: HTMLElement) {
      focused = this;
    };

    if (ownInputFocus !== null) {
      HTMLInputElement.prototype.focus = HTMLElement.prototype.focus;
    }

    expect(
      `${name}: the changes are folded until there is a problem about one of them`,
      setups()[0]?.querySelector('.rule-variant-changes')?.hasAttribute('open'),
      false
    );

    log.length = 0;
    pickSet(setups()[0]!, 'civ1');

    for (let index = 0; index < 5; index++) {
      await settle();
    }

    const after = setups()[0]!,
      value = (selector: string): string | undefined =>
        (after.querySelector(selector) as HTMLInputElement | null)?.value;

    expect(
      `${name}: switching to Original keeps the map, the level, the land, the seat's civilization and the set both have switched off, and the keyboard is back on Original rules`,
      [
        value('select[name=map]'),
        value('select[name=difficulty]'),
        value('input[name=landCoverage]'),
        seatSelects(after, 'civilization')[0]?.value,
        (
          after.querySelector(
            'input[data-rule-set="civ1-unit:obsolescence"]'
          ) as HTMLInputElement | null
        )?.checked,
        (focused as HTMLInputElement | null)?.value,
        (focused as HTMLInputElement | null)?.name,
        (focused as HTMLInputElement | null)?.isConnected,
      ],
      [
        'size:large',
        'King',
        '0.55',
        'Roman',
        false,
        'civ1',
        'rule-variant',
        true,
      ]
    );

    HTMLElement.prototype.focus = elementFocus;

    if (ownInputFocus !== null) {
      HTMLInputElement.prototype.focus = ownInputFocus;
    }

    expect(
      `${name}: Original rules is Civ1's original set, on a worker of its own, still under the Civilization card, with only its own set`,
      [
        channels(log).filter((channel) =>
          ['replace', 'choosePluginSet'].includes(channel)
        ),
        worker.chosen,
        setups().length,
        gameCards(setups()[0])
          .filter(({ checked }) => checked)
          .map(({ value }) => value),
        variants(setups()[0]),
        beneath(setups()[0]),
      ],
      [
        ['replace', 'choosePluginSet'],
        'civ1',
        1,
        ['civ1-enhanced'],
        [
          ['civ1', 'Original rules', true],
          ['civ1-enhanced', 'Enhanced rules', false],
        ],
        [[], ['civ1-unit:obsolescence']],
      ]
    );

    pickSet(setups()[0]!, 'civ1-enhanced');

    for (let index = 0; index < 5; index++) {
      await settle();
    }

    expect(
      `${name}: and Enhanced rules back again, the change switched off under Enhanced still off after the look at Original`,
      [
        worker.chosen,
        setupSet(setups()[0]),
        (
          setups()[0]?.querySelector(
            'input[data-rule-set="civ1-enhanced:obsolete-builds"]'
          ) as HTMLInputElement | null
        )?.checked,
      ],
      ['civ1-enhanced', 'civ1-enhanced', false]
    );

    // A change switched and Original picked at once, before the change is answered: the switch waits for it, so the
    //  change goes with the setup for Original, as the player left it.
    let releaseRules = (): void => {};

    worker.holdRules = new Promise<void>((resolve) => {
      releaseRules = resolve;
    });
    log.length = 0;
    tick2(setups()[0]!, 'civ1-enhanced:ages');
    pickSet(setups()[0]!, 'civ1');
    await settle();
    worker.holdRules = null;
    releaseRules();

    for (let index = 0; index < 5; index++) {
      await settle();
    }

    expect(
      `${name}: switching while a change is on its way waits for it, and the change goes with the switch`,
      [
        worker.chosen,
        (
          log.filter(([channel]) => channel === 'ruleSets').pop()?.[1] as {
            choices: { id: string; value: boolean }[];
          } | null
        )?.choices.some(
          // Some of it on, so ticking it switches it all on.
          ({ id, value }) => id === 'civ1-enhanced:ages' && value === true
        ),
      ],
      ['civ1', true]
    );

    pickSet(setups()[0]!, 'civ1-enhanced');

    for (let index = 0; index < 5; index++) {
      await settle();
    }

    // A rule ticked while a switch waits on the other game's worker: held, and nothing is asked of the worker; nor after
    //  a change answered meanwhile is drawn again.
    let releaseSwitch = (): void => {};

    worker.hold = new Promise<void>((resolve) => {
      releaseSwitch = resolve;
    });
    worker.holdRules = new Promise<void>((resolve) => {
      releaseRules = resolve;
    });
    tick2(setups()[0]!, 'civ1-enhanced:obsolete-builds');
    pickSet(setups()[0]!, 'civ1');
    worker.holdRules = null;
    releaseRules();

    for (let index = 0; index < 5; index++) {
      await settle();
    }

    const waiting = setups()[0]!,
      box = waiting.querySelector(
        'input[data-rule-set="civ1-enhanced:obsolete-builds"]'
      ) as HTMLInputElement;

    log.length = 0;
    tick2(waiting, 'civ1-enhanced:obsolete-builds');
    await settle();

    expect(
      `${name}: while a switch waits, the rules are held, drawn again held, and a tick reaches no worker`,
      [box.disabled, channels(log).filter((channel) => channel === 'ruleSets')],
      [true, []]
    );

    worker.hold = null;
    releaseSwitch();

    for (let index = 0; index < 5; index++) {
      await settle();
    }

    pickSet(setups()[0]!, 'civ1-enhanced');

    for (let index = 0; index < 5; index++) {
      await settle();
    }

    // Closed while the switch waits, on the rule sets or on the other game: nothing opens in its place.
    for (const waitOn of ['rules', 'game'] as const) {
      let release = (): void => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });

      if (waitOn === 'rules') {
        worker.holdRules = held;
        tick2(setups()[0]!, 'civ1-enhanced:obsolete-builds');
      } else {
        worker.hold = held;
      }

      log.length = 0;
      pickSet(setups()[0]!, 'civ1');
      await settle();
      (
        setups()[0]!.querySelector('header .close') as HTMLButtonElement
      ).click();
      worker.holdRules = null;
      worker.hold = null;
      release();

      for (let index = 0; index < 10; index++) {
        await settle();
      }

      expect(
        `${name}: closed while the switch waits on the ${
          waitOn === 'rules' ? 'rule sets' : 'other game'
        }, no setup opens in its place`,
        setups().length,
        0
      );

      closeAll();
      await Setup.ask(transport, () => {}, { pluginSet: 'civ1-enhanced' });
      await settle();
    }

    // A change that conflicts with another: the fold opens on it.
    worker.conflict = 'civ1-enhanced:obsolete-builds';
    tick2(setups()[0]!, 'civ1-unit:obsolescence');

    for (let index = 0; index < 5; index++) {
      await settle();
    }

    expect(
      `${name}: a problem about a folded change opens the fold`,
      setups()[0]?.querySelector('.rule-variant-changes')?.hasAttribute('open'),
      true
    );

    worker.conflict = null;

    closeAll();
  }

  // New Game offers each game once (#1248, the first part of #1247): a set that is another's original rules is
  //  offered beneath that game in the setup, and not as a game of its own, while a save of it still names it.
  {
    const choices = gameChoices({
      sets: [
        { id: 'civ1', tileset: null, original: null },
        { id: 'civ1-enhanced', tileset: null, original: 'civ1' },
        { id: 'civ2', tileset: 'iso-pixelart', original: null },
        { id: 'civ2-enhanced', tileset: 'iso-pixelart', original: 'civ2' },
      ],
      default: 'civ1-enhanced',
      chosen: 'civ2',
    });

    expect(
      'New Game offers Civilization and Civilization II by their enhanced rules, and every set is still there to load',
      [
        choices.games.map(({ id }) => id),
        choices.sets.map(({ id }) => id),
        choices.chosen,
      ],
      [
        ['civ1-enhanced', 'civ2-enhanced'],
        ['civ1', 'civ1-enhanced', 'civ2', 'civ2-enhanced'],
        'civ2',
      ]
    );
    expect(
      "with Civ2's original rules chosen last, New Game starts on Civilization II, and the setup on its Original rules",
      [
        preselectedGame(choices),
        preselectedGame(choices, undefined, choices.sets),
        preselectedGame(choices, 'civ1'),
      ],
      ['civ2-enhanced', 'civ2', 'civ1-enhanced']
    );
  }

  // Choosing another game in the setup: the seats go with it; a game that can't be set up leaves the setup for the one
  //  it was; and with nothing to be set up at all, the player is told.
  {
    const { log, transport, worker } = fakeWorkers(),
      setups = () =>
        openDialogs().filter((dialog) =>
          dialog.classList.contains('game-setup-window')
        ),
      switchTo = async (pluginSet: string): Promise<void> => {
        pickSet(setups()[0]!, pluginSet);

        for (let index = 0; index < 5; index++) {
          await settle();
        }
      },
      told = (): string[] =>
        openDialogs()
          .filter((dialog) => dialog.classList.contains('notificationWindow'))
          .map(
            (dialog) =>
              `${text(dialog.querySelector('header')).replace(
                /Close$/,
                ''
              )} / ${text(dialog.querySelector('p'))}`
          );

    closeAll();
    await GameSetupForm.ask(transport, () => {});

    // Civ1's own levels: Chieftain is still the easiest.
    const difficulty = setups()[0]!.querySelector(
      'select[name=difficulty]'
    ) as HTMLSelectElement;

    difficulty.value = 'Chieftain';
    difficulty.dispatchEvent(new Event('change'));

    expect(
      "modern: under Civ1's rules Chieftain is the easiest",
      text(setups()[0]!.querySelector('.ui-field-hint')),
      'The easiest level, for learning the game.'
    );

    const name = setups()[0]!.querySelector(
      'input[name="name"]'
    ) as HTMLInputElement;

    name.value = 'Dom';
    name.dispatchEvent(new Event('input', { bubbles: true }));

    await switchTo('civ2-enhanced');

    expect(
      'switching to Civ2 keeps the seats: the name typed is still there',
      [
        setups().length,
        setupSet(setups()[0]),
        (
          setups()[0]?.querySelector(
            'input[name="name"]'
          ) as HTMLInputElement | null
        )?.value,
      ],
      [1, 'civ2-enhanced', 'Dom']
    );

    // Back, then Civ2 again with the worker refusing it.
    await switchTo('civ1-enhanced');
    worker.refuse = 'civ2-enhanced';
    log.length = 0;

    await switchTo('civ2-enhanced');

    expect(
      "a game the worker can't load leaves the setup for the game it was, the worker put back to it",
      [
        setups().length,
        setupSet(setups()[0]),
        channels(log).filter((channel) =>
          ['replace', 'choosePluginSet'].includes(channel)
        ),
        told(),
      ],
      [1, 'civ1-enhanced', ['replace', 'choosePluginSet'], []]
    );

    // A second change, and Start, while a switch is on its way: neither goes anywhere.
    worker.refuse = null;

    let release = (): void => {};

    worker.hold = new Promise<void>((resolve) => {
      release = resolve;
    });

    const before = setups()[0]!,
      civ2 = pickSet(before, 'civ2-enhanced');

    await settle();

    const held = [
      civ2.disabled,
      (before.querySelector('.start') as HTMLButtonElement).disabled,
      (before.querySelector('select[name=difficulty]') as HTMLSelectElement)
        .disabled,
    ];

    // Back to the game it is, and to Civ2 again: with two games, the second switch a held setup would otherwise start.
    pickSet(before, 'civ1-enhanced');
    pickSet(before, 'civ2-enhanced');
    (before.querySelector('.start') as HTMLButtonElement).click();
    before.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' })
    );
    release();

    for (let index = 0; index < 10; index++) {
      await settle();
    }

    expect(
      'while a switch is on its way the setup is held, and a second change or a start does nothing: one setup, for the game shown, and the worker on it',
      [
        held,
        setups().length,
        setupSet(setups()[0]),
        worker.chosen,
        channels(log).filter((channel) =>
          ['setOptions', 'start'].includes(channel)
        ),
      ],
      [[true, true, true], 1, 'civ2-enhanced', 'civ2-enhanced', []]
    );

    worker.broken = true;

    await switchTo('civ1-enhanced');

    expect(
      'and with nothing to be set up at all, the setup closes and the player is told why, in a window',
      [setups().length, told()],
      [
        0,
        ['Couldn’t set up the game / That game couldn’t be set up: no worker'],
      ]
    );

    closeAll();
  }

  // What a switch carries (#1248): the player's grid between games played on any, never a grid of a game's own, and
  //  never a size typed in onto a game with a grid of its own.
  {
    const data = (worldSizes?: unknown) =>
        ({
          aiClients: ['SimpleAIClient'],
          civilizations: [{ name: 'Roman', leaders: ['JuliusCaesar'] }],
          difficulties: [],
          existing: {},
          ...(worldSizes === undefined ? {} : { worldSizes }),
        } as any),
      civ1 = new GameSetup(data(), {
        topologyId: 'staggered-iso',
        map: 'size:large',
      }),
      civ2 = new GameSetup(data(civ2WorldSizes), {
        topologyId: 'square',
        map: 'custom',
        width: 30,
        height: 30,
      });

    expect(
      "the player's grid and size are carried to a game on any grid; a game with a grid of its own keeps it, and a size typed in isn't carried to it",
      [
        [civ1.topologyId, civ1.map()],
        [civ2.topologyId, civ2.map()],
        'topologyId' in civ2.carried(),
        civ1.carried().topologyId,
      ],
      [
        ['staggered-iso', 'size:large'],
        ['staggered-iso', 'size:normal'],
        false,
        'staggered-iso',
      ]
    );

    // A size typed in on Civ2's grid isn't carried out of it either: its shape is that grid's.
    const civ2Custom = new GameSetup(data(civ2WorldSizes));

    civ2Custom.setCustomSize(40, 100);

    const fromCiv2 = new GameSetup(data(), civ2Custom.carried());

    expect(
      "a size typed in on Civ2's own grid isn't carried to Civilization: it opens on its own default map",
      [
        'map' in civ2Custom.carried(),
        fromCiv2.map(),
        [fromCiv2.width, fromCiv2.height],
      ],
      [false, 'size:normal', [80, 50]]
    );

    // Earth: carried to the other game's Earth nearest in area, on that Earth's grid, or Civilization's on the grid
    //  carried where it's on that grid (square or hex, #1555), else on square.
    const civ1Huge = new GameSetup(data(), { earth: true });

    civ1Huge.chooseMap('earth:huge');

    const civ2Earth = new GameSetup(data(civ2WorldSizes), civ1Huge.carried()),
      civ1Earth = new GameSetup(data(), {
        earth: true,
        topologyId: 'hex-odd-r',
        map: 'earth:small',
        width: 40,
        height: 50,
      }),
      civ1IsoEarth = new GameSetup(data(), {
        earth: true,
        topologyId: 'staggered-iso',
        map: 'earth:small',
        width: 40,
        height: 50,
      });

    expect(
      "Civilization's Earth at Huge is Civ2's Earth at Large, the nearest; Earth with a hex grid carried is Civilization's Earth on the hex grid, at the same size by name; with an isometric grid carried, on the square grid, at the nearest it has",
      [
        [civ1Huge.map(), civ2Earth.map(), civ2Earth.topologyId],
        [civ1Earth.map(), civ1Earth.topologyId],
        [civ1IsoEarth.map(), civ1IsoEarth.topologyId],
      ],
      [
        ['earth:huge', 'earth:large', 'staggered-iso'],
        ['earth:small', 'hex-odd-r'],
        ['earth:normal', 'square'],
      ]
    );

    // Civilization's Earth moves between the grids it's on at the same size (#1555), keeps its grid free to choose,
    //  and is left for a world of the same size on a grid it isn't on.
    const moving = new GameSetup(data(), { earth: true });

    moving.chooseGrid('hex-odd-r');

    const onHex = [
      moving.earth,
      moving.topologyId,
      moving.map(),
      moving.width,
      moving.height,
      moving.earthHoldsGrid(),
      moving.maps().filter(({ group }) => group === 'earth').length,
    ];

    moving.chooseMap('earth:tiny');
    moving.chooseGrid('square');

    const backOnSquare = [
      moving.earth,
      moving.topologyId,
      moving.map(),
      moving.width,
      moving.height,
    ];

    moving.chooseGrid('staggered-iso');

    expect(
      "Civilization's Earth on hex at the same size, back on square at the nearest it has, and left on the isometric grid",
      [
        onHex,
        backOnSquare,
        [moving.earth, moving.topologyId, moving.map()],
        new GameSetup(data(civ2WorldSizes), { earth: true }).earthHoldsGrid(),
      ],
      [
        [true, 'hex-odd-r', 'earth:normal', 80, 52, false, 5],
        [true, 'square', 'earth:normal', 80, 50],
        [false, 'staggered-iso', 'size:normal'],
        true,
      ]
    );

    // There and back, each setup opened with what the one before carried (`...preset`, as the forms open them): the size
    //  by name and the rules switched come back, and Civilization is back on the grid the player chose for it: Civ2's
    //  own grid isn't carried, and the player's choice passes through Civ2's setup untouched.
    const startPreset = {
        topologyId: 'hex-odd-r' as const,
        map: 'size:large',
        ruleSetChoices: [{ id: 'civ1-enhanced:ages', value: true }],
      },
      start = new GameSetup(data(), startPreset),
      therePreset = { ...startPreset, ...start.carried(startPreset) },
      there = new GameSetup(data(civ2WorldSizes), therePreset),
      backPreset = { ...therePreset, ...there.carried(therePreset) },
      back = new GameSetup(data(), backPreset);

    expect(
      "Civilization to Civ2 and back: the size by name and the rules switched come back, and Civilization is on the player's grid again, not Civ2's",
      [
        [start.topologyId, start.map()],
        [there.topologyId, there.map()],
        [back.topologyId, back.map()],
        backPreset.ruleSetChoices,
      ],
      [
        ['hex-odd-r', 'size:large'],
        ['staggered-iso', 'size:large'],
        ['hex-odd-r', 'size:large'],
        [{ id: 'civ1-enhanced:ages', value: true }],
      ]
    );
  }

  // What a switch carries with each game's setup data as the page sends it (#1249): Civ2 can be played on any grid its
  //  art is for, but opens on its own unless the player picked another for it.
  {
    const originals = { 'civ1-enhanced': 'civ1', 'civ2-enhanced': 'civ2' },
      games = ['civ1-enhanced', 'civ2-enhanced'],
      data = (id: string) =>
        ({
          aiClients: ['SimpleAIClient'],
          civilizations: [{ name: 'Roman', leaders: ['JuliusCaesar'] }],
          difficulties: [],
          existing: {},
          ...(id.startsWith('civ2') ? { worldSizes: civ2WorldSizes } : {}),
          game: {
            id,
            games,
            originals,
            grid: id.startsWith('civ2') ? 'staggered-iso' : null,
            grids: id.startsWith('civ2')
              ? ['staggered-iso', 'square', 'hex-odd-r']
              : null,
          },
        } as any),
      open = (id: string, preset: any = {}) => new GameSetup(data(id), preset),
      // The next setup opened with what the one before carried, as the forms open them.
      next = (from: GameSetup, id: string, preset: any = {}) => {
        const carried = { ...preset, ...from.carried(preset) };

        return { setup: open(id, carried), preset: carried };
      };

    const civ1 = open('civ1-enhanced'),
      toCiv2 = next(civ1, 'civ2-enhanced'),
      civ2 = open('civ2-enhanced'),
      fromCiv2 = next(civ2, 'civ1-enhanced');

    expect(
      "Civilization's square grid, never picked, isn't carried to Civ2, which opens on its own; nor is Civ2's own carried to Civilization",
      [
        [toCiv2.setup.topologyId, toCiv2.setup.map()],
        [fromCiv2.setup.topologyId, fromCiv2.setup.map()],
      ],
      [
        ['staggered-iso', 'size:normal'],
        ['square', 'size:normal'],
      ]
    );

    const civ2Square = open('civ2-enhanced');

    civ2Square.chooseGrid('square');
    civ2Square.chooseMap('size:large');

    const squareToCiv1 = next(civ2Square, 'civ1-enhanced'),
      squareToOriginal = next(civ2Square, 'civ2');

    expect(
      "Civ2 put on the square grid carries it to Civilization, and to Civ2's own original rules, the size by name with it",
      [
        [squareToCiv1.setup.topologyId, squareToCiv1.setup.map()],
        [squareToOriginal.setup.topologyId, squareToOriginal.setup.map()],
      ],
      [
        ['square', 'size:large'],
        ['square', 'size:large'],
      ]
    );

    const civ1Hex = open('civ1-enhanced');

    civ1Hex.chooseGrid('hex-odd-r');

    const there = next(civ1Hex, 'civ2-enhanced'),
      back = next(there.setup, 'civ1-enhanced', there.preset);

    expect(
      "Civilization on hex to Civ2 and back: Civ2 opens on its own grid, and Civilization is on the player's hex grid again",
      [there.setup.topologyId, back.setup.topologyId],
      ['staggered-iso', 'hex-odd-r']
    );

    const civ2Custom = open('civ2-enhanced');

    civ2Custom.setCustomSize(40, 100);

    expect(
      "a size typed in on Civ2's own grid isn't carried, and Civilization opens on its own default map",
      [
        'map' in civ2Custom.carried(),
        next(civ2Custom, 'civ1-enhanced').setup.map(),
      ],
      [false, 'size:normal']
    );
  }

  // What's picked about the world goes with the setup to the same game's other rules, and through a game with nothing to
  //  pick and back.
  {
    const setup = (choices: object[], preset: any = {}) =>
        new GameSetup(
          {
            aiClients: ['SimpleAIClient'],
            civilizations: [],
            difficulties: [],
            existing: { seas: 1 },
            worldSizes: { ...civ2WorldSizes, choices },
          } as any,
          preset
        ),
      first = setup(madeUpChoices);

    first.pickWorldChoice('wind', 'wild');

    const other = setup(madeUpChoices, first.carried()),
      without = setup([], first.carried()),
      back = setup(madeUpChoices, without.carried(first.carried()));

    back.pickWorldChoice('wind', 'random');

    const random = setup(madeUpChoices, back.carried(first.carried()));

    expect(
      'what is picked about the world is random at first, whatever the worker still has, is carried to another setup and through one with none to pick, and is random again once put back',
      [
        setup(madeUpChoices).worldChoicesPicked,
        other.worldChoicesPicked,
        without.worldChoicesPicked,
        setup(madeUpChoices, without.carried(first.carried()))
          .worldChoicesPicked,
        random.worldChoicesPicked,
      ],
      [{}, { wind: 'wild' }, {}, { wind: 'wild' }, {}]
    );
  }

  // Civ2's rules' own sizes in the setup (#1175): what a size typed in may be, and how many civilizations it has room for.
  {
    const civilizations = [
        'Babylonian',
        'Roman',
        'Zulu',
        'Greek',
        'Egyptian',
        'Indian',
        'Chinese',
        'Mongol',
        'Aztec',
      ].map((name) => ({ name, leaders: [`${name}Leader`] })),
      setup = new GameSetup({
        aiClients: ['SimpleAIClient'],
        civilizations,
        difficulties: [],
        existing: {},
        worldSizes: civ2WorldSizes,
      } as any);

    expect(
      'a setup for rules with their own sizes is on their grid, at Normal, with their 7 civilizations of the 9 there are, and offers their own Earth',
      [
        setup.fixedGrid(),
        setup.topologyId,
        setup.size?.key,
        [setup.width, setup.height],
        setup.seats.length,
        setup.maxSeats(),
        setup.maps().map(({ value }) => value),
      ],
      [
        'staggered-iso',
        'staggered-iso',
        'normal',
        [50, 80],
        7,
        7,
        [
          'size:small',
          'size:normal',
          'size:large',
          'earth:small',
          'earth:normal',
          'earth:large',
        ],
      ]
    );

    // Civ2 with its art on each grid (#1249): on its own grid at first, and on the square grid with Civilization's
    //  sizes, as many civilizations as Civ2 has room for, Civ2's Earth on its own grid, and sizes typed in held only to
    //  the page's own bounds.
    {
      const anyGrid = new GameSetup({
        aiClients: ['SimpleAIClient'],
        civilizations,
        difficulties: [],
        existing: {},
        worldSizes: civ2WorldSizes,
        game: {
          id: 'civ2-enhanced',
          games: ['civ1-enhanced', 'civ2-enhanced'],
          originals: { 'civ2-enhanced': 'civ2' },
          grid: 'staggered-iso',
          grids: ['staggered-iso', 'square', 'hex-odd-r'],
        },
      } as any);

      const onIso = [anyGrid.fixedGrid(), anyGrid.topologyId, anyGrid.map()];

      anyGrid.chooseGrid('square');
      anyGrid.chooseMap('size:huge');

      expect(
        "Civ2 on any grid its art is for: its own first, then Civilization's huge square world with room for Civ2's 7",
        [
          onIso,
          [anyGrid.topologyId, anyGrid.width, anyGrid.height],
          anyGrid.maxSeats(),
          anyGrid.minSeats(),
          anyGrid.problem('30', '30'),
        ],
        [
          [null, 'staggered-iso', 'size:normal'],
          ['square', 128, 80],
          7,
          3,
          null,
        ]
      );

      anyGrid.chooseGrid('staggered-iso');

      expect(
        "back on Civ2's own grid from Huge, which it hasn't, the nearest of its own in area, not a world never typed",
        [anyGrid.map(), anyGrid.width, anyGrid.height],
        ['size:large', 75, 120]
      );

      const noIsometric = new GameSetup({
        aiClients: ['SimpleAIClient'],
        civilizations,
        difficulties: [],
        existing: {},
        worldSizes: civ2WorldSizes,
        game: {
          id: 'civ2-enhanced',
          games: ['civ1-enhanced', 'civ2-enhanced'],
          originals: { 'civ2-enhanced': 'civ2' },
          grid: 'square',
          grids: ['square', 'hex-odd-r'],
        },
      } as any);

      expect(
        "with no isometric art, Civ2 starts on square, at Civilization's Normal, and offers no Earth, whose grid is isometric",
        [
          noIsometric.topologyId,
          noIsometric.map(),
          noIsometric.earthSizes().length,
        ],
        ['square', 'size:normal', 0]
      );

      anyGrid.chooseMap('earth:normal');

      expect(
        "and its Earth is Civ2's, on Civ2's own grid",
        [anyGrid.topologyId, anyGrid.width, anyGrid.height],
        ['staggered-iso', 50, 80]
      );
    }

    expect(
      "a size typed in is held to the rules' bounds: 20 to 250 each way, 1,000 to 10,000 squares, an even height",
      [
        setup.problem('19', '80'),
        setup.problem('251', '80'),
        setup.problem('50', '18'),
        setup.problem('50', '252'),
        setup.problem('30', '30'),
        setup.problem('100', '102'),
        setup.problem('50', '81'),
        setup.problem('20', '50'),
        setup.problem('100', '100'),
      ],
      [
        {
          field: 'width',
          message: 'CustomizeWorld.width-range',
          data: { min: 20, max: 250 },
        },
        {
          field: 'width',
          message: 'CustomizeWorld.width-range',
          data: { min: 20, max: 250 },
        },
        {
          field: 'height',
          message: 'CustomizeWorld.height-range',
          data: { min: 20, max: 250 },
        },
        {
          field: 'height',
          message: 'CustomizeWorld.height-range',
          data: { min: 20, max: 250 },
        },
        {
          field: 'width',
          message: 'CustomizeWorld.area-range',
          data: { min: 1000, max: 10000 },
        },
        {
          field: 'width',
          message: 'CustomizeWorld.area-range',
          data: { min: 1000, max: 10000 },
        },
        { field: 'height', message: 'CustomizeWorld.even-height' },
        null,
        null,
      ]
    );

    expect(
      'and says so in words',
      [
        i18next.t('CustomizeWorld.width-range', { min: 20, max: 250 }),
        i18next.t('CustomizeWorld.area-range', { min: 1000, max: 10000 }),
      ],
      ['From 20 to 250 tiles across.', 'From 1,000 to 10,000 tiles in all.']
    );

    setup.setCustomSize(100, 60);

    expect(
      'a size typed in has room for the 7 civilizations the rules allow, not all 9',
      [setup.size, setup.maxSeats(), setup.seats.length],
      [null, 7, 7]
    );

    while (setup.canRemoveSeat()) {
      setup.removeSeat(setup.seats.length - 1);
    }

    expect(
      'and no fewer seats than the 3 civilizations the rules need at least',
      [setup.seats.length, setup.minSeats()],
      [3, 3]
    );

    expect(
      'a size chosen is one of the rules’ own, by its key',
      (setup.chooseMap('size:small'),
      [setup.size?.key, setup.width, setup.height]),
      ['small', 40, 50]
    );
  }

  // The level and the land are the setup's, with no window to read them from (#2181), and go with it to another game.
  {
    const remembered = globalThis.localStorage.getItem('civ.difficulty');

    globalThis.localStorage.setItem('civ.difficulty', 'Prince');

    const answers = (existing: object, levels: string[]): any => ({
        aiClients: ['SimpleAIClient'],
        civilizations: [{ name: 'Roman', leaders: ['Caesar'] }],
        difficulties: levels.map((name, level) => ({ level, name })),
        existing,
      }),
      levels = ['Chieftain', 'Prince', 'King'],
      setup = new GameSetup(answers({ landSize: 0.3 }, levels), {
        land: { landCoverage: '0.5' } as any,
      }),
      opened = [setup.difficulty, { ...setup.land }];

    setup.difficulty = 'King';
    setup.land.maxIterations = '15';

    const there = new GameSetup(answers({}, levels), setup.carried());

    setup.land.landSize = '0.9';

    expect(
      'the land is what was carried, else what was set before, else the usual, and the level the one kept for next time; both go to another setup, which a later change here does not reach',
      [opened, there.difficulty, there.land],
      [
        [
          'Prince',
          { landCoverage: '0.5', landSize: '0.3', maxIterations: '20' },
        ],
        'King',
        { landCoverage: '0.5', landSize: '0.3', maxIterations: '15' },
      ]
    );
    expect(
      "a level this game doesn't have is left for its own, and a game with none has none",
      [
        new GameSetup(answers({}, ['Chieftain', 'Prince']), setup.carried())
          .difficulty,
        new GameSetup(answers({}, []), setup.carried()).difficulty,
      ],
      ['Prince', '']
    );

    const startable = setup.canStart();

    setup.switching = true;

    const held = setup.canStart();

    setup.switching = false;
    setup.ruleSetProblems = [{ blocking: true } as any];

    expect(
      'Start is held while the setup switches games, and while its rule sets have a problem that blocks',
      [startable, held, setup.canStart()],
      [true, false, false]
    );

    // A start waits for the rule set switched a moment ago: a second one is held meanwhile.
    let answer = (): void => {};

    setup.ruleSetProblems = [];

    const change = setup.changeRuleSet(
        {
          request: () =>
            new Promise((resolve) => {
              answer = () => resolve({ choices: [], sets: [] });
            }),
        } as unknown as Transport,
        { id: 'fixture', value: true }
      ),
      starting = setup.start({} as Transport),
      waiting = setup.canStart();

    // Called off, for nothing to be sent.
    setup.cancelStart();
    await Promise.resolve();
    answer();
    await change;

    expect(
      'Start is held while a start waits, and not once it has been called off',
      [waiting, await starting, setup.canStart()],
      [false, false, true]
    );

    // The switch itself takes one at a time, whatever its window's controls let through.
    const shown: string[] = [],
      closed: string[] = [],
      fake = (name: string) => ({
        close: () => void closed.push(name),
        element: () => document.createElement('div') as unknown as HTMLElement,
      }),
      switching = new GameSetup({
        ...answers({}, levels),
        game: {
          addOns: [],
          games: ['one', 'two', 'three'],
          grid: null,
          id: 'one',
          originals: {},
        },
      }),
      switchTo = setupSwitch(
        fake('one'),
        switching,
        async ({ pluginSet }) => {
          shown.push(pluginSet);

          return fake(pluginSet);
        },
        {}
      );

    switchTo('two', 'rule-game');
    switchTo('three', 'rule-game');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(
      'a second switch while one is on its way does nothing: the first opens, and takes the place of the one before',
      [shown, closed],
      [['two'], ['one']]
    );

    if (remembered === null) {
      globalThis.localStorage.removeItem('civ.difficulty');
    } else {
      globalThis.localStorage.setItem('civ.difficulty', remembered);
    }
  }

  // Another game's seats, fewer than the rules here need (#1175): computer seats are added up to their fewest.
  {
    const setup = new GameSetup(
      {
        aiClients: ['SimpleAIClient'],
        civilizations: ['Roman', 'Greek', 'Zulu', 'Aztec'].map((name) => ({
          name,
          leaders: [`${name}Leader`],
        })),
        difficulties: [],
        existing: {},
        worldSizes: civ2WorldSizes,
      } as any,
      { seats: [{ kind: 'human', name: 'Dom' }] }
    );

    expect(
      "one carried seat, where the rules need three, gains two computer seats, and Civ1's rules still allow one",
      [
        setup.seats.map(({ kind, name }) => `${kind}:${name}`),
        new GameSetup(
          {
            aiClients: ['SimpleAIClient'],
            civilizations: [{ name: 'Roman', leaders: ['JuliusCaesar'] }],
            difficulties: [],
            existing: {},
          } as any,
          { seats: [{ kind: 'human', name: 'Dom' }] }
        ).minSeats(),
      ],
      [['human:Dom', 'computer:', 'computer:'], 1]
    );
  }

  // Civ2's Earth in the setup (#1176): on its own grid, in its sizes; and none from rules whose sizes have no Earth.
  {
    const data = (worldSizes: unknown) =>
        ({
          aiClients: ['SimpleAIClient'],
          civilizations: [{ name: 'Roman', leaders: ['JuliusCaesar'] }],
          difficulties: [],
          existing: {},
          worldSizes,
        } as any),
      setup = new GameSetup(data(civ2WorldSizes), { earth: true });

    expect(
      'a setup opened on Earth for rules with their own Earth is on it, on their grid',
      [setup.earth, setup.topologyId, setup.map(), setup.width, setup.height],
      [true, 'staggered-iso', 'earth:normal', 50, 80]
    );

    setup.chooseMap('earth:large');

    expect(
      'choosing another of their Earth sizes stays on their grid, and is still Earth',
      [setup.earth, setup.topologyId, setup.width, setup.height],
      [true, 'staggered-iso', 75, 120]
    );

    setup.chooseMap('size:small');

    expect(
      'and one of their sizes is not Earth',
      [setup.earth, setup.topologyId, setup.map()],
      [false, 'staggered-iso', 'size:small']
    );

    const noEarth = new GameSetup(
      data({
        ...civ2WorldSizes,
        sizes: civ2WorldSizes.sizes.map((size) => ({ ...size, earth: false })),
      }),
      { earth: true }
    );

    expect(
      'rules whose sizes have no Earth offer none, and a setup asked for Earth opens on their sizes',
      [
        noEarth.earth,
        noEarth.maps().some(({ group }) => group === 'earth'),
        noEarth.map(),
      ],
      [false, false, 'size:normal']
    );
  }

  // Another game's seats where this one has less room: the human's is kept.
  {
    const setup = new GameSetup(
      {
        aiClients: ['SimpleAIClient'],
        civilizations: [
          { name: 'Babylonian', leaders: ['Hammurabi'] },
          { name: 'Roman', leaders: ['JuliusCaesar'] },
          { name: 'Zulu', leaders: ['Shaka'] },
        ],
        difficulties: [],
        existing: {},
      } as any,
      {
        seats: [
          { kind: 'computer', name: '' },
          { kind: 'computer', name: '' },
          { kind: 'computer', name: '' },
          { kind: 'computer', name: '' },
          { kind: 'human', name: 'Dom' },
        ],
      }
    );

    expect(
      "carried seats beyond the new game's room keep the human's, in place of the last that fits",
      setup.seats.map(({ kind, name }) => `${kind}:${name}`),
      ['computer:', 'computer:', 'human:Dom']
    );
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL pluginSetChoice (${failures.length} of ${checks})\n${failures.join(
        '\n'
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS pluginSetChoice (${checks} checks)\n`);
})().catch((error) => {
  process.stderr.write(`FAIL pluginSetChoice: ${error?.stack ?? error}\n`);
  process.exit(1);
});
