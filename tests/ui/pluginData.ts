// What a game's plugin has the page show, as data (#2184), with no page: a player's action, one of the empire's stats, a
//  section of the city screen and a report, each registered, read and activated with nothing drawn, and nothing imported
//  that draws. All of it goes when the game is left, and a part that isn't one is refused, adding nothing.

import { City, Player, PlayerAction } from '@civ-clone/ui-protocol/types';
import {
  activatePlayerAction,
  playerActionBehaviours,
  registerPlayerAction,
} from '@civ-clone/ui-client/lib/playerActionBehaviours';
import {
  citySectionLines,
  citySections,
  citySectionsIn,
} from '@civ-clone/ui-client/lib/citySections';
import playerStats, { yieldFigure } from '@civ-clone/ui-client/lib/playerStats';
import {
  pluginReports,
  registerReport,
  shownReport,
} from '@civ-clone/ui-client/lib/pluginReports';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import Transport from '@civ-clone/ui-client/Transport';
import i18next from 'i18next';
import playerActions from '@civ-clone/ui-client/lib/playerActions';
import reportEntries from '@civ-clone/ui-client/lib/reportEntries';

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

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL pluginData: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

const refused = (add: () => void): boolean => {
  try {
    add();
  } catch (error) {
    return error instanceof TypeError;
  }

  return false;
};

const run = async (): Promise<void> => {
  await i18next.init({ lng: 'cimode' });

  expect('there is no page', typeof document, 'undefined');

  const scope = new GameScope(),
    transport = {} as Transport,
    zeal = (value: number) => ({
      _: 'Zeal',
      __: ['Zeal', 'Yield'],
      value,
    }),
    city = { name: 'Ur', yields: [zeal(2)] } as unknown as City,
    player = {
      cities: [city, { name: 'Kish', yields: [zeal(-5)] }],
      zeal: 12,
    } as unknown as Player,
    before = () => [
      playerActions.entries().length,
      playerActionBehaviours.entries().length,
      playerStats.entries().length,
      citySections.entries().length,
      reportEntries.entries().length,
      pluginReports.entries().length,
    ],
    built = before();

  // An action.
  const did: unknown[] = [],
    blessing = { _: 'Bless', id: 'Bless-1' } as unknown as PlayerAction,
    context = {
      portal: { isVisible: () => true, setCenter: () => {} },
      transport,
      complete: () => did.push('complete'),
    };

  registerPlayerAction(scope, 'Bless', {
    panel: 'primary',
    queue: 46,
    picture: { yield: 'Zeal' },
    activate: ({ id }, { complete }) => {
      did.push(id);
      complete();
    },
  });

  expect(
    'an action is activated, and taken away once it is answered',
    [activatePlayerAction(blessing, context), did.splice(0)],
    [true, ['Bless-1', 'complete']]
  );
  expect(
    'a name there is already, a placement that isn’t one, or nothing to do is refused, adding nothing',
    [
      refused(() =>
        registerPlayerAction(scope, 'Bless', {
          panel: 'secondary',
          activate: () => {},
        })
      ),
      refused(() =>
        registerPlayerAction(scope, 'Misplaced', {
          panel: 'secondary',
          queue: 3,
          activate: () => {},
        })
      ),
      refused(() =>
        registerPlayerAction(scope, 'Idle', {
          panel: 'secondary',
        } as unknown as Parameters<typeof registerPlayerAction>[2])
      ),
      playerActions.has('Misplaced') || playerActionBehaviours.has('Misplaced'),
      playerActions.has('Idle'),
    ],
    [true, true, true, false, false]
  );

  // A stat.
  scope.register(playerStats, 'zeal', {
    order: 45,
    figure: yieldFigure('Zeal', (player) => (player as { zeal?: number }).zeal),
  });

  const figure = playerStats.get('zeal')!.figure!({ player, transport }),
    without = yieldFigure('Zeal')({ player });

  expect(
    'a yield’s stat: what’s stored, with what’s made a turn as bad news',
    [figure?.value, figure?.detail, figure?.tone, figure?.picture],
    [
      'PlayerDetails.Yield.value',
      'PlayerDetails.Yield.detail',
      'negative',
      { yield: 'Zeal' },
    ]
  );
  expect(
    'and with nothing stored, what’s made a turn alone',
    [without.value, without.detail ?? null],
    ['Progress.per-turn', null]
  );
  expect(
    'a stat with nothing to show, or shown twice over, is refused',
    [
      refused(() => scope.register(playerStats, 'empty', { order: 1 })),
      refused(() =>
        scope.register(playerStats, 'twice', {
          order: 1,
          figure: () => null,
          pill: () => null,
        })
      ),
    ],
    [true, true]
  );

  // Sections.
  scope.register(citySections, 'shrine', {
    column: 'yields',
    order: 2,
    title: () => 'Shrine',
    lines: ({ name }) => [
      { kind: 'text', text: name },
      { kind: 'command', label: 'Pray', run: () => did.push('prayed') },
    ],
  });
  scope.register(citySections, 'altar', {
    column: 'yields',
    order: 1,
    title: () => 'Altar',
    lines: () => [{ kind: 'command', label: 'Offer', run: () => {} }],
  });
  scope.register(citySections, 'forge', {
    column: 'production',
    order: 0,
    title: () => 'Forge',
    lines: () => null,
  });

  const said = (id: string, readOnly: boolean) =>
    citySectionLines(citySections.get(id)!, city, {
      readOnly,
      transport,
    })?.map(({ kind }) => kind) ?? null;

  expect(
    'the sections come in order, of one column or both',
    [
      citySectionsIn('yields').map(([id]) => id),
      citySectionsIn().map(([id]) => id),
    ],
    [
      ['altar', 'shrine'],
      ['forge', 'altar', 'shrine'],
    ]
  );
  expect(
    'a section says its lines, or that it has none',
    [said('shrine', false), said('forge', false)],
    [['text', 'command'], null]
  );
  expect(
    'a city that can’t be changed has none of the commands, nor a section of nothing else',
    [said('shrine', true), said('altar', true)],
    [['text'], null]
  );
  expect(
    'a section that says nothing, or twice over, is refused',
    [
      { column: 'yields', order: 1, title: () => '' },
      {
        column: 'yields',
        order: 1,
        title: () => '',
        lines: () => null,
        render: () => null,
      },
    ].map((section, index) =>
      refused(() =>
        scope.register(
          citySections,
          `bad${index}`,
          section as Parameters<typeof citySections.register>[1]
        )
      )
    ),
    [true, true]
  );

  // A report.
  registerReport(scope, 'shrines', {
    label: 'Fixture.shrines',
    group: 'reports',
    lines: ({ player }) => [
      { kind: 'list', items: player.cities.map(({ name }) => name) },
    ],
  });

  expect(
    'a report says its lines, under its name in the Game menu',
    [
      shownReport('shrines', { player, transport }),
      shownReport('none', { player, transport }),
    ],
    [
      {
        id: 'shrines',
        title: 'Fixture.shrines',
        lines: [{ kind: 'list', items: ['Ur', 'Kish'] }],
        transport: {},
      },
      null,
    ]
  );
  expect(
    'a report with no lines is refused, adding nothing',
    [
      refused(() =>
        registerReport(scope, 'blank', {
          label: 'Fixture.blank',
          group: 'reports',
        } as unknown as Parameters<typeof registerReport>[2])
      ),
      reportEntries.has('blank'),
    ],
    [true, false]
  );

  scope.dispose();
  expect('leaving the game takes it all out', before(), built);

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL pluginData (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS pluginData (${checks} checks)\n`);
};

run().catch((error) => {
  process.stderr.write(`FAIL pluginData: ${error?.stack ?? error}\n`);
  process.exit(1);
});
