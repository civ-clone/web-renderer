// The Next Turn button (#702), under the new interface (#735): the queue's order (the questions, the units as one
//  item, the notices, End turn), what the button says and where it is in the queue, pressing (the units centre the map;
//  End turn is sent once, #11), skipping and wrapping, keeping its place across a rebuild, waiting, and the screen
//  mounting it in place of the orbs only with the flag on.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import { GameData, Player, PlayerAction } from '@civ-clone/ui-protocol/types';
import NextTurn from '@civ-clone/ui-interface-modern/components/NextTurn';
import Notices from '@civ-clone/ui-client/game/Notices';
import ScreenModel from '@civ-clone/ui-client/game/ScreenModel';
import startScreen from './lib/startScreen';
import Portal from '@civ-clone/ui-map/components/Portal';
import Transport from '@civ-clone/ui-client/Transport';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import nextTurnQueue from '@civ-clone/ui-client/lib/nextTurnQueue';
import playerActions from '@civ-clone/ui-client/lib/playerActions';
import { registerPlayerAction } from '@civ-clone/ui-hud/components/Actions';
import Action from '@civ-clone/ui-hud/components/Actions/Action';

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
    process.stderr.write(`FAIL nextTurn: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

// No IndexedDB under node: the orbs' pictures are their paths.
(assetStore as any).get = (path: string) =>
  Promise.resolve({ name: path, uri: path });
(assetStore as any).spriteURL = (path: string) => Promise.resolve(path);

const action = (_: string, id: string, value: unknown = null) =>
    ({ _, id, value } as unknown as PlayerAction),
  city = (name: string) => ({
    id: name,
    name,
    originalPlayer: { civilization: { _: 'Babylonian' } },
  }),
  player = {} as Player;

let sent: unknown[] = [],
  centred = 0;

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const transport = {
    request: () => new Promise(() => {}),
    send: (name: string, data: unknown): void => {
      sent.push([name, data]);
    },
  } as unknown as Transport,
  portal = {} as Portal;

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  // As the page has them: a city is named by the `cityName` formatter (#855).
  addFormatters(i18next);
  await import('./lib/strings');
  await import('../../translations/civ1-civilization/en');

  const research = action('ChooseResearch', 'r', { id: 'research' }),
    buildKish = action('CityBuild', 'b1', { id: 'b1', city: city('Kish') }),
    buildUr = action('CityBuild', 'b2', { id: 'b2', city: city('Ur') }),
    disorder = action('CivilDisorder', 'c', city('Lagash')),
    end = action('EndTurn', 'e'),
    unitActions = [action('ActiveUnit', 'u1'), action('ActiveUnit', 'u2')];

  // The queue.

  const queue = nextTurnQueue(
    [disorder, buildKish, buildUr, research],
    [research, buildKish, buildUr, ...unitActions],
    false
  );

  expect(
    'the questions first (research, then each city in the order given), the units as one item, then the notices',
    queue.map((item) => item.id),
    [
      'ChooseResearch:research',
      'CityBuild:b1',
      'CityBuild:b2',
      'units',
      'CivilDisorder:Lagash',
    ]
  );
  expect(
    'the units item counts them',
    queue.find((item) => item.kind === 'units'),
    { id: 'units', kind: 'units', count: 2 }
  );
  expect('nothing while waiting', nextTurnQueue([end], [end], true), []);

  // The button.

  const area = document.createElement('div');

  document.body.append(area);

  const next = new NextTurn(area, {
      centreActiveUnit: () => centred++,
      portal,
      transport,
    }),
    shown = () => {
      const button = area.querySelector('button.ui-next-turn')!;

      return [
        button.querySelector('.ui-next-turn-label')?.textContent,
        button.querySelector('.ui-next-turn-place')?.textContent ?? null,
        button.classList.contains('btn-primary') ? 'primary' : 'secondary',
        (button as HTMLButtonElement).disabled,
      ];
    };

  next.build(queue, false, player);

  expect('it names the first item and its place', shown(), [
    'Choose research',
    '1 of 5',
    'secondary',
    false,
  ]);

  expect(
    'each kind is marked for its tint, beside a swatch',
    [
      area.querySelector<HTMLElement>('.ui-next-turn')!.dataset.kind,
      area.querySelector('.ui-next-turn-swatch') !== null,
    ],
    ['ChooseResearch', true]
  );

  next.skip();
  next.skip();

  expect('Shift+Enter moves on to the next item', shown(), [
    'Choose production in Ur',
    '3 of 5',
    'secondary',
    false,
  ]);

  next.build(
    nextTurnQueue([disorder, buildUr], [buildUr, ...unitActions], false),
    false,
    player
  );

  expect('a rebuild keeps it on the same item, wherever that now is', shown(), [
    'Choose production in Ur',
    '1 of 3',
    'secondary',
    false,
  ]);

  next.skip();
  next.press();

  expect(
    'pressing the units item centres the map on the active unit',
    [shown()[0], centred],
    ['2 units need orders', 1]
  );

  next.skip();
  next.skip();

  expect('skipping wraps to the first', shown()[1], '1 of 3');

  // Resolved, one by one: the place follows.
  next.build(nextTurnQueue([disorder], unitActions, false), false, player);

  expect('the item it was on gone, it takes the one in its place', shown(), [
    '2 units need orders',
    '1 of 2',
    'secondary',
    false,
  ]);

  // An item answered (its `Action` completes) goes at once, before the engine's update: Enter can't open it again.
  {
    const answeredArea = document.createElement('div'),
      answered = new NextTurn(answeredArea, {
        centreActiveUnit: () => {},
        portal,
        transport,
      }),
      government = action('ChooseGovernment', 'g', {
        id: 'government',
        available: [{ _: 'Monarchy' }],
      });

    document.body.append(answeredArea);
    answered.build(
      nextTurnQueue([government, research], [government, research], false),
      false,
      player
    );
    sent = [];
    // One government to choose from: the list chooses it itself (a one-option list picks it).
    answered.press();
    await settle();

    expect(
      'an item answered leaves the queue at once, before the engine sends the actions again',
      [
        sent.map((message) => (message as [string, { name: string }])[1].name),
        answeredArea.querySelector('.ui-next-turn-label')?.textContent,
      ],
      [['ChooseGovernment'], 'Choose research']
    );

    sent = [];
    document.querySelectorAll('dialog').forEach((dialog) => dialog.remove());
    answeredArea.remove();
  }

  // Civil disorder doesn't hold up the turn: the engine offers End turn beside it.
  next.build(nextTurnQueue([disorder, end], [end], false), false, player);

  expect('a standing notice comes before End turn', shown(), [
    'Civil disorder in Lagash!',
    '1 of 1',
    'secondary',
    false,
  ]);

  next.skip();

  expect('and End turn is a skip away', shown()[0], 'End turn');

  next.skip();
  next.press();
  await settle();

  expect(
    'opened, the notice leaves the queue for the turn, leaving End turn',
    [shown()[0], document.querySelectorAll('dialog[open]').length],
    ['End turn', 1]
  );

  document.querySelectorAll('dialog[open]').forEach((dialog) => {
    (dialog as HTMLDialogElement).close();
    dialog.remove();
  });

  // The engine sends the list again whenever it changes (a unit moved): the same disorder, under a new id.
  next.build(
    nextTurnQueue(
      [action('CivilDisorder', 'c-again', city('Lagash')), end],
      [end],
      false
    ),
    false,
    player
  );

  expect(
    'and stays out of it when the actions come again, under new ids',
    shown()[0],
    'End turn'
  );

  let dismissed = 0;

  const notice = action('Notice', 'notice-1', {
    city: null,
    colours: null,
    dismiss: () => dismissed++,
    notification: { key: 'Test.notice', data: {} },
  });

  next.build(nextTurnQueue([notice, end], [end], false), false, player);
  // Still on End turn, where it was: back round to the notice.
  next.skip();

  expect('a notice is named by its title', shown()[0], 'Notification');

  next.press();
  await settle();

  expect(
    'a notice, opened, is dismissed and leaves the queue at once',
    [dismissed, shown()[0], document.querySelectorAll('dialog[open]').length],
    [1, 'End turn', 1]
  );

  document.querySelectorAll('dialog[open]').forEach((dialog) => {
    (dialog as HTMLDialogElement).close();
    dialog.remove();
  });

  next.build(nextTurnQueue([end], [end], false), false, player);

  expect(
    'End turn has its glyph, not a swatch',
    [
      area.querySelector<HTMLElement>('.ui-next-turn')!.dataset.kind ?? null,
      area.querySelector('.ui-next-turn-swatch'),
      area.querySelector('.ui-next-turn .glyph') !== null,
    ],
    [null, null, true]
  );

  expect('with nothing left, End turn, as the primary button', shown(), [
    'End turn',
    null,
    'primary',
    false,
  ]);

  next.press();
  next.press();

  expect(
    'End turn is sent once, and the button is disabled at once (#11)',
    [sent, shown()[3]],
    [[['action', { name: 'EndTurn' }]], true]
  );

  next.build(nextTurnQueue([disorder, end], [end], false), false, player);

  expect(
    'and stays disabled until the turn ends, whatever else is left',
    shown()[3],
    true
  );

  next.build(nextTurnQueue([end], [end], false), false, player, 2);

  expect(
    'a new turn starts afresh, even with no waiting build between',
    shown()[3],
    false
  );

  next.build(nextTurnQueue([end], [end], true), true, player, 2);

  expect('waiting: disabled, saying so', shown(), [
    'Waiting for the other civilizations…',
    null,
    'secondary',
    true,
  ]);

  // Whose turn it is, from the worker's notice for the line along the top of the page (#588).
  next.waitingFor({
    key: 'Game.progress.player',
    data: { civilization: 'German' },
  });

  expect(
    'waiting: names the civilization moving',
    shown()[0],
    'Waiting for the Germans…'
  );

  next.waitingFor({ key: 'Game.progress.unmet-player', data: {} });

  expect(
    'and not one the player has not met',
    shown()[0],
    'Waiting for an unknown civilization…'
  );

  next.waitingFor({ key: 'Game.progress.turn', data: { turn: 3 } });

  expect(
    'and nobody in particular as a turn starts',
    shown()[0],
    'Waiting for the other civilizations…'
  );

  next.waitingFor({
    key: 'Game.progress.player',
    data: { civilization: 'German' },
  });
  next.build(nextTurnQueue([end], [end], false), false, player, 3);

  expect("not once the turn is the player's", shown()[0], 'End turn');

  // Told the turn is the player's again part-way through it (#162), as a page is whose connection to another
  //  player's game went and came back: an End turn sent before may never have arrived, so it is offered again.
  const sentBefore = sent.length;

  next.press();

  expect('End turn pressed is not offered again that turn', shown()[3], true);

  next.turnStarted();
  next.build(nextTurnQueue([end], [end], false), false, player, 3);

  expect(
    'but is once the game says the turn is the player’s again',
    shown()[3],
    false
  );

  next.press();

  expect('and can be sent again', sent.length, sentBefore + 2);

  next.turnStarted();

  // And what was opened, and so left the queue for the turn, is back in it: its answer may never have arrived.
  const queued = (): void =>
    next.build(nextTurnQueue([disorder, end], [end], false), false, player, 3);

  queued();

  // On to the disorder, if the button was left on End turn.
  if (shown()[0] === 'End turn') {
    next.skip();
  }

  next.press();
  await settle();
  document.querySelectorAll('dialog[open]').forEach((dialog) => {
    (dialog as HTMLDialogElement).close();
    dialog.remove();
  });
  queued();

  // Only End turn is left, so there is nothing to skip to.
  next.skip();

  const opened = shown()[0];

  next.turnStarted();
  queued();
  next.skip();

  expect(
    'what was opened this turn is offered again once the turn is said to be the player’s',
    [opened, shown()[0]],
    ['End turn', 'Civil disorder in Lagash!']
  );

  next.turnStarted();
  next.build(nextTurnQueue([end], [end], false), false, player, 3);

  // Talks waiting on an answer (#702): ahead of everything, even while waiting, and pressing brings their window back.
  let shownMeeting = 0;

  next.build(nextTurnQueue([research, end], [end], false), false, player, 3);
  next.meeting({ leader: 'Hammurabi', show: () => shownMeeting++ });

  expect('talks first, with nothing else counted', shown(), [
    'Meeting with Hammurabi',
    null,
    'secondary',
    false,
  ]);

  next.skip();
  next.press();

  expect(
    'not skipped, and pressing shows their window',
    [shown()[0], shownMeeting, next.hasMeeting()],
    ['Meeting with Hammurabi', 1, true]
  );

  next.build(nextTurnQueue([end], [end], true), true, player, 3);

  expect('and while waiting too', shown(), [
    'Meeting with Hammurabi',
    null,
    'secondary',
    false,
  ]);

  next.meeting(null);

  expect(
    'answered, the button is as it was',
    [shown()[0], shown()[3], next.hasMeeting()],
    ['Waiting for the Germans…', true, false]
  );

  // As text: a renamed city's apostrophe is itself, not "&#39;" (#855).
  next.build(
    nextTurnQueue(
      [action('CityBuild', 'b3', { id: 'b3', city: city("O'Brien") }), end],
      [end],
      false
    ),
    false,
    player,
    4
  );

  expect('a city named as text', shown()[0], "Choose production in O'Brien");

  area.remove();

  // Only the modern interface's screen mounts it.

  const mount = (mode: string) => {
    applyInterface(mode, null);

    const host = document.createElement('div');

    document.body.append(host);

    const model = new ScreenModel({
        notices: { actions: () => [] } as unknown as Notices,
        world: { get: () => ({} as any) },
      }),
      screen = startScreen(host, { portal, transport });

    screen.update(
      model.state(
        {
          difficulty: null,
          player: {
            id: 'Player-1',
            actions: [research],
            mandatoryActions: [research],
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
          turn: { value: 1 },
          year: { value: -4000 },
        } as unknown as GameData,
        null,
        false
      )
    );

    const result = [
      screen.nextTurn() !== null,
      host.querySelector('#actions .ui-next-turn') !== null,
    ];

    // What Tab goes to, and what Shift+Enter is pressed on (`InputController`).
    if (mode === 'modern') {
      const button = host.querySelector('.ui-next-turn') as HTMLElement;
      let focused = false;

      // Nothing here keeps the focus.
      button.focus = () => {
        focused = true;
      };

      screen.focusFirstAction();
      result.push(
        screen.hasFirstAction() && focused,
        screen.nextTurn()!.isAt(button) && !screen.nextTurn()!.isAt(host)
      );
    }

    host.remove();

    return result;
  };

  let classic: boolean[] = [],
    flagged: boolean[] = [];

  try {
    classic = mount('classic');
    flagged = mount('modern');
  } catch (error) {
    failures.push(`mounting the screen threw: ${error}`);
  }

  expect('classic: the orbs, no Next Turn button', classic, [false, false]);
  expect(
    'modern: the Next Turn button in the action area, which Tab goes to, and which knows a key pressed on it',
    flagged,
    [true, true, true, true]
  );

  applyInterface('classic', null);

  // A plugin's action that can't be drawn (#166): one with no component isn't queued, and one whose component fails is
  //  dropped as it's pressed, so the button moves on rather than staying on an item that does nothing.
  {
    const scope = new GameScope(),
      pluginArea = document.createElement('div');

    scope.register(playerActions, 'FixtureUndrawn', {
      panel: 'primary',
      priority: 1,
      queue: 1,
    });
    registerPlayerAction(scope, 'FixtureBroken', {
      panel: 'primary',
      priority: 2,
      queue: 2,
      component: () => {
        throw new Error('broken');
      },
    });

    document.body.append(pluginArea);

    const plugin = new NextTurn(pluginArea, {
        centreActiveUnit: () => {},
        portal,
        transport,
      }),
      label = () =>
        pluginArea.querySelector('.ui-next-turn-label')?.textContent,
      { error } = console;

    plugin.build(
      nextTurnQueue(
        [
          action('FixtureUndrawn', 'undrawn-0'),
          action('FixtureBroken', 'broken-0'),
          action('ChooseResearch', 'research-1'),
        ],
        [],
        false
      ),
      false,
      player,
      1
    );

    expect(
      'an action with nothing to draw it is not queued',
      pluginArea.querySelector('.ui-next-turn-place')?.textContent,
      '1 of 2'
    );

    console.error = () => {};

    try {
      plugin.press();
    } finally {
      console.error = error;
    }

    expect(
      'pressing an action that fails to draw moves the button on',
      label(),
      'Choose research'
    );
    expect(
      'and it is counted no more',
      pluginArea.querySelector('.ui-next-turn-place')?.textContent,
      '1 of 1'
    );

    plugin.build(
      nextTurnQueue(
        [
          action('FixtureBroken', 'broken-0'),
          action('ChooseResearch', 'research-1'),
        ],
        [],
        false
      ),
      false,
      player,
      1
    );

    expect('nor queued again that turn', label(), 'Choose research');

    scope.dispose();
    pluginArea.remove();
  }

  // A question raised part-way through the turn, by the player's own order, opens at once when its placement says so,
  //  the button moved to it: not one there when the turn's queue was first built, nor while waiting or over talks.
  {
    const scope = new GameScope(),
      raisedArea = document.createElement('div'),
      opened: string[] = [];

    class Opens extends Action {
      #id: string;

      constructor(playerAction: PlayerAction, transport: Transport) {
        super(playerAction, transport);

        this.#id = playerAction.id;
      }

      activate(): void {
        opened.push(this.#id);
      }
    }

    registerPlayerAction(scope, 'FixtureRaised', {
      panel: 'primary',
      priority: 3,
      queue: 26,
      opensWhenRaised: true,
      component: (playerAction, { transport }) =>
        new Opens(playerAction, transport),
    });
    registerPlayerAction(scope, 'FixtureQuiet', {
      panel: 'primary',
      priority: 4,
      queue: 27,
      component: (playerAction, { transport }) =>
        new Opens(playerAction, transport),
    });

    document.body.append(raisedArea);

    const raised = new NextTurn(raisedArea, {
        centreActiveUnit: () => {},
        portal,
        transport,
      }),
      label = () =>
        raisedArea.querySelector('.ui-next-turn-label')?.textContent,
      unit = [action('ActiveUnit', 'u1')],
      question = (id: string) => action('FixtureRaised', id, { id }),
      build = (primary: PlayerAction[], waiting = false, turn = 1) =>
        raised.build(
          nextTurnQueue(primary, unit, waiting),
          waiting,
          player,
          turn
        );

    build([question('at-start')]);

    expect('one there when the turn starts does not open', opened, []);

    raised.skip();
    build([question('at-start')]);

    expect('nor on the next rebuild', opened, []);
    expect('the button stays where it was', label(), '1 unit needs orders');

    build([question('at-start'), question('raised')]);

    expect('one raised part-way through opens', opened, ['raised']);
    expect('the button is on it', label(), 'Actions.FixtureRaised.title');

    build([question('at-start'), question('raised')]);

    expect('only once: closed unanswered, it waits in the queue', opened, [
      'raised',
    ]);

    build([action('FixtureQuiet', 'quiet', { id: 'quiet' })]);

    expect('one whose placement does not say so stays put', opened, ['raised']);

    build([], true);
    build([question('next-turn')], false, 2);

    expect("one there at the next turn's start does not open", opened, [
      'raised',
    ]);

    raised.turnStarted();
    build([question('next-turn'), question('resent')], false, 2);

    expect(
      'nor one first seen as the turn is said again part-way through (#162)',
      opened,
      ['raised']
    );

    raised.meeting({ leader: 'Hammurabi', show: () => {} } as never);
    build(
      [question('next-turn'), question('resent'), question('talks')],
      false,
      2
    );

    expect('nor over talks waiting on an answer', opened, ['raised']);

    raised.meeting(null);

    // A question whose value is an offer's id is that offer: answered ("Not now") and asked again in the same turn,
    //  the new offer is a new item, and opens, rather than being taken for the one answered.
    const offered = (offer: string) =>
      action('FixtureRaised', `action-${offer}`, { offer });

    build([offered('Offer-1')], false, 3);
    build([offered('Offer-1')], false, 3);
    build([offered('Offer-1'), offered('Offer-2')], false, 3);

    expect('a new offer is a new item, and opens', opened, [
      'raised',
      'action-Offer-2',
    ]);

    // One that may be left for later (a plugin's promotion to choose): opened, it leaves the queue for the turn, put
    //  right or not, and End turn is next; offered again for something else, it's a new item and comes back.
    registerPlayerAction(scope, 'FixtureLater', {
      panel: 'primary',
      priority: 2,
      queue: 45,
      leavesQueueOnceOpened: true,
      component: (playerAction, { transport }) =>
        new Opens(playerAction, transport),
    });

    const later = (id: string, about: string) =>
        action('FixtureLater', id, { id: about }),
      buildLater = (primary: PlayerAction[]) =>
        raised.build(
          nextTurnQueue([...primary, end], [end], false),
          false,
          player,
          4
        );

    opened.length = 0;
    buildLater([later('later-1', 'unit-1')]);

    expect(
      'one left for later is in the queue before End turn',
      label(),
      'Actions.FixtureLater.title'
    );

    raised.press();

    expect(
      'opened, it leaves the queue for the turn, leaving End turn',
      [opened, label()],
      [['later-1'], 'End turn']
    );

    buildLater([later('later-1-again', 'unit-1')]);

    expect(
      'and stays out of it when the actions come again, unanswered',
      label(),
      'End turn'
    );

    buildLater([later('later-2', 'unit-2')]);
    // Still on End turn, where it was: back round to it.
    raised.skip();

    expect(
      'offered for something else, it comes back',
      label(),
      'Actions.FixtureLater.title'
    );

    // Raised again the same turn, once dealt with: its action gone, then back (#2106).
    raised.press();
    buildLater([]);
    buildLater([later('later-3', 'unit-2')]);
    raised.skip();

    expect(
      'gone and raised again the same turn, it comes back',
      label(),
      'Actions.FixtureLater.title'
    );

    // And one that stands for more than it did when it was left (a unit with another level), still on offer (#2106).
    registerPlayerAction(scope, 'FixtureLevels', {
      panel: 'primary',
      priority: 2,
      queue: 45,
      leavesQueueOnceOpened: true,
      holdsAutoEndTurn: (playerAction) =>
        (playerAction.value as unknown as { levels: number }).levels,
      component: (playerAction, { transport }) =>
        new Opens(playerAction, transport),
    });

    const levels = (count: number) =>
      buildLater([
        action('FixtureLevels', `levels-${count}`, {
          id: 'unit-3',
          levels: count,
        }),
      ]);

    levels(2);

    // Round to it, wherever the button was.
    if (label() !== 'Actions.FixtureLevels.title') {
      raised.skip();
    }

    opened.length = 0;
    raised.press();
    expect('two levels, opened and left', opened, ['levels-2']);
    levels(1);

    expect('with one of them taken, it stays out', label(), 'End turn');

    levels(2);
    raised.skip();

    expect(
      'and with another won, it comes back',
      label(),
      'Actions.FixtureLevels.title'
    );

    scope.dispose();
    raisedArea.remove();
  }

  // An advance given the moment it's chosen (Philosophy's free one, under Civ2's rules) leaves another choice owed at once,
  //  so the action never goes: the next is asked for, or nothing would be left on the button and the turn couldn't end.
  {
    const researchArea = document.createElement('div');

    document.body.append(researchArea);

    const researching = new NextTurn(researchArea, {
        centreActiveUnit: () => {},
        portal,
        transport,
      }),
      choice = (known: string[], from: string) => {
        const choose = action('ChooseResearch', `r-${known.length}`, {
          id: 'research',
          available: [{ _: from }],
          complete: known.map((_) => ({ _, id: _ })),
        });

        researching.build(
          nextTurnQueue([choose], [choose], false),
          false,
          player,
          3
        );
      },
      label = () =>
        researchArea.querySelector('.ui-next-turn-label')?.textContent;

    choice(['Philosophy'], 'Masonry');
    researching.press();
    await settle();
    Array.from(document.querySelectorAll('button'))
      .find((button) => button.textContent?.trim().startsWith('Research '))
      ?.click();
    await settle();

    expect(
      'an advance chosen, the choice is gone at once',
      label(),
      'Waiting for the other civilizations…'
    );

    choice(['Philosophy'], 'Masonry');

    expect(
      'and stays gone until the engine has the answer',
      label(),
      'Waiting for the other civilizations…'
    );

    choice(['Philosophy', 'Masonry'], 'Mathematics');

    expect('given at once, the next is asked for', label(), 'Choose research');

    researchArea.remove();
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL nextTurn (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS nextTurn (${checks} checks)\n`);
};

run().catch((error) => {
  process.stderr.write(`FAIL nextTurn: ${error.stack ?? error}\n`);
  process.exit(1);
});
