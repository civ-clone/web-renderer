// Campaigns: scenarios played one after another. What the build holds a package's `civ-clone.campaign` to, and what it
//  writes of them; which chapters have been won, kept in the browser; the way through one in either interface's menu,
//  its chapters done, next and locked, a chapter's briefing, the level, and the game started as that chapter; how a
//  chapter ends, won or lost, and what that leads to once the menu is back; and none of it where the page has no
//  campaigns, which is unless its address asks. Each here is a fixture, whatever is installed.
//
// Run over the fake store (`tools/saved-game.js`), for the saves the menu reads.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import { document } from './lib/dom';
import './lib/interfaces';
import './lib/grids';
import './lib/artPacks';
import './lib/selectValue';

// What the page keeps, as a browser keeps it, and what the tab does.
const kept = () => {
    const values = new Map<string, string>();

    return {
      values,
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    };
  },
  local = kept(),
  tab = kept();

(globalThis as any).localStorage = local;
(globalThis as any).sessionStorage = tab;

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import MainMenu from '@civ-clone/ui-interface-classic/components/MainMenu';
import TitleMenu from '@civ-clone/ui-interface-modern/components/TitleMenu';
import Request from '@civ-clone/core-data-client/Request';
import Transport from '@civ-clone/ui-client/Transport';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { createRequire } from 'node:module';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { join } from 'node:path';
import { resetStore } from './lib/FakeStore';
import { setBuild } from '@civ-clone/ui-client/lib/build';
import { tmpdir } from 'node:os';
import {
  addMainMenuExtra,
  mainMenuExtras,
  provideMainMenuReturn,
} from '@civ-clone/ui-client/lib/mainMenu';
import { provideStartPreparation } from '@civ-clone/ui-client/lib/startPreparation';
import { GameOverDetails } from '@civ-clone/ui-protocol/reports';
import { gameChapterFrom } from '@civ-clone/ui-protocol/lib/campaign';
import {
  campaignsAsked,
  chapterStates,
  chaptersWon,
  goToCampaign,
  installedCampaigns,
  keepChapterWon,
  setCampaigns,
  takeCampaignPlace,
} from '@civ-clone/ui-client/lib/campaigns';
import useCampaignLooks from '@civ-clone/ui-client/lib/campaignLooks';
import { hallOfFame } from '@civ-clone/ui-client/lib/hallOfFame';
import { EndedAway } from '@civ-clone/ui-client/lib/gameOver';
import openChapterEnding from '@civ-clone/ui-client/lib/chapterEnding';
import { storyPicture, storyStyle } from '@civ-clone/ui-client/lib/stories';
import {
  campaignsMenuExtra,
  followCampaigns,
} from '@civ-clone/ui-menus/components/campaigns';
import { scenariosMenuExtra } from '@civ-clone/ui-menus/components/scenarios';
import {
  hasScenarios,
  scenarioChoices,
  setScenarios,
} from '@civ-clone/ui-menus/lib/scenarios';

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
    process.stderr.write(`FAIL campaigns: stopped after ${checks} checks\n`);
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
  for (let i = 0; i < 6; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

// Three chapters: the first two on one scenario, from either side, and the last on another.
const SHARED = {
    seats: [
      { civilization: 'Wei', leader: 'CaoCao', choosable: true },
      { civilization: 'Wu', leader: 'SunQuan', choosable: true },
      { civilization: 'Shu', choosable: false },
    ],
    listed: false,
  },
  OTHER = { seats: [{ civilization: 'Wu', choosable: true }], listed: false },
  CAMPAIGN = {
    id: 'fixture-campaign',
    chapters: [
      { id: 'landing', set: 'fixture-shore', seat: 'Wei' },
      { id: 'defence', set: 'fixture-shore', seat: 'Wu' },
      { id: 'crown', set: 'fixture-hill', seat: 'Wu' },
    ],
  },
  [landing, defence, crown] = CAMPAIGN.chapters as [
    (typeof CAMPAIGN.chapters)[number],
    (typeof CAMPAIGN.chapters)[number],
    (typeof CAMPAIGN.chapters)[number]
  ];

// The build's part: what a package may say, and what it is told of one that says something else.
const generator = (): void => {
  const require = createRequire(join(process.cwd(), 'package.json')),
    { campaignsIn } = require('./tools/lib/campaigns'),
    { resolvePluginSets } = require('./tools/lib/pluginSets'),
    { uiPackageFiles, uiPackagesIn } = require('./tools/lib/uiPackages'),
    scratch = mkdtempSync(join(tmpdir(), 'campaigns-'));
  let made = 0;

  const packageOf = (civClone: unknown, name?: string): string => {
      const directory = join(scratch, `package-${++made}`);

      mkdirSync(directory);
      writeFileSync(
        join(directory, 'package.json'),
        JSON.stringify({ name: name ?? '@x/story', 'civ-clone': civClone })
      );

      return directory;
    },
    sets = [
      { id: 'plain', scenario: null },
      { id: 'fixture-shore', scenario: SHARED },
      { id: 'fixture-hill', scenario: OTHER },
    ],
    problems = (campaign: unknown): string[] =>
      campaignsIn([packageOf({ campaign })], sets).problems,
    chaptered = (...chapters: unknown[]): string[] =>
      problems({ id: 'c', chapters });

  expect(
    'a campaign is taken from any package that declares one, in the order of their ids, with what the page reads and nothing else',
    campaignsIn(
      [
        packageOf({}),
        packageOf({ campaign: { ...CAMPAIGN, notes: 'x' } }),
        packageOf({ campaign: { id: 'a', chapters: [crown] } }, '@x/ui-a'),
        join(scratch, 'nowhere'),
      ],
      sets
    ),
    {
      campaigns: [{ id: 'a', chapters: [crown] }, CAMPAIGN],
      problems: [],
    }
  );
  expect(
    'and one that is no campaign is a problem, said plainly',
    [
      problems('c'),
      problems({ id: 'c' }),
      problems({ id: 'The Conquest', chapters: [crown] }),
      problems({ id: 'c', chapters: [] }),
      campaignsIn(
        [
          packageOf({ campaign: { id: 'c', chapters: [crown] } }, '@x/one'),
          packageOf({ campaign: { id: 'c', chapters: [crown] } }, '@x/two'),
        ],
        sets
      ).problems,
    ],
    [
      [
        '@x/story has `civ-clone.campaign` "c", which isn\'t `{ "id": "…", "chapters": [ … ] }`',
      ],
      [
        '@x/story has `civ-clone.campaign` {"id":"c"}, which isn\'t `{ "id": "…", "chapters": [ … ] }`',
      ],
      [
        '@x/story declares a campaign with the id "The Conquest", which isn\'t lower-case letters, digits and hyphens, starting with a letter',
      ],
      ['campaign c (@x/story) has no chapters'],
      ['the campaign c is declared twice, by @x/one and by @x/two'],
    ]
  );
  expect(
    'as is a chapter that can’t be played: not whole, its id no id or another’s, its set not installed or no scenario, and its seat not there or not a person’s',
    [
      chaptered({ id: 'one', set: 'fixture-hill' }),
      chaptered({ ...crown, id: 'one.two' }),
      chaptered(crown, { ...landing, id: 'crown' }),
      chaptered({ ...crown, set: 'missing' }),
      chaptered({ ...crown, set: 'plain' }),
      chaptered({ ...crown, seat: 'Wei' }),
      chaptered({ ...landing, seat: 'Shu' }),
    ],
    [
      [
        'campaign c (@x/story) has a chapter {"id":"one","set":"fixture-hill"} (its number 1), which isn\'t `{ "id": "…", "set": "…", "seat": "…" }`',
      ],
      [
        'campaign c (@x/story) has a chapter with the id "one.two", which isn\'t lower-case letters, digits and hyphens, starting with a letter',
      ],
      ['campaign c (@x/story) has two chapters with the id crown'],
      [
        'campaign c (@x/story)\'s chapter crown is played on the set "missing", which isn\'t installed',
      ],
      [
        "campaign c (@x/story)'s chapter crown is played on the set plain, which isn't a scenario (`scenario`)",
      ],
      [
        'campaign c (@x/story)\'s chapter crown is played as "Wei", which has no seat in the scenario fixture-hill',
      ],
      [
        "campaign c (@x/story)'s chapter landing is played as Shu, a seat of the scenario fixture-shore that a person may not play (`choosable`)",
      ],
    ]
  );

  const declared = (listed: unknown) =>
    resolvePluginSets(
      {
        s: {
          rules: '@x/rules',
          plugins: ['@x/a'],
          offered: false,
          scenario: { seats: OTHER.seats, listed },
        },
      },
      [{ name: '@x/a', dependencies: [], conflicts: [] }]
    );

  expect(
    'a scenario may say it isn’t in the Scenarios menu, which is kept only where it says so, and must be true or false',
    [
      declared(false).sets[0].scenario.listed,
      'listed' in declared(true).sets[0].scenario,
      'listed' in declared(undefined).sets[0].scenario,
      declared('no').problems,
    ],
    [
      false,
      false,
      false,
      [
        'set s has `scenario` {"seats":[{"civilization":"Wu","choosable":true}],"listed":"no"}, whose `listed` isn\'t true or false',
      ],
    ]
  );

  // A UI package's looks for its campaigns, a part of its own.
  const looks = packageOf(
    { when: ['@x/story'], ui: { campaigns: './campaigns.ts' } },
    '@x/ui-story'
  );

  writeFileSync(join(looks, 'campaigns.ts'), 'export default [];\n');

  const { packages } = uiPackagesIn([looks], () => true),
    { pageParts } = uiPackageFiles(packages, scratch);

  expect(
    'and a UI package’s looks for them are handed to the page, by the package’s name, whatever its page part',
    [
      pageParts.includes(
        `import campaigns0 from '${join(looks, 'campaigns.ts')}';`
      ),
      pageParts.includes('"@x/ui-story": campaigns0,'),
      /import page\d/.test(pageParts),
      uiPackagesIn(
        [packageOf({ when: ['@x/story'], ui: { campaigns: './none.ts' } })],
        () => true
      ).problems,
    ],
    [
      true,
      true,
      false,
      ["@x/story's campaigns part, ./none.ts, does not exist"],
    ]
  );
};

const progress = (): void => {
  const states = (won: string[]): string[] =>
    chapterStates(CAMPAIGN, won).map(({ state }) => state);

  expect(
    'the first chapter not won is next, and those after it are locked, but for any won already',
    [
      states([]),
      states(['landing']),
      states(['landing', 'defence']),
      states(['landing', 'defence', 'crown']),
      states(['crown']),
      states(['gone']),
    ],
    [
      ['next', 'locked', 'locked'],
      ['done', 'next', 'locked'],
      ['done', 'done', 'next'],
      ['done', 'done', 'done'],
      ['next', 'locked', 'done'],
      ['next', 'locked', 'locked'],
    ]
  );

  local.values.clear();
  keepChapterWon(CAMPAIGN, defence);
  keepChapterWon(CAMPAIGN, landing);
  keepChapterWon(CAMPAIGN, landing);
  keepChapterWon({ ...CAMPAIGN, id: 'another' }, crown);

  expect(
    'a chapter won is kept in the browser, once, each campaign’s apart, and read in the campaign’s order',
    [
      [...local.values],
      chaptersWon(CAMPAIGN),
      chaptersWon({ ...CAMPAIGN, id: 'another' }),
      chaptersWon({ ...CAMPAIGN, id: 'constructor' }),
    ],
    [
      [
        [
          'civ.campaigns',
          '{"fixture-campaign":["defence","landing"],"another":["crown"]}',
        ],
      ],
      ['landing', 'defence'],
      ['crown'],
      [],
    ]
  );

  const refusing = () => ({
      getItem: (): string => {
        throw new Error('blocked');
      },
      setItem: (): void => {
        throw new Error('blocked');
      },
    }),
    holding = (value: string) => () => ({
      getItem: () => value,
      setItem: () => {},
    });

  // Campaigns of their own, as what isn't kept is remembered for the page's life.
  const blocked = { ...CAMPAIGN, id: 'blocked' },
    without = { ...CAMPAIGN, id: 'without' };

  keepChapterWon(blocked, defence, refusing);
  keepChapterWon(blocked, landing, refusing);
  keepChapterWon(without, landing, () => null);

  expect(
    'a chapter the browser won’t keep is won for as long as the page is open, and kept with the next it will',
    [
      chaptersWon(blocked, refusing),
      chaptersWon(without, () => null),
      ((): unknown => {
        local.values.clear();
        keepChapterWon(blocked, crown);

        return [...local.values];
      })(),
    ],
    [
      ['landing', 'defence'],
      ['landing'],
      [['civ.campaigns', '{"blocked":["defence","landing","crown"]}']],
    ]
  );

  expect(
    'storage that is blocked, or holds anything else, is a campaign not begun',
    [
      chaptersWon(CAMPAIGN, refusing),
      chaptersWon(CAMPAIGN, () => null),
      chaptersWon(CAMPAIGN, holding('nonsense')),
      chaptersWon(CAMPAIGN, holding('[1]')),
      chaptersWon(CAMPAIGN, holding('{"fixture-campaign":"landing"}')),
      chaptersWon(CAMPAIGN, holding('{"fixture-campaign":[4,"crown"]}')),
    ],
    [[], [], [], [], [], ['crown']]
  );
  expect(
    'and a game’s chapter is a campaign and a chapter by id, whatever else a save says',
    [
      gameChapterFrom({ id: 'c', chapter: 'one', more: 1 }),
      gameChapterFrom({ id: 'c' }),
      gameChapterFrom({ id: '', chapter: 'one' }),
      gameChapterFrom({ id: 1, chapter: 'one' }),
      gameChapterFrom('c'),
      gameChapterFrom(null),
      gameChapterFrom(undefined),
    ],
    [{ id: 'c', chapter: 'one' }, null, null, null, null, null, null]
  );
  local.values.clear();
};

/** A page's transport to a worker that has the campaign's scenarios. Everything is in `log`. */
const fakeWorker = () => {
  const log: [string, unknown][] = [],
    set = (id: string, scenario?: unknown) => ({
      id,
      tileset: null,
      tilesets: [],
      original: null,
      ...(scenario === undefined ? {} : { offered: false, scenario }),
    });
  let chosen: string | null = null;

  return {
    log,
    transport: {
      replace: (): void => void (chosen = null),
      send: (channel: string, data: unknown): void =>
        void log.push([`send:${channel}`, data]),
      receive: (): (() => void) => () => {},
      receiveOnce: (): (() => void) => () => {},
      request: (request: Request): Promise<unknown> => {
        const [args] = request.args();

        log.push([request.channel(), args]);

        switch (request.channel()) {
          case 'pluginSets':
            return Promise.resolve({
              sets: [
                set('civ1-enhanced'),
                set('fixture-shore', SHARED),
                set('fixture-hill', OTHER),
              ],
              default: 'civ1-enhanced',
              chosen,
            });
          case 'choosePluginSet':
            chosen =
              typeof args === 'string' ? args : (args as { id: string }).id;

            return Promise.resolve(chosen);
          case 'difficulties':
            return Promise.resolve([{ name: 'Chieftain', level: 0 }]);
          case 'setOptions':
            return Promise.resolve(null);
          default:
            return new Promise(() => {});
        }
      },
    } as unknown as Transport,
  };
};

const text = (element: Element | null | undefined): string =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim(),
  windows = (): HTMLElement[] =>
    Array.from(document.querySelectorAll<HTMLElement>('dialog[open]')),
  top = (): HTMLElement => windows().pop()!,
  each = (selector: string): string[] =>
    Array.from(top().querySelectorAll(selector)).map(text),
  // The way out last, wherever the interface puts it: the modern one has it first.
  buttons = (): string[] => {
    const all = each('footer button'),
      out = ['Back', 'Close'];

    return [
      ...all.filter((label) => !out.includes(label)),
      ...all.filter((label) => out.includes(label)),
    ];
  },
  press = async (label: string): Promise<void> => {
    (
      Array.from(top().querySelectorAll('footer button')).find(
        (button) => text(button) === label
      ) as HTMLButtonElement
    ).click();
    await settle();
  },
  // What a story says, as it's read: over it, its heading, its paragraphs, its facts.
  story = () => ({
    kicker: text(top().querySelector('header')).replace(/Close$/, ''),
    heading: text(top().querySelector('.story-heading')),
    text: each('.story-text p'),
    facts: each('.story-facts dt, .story-facts dd'),
    picture: top().querySelector('.story-picture img')?.getAttribute('src'),
    buttons: buttons(),
  }),
  chapters = (): [string, string, string | null, boolean][] =>
    Array.from(top().querySelectorAll<HTMLButtonElement>('.story-choice')).map(
      (choice) => [
        text(choice.querySelector('.story-choice-name')),
        text(choice.querySelector('.story-choice-detail')),
        choice.querySelector('[role=img]')!.getAttribute('aria-label'),
        choice.getAttribute('aria-disabled') === 'true',
      ]
    ),
  chapterNamed = (name: string): HTMLButtonElement =>
    Array.from(top().querySelectorAll<HTMLButtonElement>('.story-choice')).find(
      (choice) => text(choice.querySelector('.story-choice-name')) === name
    )!,
  chooseChapter = async (name: string): Promise<void> => {
    chapterNamed(name).click();
    await settle();
  },
  // As a browser has it: the key, which clicks the button it's pressed on unless it's been seen to.
  enterChapter = async (name: string, repeat = false): Promise<void> => {
    const choice = chapterNamed(name),
      event = new (globalThis as any).Event('keydown', {
        bubbles: true,
        cancelable: true,
      });

    Object.assign(event, { key: 'Enter', repeat });

    if (choice.dispatchEvent(event)) {
      choice.click();
    }

    await settle();
  },
  // Whichever interface's list is on top: the only one of its rows, or the first.
  chooseFirst = async (interfaceName: string): Promise<void> => {
    if (interfaceName === 'modern') {
      (top().querySelector('.btn-primary') as HTMLButtonElement).click();
    } else {
      top()
        .querySelector('select')!
        .dispatchEvent(
          new (globalThis as any).KeyboardEvent('keydown', {
            bubbles: true,
            key: 'Enter',
          })
        );
    }

    await settle();
  };

const openMenu = async (interfaceName: string, transport: Transport) => {
    document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());
    document.body.innerHTML = '';

    const element = document.createElement('div');

    document.body.append(element);

    const menu =
      interfaceName === 'modern'
        ? new TitleMenu(element, transport)
        : new MainMenu(element, transport);

    await settle();

    return { element, menu };
  },
  itemOf = (element: HTMLElement, label: string): HTMLButtonElement | null =>
    Array.from(
      element.querySelectorAll<HTMLButtonElement>('button:not([hidden])')
    ).find(
      (button) => text(button.querySelector('.label') ?? button) === label
    ) ?? null;

const ending = (given: Partial<GameOverDetails>): GameOverDetails => ({
    id: 'GameResult-1',
    reason: 'fixture-ending',
    you: { civilization: 'Wei', leader: 'CaoCao' },
    winner: null,
    turn: 22,
    year: 1066,
    difficulty: null,
    score: {
      terms: [],
      bonus: null,
      total: 1234,
      scoringComplete: false,
    } as any,
    rating: null,
    famousLeader: null,
    discovery: null,
    scoringComplete: false,
    keepPlaying: true,
    ...given,
  }),
  YOU = { civilization: 'Wei', leader: null, you: true, known: true },
  THEM = { civilization: 'Wu', leader: null, you: false, known: true },
  // Won by the person here, playing the later chapters' seat.
  WON_AS_WU = {
    you: { civilization: 'Wu', leader: 'SunQuan' },
    winner: { ...THEM, you: true },
  };

(async (): Promise<void> => {
  generator();

  await i18next.init({ ...i18nOptions, lng: 'en' });
  addFormatters(i18next);
  await import('./lib/strings');
  // Names for the seats: no campaign's own package is here to give any.
  await import('@civ-clone/ui-three-kingdoms/translations/en');
  resetStore();

  i18next.addResources('en', 'default', {
    'Campaign.fixture-campaign.name': 'The Fixture & Co',
    'Campaign.fixture-campaign.description': 'Two shores and a hill.',
    'Campaign.fixture-campaign.introduction': 'It began.\n\nIt went on.',
    'Campaign.fixture-campaign.chapters.landing.title': 'The landing',
    'Campaign.fixture-campaign.chapters.landing.when':
      '20 September 1066, by the shore',
    'Campaign.fixture-campaign.chapters.landing.briefing':
      'Land.\n\nThen <hold>.',
    'Campaign.fixture-campaign.chapters.landing.won': 'You landed.',
    'Campaign.fixture-campaign.chapters.landing.lost': 'You drowned.',
    'Campaign.fixture-campaign.chapters.defence.title': 'The defence',
    'Campaign.fixture-campaign.chapters.crown.title': 'The crown',
  });

  progress();

  expect(
    'campaigns are asked for in the page’s address, and not otherwise',
    ['', '?campaigns=1', '?campaigns=0', '?scenarios=1'].map(campaignsAsked),
    [false, true, false, false]
  );

  // Their looks, there before any game.
  const error = console.error,
    said: unknown[] = [];

  console.error = (...what: unknown[]): void => void said.push(what[0]);
  useCampaignLooks({
    '@x/ui-broken': { topics: [] },
    '@x/ui-story': [
      {
        topics: ['campaign/fixture-campaign'],
        colours: { paper: '#eee', ink: '#111', accent: '#600' },
        seal: { text: 'F' },
        pictures: {
          'campaign/fixture-campaign': { src: './cover.jpg' },
          'campaign/fixture-campaign/landing': { src: './landing.jpg' },
          'campaign/fixture-campaign/landing/won': { src: './landed.jpg' },
        },
      },
    ],
  });
  console.error = error;

  expect(
    'a UI package’s looks dress a campaign and its chapters, a chapter’s picture for whatever it has none of its own for; one that isn’t a look is said and passed over',
    [
      said,
      storyStyle('campaign/fixture-campaign/crown/lost')?.seal?.text,
      [
        'campaign/fixture-campaign',
        'campaign/fixture-campaign/landing/briefing',
        'campaign/fixture-campaign/landing/won',
        'campaign/fixture-campaign/crown/won',
      ].map((topic) => storyPicture(topic)?.src),
    ],
    [
      ["@x/ui-broken's campaign can't be told its own way:"],
      'F',
      [
        'dist/cover.jpg',
        'dist/landing.jpg',
        'dist/landed.jpg',
        'dist/cover.jpg',
      ],
    ]
  );

  setScenarios([
    { id: 'fixture-shore', tilesets: [], listed: false },
    { id: 'fixture-hill', tilesets: [], listed: false },
  ]);

  const listing = fakeWorker();

  expect(
    'a scenario that isn’t listed is in no Scenarios menu, and brings none about',
    [
      hasScenarios(),
      scenarioChoices(
        (await listing.transport.request(
          new Request('pluginSets', []) as any
        )) as any
      ).length,
    ],
    [false, 0]
  );

  // The page's part, with no campaigns as without `?campaigns=1`: nothing of them, whatever a save says.
  let worker = fakeWorker(),
    returned = 0;

  addMainMenuExtra(scenariosMenuExtra(() => worker.transport));
  addMainMenuExtra(campaignsMenuExtra(() => worker.transport));
  followCampaigns(() => worker.transport);
  provideStartPreparation(async (): Promise<boolean> => true);
  provideMainMenuReturn((): void => void returned++);

  const chapterEnd = (
    given: Partial<GameOverDetails>,
    away: EndedAway[] = []
  ): { opened: boolean; left: () => number } => {
    let left = 0;

    return {
      opened:
        openChapterEnding(ending(given), {
          away,
          leaving: () => void left++,
        }) !== null,
      left: () => left,
    };
  };

  expect(
    'with no campaigns here, the menu has no item and a chapter’s game ends as any other, with nothing kept of it',
    [
      installedCampaigns(),
      mainMenuExtras().map(({ name }) => name),
      chapterEnd({
        campaign: { id: CAMPAIGN.id, chapter: 'landing' },
        winner: YOU,
      }).opened,
      [...local.values],
    ],
    [[], [], false, []]
  );

  // Every picture fetched ahead, rather than as it's told.
  const fetched: [string | null, string][] = [],
    make = document.createElement.bind(document);

  document.createElement = ((name: string) => {
    const element = make(name);

    if (name === 'img') {
      const set = element.setAttribute.bind(element);

      element.setAttribute = (attribute: string, value: string): void => {
        set(attribute, value);

        if (attribute === 'fetchpriority') {
          queueMicrotask(
            () => void fetched.push([element.getAttribute('src'), value])
          );
        }
      };
    }

    return element;
  }) as typeof document.createElement;

  for (const interfaceName of ['modern', 'classic']) {
    const what = (description: string): string =>
      `${interfaceName}: ${description}`;

    applyInterface(interfaceName, null);
    local.values.clear();
    returned = 0;
    setCampaigns([CAMPAIGN]);

    // A chapter whose scenario's art isn't here can't be come to, so the campaign isn't begun.
    setScenarios([
      { id: 'fixture-shore', tilesets: [], listed: false },
      { id: 'fixture-hill', tilesets: ['art-nobody-has'], listed: false },
    ]);

    expect(
      what('a campaign with a chapter this page can’t draw isn’t offered'),
      mainMenuExtras().length,
      0
    );

    setScenarios([
      { id: 'fixture-shore', tilesets: [], listed: false },
      { id: 'fixture-hill', tilesets: [], listed: false },
    ]);
    worker = fakeWorker();

    let { element, menu } = await openMenu(interfaceName, worker.transport);

    expect(
      what('the menu offers Campaigns, and no Scenarios, as none is listed'),
      [
        itemOf(element, 'Campaigns') !== null,
        itemOf(element, 'Scenarios') !== null,
      ],
      [true, false]
    );

    itemOf(element, 'Campaigns')!.click();
    await settle();

    expect(
      what(
        'it lists the campaigns, each with how many of its chapters are won'
      ),
      interfaceName === 'modern'
        ? [
            each('.ui-choice-name'),
            each('.ui-choice-meta'),
            text(top().querySelector('.ui-choice-row')).includes('0/3'),
            text(top().querySelector('.btn-primary')),
          ]
        : each('option'),
      interfaceName === 'modern'
        ? [
            ['The Fixture & Co'],
            ['Two shores and a hill.'],
            true,
            'Open The Fixture & Co',
          ]
        : ['The Fixture & Co (0/3 chapters won)']
    );

    expect(
      what('with its picture and the first briefing’s fetched already'),
      // Once for the page, so as the first interface is shown.
      fetched.splice(0),
      interfaceName === 'modern'
        ? [
            ['dist/cover.jpg', 'high'],
            ['dist/landing.jpg', 'high'],
          ]
        : []
    );

    await chooseFirst(interfaceName);

    expect(
      what(
        'a campaign has its introduction and its picture, and its chapters: the first to play, the rest locked'
      ),
      [story(), chapters(), top().classList.contains('story-dressed')],
      [
        {
          kicker: 'Campaign',
          heading: 'The Fixture & Co',
          text: ['It began.', 'It went on.'],
          facts: [],
          picture: 'dist/cover.jpg',
          buttons: ['Play The landing', 'Close'],
        },
        [
          ['The landing', '20 September 1066, by the shore', 'To do', false],
          ['The defence', '', 'Locked', true],
          ['The crown', '', 'Locked', true],
        ],
        true,
      ]
    );

    await enterChapter('The defence');

    expect(
      what('Enter on a chapter that’s locked does nothing'),
      [story().heading, windows().length],
      ['The Fixture & Co', 1]
    );

    await enterChapter('The landing', true);

    expect(
      what('nor does a key held from before'),
      [story().heading, windows().length],
      ['The Fixture & Co', 1]
    );

    await enterChapter('The landing');

    expect(
      what('and on one to play opens it, as choosing it does'),
      [story().heading, story().buttons, windows().length],
      ['The landing', ['Play', 'Back'], 1]
    );

    // Still held, it comes to the briefing now.
    const held = new (globalThis as any).Event('keydown', {
      bubbles: true,
      cancelable: true,
    });

    Object.assign(held, { key: 'Enter', repeat: true });
    top().dispatchEvent(held);
    await settle();

    expect(
      what('and the briefing stays while that Enter is held'),
      [windows().length, held.defaultPrevented],
      [1, true]
    );

    await press('Back');
    await chooseChapter('The landing');

    expect(
      what(
        'a chapter has its briefing, its own picture, when and where it is and who it’s played as; the campaign has gone from under it'
      ),
      [story(), windows().length],
      [
        {
          kicker: 'The Fixture & Co',
          heading: 'The landing',
          text: ['Land.', 'Then <hold>.'],
          facts: [
            'When and where',
            '20 September 1066, by the shore',
            'You play',
            'Wei (Cao Cao)',
          ],
          picture: 'dist/landing.jpg',
          buttons: ['Play', 'Back'],
        },
        1,
      ]
    );

    await press('Back');

    expect(
      what('Back is to the campaign'),
      [story().heading, windows().length],
      ['The Fixture & Co', 1]
    );

    await press('Play The landing');
    await press('Play');

    const asked = text(top().querySelector('header')).replace(/Close$/, '');

    await chooseFirst(interfaceName);

    expect(
      what(
        'then the level is asked, and the scenario starts in the chapter’s seat, told which chapter it is; the menu goes'
      ),
      [
        asked,
        worker.log.filter(([channel]) =>
          ['choosePluginSet', 'setOptions', 'send:start'].includes(channel)
        ),
        element.classList.contains('active'),
      ],
      [
        'Difficulty level',
        [
          ['choosePluginSet', 'fixture-shore'],
          [
            'setOptions',
            {
              difficulty: 'Chieftain',
              ruleSets: [],
              seats: [
                { kind: 'human', civilization: 'Wei', leader: 'CaoCao' },
                { kind: 'computer', civilization: 'Wu', leader: 'SunQuan' },
                { kind: 'computer', civilization: 'Shu' },
              ],
              campaign: { id: 'fixture-campaign', chapter: 'landing' },
            },
          ],
          ['send:start', null],
        ],
        false,
      ].map((value, index) =>
        // As the request is sent: what isn't said comes first.
        index === 1
          ? (value as [string, any][]).map(([channel, data]) =>
              channel === 'setOptions'
                ? [
                    channel,
                    {
                      seats: data.seats,
                      campaign: data.campaign,
                      difficulty: data.difficulty,
                      ruleSets: data.ruleSets,
                    },
                  ]
                : [channel, data]
            )
          : value
      )
    );

    menu.remove();

    // How it ends.
    const at = (chapter: string) => ({
      campaign: { id: CAMPAIGN.id, chapter },
    });

    document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());

    const lost = chapterEnd({ ...at('landing'), winner: THEM });

    expect(
      what(
        'lost to another: its own words, no score, and the way to try again or to the campaign; nothing is won'
      ),
      [lost.opened, story(), chaptersWon(CAMPAIGN)],
      [
        true,
        {
          kicker: 'Chapter lost',
          heading: 'The landing',
          text: ['You drowned.'],
          facts: [],
          picture: 'dist/landing.jpg',
          buttons: ['Try again', 'Campaign'],
        },
        [],
      ]
    );

    await press('Try again');

    expect(
      what('Try again leaves the game for the menu, once'),
      [lost.left(), returned, windows().length],
      [1, 1, 0]
    );

    worker = fakeWorker();
    ({ element, menu } = await openMenu(interfaceName, worker.transport));

    expect(
      what('which opens the chapter’s briefing again, over itself'),
      [story().heading, story().buttons, tab.values.size],
      ['The landing', ['Play', 'Back'], 0]
    );

    // Started from there, the menu goes as it does for a game started from its own item.
    await press('Play');
    await chooseFirst(interfaceName);

    expect(
      what('and a game started from there takes the menu away too'),
      [
        worker.log.some(([channel]) => channel === 'send:start'),
        element.classList.contains('active'),
      ],
      [true, false]
    );

    menu.remove();

    // Nobody winning, and being destroyed, are losses too.
    expect(
      what(
        'a game nobody won, one retired from and one’s own destruction are lost'
      ),
      [
        { reason: 'retired' },
        { reason: 'destroyed', score: null, keepPlaying: false },
      ].map((given) => {
        chapterEnd({ ...at('landing'), ...given });

        const { kicker, facts } = story();

        top().remove();

        return [kicker, facts];
      }),
      [
        ['Chapter lost', []],
        ['Chapter lost', []],
      ]
    );

    chapterEnd({ ...at('landing'), winner: YOU });

    expect(
      what('won: its own words and picture, kept, with the way on'),
      [story(), chaptersWon(CAMPAIGN)],
      [
        {
          kicker: 'Chapter won',
          heading: 'The landing',
          text: ['You landed.'],
          facts: [],
          picture: 'dist/landed.jpg',
          buttons: ['Next chapter', 'Campaign'],
        },
        ['landing'],
      ]
    );

    top().remove();
    chapterEnd({ ...at('landing'), winner: YOU, rating: 42 });

    expect(
      what('and none enters the Hall of Fame, whose scores are of whole games'),
      hallOfFame().map(({ score, rating }) => [score, rating]),
      []
    );

    await press('Next chapter');
    worker = fakeWorker();
    ({ element, menu } = await openMenu(interfaceName, worker.transport));

    expect(
      what('Next chapter opens the next one’s briefing, in its own seat'),
      [story().heading, story().facts, story().text],
      ['The defence', ['You play', 'Wu (Sun Quan)'], []]
    );

    await press('Back');

    expect(
      what('the campaign now has the first done, to play again, and the next'),
      [chapters(), story().buttons],
      [
        [
          ['The landing', '20 September 1066, by the shore', 'Done', false],
          ['The defence', '', 'To do', false],
          ['The crown', '', 'Locked', true],
        ],
        ['Play The defence', 'Close'],
      ]
    );

    await chooseChapter('The landing');

    expect(what('one done can be replayed'), story().heading, 'The landing');

    menu.remove();
    document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());

    // Replayed and lost, it is still won.
    chapterEnd(at('landing'));
    top().remove();

    // The last two, with no words of their own.
    chapterEnd({ ...at('defence'), ...WON_AS_WU });

    const plain = story().text;

    top().remove();
    chapterEnd({ ...at('crown'), ...WON_AS_WU });

    expect(
      what(
        'a chapter lost after it was won stays won; one with no words of its own says so plainly; and the last says the campaign is finished, with only the campaign to go to'
      ),
      [plain, story().text, story().buttons, chaptersWon(CAMPAIGN)],
      [
        ['The chapter is won.'],
        [
          'The chapter is won.',
          'That was the last chapter. You have finished The Fixture & Co.',
        ],
        ['Campaign'],
        ['landing', 'defence', 'crown'],
      ]
    );

    await press('Campaign');
    ({ element, menu } = await openMenu(interfaceName, worker.transport));

    expect(
      what('which has every chapter done, and none to play next'),
      [chapters().map(([, , state]) => state), story().buttons],
      [['Done', 'Done', 'Done'], ['Close']]
    );

    menu.remove();
    document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());

    expect(
      what(
        'an ordinary game, a chapter there isn’t, the others’ game going on or ending after ours, and a defeat in a game kept playing once it was over, each end as every game does'
      ),
      [
        { winner: YOU },
        { ...at('nowhere'), winner: YOU },
        { campaign: { id: 'nowhere', chapter: 'landing' }, winner: YOU },
        { ...at('landing'), goesOn: true as const },
        { ...at('landing'), afterYours: true as const },
        { ...at('landing'), reason: 'destroyed', scoringComplete: true },
      ].map((given) => chapterEnd(given).opened),
      [false, false, false, false, false, false]
    );
    expect(what('and open nothing'), windows().length, 0);

    // Who it's won as, and who else is in it.
    local.values.clear();

    const wrongSeat = chapterEnd({ ...at('defence'), winner: YOU }).opened,
      wonInWrongSeat = chaptersWon(CAMPAIGN),
      absent: EndedAway[] = [
        { player: 'Player-2', name: 'Ada', civilization: null },
      ],
      lostWithAbsent = chapterEnd(at('landing'), absent).opened,
      wonByLosing = chaptersWon(CAMPAIGN),
      wonWithAbsent = chapterEnd(
        { ...at('landing'), winner: YOU },
        absent
      ).opened;

    expect(
      what(
        'a chapter won in another’s seat isn’t won, and ends as every game does'
      ),
      [wrongSeat, wonInWrongSeat],
      [false, []]
    );
    expect(
      what(
        'as does one with people away from it, who are sent its ending from there; won, it’s still kept'
      ),
      [
        lostWithAbsent,
        wonByLosing,
        wonWithAbsent,
        chaptersWon(CAMPAIGN),
        windows().length,
      ],
      [false, [], false, ['landing'], 0]
    );

    // Won out of order, as a save from another browser can be.
    local.values.clear();
    chapterEnd({ ...at('crown'), ...WON_AS_WU });

    const lastFirst = [story().text, story().buttons];

    top().remove();
    local.values.clear();
    chapterEnd({ ...at('defence'), ...WON_AS_WU });

    const beforeLocked = [story().text, story().buttons];

    top().remove();

    expect(
      what(
        'the last chapter won with others still to win isn’t the campaign finished, and one won with an earlier still to win leads to no locked chapter: each goes to the campaign'
      ),
      [lastFirst, beforeLocked],
      [
        [['The chapter is won.'], ['Campaign']],
        [['The chapter is won.'], ['Campaign']],
      ]
    );
  }

  // What the menu is to open is the tab's to keep, as going back to it can take a new page; it's said once.
  goToCampaign({ id: 'c', chapter: 'one' });

  const inTab = [...tab.values];

  expect(
    'where the menu is to go outlasts the page, and is said once',
    [
      inTab,
      takeCampaignPlace(),
      takeCampaignPlace(),
      ((): unknown => {
        tab.setItem('civ.campaignPlace', '{"id":"c"}');

        return takeCampaignPlace();
      })(),
      ((): unknown => {
        tab.setItem('civ.campaignPlace', 'nonsense');

        return takeCampaignPlace();
      })(),
    ],
    [
      [['civ.campaignPlace', '{"id":"c","chapter":"one"}']],
      { id: 'c', chapter: 'one' },
      null,
      { id: 'c' },
      null,
    ]
  );
})()
  .catch((error) => {
    failures.push(`threw: ${error?.stack ?? error}`);
  })
  .then(() => {
    finished = true;

    if (failures.length > 0) {
      process.stderr.write(
        `FAIL campaigns: ${
          failures.length
        } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS campaigns: ${checks} checks\n`);
    process.exit(0);
  });
