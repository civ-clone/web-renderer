// What Civilization IV's page part (#2604) adds for how its player governs: the windows for its civics and its state's
//  religion, what its city screen offers to do with a city's people, and the words of all that and of its notices.

// Must stay first: modules read `document` as they load.
import './lib/dom';
import './lib/interfaces';

import '@civ-clone/ui-tileset-civ1';
import type {
  ToldCivics,
  ToldReligions,
} from '@civ-clone/ui-protocol/governing';
import {
  civicsLines,
  openCivics,
  openStateReligion,
  religionLines,
} from '@civ-clone/ui-page-civ4/governing';
import type { City, Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import {
  actionLabel,
  buttonActions,
  neighbourOrderActions,
} from '@civ-clone/ui-client/lib/unitActions';
import cityHeritageSection from '@civ-clone/ui-city/components/lib/heritage';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import type { ShownLine } from '@civ-clone/ui-client/lib/shownLines';
import type Transport from '@civ-clone/ui-client/Transport';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import i18next from 'i18next';
import * as greatPeopleActions from '@civ-clone/civ4/great-people/Actions';
import { keyForAction } from '@civ-clone/ui-client/lib/unitActionKeys';
import { leadPrompt } from '@civ-clone/ui-page-civ4/orders';
import {
  type UnitActionPromptContext,
  unitActionPrompts,
} from '@civ-clone/ui-client/lib/unitActionPrompts';
import { unitActionIcons } from '@civ-clone/ui-assets/lib/unitActionIcon';
import { noticeText } from '@civ-clone/ui-client/lib/noticeText';
import page from '@civ-clone/ui-page-civ4/page';
import { peopleOrderLines } from '@civ-clone/ui-city/components/lib/peopleOrders';
import { playerActions } from '@civ-clone/ui-client/lib/playerActions';
import * as unitActions from '@civ-clone/civ4/unit/Actions';
import { wordsKnownByAll } from '@civ-clone/ui-client/lib/knownByAll';
import { promotionTable } from '@civ-clone/civ4/promotions/promotionTable';
import { religionTable } from '@civ-clone/civ4/religion/religionTable';
import { rowName, rowWords } from '@civ-clone/ui-deals/words';

import { choiceModel } from '@civ-clone/ui-client/lib/choiceModel';
import type { ListModel } from '@civ-clone/ui-client/lib/choiceModel';
import { votes } from '@civ-clone/civ4/tables/votes';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { sayingOf } from '@civ-clone/ui-client/lib/offerSayings';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL civ4Page: stopped before the checks ran\n');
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

const civic = (name: string, of: object = {}) => ({
    name,
    effects: [],
    upkeep: 0,
    needs: null,
    isNow: false,
    isOffered: false,
    ...of,
  }),
  told: ToldCivics = {
    isOnTurn: true,
    anarchy: 0,
    settling: 0,
    cost: 2,
    kinds: [
      {
        name: 'Government',
        civics: [
          civic('Despotism', { isNow: true, upkeep: 1 }),
          civic('HereditaryRule', {
            isOffered: true,
            upkeep: 3,
            effects: [{ does: 'happyPerMilitaryUnit', amount: 1 }],
          }),
          civic('PoliceState', {
            needs: 'Fascism',
            effects: [
              { does: 'militaryProductionModifier', amount: 25 },
              { does: 'warWearinessModifier', amount: -50 },
            ],
          }),
        ],
      },
      {
        name: 'Labor',
        civics: [
          civic('Tribalism', { isNow: true, upkeep: 1 }),
          civic('Slavery', { isOffered: true, upkeep: 2 }),
        ],
      },
    ],
  },
  religions: ToldReligions = {
    isOnTurn: true,
    anarchy: 0,
    settling: 0,
    cost: 1,
    isAllowed: true,
    now: 'Buddhism',
    mayHaveNone: true,
    religions: [
      { id: 'R-1', name: 'Buddhism', cities: 2, isOffered: false },
      { id: 'R-2', name: 'Judaism', cities: 1, isOffered: true },
    ],
  };

// What lines say, each on its own.
const said = (lines: ShownLine[]): unknown[] =>
  lines.map((line) =>
    line.kind === 'table'
      ? line.rows.map(({ cells, open, own }) => [
          ...cells.map((cell) =>
            Array.isArray(cell) ? cell.map(({ text }) => text).join() : cell
          ),
          ...(own ? ['own'] : []),
          ...(open ? ['opens'] : []),
        ])
      : line.kind === 'command'
      ? `[${line.label}]`
      : line.kind === 'fact'
      ? `${line.label}: ${line.value}`
      : 'text' in line
      ? line.text
      : line.kind
  );

(async () => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  addFormatters(i18next);
  await import('../../src/js/translations');

  const nothing = (): void => {},
    missing = (keys: string[], ns?: string): string[] =>
      keys.filter((key) => !i18next.exists(key, { ns }));

  // The words.
  expect(
    'every religion has a name',
    missing(religionTable.map(({ entry }) => `Religion.name.${entry.key}`)),
    []
  );
  expect(
    'and every notice, a title and a body',
    missing(
      [
        'anarchy-over',
        'religion-founded.ours',
        'religion-founded.theirs',
        'religion-founded.unmet',
        'religion-spread',
        'religion-changed',
        'religion-changed.none',
        'pillaged',
        'culture-grown',
        'unrest',
        'unrest.unmet',
        'unrest.theirs',
        'mission.done',
        'mission.failed',
        'great-work',
        'constructed',
        'discovered',
        'led',
        'first-to-learn',
        'golden-age.theirs',
        'golden-age.ended',
        'project-completed',
        'project-completed.unmet',
        'project-completed.unseen',
        'spaceship-lost.unmet',
      ].flatMap((name) => [`Civ4.${name}.title`, `Civ4.${name}.body`]),
      'notification'
    ),
    []
  );
  expect(
    'and those of nuclear weapons and a warming world',
    missing(
      [
        'City.nuclear-meltdown.accident',
        'Unit.nuclear-attack',
        'Unit.nuclear-attack.unmet',
        'Unit.nuclear-stopped.sdi',
        'Unit.nuclear-stopped.sdi.ours',
        'Unit.nuclear-stopped.sdi.unmet',
      ]
        .flatMap((name) => [`${name}.title`, `${name}.body`])
        .concat(
          ...['title', 'body_one', 'body_other'].map(
            (part) => `World.global-warming.ours.${part}`
          )
        ),
      'notification'
    ),
    []
  );
  expect(
    'a notice names the city and the religion',
    noticeText(
      {
        key: 'Civ4.religion-spread',
        data: { city: { name: 'Xi’an & co' }, religion: 'Taoism' },
      } as never,
      'body',
      true
    ),
    'Taoism spreads to Xi’an & co.'
  );

  expect(
    'and what was built, learnt and begun',
    [
      ['constructed', { city: { name: 'Rome' }, building: 'Academy' }],
      [
        'constructed.wonder',
        { city: { name: 'Rome' }, building: 'TempleOfSolomon' },
      ],
      ['discovered', { advance: 'Fascism' }],
      [
        'unrest',
        { city: { name: 'Rome' }, player: { civilization: { _: 'Arabian' } } },
      ],
      ['mission.failed', { city: { name: 'Rome' }, religion: 'Taoism' }],
      ['golden-age.extended', { count: 4 }],
      ['bombarded.ours', { city: { name: 'Rome' }, unit: { _: 'Artillery' } }],
      [
        'bombarded.theirs',
        { city: { name: 'Rome' }, unit: { _: 'Artillery' }, left: 30 },
      ],
      [
        'project-completed',
        {
          city: { name: 'Xi’an & co' },
          player: { civilization: { _: 'Arabian' } },
          project: 'ApolloProgramme',
        },
      ],
      ['project-completed.unmet', { project: 'Internet' }],
      ['spaceship-launched.ours', { count: 10, year: 1985 }],
      [
        'spaceship-launched',
        { count: 1, year: 1985, player: { civilization: { _: 'Arabian' } } },
      ],
      ['spaceship-launched.unmet', { count: 12, year: 1985 }],
    ].map(([key, data]) =>
      noticeText({ key: `Civ4.${key}`, data } as never, 'body', true)
    ),
    [
      'Academy has been built in Rome by a great person.',
      'Temple of Solomon has been built in Rome by a great person.',
      'A great person has helped us towards Fascism.',
      'The people of Rome are in unrest: they would sooner belong to the Arabs.',
      'Our missionaries could not bring Taoism to Rome.',
      'Our golden age lasts another 4 turns.',
      "Artillery fire is wearing down Rome's defences.",
      "Our Artillery has worn down Rome's defences: what's left adds 30% to whoever holds it.",
      'Apollo Program is the work of the Arabs, in Xi’an & co.',
      'A civilization we have never met has completed The Internet.',
      'Our spaceship is on its way to Alpha Centauri, and arrives in 10 turns, in 1985. It’s lost if our capital is.',
      'The spaceship of the Arabs is due at Alpha Centauri in 1 turn, in 1985. Taking their capital would stop it.',
      'The spaceship of a civilization we have never met is due at Alpha Centauri in 12 turns, in 1985.',
    ]
  );
  expect(
    'a city says what it has carried out, and built for the ship',
    [
      ['other', 'ApolloProgramme'],
      ['spaceship-part', 'SpaceshipCockpit'],
    ].map(([kind, name]) =>
      noticeText(
        {
          key: `City.building-complete.${kind}`,
          data: { cityBuild: { city: { name: 'Rome' } }, build: { _: name } },
        } as never,
        'body',
        true
      )
    ),
    [
      'Rome has completed work on Apollo Program!',
      'Rome has completed work on SS Cockpit!',
    ]
  );

  // The civics.
  expect(
    'each civic says what it does, costs and needs',
    said(civicsLines(told, new Map(), nothing, nothing)),
    [
      'Choose a civic to take up in place of the one in force. Several changed at once make one revolution.',
      'Upkeep each turn: 2 gold',
      'Government',
      [
        ['Despotism', 'Nothing in particular', 1, 'In force', 'own', 'opens'],
        [
          'Hereditary Rule',
          '+1 happiness for each military unit in a city',
          3,
          null,
          'opens',
        ],
        [
          'Police State',
          '25% faster military units. -50% war weariness',
          0,
          'Needs Fascism',
        ],
      ],
      'Labor',
      [
        ['Tribalism', 'Nothing in particular', 1, 'In force', 'own', 'opens'],
        ['Slavery', 'Nothing in particular', 2, null, 'opens'],
      ],
    ]
  );

  const picked = said(
    civicsLines(
      told,
      new Map([['Government', 'HereditaryRule']]),
      nothing,
      nothing
    )
  ) as any[];

  expect(
    'one picked is marked, counted in what they cost, and can be taken up',
    [picked[1], picked[2], picked[4][0].slice(3), picked[4][1].slice(3)],
    [
      'Upkeep each turn: 4 gold',
      '[Start a revolution]',
      [i18next.t('Civics.going'), 'opens'],
      [i18next.t('Civics.chosen'), 'own', 'opens'],
    ]
  );

  const picks: unknown[] = [];

  (
    civicsLines(
      told,
      new Map([['Labor', 'Slavery']]),
      (...args) => picks.push(args),
      nothing
    ).filter(({ kind }) => kind === 'table') as Extract<
      ShownLine,
      { kind: 'table' }
    >[]
  ).forEach(({ rows }) => rows.forEach(({ open }) => open?.()));
  expect('choosing one picks it, and choosing it again goes back', picks, [
    ['Government', null],
    ['Government', 'HereditaryRule'],
    ['Labor', null],
    ['Labor', null],
  ]);

  for (const held of [{ isOnTurn: false }, { anarchy: 2 }, { settling: 3 }]) {
    const lines = said(
      civicsLines(
        {
          ...told,
          ...held,
          kinds: told.kinds.map((kind) => ({
            ...kind,
            civics: kind.civics.map((civic) => ({
              ...civic,
              isOffered: 'isOnTurn' in held && civic.isOffered,
            })),
          })),
        },
        new Map(),
        nothing,
        nothing
      )
    );

    expect(
      `nothing can be chosen, and it says why: ${JSON.stringify(held)}`,
      [
        typeof lines[0] === 'string' &&
          !/^(Choose|Upkeep|Civics\.)/.test(lines[0]),
        JSON.stringify(lines).includes('opens'),
      ],
      [true, false]
    );
  }

  // The state's religion.
  const adopted: unknown[] = [],
    religious = religionLines(religions, (religion) =>
      adopted.push(religion?.name ?? null)
    );

  expect(
    'the state’s religion, and those it could be',
    said(religious).filter((line) => line !== i18next.t('StateReligion.about')),
    [
      'Our state’s religion: Buddhism',
      [
        ['Buddhism', 2, 'own'],
        ['Judaism', 1, 'opens'],
      ],
      '[Have no state religion]',
    ]
  );
  religious.forEach((line) =>
    line.kind === 'table'
      ? line.rows.forEach(({ open }) => open?.())
      : line.kind === 'command' && line.run()
  );
  expect('each of which can be had', adopted, ['Judaism', null]);
  expect(
    'none where the civics have none, and none offered out of turn',
    [
      said(religionLines({ ...religions, isAllowed: false }, nothing)),
      JSON.stringify(
        said(religionLines({ ...religions, isOnTurn: false }, nothing))
      ).match(/opens|\[Have/),
      said(
        religionLines({ ...religions, now: null, religions: [] }, nothing)
      ).slice(-1),
    ],
    [
      ['Our civics have no state religion.'],
      null,
      ['There is no religion in any of our cities yet.'],
    ]
  );

  // A city's people.
  expect(
    'its city screen asks in its own words',
    (
      peopleOrderLines(
        {
          id: 'City-1',
          peopleOrders: { hurry: 2, draft: { _: 'Rifleman' } },
        } as unknown as City,
        { transport: {} as never },
        'civ4'
      ) as { confirm: { body: string } }[]
    ).map(({ confirm: { body } }) => /about 10 turns/.test(body)),
    [true, true]
  );

  const { render } = cityHeritageSection;

  expect(
    'its culture, whose it is, and its unrest',
    [
      ...(
        render(
          {
            heritage: {
              gathered: 12,
              next: 100,
              foreigners: [],
              shares: [
                { player: { civilization: { _: 'Arabian' } }, percent: 30 },
              ],
              unrest: 2,
            },
          } as unknown as City,
          {} as never
        ) as HTMLElement
      ).querySelectorAll('p'),
    ].map(({ textContent }) =>
      textContent!.replace(/[\u{E0000}-\u{E007F}]/gu, '')
    ),
    [
      '12 culture gathered: borders grow at 100',
      '30% of it belongs to the Arabs',
      'In unrest: it does nothing it’s told for another 2 turns',
    ]
  );

  // Whom a Great General leads.
  const led: unknown[] = [],
    lead = (choices: object[]): void =>
      leadPrompt({
        action: { _: 'LeadUnit', targets: ['U-1', 'U-2'], choices },
        perform: ({ choice, targets }: { choice: string; targets: string[] }) =>
          led.push([choice, targets]),
      } as never),
    pupils = [
      { _: 'Warrior', id: 'U-1', hitPoints: { current: 100, max: 100 } },
      { _: 'Archer', id: 'U-2', hitPoints: { current: 50, max: 100 } },
    ];

  lead(pupils.slice(0, 1));
  expect('the only one is led, and named', led.splice(0), [['U-1', []]]);
  lead(pupils);
  expect(
    'else it asks, saying who is hurt',
    /Warrior/.test(document.body.textContent!) &&
      /Archer, at 50% of its strength/.test(document.body.textContent!),
    true
  );
  expect('and nobody is led till it’s said whom', led, []);
  document
    .querySelectorAll('dialog.window')
    .forEach((window) => window.remove());

  // The windows themselves.
  const scope = new GameScope();

  const before = wordsKnownByAll();

  page(scope);
  expect(
    'nobody is told they can farm, mine and build roads before they’ve learnt to',
    [before, wordsKnownByAll()],
    [['Irrigation', 'Mining', 'Roads'], []]
  );

  // What a leader comes to the player with, in words.
  {
    const said = (why: string, gives: object[], wants: object[]) =>
        sayingOf({
          id: 'Approach-1',
          civilization: 'Aztec',
          kinds: [],
          said: { why, gives, wants },
        })!,
      writing = { kind: 'advance', name: 'Writing' },
      gold = { kind: 'gold', amount: 50 },
      map = { kind: 'MapsTerm' },
      zulu = { kind: 'against', name: 'Zulu' };

    expect(
      'each errand has words of its own',
      [
        said('AskForHelp', [], [writing]),
        said('CivicPressure', [], [{ kind: 'civic', name: 'HereditaryRule' }]),
        said('DemandTribute', [], [gold]),
        said('GiveHelp', [writing], []),
        said('JoinWar', [], [zulu]),
        said(
          'OpenBorders',
          [{ kind: 'RightOfPassageTerm' }],
          [{ kind: 'RightOfPassageTerm' }]
        ),
        said('ReligionPressure', [], [{ kind: 'religion', name: 'Buddhism' }]),
        said('StopTrading', [], [zulu]),
        said('TradeMap', [map], [map]),
        said('TradeTech', [writing, gold], [writing]),
      ].map(({ title }) => title),
      [
        'The Aztecs ask us to give them Writing',
        'The Aztecs ask us to adopt Hereditary Rule',
        'The Aztecs demand 50 gold from us',
        'The Aztecs would give us Writing, for nothing in return',
        'The Aztecs ask us to join their war against the Zulus',
        'The Aztecs offer to open their borders to us, if we open ours to them',
        'The Aztecs ask us to make Buddhism our state religion',
        'The Aztecs ask us to call off all our agreements with the Zulus',
        'The Aztecs offer us a map of all they know for a map of all we know',
        'The Aztecs offer us Writing and 50 gold for Writing',
      ]
    );
    expect(
      'a demand says what may come of refusing it, and that saying nothing refuses it',
      said('DemandTribute', [], [gold]),
      {
        heading: 'A visit from the Aztecs',
        title: 'The Aztecs demand 50 gold from us',
        text: [
          'The Aztecs demand 50 gold from us.',
          'If we refuse, it may come to war.',
          'If we say nothing by the end of our turn, they’ll take it for a refusal.',
        ],
        accept: 'Give in',
        decline: 'Refuse',
      }
    );
    expect(
      'a gift says neither',
      said('GiveHelp', [writing], []).text.slice(1),
      [i18next.t('Offers.lapses')]
    );
    expect(
      'what brings Anarchy says so',
      said(
        'CivicPressure',
        [],
        [{ kind: 'civic', name: 'HereditaryRule', anarchy: 2 }]
      ).text[1],
      'It would bring us 2 turns of Anarchy.'
    );
  }

  {
    const passage = {
      about: {},
      amount: null,
      from: 'other' as const,
      id: 'RightOfPassageTerm:other:',
      kind: 'RightOfPassageTerm',
    };

    expect(
      'leave to cross each other’s land is called open borders',
      [rowName(passage), rowWords(passage), rowWords(passage, true)],
      ['Open borders', 'open borders', 'open borders']
    );
  }

  {
    const own = [
        ...Object.keys(unitActions).filter((name) =>
          /^(Build|Remove|Scrub)/.test(name)
        ),
        ...Object.keys(greatPeopleActions),
        'BoardShip',
        'BombardCity',
        'CreateGreatWork',
        'HurryBuild',
        'JoinAsGreatPerson',
        'PromoteUnit',
        'SpreadReligion',
        'StartGoldenAge',
        'TradeMission',
        'NuclearAttack',
      ],
      unnamed = own.filter(
        (name) => !i18next.exists(`Action.${name}.name`, { ns: 'unit' })
      ),
      // What each unit can be told to, a key answers only the first of.
      shared = [
        ['BuildFarm', 'BuildPasture', 'BuildCottage', 'BuildWorkshop'],
        ['BuildFarm', 'BuildLumbermill', 'BuildForestPreserve', 'BuildFort'],
        ['BuildWatermill', 'BuildWindmill', 'BuildMine', 'RemoveForest'],
        [
          'ConstructBuilding',
          'StartGoldenAge',
          'JoinAsGreatPerson',
          'LeadUnit',
        ],
        ['BoardShip', 'UpgradeUnit', 'PromoteUnit', 'BombardCity', 'LeadUnit'],
        ['BoardShip', 'UpgradeUnit', 'BuildFarm', 'BuildMine', 'BuildFort'],
        // A great person's, by what each kind can do besides discovering something.
        ...['HurryBuild', 'TradeMission', 'CreateGreatWork'].map((name) => [
          'DiscoverAdvance',
          name,
          'ConstructBuilding',
          'StartGoldenAge',
          'JoinAsGreatPerson',
        ]),
      ].filter((names) => new Set(names.map(keyForAction)).size < names.length);

    expect('each order only these rules have has a name', unnamed, []);
    expect(
      'and a key',
      own.filter((name) => keyForAction(name) === null),
      []
    );
    expect(
      'and a picture',
      own.filter((name) => !unitActionIcons.has(name)),
      []
    );
    expect('and no two a unit has at once share one', shared, []);

    const towards = (name: string, more: object = {}) =>
        ({
          _: name,
          to: { id: 'tile-east' },
          ...more,
        } as unknown as UnitAction),
      catapult = {
        actions: [],
        actionsForNeighbours: {
          e: [towards('Attack'), towards('BombardCity')],
        },
      } as unknown as Unit;

    expect(
      'a city beside a unit is bombarded by a button and a key, not only attacked',
      [
        neighbourOrderActions(catapult),
        buttonActions({ ...catapult, tile: {} } as unknown as Unit),
      ].map((each) => each.map(({ _ }) => _)),
      [['BombardCity'], ['BombardCity']]
    );
    expect(
      'a button’s label says it all: which religion a missionary spreads too',
      [
        actionLabel(towards('SpreadReligion', { religion: 'Buddhism' })),
        actionLabel(
          towards('DiscoverAdvance', { advance: { _: 'Fascism' }, amount: 9 })
        ),
        ...own
          .filter(
            (name) => name !== 'SpreadReligion' && name !== 'DiscoverAdvance'
          )
          .map((name) => actionLabel(towards(name)))
          .filter((label) => /\{\{|\.name|\$t/.test(label)),
      ],
      ['Spread Buddhism', 'Discover Fascism']
    );

    expect(
      'each promotion has a name',
      promotionTable
        .map(({ promotion }) => `Improvement.${promotion.name}.name`)
        .filter((key) => !i18next.exists(key, { ns: 'unit' })),
      []
    );

    // A promotion is chosen in a window, though there's only one.
    const taken: unknown[] = [],
      promote = (...targets: string[]): string => {
        unitActionPrompts.get('PromoteUnit')!.prompt({
          action: { _: 'PromoteUnit', targets },
          perform: (action: object) => {
            taken.push(action);

            return Promise.resolve([]);
          },
          unit: { id: `U-${targets.length}` },
        } as unknown as UnitActionPromptContext);

        return [
          ...document.querySelectorAll('dialog.promotions .ui-choice-row'),
        ]
          .map((row) => row.textContent!.trim())
          .join();
      };

    expect(
      'promotions are offered by name',
      promote('CombatIPromotion', 'CityRaiderIPromotion'),
      'Combat I,City Raider I'
    );
    document
      .querySelectorAll('dialog.window')
      .forEach((window) => window.remove());
    expect('and so is the only one', promote('CoverPromotion'), 'Cover');
    document
      .querySelector('dialog.promotions .ui-choice-row')!
      .dispatchEvent(new Event('dblclick', { bubbles: true }));
    expect('which is sent with the order', taken, [
      { _: 'PromoteUnit', targets: [], choice: 'CoverPromotion' },
    ]);
  }
  expect(
    'there’s a button for the civics',
    playerActions.get('AdoptCivics')?.panel,
    'secondary'
  );

  const given: unknown[] = [];
  let answer: unknown = told;
  const transport = {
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

  for (const look of ['classic', 'modern']) {
    applyInterface(look, null);
    answer = told;
    await openCivics(transport);
    // Opened twice, it's still there once.
    await openCivics(transport);

    const [first] = windows();

    // By the keyboard: the row that has the focus is drawn anew with each pick, and its words change.
    const rowOf = (text: string): HTMLElement =>
        Array.from(first.querySelectorAll<HTMLElement>('tbody tr')).find(
          (row) => row.textContent!.includes(text)
        )!,
      focusIn = (row: HTMLElement): HTMLElement =>
        row.querySelector<HTMLElement>('button') ?? row;
    let active: HTMLElement = focusIn(rowOf('Hereditary Rule'));
    const before = active,
      held = ['activeElement', 'focus'].map((name) =>
        Object.getOwnPropertyDescriptor(
          name === 'focus' ? HTMLElement.prototype : document,
          name
        )
      );

    Object.defineProperty(document, 'activeElement', {
      configurable: true,
      get: () => active,
    });
    Object.defineProperty(HTMLElement.prototype, 'focus', {
      configurable: true,
      value(this: HTMLElement) {
        active = this;
      },
    });

    press('Hereditary Rule');
    expect(
      `the row chosen keeps the focus (${look})`,
      [active !== before, active === focusIn(rowOf('Hereditary Rule'))],
      [true, true]
    );

    if (held[0]) {
      Object.defineProperty(document, 'activeElement', held[0]);
    } else {
      delete (document as unknown as { activeElement?: unknown }).activeElement;
    }

    if (held[1]) {
      Object.defineProperty(HTMLElement.prototype, 'focus', held[1]);
    } else {
      delete (HTMLElement.prototype as unknown as { focus?: unknown }).focus;
    }

    press('Slavery');

    // And it's the same one, where it was, with each pick.
    const open = windows().filter((window) => window === first).length;

    press('Start a revolution');
    await settle();

    const question = windows().pop()!.textContent!;

    press('Start a revolution');
    expect(
      `several civics make one revolution, asked about first (${look})`,
      [
        open,
        /Hereditary Rule and Slavery/.test(question),
        /2 turns of Anarchy/.test(question),
        given.splice(0),
      ],
      [
        1,
        true,
        true,
        [{ name: 'AdoptCivics', civics: ['HereditaryRule', 'Slavery'] }],
      ]
    );
    windows().forEach((window) => window.remove());

    // The turn ended while it was open.
    answer = told;
    await openCivics(transport);
    press('Slavery');
    answer = { ...told, isOnTurn: false };
    press('Start a revolution');
    await settle();
    expect(
      `and none is asked for that can’t be any more (${look})`,
      [
        given.splice(0),
        windows().map(({ textContent }) =>
          textContent!.includes(i18next.t('Civics.changed'))
        ),
      ],
      [[], [true]]
    );
    windows().forEach((window) => window.remove());

    answer = religions;
    await openStateReligion(transport);
    press('Judaism');
    await settle();
    press('Change it');
    await openStateReligion(transport);
    press('Have no state religion');
    await settle();
    press('Change it');
    expect(`a religion taken up, and dropped (${look})`, given.splice(0), [
      { name: 'AdoptReligion', id: 'R-2' },
      { name: 'AdoptReligion' },
    ]);
    windows().forEach((window) => window.remove());

    // What it costs is as it is now, and one gone from every city since can't be had.
    await openStateReligion(transport);
    answer = { ...religions, cost: 3 };
    press('Judaism');
    await settle();

    const cost = windows().pop()!.textContent!;

    press('Cancel');
    answer = { ...religions, religions: religions.religions.slice(0, 1) };
    press('Judaism');
    await settle();
    expect(
      `its cost is asked as it’s chosen, and none that can’t be had any more (${look})`,
      [
        /3 turns of Anarchy/.test(cost),
        given.splice(0),
        windows().map(({ textContent }) =>
          textContent!.includes(i18next.t('Civics.changed'))
        ),
      ],
      [true, [], [true]]
    );
    windows().forEach((window) => window.remove());
  }

  const aztecs = { _: 'Player', civilization: { _: 'Aztec' } },
    romans = { _: 'Player', civilization: { _: 'Roman' } },
    motionOf = (kind: string) => ({
      _: 'Motion',
      city: { name: 'Tenochtitlan', originalPlayer: aztecs },
      council: 'Un',
      kind,
      other: romans,
      player: aztecs,
    }),
    asked = (key: string, data: object, values: unknown[]): ListModel =>
      choiceModel({
        key,
        data,
        choices: values.map((value, index) => ({ id: `${index}`, value })),
      }) as ListModel,
    vote = asked(
      'council.vote',
      {
        council: 'Un',
        motion: motionOf('UnForceWar'),
        needed: 12,
        possible: 20,
        votes: 1,
      },
      ['yes', 'never', aztecs]
    );

  expect(
    'a council asks for a vote in its own words',
    [
      vote.title,
      vote.body,
      vote.rows.map(({ label, primary }) => [label, primary]),
    ],
    [
      'United Nations',
      'This is put to the vote: War on the Aztecs. We have 1 vote of 20, and it takes 12.',
      [
        ['Yes', 'Vote yes'],
        [
          'Never: if it has the votes, it fails, and our cities are unhappy for a while',
          'Defy it',
        ],
        ['The Aztecs', 'Vote for the Aztecs'],
      ],
    ]
  );

  const proposed = asked(
    'council.propose',
    { council: 'Pope', inForce: ['FreeTrade'] },
    [...votes.map(({ key }) => motionOf(key)), null]
  );

  expect(
    'and what to put to it, each in words, with what’s in force marked',
    [
      proposed.title,
      proposed.rows.filter(({ label }) => /Civ4|\{|[a-z][A-Z]/.test(label)),
      proposed.rows.filter(({ label }) => /already in force/.test(label))
        .length,
      proposed.rows[proposed.rows.length - 1],
      proposed.rows.some(
        ({ label }) =>
          label === 'Tenochtitlan to go from the Aztecs to the Romans'
      ),
      proposed.rows.some(
        ({ label }) => label === 'Emancipation, for everybody'
      ),
    ],
    [
      'Apostolic Palace',
      [],
      1,
      {
        label: 'Nothing this time',
        value: `${votes.length}`,
        primary: 'Put nothing',
      },
      true,
      true,
    ]
  );
  expect(
    'its notices say what was voted on',
    (['title', 'body'] as const).map((part) =>
      noticeText(
        {
          key: 'Civ4.council.lost',
          data: {
            council: 'Un',
            count: 5,
            motion: motionOf('UnForcePeace'),
            needed: 12,
          },
        } as never,
        part,
        true
      )
    ),
    [
      'United Nations',
      'Lost, with 5 votes, when it takes 12. Peace with the Aztecs.',
    ]
  );

  const counted = (key: string, count: number): string =>
    noticeText(
      {
        key: `Civ4.council.${key}`,
        data: {
          by: [aztecs, romans],
          council: 'Un',
          count,
          motion: motionOf('NoNukes'),
          needed: 12,
          player: aztecs,
        },
      } as never,
      'body',
      true
    );

  expect(
    'nor do they count one vote as several, or leave out any who defy it',
    [
      counted('head.chosen', 1),
      counted('head.short', 1),
      counted('leader.chosen.ours', 2),
      counted('carried', 1),
      counted('defied', 3),
      counted('cancelled.unmet', 0),
    ],
    [
      'The Aztecs are elected to head it, with 1 vote: they’ll choose what’s put to the vote.',
      'Nobody is elected to head it. The Aztecs came first, with 1 vote, when it takes 12.',
      'We’re elected to lead the world, with 2 votes.',
      'Carried, with 1 vote. No new nuclear weapons, for anybody.',
      'The Aztecs and Romans defy it, so it fails. No new nuclear weapons, for anybody.',
      'There’s no longer anything to vote on.',
    ]
  );

  const ending = (reason: string, context: string): string =>
    plainText(`GameOver.${reason}.body`, {
      context,
      leader: 'Caesar',
      nation: 'Romans',
      winner: 'Aztecs',
      year: 'AD 1950',
    });

  expect(
    'whom a council chooses ends the game in words of that council’s',
    ['diplomacy', 'faith'].flatMap((reason) => [
      plainText(`GameOver.${reason}.title`),
      ...['you', 'known', 'unknown'].map((context) => ending(reason, context)),
    ]),
    [
      'The United Nations vote',
      'The nations of the world elect Caesar of the Romans to lead them, in AD 1950.',
      'The nations of the world elect the leader of the Aztecs, in AD 1950.',
      'The nations of the world elect a leader you never met, in AD 1950.',
      'A leader of the faithful',
      'The Apostolic Palace elects Caesar of the Romans to lead the faithful, in AD 1950.',
      'The Apostolic Palace elects the leader of the Aztecs to lead the faithful, in AD 1950.',
      'The Apostolic Palace elects a leader you never met to lead the faithful, in AD 1950.',
    ]
  );

  // A watcher isn't answered.
  answer = null;
  await openCivics(transport);
  await openStateReligion(transport);
  expect('with no answer, nothing opens', windows().length, 0);
  scope.dispose();

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL civ4Page (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ4Page (${checks} checks)\n`);
  process.exit(0);
})().catch((error) => {
  process.stderr.write(`FAIL civ4Page: ${error?.stack ?? error}\n`);
  process.exit(1);
});
