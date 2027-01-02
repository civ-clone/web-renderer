// Add-ons (#1817): plugins a game is played with on top of its set, when the player ticks them. How
//  `buildPluginList.js` works out what an add-on brings and the sets it can be ticked on, and which plugins come with
//  it without being asked for (`when`); how the worker composes a set and its add-ons, in what order they load, and
//  what a game's manifest then is; and, through the worker's own receivers as the page drives them, that a game played
//  without an add-on has nothing of it, that one played with it saves which, loads with exactly that again, and is
//  refused where the add-on isn't installed. Each game is a process of its own, as each is a worker: plugins can't be
//  unloaded.
//
//   --scenario plain <file>         play the default set with the add-on installed and not ticked, save to <file>
//   --scenario ticked <file>        tick it, play, save to <file>, then ask for the set without it
//   --scenario load <file>          load <file> in a worker with the add-on installed, and save again
//   --scenario load-missing <file>  load <file> in a worker without it
//   --scenario classes <game>       load the plugins of <game> ("set", or "set+add-on", with "fixtures:" before it for
//                                   the test-only add-ons) and report the classes a save or the page can name
//
// Imports `src/js/pluginSets.ts`, never `src/js/plugins.ts`, which would run every plugin in the default set.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import {
  PluginSetData,
  composition,
  pluginsFrom,
  sameComposition,
} from '@civ-clone/ui-worker-client/Plugins';
import Game from '@civ-clone/ui-worker-client/Game';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { execFileSync } from 'child_process';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { join } from 'path';
import pluginSets from '../../src/js/pluginSets';
import { tmpdir } from 'os';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import { registerBarbarianClasses } from '@civ-clone/ui-worker-client/barbarians';
import { registerClasses } from '@civ-clone/core-save-game/registerClasses';
import { registerDiplomacyClasses } from '@civ-clone/ui-worker-client/diplomacy';

const { resolvePluginSets } = require('../../tools/lib/pluginSets');

const ADD_ON = '@civ-clone/test-add-on',
  GLUE = '@civ-clone/test-add-on-glue',
  CLASH = '@civ-clone/test-add-on-clash',
  // A package the default set has, for the glue to wait for beside the add-on.
  IN_THE_SET = pluginSets.sets.find(({ id }) => id === pluginSets.default)!
    .plugins[0]!;

// civ.one's own sets, with the test-only add-on installed beside them: offered for the default set alone.
const withAddOn = (): PluginSetData => ({
  ...pluginSets,
  // In place of civ.one's add-ons, so none of theirs is ticked for a new game (the default add-ons are below).
  sets: pluginSets.sets.map(({ defaultAddOns, ...set }) => set),
  loaders: {
    ...pluginSets.loaders,
    [ADD_ON]: () => import('./fixtures/addOn/plugin'),
    [GLUE]: () => import('./fixtures/addOn/glue'),
    [CLASH]: () => import('./fixtures/addOn/clash'),
  },
  addOns: [
    {
      id: 'test',
      package: ADD_ON,
      plugins: [ADD_ON],
      has: [],
      sets: [pluginSets.default],
      conflictsWith: [],
      manifest: { [ADD_ON]: '1.2.3' },
    },
    {
      id: 'clash',
      package: CLASH,
      plugins: [CLASH],
      has: [],
      sets: [pluginSets.default],
      conflictsWith: [],
      manifest: { [CLASH]: '0.0.1' },
    },
  ],
  also: [
    {
      name: GLUE,
      when: [ADD_ON, IN_THE_SET],
      conflicts: [],
      has: [],
      version: '0.0.1',
    },
  ],
});

type Report = { [what: string]: unknown };

const scenarioIndex = process.argv.indexOf('--scenario'),
  scenario = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 1]!,
  file = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 2]!;

// What of the add-on is in this process: its advance, and the glue's mark.
const registered = (): { advance: boolean; glue: unknown } => ({
  advance: defaultGame.advances
    .entries()
    .some((Advance) => typeNameOf(Advance) === 'AddOnFixtureAdvance'),
  glue: (globalThis as { addOnFixtureGlue?: boolean }).addOnFixtureGlue ?? null,
});

const play = (name: string, path: string): void => {
  const receivers = new Map<string, (data: any, meta?: any) => void>(),
    sent: { channel: string; data: any }[] = [],
    replies: { channel: string; data: any; id: number }[] = [],
    transport: any = {
      receive: (channel: string, handler: (data: any) => void) => {
        receivers.set(channel, handler);

        return () => {};
      },
      receiveOnce: () => () => {},
      reply: (channel: string, data: any, id: number) => {
        replies.push({ channel, data, id });
      },
      request: () => new Promise(() => {}),
      send: (channel: string, data: any) => {
        sent.push({ channel, data });
      },
    },
    until = async (done: () => boolean, tries = 6000): Promise<boolean> => {
      for (let i = 0; i < tries; i++) {
        if (done()) {
          return true;
        }

        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      return false;
    },
    saved = (): any => {
      receivers.get('save')!({ name: 'add-ons' });

      const message = [...sent]
        .reverse()
        .find(({ channel }) => channel === 'saveGame');

      return message ? JSON.parse(message.data.data) : null;
    },
    loadFinished = (): boolean =>
      sent.some(
        ({ channel, data }) =>
          channel === 'loadFailed' ||
          (channel === 'notification' &&
            typeof data === 'string' &&
            data.startsWith('loaded'))
      ),
    loadFailure = (): string | null =>
      sent.find(({ channel }) => channel === 'loadFailed')?.data?.message ??
      null,
    // A request as the page makes one: answered with a reply carrying its id, or refused with a `requestFailed`.
    ask = async (channel: string, data: unknown): Promise<any> => {
      const id = 1000 + replies.length + sent.length;

      receivers.get(channel)!(data, { id });

      let answered: { data: any } | undefined, refused: any;

      await until(() => {
        answered = replies.find((candidate) => candidate.id === id);
        refused = sent.find(
          (candidate) =>
            candidate.channel === 'requestFailed' && candidate.data?.id === id
        );

        return answered !== undefined || refused !== undefined;
      });

      if (answered === undefined) {
        throw new Error(refused?.data?.message ?? `${channel} wasn't answered`);
      }

      return answered.data;
    },
    refusal = (asking: Promise<unknown>): Promise<string | null> =>
      asking.then(
        () => null,
        (error: Error) => error.message
      ),
    report = (what: Report): void => {
      process.stdout.write(`\n${JSON.stringify(what)}\n`);
      process.exit(0);
    };

  let turns = 0;

  engine.on('turn:start', (): void => {
    turns++;
  });

  console.error = () => {};
  console.warn = () => {};

  // The worker without the add-on is civ.one's own, as every build before there were add-ons.
  new Game(
    transport,
    pluginsFrom(name === 'load-missing' ? pluginSets : withAddOn())
  );

  (async (): Promise<void> => {
    receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });

    if (name === 'plain' || name === 'ticked') {
      const offered = await ask('pluginSets', []),
        before = registered();

      if (name === 'ticked') {
        await ask('choosePluginSet', {
          id: pluginSets.default,
          addOns: ['test'],
        });
      }

      Object.entries({
        width: 40,
        height: 25,
        difficulty: 'Chieftain',
        seats: [{ kind: 'human' }, { kind: 'computer' }],
      }).forEach(([option, value]) =>
        receivers.get('setOption')!({ name: option, value })
      );

      receivers.get('start')!(null);

      if (!(await until(() => turns >= 2))) {
        throw new Error(
          `the ${name} game never reached its second turn: ${JSON.stringify(
            sent.filter(({ channel }) => channel === 'workerError')
          )}`
        );
      }

      const written = saved();

      writeFileSync(path, JSON.stringify(written));

      report({
        offered: offered.addOns,
        fixedBefore: offered.chosenAddOns,
        before,
        after: registered(),
        fixed: (({ chosenAddOns, chosenAlso }) => [chosenAddOns, chosenAlso])(
          await ask('pluginSets', [])
        ),
        pluginSet: written.pluginSet,
        addOns: written.addOns ?? null,
        also: written.also ?? null,
        inManifest: [ADD_ON, GLUE].map(
          (plugin) => written.engine.plugins[plugin] ?? null
        ),
        // The other way round, once one is fixed: refused, as another set is.
        refused: await refusal(
          ask(
            'choosePluginSet',
            name === 'ticked'
              ? pluginSets.default
              : { id: pluginSets.default, addOns: ['test'] }
          )
        ),
        unknown: await refusal(
          ask('choosePluginSet', { id: pluginSets.default, addOns: ['nope'] })
        ),
        // Add-ons that can't be read aren't taken for none.
        unreadable: await refusal(
          ask('choosePluginSet', { id: pluginSets.default, addOns: 'test' })
        ),
        // Add-ons asked for without saying which set aren't taken as chosen.
        unnamed: await refusal(ask('choosePluginSet', { addOns: ['test'] })),
        // A save of the same set played the other way isn't loaded on top either.
        otherSave: await (async (): Promise<string | null> => {
          receivers.get('load')!({
            data: JSON.stringify({
              ...written,
              addOns: name === 'ticked' ? undefined : ['test'],
              also: undefined,
            }),
          });

          await until(loadFinished);

          return loadFailure();
        })(),
      });

      return;
    }

    const read = JSON.parse(readFileSync(path, 'utf8'));

    receivers.get('load')!({ data: JSON.stringify(read) });

    await until(loadFinished);

    const failure = loadFailure();

    report({
      failure,
      after: registered(),
      ...(failure === null
        ? (({ pluginSet, addOns, also }) => ({
            pluginSet,
            addOns: addOns ?? null,
            also: also ?? null,
          }))(saved())
        : {}),
    });
  })().catch((error: unknown): void => {
    process.stderr.write(`${(error as Error)?.stack ?? error}\n`);
    process.exit(1);
  });
};

// The classes a game played with `game` has, which a save names by type and the page is sent by class name: the
//  types two classes share, which the save format refuses, and the class names more than one class has, which the
//  page can't tell apart (it draws, names and describes a thing by its class name).
const classes = (game: string): void => {
  const fixtures = game.startsWith('fixtures:'),
    [set, ...addOns] = game.replace(/^fixtures:/, '').split('+') as [
      string,
      ...string[]
    ],
    sharedTypes: string[] = [];

  pluginsFrom(fixtures ? withAddOn() : pluginSets).compose!(set, addOns)
    .load()
    .then((): void => {
      registerClasses(defaultGame, { collisions: sharedTypes });
      registerDiplomacyClasses(defaultGame);
      registerBarbarianClasses(defaultGame);

      const counts = new Map<string, number>();

      defaultGame.classes
        .names()
        .map((type) => defaultGame.classes.get(type)!.name)
        .forEach((name) => counts.set(name, (counts.get(name) ?? 0) + 1));

      process.stdout.write(
        `\n${JSON.stringify({
          sharedTypes: sharedTypes.sort(),
          // How many classes have each name more than one has.
          sharedNames: Object.fromEntries(
            [...counts].filter(([, count]) => count > 1).sort()
          ),
        })}\n`
      );
      process.exit(0);
    })
    .catch((error: unknown): void => {
      process.stderr.write(`${(error as Error)?.stack ?? error}\n`);
      process.exit(1);
    });
};

if (scenario === 'classes') {
  classes(file!);
} else if (scenario !== null) {
  play(scenario, file!);
} else {
  const failures: string[] = [];
  let checks = 0;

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

  // --- What the generator works out ---------------------------------------------------------------------------------

  const plugin = (
      name: string,
      dependencies: string[] = [],
      more: { [key: string]: unknown } = {}
    ) => ({ name, dependencies, conflicts: [], ...more }),
    installed = [
      plugin('@c/one-city', ['@c/library']),
      plugin('@c/one-unit'),
      plugin('@c/two-city'),
      plugin('@c/faith', ['@c/core-faith', '@c/library'], {
        addOn: { id: 'faith' },
      }),
      plugin('@c/core-faith'),
      plugin('@c/one-faith', ['@c/faith', '@c/one-city'], {
        when: ['@c/faith', '@c/one-city'],
      }),
      // Says it can't be played with the plugin that comes with `faith` on `one`: the two add-ons can each be ticked
      //  there, and not both.
      plugin('@c/trade', [], {
        addOn: { id: 'trade' },
        conflicts: ['@c/one-faith'],
      }),
      plugin('@c/guilds', [], { addOn: { id: 'guilds' } }),
      plugin('@c/heresy', [], {
        addOn: { id: 'heresy' },
        conflicts: ['@c/core-faith'],
      }),
      plugin('@c/library-user', ['@c/library'], { when: ['@c/library'] }),
      // Waits for one that itself came with the rest: in on a second look.
      plugin('@c/library-user-too', ['@c/library-user'], {
        when: ['@c/library-user'],
      }),
    ],
    libraries = (name: string): string[] | null =>
      name === '@c/library' ? [] : null,
    sets = {
      one: { plugins: ['@c/one-city', '@c/one-unit'], rules: 'rules-one' },
      two: { plugins: ['@c/two-city'], rules: 'rules-two' },
      faithful: { extends: 'two', plugins: ['@c/faith'] },
    },
    resolved = resolvePluginSets(sets, installed, libraries, {
      '@c/two-city': ['@c/trade'],
    });

  expect(
    'add-ons and what comes with them are no problem',
    resolved.problems,
    []
  );
  expect(
    "an add-on brings itself and what it depends on, and is offered for each set that doesn't have it or conflict",
    resolved.addOns.map(({ id, plugins, has, sets, conflictsWith }: any) => [
      id,
      plugins,
      has,
      sets,
      conflictsWith,
    ]),
    [
      [
        'faith',
        ['@c/core-faith', '@c/faith'],
        ['@c/library'],
        // Not `faithful`, which has it built in.
        ['one', 'two'],
        // `heresy` says so of one of its plugins; `trade` of the plugin that comes with it on `one`.
        ['heresy', 'trade'],
      ],
      ['guilds', ['@c/guilds'], [], ['one', 'two', 'faithful'], []],
      ['heresy', ['@c/heresy'], [], ['one', 'two'], ['faith']],
      // Not `two` or `faithful`, whose city plugin the root config says it conflicts with.
      ['trade', ['@c/trade'], [], ['one'], ['faith']],
    ]
  );
  expect(
    "a plugin with a `when` is recorded with what it waits for and what it can't be played with",
    resolved.also.map(({ name, when, conflicts }: any) => [
      name,
      when,
      conflicts,
    ]),
    [
      ['@c/library-user', ['@c/library'], []],
      ['@c/library-user-too', ['@c/library-user'], []],
      ['@c/one-faith', ['@c/faith', '@c/one-city'], ['@c/trade']],
    ]
  );
  expect(
    'a set records the libraries it reaches, for a `when` to name',
    resolved.sets.map(({ id, has }: any) => [id, has]),
    [
      ['one', ['@c/library']],
      ['two', []],
      ['faithful', ['@c/library']],
    ]
  );

  const problemsOf = (plugins: unknown[], config: any = sets): string[] =>
    resolvePluginSets(config, plugins, libraries, {}).problems;

  expect(
    'a plugin that is no add-on, waits for nothing and is in no set is still a problem',
    problemsOf([...installed, plugin('@c/stray')]),
    [
      '@c/stray is installed, but no set loads it: add it to a set, or to `excludes`',
    ]
  );
  expect(
    'two add-ons with one id are a problem',
    problemsOf([
      ...installed,
      plugin('@c/faith-2', [], { addOn: { id: 'faith' } }),
    ]),
    [
      '@c/faith-2 and @c/faith are both the add-on faith',
      '@c/faith-2 is installed, but no set loads it: add it to a set, or to `excludes`',
    ]
  );
  expect(
    "an add-on's id must be a name",
    problemsOf([
      ...installed,
      plugin('@c/odd', [], { addOn: { id: 3 } }),
    ]).slice(0, 1),
    ['@c/odd has `civ-clone.addOn` {"id":3}, which isn\'t `{ "id": "…" }`']
  );
  expect(
    'a `when` must name packages that are installed',
    problemsOf([...installed, plugin('@c/lost', [], { when: ['@c/nowhere'] })]),
    ["@c/lost waits for @c/nowhere (`civ-clone.when`), which isn't installed"]
  );
  expect(
    'a `when` must be a list of names',
    problemsOf([...installed, plugin('@c/odd', [], { when: 'x' })]).slice(0, 1),
    ['@c/odd has `civ-clone.when` "x", which isn\'t a list of package names']
  );
  expect(
    "a `when` plugin brings only itself: a plugin it depends on and doesn't wait for is a problem",
    problemsOf([
      ...installed,
      plugin('@c/greedy', ['@c/faith', '@c/two-city'], { when: ['@c/faith'] }),
    ]),
    [
      "@c/greedy depends on @c/two-city, which it doesn't wait for: name it in `civ-clone.when`, so that only a game that has it has @c/greedy",
    ]
  );
  expect(
    "a set that would have a `when` plugin it can't with one of its add-ons ticked is a problem",
    problemsOf([
      ...installed,
      plugin('@c/sour', [], { when: ['@c/faith'], conflicts: ['@c/two-city'] }),
    ]),
    [
      'set two with the add-on faith has all @c/sour waits for, and @c/two-city, which it conflicts with',
      'set faithful has all @c/sour waits for, and @c/two-city, which it conflicts with',
    ]
  );
  expect(
    'a set that would have a plugin it conflicts with by way of another that came is a problem',
    problemsOf([
      ...installed,
      plugin('@c/late', ['@c/library-user-too'], {
        when: ['@c/library-user-too'],
        conflicts: ['@c/one-unit'],
      }),
    ]),
    [
      'set one has all @c/late waits for, and @c/one-unit, which it conflicts with',
    ]
  );
  expect(
    'a set that always has a plugin one of its add-ons conflicts with is a problem with that add-on',
    problemsOf([
      ...installed,
      plugin('@c/picky', [], {
        when: ['@c/two-city'],
        conflicts: ['@c/guilds'],
      }),
    ]),
    [
      'set two with the add-on guilds has all @c/picky waits for, and @c/guilds, which it conflicts with',
      'set faithful with the add-on guilds has all @c/picky waits for, and @c/guilds, which it conflicts with',
    ]
  );
  expect(
    "a plugin no game would ever have is a problem, and doesn't excuse what it depends on",
    problemsOf([
      ...installed,
      plugin('@c/orphan'),
      plugin('@c/orphan-glue', ['@c/orphan'], { when: ['@c/orphan'] }),
    ]),
    [
      'nothing ever has all @c/orphan-glue waits for (`civ-clone.when`): no set has them, alone or with its add-ons',
      '@c/orphan is installed, but no set loads it: add it to a set, or to `excludes`',
    ]
  );
  const fitting = (when: string[], conflicts: object): string[] =>
    resolvePluginSets(
      { one: sets.one, two: sets.two },
      [
        plugin('@c/one-city', ['@c/library']),
        plugin('@c/one-unit'),
        plugin('@c/two-city'),
        plugin('@c/a', [], { addOn: { id: 'a' } }),
        plugin('@c/glue', [], { when }),
      ],
      libraries,
      conflicts
    ).problems;

  expect(
    'a plugin that fits an add-on to a set the list keeps it from is no problem, as it waits until it doesn’t, whichever of the two is listed',
    [{ '@c/one-city': ['@c/a'] }, { '@c/a': ['@c/one-city'] }].map(
      (conflicts) => fitting(['@c/a', '@c/one-city'], conflicts)
    ),
    [[], []]
  );
  expect(
    'one that waits for two sets’ twins is a problem, though the list keeps them apart',
    fitting(['@c/one-city', '@c/two-city'], { '@c/one-city': ['@c/two-city'] }),
    [
      'nothing ever has all @c/glue waits for (`civ-clone.when`): no set has them, alone or with its add-ons',
    ]
  );
  // Three add-ons on one set, for what only shows with more than two ticked.
  const three = (...more: unknown[]): any =>
    resolvePluginSets(
      { one: sets.one },
      [
        plugin('@c/one-city', ['@c/library']),
        plugin('@c/one-unit'),
        ...['a', 'b', 'c'].map((id) =>
          plugin(`@c/${id}`, [], { addOn: { id } })
        ),
        ...more,
      ],
      libraries,
      {}
    );

  expect(
    'a plugin that waits for three add-ons comes with a game that has all three',
    three(plugin('@c/all', [], { when: ['@c/a', '@c/b', '@c/c'] })).problems,
    []
  );
  expect(
    "three add-ons that can each be ticked with each other and not all at once are a problem, as that can't be said of two",
    (({ problems, addOns }) => [
      problems,
      addOns.map(({ conflictsWith }: any) => conflictsWith),
    ])(
      three(
        plugin('@c/ab', [], { when: ['@c/a', '@c/b'] }),
        plugin('@c/not-ab', [], { when: ['@c/c'], conflicts: ['@c/ab'] })
      )
    ),
    [
      [
        'set one with the add-ons a, b, c has all @c/ab waits for, and @c/not-ab, which it conflicts with',
      ],
      [[], [], []],
    ]
  );
  expect(
    "two add-ons that can't be played together on one set can't be ticked together on any, whichever set is first, and a plugin that waited for both is never had",
    [
      ['one', 'two'],
      ['two', 'one'],
    ].map((order) =>
      (({ problems, addOns }) => [
        problems,
        addOns.map(({ conflictsWith }: any) => conflictsWith),
      ])(
        resolvePluginSets(
          Object.fromEntries(order.map((id) => [id, (sets as any)[id]])),
          [
            plugin('@c/one-city', ['@c/library']),
            plugin('@c/one-unit'),
            plugin('@c/two-city'),
            plugin('@c/a', [], { addOn: { id: 'a' } }),
            plugin('@c/b', [], { addOn: { id: 'b' } }),
            plugin('@c/sour', [], {
              when: ['@c/a', '@c/b', '@c/one-city'],
              conflicts: ['@c/one-city'],
            }),
            plugin('@c/sweet', [], { when: ['@c/a', '@c/b', '@c/two-city'] }),
          ],
          libraries,
          {}
        )
      )
    ),
    [0, 1].map(() => [
      [
        'nothing ever has all @c/sour waits for (`civ-clone.when`): no set has them, alone or with its add-ons',
        'nothing ever has all @c/sweet waits for (`civ-clone.when`): no set has them, alone or with its add-ons',
      ],
      [['b'], ['a']],
    ])
  );
  expect(
    "an add-on can't bring another with it",
    problemsOf([
      ...installed,
      plugin('@c/crusade', ['@c/guilds'], { addOn: { id: 'crusade' } }),
    ]),
    [
      "the add-on crusade depends on @c/guilds, the add-on guilds: an add-on can't bring another with it",
    ]
  );
  expect(
    "an add-on no set can take is a problem, as is a set that always has a `when` plugin it can't",
    problemsOf(
      [
        plugin('@c/one-city', ['@c/library']),
        plugin('@c/one-unit'),
        plugin('@c/anti', [], {
          addOn: { id: 'anti' },
          conflicts: ['@c/one-unit'],
        }),
        plugin('@c/anti-glue', [], {
          when: ['@c/one-city'],
          conflicts: ['@c/one-unit'],
        }),
      ],
      { one: sets.one }
    ),
    [
      "the add-on anti (@c/anti) can't be added to any set: each has it already, or has a plugin it conflicts with",
      'set one has all @c/anti-glue waits for, and @c/one-unit, which it conflicts with',
    ]
  );

  // --- Core add-ons: those a set's rules are played with ---------------------------------------------------------------

  const withCore = {
      ...sets,
      guilded: { extends: 'one', addOns: ['guilds'] },
      // Its own, and those of the set it extends.
      trading: { extends: 'guilded', addOns: ['trade', 'guilds'] },
    },
    core = resolvePluginSets(withCore, installed, libraries, {
      '@c/two-city': ['@c/trade'],
    });

  expect(
    'a set may name the add-ons its rules are played with',
    core.problems,
    []
  );
  expect(
    "a set's core add-ons are its own and those of the set it extends, each once, in id order",
    core.sets.map(({ id, coreAddOns }: any) => [id, coreAddOns]),
    [
      ['one', []],
      ['two', []],
      ['faithful', []],
      ['guilded', ['guilds']],
      ['trading', ['guilds', 'trade']],
    ]
  );
  expect(
    'and they are still offered for it, as add-ons, not built in',
    core.addOns
      .filter(({ id }: any) => ['guilds', 'trade'].includes(id))
      .map(({ id, sets }: any) => [
        id,
        sets.includes('guilded'),
        sets.includes('trading'),
      ]),
    [
      ['guilds', true, true],
      ['trade', true, true],
    ]
  );
  expect(
    "a core add-on that isn't one, isn't offered for the set, or can't be played with another is a problem",
    [
      problemsOf(installed, {
        ...sets,
        odd: { extends: 'one', addOns: ['none'] },
      }),
      problemsOf(installed, {
        ...sets,
        odd: { extends: 'faithful', addOns: ['faith'] },
      }),
      problemsOf(installed, {
        ...sets,
        odd: { extends: 'one', addOns: ['heresy', 'faith'] },
      }),
      problemsOf(installed, {
        ...sets,
        odd: { extends: 'one', addOns: 'guilds' },
      }),
      // Their conflict comes through the plugin `faith` brings with it on `one`, which is found after the rest.
      problemsOf(installed, {
        ...sets,
        odd: { extends: 'one', addOns: ['faith', 'trade'] },
      }),
    ].map((problems) =>
      problems.filter((problem) => problem.startsWith('set odd'))
    ),
    [
      ["set odd has the core add-on none, which isn't an add-on"],
      [
        "set odd has the core add-on faith, which can't be added to it: it has it already, or has a plugin it conflicts with",
      ],
      [
        "set odd has the core add-ons faith and heresy, which can't be played together",
      ],
      ['set odd has `addOns` "guilds", which isn\'t a list of add-on ids'],
      [
        "set odd has the core add-ons faith and trade, which can't be played together",
      ],
    ]
  );

  const corePlugins = pluginsFrom({
      loaders: Object.fromEntries(
        [...installed.map(({ name }) => name), 'rules-one', 'rules-two'].map(
          (name) => [name, async () => {}]
        )
      ),
      sets: core.sets.map((set: any) => ({
        ...set,
        manifest: Object.fromEntries(
          set.plugins.map((name: string) => [name, '1'])
        ),
      })),
      addOns: core.addOns.map((addOn: any) => ({
        ...addOn,
        manifest: Object.fromEntries(
          addOn.plugins.map((name: string) => [name, '1'])
        ),
      })),
      also: core.also.map((waiting: any) => ({ ...waiting, version: '1' })),
      default: 'one',
      withoutOne: 'one',
    }),
    trading = corePlugins.sets.find(({ id }) => id === 'trading')!;

  expect('the set knows its core add-ons', trading.coreAddOns, [
    'guilds',
    'trade',
  ]);
  expect(
    'a new game of the set has them, asked for or not, beside any ticked',
    [
      corePlugins.compose!('trading').addOns,
      corePlugins.compose!('trading', ['trade']).addOns,
      Object.keys(corePlugins.compose!('trading').manifest).includes(
        '@c/guilds'
      ),
    ],
    [['guilds', 'trade'], ['guilds', 'trade'], true]
  );
  expect(
    'a save of the set has what it records, as any save does',
    [
      corePlugins.compose!('trading', ['guilds', 'trade'], []).addOns,
      corePlugins.compose!('trading', [], []).addOns,
    ],
    [['guilds', 'trade'], []]
  );

  // --- Default add-ons: those a new game of a set has ticked unless they're cleared (#2298) ---------------------------

  const withDefaults = {
      ...sets,
      usual: { extends: 'one', defaultAddOns: ['guilds'] },
      // Its own, and those of the set it extends; and a core add-on beside them.
      busy: { extends: 'usual', addOns: ['trade'], defaultAddOns: ['guilds'] },
    },
    defaults = resolvePluginSets(withDefaults, installed, libraries, {
      '@c/two-city': ['@c/trade'],
    });

  expect(
    'a set may name the add-ons a new game of it has ticked',
    defaults.problems,
    []
  );
  expect(
    "a set's default add-ons are its own and those of the set it extends, each once, in id order, apart from its core ones",
    defaults.sets.map(({ id, coreAddOns, defaultAddOns }: any) => [
      id,
      coreAddOns,
      defaultAddOns,
    ]),
    [
      ['one', [], []],
      ['two', [], []],
      ['faithful', [], []],
      ['usual', [], ['guilds']],
      ['busy', ['trade'], ['guilds']],
    ]
  );
  expect(
    "a default add-on that isn't one, isn't offered for the set, is a core one too, or can't be played with another is a problem",
    [
      problemsOf(installed, {
        ...sets,
        odd: { extends: 'one', defaultAddOns: ['none'] },
      }),
      problemsOf(installed, {
        ...sets,
        odd: { extends: 'faithful', defaultAddOns: ['faith'] },
      }),
      problemsOf(installed, {
        ...sets,
        odd: { extends: 'one', defaultAddOns: ['heresy', 'faith'] },
      }),
      problemsOf(installed, {
        ...sets,
        odd: { extends: 'one', addOns: ['heresy'], defaultAddOns: ['faith'] },
      }),
      problemsOf(installed, {
        ...sets,
        odd: { extends: 'one', addOns: ['guilds'], defaultAddOns: ['guilds'] },
      }),
      problemsOf(installed, {
        ...sets,
        odd: { extends: 'one', defaultAddOns: 'guilds' },
      }),
    ].map((problems) =>
      problems.filter((problem) => problem.startsWith('set odd'))
    ),
    [
      ["set odd has the default add-on none, which isn't an add-on"],
      [
        "set odd has the default add-on faith, which can't be added to it: it has it already, or has a plugin it conflicts with",
      ],
      [
        "set odd has the add-ons faith and heresy ticked for a new game, which can't be played together",
      ],
      [
        "set odd has the add-ons faith and heresy ticked for a new game, which can't be played together",
      ],
      [
        "set odd has guilds as a core add-on and a default one: it's one or the other",
      ],
      [
        'set odd has `defaultAddOns` "guilds", which isn\'t a list of add-on ids',
      ],
    ]
  );

  const defaultPlugins = pluginsFrom({
      loaders: Object.fromEntries(
        [...installed.map(({ name }) => name), 'rules-one', 'rules-two'].map(
          (name) => [name, async () => {}]
        )
      ),
      sets: defaults.sets.map((set: any) => ({
        ...set,
        manifest: Object.fromEntries(
          set.plugins.map((name: string) => [name, '1'])
        ),
      })),
      addOns: defaults.addOns.map((addOn: any) => ({
        ...addOn,
        manifest: Object.fromEntries(
          addOn.plugins.map((name: string) => [name, '1'])
        ),
      })),
      also: defaults.also.map((waiting: any) => ({ ...waiting, version: '1' })),
      default: 'one',
      withoutOne: 'one',
    }),
    busy = defaultPlugins.sets.find(({ id }) => id === 'busy')!;

  expect('the set knows its default add-ons', busy.defaultAddOns, ['guilds']);
  expect(
    'a new game of the set has them when nothing is chosen, and only what is chosen otherwise, with its core add-ons either way',
    [
      defaultPlugins.compose!('busy').addOns,
      defaultPlugins.compose!('busy', []).addOns,
      defaultPlugins.compose!('usual', []).addOns,
      defaultPlugins.compose!('usual', ['guilds']).addOns,
    ],
    [['guilds', 'trade'], ['trade'], [], ['guilds']]
  );
  expect(
    'a save of the set has what it records, as any save does',
    [
      defaultPlugins.compose!('usual', undefined, []).addOns,
      defaultPlugins.compose!('usual', ['guilds'], []).addOns,
    ],
    [[], ['guilds']]
  );

  // --- What the worker composes ---------------------------------------------------------------------------------------

  const order: string[] = [],
    versions = (names: string[]) =>
      Object.fromEntries(names.map((name) => [name, `v-${name}`])),
    data: PluginSetData = {
      loaders: Object.fromEntries(
        [...installed.map(({ name }) => name), 'rules-one', 'rules-two'].map(
          (name) => [
            name,
            async () => {
              order.push(name);
            },
          ]
        )
      ),
      sets: resolved.sets.map((set: any) => ({
        ...set,
        manifest: versions(set.plugins),
      })),
      addOns: resolved.addOns.map((addOn: any) => ({
        ...addOn,
        manifest: versions(addOn.plugins),
      })),
      also: resolved.also.map((waiting: any) => ({
        ...waiting,
        version: `v-${waiting.name}`,
      })),
      default: 'one',
      withoutOne: 'one',
    },
    plugins = pluginsFrom(data),
    one = plugins.sets.find(({ id }) => id === 'one')!,
    refusal = (compose: () => unknown): string | null => {
      try {
        compose();

        return null;
      } catch (error) {
        return (error as Error).message;
      }
    };

  const alone = composition(plugins, one),
    faithful = composition(plugins, one, ['faith']),
    both = composition(plugins, one, ['guilds', 'faith', 'guilds']);

  expect(
    'a set alone has no add-on, and what comes with what it has',
    [alone.addOns, alone.also, Object.keys(alone.manifest)],
    [
      [],
      ['@c/library-user', '@c/library-user-too'],
      ['@c/library-user', '@c/library-user-too', '@c/one-city', '@c/one-unit'],
    ]
  );
  expect(
    'ticked, an add-on brings its plugins, and the plugins that were waiting for it',
    [faithful.addOns, faithful.also, faithful.manifest],
    [
      ['faith'],
      // Those ready at once in name order, then the one that waited for one of them.
      ['@c/library-user', '@c/one-faith', '@c/library-user-too'],
      versions([
        '@c/core-faith',
        '@c/faith',
        '@c/library-user',
        '@c/library-user-too',
        '@c/one-city',
        '@c/one-faith',
        '@c/one-unit',
      ]),
    ]
  );
  expect(
    'add-ons are in id order however they were asked for, each once',
    both.addOns,
    ['faith', 'guilds']
  );
  expect(
    'asked for again, a game is the same game',
    [
      composition(plugins, one, ['faith']) === faithful,
      sameComposition(faithful, composition(plugins, one, ['faith'])),
      sameComposition(faithful, alone),
      sameComposition(faithful, both),
    ],
    [true, true, false, false]
  );
  expect(
    "a save's game is played with exactly what it records, whatever is waiting now",
    [
      composition(plugins, one, ['faith'], []).also,
      Object.keys(composition(plugins, one, ['faith'], []).manifest),
      composition(plugins, one, [], ['@c/one-faith']).also,
      sameComposition(faithful, composition(plugins, one, ['faith'], [])),
      // One named twice is one, and one the game has anyway (here, as its set's own plugin) isn't one that came.
      composition(plugins, one, ['faith'], ['@c/one-faith', '@c/one-faith'])
        .also,
      composition(plugins, one, [], ['@c/one-city']).also,
    ],
    [
      [],
      ['@c/core-faith', '@c/faith', '@c/one-city', '@c/one-unit'],
      ['@c/one-faith'],
      false,
      ['@c/one-faith'],
      [],
    ]
  );
  expect(
    "a save made with an add-on its set has had built in since is played with the set's",
    (({ addOns, manifest }, faithfulSet) => [
      addOns,
      manifest === faithfulSet.manifest,
    ])(
      composition(
        plugins,
        plugins.sets.find(({ id }) => id === 'faithful')!,
        ['faith'],
        []
      ),
      plugins.sets.find(({ id }) => id === 'faithful')!
    ),
    [[], true]
  );
  expect(
    'a save made with two add-ons before the plugin that now keeps them apart was installed is still played',
    (({ addOns, also }) => [addOns, also])(
      composition(plugins, one, ['faith', 'trade'], [])
    ),
    [['faith', 'trade'], []]
  );
  expect(
    "what can't be played is refused, saying why",
    [
      refusal(() => composition(plugins, one, ['nope'])),
      refusal(() =>
        composition(plugins, plugins.sets.find(({ id }) => id === 'two')!, [
          'trade',
        ])
      ),
      refusal(() => composition(plugins, one, ['faith', 'heresy'])),
      refusal(() => composition(plugins, one, [], ['@c/gone'])),
      refusal(() =>
        composition(
          plugins,
          plugins.sets.find(({ id }) => id === 'faithful')!,
          ['faith']
        )
      ),
      refusal(() => composition(plugins, one, ['faith', 'trade'])),
      refusal(() => composition(plugins, one, ['trade'], ['@c/one-faith'])),
      refusal(() =>
        composition({ ...plugins, compose: undefined }, one, ['faith'])
      ),
    ],
    [
      'There is no "nope" add-on here.',
      "The trade add-on can't be added to the two rules.",
      "The faith and heresy add-ons can't be played together.",
      "The plugin @c/gone isn't installed here.",
      "The faith add-on can't be added to the faithful rules.",
      "The faith and trade add-ons can't be played together.",
      "The plugins @c/one-faith and @c/trade can't be played together.",
      'There is no "faith" add-on here: the one rules have none.',
    ]
  );
  expect(
    "a game with nothing beyond its set has the set's own manifest, as it always had",
    (({ also, manifest }, two) => [also, manifest === two.manifest])(
      composition(plugins, plugins.sets.find(({ id }) => id === 'two')!),
      plugins.sets.find(({ id }) => id === 'two')!
    ),
    [[], true]
  );
  expect(
    'rules handed in without add-ons play a set as itself',
    (({ addOns, also, manifest, load }) => [
      addOns,
      also,
      manifest === one.manifest,
      load === one.load,
    ])(composition({ ...plugins, compose: undefined }, one)),
    [[], [], true, true]
  );

  const loaded = async (load: () => Promise<unknown>): Promise<string[]> => {
    order.length = 0;

    await load();

    return [...order];
  };

  (async (): Promise<void> => {
    expect(
      "a game loads its set's plugins first and as ever, then each add-on's, then what came with them, then the rules",
      await loaded(both.load),
      [
        '@c/one-city',
        '@c/one-unit',
        '@c/core-faith',
        '@c/faith',
        '@c/guilds',
        '@c/library-user',
        '@c/one-faith',
        '@c/library-user-too',
        'rules-one',
      ]
    );
    expect('and only once', await loaded(both.load), []);
    expect(
      'a set alone with nothing waiting loads as the set does',
      await loaded(
        composition(plugins, plugins.sets.find(({ id }) => id === 'two')!).load
      ),
      ['@c/two-city', 'rules-two']
    );

    // --- civ.one's own build -----------------------------------------------------------------------------------------

    expect(
      'civ.one has City states, Civilizations, Culture, Deals, Great people, Natural Wonders, Promotions, Religion, Strategic resources and Upgrades, each offered for every set but Civilization IV, which has Civilizations and Deals alone so far, and Civilization III, which has City states, Civilizations, Deals, Natural Wonders and Religion alone so far, with the glue that waits on each',
      [
        pluginSets.addOns.map(({ id, sets }) => [id, sets]),
        pluginSets.also.map(({ name, when }) => [name, when]),
      ],
      [
        [
          ...[
            'city-states',
            'civilizations',
            'culture',
            'deals',
            'great-people',
            'natural-wonders',
            'promotions',
            'religion',
            'strategic-resources',
            'upgrades',
          ].map((id) => [
            id,
            [
              'civ1',
              'civ1-enhanced',
              'civ2',
              'civ2-enhanced',
              ...([
                'city-states',
                'civilizations',
                'deals',
                'natural-wonders',
                'religion',
              ].includes(id)
                ? ['civ3']
                : []),
              ...(['civilizations', 'deals'].includes(id) ? ['civ4'] : []),
            ],
          ]),
        ],
        [
          [
            '@civ-clone/city-states-civ1',
            [
              '@civ-clone/city-states',
              '@civ-clone/civ1-civilization',
              '@civ-clone/civ1-diplomacy',
              '@civ-clone/civ1-earth-generator',
              '@civ-clone/simple-ai-client',
            ],
          ],
          [
            '@civ-clone/city-states-civ2',
            [
              '@civ-clone/city-states',
              '@civ-clone/civ2-civilization',
              '@civ-clone/civ2-diplomacy',
              '@civ-clone/civ2-earth-generator',
              '@civ-clone/simple-ai-client',
            ],
          ],
          [
            '@civ-clone/city-states-civ3',
            [
              '@civ-clone/city-states',
              '@civ-clone/civ3',
              '@civ-clone/simple-ai-client',
            ],
          ],
          [
            '@civ-clone/city-states-religion',
            ['@civ-clone/city-states', '@civ-clone/religion'],
          ],
          [
            '@civ-clone/civilizations-civ1',
            [
              '@civ-clone/civilizations',
              '@civ-clone/civ1-civilization',
              '@civ-clone/civ1-earth-generator',
            ],
          ],
          [
            '@civ-clone/civilizations-civ2',
            [
              '@civ-clone/civilizations',
              '@civ-clone/civ2-civilization',
              '@civ-clone/civ2-earth-generator',
            ],
          ],
          [
            '@civ-clone/civilizations-civ3',
            ['@civ-clone/civilizations', '@civ-clone/civ3'],
          ],
          [
            '@civ-clone/civilizations-civ4',
            ['@civ-clone/civilizations', '@civ-clone/civ4'],
          ],
          [
            '@civ-clone/culture-religion',
            ['@civ-clone/culture', '@civ-clone/religion'],
          ],
          [
            '@civ-clone/deals-civ1',
            ['@civ-clone/deals', '@civ-clone/civ1-diplomacy'],
          ],
          [
            '@civ-clone/deals-civ2',
            ['@civ-clone/deals', '@civ-clone/civ2-diplomacy'],
          ],
          ['@civ-clone/deals-civ3', ['@civ-clone/deals', '@civ-clone/civ3']],
          ['@civ-clone/deals-civ4', ['@civ-clone/deals', '@civ-clone/civ4']],
          [
            '@civ-clone/great-people-civ1',
            [
              '@civ-clone/great-people',
              '@civ-clone/civ1-city',
              '@civ-clone/civ1-wonder',
            ],
          ],
          [
            '@civ-clone/great-people-civ2',
            [
              '@civ-clone/great-people',
              '@civ-clone/civ2-city',
              '@civ-clone/civ2-wonder',
            ],
          ],
          [
            '@civ-clone/great-people-culture',
            ['@civ-clone/great-people', '@civ-clone/culture'],
          ],
          [
            '@civ-clone/great-people-promotions',
            ['@civ-clone/great-people', '@civ-clone/promotions'],
          ],
          [
            '@civ-clone/natural-wonders-civ1-earth',
            ['@civ-clone/natural-wonders', '@civ-clone/civ1-earth-generator'],
          ],
          [
            '@civ-clone/natural-wonders-civ2-earth',
            ['@civ-clone/natural-wonders', '@civ-clone/civ2-earth-generator'],
          ],
          [
            '@civ-clone/natural-wonders-religion',
            ['@civ-clone/natural-wonders', '@civ-clone/religion'],
          ],
          [
            '@civ-clone/promotions-civ1',
            ['@civ-clone/promotions', '@civ-clone/civ1-unit'],
          ],
          [
            '@civ-clone/promotions-civ2',
            ['@civ-clone/promotions', '@civ-clone/civ2-unit'],
          ],
          [
            '@civ-clone/religion-civ1',
            [
              '@civ-clone/religion',
              '@civ-clone/civ1-civilization',
              '@civ-clone/civ1-difficulty',
            ],
          ],
          [
            '@civ-clone/religion-civ2',
            [
              '@civ-clone/religion',
              '@civ-clone/civ2-civilization',
              '@civ-clone/civ2-difficulty',
            ],
          ],
          [
            '@civ-clone/religion-civ3',
            ['@civ-clone/religion', '@civ-clone/civ3'],
          ],
          [
            '@civ-clone/strategic-resources-civ1',
            ['@civ-clone/strategic-resources', '@civ-clone/civ1-unit'],
          ],
          [
            '@civ-clone/strategic-resources-civ2',
            ['@civ-clone/strategic-resources', '@civ-clone/civ2-unit'],
          ],
          [
            '@civ-clone/strategic-resources-deals',
            ['@civ-clone/strategic-resources', '@civ-clone/core-agreement'],
          ],
          [
            '@civ-clone/strategic-resources-table',
            [
              '@civ-clone/strategic-resources',
              '@civ-clone/strategic-resources-deals',
              '@civ-clone/deals',
            ],
          ],
          [
            '@civ-clone/upgrades-civ1',
            ['@civ-clone/upgrades', '@civ-clone/civ1-unit'],
          ],
          [
            '@civ-clone/upgrades-civ2',
            ['@civ-clone/upgrades', '@civ-clone/civ2-unit'],
          ],
        ],
      ]
    );
    expect(
      'City states and Religion ticked together bring what they add to each other, and neither does alone',
      [['city-states', 'religion'], ['city-states'], ['religion']].map((ids) =>
        pluginsFrom(pluginSets).compose!('civ1-enhanced', ids).also.includes(
          '@civ-clone/city-states-religion'
        )
      ),
      [true, false, false]
    );
    // Who holds each tile is saved and sent only where this is loaded, and listing the add-on doesn't show that it is.
    expect(
      'Culture brings core-territory into a game, and only Civilization III and Civilization IV, which have borders of their own, have it without an add-on',
      [
        pluginSets.addOns
          .find(({ id }) => id === 'culture')
          ?.plugins.includes('@civ-clone/core-territory'),
        pluginSets.sets
          .filter(({ plugins }) =>
            plugins.includes('@civ-clone/core-territory')
          )
          .map(({ id }) => id),
      ],
      [true, ['civ3', 'civ4']]
    );
    expect(
      'so each of its sets is played as itself, but the enhanced ones: each ticks City states and Civilizations for a new game (#2298, #2299), and Civilization III and IV, which tick Deals',
      pluginSets.sets.map(({ id }) =>
        (({ addOns, also, manifest }) => [
          addOns,
          also,
          JSON.stringify(manifest) ===
            JSON.stringify(
              pluginSets.sets.find((set) => set.id === id)!.manifest
            ),
        ])(pluginsFrom(pluginSets).compose!(id))
      ),
      pluginSets.sets.map(({ id }) =>
        id === 'civ1-enhanced'
          ? [
              ['city-states', 'civilizations'],
              ['@civ-clone/city-states-civ1', '@civ-clone/civilizations-civ1'],
              false,
            ]
          : id === 'civ2-enhanced'
          ? [
              ['city-states', 'civilizations'],
              ['@civ-clone/city-states-civ2', '@civ-clone/civilizations-civ2'],
              false,
            ]
          : id === 'civ3'
          ? [['deals'], ['@civ-clone/deals-civ3'], false]
          : id === 'civ4'
          ? [['deals'], ['@civ-clone/deals-civ4'], false]
          : [[], [], true]
      )
    );

    // --- Games ---------------------------------------------------------------------------------------------------------

    const directory = mkdtempSync(join(tmpdir(), 'add-ons-')),
      run = (name: string, path: string): Report => {
        try {
          const output = execFileSync(
            process.execPath,
            [process.argv[1]!, '--scenario', name, path],
            {
              encoding: 'utf8',
              maxBuffer: 256 * 1024 * 1024,
              timeout: 3 * 60 * 1000,
            }
          );

          return JSON.parse(output.trim().split('\n').slice(-1)[0]!);
        } catch (error) {
          process.stderr.write(
            `FAIL addOns: ${name} did not report\n${
              (error as any)?.stderr || (error as any)?.message || error
            }\n`
          );
          process.exit(1);
        }
      },
      plainFile = join(directory, 'plain.json'),
      tickedFile = join(directory, 'ticked.json'),
      offered = ['test', 'clash'].map((id) => ({
        id,
        sets: [pluginSets.default],
        conflictsWith: [],
      })),
      nothing = { advance: false, glue: null },
      all = { advance: true, glue: true };

    expect(
      'a game without the add-on has nothing of it, and its save names none',
      run('plain', plainFile),
      {
        offered,
        fixedBefore: [],
        before: nothing,
        after: nothing,
        fixed: [[], []],
        pluginSet: pluginSets.default,
        addOns: null,
        also: null,
        inManifest: [null, null],
        refused: `The ${pluginSets.default} rules are loaded here already with no add-ons, and can't be played with test, ${GLUE} instead: they need the page loaded again.`,
        unknown: 'There is no "nope" add-on here.',
        unreadable: 'The add-ons asked for can\'t be read: "test".',
        unnamed: 'There are no {"addOns":["test"]} rules here.',
        otherSave: `The ${pluginSets.default} rules are loaded here already with no add-ons, and can't be played with test instead: they need the page loaded again.`,
      }
    );
    expect(
      'ticked, the game has it, with what came with it loaded after it, and its save says so',
      run('ticked', tickedFile),
      {
        offered,
        fixedBefore: [],
        before: nothing,
        after: all,
        fixed: [['test'], [GLUE]],
        pluginSet: pluginSets.default,
        addOns: ['test'],
        also: [GLUE],
        inManifest: ['1.2.3', '0.0.1'],
        refused: `The ${pluginSets.default} rules are loaded here already with test, ${GLUE}, and can't be played with no add-ons instead: they need the page loaded again.`,
        unknown: 'There is no "nope" add-on here.',
        unreadable: 'The add-ons asked for can\'t be read: "test".',
        unnamed: 'There are no {"addOns":["test"]} rules here.',
        otherSave: `The ${pluginSets.default} rules are loaded here already with test, ${GLUE}, and can't be played with no add-ons instead: they need the page loaded again.`,
      }
    );
    expect(
      'its save loads with the add-on again, and saves the same',
      run('load', tickedFile),
      {
        failure: null,
        after: all,
        pluginSet: pluginSets.default,
        addOns: ['test'],
        also: [GLUE],
      }
    );
    expect(
      "a save without it loads without it where it's installed",
      run('load', plainFile),
      {
        failure: null,
        after: nothing,
        pluginSet: pluginSets.default,
        addOns: null,
        also: null,
      }
    );
    expect(
      "and a save with it is refused where it isn't",
      run('load-missing', tickedFile),
      {
        failure: 'There is no "test" add-on here.',
        after: nothing,
      }
    );

    // --- Class names ---------------------------------------------------------------------------------------------------

    // What an add-on adds to the names a set's classes already share: nothing, or it is a plugin whose class the page
    //  would take for another's. The names a set shares within itself are its own, and aren't counted against it.
    //  One more class of a name the set has twice already is one more the page can't tell apart, so the names are
    //  counted.
    const alone = new Map<string, Report>(),
      added = (set: string, ...addOns: string[]): Report => {
        if (!alone.has(set)) {
          alone.set(set, run('classes', set));
        }

        const without = alone.get(set)!,
          withThem = run('classes', [set, ...addOns].join('+')),
          before = without.sharedNames as { [name: string]: number },
          after = withThem.sharedNames as { [name: string]: number };

        return {
          sharedTypes: (withThem.sharedTypes as string[]).filter(
            (type) => !(without.sharedTypes as string[]).includes(type)
          ),
          sharedNames: Object.keys(after).filter(
            (name) => after[name]! > (before[name] ?? 1)
          ),
        };
      },
      // Every group of `addOns` that can be ticked together, one of them and more.
      groups = (
        addOns: { id: string; conflictsWith: string[] }[]
      ): string[][] =>
        addOns
          .reduce(
            (all: string[][], { id, conflictsWith }) => [
              ...all,
              ...all
                .filter(
                  (group) =>
                    !group.some((other) => conflictsWith.includes(other))
                )
                .map((group) => [...group, id]),
            ],
            [[]]
          )
          .filter((group) => group.length > 0),
      // The groups that show every clash there is: each add-on, each two, and each group nothing more can join. What an
      //  add-on or its glue brings is still there with more ticked beside it, so a clash in any other group is in one of
      //  the fullest too. Every group would be twice as many games with each add-on installed.
      telling = (
        addOns: { id: string; conflictsWith: string[] }[]
      ): string[][] => {
        const all = groups(addOns);

        return all.filter(
          (group) =>
            group.length < 3 ||
            !addOns.some(
              ({ id, conflictsWith }) =>
                !group.includes(id) &&
                !group.some((other) => conflictsWith.includes(other))
            )
        );
      };

    expect(
      "an add-on whose classes are its own shares no name with the set's",
      added(`fixtures:${pluginSets.default}`, 'test'),
      { sharedTypes: [], sharedNames: [] }
    );
    expect(
      "and one with a class named as one of the set's is found out",
      added(`fixtures:${pluginSets.default}`, 'clash'),
      { sharedTypes: [], sharedNames: ['Alphabet'] }
    );
    expect(
      'as it is in a game with another add-on beside it',
      added(`fixtures:${pluginSets.default}`, 'test', 'clash'),
      { sharedTypes: [], sharedNames: ['Alphabet'] }
    );
    expect(
      'the groups of add-ons checked are all that can be ticked together',
      groups([
        { id: 'a', conflictsWith: ['c'] },
        { id: 'b', conflictsWith: [] },
        { id: 'c', conflictsWith: ['a'] },
      ]),
      [['a'], ['b'], ['a', 'b'], ['c'], ['b', 'c']]
    );
    expect(
      'and those played are each one, each two, and the fullest',
      telling(
        ['a', 'b', 'c', 'd', 'e'].map((id) => ({
          id,
          conflictsWith: id === 'a' ? ['e'] : id === 'e' ? ['a'] : [],
        }))
      ).map((group) => group.join('')),
      [
        ...['a', 'b', 'ab', 'c', 'ac', 'bc', 'd', 'ad', 'bd', 'cd', 'abcd'],
        ...['e', 'be', 'ce', 'de', 'bcde'],
      ]
    );
    // The games civ.one offers with add-ons that would show a clash (`telling`).
    expect(
      'no add-on installed shares a class name with a set it can be ticked on, or with another it can be ticked with',
      pluginSets.sets.flatMap(({ id: set }) =>
        telling(
          (
            pluginSets.addOns as {
              id: string;
              sets: string[];
              conflictsWith: string[];
            }[]
          ).filter(({ sets }) => sets.includes(set))
        )
          .map((group) => [set, group, added(set, ...group)] as const)
          .filter(
            ([, , { sharedTypes, sharedNames }]) =>
              (sharedTypes as string[]).length +
                (sharedNames as string[]).length >
              0
          )
      ),
      []
    );

    // A save goes on being played with what it was played with: one made before the glue was installed loads without.
    const before = JSON.parse(readFileSync(tickedFile, 'utf8')),
      beforeFile = join(directory, 'before-glue.json');

    delete before.also;
    delete before.engine.plugins[GLUE];

    writeFileSync(beforeFile, JSON.stringify(before));

    expect(
      "a save made before a plugin that would now come with it isn't given it",
      run('load', beforeFile),
      {
        failure: null,
        after: { advance: true, glue: null },
        pluginSet: pluginSets.default,
        addOns: ['test'],
        also: null,
      }
    );

    if (failures.length > 0) {
      process.stderr.write(`FAIL addOns\n${failures.join('\n')}\n`);
      process.exit(1);
    }

    process.stdout.write(`PASS addOns (${checks} checks)\n`);
    process.exit(0);
  })();
}
