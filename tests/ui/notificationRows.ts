// The notification rows (#416), under the new interface (#735): a row for each city in disorder and each kind of
//  notice, with its count when notices share it; five rows, the rest behind "+N more", which shows them all; rows kept
//  across renders; opened as its orb is (a notice dismissed by opening it); dismissed by the glyph, right-click or
//  Delete, a whole group at once; dismissals kept for the turn by what they're about; and the screen leaving dismissed
//  ones out of the rows and the Next Turn queue alike.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import { GameData, Player, PlayerAction } from '@civ-clone/ui-protocol/types';
import Dismissals from '@civ-clone/ui-client/lib/dismissals';
import NotificationRows from '@civ-clone/ui-interface-modern/components/NotificationRows';
import Notices from '@civ-clone/ui-client/game/Notices';
import ScreenModel from '@civ-clone/ui-client/game/ScreenModel';
import startScreen from './lib/startScreen';
import Portal from '@civ-clone/ui-map/components/Portal';
import Transport from '@civ-clone/ui-client/Transport';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import { unitActionPrompts } from '@civ-clone/ui-client/lib/unitActionPrompts';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';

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
    process.stderr.write(
      `FAIL notificationRows: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

// No IndexedDB under node: the orbs' pictures are their paths.
(assetStore as any).get = (path: string) =>
  Promise.resolve({ name: path, uri: path });
(assetStore as any).spriteURL = (path: string) => Promise.resolve(path);

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const city = (name: string) => ({
    id: name,
    name,
    originalPlayer: { civilization: { _: 'Babylonian' } },
  }),
  disorder = (name: string, id = `CivilDisorder-${name}`) =>
    ({ _: 'CivilDisorder', id, value: city(name) } as unknown as PlayerAction),
  dismissed: string[] = [],
  notice = (id: string, key: string) =>
    ({
      _: 'Notice',
      id,
      value: {
        city: null,
        colours: null,
        dismiss: () => dismissed.push(id),
        notification: { key, data: {} },
      },
    } as unknown as PlayerAction),
  player = {} as Player,
  portal = {} as Portal,
  transport = {
    request: () => new Promise(() => {}),
    send: () => {},
  } as unknown as Transport;

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  // As the page has them: a city is named by the `cityName` formatter (#855).
  addFormatters(i18next);
  await import('./lib/strings');

  const area = document.createElement('div'),
    gone: string[] = [],
    rows = new NotificationRows(area, {
      dismiss: (action) => gone.push(action.id),
      portal,
      transport,
    }),
    read = () =>
      Array.from(area.children).map((child) =>
        child.classList.contains('ui-notification-more')
          ? `more: ${child.textContent}`
          : [
              (child as HTMLElement).dataset.kind,
              child.querySelector('.ui-notification-title')?.textContent,
              (child.querySelector('.ui-notification-count') as HTMLElement)
                .hidden
                ? null
                : child.querySelector('.ui-notification-count')?.textContent,
            ]
      );

  document.body.append(area);

  rows.build(
    [
      disorder('Ur'),
      notice('notice-1', 'Test.captured'),
      notice('notice-2', 'Test.captured'),
      notice('notice-3', 'Test.other'),
    ],
    player
  );

  expect('a row each, notices of one kind sharing one with a count', read(), [
    ['CivilDisorder', 'Civil disorder in Ur!', null],
    ['Notice', 'Notification', '×2'],
    ['Notice', 'Notification', null],
  ]);

  const first = area.children[0];

  rows.build(
    [
      disorder('Ur', 'CivilDisorder-sent-again'),
      notice('notice-1', 'Test.captured'),
      notice('notice-2', 'Test.captured'),
      notice('notice-3', 'Test.other'),
    ],
    player
  );

  expect(
    'a row is kept across renders, even when the action comes again under a new id',
    area.children[0] === first,
    true
  );

  // Dismissing: the glyph, right-click, Delete.
  (
    area.children[1].querySelector(
      '.ui-notification-dismiss'
    ) as HTMLButtonElement
  ).click();

  expect('the glyph dismisses the whole group', gone, ['notice-1', 'notice-2']);

  gone.length = 0;
  area.children[2].dispatchEvent(
    new Event('contextmenu', { bubbles: true, cancelable: true })
  );

  expect('right-click dismisses it', gone, ['notice-3']);

  gone.length = 0;

  const deleteKey = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    key: 'Delete',
  });

  area.children[0]
    .querySelector('.ui-notification-open')!
    .dispatchEvent(deleteKey);

  expect(
    'and Delete on a focused row',
    [gone, deleteKey.defaultPrevented],
    [['CivilDisorder-sent-again'], true]
  );

  // Opening.
  gone.length = 0;
  rows.build([disorder('Ur'), notice('notice-4', 'Test.opened')], player);
  (
    area.children[0].querySelector('.ui-notification-open') as HTMLButtonElement
  ).click();
  await settle();

  expect(
    "a city in disorder opens its window, as its orb does, and isn't dismissed by it",
    [document.querySelector('dialog[open] h3')?.textContent ?? null, gone],
    ['Civil disorder in Ur!', []]
  );

  document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());

  (
    area.children[1].querySelector('.ui-notification-open') as HTMLButtonElement
  ).click();
  await settle();

  expect(
    'a notice is dismissed by opening it, as its orb is',
    [dismissed, gone],
    [['notice-4'], ['notice-4']]
  );

  document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());

  // A notice opened is the notice as it is now: the city in it is re-read on each update (`Notices`).
  {
    let opened = '';

    const asNow = (label: string) =>
      ({
        _: 'Notice',
        id: 'notice-5',
        value: {
          city: null,
          colours: null,
          dismiss: () => (opened = label),
          notification: { key: 'Test.again', data: {} },
        },
      } as unknown as PlayerAction);

    rows.build([asNow('first update')], player);
    rows.build([asNow('latest update')], player);
    (area.querySelector('.ui-notification-open') as HTMLButtonElement).click();
    await settle();

    expect('opened with the latest of its data', opened, 'latest update');

    document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());
  }

  // A notice that gives its unit an order (a promotion to choose, #2069): a row of its own for each unit, which makes the
  //  unit active and gives it the order, rather than opening a window. One whose unit has gone opens its window.
  {
    // What the worker says one of the player's actions carries (#2088): nothing, of an order no plugin's does.
    let carried: unknown[] | null = null,
      visible = true;

    const emitted: unknown[][] = [],
      ordersArea = document.createElement('div'),
      orderRows = new NotificationRows(ordersArea, {
        dismiss: () => {},
        portal: {
          emit: (...args: unknown[]) => emitted.push(args),
          isVisible: () => visible,
          setCenter: (...args: unknown[]) => centred.push(args),
        } as unknown as Portal,
        transport: {
          ...transport,
          request: async () => carried,
          send: (...args: unknown[]) => sent.push(args),
        } as unknown as Transport,
      }),
      sent: unknown[] = [],
      centred: unknown[] = [],
      warrior = {
        id: 'Warrior-1',
        _: 'Warrior',
        active: true,
        moves: { value: 1 },
      },
      unitOf = (id: string, active = true, moves = 1) => ({
        id,
        _: 'Warrior',
        active,
        moves: { value: moves },
      }),
      ordered = (
        id: string,
        unit: { id: string; _: string } | null,
        unitId = unit?.id,
        order: unknown = 'PromoteUnit'
      ) =>
        ({
          _: 'Notice',
          id,
          value: {
            city: null,
            colours: null,
            dismiss: () => {},
            notification: {
              key: 'Test.ready',
              data: { unit: { id: unitId }, order },
            },
            unit,
          },
        } as unknown as PlayerAction);

    document.body.append(ordersArea);
    orderRows.build(
      [
        ordered('notice-o1', warrior),
        ordered('notice-o2', unitOf('Warrior-2', false)),
        ordered('notice-o5', unitOf('Warrior-5', true, 0)),
        ordered('notice-o3', null, 'Warrior-3'),
        ordered('notice-o4', null, 'Warrior-4'),
      ],
      player
    );

    expect(
      'each unit given an order has a row of its own; those whose unit has gone share one',
      ordersArea.querySelectorAll('.ui-notification-row').length,
      4
    );

    (
      ordersArea.querySelector('.ui-notification-open') as HTMLButtonElement
    ).click();
    await settle();

    expect(
      'opening one makes its unit active with the order, and opens no window',
      [emitted, document.querySelectorAll('dialog[open]').length],
      [[['activate-unit', warrior, 'PromoteUnit']], 0]
    );

    emitted.length = 0;
    (
      ordersArea.querySelectorAll(
        '.ui-notification-open'
      )[1] as HTMLButtonElement
    ).click();
    await settle();

    expect(
      'a fortified or sleeping unit is woken first, as a click on it in a list wakes it',
      [
        sent,
        emitted.map(([event, unit, order]) => [
          event,
          (unit as { id: string }).id,
          order,
        ]),
      ],
      [
        [['action', { name: 'InactiveUnit', id: 'Warrior-2' }]],
        [['activate-unit', 'Warrior-2', 'PromoteUnit']],
      ]
    );

    emitted.length = 0;
    (
      ordersArea.querySelectorAll(
        '.ui-notification-open'
      )[2] as HTMLButtonElement
    ).click();
    await settle();

    expect(
      "one whose unit can't move this turn (it can't be given orders) opens its window instead",
      [emitted, document.querySelectorAll('dialog[open]').length],
      [[], 1]
    );

    document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());

    (
      ordersArea.querySelectorAll(
        '.ui-notification-open'
      )[3] as HTMLButtonElement
    ).click();
    await settle();

    expect(
      'and so does one whose unit has gone',
      [emitted, document.querySelectorAll('dialog[open]').length],
      [[], 1]
    );

    document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());

    // Carried by one of the player's actions (#2088): the order's own window, for a sleeping unit with no moves left too,
    //  which is neither woken nor made active. Shown on the map, if it's out of sight.
    {
      const asked: string[] = [],
        unregister = unitActionPrompts.register('PromoteUnit', {
          prompt: ({ action, perform, unit }) => {
            asked.push(`${unit.id} ${action.targets}`);
            perform({ ...action, choice: 'Combat', targets: [] });
          },
        }),
        asleep = {
          ...unitOf('Warrior-7', false, 0),
          tile: { id: 'tile-7', x: 7, y: 8 },
        };

      carried = [{ _: 'PromoteUnit', id: 'order', targets: ['Combat'] }];
      visible = false;
      sent.length = 0;
      orderRows.build([ordered('notice-o7', asleep)], player);
      (
        ordersArea.querySelector('.ui-notification-open') as HTMLButtonElement
      ).click();
      await settle();

      expect(
        "an order one of the player's actions carries opens its own window, and leaves the unit as it was",
        [
          asked,
          emitted,
          centred,
          sent,
          document.querySelectorAll('dialog[open]').length,
        ],
        [
          ['Warrior-7 Combat'],
          [],
          [[7, 8]],
          [
            [
              'action',
              {
                name: 'CarriedOrder',
                id: 'Warrior-7',
                unitAction: 'PromoteUnit',
                choice: 'Combat',
              },
            ],
          ],
          0,
        ]
      );

      // Taken already: the notice says what it did, and wakes nobody.
      carried = [];
      sent.length = 0;
      orderRows.build(
        [ordered('notice-o8', unitOf('Warrior-8', false, 1))],
        player
      );
      (
        ordersArea.querySelector('.ui-notification-open') as HTMLButtonElement
      ).click();
      await settle();

      expect(
        'one no longer offered opens the notice instead',
        [emitted, sent, document.querySelectorAll('dialog[open]').length],
        [[], [], 1]
      );

      document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());
      unregister();
    }

    // An order the worker's own notices don't give, as one written by somebody else could name (#2348).
    for (const order of ['Disband', 'constructor', ['PromoteUnit']]) {
      carried = [{ _: String(order), id: 'order', targets: [] }];
      emitted.length = 0;
      sent.length = 0;
      orderRows.build(
        [ordered('notice-o9', warrior, warrior.id, order)],
        player
      );
      (
        ordersArea.querySelector('.ui-notification-open') as HTMLButtonElement
      ).click();
      await settle();

      expect(
        `a notice naming another order (${JSON.stringify(
          order
        )}) opens its window, and gives its unit nothing`,
        [emitted, sent, document.querySelectorAll('dialog[open]').length],
        [[], [], 1]
      );

      document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());
    }

    carried = null;

    // While waiting for the turn the game takes no orders: the notice opens its window, rather than being used up.
    const waitingNotice = ordered('notice-o6', warrior) as any;

    waitingNotice.value.ordersTaken = false;
    sent.length = 0;
    orderRows.build([waitingNotice], player);
    (
      ordersArea.querySelector('.ui-notification-open') as HTMLButtonElement
    ).click();
    await settle();

    expect(
      'while waiting for the turn, it opens its window and sends nothing',
      [emitted, sent, document.querySelectorAll('dialog[open]').length],
      [[], [], 1]
    );

    document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());
    ordersArea.remove();
  }

  // The unit is the notice's as it is now, and only one of ours.
  {
    const notices = new Notices(),
      now = { id: 'Warrior-1', _: 'Warrior', moves: { value: 1 } };

    notices.add({
      key: 'Test.ready',
      data: { unit: { id: 'Warrior-1' }, order: 'PromoteUnit' },
    });
    notices.add({
      key: 'Test.ready',
      data: { unit: { id: 'Warrior-9' }, order: 'PromoteUnit' },
    });

    expect(
      'and gives no order while waiting for the turn',
      notices
        .actions(
          { player: { cities: [], units: [now] } } as unknown as GameData,
          true
        )
        .map(({ value }) => value.ordersTaken),
      [false, false]
    );

    expect(
      "a notice's unit is ours as it is now, or none",
      notices
        .actions({
          player: { cities: [], units: [now] },
        } as unknown as GameData)
        .map(({ value }) => value.unit),
      [now, null]
    );

    notices.dispose();
  }

  // Overflow.
  const many = Array.from({ length: 7 }, (_, index) =>
    notice(`notice-m${index}`, `Test.kind${index}`)
  );

  rows.build(many, player);

  expect(
    'five rows, the newest, behind a "+N more" row',
    [
      area.children.length,
      read()[0],
      area.querySelectorAll('.ui-notification-row').length,
    ],
    [6, 'more: +2 more', 5]
  );

  (area.querySelector('.ui-notification-more') as HTMLButtonElement).click();

  expect(
    'which shows them all',
    [area.querySelectorAll('.ui-notification-row').length, read()[0]],
    [7, 'more: Show fewer']
  );

  rows.build(many.slice(0, 3), player);

  expect(
    'and goes when they fit again',
    [
      area.querySelector('.ui-notification-more'),
      area.querySelectorAll('.ui-notification-row').length,
    ],
    [null, 3]
  );

  // Each notice tinted by what it's about (#416): the first group naming its key, or none for any other.
  const categoryOf = (key: string) => {
    rows.build([notice(`notice-${key}`, key)], player);

    return (area.querySelector('.ui-notification-row') as HTMLElement).dataset
      .category;
  };

  expect(
    'a notice tinted by what it is about',
    [
      'City.captured-from-us',
      'City.abandoned',
      'Barbarians.uprising.guerrilla',
      'Barbarians.ransom',
      'Diplomat.advance-stolen',
      'Diplomat.sabotaged.production.wonder',
      'Player.research-complete',
      'Wonder.obsolete',
      'City.building-complete.wonder',
      'Player.declaration-broken',
      'City.building-complete.unit',
    ].map(categoryOf),
    [
      'military',
      'military',
      'military',
      'gold',
      'science',
      'military',
      'science',
      'civics',
      'civics',
      'diplomacy',
      undefined,
    ]
  );

  expect(
    'and a city in disorder by its kind alone',
    (() => {
      rows.build([disorder('Ur')], player);

      return (area.querySelector('.ui-notification-row') as HTMLElement).dataset
        .category;
    })(),
    undefined
  );

  // Where the theme moves them (#753), a row going fades first: it stays, taking no input, until its animation ends,
  //  and the rows staying are drawn in order around it. linkedom draws nothing, so the stylesheet's answer is given
  //  here.
  {
    const computed = (globalThis as any).getComputedStyle;

    (globalThis as any).getComputedStyle = (element: Element) => ({
      animationName: element.classList.contains('ui-notification-leaving')
        ? 'ui-notification-out'
        : 'none',
      animationDuration: '0.12s',
    });

    const going = area.querySelectorAll(
      '.ui-notification-row'
    )[0] as HTMLElement;

    rows.build(many.slice(1, 3), player);

    expect(
      'a row going stays while it fades, inert, with the two staying after it',
      [
        going.isConnected,
        going.classList.contains('ui-notification-leaving'),
        going.inert,
        area.querySelectorAll(
          '.ui-notification-row:not(.ui-notification-leaving)'
        ).length,
        area.children[0] === going,
      ],
      [true, true, true, 2, true]
    );

    going.dispatchEvent(new Event('animationend'));

    expect(
      'and leaves the page when it has faded',
      [going.isConnected, area.children.length],
      [false, 2]
    );

    (globalThis as any).getComputedStyle = computed;
  }

  area.remove();

  // Dismissals: for the turn, by what they're about.
  const dismissals = new Dismissals();

  dismissals.dismiss('CivilDisorder:Ur', 4);

  expect(
    'a dismissal holds for its turn, and not the next',
    [
      dismissals.has('CivilDisorder:Ur', 4),
      dismissals.has('CivilDisorder:Ur', 5),
    ],
    [true, false]
  );

  // The modern interface's screen: a dismissed disorder leaves the rows and the Next Turn queue, and says so.
  applyInterface('modern', null);

  const host = document.createElement('div');
  let changed = 0,
    // The game's turn as the session has it: newer than the last render's at times.
    dataTurn = 5;

  document.body.append(host);

  const end = {
      _: 'EndTurn',
      id: 'EndTurn-1',
      value: null,
    } as unknown as PlayerAction,
    data = {
      difficulty: null,
      player: {
        id: 'Player-1',
        actions: [disorder('Ur'), end],
        mandatoryActions: [end],
        cities: [],
        civilization: {
          _: 'Egyptian',
          leader: { _: 'RamessesII' },
          attributes: [],
        },
        government: { current: { _: 'Despotism' }, anarchyTurns: null },
        research: {
          complete: [],
          cost: { value: 10 },
          progress: { value: 0 },
          researching: null,
        },
        treasuries: [{ yield: { _: 'Gold' }, value: 50 }],
      },
      turn: { value: 4 },
      year: { value: -3000 },
    } as unknown as GameData,
    model = new ScreenModel({
      changed: () => changed++,
      dismissals,
      turn: () => dataTurn,
      notices: { actions: () => [] } as unknown as Notices,
      world: { get: () => ({} as any) },
    }),
    screen = startScreen(host, {
      dismiss: (action) => model.dismiss(action),
      portal,
      transport,
    }),
    actionArea = host.querySelector('#actions') as HTMLElement,
    // The screen as of `turn`.
    build = (turn: number): void =>
      screen.update(
        model.state(
          { ...data, turn: { value: turn } } as unknown as GameData,
          null,
          false
        )
      ),
    state = () => [
      actionArea.querySelectorAll('.ui-notification-row').length,
      actionArea.querySelector('.ui-next-turn-label')?.textContent,
    ];

  // Turn 5: the dismissal above was for turn 4, so this turn starts with none.
  build(5);

  expect('the row and the Next Turn button both show the disorder', state(), [
    1,
    'Civil disorder in Ur!',
  ]);

  actionArea
    .querySelector('.ui-notification-row')!
    .dispatchEvent(
      new Event('contextmenu', { bubbles: true, cancelable: true })
    );

  expect('dismissing it tells the session', changed, 1);

  build(5);

  expect('and it leaves the rows and the Next Turn queue', state(), [
    0,
    'End turn',
  ]);

  expect(
    'for this turn, by the city: the session reads it for auto end turn',
    dismissals.has('CivilDisorder:Ur', 5),
    true
  );

  build(6);

  expect('a new turn brings it back', state(), [1, 'Civil disorder in Ur!']);

  // Turn 7's data in, not yet drawn: a dismissal now is for turn 7, as the session reads it.
  dataTurn = 7;
  actionArea
    .querySelector('.ui-notification-row')!
    .dispatchEvent(
      new Event('contextmenu', { bubbles: true, cancelable: true })
    );

  expect(
    "a dismissal is for the game's turn, even before that turn is drawn",
    [
      dismissals.has('CivilDisorder:Ur', 7),
      dismissals.has('CivilDisorder:Ur', 6),
    ],
    [true, false]
  );

  host.remove();
  applyInterface('classic', null);

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL notificationRows (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS notificationRows (${checks} checks)\n`);
};

run().catch((error) => {
  process.stderr.write(`FAIL notificationRows: ${error.stack ?? error}\n`);
  process.exit(1);
});
