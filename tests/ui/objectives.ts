// What a player has been set to do (#2124), as any plugin sets it with core-objective, on the page: the model that
//  turns the list a player is sent into what to show (DOM-free), what has changed from one update to the next and the
//  notices for it, said once; and what follows a game's, through what a plugin's own would go through: the report, in
//  both interfaces, with its key and its Game menu entry, the top bar's line, and Objectives beside a notice's OK. A
//  game with no objectives has none of it.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import {
  OBJECTIVES_KEY,
  OBJECTIVES_REPORT,
  followObjectives,
} from '@civ-clone/ui-client/game/ObjectivesFollow';
import {
  ObjectiveWatch,
  objectiveChanges,
  objectiveChecks,
  objectiveCities,
  objectiveFigure,
  objectiveLines,
  objectiveNotices,
  objectiveText,
  objectivesOf,
  shownObjectives,
} from '../../packages/client/lib/objectives';
import { Player, PlayerObjective } from '@civ-clone/ui-protocol/types';
import {
  ReportContext,
  openReport,
  registerReport,
} from '@civ-clone/ui-client/lib/reports';
import { linksFrom, noticeLinks } from '@civ-clone/ui-client/lib/noticeLinks';
import { noticeStories } from '@civ-clone/ui-client/lib/noticeStories';
import reportEntries, {
  reportForKey,
} from '@civ-clone/ui-client/lib/reportEntries';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { Notification } from '@civ-clone/ui-client/game/NotificationQueue';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import { closeOpened } from '@civ-clone/ui-platform/lib/opened';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import noticeText, {
  noticeBody,
  paragraphs,
} from '@civ-clone/ui-client/lib/noticeText';
import { ShownLine, ShownStory } from '@civ-clone/ui-client/lib/shownLines';
import { playerStats } from '@civ-clone/ui-client/lib/playerStats';
import { pluginReports } from '@civ-clone/ui-client/lib/pluginReports';

const failures: string[] = [];
let checks = 0,
  finished = false;

// A suite that never reaches its checks must not pass by exiting 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL objectives: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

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

// One as core-objective sends it.
const objective = (
  id: string,
  status: PlayerObjective['status'],
  given: Partial<PlayerObjective> = {}
): PlayerObjective => ({
  id,
  group: 'fixture',
  status,
  // A type the page has no words of its own for.
  condition: { type: 'fixture:done', count: 1 },
  progress: { current: 0, target: status === 'locked' ? 0 : 1 },
  requires: [],
  reward: null,
  endsGame: null,
  completedTurn: null,
  failedTurn: null,
  ...given,
});

// A storyline of five steps, as a scenario's is: one done, one failed, one to do, two to come. Ids as a plugin may
//  write them, kebab or with a namespace, a path or a dot in them.
const YE = 'three-kingdoms-wei-ye',
  RIVER = 'three-kingdoms:wei/cross-the-river',
  TILES = 'tutorial.explore',
  story = (): PlayerObjective[] => [
    objective(YE, 'complete', { reward: { gold: 150 }, completedTurn: 9 }),
    objective('fixture-lost', 'failed', { failedTurn: 12 }),
    objective(RIVER, 'active', {
      requires: [YE],
      progress: { current: 3, target: 5 },
      reward: { gold: 1500 },
    }),
    objective(TILES, 'locked', { requires: [RIVER] }),
    objective('fixture-unworded', 'locked', { requires: [TILES] }),
  ],
  playerWith = (objectives?: unknown, id = 'Player-1'): Player =>
    ({ id, ...(objectives === undefined ? {} : { objectives }) } as Player);

const storiesOf = (lines: ShownLine[]): ShownStory[] =>
  lines.filter((line): line is ShownStory => line.kind === 'story');

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');
  // Each objective's own words, as its plugin's UI package brings them.
  i18next.addResources('en', 'default', {
    [`Objectives.${YE}.title`]: 'Take Ye',
    [`Objectives.${YE}.story`]: 'Yuan Shao holds Ye.',
    [`Objectives.${YE}.completed`]: 'Ye is ours, & Hebei <falls>.',
    [`Objectives.${RIVER}.title`]: 'Cross the river',
    [`Objectives.${RIVER}.story`]: 'Sun Quan’s fleet waits at the Red Cliffs.',
    [`Objectives.${TILES}.title`]: 'Explore',
    'Objectives.fixture-lost.title': 'Hold the pass',
  });

  // The model.
  expect(
    'a player with no objectives, or with something else under the key, has none, and one that isn’t an objective is left out',
    [
      objectivesOf(playerWith()),
      objectivesOf(playerWith(null)),
      objectivesOf(playerWith('none')),
      objectivesOf(null),
      objectivesOf(
        playerWith([null, { id: 7 }, { id: 'a', status: 'odd' }, story()[0]])
      ).map(({ id }) => id),
    ],
    [[], [], [], [], [YE]]
  );
  expect(
    'an objective’s words are found by its id, whatever is in it, and without them its title is its id and the rest is nothing',
    [
      objectiveText(YE, 'title'),
      objectiveText(RIVER, 'title'),
      objectiveText(RIVER, 'story'),
      objectiveText(TILES, 'title'),
      objectiveText(YE, 'completed'),
      objectiveText('fixture-unworded', 'title'),
      objectiveText('fixture:un/worded.at-all', 'title'),
      objectiveText('fixture-unworded', 'story'),
      objectiveText(RIVER, 'completed'),
    ],
    [
      'Take Ye',
      'Cross the river',
      'Sun Quan’s fleet waits at the Red Cliffs.',
      'Explore',
      'Ye is ours, & Hebei <falls>.',
      'fixture-unworded',
      'fixture:un/worded.at-all',
      '',
      '',
    ]
  );
  expect(
    'what to show: the one to do, with how far along it is where there is more than one of something and its reward; those done and failed; and how many are to come, unnamed',
    shownObjectives(story()),
    {
      current: [
        {
          id: RIVER,
          title: 'Cross the river',
          story: 'Sun Quan’s fleet waits at the Red Cliffs.',
          progress: '3 of 5',
          checks: [],
          reward: 1500,
          cities: [],
        },
      ],
      completed: [
        {
          id: YE,
          title: 'Take Ye',
          story: 'Yuan Shao holds Ye.',
          progress: null,
          checks: [],
          reward: 150,
          cities: [],
        },
      ],
      failed: [
        {
          id: 'fixture-lost',
          title: 'Hold the pass',
          story: '',
          progress: null,
          checks: [],
          reward: null,
          cities: [],
        },
      ],
      hidden: 2,
    }
  );
  expect(
    'one thing to do has no count, and a count is never past its target',
    [
      shownObjectives([objective('a', 'active')]).current[0]?.progress,
      shownObjectives([
        objective('a', 'active', { progress: { current: 9, target: 5 } }),
      ]).current[0]?.progress,
      shownObjectives([
        objective('a', 'active', { progress: undefined as any }),
      ]).current[0]?.progress,
    ],
    [null, '5 of 5', null]
  );
  expect(
    'a text’s paragraphs are what a blank line parts; one paragraph stays a text',
    [
      paragraphs('One.\n\nTwo,\nstill two.\n \n\n\nThree.\n\n'),
      paragraphs('One line\nand another.'),
      paragraphs(''),
      paragraphs('\n\n One. \n\n'),
    ],
    [
      ['One.', 'Two,\nstill two.', 'Three.'],
      'One line\nand another.',
      '',
      'One.',
    ]
  );

  i18next.addResources('en', 'default', {
    [`Objectives.${RIVER}.story`]: 'The fleet waits.\n\nCross the river.',
  });
  expect(
    'and the report gives a story its paragraphs',
    storiesOf(objectiveLines(story())).map(({ text }) => text),
    [['The fleet waits.', 'Cross the river.']]
  );
  i18next.addResources('en', 'default', {
    [`Objectives.${RIVER}.story`]: 'Sun Quan’s fleet waits at the Red Cliffs.',
  });

  expect(
    'the report’s lines say it: the step to do as its notice tells it, its story, how far and the reward; that more follow; then those done and failed',
    objectiveLines(story()),
    [
      {
        kind: 'story',
        topic: `objective/${RIVER}/story`,
        heading: 'Cross the river',
        text: ['Sun Quan’s fleet waits at the Red Cliffs.'],
        facts: [
          { label: 'Progress', value: '3 of 5' },
          { label: 'Reward', value: '1,500 gold', picture: { yield: 'Gold' } },
        ],
      },
      { kind: 'text', text: '2 more steps follow.' },
      { kind: 'heading', text: 'Completed' },
      { kind: 'list', items: ['Take Ye'] },
      { kind: 'heading', text: 'Failed' },
      { kind: 'list', items: ['Hold the pass'] },
    ]
  );
  // The cities a condition asks for, as core-objective sends them: each named by its id, with what it is called now.
  const held = (city: string, name?: string) => ({
      type: 'city-held',
      city,
      orDestroyed: true,
      ...(name === undefined ? {} : { name }),
    }),
    north = objective(RIVER, 'active', {
      condition: {
        type: 'all-of',
        conditions: [
          held('City-6', 'Ye'),
          {
            type: 'any-of',
            conditions: [held('City-7', 'Nanpi'), held('City-6', 'Ye')],
          },
          held('City-9'),
          { type: 'year-reached', year: 207 },
        ],
      },
    });

  expect(
    'the cities an objective asks for are read from what it is sent, however deep, each once and in order, and none where it asks for none or they aren’t named',
    [
      objectiveCities(north),
      objectiveCities(
        objective(YE, 'active', { condition: held('City-6', 'Ye') })
      ),
      objectiveCities(objective(YE, 'active', { condition: held('City-6') })),
      objectiveCities(objective(YE, 'active')),
      objectiveCities({ condition: null } as any),
    ],
    [['Ye', 'Nanpi'], ['Ye'], [], [], []]
  );
  expect(
    'and the report says them under the story, as they are called now: one as City, several as Cities',
    [
      storiesOf(objectiveLines([north]))[0]?.facts,
      storiesOf(
        objectiveLines([
          objective(YE, 'active', { condition: held('City-6', 'Yecheng') }),
        ])
      )[0]?.facts,
    ],
    [
      [{ label: 'Cities', value: 'Ye, Nanpi' }],
      [{ label: 'City', value: 'Yecheng' }],
    ]
  );
  {
    // Three cities kept until a year, as the Three Kingdoms' first step is sent.
    const part = (current: number, target = 1) => ({ current, target }),
      several = (
        conditions: PlayerObjective['condition'][],
        parts: PlayerObjective['parts']
      ) =>
        objective(YE, 'active', {
          condition: { type: 'all-of', conditions },
          progress: part(3, conditions.length),
          parts,
        }),
      cities = [
        held('City-1', 'Xuchang'),
        held('City-2', 'Luoyang'),
        held('City-3', 'Chenliu'),
      ],
      until = { type: 'year-reached', year: 202 },
      keep = several(
        [...cities, until],
        [part(1), part(0), part(1), part(200.5, 202)]
      ),
      ready = several(
        [...cities, until],
        [part(1), part(1), part(1), part(200.5, 202)]
      );

    expect(
      'one of several parts lists each, done or not: its cities counted together, and the year they are held until',
      [objectiveChecks(keep), objectiveChecks(ready)],
      [
        [
          { text: '2/3 cities', done: false },
          { text: 'Hold until 202 CE', done: false },
        ],
        [
          { text: '3/3 cities', done: true },
          { text: 'Hold until 202 CE', done: false },
        ],
      ]
    );
    expect(
      'the report has the list, and no count beside it; the top bar’s line, the first part still to do',
      [
        storiesOf(objectiveLines([keep])).map(({ facts, checks }) => [
          facts,
          checks,
        ]),
        objectiveFigure([keep])?.detail,
        objectiveFigure([ready])?.detail,
      ],
      [
        [
          [
            [{ label: 'Cities', value: 'Xuchang, Luoyang, Chenliu' }],
            [
              { text: '2/3 cities', done: false },
              { text: 'Hold until 202 CE', done: false },
            ],
          ],
        ],
        '2/3 cities',
        'Hold until 202 CE',
      ]
    );
    expect(
      'one city is a city; a year with no city to hold is waited for; cities and gold are counted, and never past what is asked',
      [
        objectiveChecks(
          several([cities[0]!, until], [part(0), part(202, 202)])
        ),
        objectiveChecks(
          several([cities[0]!, until], [part(1), part(202, 202)])
        ),
        objectiveChecks(
          several(
            [
              { type: 'cities-owned', count: 7 },
              { type: 'gold-held', count: 1500 },
              until,
            ],
            [part(9, 7), part(1200, 1500), part(200, 202)]
          )
        ),
        objectiveChecks(
          objective(YE, 'active', {
            condition: { type: 'cities-owned', count: 7 },
            progress: part(5, 7),
          })
        ),
      ],
      [
        // The year has come and the city is lost, so it wasn't held.
        [
          { text: '0/1 city', done: false },
          { text: 'Hold until 202 CE', done: false },
        ],
        [
          { text: '1/1 city', done: true },
          { text: 'Hold until 202 CE', done: true },
        ],
        [
          { text: '7/7 cities', done: true },
          { text: '1,200/1,500 gold', done: false },
          { text: 'Wait until 202 CE', done: false },
        ],
        [{ text: '5/7 cities', done: false }],
      ]
    );

    const day = several(
        [cities[0]!, { type: 'year-reached', year: 1066 + 286 / 365 }],
        [part(1), part(1066 + 262 / 365, 1066 + 286 / 365)]
      ),
      daily = 1 / 365;

    expect(
      'the year to hold until is the day it is where the game’s turns are that short, wherever it’s said; with two turns to the year it is the year alone, as ever',
      [
        objectiveChecks(day, daily)[1]?.text,
        objectiveChecks(day, daily / 24)[1]?.text,
        shownObjectives([day], daily).current[0]?.checks[1]?.text,
        storiesOf(objectiveLines([day], daily))
          .flatMap(({ checks = [] }) => checks)
          .map(({ text }) => text),
        objectiveFigure([day], undefined, daily)?.detail,
        objectiveChecks(ready, 0.5)[1]?.text,
        objectiveChecks(day)[1]?.text,
      ],
      [
        'Hold until 14 October 1066',
        'Hold until 14 October 1066, 00:00',
        'Hold until 14 October 1066',
        ['1/1 city', 'Hold until 14 October 1066'],
        'Hold until 14 October 1066',
        'Hold until 202 CE',
        'Hold until 1066 CE',
      ]
    );

    const unworded = several(
        [cities[0]!, { type: 'fixture:done' }],
        [part(1), part(0)]
      ),
      older = several([...cities, until], undefined);

    expect(
      'with a part there are no words for, or none sent, it has its count as before; one city to take, any of several, and one done have no list',
      [
        shownObjectives([unworded]).current[0]?.checks,
        shownObjectives([unworded]).current[0]?.progress,
        shownObjectives([older]).current[0]?.checks,
        shownObjectives([older]).current[0]?.progress,
        objectiveChecks(objective(YE, 'active', { condition: cities[0]! })),
        objectiveChecks(
          objective(YE, 'active', {
            condition: { type: 'any-of', conditions: cities },
          })
        ),
        shownObjectives([{ ...keep, status: 'complete' }]).completed[0]?.checks,
        objectiveChecks({ condition: null, progress: null } as any),
        objectiveChecks(several([null as any, until], [part(1), part(1)])),
        objectiveChecks(several([cities[0]!, until], [part(1), null as any])),
      ],
      [[], '2 of 2', [], '3 of 4', [], [], [], [], [], []]
    );
  }

  expect(
    'with one to come, with all done, and with none',
    [
      objectiveLines([objective(YE, 'active'), objective(TILES, 'locked')]),
      objectiveLines([objective(YE, 'complete')]),
      objectiveLines([]),
    ],
    [
      [
        {
          kind: 'story',
          topic: `objective/${YE}/story`,
          heading: 'Take Ye',
          text: ['Yuan Shao holds Ye.'],
          facts: [],
        },
        { kind: 'text', text: 'One more step follows.' },
      ],
      [
        {
          kind: 'story',
          topic: `objective/${YE}/completed`,
          kicker: 'Objective completed',
          heading: 'Take Ye',
          text: ['Ye is ours, & Hebei <falls>.'],
        },
        { kind: 'text', text: 'Every objective is done.' },
        { kind: 'heading', text: 'Completed' },
        { kind: 'list', items: ['Take Ye'] },
      ],
      [{ kind: 'text', text: 'There are no objectives.' }],
    ]
  );
  expect(
    'with nothing to do now, it is the one done or failed latest that is told, whichever is first in the list',
    [
      [
        objective(YE, 'complete', { completedTurn: 9 }),
        objective(RIVER, 'failed', { failedTurn: 4 }),
      ],
      [
        objective(YE, 'complete', { completedTurn: 9 }),
        objective(RIVER, 'failed', { failedTurn: 9 }),
      ],
      [objective(YE, 'locked')],
    ].map((objectives) =>
      storiesOf(objectiveLines(objectives)).map(({ topic }) => topic)
    ),
    [[`objective/${YE}/completed`], [`objective/${RIVER}/failed`], []]
  );
  expect(
    'with the last one failed, it doesn’t say every objective is done',
    objectiveLines([objective(YE, 'failed', { failedTurn: 3 })]).some(
      (line) => line.kind === 'text' && line.text === 'Every objective is done.'
    ),
    false
  );
  expect(
    'the top bar’s line is the one to do, with how far along it is, and nothing for a player with nothing to do now',
    [
      objectiveFigure(story()),
      objectiveFigure([objective(YE, 'active')]),
      objectiveFigure([objective(YE, 'complete'), objective(TILES, 'locked')]),
      objectiveFigure([]),
    ],
    [
      { label: 'Objective', value: 'Cross the river', detail: '3 of 5' },
      { label: 'Objective', value: 'Take Ye' },
      null,
      null,
    ]
  );

  // What has changed.
  const before = [objective(YE, 'active'), objective(RIVER, 'locked')],
    after = [
      objective(YE, 'complete', { reward: { gold: 150 } }),
      objective(RIVER, 'active'),
    ],
    ids = ({ completed, activated }: ReturnType<typeof objectiveChanges>) => [
      completed.map(({ id }) => id),
      activated.map(({ id }) => id),
    ];

  expect(
    'between two lists: those now complete and those now to do, and nothing for one that is as it was or has only got further',
    [
      ids(objectiveChanges(before, after)),
      ids(objectiveChanges(after, after)),
      ids(
        objectiveChanges(before, [
          objective(YE, 'active', { progress: { current: 1, target: 2 } }),
          objective(RIVER, 'locked'),
        ])
      ),
      ids(objectiveChanges([], after)),
      ids(objectiveChanges(before, [objective(YE, 'failed')])),
    ],
    [
      [[YE], [RIVER]],
      [[], []],
      [[], []],
      [[YE], [RIVER]],
      [[], []],
    ]
  );

  {
    const loaded = new ObjectiveWatch(),
      started = new ObjectiveWatch();

    expect(
      'a watch says nothing of the first list it sees of a player, as a save’s is; then each change once; and keeps each player’s apart, so another’s first list is taken note of too and the first’s is still followed from where it was',
      [
        ids(loaded.next('Player-1', after)),
        ids(loaded.next('Player-1', after)),
        ids(loaded.next('Player-2', before)),
        ids(loaded.next('Player-2', after)),
        ids(loaded.next('Player-2', after)),
        ids(
          loaded.next('Player-1', [
            objective(YE, 'complete'),
            objective(RIVER, 'complete'),
          ])
        ),
      ],
      [
        [[], []],
        [[], []],
        [[], []],
        [[YE], [RIVER]],
        [[], []],
        [[RIVER], []],
      ]
    );
    expect(
      'a new game’s first list is new to the player: those to do are said, once, and never one already done',
      [
        ids(started.next('Player-1', after, true)),
        ids(started.next('Player-1', after, true)),
      ],
      [
        [[], [RIVER]],
        [[], []],
      ]
    );
  }

  const notices = objectiveNotices(objectiveChanges(before, after));

  expect(
    'the notices are data, held for the player to open, the one done first: each says the objective’s own words, with its reward, or its title where it has none',
    notices,
    [
      {
        bubble: true,
        key: 'Objective.completed',
        data: {
          objective: YE,
          title: 'Take Ye',
          text: 'Ye is ours, & Hebei <falls>.\n\nReward: 150 gold.',
        },
      },
      {
        bubble: true,
        key: 'Objective.active',
        data: {
          objective: RIVER,
          title: 'Cross the river',
          text: 'Sun Quan’s fleet waits at the Red Cliffs.',
        },
      },
    ]
  );
  expect(
    'a notice’s window has its body in paragraphs: the reward after what is said of the step',
    [noticeBody(notices[0]!), noticeBody(notices[1]!)],
    [
      ['Ye is ours, & Hebei <falls>.', 'Reward: 150 gold.'],
      'Sun Quan’s fleet waits at the Red Cliffs.',
    ]
  );
  expect(
    'and are worded by the page as any notice is, as text and escaped for a window',
    [
      noticeText(notices[0]!, 'title', true),
      noticeText(notices[0]!, 'body', true),
      noticeText(notices[0]!, 'body'),
      noticeText(notices[1]!, 'title', true),
      noticeText(notices[1]!, 'body', true),
      noticeText(
        objectiveNotices({
          completed: [objective('fixture-unworded', 'complete')],
          failed: [],
          activated: [],
        })[0]!,
        'body',
        true
      ),
    ],
    [
      'Objective completed: Take Ye',
      'Ye is ours, & Hebei <falls>.\n\nReward: 150 gold.',
      'Ye is ours, &amp; Hebei &lt;falls&gt;.\n\nReward: 150 gold.',
      'New objective: Cross the river',
      'Sun Quan’s fleet waits at the Red Cliffs.',
      'fixture-unworded',
    ]
  );

  // One failed: said too, after those done, in its plugin's words where it has them and by its title where not.
  i18next.addResources('en', 'default', {
    [`Objectives.${RIVER}.failed`]: 'The fleet burned at its moorings.',
  });

  const failedNotices = objectiveNotices(
    objectiveChanges(
      [objective(RIVER, 'active'), objective('fixture-lost', 'active')],
      [objective(RIVER, 'failed'), objective('fixture-lost', 'failed')]
    )
  );

  expect(
    'an objective failed is a notice too, with what its plugin says of that, or its title',
    failedNotices.map((notice) => [
      notice.key,
      notice.bubble,
      noticeText(notice, 'title', true),
      noticeText(notice, 'body', true),
    ]),
    [
      [
        'Objective.failed',
        true,
        'Objective failed: Cross the river',
        'The fleet burned at its moorings.',
      ],
      [
        'Objective.failed',
        true,
        'Objective failed: Hold the pass',
        'Hold the pass',
      ],
    ]
  );

  // Followed in a game.
  const game = (
    objectives: unknown,
    {
      loaded = false,
      late = false,
      observing = false,
      scope = new GameScope(),
    }: {
      loaded?: boolean;
      late?: boolean;
      observing?: boolean;
      scope?: GameScope;
    } = {}
  ) => {
    const listeners: (() => void)[] = [],
      said: Notification[] = [],
      opened: string[] = [];
    let player = playerWith(objectives);

    const followed = followObjectives(scope, {
      player: () => player,
      onUpdated: (listener) => {
        listeners.push(listener);

        return () => void listeners.splice(listeners.indexOf(listener), 1);
      },
      notify: (notification) => void said.push(notification),
      open: (id) => void opened.push(id),
      // A new game is new only in its first turn: `late` is once that has passed.
      fresh: () => !loaded && !late,
      observing,
    });

    return {
      scope,
      followed,
      opened,
      listening: () => listeners.length,
      update: (next: unknown, id = 'Player-1'): string[] => {
        player = playerWith(next, id);
        listeners.forEach((listener) => listener());

        return said
          .splice(0)
          .map(({ key, data }) => `${key} ${data.objective}`);
      },
      begin: (): string[] => {
        followed.begin();

        return said
          .splice(0)
          .map(({ key, data }) => `${key} ${data.objective}`);
      },
    };
  };
  const there = () => [
      reportEntries.has(OBJECTIVES_REPORT),
      pluginReports.has(OBJECTIVES_REPORT),
      playerStats.has(OBJECTIVES_REPORT),
      noticeLinks.has(OBJECTIVES_REPORT),
      noticeStories.has(OBJECTIVES_REPORT),
      reportForKey(OBJECTIVES_KEY),
    ],
    nothing = [false, false, false, false, false, null],
    entriesBefore = JSON.stringify([
      reportEntries.entries(),
      playerStats.entries().map(([id]) => id),
      noticeLinks.entries().map(([id]) => id),
    ]);

  {
    const ordinary = game(undefined);

    expect(
      'a game with no objectives has nothing of it: no report, no key, no line in the top bar, nothing beside a notice’s OK, and no notice, however long it is played',
      [
        there(),
        ordinary.begin(),
        ordinary.update(undefined),
        ordinary.update([]),
        there(),
        JSON.stringify([
          reportEntries.entries(),
          playerStats.entries().map(([id]) => id),
          noticeLinks.entries().map(([id]) => id),
        ]) === entriesBefore,
      ],
      [nothing, [], [], [], nothing, true]
    );

    expect(
      'until the player is set one, as a plugin may at any time: then it is all there, and the one to do is said',
      [ordinary.update(before), there()],
      [
        [`Objective.active ${YE}`],
        [true, true, true, true, true, OBJECTIVES_REPORT],
      ]
    );

    ordinary.scope.dispose();
    ordinary.followed.dispose();
    expect(
      'and it goes as the game is left, and follows no more',
      [there(), ordinary.listening()],
      [nothing, 0]
    );
  }

  {
    const started = game(before);

    expect(
      'a new game that starts with objectives has it all before anything is drawn, says the first to do once the page can show a notice, and then each change once',
      [
        there(),
        started.begin(),
        started.begin(),
        started.update(before),
        started.update(after),
        started.update(after),
      ],
      [
        [true, true, true, true, true, OBJECTIVES_REPORT],
        [`Objective.active ${YE}`],
        [],
        [],
        [`Objective.completed ${YE}`, `Objective.active ${RIVER}`],
        [],
      ]
    );
    expect(
      'a game passed from hand to hand shows each player’s in turn, and each is followed apart: another player’s first list in a new game says theirs to do, once, and nothing of what was already done; and what changed for the first while the page was the other’s is said when it is theirs again',
      [
        started.update(story(), 'Player-2'),
        started.update(story(), 'Player-2'),
        started.update(
          [
            objective(YE, 'complete'),
            objective(RIVER, 'complete'),
            objective(TILES, 'active'),
          ],
          'Player-1'
        ),
        started.update(story(), 'Player-2'),
        started.update(
          story().map((step) =>
            step.id === RIVER ? { ...step, status: 'failed' as const } : step
          ),
          'Player-2'
        ),
      ],
      [
        [`Objective.active ${RIVER}`],
        [],
        [`Objective.completed ${RIVER}`, `Objective.active ${TILES}`],
        [],
        [`Objective.failed ${RIVER}`],
      ]
    );

    const figure = playerStats
        .get(OBJECTIVES_REPORT)
        ?.figure?.({ player: playerWith(story()), transport: null }),
      link = linksFrom(notices[0]!, {
        player: playerWith(story()),
        transport: {} as any,
      });

    figure?.activate?.();
    link[0]?.does?.();
    expect(
      'the top bar’s line is the one to do and opens the report, as Objectives beside the OK of a notice about one does; any other notice has no such button, and a player with nothing to do has no line',
      [
        [figure?.label, figure?.value, figure?.detail],
        link.map(({ label }) => label),
        started.opened,
        linksFrom(
          { key: 'City.built', data: {} },
          { player: playerWith(story()), transport: {} as any }
        ),
        playerStats
          .get(OBJECTIVES_REPORT)
          ?.figure?.({ player: playerWith(undefined), transport: null }),
      ],
      [
        ['Objective', 'Cross the river', '3 of 5'],
        ['Objectives'],
        [OBJECTIVES_REPORT, OBJECTIVES_REPORT],
        [],
        null,
      ]
    );
    expect(
      'the report is in the Game menu’s reports under its own name, with its key',
      [
        reportEntries.get(OBJECTIVES_REPORT),
        i18next.t(reportEntries.get(OBJECTIVES_REPORT)!.label),
      ],
      [
        { label: 'ObjectivesReport.title', group: 'reports', key: 'F10' },
        'Objectives',
      ]
    );

    // The window, as each interface shows a report that's data.
    for (const look of ['classic', 'modern']) {
      applyInterface(look, null);
      openReport(OBJECTIVES_REPORT, {
        player: playerWith(story()),
      } as unknown as ReportContext);

      const report = document.querySelector('dialog.lines-report'),
        text = report?.textContent ?? '';

      expect(
        `${look}: the report opens as a window called Objectives, saying the step to do, its story, how far along it is, its reward, that two more follow, and those done and failed, and naming neither step to come`,
        [
          report?.querySelector('h3, h2, header')?.textContent?.trim(),
          [
            'Cross the river',
            'Sun Quan’s fleet waits at the Red Cliffs.',
            '3 of 5',
            '1,500 gold',
            '2 more steps follow.',
            'Completed',
            'Take Ye',
            'Failed',
            'Hold the pass',
          ].filter((words) => !text.includes(words)),
          ['Explore', 'fixture-unworded', TILES].filter((words) =>
            text.includes(words)
          ),
        ],
        ['Objectives', [], []]
      );

      closeOpened();
      expect(
        `${look}: and closes with the game’s windows`,
        document.querySelector('dialog.lines-report'),
        null
      );
    }

    started.scope.dispose();
    started.followed.dispose();
  }

  {
    const loaded = game(after, { loaded: true });

    expect(
      'a save’s objectives are as they were left: it is all there, nothing is said as it loads, and then each change is',
      [
        there().slice(0, 4),
        loaded.begin(),
        loaded.update(after),
        loaded.update([
          objective(YE, 'complete'),
          objective(RIVER, 'complete'),
          objective(TILES, 'active'),
        ]),
      ],
      [
        [true, true, true, true],
        [],
        [],
        [`Objective.completed ${RIVER}`, `Objective.active ${TILES}`],
      ]
    );
    loaded.scope.dispose();

    const watched = game(before, { observing: true });

    expect(
      'a watcher has the report of whoever they watch, and is told nothing',
      [
        reportEntries.has(OBJECTIVES_REPORT),
        watched.begin(),
        watched.update(after),
      ],
      [true, [], []]
    );
    watched.scope.dispose();
  }

  {
    // A plugin's report with the key first, as UI packages are started before this follows.
    const scope = new GameScope();

    registerReport(scope, 'fixtureFaith', {
      label: 'fixture',
      group: 'reports',
      key: OBJECTIVES_KEY,
      open: () => null,
    });

    const errors: string[] = [],
      { error } = console;

    console.error = (...args: unknown[]) => void errors.push(args.join(' '));

    try {
      game(before, { scope });
    } finally {
      console.error = error;
    }

    expect(
      'where a plugin’s report has the key, the Objectives report is there without one, and nothing is said of it',
      [
        reportForKey(OBJECTIVES_KEY),
        reportEntries.get(OBJECTIVES_REPORT),
        errors,
      ],
      [
        'fixtureFaith',
        { label: 'ObjectivesReport.title', group: 'reports' },
        [],
      ]
    );
    scope.dispose();
    expect('and nothing is left of either game', there(), nothing);
  }

  {
    // A game with no save that isn't in its first turn: one joined from another page, or come back to.
    const joined = game(before, { late: true });

    expect(
      'a game met part of the way through says nothing of the objectives it has, to its first player or to another, and then each change',
      [
        joined.begin(),
        joined.update(story(), 'Player-2'),
        joined.update(after),
      ],
      [[], [], [`Objective.completed ${YE}`, `Objective.active ${RIVER}`]]
    );
    joined.scope.dispose();
    joined.followed.dispose();
  }

  {
    // A plugin that has taken the names this would use: its own report, line and link, each called `objectives`.
    const scope = new GameScope(),
      theirs = (): null => null;

    registerReport(scope, OBJECTIVES_REPORT, {
      label: 'fixture',
      group: 'reports',
      open: () => null,
    });
    scope.register(playerStats, OBJECTIVES_REPORT, {
      order: 1,
      figure: theirs,
    });
    scope.register(noticeLinks, OBJECTIVES_REPORT, theirs);

    const warned: string[] = [],
      { warn } = console;
    let clashing: ReturnType<typeof game> | null = null,
      said: string[] = [],
      thrown: unknown = null;

    console.warn = (...args: unknown[]) => void warned.push(String(args[0]));

    try {
      clashing = game(before, { scope });
      said = [...clashing.begin(), ...clashing.update(after)];
    } catch (error) {
      thrown = error;
    } finally {
      console.warn = warn;
    }

    expect(
      'where a plugin has those names the game still starts and is still told of each change: the plugin’s own are left as they are, and what couldn’t be added is said once each, with no button offered for a report that isn’t there',
      [
        thrown,
        said,
        playerStats.get(OBJECTIVES_REPORT)?.figure === theirs,
        noticeLinks.get(OBJECTIVES_REPORT) === theirs,
        reportEntries.get(OBJECTIVES_REPORT)?.label,
        warned.length,
        warned.every((line) => line.startsWith('Objectives: ')),
      ],
      [
        null,
        [
          `Objective.active ${YE}`,
          `Objective.completed ${YE}`,
          `Objective.active ${RIVER}`,
        ],
        true,
        true,
        'fixture',
        2,
        true,
      ]
    );
    clashing?.followed.dispose();
    scope.dispose();
    expect('and nothing is left of that game either', there(), nothing);
  }
};

run()
  .catch((error) => {
    failures.push(`threw: ${error?.stack ?? error}`);
  })
  .then(() => {
    finished = true;

    if (failures.length > 0) {
      process.stderr.write(
        `FAIL objectives: ${
          failures.length
        } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
      );
      process.exitCode = 1;

      return;
    }

    process.stdout.write(`PASS objectives: ${checks} checks\n`);
  });
