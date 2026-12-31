// What the Game menu offers, and the saves it takes, as data (#2184). No page is needed: `uiMenu` has the menu itself.

import GameSaves from '@civ-clone/ui-client/game/GameSaves';
import gameMenuEntries, {
  GameMenuState,
} from '@civ-clone/ui-client/lib/gameMenu';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import i18next from 'i18next';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', () => {
  if (!finished) {
    process.stderr.write('FAIL gameMenuEntries: stopped before the end\n');
    process.exitCode = 1;
  }
});

const expect = (description: string, actual: unknown, expected: unknown) => {
    checks++;

    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      failures.push(
        `${description}: expected ${JSON.stringify(
          expected
        )}, got ${JSON.stringify(actual)}`
      );
    }
  },
  // Each entry as `command key`, with `?` for one that asks first and `!` for one that ends the game.
  shown = (state: Partial<GameMenuState> = {}) =>
    Object.fromEntries(
      Object.entries(
        gameMenuEntries({ nobodys: false, spaceship: false, ...state })
      ).map(([group, entries]) => [
        group,
        entries.map(
          ({ command, key, confirm, danger }) =>
            (command.do === 'openReport' ? command.report : command.do) +
            (key === null ? '' : ` ${key}`) +
            (confirm === undefined ? '' : '?') +
            (danger ? '!' : '')
        ),
      ])
    ),
  ours = [
    'cityStatus F1',
    'militaryReport F2',
    'intelligenceReport F3',
    'happinessReport F4',
    'tradeReport F5',
    'scienceReport F6',
    'wondersReport F7',
    'topCities F8',
    'civilizationScore F9',
  ];

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');
  i18next.addResources('en', 'civilization', { 'Roman.plural': 'Romans' });

  expect('a game of our own', shown(), {
    game: ['saveGame Shift+S', 'loadGame?', 'openOptions'],
    reports: ours,
    reference: ['findCity /', 'civilopedia ?', 'openHowToPlay'],
    end: ['retire?!', 'quit?!'],
  });

  expect(
    'in a game that is other people’s too, Retire, which ends it for everyone, isn’t offered',
    shown({ shared: true }).end,
    ['quit?!']
  );

  expect(
    'Retire asks first, and of a campaign’s chapter says that it loses it, with nothing of a score or playing on',
    [false, true].map(
      (chapter) =>
        gameMenuEntries({ nobodys: false, spaceship: false, chapter }).end[0]!
          .confirm
    ),
    ['GameMenu.retire-confirm', 'Campaigns.retire-confirm']
  );

  expect(
    'with a spaceship, it comes after the reports',
    shown({ spaceship: true }).reports,
    [...ours, 'openSpaceship']
  );

  expect(
    "watching the whole map, only everyone's reports, and no spaceship",
    shown({ nobodys: true, spaceship: true }).reports,
    ['wondersReport F7', 'topCities F8']
  );

  {
    const sent: [string, any][] = [];
    let civilization = 'Roman',
      turn = 3;

    const saves = new GameSaves(
        {
          player: () => ({ civilization: { _: civilization } } as any),
          turn: () => turn,
          year: () => -3940,
        },
        {
          send: (channel: string, data: unknown) => sent.push([channel, data]),
        } as any
      ),
      today = new Date().toISOString().slice(0, 10);

    saves.save();
    // The player and turn are replaced as the game goes on.
    civilization = 'Aztec';
    turn = 4;
    saves.autosave('start');
    saves.autosave('autosave');

    expect(
      'a save is asked for with its details, and is no autosave',
      [sent[0]![0], sent[0]![1].details, 'autosave' in sent[0]![1]],
      ['save', { civilization: 'Roman', turn: 3, year: -3940 }, false]
    );
    // The date is today's, or tomorrow's where midnight passed since.
    expect(
      'its name says whose, the turn and the date, with nothing escaped',
      [
        sent[0]![1].name.replace(/\d{4}-\d\d-\d\d$/, 'DATE'),
        sent[0]![1].name.slice(-10) >= today,
      ],
      ['The Romans, turn 3, DATE', true]
    );
    expect(
      'an autosave says which kind it is, and is of the game as it is by then',
      sent
        .slice(1)
        .map(([channel, { autosave, details }]) => [
          channel,
          autosave,
          details,
        ]),
      ['start', 'autosave'].map((kind) => [
        'save',
        kind,
        { civilization: 'Aztec', turn: 4, year: -3940 },
      ])
    );
  }

  // The labels are data, so the `translations` test doesn't see them used.
  expect(
    'every label and question has its text',
    Object.values(gameMenuEntries({ nobodys: false, spaceship: true }))
      .flat()
      .flatMap(({ label, confirm }) => [label, ...(confirm ? [confirm] : [])])
      .filter((key) => !i18next.exists(key)),
    []
  );

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL gameMenuEntries (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS gameMenuEntries (${checks} checks)\n`);
  process.exit(0);
};

void run();
