// What a plugin adds to the worker client (#1819): a UI package's worker part, found from its own `package.json` as
//  `buildPluginList.js` finds it (`uiPackagesIn`; the generator's own output is #1858's), loaded after the set's worker
//  rules into any game that has what it waits for, hands the client an action of its own and what acts on it, a
//  notice, and a field another player's city shows, without `rules-civ1`, `rules-civ2` or `handleAction.ts` knowing of
//  it. A foreign city's field is as last seen, as its size is. What isn't plain or isn't new is refused: a second call
//  under a name, an action something else already acts on, a field the city already has. A plugin's mistakes fail
//  alone.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
// The default set and its worker rules, as civ.one plays it.
import '../../src/js/plugins';
import {
  FixtureBlessCity,
  FixtureHalo,
  FixtureMissionary,
  FixtureVow,
  HALO_GIVEN,
  NAME,
  blessed,
  faith,
  offers,
  saints,
  vows,
} from './fixtures/uiPackage/worker';
import {
  PluginSetData,
  pluginsFrom,
} from '@civ-clone/ui-worker-client/Plugins';
import {
  actionHandlers,
  handleAction,
} from '@civ-clone/ui-worker-client/Client/handleAction';
import {
  CivilopediaItem,
  Contribution,
  clearContributions,
  answerPluginRequest,
  offersDeals,
  contribute,
  contributedForeignCityChanges,
  contributedForeignCityNarrowing,
  contributedOwnerOnlyUnitKeys,
  contributions,
} from '@civ-clone/ui-worker-client/contributions';
import civilopediaData from '@civ-clone/ui-worker-client/lib/civilopedia';
import {
  CivilopediaEntry,
  yieldClassOf,
} from '@civ-clone/ui-protocol/civilopedia';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import Description from '@civ-clone/core-rule/Description';
import Effect from '@civ-clone/core-rule/Effect';
import Rule from '@civ-clone/core-rule/Rule';
import Yield from '@civ-clone/core-yield/Yield';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { Grassland } from '@civ-clone/civ1-world/Terrains';
import { Greek, Roman } from '@civ-clone/civ1-civilization/Civilizations';
import { join } from 'path';
import ChooseResearch from '@civ-clone/library-science/PlayerActions/ChooseResearch';
import MandatoryPlayerAction from '@civ-clone/core-player/MandatoryPlayerAction';
import PlayerAction from '@civ-clone/core-player/PlayerAction';
import { Revolution } from '@civ-clone/library-government/PlayerActions';
import City from '@civ-clone/core-city/City';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import Notification from '@civ-clone/ui-protocol/Notification';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import UnknownCity from '@civ-clone/ui-worker-client/UnknownObjects/City';
import UnknownUnit from '@civ-clone/ui-worker-client/UnknownObjects/Unit';
import ActionsState from '@civ-clone/ui-worker-client/Client/ActionsState';
import Notifier from '@civ-clone/ui-worker-client/Client/Notifier';
import PlayerPatches from '@civ-clone/ui-worker-client/Client/PlayerPatches';
import { makeDataFilter } from '@civ-clone/ui-worker-client/Client/visibilityFilter';
import { stubView } from './lib/view';
import DataObject from '@civ-clone/core-data-object/DataObject';
import { unknownCityOf } from '@civ-clone/ui-worker-client/Client/standIns';
import foreignForViewer from '@civ-clone/ui-worker-client/Client/foreignForViewer';
import { registerRequests } from '@civ-clone/ui-worker-client/Client/requests';
import { registerPatchEvents } from '@civ-clone/ui-worker-client/Client/events/patchEvents';
import { cityInFull } from '@civ-clone/ui-worker-client/Client/cityInFull';
import World from '@civ-clone/core-world/World';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import registerNotifications from '@civ-clone/ui-worker-client/Client/notifications/registerNotifications';
import { tmpdir } from 'os';
import { workerRules } from '@civ-clone/ui-worker-client/workerRules';

// How many contributions the default set's own add-ons bring: they load before the packages made here.
const setBrings = contributions().filter(
    ({ foreign }) => !('fixtureFaith' in (foreign?.City ?? {}))
  ).length,
  // Those made here.
  added = () => contributions().slice(setBrings);

const { uiPackagesIn } = require('../../tools/lib/uiPackages');

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

  if (a !== e) {
    failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
  }
};

const refusal = (run: () => unknown): string | null => {
  try {
    run();

    return null;
  } catch (e) {
    return (e as Error).message;
  }
};

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      'FAIL workerContributions: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

// Run from the repository, bundled elsewhere: `__dirname` is the bundle's.
const ROOT = process.cwd(),
  FIXTURE = join(ROOT, 'tests/engine/fixtures/uiPackage'),
  installed = (name: string) =>
    existsSync(join(ROOT, 'node_modules', name, 'package.json'));

const run = async (): Promise<void> => {
  // Found from its own `package.json`, as `buildPluginList.js` finds it among the installed packages.

  expect(
    "a UI package's worker part is found from its own package.json",
    uiPackagesIn(
      [FIXTURE, join(ROOT, 'node_modules/@civ-clone/core-city')],
      installed
    ),
    {
      packages: [
        {
          name: NAME,
          when: ['@civ-clone/core-city'],
          entrypoint: join(FIXTURE, 'worker.ts'),
          page: join(FIXTURE, 'page.ts'),
          campaigns: null,
          styles: join(FIXTURE, 'styles.scss'),
          translations: join(FIXTURE, 'translations'),
        },
      ],
      problems: [],
    }
  );

  const scratch = mkdtempSync(join(tmpdir(), 'ui-packages-')),
    packageIn = (name: string, civClone: object, worker = true): string => {
      const directory = join(scratch, name);

      mkdirSync(directory);
      writeFileSync(
        join(directory, 'package.json'),
        JSON.stringify({ name: `@civ-clone/${name}`, 'civ-clone': civClone })
      );

      if (worker) {
        writeFileSync(join(directory, 'worker.js'), '');
      }

      return directory;
    };

  expect(
    'one that would be in no game, waits for what is not installed, or has no worker part is refused, saying why',
    uiPackagesIn(
      [
        packageIn('ui-no-when', { ui: { worker: './worker.js' } }),
        packageIn('ui-missing', {
          when: ['@civ-clone/not-installed'],
          ui: { worker: './worker.js' },
        }),
        packageIn(
          'ui-no-worker',
          { when: ['@civ-clone/core-city'], ui: { worker: './worker.js' } },
          false
        ),
        packageIn('ui-nothing', { when: ['@civ-clone/core-city'], ui: {} }),
        packageIn('ui-bad-path', {
          when: ['@civ-clone/core-city'],
          ui: { page: 3 },
        }),
        packageIn('ui-file-text', {
          when: ['@civ-clone/core-city'],
          ui: { translations: './worker.js' },
        }),
      ],
      installed
    ),
    {
      packages: [],
      problems: [
        '@civ-clone/ui-no-when brings UI parts but has no `civ-clone.when`: it would be in no game',
        "@civ-clone/ui-missing waits for @civ-clone/not-installed, which isn't installed",
        "@civ-clone/ui-no-worker's worker part, ./worker.js, does not exist",
        "@civ-clone/ui-bad-path's page part isn't a path",
        "@civ-clone/ui-file-text's translations, ./worker.js, isn't a directory",
      ],
    }
  );

  expect(
    'one with only a page part is found, with no worker part',
    uiPackagesIn(
      [
        packageIn('ui-page-only', {
          when: ['@civ-clone/core-city'],
          ui: { page: './worker.js' },
        }),
      ],
      installed
    ).packages.map(
      ({
        entrypoint,
        page,
      }: {
        entrypoint: string | null;
        page: string | null;
      }) => [entrypoint, page !== null]
    ),
    [[null, true]]
  );

  // Loaded after the set's worker rules, into a game that has what it waits for.

  const loaded: string[] = [],
    loader = (name: string) => () => {
      loaded.push(name);

      return Promise.resolve();
    },
    data: PluginSetData = {
      loaders: Object.fromEntries(
        [
          'a',
          'b',
          'c',
          'rules',
          'u-b#worker',
          'u-c#worker',
          'u-lib#worker',
        ].map((name) => [name, loader(name)])
      ),
      sets: [
        {
          id: 'set',
          plugins: ['a', 'b'],
          rules: 'rules',
          has: ['lib'],
          manifest: {},
        },
      ],
      addOns: [
        {
          id: 'add-on',
          package: 'c',
          plugins: ['c'],
          has: [],
          sets: ['set'],
          conflictsWith: [],
          manifest: { c: '1.0.0' },
        },
      ],
      also: [],
      ui: [
        { name: 'u-b', when: ['b'], worker: 'u-b#worker' },
        { name: 'u-c', when: ['c'], worker: 'u-c#worker' },
        { name: 'u-lib', when: ['lib', 'a'], worker: 'u-lib#worker' },
        // A page part alone (#1823): nothing for the worker to load.
        { name: 'u-page', when: ['a'] },
      ],
      default: 'set',
      withoutOne: 'set',
    },
    plugins = pluginsFrom(data);

  await plugins.sets[0]!.load();

  expect(
    "a set's games load the worker part of each UI package they have, after the worker rules, a library counting",
    loaded.splice(0),
    ['a', 'b', 'rules', 'u-b#worker', 'u-lib#worker']
  );

  const withAddOn = plugins.compose!('set', ['add-on']);

  await withAddOn.load();

  expect(
    "and one the add-on lets in, with the add-on's own plugins before the rules",
    loaded.splice(0),
    ['a', 'b', 'c', 'rules', 'u-b#worker', 'u-c#worker', 'u-lib#worker']
  );

  expect(
    'the game names every UI package it has for the page, one with a page part alone among them (#1823)',
    [plugins.compose!('set').ui, withAddOn.ui],
    [
      ['u-b', 'u-lib', 'u-page'],
      ['u-b', 'u-c', 'u-lib', 'u-page'],
    ]
  );

  // What it hands the client: an action of its own and what acts on it.

  const handlers = actionHandlers();

  expect(
    "its action is acted on after the shared ones and the set's",
    [
      handlers.findIndex(([action]) => action === FixtureBlessCity),
      handlers.length - 1,
      handlers.length > workerRules().actionHandlers.length + 1,
    ],
    [handlers.length - 1, handlers.length - 1, true]
  );

  // A world and two players, for a city of theirs.
  class Fill extends FillGenerator {}

  const world = await new World(
      new Fill(20, 20, Grassland),
      defaultGame.rules,
      defaultGame.landMasses
    ).build(),
    [us, them] = [new Roman(), new Greek()].map((civilization) => {
      const player = new Player(defaultGame.rules);

      defaultGame.playerWorlds.register(
        new PlayerWorld(player, world, defaultGame.rules)
      );
      player.setCivilization(civilization);

      return player;
    }),
    theirs = new City(them!, world.get(10, 10), 'Theirs', defaultGame.rules),
    playerActions = [new FixtureBlessCity(us!, theirs)],
    ctx = { player: () => ({ actions: () => playerActions }) } as any;

  await handleAction(ctx, { name: 'FixtureBlessCity', id: theirs.id() });
  await handleAction(ctx, { name: 'FixtureBlessCity', id: 'another' });

  expect(
    "the player's own action is acted on by what the plugin brought, and only the one the player has",
    blessed.map((city) => city.name()),
    ['Theirs']
  );

  // A notice.

  const listening: [string, (...args: any[]) => void][] = [],
    notified: Notification[] = [];

  registerNotifications(
    // As the client's engine is, with only what registering asks of it.
    {
      on: (event: string, listener: (...args: any[]) => void) =>
        listening.push([event, listener]),
      off: () => undefined,
    } as any,
    {
      notifier: { notify: (notice: Notification) => notified.push(notice) },
    } as any
  );

  listening
    .filter(([event]) => event === 'fixture:city-blessed')
    .forEach(([, listener]) => listener(theirs));

  expect(
    'its notice is told, after every other',
    [
      notified.map((notice) => [notice.key(), notice.data()]),
      listening.findIndex(([event]) => event === 'fixture:city-blessed'),
    ],
    [[['fixture.blessed', { city: 'Theirs' }]], listening.length - 1]
  );

  // A field another player's city shows, as last seen.

  faith.set(theirs, 3);
  saints.set(theirs, ['Aidan']);

  const standIn = UnknownCity.fromCity(theirs);

  faith.set(theirs, 5);
  saints.get(theirs)!.push('Brigid');

  // The city as the player is sent it: its own entry among the objects that go with it.
  const asSent = (): unknown => {
    const sent = standIn.toPlainObject() as unknown as {
        objects?: {
          [id: string]: { fixtureFaith?: unknown; fixtureSaints?: unknown };
        };
      },
      { fixtureFaith, fixtureSaints } = sent.objects?.[standIn.id()] ?? {};

    return [fixtureFaith, fixtureSaints];
  };

  expect(
    "another player's city shows the plugin's fields as they were when last seen, a list it changes since included",
    asSent(),
    [3, ['Aidan']]
  );

  standIn.update(theirs);

  expect('and as they are once seen again', asSent(), [5, ['Aidan', 'Brigid']]);

  // What only the city's own player is sent: with the city, to them, and not with the city sent in full to another
  //  player, as a Diplomat's investigation opens it.

  offers.set(theirs, 60);

  const inFull = cityInFull(theirs, {
      view: { world: () => theirs.tile().map() } as any,
      dataFilter: () => (object: unknown) => object,
    }),
    asOwned = theirs.toPlainObject();

  expect(
    "a field only the city's own player is sent goes with the city to them, and not with it in full to another",
    [
      (asOwned.objects[theirs.id()] as { fixtureOffer?: unknown }).fixtureOffer,
      'fixtureOffer' in (inFull.objects[theirs.id()] as object),
      (inFull.objects[theirs.id()] as { name?: unknown }).name,
      // Nor what it holds: never read, so never sent.
      Object.values(asOwned.objects).some(
        (object) => (object as { _?: string })._ === 'FixtureOfferItem'
      ),
      Object.values(inFull.objects).some(
        (object) => (object as { _?: string })._ === 'FixtureOfferItem'
      ),
    ],
    [60, false, theirs.name(), true, false]
  );

  // What only a unit's own player is sent (`ownerOnly.Unit`): with the unit, to them, and not with the stand-in another
  //  player is sent by the visibility filter, nor in a city sent in full. Gone afterwards, so the later checks of the
  //  city have no unit of it.

  // From before it's first sent, what's said of `fixtureOdd`, which can't be.
  const saidOfOdd: unknown[] = [],
    logs = console.error;

  console.error = (...args: unknown[]) =>
    String(args[0]).includes("'fixtureOdd'")
      ? saidOfOdd.push(args[0])
      : logs(...args);

  const theirUnit = new FixtureMissionary(
      theirs,
      them!,
      theirs.tile(),
      defaultGame.rules
    ),
    // As a patch sends it: the unit's own entry among the objects that go with it.
    sentTo = (player: Player): object => {
      const sent = sentTo_(player)(theirUnit) as DataObject,
        { objects } = sent.toPlainObject() as unknown as {
          objects: { [id: string]: object };
        };

      return objects[sent.id()]!;
    },
    sentTo_ = (player: Player) =>
      makeDataFilter(() => stubView(() => player), new ActionsState())(),
    forThem = sentTo(them!),
    forUs = sentTo(us!),
    inFullWithUnit = cityInFull(theirs, {
      view: { world: () => theirs.tile().map() } as any,
      dataFilter: () => (object: unknown) => object,
    });

  expect(
    "a unit's data only its own player is sent goes with the unit to them, and not with it to another, nor in a city sent in full",
    [
      (forThem as { fixtureExperience?: unknown }).fixtureExperience,
      'fixtureExperience' in forUs,
      Object.values(inFullWithUnit.objects).some(
        (object) =>
          (object as { _?: string })._ === 'FixtureMissionary' &&
          'fixtureExperience' in (object as object)
      ),
      Object.values(inFullWithUnit.objects).some(
        (object) => (object as { _?: string })._ === 'FixtureMissionary'
      ),
      contributedOwnerOnlyUnitKeys(),
    ],
    [{ xp: 7, next: 10 }, false, false, true, ['fixtureExperience']]
  );

  // Which of a unit's improvements another player sees (`foreign.Unit`, #2060): those the plugin shows, as class names
  //  and nothing else of them, read as the unit is sent; to its own player, all of them, as before.
  defaultGame.unitImprovements.register(
    new FixtureHalo(theirUnit),
    new FixtureVow(theirUnit)
  );

  const improvementsSent = (player: Player) => {
    const sent = sentTo_(player)(theirUnit) as DataObject,
      { objects } = sent.toPlainObject() as unknown as {
        objects: { [id: string]: { [key: string]: unknown } };
      },
      refs = (objects[sent.id()]!.improvements ?? null) as
        | { '#ref': string }[]
        | null;

    return refs === null
      ? null
      : refs.map((ref) => {
          const { id, ...rest } = objects[ref['#ref']]!;

          return [typeof id, rest] as [string, { [key: string]: unknown }];
        });
  };

  expect(
    'another player is sent the improvements a plugin shows of a unit, as class names alone; its own player, all of them',
    [
      improvementsSent(us!),
      (improvementsSent(them!) ?? []).map(([, { _ }]) => _),
    ],
    [
      [
        [
          'string',
          {
            _: 'FixtureHalo',
            __: ['FixtureHalo', 'UnitImprovement', 'DataObject'],
          },
        ],
      ],
      ['FixtureHalo', 'FixtureVow'],
    ]
  );

  // What the plugin says changes them sends the unit's tile again, to another player who knows it, and not to its own.
  {
    const listeners: ((...args: any[]) => void)[] = [],
      tilesSent: unknown[] = [],
      patchEventsFor = (player: Player) =>
        registerPatchEvents(
          {
            on: (event: string, listener: (...args: any[]) => void) =>
              event === HALO_GIVEN && listeners.push(listener),
            off: () => {},
          } as any,
          {
            view: Object.assign(
              stubView(() => player),
              {
                tile: (tile: any) => ({ known: tile.x() }),
              }
            ),
            cities: { entries: () => [], getByTile: () => null },
            units: { getByTile: () => [] },
            players: { entries: () => [] },
            automation: { automatedTurn: () => true },
            cityNews: { of: () => null },
            dataFilter: makeDataFilter(
              () => stubView(() => player),
              new ActionsState()
            ),
            patches: { tile: (tile: unknown) => tilesSent.push(tile) },
          } as any
        );

    patchEventsFor(us!);
    patchEventsFor(them!);
    listeners.forEach((listener) => listener(theirUnit));
    listeners.forEach((listener) => listener('not a unit'));

    expect(
      "a change a plugin names sends the unit's tile again to another player who knows it, once",
      tilesSent,
      [{ known: theirUnit.tile().x() }]
    );
  }

  // What a plugin shows everyone of a unit by key (`foreign.Unit.data`, #2383): read and copied as the unit is sent; one
  //  that can't be said is null, and logged, and the unit still sent; its own player is sent the unit's own data alone.
  {
    const shownFields = (player: Player) => {
      const { fixtureCreed, fixtureOdd } = sentTo(player) as {
        fixtureCreed?: unknown;
        fixtureOdd?: unknown;
      };

      return [fixtureCreed, fixtureOdd];
    };

    const first = shownFields(us!);

    vows.push('poverty');

    const then = shownFields(us!),
      own = shownFields(them!);

    console.error = logs;

    expect(
      "another player is sent what a plugin shows of a unit, as it is each time it's sent, and null for what it can't say; its own player isn't",
      [first, then, own, saidOfOdd.length],
      [
        [{ of: 'FixtureMissionary', vows: ['silence'] }, null],
        [{ of: 'FixtureMissionary', vows: ['silence', 'poverty'] }, null],
        [undefined, undefined],
        // Said once, however often it's sent.
        1,
      ]
    );

    expect(
      'a key every unit has, that isn’t a plain name, that another plugin shows or keeps, or both of its own, or what isn’t a function of the unit, is refused',
      [
        () =>
          contribute('@civ-clone/ui-x', {
            foreign: { Unit: { data: { tile: () => 1 } } },
          }),
        () =>
          contribute('@civ-clone/ui-x', {
            foreign: { Unit: { data: { _creed: () => 1 } } },
          }),
        () =>
          contribute('@civ-clone/ui-x', {
            foreign: { Unit: { data: { fixtureCreed: () => 1 } } },
          }),
        () =>
          contribute('@civ-clone/ui-x', {
            foreign: { Unit: { data: { fixtureExperience: () => 1 } } },
          }),
        () =>
          contribute('@civ-clone/ui-x', {
            ownerOnly: { Unit: ['fixtureCreed'] },
          }),
        () =>
          contribute('@civ-clone/ui-x', {
            foreign: { Unit: { data: { fixtureOwn: () => 1 } } },
            ownerOnly: { Unit: ['fixtureOwn'] },
          }),
        () =>
          contribute('@civ-clone/ui-x', {
            foreign: { Unit: { data: { fixtureNew: 'x' as any } } },
          }),
        () =>
          contribute('@civ-clone/ui-x', {
            foreign: { Unit: { data: [] as any } },
          }),
      ].map(refusal),
      [
        "@civ-clone/ui-x can't show 'tile' on another player's unit: it isn't a plain name, or every unit has it.",
        "@civ-clone/ui-x can't show '_creed' on another player's unit: it isn't a plain name, or every unit has it.",
        "@civ-clone/ui-x can't show 'fixtureCreed' on another player's unit: @civ-clone/ui-test-plugin already shows it, or keeps it from them.",
        "@civ-clone/ui-x can't show 'fixtureExperience' on another player's unit: @civ-clone/ui-test-plugin already shows it, or keeps it from them.",
        "@civ-clone/ui-x can't keep 'fixtureCreed' from another player: @civ-clone/ui-test-plugin shows it.",
        "@civ-clone/ui-x can't both show 'fixtureOwn' on another player's unit and keep it from them.",
        "@civ-clone/ui-x must give 'fixtureNew' of another player's unit with a function of the unit.",
        "@civ-clone/ui-x must give what another player's unit shows by key.",
      ]
    );
  }

  theirUnit.destroy();

  // What something else already acts on, or would be found for first, and a field the city has or another plugin
  //  shows, are refused as the plugin contributes, leaving what there was.

  class FixtureBlessCityAgain extends FixtureBlessCity {}

  const named = (name: string) =>
      Object.defineProperty(class extends FixtureBlessCity {}, 'name', {
        value: name,
      }),
    other = '@civ-clone/ui-other',
    refusals = [
      () =>
        contribute(other, {
          actionHandlers: [[FixtureBlessCity, async () => false]],
        }),
      () =>
        contribute(other, {
          actionHandlers: [[FixtureBlessCityAgain, async () => false]],
        }),
      () =>
        contribute(other, {
          actionHandlers: [
            [named('FixtureBlessCity') as any, async () => false],
          ],
        }),
      () =>
        contribute(other, {
          actionHandlers: [[ChooseResearch, async () => false]],
        }),
      () =>
        contribute(other, {
          actionHandlers: [
            [class FixtureRevolution extends Revolution {}, async () => false],
          ],
        }),
      () =>
        contribute(other, {
          actionHandlers: [
            [class EndTurn extends PlayerAction {}, async () => false],
          ],
        }),
      () =>
        contribute(other, {
          actionHandlers: [['FixtureConvert' as any, async () => false]],
        }),
      () => contribute(other, { foreign: { City: { fixtureFaith: () => 1 } } }),
      () =>
        contribute(other, { foreign: { City: { name: () => 'Elsewhere' } } }),
      () => contribute(other, { foreign: { City: { id: () => 'City-1' } } }),
      () => contribute(other, { foreign: { City: { walled: () => true } } }),
      () => contribute(other, { foreign: { City: { _keys: () => [] } } }),
      () => contribute(other, { foreign: { City: { toString: () => '' } } }),
      () => contribute(other, { ownerOnly: { City: ['name'] } }),
      () => contribute(other, { ownerOnly: { City: ['yields'] } }),
      () => contribute(other, { ownerOnly: { City: ['tilesWorked'] } }),
      () => contribute(other, { ownerOnly: { City: 'fixtureOffer' as any } }),
      () => contribute(other, { ownerOnly: { City: [''] } }),
      () => contribute(other, { ownerOnly: { Unit: ['hitPoints'] } }),
      () => contribute(other, { ownerOnly: { Unit: ['aboard'] } }),
      () => contribute(other, { ownerOnly: { Unit: ['moves'] } }),
      () => contribute(other, { ownerOnly: { Unit: ['improvements'] } }),
      () => contribute(other, { ownerOnly: { Unit: ['actions'] } }),
      () =>
        contribute(other, { ownerOnly: { Unit: 'fixtureExperience' as any } }),
      () => contribute(other, { ownerOnly: { Unit: [''] } }),
      () =>
        contribute(other, {
          foreign: { Unit: { improvements: 'promotions' as any } },
        }),
      () => contribute(other, { foreign: { Unit: null as any } }),
      () => contribute(other, { foreign: { Unit: { changedBy: 'x' as any } } }),
      () => contribute(other, { foreign: { Unit: { changedBy: [''] } } }),
      () =>
        contribute(other, {
          foreign: {
            City: { fixtureNew: { read: () => 1, changedBy: ['x'] as any } },
          },
        }),
    ].map(refusal);

  expect(
    "an action a plugin, the client or the set's rules act on, a subclass or namesake of one, one acted on by name, what isn't an action, and a field the city has, a data object's, an object's or another plugin's, keeping from another player what every city or unit has, or what isn't a list of names, and showing a unit's improvements by what isn't a function, or after what isn't a list of events, are refused",
    refusals,
    [
      "@civ-clone/ui-other can't act on FixtureBlessCity: something else already does.",
      "@civ-clone/ui-other can't act on FixtureBlessCityAgain: something else already does.",
      "@civ-clone/ui-other can't act on FixtureBlessCity: something else already does.",
      "@civ-clone/ui-other can't act on ChooseResearch: something else already does.",
      "@civ-clone/ui-other can't act on FixtureRevolution: something else already does.",
      "@civ-clone/ui-other can't act on EndTurn: something else already does.",
      "@civ-clone/ui-other can only act on a player's action: FixtureConvert isn't one.",
      "@civ-clone/ui-other can't show 'fixtureFaith' on another player's city: @civ-clone/ui-test-plugin already does.",
      "@civ-clone/ui-other can't show 'name' on another player's city: the city already has it.",
      "@civ-clone/ui-other can't show 'id' on another player's city: the city already has it.",
      "@civ-clone/ui-other can't show 'walled' on another player's city: the city already has it.",
      "@civ-clone/ui-other can't show '_keys' on another player's city: the city already has it.",
      "@civ-clone/ui-other can't show 'toString' on another player's city: the city already has it.",
      "@civ-clone/ui-other can't keep 'name' from another player: every city has it.",
      "@civ-clone/ui-other can't keep 'yields' from another player: every city has it.",
      "@civ-clone/ui-other can't keep 'tilesWorked' from another player: every city has it.",
      "@civ-clone/ui-other must name what only a city's own player is sent of it.",
      "@civ-clone/ui-other must name what only a city's own player is sent of it.",
      "@civ-clone/ui-other can't keep 'hitPoints' from another player: every unit has it.",
      "@civ-clone/ui-other can't keep 'aboard' from another player: every unit has it.",
      "@civ-clone/ui-other can't keep 'moves' from another player: every unit has it.",
      "@civ-clone/ui-other can't keep 'improvements' from another player: every unit has it.",
      "@civ-clone/ui-other can't keep 'actions' from another player: every unit has it.",
      "@civ-clone/ui-other must name what only a unit's own player is sent of it.",
      "@civ-clone/ui-other must name what only a unit's own player is sent of it.",
      "@civ-clone/ui-other must say which of another player's unit's improvements are shown with a function of each.",
      "@civ-clone/ui-other must say which of another player's unit's improvements are shown with a function of each.",
      '@civ-clone/ui-other must name the events that change what another player sees of a unit.',
      '@civ-clone/ui-other must name the events that change what another player sees of a unit.',
      "@civ-clone/ui-other must give what changes 'fixtureNew' of another player's city as events, each with which cities it changes.",
    ]
  );

  expect(
    'and leave what there was',
    [
      added().length,
      actionHandlers().length,
      added().map(({ foreign }) => Object.keys(foreign!.City!)),
    ],
    [1, handlers.length, [['fixtureFaith', 'fixtureSaints']]]
  );

  // A plugin that fails to say what a city shows, or to tell its notice, fails alone.

  const errors: unknown[] = [],
    error = console.error,
    cyclic: { self?: unknown } = {};

  cyclic.self = cyclic;
  console.error = (...args: unknown[]) => errors.push(args[0]);

  const relics: { [faith: number]: () => unknown } = {
      5: () => ({ name: 'Relic', saints: ['Aidan'] }),
      6: () => cyclic,
      7: () => BigInt(10),
      8: () => new Date(0),
      9: () => {
        throw new Error('no relic');
      },
      10: () => ({ '#ref': 'Player-1' }),
      11: () => Promise.reject(new Error('no relic later')),
      // A list with a method of its own, which isn't asked: what it holds is copied as it is.
      12: () =>
        Object.assign(['Columba'], {
          map: () => cyclic,
        }),
    },
    shown = {
      fixtureRelic: (city: City) => relics[faith.get(city)!]!() as any,
    };

  contribute(other, {
    // Handing back nothing, as a handler that forgets to return does.
    notifications: [['fixture:city-blessed', (() => undefined) as any]],
    foreign: { City: shown },
  });

  // What the plugin does with its own objects afterwards changes nothing.
  (shown as any).name = () => 'Elsewhere';

  const failing = UnknownCity.fromCity(theirs),
    sentRelic = () =>
      (
        failing.toPlainObject() as unknown as {
          objects: { [id: string]: { fixtureRelic?: unknown; name?: unknown } };
        }
      ).objects[failing.id()]!;

  [6, 7, 8, 9, 10, 11].forEach((level) => {
    faith.set(theirs, level);
    failing.update(theirs);
  });

  // The promise's failure is told once it has failed.
  //  Microtasks only: a timer would let the game's own turn start, which these bare players can't take.
  await Promise.resolve();
  await Promise.resolve();

  const lastShown = sentRelic().fixtureRelic;

  faith.set(theirs, 12);
  failing.update(theirs);

  const failingNotices: Notification[] = [],
    failingListeners: [string, (...args: any[]) => void][] = [];

  registerNotifications(
    {
      on: (event: string, listener: (...args: any[]) => void) =>
        failingListeners.push([event, listener]),
      off: () => undefined,
    } as any,
    {
      notifier: {
        notify: (notice: Notification) => failingNotices.push(notice),
      },
    } as any
  );
  failingListeners
    .filter(([event]) => event === 'fixture:city-blessed')
    .forEach(([, listener]) => listener(theirs));

  // And one whose notice can't be sent: the engine goes on.
  const throwingListeners: [string, (...args: any[]) => void][] = [];

  registerNotifications(
    {
      on: (event: string, listener: (...args: any[]) => void) =>
        throwingListeners.push([event, listener]),
      off: () => undefined,
    } as any,
    {
      notifier: {
        notify: () => {
          throw new Error("can't send");
        },
      },
    } as any
  );

  const sendingFailed = refusal(() =>
    throwingListeners
      .filter(([event]) => event === 'fixture:city-blessed')
      .forEach(([, listener]) => listener(theirs))
  );

  console.error = error;
  faith.set(theirs, 5);

  expect(
    "another player's city goes on being sent, showing what a field last was when the plugin can't say or says what isn't plain data, and the other plugin's notice is still told when one hands back no notice",
    [
      lastShown,
      sentRelic().fixtureRelic,
      sendingFailed,
      sentRelic().name,
      asSent(),
      failingNotices.map((notice) => notice.key()),
      errors,
    ],
    [
      { name: 'Relic', saints: ['Aidan'] },
      ['Columba'],
      null,
      'Theirs',
      [5, ['Aidan', 'Brigid']],
      ['fixture.blessed'],
      [
        ...new Array(6).fill(
          "A plugin couldn't say what 'fixtureRelic' another player's city shows:"
        ),
        'A plugin failed after the fact:',
        // The other plugin's, which hands back no notice, then each plugin's where no notice can be sent.
        ...new Array(3).fill(
          "A plugin couldn't tell of 'fixture:city-blessed':"
        ),
      ],
    ]
  );

  const third = '@civ-clone/ui-third';

  expect(
    "a contribution that isn't one, or a base class of what something else acts on, is refused, and one refused leaves what that package brought before",
    [
      refusal(() =>
        contribute(third, { notifications: 'fixture:city-blessed' as any })
      ),
      refusal(() =>
        contribute(third, { foreign: { City: { fixtureCount: 3 as any } } })
      ),
      refusal(() =>
        contribute(third, {
          actionHandlers: [[MandatoryPlayerAction, async () => false]],
        })
      ),
      Object.keys(added()[1]!.foreign!.City!),
    ],
    [
      "@civ-clone/ui-third's notices must each be an event and what tells of it.",
      "@civ-clone/ui-third has nothing to read 'fixtureCount' of another player's city with.",
      "@civ-clone/ui-third can't act on MandatoryPlayerAction: something else already does.",
      ['fixtureRelic'],
    ]
  );

  // A package brings all it adds in one call: a second, its own or another's under its name, is refused.

  expect(
    'a second contribution under the same name is refused, leaving the first',
    [
      refusal(() =>
        contribute(NAME, {
          notifications: [['fixture:city-blessed', () => null]],
        })
      ),
      added().length,
      Object.keys(added()[0]!.foreign!.City!),
    ],
    [
      '@civ-clone/ui-test-plugin has contributed already: a package brings all it adds in one call.',
      2,
      ['fixtureFaith', 'fixtureSaints'],
    ]
  );

  // Its Civilopedia entries (#1821): a concept page that links to its unit, and the unit's own entry; one plugin whose
  //  entries can't be read leaves the rest of the Civilopedia as it was.
  {
    const entries = civilopediaData(defaultGame),
      concept = entries.find(({ name }) => name === 'FixtureFaithConcept'),
      missionary = entries.find(({ name }) => name === 'FixtureMissionary');

    expect(
      "a plugin's concept page, linking to its unit, and the unit's own entry",
      [
        concept?.kind,
        concept?.links,
        concept?.requires,
        missionary?.kind,
        missionary?.stats === null,
      ],
      ['concept', [missionary?.key], [], 'unit', false]
    );

    const { error } = console,
      errors: string[] = [];

    console.error = (...args: unknown[]) => errors.push(args.join(' '));

    let count: number;

    try {
      contribute('@civ-clone/ui-broken-plugin', {
        civilopedia: () => {
          throw new Error('broken');
        },
      });
      contribute('@civ-clone/ui-odd-plugin', {
        civilopedia: () => [
          { Item: 'nothing', kind: 'concept' } as unknown as CivilopediaItem,
          // A plain class listed as a unit, which has no stats to read.
          { Item: class FixtureNotAUnit {}, kind: 'unit' },
          // Nor as a government or an advance, which only the game's own are.
          { Item: class FixtureNotAGovernment {}, kind: 'government' },
          { Item: class FixtureNotAnAdvance {}, kind: 'advance' },
          // Links that aren't a list: only this one is left out.
          {
            Item: class FixtureBadLinks {},
            kind: 'concept',
            links: FixtureMissionary,
          } as unknown as CivilopediaItem,
          { Item: class FixtureGoodConcept {}, kind: 'concept' },
          // Values that aren't numbers and words by name: only this one is left out.
          {
            Item: class FixtureBadValues {},
            kind: 'concept',
            values: { cost: () => 1 },
          } as unknown as CivilopediaItem,
          {
            Item: class FixtureValued {},
            kind: 'concept',
            values: { cost: 15, reach: 'three' },
          },
        ],
      });

      count = civilopediaData(defaultGame).length;
    } finally {
      console.error = error;
    }

    expect(
      "a class listed as a kind it isn't is left out",
      civilopediaData(defaultGame).some(({ name }) =>
        [
          'FixtureNotAUnit',
          'FixtureNotAGovernment',
          'FixtureNotAnAdvance',
        ].includes(name)
      ),
      false
    );
    expect(
      "an entry's values are sent for its text to say, and one whose values aren't numbers and words is left out",
      [
        civilopediaData(defaultGame).find(
          ({ name }) => name === 'FixtureValued'
        )?.values,
        civilopediaData(defaultGame).some(
          ({ name }) => name === 'FixtureBadValues'
        ),
      ],
      [{ cost: 15, reach: 'three' }, false]
    );
    expect(
      "one entry that isn't one leaves its plugin's others sent",
      civilopediaData(defaultGame).some(
        ({ name }) => name === 'FixtureGoodConcept'
      ),
      true
    );
    expect(
      "a plugin whose entries can't be read, or aren't entries, is said, and the rest are sent",
      [count >= entries.length, errors.length >= 2],
      [true, true]
    );

    // A plugin's yield it lists as an entry of another kind (#1276), as Religion lists Faith as a concept: it has a yield
    //  entry all the same, as Food has, and the two link to each other; a yield within it has its own.
    {
      class FixtureDevotion extends Yield {
        static readonly type: string = 'FixtureDevotionYield';
      }
      class FixturePiety extends FixtureDevotion {}

      let rule = new Rule('fixture:piety-upkeep', new Effect(() => 0), {
          effects: () => [
            {
              type: 'upkeep',
              subject: FixtureMissionary,
              yield: FixturePiety,
              value: 1,
            },
          ],
        } as unknown as Description),
        named = (data: CivilopediaEntry[]) =>
          JSON.stringify(
            data.find(({ name }) => name === 'FixtureMissionary')?.effects
          );

      contribute('@civ-clone/ui-yield-plugin', {
        civilopedia: () => [{ Item: FixtureDevotion, kind: 'concept' }],
      });
      defaultGame.rules.register(rule);

      try {
        const data = civilopediaData(defaultGame);

        const byKey = (key: string) => data.find((made) => made.key === key);

        expect(
          'a plugin’s yield with an entry of another kind has a yield entry too, and each links to the other',
          [
            data
              .filter(({ kind }) => kind === 'yield')
              .map(({ key }) => key)
              .filter((key) => key.includes('Fixture'))
              .sort(),
            byKey('Yield-FixtureDevotion')?.links,
            byKey('FixtureDevotionYield')?.links,
            named(data).includes('yieldEntry'),
          ],
          [
            ['Yield-FixtureDevotion', 'Yield-FixturePiety'],
            ['FixtureDevotionYield'],
            ['Yield-FixtureDevotion'],
            false,
          ]
        );
      } finally {
        defaultGame.rules.unregister(rule);
      }

      // Listed as a yield itself, it's still listed once (#2009), and every yield's entry has one key.
      class FixtureGrace extends Yield {}

      // A concept linking to it by its class, as a plugin links to anything.
      class FixtureCreed {}

      contribute('@civ-clone/ui-yield-kind-plugin', {
        civilopedia: () => [
          { Item: FixtureGrace, kind: 'yield', links: [FixtureMissionary] },
          { Item: FixtureGrace, kind: 'concept' },
          { Item: FixtureCreed, kind: 'concept', links: [FixtureGrace] },
        ],
      });
      defaultGame.rules.register(
        (rule = new Rule('fixture:grace-upkeep', new Effect(() => 0), {
          effects: () => [
            {
              type: 'upkeep',
              subject: FixtureMissionary,
              yield: FixtureGrace,
              value: 1,
            },
          ],
        } as unknown as Description))
      );

      try {
        const data = civilopediaData(defaultGame),
          yields = data.filter(
            ({ kind, name }) => kind === 'yield' && name === 'FixtureGrace'
          ),
          links = yields[0]?.links?.slice().sort();

        expect(
          'a yield a plugin lists as a yield is listed once, under Yields, with its links',
          [
            yields.map(({ key, yield: group }) => [key, group]),
            links,
            data
              .filter(({ key }) => key === 'FixtureGrace')
              .map((made) => made.kind),
          ],
          [
            [['Yield-FixtureGrace', 'FixtureGrace']],
            ['FixtureGrace', 'FixtureMissionary'],
            ['concept'],
          ]
        );

        // Listed only as a yield, a link to its class goes to the yield's entry.
        class FixtureMercy extends Yield {}

        // One within another yield, which the page may have words for only as a class (#2344).
        class FixtureZeal extends FixtureGrace {}

        contribute('@civ-clone/ui-yield-link-plugin', {
          civilopedia: () => [
            { Item: FixtureMercy, kind: 'yield' },
            { Item: FixtureZeal, kind: 'yield' },
            {
              Item: FixtureCreed,
              kind: 'concept',
              links: [FixtureMercy, FixtureZeal],
            },
          ],
        });

        expect(
          'a link to a class listed only as a yield goes to the yield’s entry',
          civilopediaData(defaultGame)
            .find(({ key }) => key === 'FixtureCreed')
            ?.links?.includes('Yield-FixtureMercy'),
          true
        );
        expect(
          'and one within another yield too, from which the page can tell its class',
          civilopediaData(defaultGame)
            .find(({ key }) => key === 'FixtureCreed')
            ?.links?.map(yieldClassOf)
            .includes(typeNameOf(FixtureZeal)),
          true
        );
      } finally {
        defaultGame.rules.unregister(rule);
      }
    }

    let refused = false;

    try {
      contribute('@civ-clone/ui-wrong-plugin', {
        civilopedia: [] as unknown as Contribution['civilopedia'],
      });
    } catch {
      refused = true;
    }

    expect(
      'Civilopedia entries that are no function are refused',
      refused,
      true
    );
  }

  // A field narrowed for each player it's sent to (plugin-culture#4), as a rival's territory is to the tiles the player
  //  has seen: the stand-in is one for every player, so two players sent the same city are each sent their own, through
  //  the filter every client's payloads go through (a remote seat's, P2P, too), whether the city or its stand-in is
  //  what's walked; and not kept on the stand-in, nor from one to the next. One whose narrowing fails is sent nothing.
  {
    const land = [
        { x: 9, y: 10 },
        { x: 10, y: 10 },
        { x: 11, y: 10 },
      ],
      viewSeeing = (...seen: { x: number; y: number }[]) =>
        stubView(() => us!, {
          getByTile: (tile: any) =>
            seen.some(({ x, y }) => tile.x() === x && tile.y() === y)
              ? {}
              : null,
        }),
      west = viewSeeing({ x: 9, y: 10 }, { x: 10, y: 10 }),
      east = viewSeeing({ x: 10, y: 10 }, { x: 11, y: 10 });

    contribute('@civ-clone/ui-land-plugin', {
      foreign: {
        City: {
          fixtureLand: {
            read: () => land,
            forViewer: (value, viewer) =>
              (value as { x: number; y: number }[]).filter(({ x, y }) =>
                viewer.seen(x, y)
              ),
            onTile: (value, x, y) =>
              (value as { x: number; y: number }[]).some(
                (tile) => tile.x === x && tile.y === y
              ),
          },
          fixtureBroken: {
            read: () => land,
            forViewer: () => {
              throw new Error('broken');
            },
          },
        },
      },
    });

    const sentTo = (view: ReturnType<typeof stubView>, walked: unknown) => {
        // Walked as any payload is, from something that holds it.
        class FixtureHolder extends DataObject {
          constructor() {
            super();
            this.addKey('city' as keyof this);
          }

          city(): unknown {
            return walked;
          }
        }

        const { objects } = new FixtureHolder().toPlainObject(
            makeDataFilter(() => view, new ActionsState())()
          ) as unknown as { objects: Record<string, any> },
          city = Object.values(objects).find((object) => object._ === 'City');

        return [city?.fixtureLand, city?.fixtureBroken];
      },
      { error } = console;

    console.error = () => undefined;

    try {
      const known = unknownCityOf(theirs);

      known.update(theirs);

      expect(
        'two players sent the same city are each sent its field narrowed to what they have seen, the city or its stand-in walked',
        [
          sentTo(west, theirs),
          sentTo(east, theirs),
          sentTo(west, known),
          sentTo(east, known),
        ],
        [
          [land.slice(0, 2), null],
          [land.slice(1), null],
          [land.slice(0, 2), null],
          [land.slice(1), null],
        ]
      );
      expect(
        "and the stand-in itself keeps the field as read, which the next player's is narrowed from",
        [
          known.toPlainObject().objects[known.id()].fixtureLand,
          sentTo(west, theirs),
        ],
        [land, [land.slice(0, 2), null]]
      );

      // Sent narrowed however it's walked: called on with no filter too. Its keys, `in` and descriptors are the
      //  stand-in's, with the narrowed values.
      const forWest = foreignForViewer(known, west),
        ownView = stubView(() => them!);

      expect(
        "narrowed for a player, it says so walked with no filter, and as it's looked at, and a player's own isn't narrowed",
        [
          forWest.toPlainObject().objects[known.id()].fixtureLand,
          'fixtureLand' in forWest,
          Reflect.ownKeys(forWest).includes('fixtureLand'),
          (
            Object.getOwnPropertyDescriptor(forWest, 'fixtureLand')!
              .value as () => unknown
          )(),
          makeDataFilter(() => ownView, new ActionsState())()(
            known as unknown as DataObject
          ) === known,
        ],
        [land.slice(0, 2), true, true, land.slice(0, 2), true]
      );

      // A tile of the rival's territory a player comes to see: the city's sent again, with the tile, rather than once it
      //  next changes; once a flush however many of its tiles they see. Not to a player who doesn't know where the city
      //  is, though another was sent it: the stand-ins are every client's in the worker, each seat's in a network game.
      const seat = (...knownTiles: { x: number; y: number }[]) => {
          const seeing = [...knownTiles],
            view = viewSeeing(),
            listeners: ((...args: any[]) => void)[] = [],
            sent: unknown[] = [];

          Object.assign(view, {
            tile: (tile: any) =>
              seeing.some(({ x, y }) => tile.x() === x && tile.y() === y)
                ? ({} as any)
                : null,
          });

          const patches = Object.assign(
            new PlayerPatches(
              {
                send: (channel: string, data: unknown) =>
                  channel === 'gameDataPatch' && sent.push(...(data as [])),
              } as any,
              makeDataFilter(() => view, new ActionsState()),
              new ActionsState(),
              () => view
            ),
            { seenTile: () => {} }
          );

          registerPatchEvents(
            {
              on: (event: string, listener: (...args: any[]) => void) =>
                event === 'player:visibility-changed' &&
                listeners.push(listener),
              off: () => {},
            } as any,
            {
              view,
              cities: { entries: () => [theirs], getByTile: () => null },
              units: { getByTile: () => [] },
              players: { entries: () => [] },
              automation: { automatedTurn: () => true },
              cityNews: { of: () => null },
              dataFilter: makeDataFilter(() => view, new ActionsState()),
              patches,
            } as any
          );

          // The city's territory in each patch sent of it, once the tiles are seen and the queue flushed.
          const reveal = (...tiles: { x: number; y: number }[]) => {
            sent.length = 0;
            tiles.forEach(({ x, y }) => {
              seeing.push({ x, y });
              listeners.forEach((listener) => listener(world.get(x, y), us));
            });
            patches.flush();

            return sent.flatMap((patch) =>
              Object.entries(patch as Record<string, any>)
                .filter(([id]) => id === known.id())
                .map(([, { value }]) => value.objects[known.id()].fixtureLand)
            );
          };

          return Object.assign(reveal, { view });
        },
        seesCity = seat({ x: 9, y: 10 }, { x: 10, y: 10 }),
        seesCityOnly = seat({ x: 10, y: 10 }),
        neverSawCity = seat({ x: 9, y: 10 });

      expect(
        "a tile of a rival's territory a player comes to see sends the city again, with it; one it doesn't hold, nothing",
        [seesCity({ x: 11, y: 10 }), seesCity({ x: 5, y: 5 })],
        [[land], []]
      );
      expect(
        'two tiles of it seen at once send the city once',
        seesCityOnly({ x: 9, y: 10 }, { x: 11, y: 10 }),
        [land]
      );
      expect(
        "a player who doesn't know where the city is is sent nothing of it as they see its territory, though another player was sent it",
        neverSawCity({ x: 11, y: 10 }),
        []
      );

      // One who was sent it without seeing where it is, as a rival unit's home, say, is sent it again all the same.
      const heardOf = seat();

      sentTo(heardOf.view, theirs);

      expect(
        "a player sent a rival's city without seeing where it is is sent it again as they see its territory",
        heardOf({ x: 11, y: 10 }),
        [[land[2]]]
      );

      // Two players in the one worker see a tile of it: only the one who knows the city is sent it.
      const knowsIt = seat({ x: 10, y: 10 }),
        doesNot = seat();

      expect(
        'of two players who see a tile of it, only the one who knows the city is sent it',
        [knowsIt({ x: 11, y: 10 }), doesNot({ x: 11, y: 10 })],
        [[[land[1], land[2]]], []]
      );

      // A plugin contributed once cities have been narrowed for a player: what it narrows is narrowed for them too.
      foreignForViewer(known, west);
      contributedForeignCityNarrowing();

      contribute('@civ-clone/ui-sea-plugin', {
        foreign: {
          City: {
            fixtureSea: {
              read: () => land,
              forViewer: (value, viewer) =>
                (value as { x: number; y: number }[]).filter(({ x, y }) =>
                  viewer.seen(x, y)
                ),
            },
          },
        },
      });
      known.update(theirs);

      expect(
        'a plugin contributed after a city was narrowed for a player narrows its own field for them as well',
        [
          contributedForeignCityNarrowing().has('fixtureSea'),
          (
            foreignForViewer(known, west) as unknown as {
              fixtureSea: () => unknown;
            }
          ).fixtureSea(),
        ],
        [true, land.slice(0, 2)]
      );
    } finally {
      console.error = error;
    }

    // Another player's city reached from a city sent in full (a neighbour on one of its tiles): narrowed as well.
    {
      const neighbour = new City(
          them!,
          world.get(11, 10),
          'Neighbour',
          defaultGame.rules
        ),
        usWorld = defaultGame.playerWorlds.getByPlayer(us!)!,
        inFullView = stubView(() => us!, usWorld as any);

      defaultGame.cities.register(neighbour);
      usWorld.register(world.get(9, 10), world.get(11, 10));

      const { objects } = cityInFull(theirs, {
          view: inFullView,
          dataFilter: makeDataFilter(() => inFullView, new ActionsState()),
        }) as unknown as { objects: Record<string, any> },
        sent = Object.values(objects).find(
          (object) => object._ === 'City' && object.name === 'Neighbour'
        );

      expect(
        'a rival city reached from one sent in full is narrowed for the player',
        sent?.fixtureLand,
        [land[0], land[2]]
      );
    }

    const refused = (field: object): boolean => {
      try {
        contribute('@civ-clone/ui-odd-land-plugin', {
          foreign: { City: { fixtureOddLand: field as any } },
        });
      } catch {
        return true;
      }

      return false;
    };

    expect(
      'a narrowing, or what says which tiles a field is about, that is no function is refused',
      [
        refused({ read: () => 1, forViewer: 'all' }),
        refused({ read: () => 1, forViewer: () => 1, onTile: true }),
      ],
      [true, true]
    );
  }

  // What a plugin's page part asks its worker part (#2133).
  {
    const player = new Player(defaultGame.rules),
      other = new Player(defaultGame.rules),
      context = { player, asking: () => null, isOnTurn: () => true },
      kept = { given: ['Pottery'] },
      given: unknown[] = [],
      replies: unknown[][] = [],
      handlers: {
        [channel: string]: (data: unknown, meta: object) => unknown;
      } = {},
      transport = {
        receive: (
          channel: string,
          handler: (data: unknown, meta: object) => unknown
        ) => {
          handlers[channel] = handler;

          return () => {};
        },
        reply: (...args: unknown[]) => replies.push(args),
        send: (...args: unknown[]) => replies.push(args),
      },
      refused = (name: string, requests: unknown): boolean =>
        refusal(() => contribute(name, { requests } as Contribution)) !== null;

    contribute('ui-asked', {
      requests: {
        'asked:table': (data, asked) => {
          given.push([
            data,
            asked.player === player,
            asked.asking('any'),
            asked.isOnTurn(),
          ]);

          return kept;
        },
        'asked:player': (_, asked) => asked.player as never,
        'asked:later': async () => kept,
        'asked:failing': () => {
          throw new Error('no table');
        },
      },
    });

    const answer = answerPluginRequest('asked:table', { by: 1 }, context);

    expect(
      'a plugin is asked by name, with what it is asked and who asks, and answers with a copy',
      [given, answer, answer !== (kept as unknown)],
      [[[{ by: 1 }, true, null, true]], { given: ['Pottery'] }, true]
    );
    expect(
      'now or later',
      await answerPluginRequest('asked:later', null, context),
      kept
    );
    expect(
      'one nobody answers, one that fails, and an answer that is not plain data are failures',
      ['asked:nothing', 'toString', 'asked:failing', 'asked:player'].map(
        (name) =>
          refusal(() => answerPluginRequest(name, null, context)) !== null
      ),
      [true, true, true, true]
    );
    expect(
      "another plugin's request, one with no name, and one answered by no function are refused",
      [
        refused('ui-other', { 'asked:table': () => null }),
        refused('ui-other', { '': () => null }),
        refused('ui-other', { 'other:table': 'yes' }),
        refused('ui-other', null),
      ],
      [true, true, true, false]
    );

    const offersOf = (offers: unknown) => (): void =>
        contribute('ui-offers', { offers } as Contribution),
      deals = { deal: () => null, told: () => null };

    expect(
      'deals for people to offer need what one is, and what is told of it',
      [null, {}, { deal: deals.deal }, { told: deals.told }].map(
        (offers) => refusal(offersOf(offers)) !== null
      ),
      [true, true, true, true]
    );
    expect('and are one plugin’s', offersDeals(), false);
    offersOf(deals)();
    expect(
      'alone',
      [
        offersDeals(),
        refusal(() => contribute('ui-more-offers', { offers: deals })) !== null,
      ],
      [true, true]
    );

    // Over the transport, to the player alone.
    let viewed = player,
      watching = false,
      onTurn = false;

    registerRequests(
      transport as never,
      {
        player: () => viewed,
        view: { owns: (one: Player) => one === player },
        get watching() {
          return watching;
        },
      } as never,
      undefined,
      () => onTurn
    );

    const asked = (name: string): unknown =>
        handlers.pluginRequest!({ name, data: null }, { id: name }),
      error = console.error;

    console.error = () => {};
    asked('asked:table');
    onTurn = true;
    asked('asked:table');
    viewed = other;
    asked('asked:table');
    // A watcher's view owns the player it follows.
    viewed = player;
    watching = true;
    asked('asked:table');
    console.error = error;

    expect(
      "the client answers its own player's page, and not one watching another",
      replies.map(([channel]) => channel),
      ['pluginRequest', 'pluginRequest', 'requestFailed', 'requestFailed']
    );
    expect(
      "and the plugin is told whether it's the player's turn",
      given.slice(-2).map((one) => (one as unknown[])[3]),
      [false, true]
    );
  }

  clearContributions();

  // The notices a plugin's game does without: not sent, whoever gives them, and any other still is.
  {
    const sent: string[] = [],
      notifier = new Notifier(
        {
          send: (_channel: string, sentAs: any) => void sent.push(sentAs.is),
        } as any,
        (() => (value: unknown) => value) as any
      ),
      tell = (data: { [key: string]: unknown } = {}): string[] => {
        ['Fixture.lost', 'Fixture.won'].forEach((is) =>
          notifier.notify(
            Object.assign(new Notification(is, data, true), {
              toPlainObject: () => ({ is }),
            }) as any
          )
        );

        return sent.splice(0);
      },
      before = tell();

    contribute('@civ-clone/ui-untold', { untold: ['Fixture.lost'] });

    expect(
      'a notice a plugin’s game does without isn’t given, and the rest are',
      [before, tell()],
      [['Fixture.lost', 'Fixture.won'], ['Fixture.won']]
    );
    contribute('@civ-clone/ui-untold-some', {
      untold: [
        () => {
          throw new Error('untold');
        },
        (notice) => notice.key() === 'Fixture.won' && notice.data().small,
      ],
    });

    const error = console.error;
    let failed = 0;

    console.error = () => void failed++;

    const some = [tell(), tell({ small: true })];

    console.error = error;
    expect(
      'nor one a plugin says its game does without, and one that can’t say is logged, and does without none',
      [some, failed > 0],
      [[['Fixture.won'], []], true]
    );
    expect(
      'and each is named by its key, or said by a function',
      refusal(() => contribute('@civ-clone/ui-x', { untold: [1 as any] })),
      "@civ-clone/ui-x's untold notices must each be a notice's key, or a function that says which are."
    );
  }

  clearContributions();

  // Without a plugin that shows any, a unit's stand-in has no `improvements`, as before (#2060).
  {
    const unit = new FixtureMissionary(
      theirs,
      them!,
      theirs.tile(),
      defaultGame.rules
    );

    defaultGame.unitImprovements.register(new FixtureHalo(unit));

    expect(
      'and without the plugins, the stand-in for a unit has no improvements',
      UnknownUnit.fromUnit(unit).keys().includes('improvements'),
      false
    );

    unit.destroy();
  }

  expect(
    'and without the plugins, no field is narrowed',
    contributedForeignCityNarrowing().size,
    0
  );

  expect(
    'and without the plugins, the client acts on what it did',
    actionHandlers().some(([action]) => action === FixtureBlessCity),
    false
  );

  // What a plugin says changes a city to others: cities alone, and a failure to say is its own.
  clearContributions();
  contribute('@civ-clone/ui-changing', {
    foreign: {
      City: {
        fixtureKept: {
          read: () => 1,
          changedBy: [
            ['none', () => null as any],
            ['odd', () => ['Babylon'] as any],
            [
              'broken',
              () => {
                throw new Error('no cities');
              },
            ],
          ],
        },
      },
    },
  });

  const logged: unknown[] = [],
    log = console.error;

  console.error = (...args: unknown[]) => logged.push(args[0]);

  const changedCities = contributedForeignCityChanges().map(
    ([event, cities]) => [event, cities()]
  );

  console.error = log;
  expect(
    'a plugin that can’t say which cities an event changes, or says something else, changes none, and is logged',
    [changedCities, logged],
    [
      [
        ['none', []],
        ['odd', []],
        ['broken', []],
      ],
      [
        "A plugin couldn't say of which cities 'none' changes 'fixtureKept':",
        "A plugin couldn't say of which cities 'broken' changes 'fixtureKept':",
      ],
    ]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(`FAIL workerContributions\n${failures.join('\n')}\n`);
    process.exit(1);
  }

  process.stdout.write(`PASS workerContributions (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL workerContributions\n${error.stack}\n`);
  process.exit(1);
});
