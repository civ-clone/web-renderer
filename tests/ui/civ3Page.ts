// What Civilization III's page part (#2548) adds for the orders only its game has: what the city screen offers to do
//  with a city's people, the keys and pictures of its guns' and aircraft's orders, and the words of its notices.

// Must stay first: modules read `document` as they load.
import {
  conditionText,
  subjectLine,
} from '@civ-clone/ui-reports/components/lib/requirements';
import * as CityImprovementRequirements from '@civ-clone/civ3/city-improvement/Requirements';
import * as SmallWonders from '@civ-clone/civ3/wonder/SmallWonders';
import * as SpaceshipRequirements from '@civ-clone/civ3/spaceship/Requirements';
import * as UnitRequirements from '@civ-clone/civ3/unit/Requirements';
import * as WonderRequirements from '@civ-clone/civ3/wonder/Requirements';
import {
  Condition,
  Requirement,
} from '@civ-clone/core-requirement/Requirement';
import noticeCategory from '@civ-clone/ui-interface-modern/components/lib/noticeCategory';
import './lib/dom';
import './lib/interfaces';

import '@civ-clone/ui-tileset-civ1';
import { City } from '@civ-clone/ui-protocol/types';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { citySections } from '@civ-clone/ui-city/components/lib/citySections';
import {
  applyInterface,
  currentInterface,
} from '@civ-clone/ui-platform/lib/interfaceMode';
import { interactionLabel } from '@civ-clone/ui-client/lib/interactionLabels';
import i18next from 'i18next';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { orderMarks } from '@civ-clone/ui-assets/lib/unitActionIcon';
import page from '@civ-clone/ui-page-civ3/page';
import resources, {
  ToldResources,
  openResources,
  resourceLines,
} from '@civ-clone/ui-page-civ3/resources';
import { linksFrom } from '@civ-clone/ui-client/lib/noticeLinks';
import {
  AgentOrder,
  ToldAgents,
  ToldRival,
  cityLines,
  openEspionage,
  rivalLines,
  rivalTable,
  stillStands,
} from '@civ-clone/ui-page-civ3/espionage';
import type Transport from '@civ-clone/ui-client/Transport';
import type { ShownLine } from '@civ-clone/ui-client/lib/shownLines';
import { peopleOrderLines } from '@civ-clone/ui-city/components/lib/peopleOrders';
import { activatePlayerAction } from '@civ-clone/ui-client/lib/playerActionBehaviours';
import { messages } from '@civ-clone/ui-client/lib/messages';
import { choiceList } from '@civ-clone/ui-client/lib/choiceList';
import {
  actionTargetNames,
  performWithPrompts,
} from '@civ-clone/ui-client/lib/unitActionPrompts';
import {
  neighbourOrders,
  targetedActions,
} from '@civ-clone/ui-client/lib/unitActions';
import { playerActions } from '@civ-clone/ui-client/lib/playerActions';
import { attitudeName } from '@civ-clone/ui-client/lib/relations';
import { noticeText } from '@civ-clone/ui-client/lib/noticeText';
import { specialistKinds } from '@civ-clone/ui-client/lib/specialists';
import { unitLabel } from '@civ-clone/ui-client/lib/unitLabel';
import ActiveUnitController from '@civ-clone/ui-client/game/ActiveUnitController';
import unitOrderWindows from '@civ-clone/ui-game/lib/unitOrderWindows';
import { topologyFor } from '@civ-clone/ui-client/lib/topologyFor';
import { unitActionKeys } from '@civ-clone/ui-client/lib/unitActionKeys';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL civ3Page: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const expect = (what: string, actual: unknown, expected: unknown): void => {
  const [was, wanted] = [actual, expected].map((value) =>
    JSON.stringify(value)
  );

  checks++;

  if (was !== wanted) {
    failures.push(`${what}: ${was}, not ${wanted}`);
  }
};

(async () => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  addFormatters(i18next);
  await import('../../src/js/translations');

  // The city's people.
  const sent: unknown[] = [],
    transport = {
      send: (...args: unknown[]) => sent.push(args),
    } as never,
    linesOf = (peopleOrders?: unknown) =>
      peopleOrderLines(
        { id: 'City-1', peopleOrders } as unknown as City,
        {
          transport,
        },
        'civ3'
      ) as { label: string; confirm: { body: string }; run: () => void }[],
    both = linesOf({ hurry: 2, draft: { _: 'Rifleman' } });

  expect(
    'nothing to order',
    [linesOf(), linesOf(null), linesOf({ hurry: null, draft: null })],
    [[], [], []]
  );
  expect(
    'both orders',
    both.map(({ label }) => label),
    ['Finish this build with 2 citizens', 'Draft a citizen (Rifleman)']
  );
  expect(
    'one citizen',
    linesOf({ hurry: 1, draft: null }).map(({ label, confirm }) => [
      label,
      confirm.body,
    ]),
    [
      [
        'Finish this build with a citizen',
        'A citizen will be lost for good, and another will be unhappy about it for 20 turns. Finish the build?',
      ],
    ]
  );
  both.forEach(({ run }) => run());
  expect('what is sent', sent, [
    ['action', { name: 'HurryWithCitizens', id: 'City-1' }],
    ['action', { name: 'DraftCitizen', id: 'City-1' }],
  ]);

  expect(
    'what can become of the city',
    linesOf({ hurry: null, draft: null, raze: true, abandon: true }).map(
      ({ label, run }) => {
        run();

        return [label, (sent.at(-1) as [string, { name: string }])[1].name];
      }
    ),
    [
      ['Raze the city', 'RazeCity'],
      ['Abandon the city', 'AbandonCity'],
    ]
  );

  // What it registers, for its game alone.
  const registered = () => [
    [
      'Bombard',
      'Rebase',
      'AirSuperiority',
      'FormArmy',
      'JoinArmy',
      'FinishBuild',
      'StartAgeOfScience',
      'NuclearAttack',
      'FoundColony',
      'Reconnaissance',
      'PrecisionStrike',
      'StealthAttack',
      'StealthBombard',
      'ArmyPillage',
      'BuildOutpost',
      'BuildRadarTower',
      'BuildAirfield',
      'BuildBarricade',
    ].map((name) => [
      unitActionKeys.get(name)?.key ?? null,
      orderMarks.get(`civ3-${name}`) !== undefined,
    ]),
    [
      'DraftCitizen',
      'HurryWithCitizens',
      'RazeCity',
      'AbandonCity',
      'Mobilise',
      'TellToLeave',
    ].map((name) => playerActions.get(name)?.panel ?? null),
    citySections.get('people') !== undefined,
    unitActionKeys.get('UpgradeUnit')?.key ?? null,
    ['CivilEngineer', 'Policeman'].map(
      (name) => specialistKinds.get(name)?.order ?? null
    ),
  ];
  const scope = new GameScope();

  page(scope);
  expect('registered', registered(), [
    [
      ['b', true],
      ['R', true],
      ['A', true],
      ['A', true],
      ['J', true],
      ['H', true],
      ['A', true],
      ['N', true],
      ['C', true],
      ['V', true],
      ['X', true],
      ['T', true],
      ['T', true],
      ['P', true],
      ['O', true],
      ['T', true],
      ['E', true],
      ['F', true],
    ],
    [
      'elsewhere',
      'elsewhere',
      'elsewhere',
      'elsewhere',
      'secondary',
      'secondary',
    ],
    true,
    'U',
    [40, 50],
  ]);
  expect(
    'captured Workers are said to be whose they were',
    [
      unitLabel({ _: 'Workers', nationality: 'French' } as never),
      unitLabel({ _: 'Workers', nationality: null } as never),
    ],
    ['Workers (French)', 'Workers']
  );
  // A word put in the wrong namespace is never read.
  expect(
    'each British word is in place of one of ours',
    Object.entries(
      i18next.getDataByLanguage('en-GB') as Record<string, object>
    ).flatMap(([namespace, words]) => {
      const ours = i18next.getResourceBundle('en', namespace) ?? {};

      return Object.keys(words)
        .filter((key) => !(key in ours))
        .map((key) => `${namespace}:${key}`);
    }),
    []
  );

  // The windows the page's own interface would ask in: confirmed at once.
  const ordered: unknown[] = [];

  messages.provide('windows', {
    ask: ({ onYes, title }) => {
      ordered.push(title);
      onYes();

      return { close: () => {}, on: () => {} };
    },
    askText: () => ({ close: () => {}, on: () => {} }),
    tell: () => ({ close: () => {}, on: () => {} }),
  });
  activatePlayerAction({ _: 'Mobilise' } as never, {
    portal: {} as never,
    player: { id: 'Player-1' } as never,
    transport: {
      send: (...args: unknown[]) => ordered.push(args),
    } as unknown as Transport,
  });
  expect('mobilising is asked about, and says who', ordered, [
    'Mobilize for war',
    ['action', { name: 'Mobilise', id: 'Player-1' }],
  ]);

  // Whom it's said to, and whether as an order.
  const told = ['ask', 'order'].flatMap((how) => {
    ordered.length = 0;
    activatePlayerAction(
      {
        _: 'TellToLeave',
        telling: { id: 'Player-2', isOrder: how === 'order' },
        value: { id: 'Player-3', civilization: { _: 'Korean' } },
      } as never,
      {
        portal: {} as never,
        player: { id: 'Player-1' } as never,
        transport: {
          send: (...args: unknown[]) => ordered.push(args),
        } as unknown as Transport,
      }
    );

    return [...ordered];
  });

  expect('telling them to leave is asked about, and says whom', told, [
    'Ask the Koreans to leave our land',
    ['action', { name: 'TellToLeave', id: 'Player-2' }],
    'Order the Koreans off our land',
    ['action', { name: 'TellToLeave', id: 'Player-2' }],
  ]);
  expect(
    'agreeing to a peace says whose alliance it breaks, and is as it was where it breaks none',
    [[], ['French', 'Greek']].map((breaks) =>
      interactionLabel(
        {
          _: 'Accept',
          __: ['Resolution'],
          proposal: { _: 'OfferPeace', __: ['Proposal'] },
          breaks,
        } as never,
        true
      )
    ),
    ['Accept', 'Accept, and break our agreements with the French and Greeks']
  );
  expect(
    'joining a war that breaks one still says what else is agreed to',
    ['JoinWar', 'JoinWarWithGift'].map((kind) =>
      interactionLabel(
        {
          _: 'Accept',
          __: ['Resolution'],
          proposal: { _: kind, __: ['Proposal'] },
          breaks: ['French'],
        } as never,
        true
      )
    ),
    [
      'Declare war, and break our agreement with the French',
      'Take the gold, declare war, and break our agreement with the French',
    ]
  );
  expect(
    'whoever orders us off is named as it is put to us',
    i18next.t('ChooseFromList.trespass.leave-or-fight.body', {
      data: { player: { civilization: { _: 'Korean' } } },
    }),
    'The Koreans order our units off their land. Do we take them off it, or go to war?'
  );
  expect(
    'a stealth attack is an order for the tile beside it, on a type of unit',
    [
      neighbourOrders.has('StealthAttack'),
      ...['StealthAttack', 'StealthBombard'].map((name) =>
        actionTargetNames.get(name)?.('ModernArmor')
      ),
    ],
    [true, 'Modern Armor', 'Modern Armor']
  );

  {
    // Chosen from a list where there's more than one, for a tile further off as for one beside it.
    const tile = { id: 'Tile-2', x: 5, y: 5 },
      unit = {
        _: 'StealthBomber',
        id: 'Unit-1',
        moves: { value: 1 },
        tile: { id: 'Tile-1', x: 3, y: 3 },
        actionTargets: { StealthBombard: [tile] },
        targetChoices: {
          StealthBombard: { '5,5': ['Warrior', 'Catapult'] },
        },
      } as never,
      [order] = targetedActions(unit, tile as never),
      listed: string[][] = [],
      chosen: unknown[] = [],
      list = choiceList.current(),
      filled = currentInterface().slots.choiceList;

    choiceList.provide(filled, ((
      _title: string,
      rows: { label: string; value: string }[],
      onChoose: (value: string) => void
    ) => {
      listed.push(rows.map(({ label }) => label));
      onChoose(rows[1]!.value);

      return { close: () => {}, on: () => {} };
    }) as never);

    performWithPrompts(unit, order!, [order!], (action) =>
      chosen.push([action._, action.choice])
    );
    expect(
      'whom to bomb is asked, by name',
      [listed, chosen],
      [[['Warrior', 'Catapult']], [['StealthBombard', 'Catapult']]]
    );
    chosen.splice(0);
    performWithPrompts(
      unit,
      { ...order!, targets: ['Warrior'] },
      [order!],
      (action) => chosen.push([action._, action.choice])
    );
    expect(
      'the only one there is isn’t asked about, but is named, so that nobody else is bombed in its place',
      [listed.length, chosen],
      [1, [['StealthBombard', 'Warrior']]]
    );

    // From its button, or its key, as a player gives it: the tile is picked, and then whom to bomb there is asked.
    const orders: unknown[] = [],
      bomber = { ...(unit as object), actions: [], actionsForNeighbours: {} },
      controller = new ActiveUnitController({
        arrivalClosed: () => {},
        data: () => ({ player: { units: [bomber] } }),
        haltedUnits: {},
        map: { setActiveUnit: () => {}, showActiveUnit: () => {} },
        options: { get: (_key: string, fallback: unknown) => fallback },
        portal: { isVisible: () => true, render() {}, setCenter() {} },
        scheduleRender: () => {},
        showUnitDetails: () => {},
        transport: {
          send: (name: string, order: any) =>
            name === 'action' &&
            orders.push([order.unitAction, order.target, order.choice]),
        },
        prompts: unitOrderWindows({
          pickTile: (_accept, onPick) => onPick(tile as never),
        }),
        world: {
          get: () => tile,
          tiles: () => [tile],
          topology: () => topologyFor({ width: 9, height: 9 }),
        },
      } as never);

    controller.apply(bomber as never);
    controller.act('Unit-1', 'StealthBombard');
    expect('and from its button', orders, [
      ['StealthBombard', 'Tile-2', 'Catapult'],
    ]);
    choiceList.provide(filled, list);
  }

  scope.dispose();
  expect('left with the game', registered(), [
    [
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
      [null, false],
    ],
    [null, null, null, null, null, null],
    false,
    null,
    [null, null],
  ]);

  // Its notices, as they read.
  const by = { _: 'Bomber' },
    unit = { _: 'Tank' },
    city = { name: 'Seoul', _: 'City' };

  (
    [
      ['bombard.missed', { by }, 'Our Bomber hit nothing.'],
      [
        'bombard.building',
        { by, city, hit: { _: 'Temple' } },
        'Our Bomber destroyed a building in Seoul: Temple.',
      ],
      [
        'bombard.improvement',
        { by, hit: { _: 'Road' } },
        'Our Bomber destroyed what was built there: Road.',
      ],
      [
        'bombarded.unit',
        { by, hit: { _: 'Tank' } },
        'The enemy’s Bomber hit our Tank.',
      ],
      [
        'zone-shot',
        { by: { _: 'Catapult' }, unit },
        'An enemy Catapult fired on our Tank as it passed.',
      ],
      [
        'zone-shot.city',
        { city, unit },
        'The coastal guns of Seoul fired on our Tank as it passed.',
      ],
      [
        'resettled',
        {},
        'As the new government begins, many of our people are moved out of our cities.',
      ],
      [
        'retreated.theirs',
        { unit },
        'The enemy’s Tank got away from the battle.',
      ],
      [
        'leader.military',
        { by: { _: 'Tank' } },
        'Our Tank has won a battle that people will tell of, and a Military Leader comes forward: they can form an army in one of our cities, or finish what it builds.',
      ],
      [
        'disease',
        { city, count: 2 },
        'Disease from the land around it has killed 2 citizens of Seoul.',
      ],
      [
        'ran-out',
        { resource: { _: 'Rubber' } },
        'Our deposit of Rubber here is used up, so it no longer supplies our cities. More has been found somewhere else in the world.',
      ],
      [
        'colony.theirs',
        { player: { civilization: { _: 'Korean' } } },
        'The borders of the Koreans have reached one of our colonies, and it is lost.',
      ],
      [
        'structure.lost',
        {
          hit: { _: 'RadarTower' },
          player: { civilization: { _: 'Korean' } },
        },
        'The borders of the Koreans have reached this Radar Tower of ours, and we have lost it.',
      ],
      [
        'structure.gained.unmet',
        { hit: { _: 'Airfield' } },
        'Our borders have reached this Airfield, and it is ours.',
      ],
      [
        'ransacked',
        { city: { name: 'Seoul' } },
        'Barbarians have ransacked Seoul, and found nothing worth taking.',
      ],
      [
        'unit-disease',
        { by },
        'Our Bomber has been lost to disease from the land it was dug in on.',
      ],
      [
        'enslaved',
        { loser: { _: 'Archer' }, unit: { _: 'Workers' } },
        'From the enemy’s Archer, we have taken a unit to serve us: Workers.',
      ],
      [
        'razed.workers',
        { city, count: 2 },
        'Seoul is no more. Workers taken from its people: 2.',
      ],
      ['abandoned', { city }, 'Everybody has left Seoul.'],
      [
        'trespass.asked',
        { player: { civilization: { _: 'Korean' } } },
        'The Koreans ask us to take our units off their land. If armed units of ours stay, they may order them off.',
      ],
      [
        'trespass.left',
        { player: { civilization: { _: 'Korean' } } },
        'The Koreans have taken every unit that could leave off our land.',
      ],
      [
        'demobilised',
        {},
        'We are mobilized for war no longer. Our cities can build anything again.',
      ],
    ] as [string, object, string][]
  ).forEach(([key, data, expected]) =>
    expect(
      key,
      noticeText({ key: `Civ3.${key}`, data } as never, 'body', true),
      expected
    )
  );

  // What other games' rules have happen too.
  (
    [
      [
        'captured',
        { unit: { _: 'Workers' } },
        'With nobody to defend them, we have captured the enemy’s Workers.',
      ],
      [
        'captured.many',
        { count: 3 },
        'With nobody to defend them, we have captured 3 enemy units.',
      ],
      [
        'captured.theirs',
        { by: { _: 'Archer' }, unit: { _: 'Workers' } },
        'An enemy Archer has captured our Workers, who had nobody to defend them.',
      ],
      [
        'overrun.theirs',
        { by: { _: 'Archer' }, unit: { _: 'Catapult' } },
        'An enemy Archer has destroyed our Catapult, which had nobody to defend it.',
      ],
      [
        'unpaid',
        { gone: { _: 'Archer' } },
        'We could not pay for all of our units, and have lost one: Archer.',
      ],
      [
        'withdrawn',
        { player: { civilization: { _: 'Korean' } } },
        'Our units have left the land of the Koreans.',
      ],
    ] as [string, object, string][]
  ).forEach(([key, data, expected]) =>
    expect(
      `Units.${key}`,
      noticeText({ key: `Units.${key}`, data } as never, 'body', true),
      expected
    )
  );

  // The amount has its mark, in characters that don't show.
  expect(
    'ransacked',
    ['gold', 'shields'].map((what) =>
      noticeText(
        {
          key: `Civ3.ransacked.${what}`,
          data: { city: { name: 'Seoul' }, [what]: 12 },
        } as never,
        'body',
        true
      ).replace(/[\u{E0000}-\u{E007F}]/gu, '')
    ),
    [
      'Barbarians have ransacked Seoul, and carried off 12 gold.',
      'Barbarians have ransacked Seoul, and wrecked 12 shields of what it was building.',
    ]
  );
  // Who's in which war with whom, and who has agreed to what against whom.
  const [koreans, mongols, vikings] = ['Korean', 'Mongol', 'Viking'].map(
    (_) => ({ civilization: { _ } })
  );

  (
    [
      [
        'aid.ours',
        { victim: koreans, attacker: mongols },
        'The Mongols have attacked the Koreans. By our mutual protection pact, we are now at war with them.',
      ],
      [
        'aid.for-us',
        { protector: koreans, attacker: mongols },
        'By our mutual protection pact, the Koreans are now at war with the Mongols, who attacked us.',
      ],
      [
        'aid.for-us.unmet',
        { protector: koreans },
        'By our mutual protection pact, the Koreans are now at war with those who attacked us.',
      ],
      [
        'aid.against-us',
        { protector: koreans, victim: mongols },
        'The Koreans have a mutual protection pact with the Mongols, and are now at war with us.',
      ],
      [
        'aid.against-us.unmet',
        { protector: koreans },
        'The Koreans have a mutual protection pact with those we attacked, and are now at war with us.',
      ],
      [
        'aid.theirs',
        { protector: koreans, victim: mongols, attacker: vikings },
        'The Vikings have attacked the Mongols. By a mutual protection pact, the Koreans are now at war with the Vikings.',
      ],
      [
        'alliance.against-us',
        { one: koreans, two: mongols },
        'The Koreans and the Mongols have made a military alliance against us, and are both at war with us.',
      ],
      [
        'alliance.theirs',
        { one: koreans, two: mongols, enemy: vikings },
        'The Koreans and the Mongols have made a military alliance against the Vikings, and are both at war with them.',
      ],
      [
        'embargo.against-us',
        { one: koreans, two: mongols },
        'The Koreans and the Mongols have agreed to make no new trades in luxuries or strategic resources with us.',
      ],
      [
        'embargo.theirs',
        { one: koreans, two: mongols, enemy: vikings },
        'The Koreans and the Mongols have agreed to make no new trades in luxuries or strategic resources with the Vikings.',
      ],
      [
        'vote.inconclusive',
        { all: 5 },
        'Nobody was elected: it takes more than half of the 5 votes.',
      ],
      [
        'vote.inconclusive.ours',
        { all: 5, won: 2 },
        'Nobody was elected: it takes more than half of the 5 votes, and we had 2.',
      ],
      [
        'vote.inconclusive.most',
        { all: 5, player: mongols, won: 2 },
        'Nobody was elected: it takes more than half of the 5 votes. The Mongols came closest, with 2.',
      ],
    ] as [string, object, string][]
  ).forEach(([key, data, expected]) =>
    expect(
      key,
      noticeText({ key: `Civ3.${key}`, data } as never, 'body', true),
      expected
    )
  );

  // What a small Wonder needs, which the Civilopedia says.
  expect(
    'what small Wonders need',
    [
      ...[
        'civ3-wonder:armies-3',
        'civ3-wonder:victorious-army',
        'civ3-wonder:many-cities',
        'civ3-city-improvement:river-city',
        'civ3-city-improvement:waterside-city',
      ].map(conditionText),
      subjectLine(
        {
          id: 'civ3-wonder:city/build/several/WallStreet',
          relation: 'requires',
          subject: 'WallStreet',
          targets: [{ class: 'StockExchange' }],
          mode: 'all',
          range: 'player',
          where: null,
        } as never,
        new Map()
      ),
    ],
    [
      '3 armies',
      'an army that has won a battle',
      '7 to 18 cities, by the size of the world (10 on a Standard one)',
      'a city by a River',
      'a city on the coast or by a River',
      'Needs StockExchange in 5 cities',
    ]
  );

  // Everything the Civilopedia lists for it has words: its conditions, and each small Wonder, which is a building there.
  const conditions = [
    CityImprovementRequirements,
    SpaceshipRequirements,
    UnitRequirements,
    WonderRequirements,
  ]
    .flatMap((module) => Object.values(module).flat() as unknown[])
    .flatMap((value) =>
      value instanceof Condition
        ? [value.id]
        : value instanceof Requirement
        ? value.targets
            .filter(
              (target): target is Condition => target instanceof Condition
            )
            .map(({ id }) => id)
        : []
    );

  expect(
    'the conditions are found',
    [
      'civ3-spaceship:missing-part',
      'civ3-wonder:many-cities',
      'civ3-city-improvement:river-city',
    ].filter((id) => !conditions.includes(id)),
    []
  );
  expect(
    'conditions with no words',
    conditions.filter((id) => conditionText(id) === id),
    []
  );
  expect(
    'small Wonders with no name as a building or as a Wonder',
    Object.values(SmallWonders)
      .map(({ name }) => name)
      .filter((name) => name !== 'SmallWonder')
      .filter(
        (name) =>
          !i18next.exists(`Improvement.${name}.name`, { ns: 'city' }) ||
          !i18next.exists(`${name}.name`, { ns: 'wonder' })
      ),
    []
  );

  // A government goes by one name in a report as anywhere else, though it saves under another.
  expect(
    'governments in a report',
    ['FascismGovernment', 'FeudalismGovernment'].map((name) =>
      i18next.t(`${name}.name`, { ns: 'government' })
    ),
    ['Fascism', 'Feudalism']
  );

  // How a leader feels, in Civilization III's words, and in Civilization II's still.
  expect(
    'attitudes',
    ['gracious', 'cautious', 'furious', 8].map(attitudeName),
    ['Gracious', 'Cautious', 'Furious', 'Furious']
  );

  expect(
    'what its notices are about',
    [
      'Civ3.ransacked.gold',
      'Units.unpaid',
      'Civ3.resistance',
      'Civ3.aid.ours',
      'Civ3.alliance.theirs',
      'Civ3.embargo.against-us',
      'Civ3.vote.inconclusive',
      'Civ3.colony.ours',
    ].map((key) => noticeCategory(key)),
    [
      'military',
      'gold',
      'civics',
      'diplomacy',
      'diplomacy',
      'diplomacy',
      'diplomacy',
      null,
    ]
  );

  // Under names of its own, whatever order the words are loaded in.
  expect(
    'colony spent, and missile stopped',
    [
      ['Civ3.colony.spent', {}],
      [
        'Unit.nuclear-stopped.missile-defence',
        { player: { civilization: { _: 'Korean' } } },
      ],
      ['Unit.nuclear-stopped.missile-defence.ours', { unit }],
    ].map(([key, data]) => noticeText({ key, data } as never, 'body', true)),
    [
      'There is nothing left to work at one of our colonies, and it isn’t needed any more.',
      'A nuclear attack by the Koreans was stopped by the Strategic Missile Defense.',
      'Our Tank was stopped by the Strategic Missile Defense and lost.',
    ]
  );

  // Every game's page has these words, so what an add-on or another game says of the same things is left alone.
  expect(
    'what is not its own to say',
    [
      i18next.t('Civilopedia.text.UpgradeUnit').includes('Barracks'),
      i18next.t('Civilopedia.text.UpgradeUnit_civ3').includes('Barracks'),
      i18next.t('LeonardosWorkshop.name', { ns: 'wonder' }),
      noticeText(
        { key: 'Unit.nuclear-stopped.ours', data: { unit } } as never,
        'body',
        true
      ),
    ],
    [
      false,
      true,
      'Leonardo’s Workshop',
      'Our Tank was stopped by SDI Defense and lost.',
    ]
  );

  // Embassies and spies.
  const seoul = { id: 'City-9', name: 'Seoul', civilization: 'Korean' },
    busan = { id: 'City-10', name: 'Busan', civilization: 'Korean' },
    spiedOn: ToldRival = {
      id: 'Player-2',
      civilization: 'Korean',
      agent: 'spy',
      isWatching: true,
      missions: [
        {
          name: 'steal-map',
          city: null,
          options: [
            { caution: 'immediately', gold: 60, chance: 48 },
            { caution: 'safely', gold: 120, chance: 68 },
          ],
        },
        {
          name: 'plant-spy',
          city: null,
          options: [{ caution: 'immediately', gold: 70, chance: 50 }],
        },
        {
          name: 'investigate',
          city: seoul,
          options: [{ caution: 'immediately', gold: 50, chance: 100 }],
        },
        {
          name: 'propaganda',
          city: seoul,
          options: [{ caution: 'immediately', gold: 2400, chance: null }],
        },
        {
          name: 'investigate',
          city: busan,
          options: [{ caution: 'immediately', gold: 30, chance: 100 }],
        },
      ],
    },
    agents: ToldAgents = { rivals: [spiedOn], gold: 100, isOnTurn: true },
    orders: AgentOrder[] = [],
    order = (order: AgentOrder): void => void orders.push(order),
    commands = (lines: ShownLine[]) =>
      lines.flatMap((line) =>
        line.kind === 'command' ? [[line.label, line.disabled]] : []
      ),
    tables = (lines: ShownLine[]) =>
      lines.flatMap((line) => (line.kind === 'table' ? [line] : [])),
    chosen: string[] = [],
    ofRival = rivalLines(spiedOn, agents, order, (city, name) =>
      chosen.push(city, name)
    );

  expect('orders for a capital', commands(ofRival), [
    ['At once: 60 gold, 48% chance', false],
    // More than there is.
    ['With great care: 120 gold, 68% chance', true],
    ['Plant one for 70 gold (50% chance)', false],
  ]);
  expect(
    'cities to pick',
    tables(ofRival).flatMap(({ rows }) => rows.map(({ cells }) => cells)),
    [
      ['Seoul', 'Investigate the city, Spread propaganda'],
      ['Busan', 'Investigate the city'],
    ]
  );
  tables(ofRival)[0].rows[1].open!();
  expect('a city picked', chosen, ['City-10', 'Busan']);
  expect(
    'a lookout, and what a spy is',
    ofRival
      .slice(0, 3)
      .map((line) =>
        line.kind === 'fact'
          ? [line.label, line.value]
          : line.kind === 'text'
          ? line.text
          : line.kind
      ),
    [
      ['Treasury', '100 gold'],
      ['Our agent there', 'Spy'],
      'They caught our last spy, and are still on the lookout for another.',
    ]
  );
  expect(
    'orders for a city',
    commands(cityLines(spiedOn, 'City-9', agents, order)),
    [
      ['Investigate for 50 gold', false],
      ['Spread it for 2,400 gold', true],
    ]
  );
  cityLines(spiedOn, 'City-10', agents, order).forEach(
    (line) => line.kind === 'command' && line.run()
  );
  expect('an order', orders, [
    {
      name: 'SendAgent',
      id: 'Player-2',
      mission: 'investigate',
      city: 'City-10',
      caution: 'immediately',
      gold: 30,
      chance: 100,
    },
  ]);
  expect(
    'none out of turn',
    commands(
      cityLines(spiedOn, 'City-10', { ...agents, isOnTurn: false }, order)
    ),
    [['Investigate for 30 gold', true]]
  );
  expect(
    'everybody',
    [
      rivalTable(agents, () => {}),
      rivalTable({ ...agents, rivals: [] }, () => {}),
    ].map((lines) =>
      lines.map((line) =>
        line.kind === 'table' ? line.rows.map(({ cells }) => cells) : line.kind
      )
    ),
    [[[['Koreans', 'Spy']]], ['text']]
  );
  // An order is asked about again before it's given, as the windows stay open over a turn.
  const [standing] = orders,
    given: unknown[] = [];
  let answer: ToldAgents = agents;
  const dearer: ToldAgents = JSON.parse(
      JSON.stringify(agents).replace('"gold":30', '"gold":31')
    ),
    asking = {
      request: async () => answer,
      send: (_: string, data: unknown): void => void given.push(data),
    } as unknown as Transport,
    settle = (): Promise<void> =>
      new Promise((resolve) => setTimeout(resolve, 0)),
    windows = (): HTMLElement[] =>
      Array.from(
        document.querySelectorAll<HTMLElement>(
          'dialog.window:not(.ui-window-ghost)'
        )
      ),
    press = (text: string): void => {
      const top = windows().pop()!,
        row = Array.from(top.querySelectorAll<HTMLElement>('tbody tr')).find(
          (row) => row.textContent!.includes(text)
        );

      (
        row?.querySelector<HTMLElement>('button') ??
        row ??
        Array.from(top.querySelectorAll<HTMLElement>('button')).find((button) =>
          button.textContent!.includes(text)
        )!
      ).click();
    };

  expect(
    'whether an order stands',
    [
      agents,
      dearer,
      { ...agents, isOnTurn: false },
      { ...agents, rivals: [] },
      { ...agents, gold: 29 },
      JSON.parse(
        JSON.stringify(agents).replace(
          '"gold":30,"chance":100',
          '"gold":30,"chance":99'
        )
      ),
    ].map((told) => stillStands(told, standing)),
    [true, false, false, false, false, false]
  );

  for (const look of ['classic', 'modern']) {
    applyInterface(look, null);

    for (const [now, says] of [
      [agents, null],
      [dearer, /Things have changed/],
      [{ ...agents, isOnTurn: false }, /only be sent on our own turn/],
    ] as [ToldAgents, RegExp | null][]) {
      answer = agents;
      await openEspionage(asking);
      // Opened twice, it's still there once.
      await openEspionage(asking);
      press('Koreans');
      press('Busan');

      const open = windows().length;

      answer = now;
      press('Investigate for');
      await settle();
      expect(
        `an order given, or the report opened afresh (${look}, ${says})`,
        [
          open,
          given.splice(0),
          windows().map(({ textContent }) => says?.test(textContent!)),
        ],
        [3, says === null ? [standing] : [], says === null ? [] : [true]]
      );
      windows().forEach((window) => window.remove());
    }
  }

  // The page's own were taken away above.
  const inGame = new GameScope();

  resources(inGame);

  // What they have of each resource, from the menu or from the notice that one has run out.
  const held = { held: 0, lent: 0, borrowed: 0, unjoined: 0, ranOut: 0 },
    holdings: ToldResources = {
      resources: [
        { ...held, name: 'Wine', kind: 'luxury', held: 2, lent: 1 },
        { ...held, name: 'Iron', kind: 'strategic', ranOut: 1, unjoined: 2 },
      ],
    };

  expect(
    'each resource with its sources, and what there is to say of it',
    resourceLines(holdings).map((line) =>
      line.kind === 'table'
        ? line.rows.map(({ cells }) => cells)
        : 'text' in line
        ? line.text
        : line.kind
    ),
    [
      'Each source our capital is joined to, by road, Harbor or Airport, supplies every city joined to it. One is enough to build with.',
      'Strategic resources',
      [
        [
          'Iron',
          { amount: 0, tone: 'negative' },
          [
            { text: '1 deposit has run out', tone: 'negative' },
            { text: '2 not joined to our capital', tone: 'negative' },
          ],
        ],
      ],
      'Luxuries',
      [['Wine', { amount: 2, tone: null }, [{ text: '1 lent', tone: null }]]],
    ]
  );
  expect(
    'and says so where they know of none',
    resourceLines({ resources: [] }),
    [{ kind: 'text', text: 'We know of no resources yet.' }]
  );

  for (const look of ['classic', 'modern']) {
    applyInterface(look, null);

    const telling = { request: async () => holdings } as unknown as Transport,
      [link] = linksFrom(
        { key: 'Civ3.ran-out.gone' } as never,
        { transport: telling } as never
      );

    link!.does!();
    await settle();
    // Opened twice, it's still there once.
    await openResources(telling);

    expect(
      `the notice’s button opens the report (${look})`,
      windows().map(({ textContent }) =>
        /1 deposit has run out/.test(textContent!)
      ),
      [true]
    );
    expect(
      `none left is bad news, in a column of amounts (${look})`,
      Array.from(
        windows()[0].querySelectorAll<HTMLElement>('td [data-tone="negative"]')
      ).map(({ textContent }) => textContent),
      ['0', '1 deposit has run out', '2 not joined to our capital']
    );
    windows().forEach((window) => window.remove());
  }

  expect(
    'and no other notice has one',
    linksFrom({ key: 'Civ3.disease' } as never, {} as never),
    []
  );

  inGame.dispose();

  // Each mission has its words, and each way it can go.
  expect(
    'words for all of them',
    [
      ...[
        'embassy',
        'investigate',
        'steal-technology',
        'steal-map',
        'plant-spy',
        'steal-plans',
        'propaganda',
        'sabotage',
        'expose-spy',
      ].flatMap((name) =>
        ['title', 'does', 'about'].map(
          (part) => `Agents.mission.${name}.${part}`
        )
      ),
      'Agents.caution.carefully',
      'Agents.agent-none',
      'Agents.agent-diplomat',
    ].filter((key) => !i18next.exists(key)),
    []
  );
  expect(
    'how it went',
    [
      ['ours.steal-technology', { advance: { _: 'Writing' } }],
      ['ours.sabotage', {}],
      ['theirs.caught', {}],
    ].map(([key, data]) =>
      noticeText(
        {
          key: `Civ3.agent.${key}`,
          data: {
            city: {
              name: 'Seoul',
              originalPlayer: { civilization: { _: 'Korean' } },
            },
            rival: { civilization: { _: 'Korean' } },
            ...(data as object),
          },
        } as never,
        'body',
        true
      )
    ),
    [
      'Our agent has stolen the secret of Writing from the Koreans.',
      'Half of the work done on what Seoul builds is lost.',
      'We have caught an agent of the Koreans.',
    ]
  );
  expect(
    'told with the rest of diplomacy',
    noticeCategory('Civ3.agent.ours.embassy'),
    'diplomacy'
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL civ3Page (${failures.length} of ${checks})\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ3Page (${checks} checks)\n`);
  process.exit(0);
})().catch((error) => {
  process.stderr.write(`FAIL civ3Page: ${error?.stack ?? error}\n`);
  process.exit(1);
});
