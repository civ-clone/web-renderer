// What each of the player's own actions does when it's activated (#2180), with no orb drawn for it: what it opens, what it
//  sends and when it says it's been answered; what it's called, as text; and that a city asked about twice while the
//  worker answers opens one picker, without keeping another city's, or the next turn's, closed.

// Must stay first: modules read `document` as they load.
import './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import {
  currentInterface,
  applyInterface,
  registerInterface,
} from '@civ-clone/ui-platform/lib/interfaceMode';
import { Action } from '@civ-clone/ui-hud/components/Actions/Action';
import AdjustTradeRates from '@civ-clone/ui-hud/components/Actions/AdjustTradeRates';
import ChooseGovernment from '@civ-clone/ui-hud/components/Actions/ChooseGovernment';
import ChooseResearch from '@civ-clone/ui-hud/components/Actions/ChooseResearch';
import CityBuild from '@civ-clone/ui-hud/components/Actions/CityBuild';
import CivilDisorder from '@civ-clone/ui-hud/components/Actions/CivilDisorder';
import EndTurn from '@civ-clone/ui-hud/components/Actions/EndTurn';
import Notice from '@civ-clone/ui-hud/components/Actions/Notice';
import noticeLinks from '@civ-clone/ui-client/lib/noticeLinks';
import Revolution from '@civ-clone/ui-hud/components/Actions/Revolution';
import Spaceship from '@civ-clone/ui-hud/components/Actions/Spaceship';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import NextTurn from '@civ-clone/ui-interface-modern/components/NextTurn';
import { PlayerAction } from '@civ-clone/ui-protocol/types';
import { actionTitle } from '@civ-clone/ui-client/lib/playerActions';
import { activatePlayerAction } from '@civ-clone/ui-client/lib/builtInActions';
import { choiceList } from '@civ-clone/ui-client/lib/choiceList';
import { choices } from '@civ-clone/ui-client/lib/choices';
import { forgetUnitActionAnswers } from '@civ-clone/ui-client/lib/unitActionPrompts';
import {
  createAction,
  registerPlayerAction,
} from '@civ-clone/ui-hud/components/Actions';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import nextTurnQueue from '@civ-clone/ui-client/lib/nextTurnQueue';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (
  description: string,
  actual: unknown,
  expected: unknown
): void => {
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
      `FAIL player-actions: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

// Whether the worker fails what it's asked.
let answerFails = false;

// What happened, in order: what was sent, opened and answered.
const log: unknown[] = [],
  told = (): unknown[] => log.splice(0),
  requests: ((available: unknown[]) => void)[] = [],
  transport = {
    receive: () => () => {},
    request: () =>
      answerFails
        ? Promise.reject(new Error('failed'))
        : new Promise((resolve) => requests.push(resolve)),
    send: (channel: string, { name, ...rest }: { name: string }) =>
      log.push([name, rest]),
  } as any,
  portal = {} as any,
  settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve)),
  windows = (): HTMLElement[] =>
    Array.from(document.querySelectorAll<HTMLElement>('dialog.window')),
  closeAll = (): void => windows().forEach((window) => window.remove()),
  action = (name: string, value: unknown): PlayerAction =>
    ({ _: name, id: `${name}-1`, value } as unknown as PlayerAction),
  activate = (name: string, value: unknown, player?: unknown): boolean =>
    activatePlayerAction(action(name, value), {
      portal,
      transport,
      player: player as any,
      complete: () => log.push('complete'),
    });

// The lists an interface draws, answered by the test.
let choose: (value: string) => void = () => {},
  listClosed: () => void = () => {},
  labels: string[] = [],
  built: () => void = () => {};

choiceList.provide('fixture', (title, rows, onChoose, options) => {
  choose = onChoose;
  labels = rows.map((row) => options?.plainLabel?.(row) ?? row.label);
  log.push(title);

  return { autoChosen: () => false, close: () => listClosed(), on: () => {} };
});
choices.provide('fixture', {
  cityBuild: (build, available, _, onComplete) => {
    built = () => onComplete(true);
    log.push(['picker', build.id, available.length]);

    return null as any;
  },
  unitSelection: () => null as any,
});

const city = (name: string) => ({
  id: name,
  name,
  originalPlayer: { civilization: { _: 'Roman' } },
  tile: { x: 1, y: 2 },
});

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  addFormatters(i18next);
  await import('./lib/strings');

  const manifest = currentInterface();

  registerInterface({
    ...manifest,
    id: 'fixture',
    slots: { ...manifest.slots, choiceList: 'fixture', choices: 'fixture' },
  });
  applyInterface('fixture', null);

  // A city lost is drawn as one of ours, however it was lost (#420, #2344), and any other notice has a picture.
  expect(
    'a city that declares independence is drawn as a captured one',
    [
      'City.captured-from-us',
      'Diplomat.incited.independence',
      'Diplomat.incited',
    ].map(
      (key) =>
        new Notice(
          {
            _: 'Notice',
            __: ['Notice'],
            id: 'notice',
            value: {
              colours: ['#f00', '#800'],
              notification: { data: {}, key },
            },
          } as any,
          transport
        )
          .element()
          .querySelectorAll('canvas').length
    ),
    [1, 1, 0]
  );

  // Drawing any orb is a failure, throughout: each draws as it's made.
  [
    Action,
    AdjustTradeRates,
    ChooseGovernment,
    ChooseResearch,
    CityBuild,
    CivilDisorder,
    EndTurn,
    Notice,
    Revolution,
    Spaceship,
  ].forEach(({ prototype }) => {
    prototype.build = () => {
      log.push('drawn');
    };
  });

  // Research.
  const research = {
    id: 'research-1',
    available: [{ _: 'Alphabet' }],
    complete: [],
    cost: { value: 0 },
    costs: { Alphabet: 40 },
    progress: { value: 0 },
    researching: null,
  };

  activate('ChooseResearch', research, {
    cities: [
      { yields: [{ _: 'Research', __: ['Research', 'Yield'], value: 10 }] },
    ],
  });
  expect(
    'research asks which advance, with the turns it would take the player',
    [told(), labels[0]?.includes('4 turns')],
    [['Choose research'], true]
  );
  choose('Alphabet');
  expect('and sends it, answered', told(), [
    ['ChooseResearch', { id: 'research-1', chosen: 'Alphabet' }],
    'complete',
  ]);

  // Asked again while it's open (an orb, then a unit's order): the one open is closed first, so there's only one, and
  //  it answers whoever asked last.
  const closedLists: number[] = [];

  listClosed = () => closedLists.push(closedLists.length);
  activate('ChooseResearch', research);
  activate('ChooseResearch', research);
  expect(
    'asked again while open, the one open is closed first',
    [told(), closedLists],
    [['Choose research', 'Choose research'], [0]]
  );
  choose('Alphabet');
  expect('and the one left answers', told(), [
    ['ChooseResearch', { id: 'research-1', chosen: 'Alphabet' }],
    'complete',
  ]);
  activate('ChooseResearch', research);
  expect(
    'once answered, the next opens without closing any',
    [told(), closedLists],
    [['Choose research'], [0]]
  );
  choose('Alphabet');
  told();
  listClosed = () => {};

  activate('ChooseResearch', research);
  expect(
    'with no player known, it says no turns',
    labels[0]?.includes('turns'),
    false
  );
  told();
  choose('');
  expect('a list left with nothing chosen answers nothing', told(), []);

  // Government.
  activate('ChooseGovernment', {
    id: 'government-1',
    available: [{ _: 'Monarchy' }],
  });
  expect('government asks which', told(), ['Choose government']);
  choose('Monarchy');
  expect('and sends it, answered', told(), [
    ['ChooseGovernment', { id: 'government-1', chosen: 'Monarchy' }],
    'complete',
  ]);

  // A revolution, confirmed first.
  activate('Revolution', { id: 'government-1' });
  expect(
    'a revolution is confirmed first',
    [windows().length, told()],
    [1, []]
  );
  windows()[0]!
    .querySelector('button.btn-primary, footer button')!
    .dispatchEvent(new Event('click', { bubbles: true }));
  expect('then sent, answered', told(), [
    ['Revolution', { id: 'government-1' }],
    'complete',
  ]);
  closeAll();

  // What a city builds.
  const build = (id: string) => ({ id, city: city(id) });

  activate('CityBuild', build('rome'));
  activate('CityBuild', build('rome'));
  activate('CityBuild', build('athens'));
  expect(
    'a city is asked about once while the worker answers, and another all the same',
    requests.length,
    2
  );
  requests.splice(0).forEach((answer) => answer([{}]));
  await settle();
  expect('each opens its picker', told(), [
    ['picker', 'rome', 1],
    ['picker', 'athens', 1],
  ]);
  built();
  expect('answered once it’s chosen', told(), ['complete']);
  activate('CityBuild', build('rome'));
  expect('and it can be asked about again', requests.length, 1);
  forgetUnitActionAnswers();
  activate('CityBuild', build('rome'));
  expect(
    'one never answered doesn’t keep the next turn’s closed',
    requests.length,
    2
  );
  told();

  answerFails = true;
  activate('CityBuild', build('sparta'));
  await settle();
  answerFails = false;
  requests.length = 0;
  activate('CityBuild', build('sparta'));
  expect(
    'and one whose request failed can be asked about again',
    requests.length,
    1
  );
  told();

  // Those that are only told.
  activate('CivilDisorder', city('Rome'));
  expect(
    'civil disorder opens its window, and goes on being offered',
    [windows().length, told()],
    [1, []]
  );
  closeAll();

  const notice = {
    city: null,
    dismiss: () => log.push('dismissed'),
    notification: { key: 'City.Build.completed', data: {} },
    unit: null,
  };

  activate('Notice', notice);
  expect(
    'a notice is dismissed as it’s opened',
    [windows().length, told()],
    [1, ['dismissed', 'complete']]
  );
  closeAll();

  // A plugin's button for a notice: one that fails is left out, and the notice is still read.
  const { error } = console,
    logged: unknown[] = [],
    stopLinks = [
      noticeLinks.register('fixture', ({ key }) =>
        key === 'City.Build.completed'
          ? { label: 'Look', does: () => log.push('looked') }
          : null
      ),
      noticeLinks.register('broken', () => {
        throw new Error('broken');
      }),
    ];

  console.error = (...args: unknown[]) => logged.push(args[0]);
  activate('Notice', notice, {});
  console.error = error;
  windows()[0]!.querySelectorAll<HTMLElement>('footer button')[1]!.click();
  expect(
    'a notice has the button a plugin gives it, which closes it, whatever another plugin’s does',
    [windows().length, told(), logged],
    [
      0,
      ['dismissed', 'complete', 'looked'],
      ["broken couldn't say where a notice leads:"],
    ]
  );
  stopLinks.forEach((stop) => stop());

  // The order isn't this suite's: only that the notice is answered as it's given.
  activate('Notice', {
    ...notice,
    notification: {
      key: 'City.Build.completed',
      data: { order: 'PromoteUnit' },
    },
    unit: { id: 'unit-1', moves: { value: 1 }, tile: { x: 1, y: 2 } },
  });
  expect(
    'one that gives its unit an order opens no window of its own, and is answered',
    [windows().length, told()],
    [0, ['dismissed', 'complete']]
  );
  requests.length = 0;

  activate('EndTurn', null);
  expect('End turn is sent', told(), [['EndTurn', {}]]);

  activate('AdjustTradeRates', {
    id: 'rates-1',
    all: [
      { _: 'Tax', value: 0.5 },
      { _: 'Research', value: 0.5 },
    ],
  });
  expect(
    'the trade rates open their window',
    windows().map((window) => window.classList.contains('adjust-trade-rates')),
    [true]
  );
  closeAll();
  told();

  const ship = {
    id: 'ship-1',
    activeParts: [],
    chanceOfSuccess: 1,
    flightTime: 10,
    inactiveParts: [],
    launched: false,
    player: {
      civilization: { _: 'Roman', leader: { name: 'Caesar' } },
      leader: { name: 'Caesar' },
    },
    yields: [],
  };

  activate('LaunchSpaceship', ship);
  windows()[0]!
    .querySelector('.btn-primary')!
    .dispatchEvent(new Event('click', { bubbles: true }));
  expect('a spaceship that can go can be launched', told(), [
    ['LaunchSpaceship', { id: 'ship-1' }],
  ]);
  closeAll();

  // What they're called: text, so a name the player typed is as they typed it.
  const obrien = city("O'Brien & <Co>");

  i18next.addResource(
    'en',
    'notification',
    'Fixture.title',
    'News of {{city.name}}'
  );
  expect(
    'titles are text',
    [
      actionTitle(action('CityBuild', { city: obrien })),
      actionTitle(action('CivilDisorder', obrien)),
      actionTitle(
        action('Notice', {
          ...notice,
          notification: { key: 'Fixture', data: { city: obrien } },
        })
      ),
      actionTitle(action('EndTurn', null)),
    ],
    [
      "Choose production in O'Brien & <Co>",
      "Civil disorder in O'Brien & <Co>!",
      "News of O'Brien & <Co>",
      'End turn',
    ]
  );

  // Whoever offers an action says who the player is, and the Next Turn button keeps one that failed as it began.
  const scope = new GameScope(),
    area = document.createElement('div'),
    player = { id: 'player-1' } as any,
    button = new NextTurn(area, {
      centreActiveUnit: () => {},
      portal,
      transport,
    });

  let fails = true;

  registerPlayerAction(scope, 'FixtureLater', {
    panel: 'primary',
    queue: 1,
    leavesQueueOnceOpened: true,
    title: () => 'Later',
    activate: (_, context) => {
      if (fails) {
        throw new Error('failed');
      }

      log.push(context.player?.id);
    },
    component: (playerAction, context) =>
      new Action(playerAction, context.transport),
  });

  const later = action('FixtureLater', null),
    label = (): string | null | undefined =>
      area.querySelector('.ui-next-turn-label')?.textContent;

  let threw = false;

  document.body.append(area);
  button.build(
    nextTurnQueue([later, action('EndTurn', null)], [], false),
    false,
    player,
    1
  );

  try {
    button.press();
  } catch {
    threw = true;
  }

  expect(
    'one that fails as it begins can be pressed again',
    [threw, label()],
    [true, 'Later']
  );
  fails = false;
  button.press();
  expect(
    'and once it’s opened, leaves the queue, having been told the player',
    [told(), label()],
    [['player-1'], 'End turn']
  );

  const orb = createAction(later, portal, transport, player)!;

  told();
  orb.activate();
  expect('an orb tells it the player too', told(), ['player-1']);
  scope.dispose();

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL player-actions (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS player-actions (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL player-actions: ${error?.stack ?? error}\n`);
  process.exit(1);
});
