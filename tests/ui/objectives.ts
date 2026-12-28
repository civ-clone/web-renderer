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
import reportEntries, {
  reportForKey,
} from '@civ-clone/ui-client/lib/reportEntries';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { Notification } from '@civ-clone/ui-client/game/NotificationQueue';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import { closeOpened } from '@civ-clone/ui-platform/lib/opened';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import noticeText from '@civ-clone/ui-client/lib/noticeText';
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
  condition: { type: 'cities-owned', count: 1 },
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
          reward: 1500,
        },
      ],
      completed: [
        {
          id: YE,
          title: 'Take Ye',
          story: 'Yuan Shao holds Ye.',
          progress: null,
          reward: 150,
        },
      ],
      failed: [
        {
          id: 'fixture-lost',
          title: 'Hold the pass',
          story: '',
          progress: null,
          reward: null,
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
    'the report’s lines say it: the step to do under its title, its story, how far and the reward; that more follow; then those done and failed',
    objectiveLines(story()),
    [
      { kind: 'heading', text: 'Cross the river' },
      { kind: 'text', text: 'Sun Quan’s fleet waits at the Red Cliffs.' },
      { kind: 'fact', label: 'Progress', value: '3 of 5' },
      {
        kind: 'fact',
        label: 'Reward',
        value: '1,500 gold',
        picture: { yield: 'Gold' },
      },
      { kind: 'text', text: '2 more steps follow.' },
      { kind: 'heading', text: 'Completed' },
      { kind: 'list', items: ['Take Ye'] },
      { kind: 'heading', text: 'Failed' },
      { kind: 'list', items: ['Hold the pass'] },
    ]
  );
  expect(
    'with one to come, with all done, and with none',
    [
      objectiveLines([objective(YE, 'active'), objective(TILES, 'locked')]),
      objectiveLines([objective(YE, 'complete')]),
      objectiveLines([]),
    ],
    [
      [
        { kind: 'heading', text: 'Take Ye' },
        { kind: 'text', text: 'Yuan Shao holds Ye.' },
        { kind: 'text', text: 'One more step follows.' },
      ],
      [
        { kind: 'text', text: 'Every objective is done.' },
        { kind: 'heading', text: 'Completed' },
        { kind: 'list', items: ['Take Ye'] },
      ],
      [{ kind: 'text', text: 'There are no objectives.' }],
    ]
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
      'a watch says nothing of the first list it sees of a player, as a save’s is; then each change once; and starts again with another player',
      [
        ids(loaded.next('Player-1', after)),
        ids(loaded.next('Player-1', after)),
        ids(loaded.next('Player-2', before)),
        ids(loaded.next('Player-2', after)),
        ids(loaded.next('Player-2', after)),
        ids(loaded.next('Player-1', before)),
      ],
      [
        [[], []],
        [[], []],
        [[], []],
        [[YE], [RIVER]],
        [[], []],
        [[], []],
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
          text: 'Ye is ours, & Hebei <falls>. Reward: 150 gold.',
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
          activated: [],
        })[0]!,
        'body',
        true
      ),
    ],
    [
      'Objective completed: Take Ye',
      'Ye is ours, & Hebei <falls>. Reward: 150 gold.',
      'Ye is ours, &amp; Hebei &lt;falls&gt;. Reward: 150 gold.',
      'New objective: Cross the river',
      'Sun Quan’s fleet waits at the Red Cliffs.',
      'fixture-unworded',
    ]
  );

  // Followed in a game.
  const game = (
    objectives: unknown,
    {
      loaded = false,
      observing = false,
      scope = new GameScope(),
    }: { loaded?: boolean; observing?: boolean; scope?: GameScope } = {}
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
      loaded,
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
      reportForKey(OBJECTIVES_KEY),
    ],
    nothing = [false, false, false, false, null],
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
      [[`Objective.active ${YE}`], [true, true, true, true, OBJECTIVES_REPORT]]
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
        [true, true, true, true, OBJECTIVES_REPORT],
        [`Objective.active ${YE}`],
        [],
        [],
        [`Objective.completed ${YE}`, `Objective.active ${RIVER}`],
        [],
      ]
    );
    expect(
      'nothing is said of what happened before the page was ready, and another player’s list, as a game passed from hand to hand gives one, is only taken note of',
      [
        started.update(story(), 'Player-2'),
        started.update(story(), 'Player-2'),
      ],
      [[], []]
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
