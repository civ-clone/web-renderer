// The notices the client sends the player (#449), checked with plain data: every key the notification tables in
//  `packages/worker-client/Client/notifications/` can make, what each says, who is told and who isn't, that each key has a
//  title and a body in the translations, and that the registrar listens for each event once, in the order the client
//  used to, and sends what a handler makes and nothing for `null`.

import InciteRevolt from '@civ-clone/base-unit-action-incite-revolt/InciteRevolt';
import {
  Advance as AdvanceHut,
  City as CityHut,
  Gold as GoldHut,
  Unit as UnitHut,
} from '@civ-clone/civ1-goody-hut/GoodyHuts';
import { Nomads as NomadsHut } from '@civ-clone/base-goody-hut-nomads/Nomads';
import {
  Defection,
  Discontent,
  Earthquake,
  Famine,
  Fire,
  Flood,
  Pirates,
  Plague,
  Volcano,
} from '@civ-clone/civ1-city-disaster/Disasters';
import {
  Bomber,
  Diplomat,
  Fighter,
  Nuclear,
  Settlers,
  Trireme,
  Warrior,
} from '@civ-clone/civ1-unit/Units';
import FoundsCities from '@civ-clone/base-unit-trait-founds-cities/FoundsCities';
import NonCombatant from '@civ-clone/base-unit-trait-non-combatant/NonCombatant';
import {
  NotificationContext,
  NotificationTable,
} from '@civ-clone/ui-worker-client/Client/notifications/NotificationContext';
import {
  notificationTables,
  registerNotifications,
  registrationOrder,
} from '@civ-clone/ui-worker-client/Client/notifications/registerNotifications';
import { Anarchy, Monarchy } from '@civ-clone/civ1-government/Governments';
import {
  Barracks,
  Temple,
} from '@civ-clone/civ1-city-improvement/CityImprovements';
import CityImprovement from '@civ-clone/core-city-improvement/CityImprovement';
import Part from '@civ-clone/core-spaceship/Part';
import Player from '@civ-clone/core-player/Player';
import Action from '@civ-clone/core-unit/Action';
import Unit from '@civ-clone/core-unit/Unit';
import Notification from '@civ-clone/ui-protocol/Notification';
import CityRegistry from '@civ-clone/core-city/CityRegistry';
import Effect from '@civ-clone/core-rule/Effect';
import Rule from '@civ-clone/core-rule/Rule';
import RuleRegistry from '@civ-clone/core-rule/RuleRegistry';
import { stubView } from './lib/view';
import Barbarian from '@civ-clone/base-civilization-barbarian/Barbarian';
import CityNewsCollector from '@civ-clone/ui-worker-client/Client/cityNews';
import { Pyramids } from '@civ-clone/civ1-wonder/Wonders';
import { Structural } from '@civ-clone/civ1-spaceship/Parts';
import { buildingCompleteKind } from '@civ-clone/ui-worker-client/Client/notifications/city';
import cityNotifications from '@civ-clone/ui-worker-client/Client/notifications/city';
import diplomatNotifications, {
  sabotagedBuildKind,
} from '@civ-clone/ui-worker-client/Client/notifications/diplomat';
import i18next from 'i18next';
import playerNotifications from '@civ-clone/ui-worker-client/Client/notifications/player';
import { barbarianNotifications } from '@civ-clone/ui-worker-client/Client/notifications/barbarians';
import { withPlace } from '@civ-clone/ui-worker-client/Client/notifications/place';
import unitNotifications from '@civ-clone/ui-worker-client/Client/notifications/unit';
// Civ1's worker rules, which the client asks for once it acts (#865).
import civ1Rules from '@civ-clone/ui-rules-civ1';
import CelebrateLeader from '@civ-clone/core-city-happiness/Rules/CelebrateLeader';
import { setWorkerRules } from '@civ-clone/ui-worker-client/workerRules';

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

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      'FAIL clientNotifications: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

// Each object is a name, and whatever the handlers read of it.
const named = <T = any>(
    name: string,
    properties: Record<string, unknown> = {},
    prototype: object = Object.prototype
  ): T =>
    Object.create(
      prototype,
      Object.fromEntries(
        Object.entries({ name, ...properties }).map(([key, value]) => [
          key,
          { value },
        ])
      )
    ),
  us = named('us'),
  rival = named('rival'),
  other = named('other'),
  ourCity = named('Rome', { player: () => us, tile: () => 'Rome tile' }),
  rivalCity = named('Babylon', {
    player: () => rival,
    tile: () => 'Babylon tile',
  }),
  // A unit of `player`'s, with `traits` (#1826): only those a test needs, as no rules declare any here.
  unitOf = (
    player: unknown,
    prototype: object = Settlers.prototype,
    traits: Function[] = []
  ) =>
    named(
      `${(prototype.constructor as Function).name} of ${player}`,
      {
        player: () => player,
        sourceClass: () => prototype.constructor,
        hasTrait: (Trait: Function) => traits.includes(Trait),
      },
      prototype
    ),
  // Plain values as they are, objects by name, and `{ _ }` stand-ins as they are.
  describeValue = (value: any): unknown =>
    value === null || typeof value !== 'object'
      ? value
      : // Where a notice happened (#2283), as plain coordinates.
      typeof value.x === 'number' && typeof value.y === 'number'
      ? `${value.x},${value.y}`
      : typeof value.name === 'string'
      ? value.name
      : '_' in value
      ? { _: value._ }
      : Array.isArray(value)
      ? value.map(describeValue)
      : '?',
  describe = (notification: Notification | null) =>
    notification === null
      ? null
      : [
          notification.key(),
          notification.bubble(),
          Object.fromEntries(
            Object.entries(notification.data()).map(([key, value]) => [
              key,
              describeValue(value),
            ])
          ),
        ],
  keysMade = new Set<string>();

Object.defineProperty(us, 'toString', { value: () => 'us' });
Object.defineProperty(rival, 'toString', { value: () => 'rival' });

// The context the client gives the handlers, as plain data.
type World = {
  met: unknown[];
  // The players we have an embassy with (#1840).
  embassy: unknown[];
  // The players who came into the game this turn (#2077).
  newcomers: unknown[];
  seen: unknown[];
  unitsOn: Record<string, unknown[]>;
  government: unknown;
  // Whether our new government can be chosen now (#1018).
  choiceDue: boolean;
  // The cities abandoned in the engine call under way (#969).
  abandoned: unknown[];
};

// The turn the context says it is (M2c's upgrades are told once a turn for each type).
let turn = 1;

// The notices of defenders lost, which go once the engine call they were lost in is over (#2288).
const defeatNotices: Notification[] = [],
  defenders = new CityNewsCollector(
    () => us as unknown as Player,
    (notification) => defeatNotices.push(notification)
  );

const contextOf = ({
    met = [],
    embassy = [],
    newcomers = [],
    seen = [],
    unitsOn = {},
    government = Anarchy,
    choiceDue = false,
    abandoned = [],
  }: Partial<World> = {}): NotificationContext =>
    ({
      player: () => us,
      view: stubView(() => us as unknown as Player),
      hasMet: (player: unknown) => met.includes(player),
      hasEmbassy: (player: unknown) => embassy.includes(player),
      hasSeen: (tile: unknown) => seen.includes(tile),
      unitsOn: (tile: string) => unitsOn[tile] ?? [],
      government: () => ({
        is: (Government: unknown) => Government === government,
      }),
      isNewcomer: (player: unknown) => newcomers.includes(player),
      isInterim: (government: { name: string }) =>
        government.name === Anarchy.name,
      governmentChoiceDue: () => choiceDue,
      cityNews: {
        abandoned: (city: unknown) => abandoned.includes(city),
        lostDefender: defenders.lostDefender.bind(defenders),
        shrankFor: defenders.shrankFor.bind(defenders),
      },
      turn: { value: () => turn },
    } as unknown as NotificationContext),
  handlerOf = (table: NotificationTable, event: string) => {
    const entries = table.filter(([tableEvent]) => tableEvent === event);

    if (entries.length !== 1) {
      throw new TypeError(`${entries.length} handlers for '${event}'.`);
    }

    return entries[0][1];
  },
  // What `event`'s handler in `table` makes of `args`, described.
  told =
    (table: NotificationTable) =>
    (event: string, args: unknown[], world: Partial<World> = {}) => {
      const notification = handlerOf(table, event)(contextOf(world), ...args);

      // A build complete can be two notices (#774).
      if (Array.isArray(notification)) {
        notification.forEach((notification) =>
          keysMade.add(notification.key())
        );

        return notification.map(describe);
      }

      if (notification !== null) {
        keysMade.add(notification.key());
      }

      return describe(notification);
    },
  city = told(cityNotifications),
  unit = told(unitNotifications),
  diplomat = told(diplomatNotifications),
  player = told(playerNotifications),
  // What has gone of the defenders lost, once the call is over.
  lost = async () => {
    await Promise.resolve();

    const notifications = defeatNotices.splice(0);

    notifications.forEach((notification) => keysMade.add(notification.key()));

    return notifications.map(describe);
  },
  // `unit:defeated`, and what it then tells.
  defeated = async (args: unknown[], world: Partial<World> = {}) => {
    unit('unit:defeated', args, world);

    return (await lost())[0] ?? null;
  };

(async () => {
  // city

  expect('a city we capture', city('city:captured', [ourCity, us, rival]), [
    'City.captured-by-us',
    false,
    { city: 'Rome', capturingPlayer: 'us', originalPlayer: 'rival' },
  ]);
  expect(
    'a city captured from us is its news, not this',
    city('city:captured', [rivalCity, rival, us]),
    null
  );
  expect(
    "a rival's capture of another's city",
    city('city:captured', [rivalCity, rival, other]),
    null
  );
  // A city incited to revolt is told by the incite notice alone (#1080); any other cause is a capture.
  expect(
    'a city we incite to revolt',
    city('city:captured', [
      ourCity,
      us,
      rival,
      Object.create(InciteRevolt.prototype),
    ]),
    null
  );
  expect(
    'a city we capture, with a cause that is not an incitement',
    city('city:captured', [ourCity, us, rival, {}]),
    [
      'City.captured-by-us',
      false,
      { city: 'Rome', capturingPlayer: 'us', originalPlayer: 'rival' },
    ]
  );
  // Taken from ourselves, which only the guard on whose it was keeps quiet (#503).
  expect(
    'a city of ours captured by us',
    city('city:captured', [ourCity, us, us]),
    null
  );

  expect('a city given to us', city('city:transferred', [ourCity, us, rival]), [
    'City.given-to-us',
    true,
    { city: 'Rome', player: 'us', previousPlayer: 'rival' },
  ]);
  expect('a city we give', city('city:transferred', [rivalCity, rival, us]), [
    'City.given-by-us',
    true,
    { city: 'Babylon', player: 'rival', previousPlayer: 'us' },
  ]);
  expect(
    'a city one rival gives another',
    city('city:transferred', [rivalCity, rival, other]),
    null
  );

  expect('pollution near our city', city('city:polluted', [ourCity]), [
    'City.polluted',
    false,
    { city: 'Rome' },
  ]);
  expect(
    "pollution near a rival's city",
    city('city:polluted', [rivalCity]),
    null
  );

  expect(
    'SDI protects our city',
    city('city:sdi-protected', [ourCity, unitOf(rival)]),
    ['City.sdi-protected', false, { city: 'Rome' }]
  );
  expect(
    "SDI stops our missile at a rival's city",
    city('city:sdi-protected', [rivalCity, unitOf(us)]),
    ['City.sdi-protected', false, { city: 'Babylon' }]
  );
  expect(
    'SDI between rivals',
    city('city:sdi-protected', [rivalCity, unitOf(other)]),
    null
  );

  const barracks = named('Barracks', {}, Barracks.prototype);

  expect(
    'our city cannot support an improvement',
    city('city:unsupported-improvement', [ourCity, barracks]),
    [
      'City.improvement-unsupported',
      false,
      { city: 'Rome', cityImprovement: 'Barracks' },
    ]
  );
  expect(
    "a rival's city cannot support an improvement",
    city('city:unsupported-improvement', [rivalCity, barracks]),
    null
  );

  const buildOf = (
      buildCity: unknown,
      building: unknown = null,
      dropped: unknown[] = [],
      auto: boolean = false
    ) =>
      named('build', {
        auto: () => auto,
        city: () => buildCity,
        building: () => building,
        queueDropped: () => dropped,
      }),
    pyramids = named('Pyramids', {}, Pyramids.prototype),
    builds: [string, unknown][] = [
      ['unit', unitOf(us)],
      ['wonder', pyramids],
      ['city-improvement', barracks],
      ['spaceship-part', named('Structural', {}, Structural.prototype)],
      ['other', named('Coinage')],
    ];

  builds.forEach(([kind, build]) => {
    expect(
      `our city builds a ${kind}`,
      city('city:building-complete', [buildOf(ourCity), build]),
      [
        `City.building-complete.${kind}`,
        false,
        { cityBuild: 'build', build: (build as { name: string }).name },
      ]
    );
    expect(`the kind of ${kind}`, buildingCompleteKind(build), kind);
  });

  // A city of ours that its Settlers abandon (#969): its news says so, once, so neither the Settlers nor what its queue
  //  dropped is told; a rival's abandoned city tells us nothing either, and one of ours not abandoned is told as ever.
  expect(
    'our city abandoned by its Settlers: no build complete, nor what its queue dropped',
    city(
      'city:building-complete',
      [buildOf(ourCity, null, [Warrior]), unitOf(us)],
      { abandoned: [ourCity] }
    ),
    null
  );
  expect(
    "a rival's city abandoned by its Settlers",
    city('city:building-complete', [buildOf(rivalCity), unitOf(rival)], {
      abandoned: [rivalCity],
    }),
    null
  );
  expect(
    'our Settlers built while another city is abandoned',
    city('city:building-complete', [buildOf(ourCity), unitOf(us)], {
      abandoned: [rivalCity],
    }),
    [
      'City.building-complete.unit',
      false,
      { cityBuild: 'build', build: 'Settlers of us' },
    ]
  );

  // A unit gone obsolete in the build, whose replacement the city builds with its shields (Civ2's, #2422).
  expect(
    'our city builds what replaced an obsolete unit',
    city('city:building-replaced', [
      named('build', { city: () => ourCity }),
      named('Warrior'),
      named('Pikeman'),
    ]),
    [
      'City.building-replaced',
      false,
      {
        city: 'Rome',
        item: { _: 'Warrior' },
        replacement: { _: 'Pikeman' },
      },
    ]
  );
  expect(
    "a rival's city does the same: not told",
    city('city:building-replaced', [
      named('build', { city: () => rivalCity }),
      named('Warrior'),
      named('Pikeman'),
    ]),
    null
  );

  // A build paid for and waiting, which the engine says on every turn's check while it waits (#970): a wait is a run of
  //  consecutive turns with the event for the same build and item, told on its first turn only, whatever is chosen in
  //  between; only in our cities, by kind, as a bubble, with the city, the item and the ids the page words it from.
  {
    const WAIT = 'civ1-enhanced:city/hold/settlers-until-size-two',
      clock = { turn: 1 },
      // A client's context, with the turn the engine is on.
      clientContext = () =>
        ({
          ...contextOf(),
          turn: { value: () => clock.turn },
        } as unknown as NotificationContext),
      ctx = clientContext(),
      heldHandler = handlerOf(cityNotifications, 'city:building-held'),
      waiting = (build: unknown, Item: Function, context = ctx) => {
        const notification = heldHandler(context, build, Item, [WAIT]);

        if (notification !== null && !Array.isArray(notification)) {
          keysMade.add(notification.key());
        }

        return describe(notification as Notification | null);
      },
      // Whether each turn's event, from `from` on, is told.
      toldOver = (build: unknown, Item: Function, turns: number) =>
        Array.from({ length: turns }, () => {
          clock.turn++;

          return waiting(build, Item) !== null;
        }),
      ourBuild = named('build', { city: () => ourCity }),
      rivalBuild = named('build', { city: () => rivalCity });

    expect(
      'our Settlers paid for and waiting: told on the first turn, as a bubble with the city, the item, the ids and the turn',
      waiting(ourBuild, Settlers),
      [
        'City.building-held.unit',
        true,
        { city: 'Rome', item: { _: 'Settlers' }, held: [WAIT], turn: 1 },
      ]
    );
    expect(
      'and not on the turns they go on waiting, nor again on a turn checked twice',
      [...toldOver(ourBuild, Settlers, 3), waiting(ourBuild, Settlers)],
      [false, false, false, null]
    );

    // A turn without the event (completed, cancelled, changed, or its shields lost to sabotage) ends the wait.
    clock.turn++;

    expect(
      'after a turn without waiting, waiting again: a new wait, told once',
      toldOver(ourBuild, Settlers, 2),
      [true, false]
    );
    expect(
      'waiting on another item the turn after: a new wait, told',
      toldOver(ourBuild, Barracks, 1),
      [true]
    );
    expect(
      'the same wait, for another client (as after loading a game, whose builds are all new): told once there too',
      [
        waiting(ourBuild, Barracks, clientContext())?.[0],
        waiting(named('build', { city: () => ourCity }), Barracks)?.[0],
      ],
      [
        'City.building-held.city-improvement',
        'City.building-held.city-improvement',
      ]
    );
    expect(
      "a computer player's city waiting, to a client for a human player: not told",
      waiting(rivalBuild, Settlers),
      null
    );

    expect(
      'a Wonder waiting, by kind, with the plain words for no rule of its own',
      describe(
        heldHandler(ctx, named('build', { city: () => ourCity }), Pyramids, [
          null,
        ]) as Notification | null
      ),
      [
        'City.building-held.wonder',
        true,
        {
          city: 'Rome',
          item: { _: 'Pyramids' },
          held: [null],
          turn: clock.turn,
        },
      ]
    );

    keysMade.add('City.building-held.wonder');

    [Structural, named('Coinage')].forEach((Item: any) => {
      const notification = heldHandler(
        ctx,
        named('build', { city: () => ourCity }),
        Item,
        []
      ) as Notification;

      keysMade.add(notification.key());
    });
  }

  // A military unit built again without asking (#690) isn't told of; another unit next, or a unit chosen by hand, still
  //  is. Any other unit built again is told, saying the city carries on (#1826): one that founds cities or isn't a
  //  fighting unit.
  {
    const unit = unitOf(us, Trireme.prototype),
      buildingOf = (item: unknown) => ({ item: () => item });

    expect(
      'our city carrying on with the same unit',
      city('city:building-complete', [
        buildOf(ourCity, buildingOf((unit as object).constructor)),
        unit,
      ]),
      null
    );
    [
      ['Settlers', Settlers.prototype, FoundsCities],
      ['a Diplomat', Diplomat.prototype, NonCombatant],
    ].forEach(([name, prototype, Trait]) => {
      const again = unitOf(us, prototype as object, [Trait as Function]);

      expect(
        `our city carrying on with ${name}`,
        city('city:building-complete', [
          buildOf(ourCity, buildingOf((again as object).constructor)),
          again,
        ]),
        [
          'City.building-complete.unit-again',
          false,
          { cityBuild: 'build', build: (again as { name: string }).name },
        ]
      );
    });
    expect(
      'our city going on to something else',
      city('city:building-complete', [
        buildOf(ourCity, buildingOf(Barracks)),
        unit,
      ]),
      [
        'City.building-complete.unit',
        false,
        { cityBuild: 'build', build: (unit as { name: string }).name },
      ]
    );
  }

  // What the queue dropped on its way to the next item (#774), after the completion: the first, by kind, and how many
  //  more. Not for a rival's city.
  expect(
    'our queue dropped a Wonder, and one more',
    city('city:building-complete', [
      buildOf(ourCity, null, [Pyramids, Barracks]),
      barracks,
    ]),
    [
      [
        'City.building-complete.city-improvement',
        false,
        { cityBuild: 'build', build: (barracks as { name: string }).name },
      ],
      [
        'City.queue-dropped.wonder',
        false,
        { city: 'Rome', item: { _: 'Pyramids' }, more: 1 },
      ],
    ]
  );
  (
    [
      ['unit', Trireme],
      ['city-improvement', Barracks],
      ['spaceship-part', Structural],
      ['other', class Coinage {}],
    ] as [string, { name: string }][]
  ).forEach(([kind, Item]) =>
    expect(
      `our queue dropped a ${kind}`,
      (
        city('city:building-complete', [
          buildOf(ourCity, null, [Item]),
          barracks,
        ]) as any
      )?.[1]?.[0],
      `City.queue-dropped.${kind}`
    )
  );
  // A city on Auto that can no longer build its item goes on to its queue (#787), and is told what that dropped. Not a
  //  build cancelled any other way, or one not on Auto, whose `queueDropped` is still what the last completion dropped.
  expect(
    'our city on Auto lost its build, and its queue dropped a Wonder',
    city('city:building-cancelled', [
      buildOf(ourCity, null, [Pyramids], true),
      pyramids,
      'unavailable',
    ]),
    [
      'City.queue-dropped.wonder',
      false,
      { city: 'Rome', item: { _: 'Pyramids' }, more: 0 },
    ]
  );
  expect(
    'our city on Auto lost its build, and its queue dropped nothing',
    city('city:building-cancelled', [
      buildOf(ourCity, null, [], true),
      pyramids,
      'unavailable',
    ]),
    null
  );
  expect(
    'a build cancelled by its player: an old drop is not told again',
    city('city:building-cancelled', [
      buildOf(ourCity, null, [Pyramids], true),
      pyramids,
      'cancelled',
    ]),
    null
  );
  expect(
    'a city not on Auto lost its build: its queue is left alone',
    city('city:building-cancelled', [
      buildOf(ourCity, null, [Pyramids]),
      pyramids,
      'unavailable',
    ]),
    null
  );
  expect(
    "a rival's city on Auto lost its build",
    city('city:building-cancelled', [
      buildOf(rivalCity, null, [Barracks], true),
      pyramids,
      'unavailable',
    ]),
    null
  );

  expect(
    "a rival's queue",
    city('city:building-complete', [
      buildOf(rivalCity, null, [Barracks]),
      barracks,
    ]),
    null
  );

  expect(
    "a rival's wonder in a city we have seen",
    city('city:building-complete', [buildOf(rivalCity), pyramids], {
      seen: ['Babylon tile'],
    }),
    [
      'Wonder.building-complete.other-player.known',
      false,
      { city: 'Babylon', build: 'Pyramids' },
    ]
  );
  expect(
    "a rival's wonder in a city we have not seen",
    city('city:building-complete', [buildOf(rivalCity), pyramids]),
    [
      'Wonder.building-complete.other-player.unknown',
      false,
      { build: 'Pyramids' },
    ]
  );
  expect(
    "a rival's build that is not a wonder",
    builds
      .filter(([kind]) => kind !== 'wonder')
      .map(([, build]) =>
        city('city:building-complete', [buildOf(rivalCity), build], {
          seen: ['Babylon tile'],
        })
      ),
    [null, null, null, null]
  );

  expect(
    'a wonder of ours obsolete',
    city('wonder:obsolete', [pyramids, ourCity]),
    ['Wonder.obsolete', true, { city: 'Rome', wonder: 'Pyramids' }]
  );
  expect(
    "a rival's wonder obsolete",
    city('wonder:obsolete', [pyramids, rivalCity]),
    null
  );

  const gunpowder = named('Gunpowder');

  expect(
    'an improvement obsolete for us, with none to remove',
    city('city-improvement:obsolete', [us, gunpowder, Barracks, []]),
    [
      'CityImprovement.obsolete',
      true,
      { advance: 'Gunpowder', improvement: 'Barracks' },
    ]
  );
  expect(
    'an improvement obsolete for a rival',
    city('city-improvement:obsolete', [rival, gunpowder, Barracks, []]),
    null
  );

  [
    ['city:civil-disorder', 'City.civil-disorder'],
    ['city:order-restored', 'City.order-restored'],
    ['city:leader-celebration', 'City.leader-celebration'],
    ['city:leader-celebration-ended', 'City.leader-celebration-ended'],
  ].forEach(([event, key]) => {
    expect(`${event} in our city`, city(event, [ourCity]), [
      key,
      false,
      { city: 'Rome' },
    ]);
    expect(`${event} in a rival's city`, city(event, [rivalCity]), null);
  });

  // unit

  expect(
    "a rival's nuclear attack",
    unit('unit:nuclear-detonation', [unitOf(rival, Nuclear.prototype), 'tile']),
    ['Unit.nuclear-attack', false, { player: 'rival' }]
  );
  expect(
    'our own nuclear attack',
    unit('unit:nuclear-detonation', [unitOf(us, Nuclear.prototype), 'tile']),
    null
  );

  expect(
    'our ship lost at sea',
    unit('unit:lost-at-sea', [unitOf(us, Trireme.prototype)]),
    ['Unit.lost-at-sea', false, { unit: 'Trireme of us' }]
  );
  [Bomber, Fighter, Nuclear].forEach((UnitType) =>
    expect(
      `our ${UnitType.name} out of fuel`,
      unit('unit:lost-at-sea', [unitOf(us, UnitType.prototype)]),
      ['Unit.out-of-fuel', false, { unit: `${UnitType.name} of us` }]
    )
  );
  expect(
    "a rival's unit lost",
    unit('unit:lost-at-sea', [unitOf(rival, Trireme.prototype)]),
    null
  );

  // M2b (#1007): Civ2's fuel, airlifts, promotions, missile defence and a city's lost defender.
  expect(
    'our aircraft out of fuel, as the engine says',
    unit('unit:out-of-fuel', [unitOf(us, Fighter.prototype)]),
    ['Unit.out-of-fuel', false, { unit: 'Fighter of us' }]
  );
  expect(
    "a rival's aircraft out of fuel",
    unit('unit:out-of-fuel', [unitOf(rival, Fighter.prototype)]),
    null
  );
  expect(
    'our airlift shot down by a rival we have met',
    unit('unit:airlift-shot-down', [unitOf(us, Warrior.prototype), rival], {
      met: [rival],
    }),
    [
      'Unit.airlift-shot-down',
      false,
      { unit: 'Warrior of us', player: 'rival' },
    ]
  );
  expect(
    'our airlift shot down by a rival we have not met',
    unit('unit:airlift-shot-down', [unitOf(us, Warrior.prototype), rival]),
    ['Unit.airlift-shot-down.unmet', false, { unit: 'Warrior of us' }]
  );
  expect(
    "a rival's airlift shot down",
    unit('unit:airlift-shot-down', [unitOf(rival, Warrior.prototype), us]),
    null
  );
  expect(
    'our unit promoted, as news that needn’t stop play',
    unit('unit:promoted', [unitOf(us, Warrior.prototype)]),
    ['Unit.promoted', true, { unit: 'Warrior of us' }]
  );
  expect(
    "a rival's unit promoted",
    unit('unit:promoted', [unitOf(rival, Warrior.prototype)]),
    null
  );

  // M2c's (#1007): units upgraded in place, one notice for each old and new type a turn, for the client's context.
  const upgradeContext = contextOf(),
    upgraded = (...args: unknown[]) =>
      describe(
        handlerOf(unitNotifications, 'unit:upgraded')(
          upgradeContext,
          ...args
        ) as Notification | null
      );

  expect(
    'our units upgraded: one notice for each old type and new type in a turn',
    [
      upgraded(unitOf(us, Warrior.prototype), Warrior, Bomber),
      upgraded(unitOf(us, Warrior.prototype), Warrior, Bomber),
      upgraded(unitOf(us, Trireme.prototype), Trireme, Bomber),
      upgraded(unitOf(rival, Warrior.prototype), Warrior, Bomber),
      // Upgraded to its own type, as the original does for a veteran: nothing to tell.
      upgraded(unitOf(us, Fighter.prototype), Fighter, Fighter),
    ],
    [
      [
        'Unit.upgraded',
        true,
        { unit: 'Warrior of us', from: { _: 'Warrior' }, to: { _: 'Bomber' } },
      ],
      null,
      [
        'Unit.upgraded',
        true,
        { unit: 'Trireme of us', from: { _: 'Trireme' }, to: { _: 'Bomber' } },
      ],
      null,
      null,
    ]
  );

  keysMade.add('Unit.upgraded');

  // base-unit-upgrade 0.2 gives the cause: a Wonder's upgrade names the Wonder, grouped as before.
  class LeonardosWorkshop {}

  const wonderCause = { kind: 'wonder', Wonder: LeonardosWorkshop };

  expect(
    'our units upgraded by a Wonder: the notice names it, one for each old type and new type in a turn',
    [
      upgraded(unitOf(us, Settlers.prototype), Settlers, Fighter, wonderCause),
      upgraded(unitOf(us, Settlers.prototype), Settlers, Fighter, wonderCause),
      upgraded(
        unitOf(rival, Settlers.prototype),
        Settlers,
        Fighter,
        wonderCause
      ),
      upgraded(unitOf(us, Fighter.prototype), Fighter, Fighter, wonderCause),
      upgraded(unitOf(us, Trireme.prototype), Trireme, Fighter, {
        kind: 'paid',
        cost: 40,
      }),
    ],
    [
      [
        'Unit.upgraded.wonder',
        true,
        {
          unit: 'Settlers of us',
          from: { _: 'Settlers' },
          to: { _: 'Fighter' },
          wonder: { _: 'LeonardosWorkshop' },
        },
      ],
      null,
      null,
      null,
      // One the player paid for (the Upgrades add-on's) isn't told: they asked for it.
      null,
    ]
  );

  keysMade.add('Unit.upgraded.wonder');

  // The notice is worded by its cause, so two causes of the same upgrade in a turn are both told (#2036).
  expect(
    'units upgraded without a Wonder and by one, from and to the same types: a notice for each',
    [
      upgraded(unitOf(us, Settlers.prototype), Settlers, Trireme),
      upgraded(unitOf(us, Settlers.prototype), Settlers, Trireme, wonderCause),
      upgraded(unitOf(us, Settlers.prototype), Settlers, Trireme, wonderCause),
    ].map((told) => told?.[0] ?? null),
    ['Unit.upgraded', 'Unit.upgraded.wonder', null]
  );
  turn = 2;

  expect(
    'and again the next turn',
    (
      upgraded(unitOf(us, Warrior.prototype), Warrior, Bomber) as unknown[]
    )?.[0],
    'Unit.upgraded'
  );

  turn = 1;

  // A captured city's plunder is its news, told after the capture (`clientCityNews`, #1612).
  expect(
    'Partisans, told to the loser and the captor',
    [
      city('city:partisans', [ourCity, us, [1, 2], rival]),
      city('city:partisans', [rivalCity, rival, [1, 2, 3], us]),
      city('city:partisans', [rivalCity, rival, [1], other]),
    ],
    [
      ['City.partisans', false, { city: 'Rome', count: 2 }],
      ['City.partisans-against-us', false, { city: 'Babylon', count: 3 }],
      null,
    ]
  );
  // Civ1's city disasters (#150): in full to the owner, the headline to a player who has seen the city, and nothing to
  //  one who hasn't.
  const library = named('Library', { _: 'Library' }),
    disasterIn = (city: unknown) => [
      new Earthquake(city as any, library),
      new Fire(city as any, library),
      new Plague(city as any, 2),
      new Flood(city as any, 2),
      new Volcano(city as any, 3),
      new Famine(city as any, 3),
      new Pirates(city as any),
      new Discontent(city as any, 'riot', Temple),
      new Discontent(city as any, 'corruption', null),
      new Discontent(city as any, 'scandal', Temple),
    ];

  expect(
    'a disaster in our city',
    disasterIn(ourCity).map((disaster) =>
      city('city:disaster', [ourCity, disaster])
    ),
    [
      [
        'City.disaster.Earthquake',
        false,
        { city: 'Rome', cityImprovement: 'Library' },
      ],
      [
        'City.disaster.Fire',
        false,
        { city: 'Rome', cityImprovement: 'Library' },
      ],
      ['City.disaster.Plague', false, { city: 'Rome', lost: 2 }],
      ['City.disaster.Flood', false, { city: 'Rome', lost: 2 }],
      ['City.disaster.Volcano', false, { city: 'Rome', lost: 3 }],
      ['City.disaster.Famine', false, { city: 'Rome', lost: 3 }],
      ['City.disaster.Pirates', false, { city: 'Rome' }],
      [
        'City.disaster.Discontent.riot',
        false,
        { city: 'Rome', demand: { _: 'Temple' } },
      ],
      ['City.disaster.Discontent.corruption.taxes', false, { city: 'Rome' }],
      [
        'City.disaster.Discontent.scandal',
        false,
        { city: 'Rome', demand: { _: 'Temple' } },
      ],
    ]
  );
  expect(
    "a disaster in a rival's city we've seen",
    disasterIn(rivalCity).map((disaster) =>
      city('city:disaster', [rivalCity, disaster], { seen: ['Babylon tile'] })
    ),
    [
      'Earthquake',
      'Fire',
      'Plague',
      'Flood',
      'Volcano',
      'Famine',
      'Pirates',
      'riot',
      'corruption',
      'scandal',
    ].map((name) => [`City.disaster.seen.${name}`, true, { city: 'Babylon' }])
  );
  expect(
    "a disaster in a rival's city we haven't seen",
    disasterIn(rivalCity).map((disaster) =>
      city('city:disaster', [rivalCity, disaster])
    ),
    disasterIn(rivalCity).map(() => null)
  );
  expect(
    'a disaster the client does not know',
    city('city:disaster', [ourCity, named('Meteor')]),
    null
  );
  // The rest, ours with lower taxes, so that every key is made.
  (['riot', 'scandal'] as const).forEach((kind) =>
    city('city:disaster', [ourCity, new Discontent(ourCity as any, kind, null)])
  );
  city('city:disaster', [
    ourCity,
    new Discontent(ourCity as any, 'corruption', Temple),
  ]);

  // A city that goes over to a happier one's player (#123): told to its owner, to whoever has seen it, and to the
  //  player it goes over to. The city it admires is named only to a player who owns it or has seen it (#43).
  const thirdCity = named('Nineveh', {
    player: () => other,
    tile: () => 'Nineveh tile',
  });

  expect(
    'a city of ours that admires a rival city we have seen, and one we have not',
    [
      city(
        'city:disaster',
        [ourCity, new Defection(ourCity as any, rivalCity as any)],
        { seen: ['Babylon tile'] }
      ),
      city('city:disaster', [
        ourCity,
        new Defection(ourCity as any, rivalCity as any),
      ]),
    ],
    [
      ['City.disaster.Defection', false, { city: 'Rome', admired: 'Babylon' }],
      ['City.disaster.Defection.unseen', false, { city: 'Rome' }],
    ]
  );

  expect(
    'a rival city that admires ours, seen or not',
    [
      city(
        'city:disaster',
        [rivalCity, new Defection(rivalCity as any, ourCity as any)],
        { seen: ['Babylon tile'] }
      ),
      city('city:disaster', [
        rivalCity,
        new Defection(rivalCity as any, ourCity as any),
      ]),
    ],
    [
      [
        'City.disaster.seen.Defection',
        true,
        { city: 'Babylon', admired: 'Rome' },
      ],
      [
        'City.disaster.seen.Defection',
        true,
        { city: 'Babylon', admired: 'Rome' },
      ],
    ]
  );

  expect(
    "a rival city that admires another's: both seen, only the rival's seen, and neither",
    [
      city(
        'city:disaster',
        [rivalCity, new Defection(rivalCity as any, thirdCity as any)],
        { seen: ['Babylon tile', 'Nineveh tile'] }
      ),
      city(
        'city:disaster',
        [rivalCity, new Defection(rivalCity as any, thirdCity as any)],
        { seen: ['Babylon tile'] }
      ),
      city(
        'city:disaster',
        [rivalCity, new Defection(rivalCity as any, thirdCity as any)],
        { seen: ['Nineveh tile'] }
      ),
    ],
    [
      [
        'City.disaster.seen.Defection',
        true,
        { city: 'Babylon', admired: 'Nineveh' },
      ],
      ['City.disaster.seen.Defection.unseen', true, { city: 'Babylon' }],
      null,
    ]
  );

  expect(
    "a meltdown in our city, and none for a rival's",
    [
      city('city:nuclear-meltdown', [ourCity]),
      city('city:nuclear-meltdown', [rivalCity]),
    ],
    [['City.nuclear-meltdown', false, { city: 'Rome' }], null]
  );

  const apollo = named('ApolloProgram', { _: 'ApolloProgram' });

  expect(
    'the whole map revealed: ours, by a met player, by an unmet one',
    [
      city('wonder:apollo-revealed', [apollo, ourCity]),
      city('wonder:apollo-revealed', [apollo, rivalCity], { met: [rival] }),
      city('wonder:apollo-revealed', [apollo, rivalCity]),
    ],
    [
      [
        'Wonder.apollo-revealed.ours',
        false,
        { city: 'Rome', wonder: 'ApolloProgram' },
      ],
      [
        'Wonder.apollo-revealed',
        false,
        { wonder: 'ApolloProgram', player: 'rival' },
      ],
      ['Wonder.apollo-revealed.unmet', false, { wonder: 'ApolloProgram' }],
    ]
  );

  // Its class comes, as it isn't built (#2440).
  const Unbuilt = class Pyramids {};

  expect(
    'a Wonder almost finished: by a met player, by an unmet one, and none of ours',
    [
      city('wonder:almost-built', [Unbuilt, rivalCity], { met: [rival] }),
      city('wonder:almost-built', [Unbuilt, rivalCity]),
      city('wonder:almost-built', [Unbuilt, ourCity]),
    ],
    [
      ['Wonder.almost-built', false, { player: 'rival', wonder: 'Pyramids' }],
      ['Wonder.almost-built.unmet', false, { wonder: 'Pyramids' }],
      null,
    ]
  );

  // Growth while celebrating (Civ2's rapture growth): told only under rules that ask for it, so not under Civ1's.
  expect(
    "a city's growth while celebrating, under Civ1's rules",
    city('city:grow', [ourCity, CelebrateLeader]),
    null
  );

  setWorkerRules({ ...civ1Rules, celebrationGrowthNotice: true });

  expect(
    "a city's growth while celebrating, under rules that tell it; not its everyday growth, nor a rival's",
    [
      city('city:grow', [ourCity, CelebrateLeader]),
      city('city:grow', [ourCity, undefined]),
      city('city:grow', [rivalCity, CelebrateLeader]),
    ],
    [['City.celebration-growth', true, { city: 'Rome' }], null, null]
  );

  setWorkerRules(civ1Rules);

  const ourMissile = unitOf(us, Nuclear.prototype),
    rivalMissile = unitOf(rival, Nuclear.prototype);

  expect(
    'our nuclear attack stopped by a missile defence',
    unit('unit:nuclear-stopped', [ourMissile, 'tile']),
    ['Unit.nuclear-stopped.ours', false, { unit: 'Nuclear of us' }]
  );
  expect(
    "a rival's nuclear attack stopped",
    unit('unit:nuclear-stopped', [rivalMissile, 'tile']),
    ['Unit.nuclear-stopped', false, { player: 'rival' }]
  );
  expect(
    "and its detonation isn't told as nuclear weapons used",
    unit('unit:nuclear-detonation', [rivalMissile, 'tile']),
    null
  );

  const attackOn = (city: { tile: () => unknown }, by: unknown) =>
      named(
        `attack by ${by}`,
        { to: () => city.tile(), unit: () => by },
        Action.prototype
      ),
    rivalAttacker = unitOf(rival, Warrior.prototype),
    attack = attackOn(ourCity, rivalAttacker);

  expect(
    'our city shrinks as its defender loses an attack',
    unit('city:shrink', [ourCity, attack]),
    ['City.shrink-defender-lost', true, { city: 'Rome' }]
  );
  expect(
    'and once only for the attack, by whichever rule shrinks it again',
    unit('city:shrink', [ourCity, attack]),
    null
  );

  const secondAttack = attackOn(ourCity, rivalAttacker);

  expect(
    'a battle won is recorded, telling of our unit lost, by a rival not met (#2283, #59)',
    await defeated([
      unitOf(us, Warrior.prototype),
      rivalAttacker,
      secondAttack,
    ]),
    [
      'Unit.defeated.unmet',
      true,
      { unit: 'Warrior of us', by: { _: 'Warrior' } },
    ]
  );

  // A tile, which says where it is.
  const battlefield = named('battlefield', { x: () => 3, y: () => 4 }),
    attackAt = (by: unknown) =>
      named(
        `attack by ${by}`,
        { to: () => battlefield, unit: () => by },
        Action.prototype
      ),
    ourDefender = unitOf(us, Warrior.prototype),
    // Not the attacker above, whose last win the shrinking city below reads.
    raider = unitOf(rival, Warrior.prototype);

  expect(
    'our unit lost defending, to a rival met, where we have seen (#2283)',
    await defeated([ourDefender, raider, attackAt(raider)], {
      met: [rival],
      seen: [battlefield],
    }),
    [
      'Unit.defeated',
      true,
      {
        unit: 'Warrior of us',
        by: { _: 'Warrior' },
        at: '3,4',
        player: 'rival',
      },
    ]
  );
  expect(
    'and once only, though Civ2 says so twice',
    await defeated([ourDefender, raider, attackAt(raider)], {
      met: [rival],
      seen: [battlefield],
    }),
    null
  );
  expect(
    'with no place where we have not seen it',
    await defeated([unitOf(us, Warrior.prototype), raider, attackAt(raider)], {
      met: [rival],
    }),
    [
      'Unit.defeated',
      true,
      { unit: 'Warrior of us', by: { _: 'Warrior' }, player: 'rival' },
    ]
  );
  // Where the barbarians landed (Copilot on #2284), not the city they're near.
  expect(
    'barbarians landing near our city, where they landed',
    // The barbarians' notices aren't among the keys checked above, so the handler is called directly.
    describe(
      handlerOf(barbarianNotifications, 'barbarians:landed')(
        contextOf({ seen: [battlefield] }),
        rival,
        ourCity,
        battlefield
      ) as Notification
    ),
    ['Barbarians.landing', false, { city: 'Rome', at: '3,4' }]
  );

  // A build's city and a goody hut say where they are too (Copilot on #2284).
  const hutTile = named('hut', { x: () => 8, y: () => 9 }),
    placed = (data: object) =>
      describe(
        withPlace(
          contextOf({ seen: [battlefield, hutTile] }),
          new Notification('Fixture', data)
        )
      );

  expect(
    "a build is placed at its city's tile",
    placed({
      cityBuild: named('build', {
        city: () => named('Ur', { tile: () => battlefield }),
      }),
    }),
    ['Fixture', false, { cityBuild: 'build', at: '3,4' }]
  );
  expect(
    'a goody hut at its own',
    placed({ goodyHut: named('hut outcome', { tile: () => hutTile }) }),
    ['Fixture', false, { goodyHut: 'hut outcome', at: '8,9' }]
  );
  expect(
    'and nothing where it was never seen',
    placed({
      goodyHut: named('hidden', {
        tile: () => named('elsewhere', { x: () => 0, y: () => 0 }),
      }),
    }),
    ['Fixture', false, { goodyHut: 'hidden' }]
  );

  expect(
    'our unit lost attacking, which we saw',
    await defeated([ourDefender, raider, attackAt(ourDefender)]),
    null
  );
  expect(
    "a rival's unit lost to ours",
    await defeated([raider, ourDefender, attackAt(ourDefender)]),
    null
  );
  expect(
    'a unit lost with no attack (a rule set of its own)',
    await defeated([ourDefender, raider]),
    null
  );
  expect(
    'our city shrinks for the unit that won (Civ2)',
    unit('city:shrink', [ourCity, rivalAttacker]),
    ['City.shrink-defender-lost', true, { city: 'Rome' }]
  );
  expect(
    'and the attack itself is told no more',
    unit('city:shrink', [ourCity, secondAttack]),
    null
  );
  expect(
    'a unit that won no battle here (a nuclear detonation)',
    unit('city:shrink', [ourCity, rivalMissile]),
    null
  );
  // A defender lost in a city that shrinks for it is one notice, by the attack or the unit that won it (#2288).
  for (const [name, cause, met, key] of [
    ['the attack (Civ1)', 'attack', [], 'Unit.defeated.unmet.shrunk'],
    ['the unit that won (Civ2)', 'winner', [rival], 'Unit.defeated.shrunk'],
  ] as const) {
    const winner = unitOf(rival, Warrior.prototype),
      onCity = attackOn(ourCity, winner),
      context = contextOf({ met: [...met], seen: [ourCity.tile()] });

    handlerOf(unitNotifications, 'unit:defeated')(
      context,
      unitOf(us, Warrior.prototype),
      winner,
      onCity
    );

    const shrunk = handlerOf(unitNotifications, 'city:shrink')(
      context,
      ourCity,
      cause === 'attack' ? onCity : winner
    );

    expect(
      `one notice for the defender and the citizen lost, by ${name}`,
      [
        shrunk,
        (await lost()).map((told) => [
          told?.[0],
          (told?.[2] as { city?: unknown }).city,
        ]),
      ],
      [null, [[key, 'Rome']]]
    );
  }

  expect(
    'our city shrinks from famine',
    unit('city:shrink', [ourCity, 'FoodExhausted']),
    null
  );
  expect(
    "a rival's city shrinks as its defender loses",
    unit('city:shrink', [
      rivalCity,
      attackOn(rivalCity, unitOf(us, Warrior.prototype)),
    ]),
    null
  );

  expect(
    'our city cannot support a unit',
    unit('unit:unsupported', [ourCity, unitOf(us)]),
    ['City.unit-unsupported', false, { city: 'Rome', unit: 'Settlers of us' }]
  );
  expect(
    "a rival's city cannot support a unit",
    unit('unit:unsupported', [rivalCity, unitOf(rival)]),
    null
  );

  expect(
    'our trade route',
    unit('unit:trade-route-established', [us, ourCity, rivalCity, 'Silk', 80]),
    [
      'Unit.trade-route-established',
      false,
      { bonus: 80, city: 'Babylon', goods: 'Silk', home: 'Rome' },
    ]
  );
  expect(
    "a rival's trade route",
    unit('unit:trade-route-established', [
      rival,
      rivalCity,
      ourCity,
      'Silk',
      80,
    ]),
    null
  );

  const hut = named('hut', { tile: () => 'hut tile' });

  [AdvanceHut, CityHut, GoldHut, NomadsHut, UnitHut].forEach((Action) => {
    const action = named(Action.name, {}, Action.prototype);

    expect(
      `our unit finds a hut: ${Action.name}`,
      unit('goody-hut:action-performed', [hut, action], {
        unitsOn: { 'hut tile': [unitOf(rival), unitOf(us)] },
      }),
      [
        `GoodyHut.action-performed.${Action.name}`,
        false,
        { goodyHut: 'hut', action: Action.name },
      ]
    );
  });
  expect(
    'our unit finds gold: how much, as the hut says (M2a, #1008: 50 in Civilization, 25 to 200 in Civilization II)',
    unit(
      'goody-hut:action-performed',
      [hut, named('Gold', { _amount: 100 }, GoldHut.prototype)],
      {
        unitsOn: { 'hut tile': [unitOf(us)] },
      }
    ),
    [
      'GoodyHut.action-performed.Gold',
      false,
      { goodyHut: 'hut', action: 'Gold', amount: 100 },
    ]
  );
  {
    // A real outcome holds its game's registries (#1044): the notice carries its name, not it, so none of them.
    const rules = new RuleRegistry(),
      cities = new CityRegistry();

    rules.register(
      ...Array.from(
        { length: 200 },
        (_, index) => new Rule(`test:rule/${index}`, new Effect(() => index))
      )
    );

    const finder = unitOf(us),
      outcome = new CityHut(hut as never, finder as never, cities, rules),
      notification = handlerOf(unitNotifications, 'goody-hut:action-performed')(
        contextOf({ unitsOn: { 'hut tile': [finder] } }),
        hut,
        outcome
      ) as Notification,
      sent = JSON.stringify(notification.toPlainObject());

    expect(
      "a hut's notice names its outcome and carries none of its registries (#1044)",
      [
        notification.data().action,
        sent.includes('test:rule/'),
        sent.length < 2000,
      ],
      ['City', false, true]
    );
  }
  expect(
    "a rival's unit finds a hut",
    unit(
      'goody-hut:action-performed',
      [hut, named('Gold', {}, GoldHut.prototype)],
      {
        unitsOn: { 'hut tile': [unitOf(rival)] },
      }
    ),
    null
  );

  // diplomat

  const bronze = named('BronzeWorking');

  expect(
    'an advance stolen from us',
    diplomat('player:advance-stolen', [rival, us, bronze]),
    [
      'Diplomat.advance-stolen',
      false,
      { advance: 'BronzeWorking', thief: 'rival' },
    ]
  );
  expect(
    'an advance we steal',
    diplomat('player:advance-stolen', [us, rival, bronze]),
    [
      'Diplomat.advance-stolen',
      false,
      { advance: 'BronzeWorking', thief: 'us' },
    ]
  );
  expect(
    'an advance stolen between rivals',
    diplomat('player:advance-stolen', [rival, other, bronze]),
    null
  );

  // #972: only the thief is told its Diplomat found nothing, as v474.05 tells it.
  expect(
    'nothing new found to steal by our Diplomat',
    diplomat('city:no-technology-found', [rivalCity, us]),
    ['Diplomat.no-technology-found', false, { city: 'Babylon' }]
  );
  expect(
    'nothing new found to steal in our city',
    diplomat('city:no-technology-found', [ourCity, rival]),
    null
  );

  expect(
    'an improvement of ours sabotaged',
    diplomat('city:sabotaged', [
      ourCity,
      rival,
      Object.create(CityImprovement.prototype, {
        sourceClass: { value: () => Barracks },
      }),
    ]),
    [
      'Diplomat.sabotaged.improvement',
      false,
      { city: 'Rome', improvement: 'Barracks' },
    ]
  );

  [
    ['.unit', Settlers],
    ['.wonder', Pyramids],
    ['.city-improvement', Barracks],
    ['.spaceship-part', Structural],
  ].forEach(([suffix, BuildType]) =>
    expect(
      `production of a ${suffix} we sabotage`,
      diplomat('city:sabotaged', [rivalCity, us, BuildType]),
      [
        `Diplomat.sabotaged.production${suffix}`,
        false,
        { city: 'Babylon', build: { _: (BuildType as Function).name } },
      ]
    )
  );
  // What a sabotaged city was building, as the kind its name is translated under (#503): a class of a unit, a wonder (a
  //  `CityImprovement` too, so it is asked about first), an improvement or a spaceship part, and nothing for anything
  //  else, the classes those are made from and an instance included.
  expect(
    'the kind of build sabotaged',
    [
      Settlers,
      Pyramids,
      Barracks,
      Structural,
      Unit,
      CityImprovement,
      Part,
      Object.create(Settlers.prototype),
      'Settlers',
      null,
      undefined,
    ].map((target) => sabotagedBuildKind(target)),
    [
      '.unit',
      '.wonder',
      '.city-improvement',
      '.spaceship-part',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ]
  );
  expect(
    'production of nothing sabotaged',
    diplomat('city:sabotaged', [ourCity, rival, null]),
    ['Diplomat.sabotaged.production', false, { city: 'Rome', build: { _: '' } }]
  );
  expect(
    'sabotage between rivals',
    diplomat('city:sabotaged', [rivalCity, other, Settlers]),
    null
  );

  expect('our city incited', diplomat('city:incited', [ourCity, rival, us]), [
    'Diplomat.incited',
    false,
    { city: 'Rome', inciter: 'rival', originalPlayer: 'us' },
  ]);
  expect('a city we incite', diplomat('city:incited', [rivalCity, us, rival]), [
    'Diplomat.incited',
    false,
    { city: 'Babylon', inciter: 'us', originalPlayer: 'rival' },
  ]);
  expect(
    'incitement between rivals',
    diplomat('city:incited', [rivalCity, other, rival]),
    null
  );

  // A city that goes over to the barbarians declares independence (#1712).
  const barbarians = named('barbarians', {
    civilization: () => Object.create(Barbarian.prototype),
  });

  expect(
    'our city going over to the barbarians, told beside End Turn as a captured one is',
    diplomat('city:incited', [ourCity, barbarians, us]),
    [
      'Diplomat.incited.independence',
      true,
      { city: 'Rome', inciter: 'barbarians', originalPlayer: 'us' },
    ]
  );

  expect(
    'our unit bribed',
    diplomat('unit:bribed', [unitOf(rival), rival, us]),
    [
      'Diplomat.unit-bribed',
      false,
      { briber: 'rival', previousOwner: 'us', unit: 'Settlers' },
    ]
  );
  expect(
    'a unit we bribe',
    diplomat('unit:bribed', [unitOf(us), us, rival]),
    null
  );

  // player

  class FutureTechnology {}

  const future = named('FutureTechnology', {
      sourceClass: () => FutureTechnology,
    }),
    researchOf = (researcher: unknown, starting: unknown[] = []) =>
      named('research', {
        player: () => researcher,
        startingAdvances: () => starting,
        complete: () => [
          new FutureTechnology(),
          named('Alphabet'),
          new FutureTechnology(),
        ],
      });

  expect(
    'our research complete, numbered',
    player('player:research-complete', [researchOf(us), future]),
    [
      'Player.research-complete',
      false,
      { playerResearch: 'research', advance: 'FutureTechnology', number: 2 },
    ]
  );
  // What we start with isn't told as a discovery: an advance marked as a starting advance, and any given before the
  //  first turn, as a rule set's help for a poor start is (#1646).
  expect(
    'a starting advance of ours',
    player('player:research-complete', [researchOf(us, [future]), future]),
    null
  );

  turn = 0;

  expect(
    'an advance of ours before the first turn',
    player('player:research-complete', [researchOf(us), future]),
    null
  );

  turn = 1;

  expect(
    "a rival's research complete",
    player('player:research-complete', [researchOf(rival), future]),
    null
  );

  // Under rules with ages (#1076): ours told, by name, and a rival's not.
  class Classical {}
  class Medieval {}

  expect(
    'our civilization entering a new age',
    player('player:age-reached', [researchOf(us), Medieval, Classical]),
    ['Player.age-reached', false, { age: 'Medieval', previous: 'Classical' }]
  );
  expect(
    "a rival's new age",
    player('player:age-reached', [researchOf(rival), Medieval, Classical]),
    null
  );

  expect('retirement draws near', player('game:retirement-warning', []), [
    'Game.retirement-warning',
    false,
    { player: 'us' },
  ]);

  expect(
    'our own defeat is the ending, not a notice',
    player('player:defeated', [us, rival], { met: [rival] }),
    null
  );
  expect(
    'a civilization we met defeated by one we met',
    player('player:defeated', [rival, other], { met: [rival, other] }),
    ['Player.defeated.by', false, { defeatedPlayer: 'rival', player: 'other' }]
  );
  expect(
    'a civilization we met defeated by one we have not',
    player('player:defeated', [rival, other], { met: [rival] }),
    [
      'Player.defeated.unknown',
      false,
      { defeatedPlayer: 'rival', player: null },
    ]
  );
  expect(
    'a civilization we met defeated by no one',
    player('player:defeated', [rival, null], { met: [rival] }),
    [
      'Player.defeated.unknown',
      false,
      { defeatedPlayer: 'rival', player: null },
    ]
  );
  expect(
    'a civilization we have not met defeated by one we met',
    player('player:defeated', [rival, other], { met: [other] }),
    ['Player.defeated.unmet-by', false, { player: 'other' }]
  );
  expect(
    'a civilization we have not met defeated by one we have not',
    player('player:defeated', [rival, other]),
    ['Player.defeated.unmet', false, { player: null }]
  );

  expect(
    'our government collapses into Anarchy',
    player('player:government:collapsed', [us, ourCity]),
    ['Player.government-collapsed', false, { city: 'Rome' }]
  );
  expect(
    'our government collapses with the Pyramids, into Anarchy with the choice due at once',
    player('player:government:collapsed', [us, ourCity], {
      choiceDue: true,
    }),
    ['Player.government-collapsed.pyramids', false, { city: 'Rome' }]
  );
  expect(
    "a rival's government collapses",
    player('player:government:collapsed', [rival, rivalCity]),
    null
  );

  // Another civilization's government, through an embassy (#1840).
  const governmentOf = (Government: Function) => ({
    name: Government.name,
    sourceClass: () => Government,
  });

  expect(
    'a rival we have an embassy with falls into Anarchy',
    player(
      'player:government:changed',
      [rival, governmentOf(Anarchy), governmentOf(Monarchy)],
      {
        met: [rival],
        embassy: [rival],
      }
    ),
    ['Player.government-overthrown', false, { player: 'rival' }]
  );
  expect(
    'a rival we have an embassy with comes out of Anarchy',
    player(
      'player:government:changed',
      [rival, governmentOf(Monarchy), governmentOf(Anarchy)],
      {
        met: [rival],
        embassy: [rival],
      }
    ),
    [
      'Player.government-changed',
      false,
      { player: 'rival', government: 'Monarchy' },
    ]
  );
  expect(
    "a rival's new government, with no embassy",
    player(
      'player:government:changed',
      [rival, governmentOf(Monarchy), governmentOf(Anarchy)],
      {
        met: [rival],
      }
    ),
    null
  );
  expect(
    'our own new government is no news',
    player(
      'player:government:changed',
      [us, governmentOf(Monarchy), governmentOf(Anarchy)],
      {
        embassy: [rival],
      }
    ),
    null
  );

  expect(
    'a rival choosing the government it already had, and one given its first as it splits from another, are no news',
    [governmentOf(Monarchy), null].map((previous) =>
      player(
        'player:government:changed',
        [rival, governmentOf(Monarchy), previous],
        { met: [rival], embassy: [rival] }
      )
    ),
    [null, null]
  );

  expect(
    'nor the government of those it split from, given to a civil war’s rebels after their first',
    player(
      'player:government:changed',
      [rival, governmentOf(Monarchy), governmentOf(Anarchy)],
      { met: [rival], embassy: [rival], newcomers: [rival] }
    ),
    null
  );

  turn = 0;
  expect(
    'the government a rival is given as the game is set up',
    player(
      'player:government:changed',
      [rival, governmentOf(Anarchy), governmentOf(Monarchy)],
      {
        embassy: [rival],
      }
    ),
    null
  );
  turn = 1;

  expect(
    'a civilization we met comes back',
    player('player:respawned', [other, rival], { met: [rival] }),
    ['Player.respawned', true, { defeatedPlayer: 'rival' }]
  );
  expect(
    'a civilization we had not met comes back',
    player('player:respawned', [other, rival]),
    ['Player.respawned.unmet', true, {}]
  );

  expect(
    'a part of a spaceship we know of',
    player('player:spaceship:part-built', [rival], { met: [rival] }),
    ['Spaceship.part-built', false, { player: 'rival' }]
  );
  expect(
    'a part of a spaceship we do not know of',
    player('player:spaceship:part-built', [rival]),
    ['Spaceship.part-built.unmet', false, {}]
  );
  expect(
    'a part of our own spaceship',
    player('player:spaceship:part-built', [us]),
    null
  );

  expect(
    'our spaceship in flight lost',
    player('player:spaceship:lost', [us, true]),
    ['Spaceship.returned', false, { player: 'us' }]
  );
  expect(
    'a spaceship being built by a civilization we met, cancelled',
    player('player:spaceship:lost', [rival, false], { met: [rival] }),
    ['Spaceship.cancelled', false, { player: 'rival' }]
  );
  expect(
    'a spaceship of a civilization we have not met, lost',
    player('player:spaceship:lost', [rival, true]),
    null
  );

  expect('our spaceship lands', player('player:spaceship:landed', [us]), [
    'Player.spaceship-landed',
    false,
    { player: 'us' },
  ]);
  expect(
    "a rival's spaceship lands",
    player('player:spaceship:landed', [rival]),
    null
  );

  const peace = named('Peace', { players: () => [us, rival] });

  expect(
    'our declaration expired',
    player('player:declaration-expired', [us, peace]),
    [
      'Player.declaration-expired',
      false,
      { player: 'us', declaration: 'Peace', enemy: 'rival' },
    ]
  );
  expect(
    "a rival's declaration expired",
    player('player:declaration-expired', [rival, peace]),
    null
  );
  expect(
    'our declaration broken by the rival',
    player('player:declaration-expired', [us, peace, rival]),
    [
      'Player.declaration-expired',
      false,
      { player: 'us', declaration: 'Peace', enemy: 'rival' },
    ]
  );
  // Civ1's sneak attack (#2283): the first battle after a peace a computer player only pretended to keep.
  const sneakAttack = named(
    'sneak attack',
    { to: () => battlefield, unit: () => raider },
    Action.prototype
  );

  expect(
    'a sneak attack on us, where we have seen',
    player('player:sneak-attacked', [us, rival, sneakAttack], {
      seen: [battlefield],
    }),
    ['Player.sneak-attacked', false, { player: 'rival', at: '3,4' }]
  );
  expect(
    'a sneak attack on a rival',
    player('player:sneak-attacked', [rival, us, sneakAttack]),
    null
  );

  expect(
    'our declaration broken by us (#641)',
    player('player:declaration-expired', [us, peace, us]),
    [
      'Player.declaration-broken',
      false,
      { player: 'us', declaration: 'Peace', enemy: 'rival' },
    ]
  );

  // Every key the tables can make was made above.

  const everyKey = [
    'City.building-complete.city-improvement',
    'City.building-complete.other',
    'City.building-complete.spaceship-part',
    'City.building-complete.unit',
    'City.building-complete.unit-again',
    'City.building-complete.wonder',
    'City.building-held.city-improvement',
    'City.building-held.other',
    'City.building-held.spaceship-part',
    'City.building-held.unit',
    'City.building-held.wonder',
    'City.building-replaced',
    'City.captured-by-us',
    'City.celebration-growth',
    'City.civil-disorder',
    'City.disaster.Defection',
    'City.disaster.Defection.unseen',
    'City.disaster.Discontent.corruption',
    'City.disaster.Discontent.corruption.taxes',
    'City.disaster.Discontent.riot',
    'City.disaster.Discontent.riot.taxes',
    'City.disaster.Discontent.scandal',
    'City.disaster.Discontent.scandal.taxes',
    'City.disaster.Earthquake',
    'City.disaster.Famine',
    'City.disaster.Fire',
    'City.disaster.Flood',
    'City.disaster.Pirates',
    'City.disaster.Plague',
    'City.disaster.Volcano',
    'City.disaster.seen.Defection',
    'City.disaster.seen.Defection.unseen',
    'City.disaster.seen.Earthquake',
    'City.disaster.seen.Famine',
    'City.disaster.seen.Fire',
    'City.disaster.seen.Flood',
    'City.disaster.seen.Pirates',
    'City.disaster.seen.Plague',
    'City.disaster.seen.Volcano',
    'City.disaster.seen.corruption',
    'City.disaster.seen.riot',
    'City.disaster.seen.scandal',
    'City.given-by-us',
    'City.given-to-us',
    'City.improvement-unsupported',
    'City.leader-celebration',
    'City.leader-celebration-ended',
    'City.nuclear-meltdown',
    'City.order-restored',
    'City.partisans',
    'City.partisans-against-us',
    'City.polluted',
    'City.queue-dropped.city-improvement',
    'City.queue-dropped.other',
    'City.queue-dropped.spaceship-part',
    'City.queue-dropped.unit',
    'City.queue-dropped.wonder',
    'City.sdi-protected',
    'City.shrink-defender-lost',
    'City.unit-unsupported',
    'CityImprovement.obsolete',
    'Diplomat.advance-stolen',
    'Diplomat.incited',
    'Diplomat.incited.independence',
    'Diplomat.no-technology-found',
    'Diplomat.sabotaged.improvement',
    'Diplomat.sabotaged.production',
    'Diplomat.sabotaged.production.city-improvement',
    'Diplomat.sabotaged.production.spaceship-part',
    'Diplomat.sabotaged.production.unit',
    'Diplomat.sabotaged.production.wonder',
    'Diplomat.unit-bribed',
    'Game.retirement-warning',
    'GoodyHut.action-performed.Advance',
    'GoodyHut.action-performed.City',
    'GoodyHut.action-performed.Gold',
    'GoodyHut.action-performed.Nomads',
    'GoodyHut.action-performed.Unit',
    'Player.age-reached',
    'Player.declaration-broken',
    'Player.declaration-expired',
    'Player.defeated.by',
    'Player.defeated.unknown',
    'Player.defeated.unmet',
    'Player.defeated.unmet-by',
    'Player.government-changed',
    'Player.government-collapsed',
    'Player.government-collapsed.pyramids',
    'Player.government-overthrown',
    'Player.research-complete',
    'Player.respawned',
    'Player.respawned.unmet',
    'Player.sneak-attacked',
    'Player.spaceship-landed',
    'Spaceship.cancelled',
    'Spaceship.part-built',
    'Spaceship.part-built.unmet',
    'Spaceship.returned',
    'Unit.airlift-shot-down',
    'Unit.airlift-shot-down.unmet',
    'Unit.defeated',
    'Unit.defeated.shrunk',
    'Unit.defeated.unmet',
    'Unit.defeated.unmet.shrunk',
    'Unit.lost-at-sea',
    'Unit.nuclear-attack',
    'Unit.nuclear-stopped',
    'Unit.nuclear-stopped.ours',
    'Unit.out-of-fuel',
    'Unit.promoted',
    'Unit.trade-route-established',
    'Unit.upgraded',
    'Unit.upgraded.wonder',
    'Wonder.almost-built',
    'Wonder.almost-built.unmet',
    'Wonder.apollo-revealed',
    'Wonder.apollo-revealed.ours',
    'Wonder.apollo-revealed.unmet',
    'Wonder.building-complete.other-player.known',
    'Wonder.building-complete.other-player.unknown',
    'Wonder.obsolete',
  ];

  expect('every key is made', [...keysMade].sort(), everyKey);

  // Each has a title and a body in the translations, as the notice window reads them.

  await i18next.init({ lng: 'en', defaultNS: 'default', ns: ['default'] });

  // Every translation file there is for `en`, as the app loads them.
  await import('../ui/lib/strings');
  await import('../../translations/civ1-city/en');
  await import('../../translations/civ1-city-improvement/en');
  await import('../../translations/civ1-civilization/en');
  await import('../../translations/civ1-difficulty/en');
  await import('../../translations/civ1-diplomacy/en');
  await import('../../translations/civ1-government/en');
  await import('../../translations/civ1-science/en');
  await import('../../translations/civ1-spaceship/en');
  await import('../../translations/civ1-trade-rate/en');
  await import('../../translations/civ1-unit/en');
  await import('../../translations/civ1-wonder/en');
  await import('../../translations/civ1-world/en');

  expect(
    'every key has a title and a body',
    everyKey.flatMap((key) =>
      ['title', 'body']
        .filter(
          (part) => !i18next.exists(`${key}.${part}`, { ns: 'notification' })
        )
        .map((part) => `${key}.${part}`)
    ),
    []
  );

  // registerNotifications

  const tableEvents = notificationTables.flat().map(([event]) => event);

  expect(
    'each event is in one table, once',
    tableEvents.filter((event, i) => tableEvents.indexOf(event) !== i),
    []
  );
  expect(
    'and in the registration order, which has nothing else',
    [...tableEvents].sort(),
    [...registrationOrder].sort()
  );

  const listening: [string, (...args: any[]) => void][] = [],
    engine = {
      on: (event: string, listener: (...args: any[]) => void) =>
        listening.push([event, listener]),
      off: (event: string, listener: (...args: any[]) => void) =>
        listening.splice(
          listening.findIndex(
            ([listeningEvent, listeningListener]) =>
              listeningEvent === event && listeningListener === listener
          ),
          1
        ),
    },
    emit = (event: string, ...args: unknown[]) =>
      listening
        .filter(([listeningEvent]) => listeningEvent === event)
        .forEach(([, listener]) => listener(...args)),
    notified: unknown[] = [],
    // A city of ours on a tile we have seen, whose notices say where it is (#2283).
    urTile = named('Ur tile', { x: () => 5, y: () => 6 }),
    ur = named('Ur', { player: () => us, tile: () => urTile }),
    dispose = registerNotifications(engine as any, {
      ...contextOf({ seen: [urTile] }),
      notifier: {
        notify: (notification: Notification) =>
          notified.push(describe(notification)),
      },
    });

  // As a list of its own, so that two swapped in `registrationOrder` are told (#503).
  expect(
    'one listener per event, in the order the client registered them',
    listening.map(([event]) => event),
    [
      'city:captured',
      'city:transferred',
      'unit:nuclear-detonation',
      'city:polluted',
      'city:sdi-protected',
      'unit:lost-at-sea',
      'unit:nuclear-stopped',
      'unit:out-of-fuel',
      'unit:airlift-shot-down',
      'unit:promoted',
      'unit:defeated',
      'city:shrink',
      'unit:unsupported',
      'city:unsupported-improvement',
      'unit:trade-route-established',
      'player:advance-stolen',
      'city:no-technology-found',
      'city:sabotaged',
      'city:incited',
      'unit:bribed',
      'city:building-complete',
      'city:building-cancelled',
      'city:building-held',
      'city:building-replaced',
      'player:research-complete',
      'player:age-reached',
      'wonder:obsolete',
      'city-improvement:obsolete',
      'goody-hut:action-performed',
      'game:retirement-warning',
      'player:defeated',
      'city:civil-disorder',
      'city:order-restored',
      'player:government:collapsed',
      'city:leader-celebration',
      'city:leader-celebration-ended',
      'city:grow',
      'city:partisans',
      'city:nuclear-meltdown',
      'wonder:apollo-revealed',
      'wonder:almost-built',
      'unit:upgraded',
      'player:respawned',
      'player:spaceship:part-built',
      'player:spaceship:lost',
      'player:spaceship:landed',
      'player:declaration-expired',
      'player:sneak-attacked',
      'player:government:changed',
      'barbarians:landed',
      'barbarians:uprising',
      'barbarians:ransom',
      'city:disaster',
      // Civilization's own, after the shared ones (#125).
      'player:civil-war',
      'world:global-warming-warning',
      'world:global-warming',
    ]
  );

  emit('city:polluted', ourCity);
  emit('city:polluted', rivalCity);
  emit('game:retirement-warning');
  emit('city:polluted', ur);

  expect('a notice is sent for each handler that makes one', notified, [
    ['City.polluted', false, { city: 'Rome' }],
    ['Game.retirement-warning', false, { player: 'us' }],
    // Where it happened, from its city, on a tile we have seen (#2283).
    ['City.polluted', false, { city: 'Ur', at: '5,6' }],
  ]);

  dispose();

  expect('disposing stops every listener', listening, []);

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL clientNotifications (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS clientNotifications (${checks} checks)\n`);
})().catch((error) => {
  process.stderr.write(`FAIL clientNotifications: ${error.stack ?? error}\n`);
  process.exit(1);
});
