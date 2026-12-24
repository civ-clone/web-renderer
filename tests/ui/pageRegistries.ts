// The page's registries (#166): the player's actions, a unit's orders and the reports. A registry refuses a name it has, and takes out only what it added; a game's scope
//  takes out all it added when the game is left, and refuses more after; the player actions' built-in placements; and
//  a test plugin's action, registered through a game's scope in one call, reaches the panels, the Next Turn queue and
//  `createAction` without any of them knowing of it, and is gone, leaving the built-in ones as they were, once the game
//  is left. A component that fails leaves the panel standing.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';

import { GameScope, Registry } from '@civ-clone/ui-platform/lib/registry';
import {
  createAction,
  playerActionComponents,
  registerPlayerAction,
} from '@civ-clone/ui-hud/components/Actions';
import './lib/artPacks';
import { registerPlayerAction as registerDataAction } from '@civ-clone/ui-client/lib/playerActionBehaviours';
import Action from '@civ-clone/ui-hud/components/Actions/Action';
import Window from '@civ-clone/ui-component-window/Window';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import reportEntries, {
  reportForKey,
} from '@civ-clone/ui-client/lib/reportEntries';
import {
  ReportContext,
  ReportOpener,
  closeViewWindows,
  closeWithView,
  openReport,
  registerReport,
  reportOpeners,
} from '@civ-clone/ui-client/lib/reports';
import { Opened } from '@civ-clone/ui-platform/lib/opened';
import { windowKey } from '@civ-clone/ui-component-window/windowEyebrows';
import { PlayerAction, Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import {
  IconLayer,
  unitActionIconLayers,
  unitActionIcons,
} from '@civ-clone/ui-assets/lib/unitActionIcon';
import {
  keyForAction,
  keyToActions,
  unitActionKeys,
} from '@civ-clone/ui-client/lib/unitActionKeys';
import {
  UnitButtonGroup,
  unitActionGroups,
  unitButtons,
  unitButtonsSignature,
} from '@civ-clone/ui-client/lib/unitCard';
import { TilesetDescriptor } from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import Transport from '@civ-clone/ui-client/Transport';
import nextTurnQueue from '@civ-clone/ui-client/lib/nextTurnQueue';
import partitionActions from '@civ-clone/ui-client/lib/playerActionPanels';
import playerActions, {
  PlayerActionPlacement,
  actionTitle,
} from '@civ-clone/ui-client/lib/playerActions';
import {
  activatePlayerAction,
  playerActionBehaviours,
} from '@civ-clone/ui-client/lib/builtInActions';

const failures: string[] = [];
let checks = 0,
  finished = false;

const check = (description: string, passed: boolean): void => {
  checks++;

  if (!passed) {
    failures.push(description);
  }
};

const throws = (run: () => unknown): string | null => {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }

  return null;
};

// A suite that stops before its checks would otherwise pass in silence (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL pageRegistries: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

const action = (_: string, id: string = _) =>
    ({ _, id, value: null } as unknown as PlayerAction),
  ids = (actions: PlayerAction[]) => actions.map(({ _ }) => _).join(),
  portal = {} as MapPortal,
  transport = {} as Transport,
  // What the console is told, by level, while `run` runs.
  logged = (run: () => void): { log: string[]; error: string[] } => {
    const seen = { log: [] as string[], error: [] as string[] },
      { log, error } = console;

    console.log = (...args: unknown[]) => seen.log.push(args.join(' '));
    console.error = (...args: unknown[]) => seen.error.push(args.join(' '));

    try {
      run();
    } finally {
      console.log = log;
      console.error = error;
    }

    return seen;
  };

// A registry: a name it has is refused, and taking one out takes out only what that registration added.
{
  const registry = new Registry<number>('number'),
    unregister = registry.register('one', 1);

  registry.register('two', 2);

  check(
    'a name a registry has is refused',
    throws(() => registry.register('one', 11)) ===
      "There is a number 'one' already."
  );
  check('the refused entry leaves the first', registry.get('one') === 1);
  check(
    'the entries are in the order they were registered',
    registry
      .entries()
      .map(([name]) => name)
      .join() === 'one,two'
  );

  unregister();
  registry.register('one', 111);
  unregister();

  check(
    "an old registration's unregister leaves a new one under the name",
    registry.get('one') === 111
  );

  const same = { same: true },
    shared = new Registry<object>('object'),
    old = shared.register('same', same);

  old();
  shared.register('same', same);
  old();

  check(
    "an old registration's unregister leaves a new one of the same entry",
    shared.get('same') === same
  );

  const checked = new Registry<number>('number', (entry, name) => {
    if (entry < 0) {
      throw new TypeError(`${name} is negative.`);
    }
  });

  check(
    "an entry the registry's check refuses is refused, adding nothing",
    throws(() => checked.register('minus', -1)) === 'minus is negative.' &&
      !checked.has('minus')
  );
}

// A game's scope: all it added goes as the game is left, and it adds nothing after.
{
  const registry = new Registry<string>('word'),
    scope = new GameScope();

  registry.register('built-in', 'kept');
  scope.register(registry, 'first', 'a');
  scope.register(registry, 'second', 'b');
  scope.dispose();

  check(
    'leaving the game takes out what its scope added, and only that (' +
      registry
        .entries()
        .map(([name]) => name)
        .join() +
      ')',
    registry
      .entries()
      .map(([name]) => name)
      .join() === 'built-in'
  );
  check(
    'a scope left adds no more',
    throws(() => scope.register(registry, 'late', 'c')) !== null &&
      !registry.has('late')
  );
  check('a scope left says so', scope.disposed());
}

// The built-in placements, as the panels and the queue had them before the registry.
const builtIn = playerActions.entries().map(([name]) => name),
  builtInComponents = playerActionComponents.entries().map(([name]) => name);

check(
  `the primary panel's built-in order (${ids(
    partitionActions(
      ['EndTurn', 'CityBuild', 'ChooseResearch', 'CivilDisorder'].map((name) =>
        action(name)
      ),
      [action('Notice')],
      false
    ).primary
  )})`,
  ids(
    partitionActions(
      ['EndTurn', 'CityBuild', 'ChooseResearch', 'CivilDisorder'].map((name) =>
        action(name)
      ),
      [action('Notice')],
      false
    ).primary
  ) === 'Notice,CivilDisorder,CityBuild,ChooseResearch,EndTurn'
);
check(
  'every built-in action with a component has a placement',
  builtInComponents.every((name) => playerActions.has(name))
);

const builtInBehaviours = playerActionBehaviours
  .entries()
  .map(([name]) => name);

check(
  'every built-in action in a panel does something, and has a component (#2180)',
  playerActions
    .entries()
    .every(
      ([name, { panel }]) =>
        (panel !== 'elsewhere') === builtInBehaviours.includes(name) &&
        builtInBehaviours.includes(name) === builtInComponents.includes(name)
    )
);

// A test plugin's action, registered through a game's scope in one call.
class FixtureBlessCity extends Action {}

const scope = new GameScope();

registerPlayerAction(scope, 'FixtureBlessCity', {
  panel: 'primary',
  priority: 70,
  queue: 25,
  component: (playerAction, { transport }) =>
    new FixtureBlessCity(playerAction, transport),
});

{
  const { primary, secondary } = partitionActions(
    [
      action('EndTurn'),
      action('FixtureBlessCity'),
      action('CityBuild'),
      action('ChooseResearch'),
    ],
    [],
    false
  );

  check(
    `the plugin's action takes its place in the primary panel (${ids(
      primary
    )})`,
    ids(primary) === 'CityBuild,FixtureBlessCity,ChooseResearch,EndTurn'
  );
  check("the plugin's action isn't secondary", ids(secondary) === '');

  const queue = nextTurnQueue(primary, [action('ActiveUnit')], false);

  check(
    `the plugin's action takes its place in the Next Turn queue (${queue
      .map((item) => (item.kind === 'units' ? 'units' : item.action._))
      .join()})`,
    queue
      .map((item) => (item.kind === 'units' ? 'units' : item.action._))
      .join() === 'ChooseResearch,FixtureBlessCity,CityBuild,units,EndTurn'
  );
  check(
    "the plugin's component draws its action",
    createAction(action('FixtureBlessCity'), portal, transport) instanceof
      FixtureBlessCity
  );
}

// Refused, adding neither half: a name either registry has already.
check(
  'a built-in name is refused',
  throws(() =>
    registerPlayerAction(scope, 'EndTurn', {
      panel: 'secondary',
      component: (playerAction) => new Action(playerAction, transport),
    })
  ) === "There is a player action 'EndTurn' already."
);
check(
  "the refused name leaves the built-in's placement",
  playerActions.get('EndTurn')?.panel === 'primary'
);
check(
  "a plugin's name is refused a second time",
  throws(() =>
    registerPlayerAction(scope, 'FixtureBlessCity', {
      panel: 'secondary',
      component: (playerAction) => new Action(playerAction, transport),
    })
  ) !== null && playerActions.get('FixtureBlessCity')?.priority === 70
);

// A placement or component that isn't one is refused, adding neither.
for (const [description, entry] of [
  ['an unknown panel', { panel: 'sidebar' }],
  ['a priority that is no number', { panel: 'primary', priority: 'high' }],
  ['a queued action off the primary panel', { panel: 'secondary', queue: 5 }],
  ['a primary action with no place in the queue', { panel: 'primary' }],
  [
    'opening when raised that is no true or false',
    { panel: 'primary', queue: 5, opensWhenRaised: 'yes' },
  ],
  [
    'opening when raised off the primary panel',
    { panel: 'secondary', opensWhenRaised: true },
  ],
  [
    'leaving the queue once opened that is no true or false',
    { panel: 'primary', queue: 5, leavesQueueOnceOpened: 1 },
  ],
  [
    'leaving the queue once opened off the primary panel',
    { panel: 'secondary', leavesQueueOnceOpened: true },
  ],
  [
    'having the turn wait that is no true or false',
    { panel: 'primary', queue: 5, holdsAutoEndTurn: 'yes' },
  ],
  ['a component that is no function', { panel: 'secondary', component: 1 }],
  ['a title that is no function', { panel: 'secondary', title: 'Bless' }],
  ['a behaviour that is no function', { panel: 'secondary', activate: 'go' }],
] as [string, object][]) {
  check(
    `${description} is refused, adding neither`,
    throws(() =>
      registerPlayerAction(scope, 'FixtureMisplaced', {
        component: (playerAction: PlayerAction) =>
          new Action(playerAction, transport),
        ...entry,
      } as unknown as Parameters<typeof registerPlayerAction>[2])
    ) !== null &&
      !playerActions.has('FixtureMisplaced') &&
      !playerActionBehaviours.has('FixtureMisplaced') &&
      !playerActionComponents.has('FixtureMisplaced')
  );
}

// A component that fails is logged and left out; the actions beside it are drawn.
{
  registerPlayerAction(scope, 'FixtureThrows', {
    panel: 'secondary',
    component: () => {
      throw new Error('broken');
    },
  });
  registerPlayerAction(scope, 'FixtureNoAction', {
    panel: 'secondary',
    component: () => ({} as Action),
  });

  let thrown: Action | null = null,
    noAction: Action | null = null;

  const seen = logged(() => {
    thrown = createAction(action('FixtureThrows'), portal, transport);
    noAction = createAction(action('FixtureNoAction'), portal, transport);
  });

  check(
    'a component that throws draws nothing',
    thrown === null && seen.error.some((line) => line.includes('broken'))
  );
  check(
    'a component that makes no action draws nothing',
    noAction === null &&
      seen.error.some((line) => line.includes('FixtureNoAction'))
  );
}

// What an action does (#2180) is done without drawing it: its component, which only fails, is never asked for.
{
  const context = { portal, transport },
    did: string[] = [];

  let begun: (() => void) | null = null,
    outcome: boolean[] = [];

  registerPlayerAction(scope, 'FixtureDoes', {
    panel: 'secondary',
    title: ({ id }) => `Does <${id}>`,
    activate: ({ id }, { complete }) => {
      did.push(id);
      begun = complete;
    },
    component: () => {
      throw new Error('drawn');
    },
  });

  let seen = logged(() => {
    outcome = [
      activatePlayerAction(action('FixtureDoes', 'one'), {
        ...context,
        complete: () => did.push('complete'),
      }),
    ];
  });

  check(
    'an action is activated without being drawn',
    outcome[0] === true && did.join() === 'one' && seen.error.length === 0
  );
  begun!();
  check('and says when it has been answered', did.join() === 'one,complete');

  activatePlayerAction(action('FixtureDoes', 'two'), context);
  begun!();
  check(
    'with no one to tell that it has been answered, it does the same',
    did.join() === 'one,complete,two'
  );

  // Its orb, pressed, does the same, and is told once it's answered.
  registerPlayerAction(scope, 'FixtureDrawn', {
    panel: 'secondary',
    activate: ({ id }, { complete }) => {
      did.push(id);
      complete();
    },
    component: (playerAction, { transport }) =>
      new Action(playerAction, transport),
  });

  const orb = createAction(action('FixtureDrawn', 'orb'), portal, transport)!;

  did.splice(0);
  orb.element().addEventListener('actioned', () => did.push('actioned'));
  orb.activate();
  check(
    `pressing an action's orb activates it (${did.join()})`,
    did.join() === 'orb,actioned'
  );

  // A plugin's from before: its component does it.
  class FixtureOld extends Action {
    override activate(): void {
      // As a subclass may, though there's nothing for it to do.
      super.activate();
      did.push('old');
      this.complete();
    }
  }

  registerPlayerAction(scope, 'FixtureOld', {
    panel: 'secondary',
    component: (playerAction, { transport }) =>
      new FixtureOld(playerAction, transport),
  });
  did.splice(0);
  activatePlayerAction(action('FixtureOld'), {
    ...context,
    complete: () => did.push('complete'),
  });
  createAction(action('FixtureOld'), portal, transport)!.activate();
  check(
    `an action whose component does it is activated all the same (${did.join()})`,
    did.join() === 'old,complete,old'
  );

  // Nothing to do, or failing.
  registerPlayerAction(scope, 'FixtureFails', {
    panel: 'secondary',
    title: () => {
      throw new Error('untitled');
    },
    activate: () => {
      throw new Error('failed');
    },
    component: (playerAction, { transport }) =>
      new Action(playerAction, transport),
  });
  check(
    'one that fails as it begins throws',
    throws(() => activatePlayerAction(action('FixtureFails'), context)) ===
      'failed'
  );
  seen = logged(() => {
    outcome = ['FixtureThrows', 'FixtureUnknown', 'ActiveUnit'].map((name) =>
      activatePlayerAction(action(name), context)
    );
  });
  check(
    `one that can't be drawn, isn't known or is handled elsewhere isn't activated (${outcome.join()})`,
    outcome.join() === 'false,false,false' &&
      seen.log.join() === 'need to handle FixtureUnknown'
  );

  // What it's called.
  seen = logged(() => {
    did.splice(
      0,
      did.length,
      actionTitle(action('FixtureDoes', 'x')),
      String(actionTitle(action('FixtureFails')))
    );
  });
  check(
    'an action is called what it says, as text, and one whose title fails is logged',
    did[0] === 'Does <x>' &&
      seen.error.some((line) => line.includes('untitled'))
  );
}

// Handled elsewhere: nothing, and nothing said; not known: nothing, and said.
{
  let elsewhere: Action | null = null,
    unknown: Action | null = null;

  const seen = logged(() => {
    elsewhere = createAction(action('ActiveUnit'), portal, transport);
    unknown = createAction(action('FixtureUnknown'), portal, transport);
  });

  check('an action handled elsewhere draws nothing', elsewhere === null);
  check(
    `only the unknown action is told of (${seen.log.join('; ')})`,
    unknown === null && seen.log.join() === 'need to handle FixtureUnknown'
  );
}

// Leaving the game: the plugin's action is gone, and the built-in ones are as they were.
scope.dispose();

check(
  "leaving the game takes the plugin's placements out",
  playerActions
    .entries()
    .map(([name]) => name)
    .join() === builtIn.join()
);
check(
  "leaving the game takes the plugin's components out",
  playerActionComponents
    .entries()
    .map(([name]) => name)
    .join() === builtInComponents.join()
);
check(
  'and what they do',
  playerActionBehaviours
    .entries()
    .map(([name]) => name)
    .join() === builtInBehaviours.join()
);
check(
  "the plugin's action goes back to the secondary panel, as any not known",
  ids(partitionActions([action('FixtureBlessCity')], [], false).secondary) ===
    'FixtureBlessCity'
);

// Unit actions (#166): the keys, as the literal had them, and a plugin's order's key and picture.
{
  const before = JSON.stringify(keyToActions());

  check(
    'the built-in unit keys, in their order',
    before ===
      JSON.stringify({
        ' ': ['NoOrders'],
        a: ['Automate'],
        b: ['FoundCity', 'JoinCity'],
        D: ['Disband'],
        e: ['Explore', 'BuildAirbase'],
        f: ['Fortify', 'BuildFortress'],
        h: ['SetHomeCity'],
        H: ['HealUnit'],
        i: [
          'BuildIrrigation',
          'BuildFarmland',
          'ClearForest',
          'ClearSwamp',
          'ClearJungle',
        ],
        l: ['Airlift'],
        m: ['BuildMine', 'PlantForest'],
        o: ['TransformTerrain'],
        p: ['CleanPollution', 'Paradrop'],
        P: ['Pillage', 'SneakPillage'],
        r: ['BuildRoad', 'BuildRailroad'],
        s: ['Sleep'],
        u: ['Unload'],
      })
  );

  const unitScope = new GameScope(),
    unit = { _: 'Settlers' } as Unit,
    layers = (name: string) =>
      unitActionIconLayers(
        { _: name } as UnitAction,
        unit,
        null,
        'S',
        {} as TilesetDescriptor
      );

  unitScope.register(unitActionKeys, 'FixturePray', { key: 'b' });
  unitScope.register(unitActionKeys, 'FixtureBless', { key: 'k' });

  check(
    "a plugin's order shares a key after the built-in ones",
    keyToActions().b?.join() === 'FoundCity,JoinCity,FixturePray' &&
      keyToActions().k?.join() === 'FixtureBless' &&
      keyForAction('FixtureBless') === 'k'
  );

  for (const [description, key] of [
    ["the game's own key", 'c'],
    ['a key that turns the map', '['],
    ['a key that turns the cheats on', '%'],
    ['a key with a name (one that moves a unit)', 'ArrowUp'],
    ['no key', ''],
  ]) {
    check(
      `${description} is refused for a unit order`,
      throws(() =>
        unitScope.register(unitActionKeys, 'FixtureMiskeyed', { key: key! })
      ) !== null && !unitActionKeys.has('FixtureMiskeyed')
    );
  }

  unitScope.register(unitActionIcons, 'FixtureBless', () => [
    { type: 'image', path: 'fixture/bless' },
  ]);
  unitScope.register(unitActionIcons, 'FixtureBroken', () => {
    throw new Error('broken');
  });
  unitScope.register(
    unitActionIcons,
    'FixtureNoLayers',
    () => null as unknown as IconLayer[]
  );

  let broken: IconLayer[] = [],
    noLayers: IconLayer[] = [];

  const seen = logged(() => {
    broken = layers('FixtureBroken');
    noLayers = layers('FixtureNoLayers');
  });

  check(
    "a plugin's order is drawn with its own picture",
    JSON.stringify(layers('FixtureBless')) ===
      JSON.stringify([{ type: 'image', path: 'fixture/bless' }])
  );
  check(
    'an order whose picture gives no layers is drawn as the unit, and said',
    noLayers[0]?.type === 'unit' &&
      seen.error.some((line) => line.includes('FixtureNoLayers'))
  );
  check(
    'an order whose picture fails is drawn as the unit, and said',
    broken.length === 1 &&
      broken[0]!.type === 'unit' &&
      seen.error.some((line) => line.includes('FixtureBroken'))
  );

  // Where an add-on's order is listed on the card (#2140).
  const listed = (name: string) =>
      unitButtons({
        _: 'Settlers',
        actions: [{ _: name }],
        actionsForNeighbours: {},
        improvements: [],
        tile: { units: [] },
      } as unknown as Unit)[0]!,
    signature = () => unitButtonsSignature(null, [listed('FixtureHolySite')]),
    unregistered = signature();

  check(
    "a plugin's order with no group is listed as special",
    listed('FixtureHolySite').group === 'special'
  );

  unitScope.register(unitActionGroups, 'FixtureHolySite', {
    group: 'terrain',
  });

  check(
    "a plugin's order is listed in the group it gives, and the buttons drawn again",
    listed('FixtureHolySite').group === 'terrain' &&
      listed('BuildMine').group === 'terrain' &&
      listed('Fortify').group === 'orders' &&
      listed('FoundCity').group === 'special' &&
      signature() !== unregistered
  );
  check(
    'a group the card has not is refused',
    throws(() =>
      unitScope.register(unitActionGroups, 'FixtureShrine', {
        group: 'faith' as UnitButtonGroup,
      })
    ) !== null && !unitActionGroups.has('FixtureShrine')
  );

  unitScope.dispose();

  check(
    "leaving the game takes the plugin's keys and pictures out",
    JSON.stringify(keyToActions()) === before &&
      !unitActionIcons.has('FixtureBless') &&
      !unitActionGroups.has('FixtureHolySite') &&
      layers('FixtureBless')[0]?.type === 'unit'
  );
}

// Reports (#166): the built-in ones as the menu and the keys had them, and a plugin's.
{
  check(
    'the built-in reports, their names, groups and keys, in order',
    JSON.stringify(reportEntries.entries()) ===
      JSON.stringify([
        [
          'cityStatus',
          {
            label: 'GameMenu.city-status',
            group: 'reports',
            key: 'F1',
            everyones: false,
          },
        ],
        [
          'militaryReport',
          {
            label: 'GameMenu.military-report',
            group: 'reports',
            key: 'F2',
            everyones: false,
          },
        ],
        [
          'intelligenceReport',
          {
            label: 'GameMenu.intelligence-report',
            group: 'reports',
            key: 'F3',
            everyones: false,
          },
        ],
        [
          'happinessReport',
          {
            label: 'GameMenu.happiness-report',
            group: 'reports',
            key: 'F4',
            everyones: false,
          },
        ],
        [
          'tradeReport',
          {
            label: 'GameMenu.trade-report',
            group: 'reports',
            key: 'F5',
            everyones: false,
          },
        ],
        [
          'scienceReport',
          {
            label: 'GameMenu.science-report',
            group: 'reports',
            key: 'F6',
            everyones: false,
          },
        ],
        [
          'wondersReport',
          {
            label: 'GameMenu.wonders-report',
            group: 'reports',
            key: 'F7',
            everyones: true,
            needs: 'wonders',
          },
        ],
        [
          'topCities',
          {
            label: 'GameMenu.top-cities',
            group: 'reports',
            key: 'F8',
            everyones: true,
          },
        ],
        [
          'civilizationScore',
          {
            label: 'GameMenu.civilization-score',
            group: 'reports',
            key: 'F9',
            everyones: false,
          },
        ],
        [
          'civilopedia',
          {
            label: 'GameMenu.civilopedia',
            group: 'reference',
            key: '?',
            everyones: true,
          },
        ],
      ])
  );
  check(
    "each built-in report's key is the one its window's eyebrow shows",
    (
      [
        ['cityStatus', 'city-status'],
        ['militaryReport', 'military-report'],
        ['intelligenceReport', 'intelligence-report'],
        ['happinessReport', 'happiness-report'],
        ['tradeReport', 'trade-report'],
        ['scienceReport', 'science-report'],
        ['wondersReport', 'wonders-report'],
        ['topCities', 'top-cities-report'],
        ['civilizationScore', 'civilization-score-report'],
      ] as [string, string][]
    ).every(
      ([id, windowClass]) =>
        reportEntries.get(id)?.key === windowKey(windowClass)
    )
  );
  check(
    'every built-in report has an opener',
    reportEntries.entries().every(([id]) => reportOpeners.has(id))
  );

  const reportScope = new GameScope(),
    before = JSON.stringify(reportEntries.entries()),
    opened: unknown[] = [],
    context = { player: {}, portal: {}, transport: {} } as ReportContext;

  registerReport(reportScope, 'fixtureFaith', {
    label: 'Fixture.faith',
    group: 'reports',
    key: 'F10',
    open: (given) => {
      opened.push(given);

      return null;
    },
  });

  check(
    "a plugin's report is opened by its key, with what it's opened with",
    reportForKey('F10') === 'fixtureFaith' &&
      (openReport('fixtureFaith', context), opened[0] === context)
  );

  registerReport(reportScope, 'fixtureRelics', {
    label: 'Fixture.relics',
    group: 'reference',
    key: 'k',
    open: () => null,
  });

  check(
    "a unit's order can't take a key a report has",
    throws(() =>
      reportScope.register(unitActionKeys, 'FixtureKneel', { key: 'k' })
    ) !== null && !unitActionKeys.has('FixtureKneel')
  );

  for (const [description, entry] of [
    ["a built-in report's key", { key: 'F1' }],
    ["a unit's order's key", { key: 's' }],
    ['a key that moves a unit', { key: 'ArrowUp' }],
    ['Escape', { key: 'Escape' }],
    ['Shift', { key: 'Shift' }],
    ['Control', { key: 'Control' }],
    ["the game's own key", { key: 'c' }],
    ["a group there isn't", { group: 'sidebar' }],
    ['no label', { label: '' }],
    ['an opener that is no function', { open: 1 }],
    ['everyones that is no yes or no', { everyones: 'yes' }],
  ] as [string, object][]) {
    check(
      `${description} is refused for a report, adding neither half`,
      throws(() =>
        registerReport(reportScope, 'fixtureMisplaced', {
          label: 'Fixture.misplaced',
          group: 'reports',
          open: () => null,
          ...entry,
        } as unknown as Parameters<typeof registerReport>[2])
      ) !== null &&
        !reportEntries.has('fixtureMisplaced') &&
        !reportOpeners.has('fixtureMisplaced')
    );
  }

  check(
    "a plugin's report named like one of the game's commands can't take its key",
    throws(() =>
      registerReport(reportScope, 'findCity', {
        label: 'Fixture.findCity',
        group: 'reports',
        key: '/',
        open: () => null,
      })
    ) !== null && !reportEntries.has('findCity')
  );

  // A watcher changing the view.
  const own = new Window('Own', '<p>Own</p>'),
    all = new Window('All', '<p>All</p>');

  registerReport(reportScope, 'fixtureOwn', {
    label: 'Fixture.own',
    group: 'reports',
    open: () => own,
  });
  registerReport(reportScope, 'fixtureAll', {
    label: 'Fixture.all',
    group: 'reference',
    everyones: true,
    open: () => all,
  });
  openReport('fixtureOwn', context);
  openReport('fixtureAll', context);
  closeViewWindows();

  check(
    "a report closes as the view changes, and a reference that's the same in every view stays",
    !own.element().isConnected && all.element().isConnected
  );
  all.close();

  // Given back by a plugin with no types: not a window, and nothing to close.
  registerReport(reportScope, 'fixtureLater', {
    label: 'Fixture.later',
    group: 'reports',
    open: (() => Promise.resolve(null)) as unknown as ReportOpener,
  });

  const later = logged(() => openReport('fixtureLater', context));

  check(
    "an opener that gives back a promise isn't an error, and doesn't stop the view's windows closing",
    later.error.length === 0 && throws(() => closeViewWindows()) === null
  );

  const closed: string[] = [];

  for (const [id, close] of [
    [
      'fixtureStuck',
      () => {
        throw new Error('stuck');
      },
    ],
    ['fixtureAfter', () => closed.push('after')],
  ] as [string, () => void][]) {
    registerReport(reportScope, id, {
      label: 'Fixture.stuck',
      group: 'reports',
      open: () => ({ close, on: () => {} }),
    });
    openReport(id, context);
  }

  const stuck = logged(() => closeViewWindows());

  check(
    'a report that fails to close is logged once, and the others close',
    stuck.error.length === 1 &&
      closed.join() === 'after' &&
      logged(() => closeViewWindows()).error.length === 0
  );

  // Something that's no window, closed by the player before the view changes.
  let closes = 0,
    onClosed = (): void => {};

  registerReport(reportScope, 'fixtureHandle', {
    label: 'Fixture.handle',
    group: 'reports',
    open: () => ({
      close: () => {
        closes++;
        onClosed();
      },
      on: (_event, listener) => {
        onClosed = listener;
      },
    }),
  });
  openReport('fixtureHandle', context);
  onClosed();
  closeViewWindows();

  const closedAlready = closes;

  openReport('fixtureHandle', context);
  closeViewWindows();
  closeViewWindows();

  check(
    "a report that's no window closes once as the view changes, and not at all once it has said it's closed",
    closedAlready === 0 && closes === 1
  );

  // One that closes another as it closes: that one isn't closed again.
  let nested = 0,
    nestedClosed = (): void => {};

  const nestedReport: Opened = {
    close: () => {
      nested++;
      nestedClosed();
    },
    on: (_event, listener) => {
      nestedClosed = listener;
    },
  };

  closeWithView({ close: () => nestedReport.close(), on: () => {} });
  closeWithView(nestedReport);
  closeViewWindows();

  check('a report another one closed is closed once', nested === 1);

  registerReport(reportScope, 'fixtureBroken', {
    label: 'Fixture.broken',
    group: 'reports',
    open: () => {
      throw new Error('broken');
    },
  });

  const seen = logged(() => openReport('fixtureBroken', context));

  check(
    'a report that fails to open is said, and nothing more',
    seen.error.some((line) => line.includes('fixtureBroken'))
  );

  reportScope.dispose();

  check(
    "leaving the game takes the plugin's reports out",
    JSON.stringify(reportEntries.entries()) === before &&
      !reportOpeners.has('fixtureFaith') &&
      reportForKey('F10') === null
  );
}

// What an action does may fail once it's under way, as one that asks the worker first may (#2180).
const failsLater = async (): Promise<void> => {
  // One with nothing that draws it (#2184): an orb the size of its panel's, with its name's initial where it has no
  //  picture, or none the art has.
  const dataScope = new GameScope();

  for (const [name, placement] of [
    ['FixtureBeside', { panel: 'secondary' }],
    ['FixtureUnpictured', { panel: 'primary', queue: 44 }],
    [
      'FixtureLost',
      {
        panel: 'primary',
        queue: 45,
        picture: { sprite: 'city/fixture-none' },
      },
    ],
  ] as [string, PlayerActionPlacement][]) {
    registerDataAction(dataScope, name, {
      ...placement,
      title: () => 'zeal',
      activate: () => {},
    });

    const button = createAction(action(name), portal, transport)!
      .element()
      .querySelector('button')!;

    await new Promise((resolve) => setTimeout(resolve, 0));
    check(
      `${name}'s orb has its initial, and its panel's size (${button.className}, ${button.textContent})`,
      button.textContent === 'Z' &&
        button.classList.contains('small') ===
          (placement.panel === 'secondary') &&
        button.classList.contains('large') === (placement.panel === 'primary')
    );
  }

  dataScope.dispose();

  const laterScope = new GameScope(),
    { error } = console,
    seen: string[] = [];

  registerPlayerAction(laterScope, 'FixtureFailsLater', {
    panel: 'secondary',
    activate: () => Promise.reject(new Error('rejected')),
    component: (playerAction) => new Action(playerAction, transport),
  });

  console.error = (...args: unknown[]) => seen.push(args.join(' '));

  const activated = activatePlayerAction(action('FixtureFailsLater'), {
    portal,
    transport,
  });

  await new Promise((resolve) => setTimeout(resolve, 0));

  console.error = error;
  laterScope.dispose();

  check(
    'one that fails later was activated, and is logged',
    activated && seen.length === 1 && seen[0]!.includes('rejected')
  );
};

failsLater().then(() => {
  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL pageRegistries (${failures.length} of ${checks} checks)\n` +
        failures.map((failure) => `  - ${failure}\n`).join('')
    );
    process.exit(1);
  }

  process.stdout.write(`PASS pageRegistries (${checks} checks)\n`);
});
