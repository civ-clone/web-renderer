// The windows a unit action needs before it's sent (#57, #58): what each says and offers, and what choosing sends.
//
// `chooseUnitAction` (the arrow keys) and `performWithPrompts` (the unit action menu) are given actions as the UI
// holds them, and `perform` records what would be sent.
//
// An attack with less than a full move left asks first, as Civ1 and Civ2 do, from the keys and the unit menu alike.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import { document } from './lib/dom';
import plainJson from './lib/plainJson';
import { withoutYieldMarks } from '@civ-clone/ui-protocol/yieldMark';
import './lib/interfaces';
import './lib/classicInterface';
import './lib/artPacks';

import {
  PromptPerform,
  chooseUnitAction,
  completeOnceHandled,
  forgetUnitActionAnswers,
  offeredPlayerAction,
  openArrivalWindow,
  performWithPrompts,
  providePlayerActions,
  unitActionAnswered,
  unitActionPrompts,
} from '@civ-clone/ui-client/lib/unitActionPrompts';
import openCarriedOrder, {
  mapHeldForOrder,
} from '@civ-clone/ui-client/lib/carriedOrder';
import { promotePrompt } from '@civ-clone/ui-promotions/page';
import { activatePlayerAction } from '@civ-clone/ui-client/lib/builtInActions';
import { RequestFailed } from '@civ-clone/core-data-client/AbstractTransport';
import { Unit as UnitData, UnitAction } from '@civ-clone/ui-protocol/types';
import playUnitKey from '@civ-clone/ui-client/game/playUnitKey';
import {
  directionKeys,
  unitActionKeys,
} from '@civ-clone/ui-client/lib/unitActionKeys';
import topologyFor from '@civ-clone/ui-client/lib/topologyFor';
import unitMenuActions from '@civ-clone/ui-client/lib/unitMenuActions';
import chooseNeighbourTarget from '@civ-clone/ui-client/lib/neighbourOrders';
import ActiveUnitController from '@civ-clone/ui-client/game/ActiveUnitController';
import unitOrderWindows from '@civ-clone/ui-game/lib/unitOrderWindows';
import HaltedUnits from '@civ-clone/ui-client/lib/haltedUnits';
import {
  actionLabel,
  buttonActions,
  isNeighbourOrder,
  nameOf,
  neighbourOrders,
} from '@civ-clone/ui-client/lib/unitActions';
import i18next from 'i18next';
import PopupMenu from '@civ-clone/ui-component-popup-menu/PopupMenu';
import UnitActions from '@civ-clone/ui-interface-classic/components/UnitActions';
import { setSprites } from '@civ-clone/ui-assets/lib/getPreloadedImage';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (plainJson(actual) !== plainJson(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${plainJson(actual)}`
    );
  }
};

const babylonian = { civilization: { _: 'Babylonian' } },
  ur = { name: 'Ur', originalPlayer: babylonian },
  cityTile = { id: 'tile-city', city: ur, units: [] },
  unitTile = {
    id: 'tile-unit',
    city: null,
    units: [{ _: 'Chariot', player: babylonian }],
  },
  roman = (gold: number) =>
    ({
      _: 'Diplomat',
      id: 'Diplomat-1',
      player: {
        civilization: { _: 'Roman' },
        treasuries: [{ yield: { _: 'Gold' }, value: gold }],
      },
    } as unknown as UnitData),
  action = (_: string, extra: object = {}, to: object = cityTile) =>
    ({ _, to, ...extra } as unknown as UnitAction);

// The window most recently opened, and what it says and offers.
const latest = () => {
    const dialogs = document.querySelectorAll('dialog');

    return dialogs[dialogs.length - 1] as HTMLElement;
  },
  text = (element: Element | null): string =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim(),
  shown = () => {
    const dialog = latest();

    return {
      // The header holds the window's Close button too.
      title: text(dialog.querySelector('header')).replace(/Close$/, ''),
      body: text(dialog.querySelector('p')),
      options: Array.from(dialog.querySelectorAll('option')).map(text),
      buttons: Array.from(dialog.querySelectorAll('footer button')).map(text),
    };
  },
  choose = (value: string) => {
    const select = latest().querySelector('select') as HTMLSelectElement;

    // linkedom's `value` is read-only: it follows the selected option.
    Array.from(select.querySelectorAll('option')).forEach((option) =>
      option.toggleAttribute('selected', option.getAttribute('value') === value)
    );
    select.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' })
    );
  },
  press = (label: string) =>
    (
      Array.from(latest().querySelectorAll('footer button')).find(
        (button) => withoutYieldMarks(text(button)) === label
      ) as HTMLElement
    ).dispatchEvent(new Event('click', { bubbles: true }));

(async () => {
  await i18next.init({ lng: 'en', defaultNS: 'default', ns: ['default'] });
  await import('./lib/strings');
  await import('../../translations/civ1-city/en');
  await import('../../translations/civ1-civilization/en');
  await import('../../translations/civ1-unit/en');

  const sent: string[] = [],
    perform = (chosen: UnitAction) => sent.push(chosen._);

  // A Diplomat arriving at a rival city, its actions in the order the engine offers them.
  const atWar = [
    action('StealTechnology'),
    action('EstablishEmbassy'),
    action('InvestigateCity'),
    action('IndustrialSabotage'),
    action('InciteRevolt', { cost: 900 }),
    action('MeetWithLeader'),
  ];

  chooseUnitAction(roman(1000), atWar, perform);

  expect(
    'the arrival window: title',
    shown().title,
    'Roman Diplomat arrives in Ur'
  );
  expect('the arrival window: options, in Civ1’s order', shown().options, [
    'Establish Embassy',
    'Investigate City',
    'Steal Technology',
    'Industrial Sabotage',
    'Incite a Revolt',
    'Meet with Leader',
  ]);

  choose('steal-technology');

  expect('choosing to steal sends StealTechnology', sent, ['StealTechnology']);

  [
    ['establish-embassy', 'EstablishEmbassy'],
    ['investigate-city', 'InvestigateCity'],
    ['meet-with-leader', 'MeetWithLeader'],
  ].forEach(([option, name]) => {
    chooseUnitAction(roman(1000), atWar, perform);
    choose(option);

    expect(`choosing ${option} sends ${name}`, sent.slice(-1), [name]);
  });

  // Inciting opens the incite window.
  chooseUnitAction(roman(1000), atWar, perform);
  choose('incite-revolt');

  expect('the incite window', shown(), {
    title: 'Incite a Revolt',
    body: 'Dissidents in Ur will revolt for 900 coins.',
    options: [],
    buttons: ['Forget it', 'Incite revolt'],
  });

  press('Incite revolt');

  expect('inciting sends InciteRevolt', sent.slice(-1), ['InciteRevolt']);

  // Disbanding asks only where the rules say what the city gets (Civ2's, #2438): Civ1's is sent at once.
  const disband = action('Disband', { production: 20 }),
    disbandOutside = action('Disband', {}, unitTile),
    dialogs = document.querySelectorAll('dialog').length;

  [action('Disband'), disbandOutside].forEach((plain) =>
    performWithPrompts(roman(0), plain, [plain], perform)
  );
  expect(
    'disbanding for nothing is sent at once',
    [sent.slice(-2), document.querySelectorAll('dialog').length],
    [['Disband', 'Disband'], dialogs]
  );

  const sentBeforeDisband = sent.length;

  performWithPrompts(roman(0), disband, [disband], perform);
  expect(
    'disbanding in a city that gets something says what, and waits',
    [shown().title, shown().body, sent.length],
    [
      'Disband this unit?',
      'Diplomat will be gone for good, and Ur will get 20 shields towards what it builds.',
      sentBeforeDisband,
    ]
  );
  press('Disband');
  expect('and is sent once agreed', sent.slice(sentBeforeDisband), ['Disband']);

  performWithPrompts(roman(100), atWar[4], atWar, perform);

  expect('the incite window, unaffordable: only Forget it', shown().buttons, [
    'Forget it',
  ]);

  // At peace: subverting, and a confirmation before anything that breaks the treaty.
  const atPeace = [
    action('SneakStealTechnology', { enemy: babylonian }),
    action('SneakInciteRevolt', { cost: 900, enemy: babylonian }),
    action('SubvertCity', { cost: 1800 }),
  ];

  performWithPrompts(roman(2000), atPeace[1], atPeace, perform);

  expect(
    'the incite window at peace, with the gold to subvert',
    shown().buttons,
    ['Forget it', 'Incite revolt', 'Subvert city for 1,800 coins']
  );

  press('Subvert city for 1,800 coins');

  expect('subverting sends SubvertCity', sent.slice(-1), ['SubvertCity']);

  performWithPrompts(roman(2000), atPeace[0], atPeace, perform);

  expect('stealing at peace asks first, with Civ1’s buttons', shown(), {
    title: 'Sneak attack?',
    body: 'We have signed a peace treaty with the Babylonians!',
    options: [],
    buttons: ['Break treaty', 'Cancel action'],
  });

  // Onto a treaty partner's land (#287): Civ1's question, and Cancel spends the move with `AbortMove`.
  const landTile = { id: 'tile-land', city: null, units: [] },
    ontoLand = [
      action('SneakMove', { enemy: babylonian }, landTile),
      action('AbortMove', { partner: babylonian }, landTile),
    ];

  chooseUnitAction(roman(0), ontoLand, perform);

  expect("a partner's land asks first", shown(), {
    title: 'Peace treaty',
    body: 'We have signed a peace treaty with the Babylonians!',
    options: [],
    buttons: ['Cancel action', 'Break treaty'],
  });
  expect('and must be answered', latest().querySelector('header button'), null);

  press('Cancel action');

  expect('Cancel sends AbortMove', sent.slice(-1), ['AbortMove']);

  // Escape is Cancel (#659).
  chooseUnitAction(roman(0), ontoLand, perform);

  const treaty = latest(),
    sentBeforeEscape = sent.length;

  // Pressed with Break treaty focused, as it would be: the key reaches the window from its button.
  Array.from(treaty.querySelectorAll('footer button'))
    .find((button) => text(button) === 'Break treaty')!
    .dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: 'Escape',
      })
    );

  expect(
    'Escape sends AbortMove and closes it',
    [sent.slice(sentBeforeEscape), treaty.isConnected],
    [['AbortMove'], false]
  );

  chooseUnitAction(roman(0), ontoLand, perform);
  press('Break treaty');

  expect('Break treaty sends SneakMove', sent.slice(-1), ['SneakMove']);

  performWithPrompts(
    roman(0),
    action('SneakPillage', { enemy: babylonian }, landTile),
    [],
    perform
  );

  expect('pillaging there asks too', shown().buttons, [
    'Cancel action',
    'Break treaty',
  ]);

  const sentBeforePillage = sent.length;

  press('Cancel action');

  expect('Cancel on pillaging sends nothing', sent.length, sentBeforePillage);

  // A GoTo that stopped next to the partner's land (#357) is offered the same window.
  const halted = openArrivalWindow(roman(0), ontoLand, perform);

  expect(
    'a GoTo stopped next to a partner’s land asks',
    [halted !== null, shown().title],
    [true, 'Peace treaty']
  );

  press('Cancel action');

  expect('and Cancel sends AbortMove', sent.slice(-1), ['AbortMove']);

  // Pillaging from the keys asks too, rather than sending at once or doing nothing.
  const keySent: string[] = [],
    keyContext = {
      apply: () => {},
      pendingMove: { start: () => {} },
      scheduleRender: () => {},
      send: (unitId: string, chosen: UnitAction) => keySent.push(chosen._),
      transport: { send: () => {} },
      prompts: unitOrderWindows(),
      world: {} as any,
    },
    onLand = (actions: UnitAction[]) =>
      ({ ...roman(0), actions } as unknown as UnitData);

  expect(
    'P on a partner’s land asks first',
    [
      playUnitKey(
        'P',
        onLand([action('SneakPillage', { enemy: babylonian }, landTile)]),
        keyContext as any
      ),
      shown().title,
      keySent,
    ],
    ['prompted', 'Peace treaty', []]
  );

  press('Break treaty');

  expect('and Break treaty sends SneakPillage', keySent, ['SneakPillage']);

  expect(
    'P under a Senate asks first too',
    playUnitKey(
      'P',
      onLand([
        action(
          'Overruled',
          { action: { _: 'SneakPillage', enemy: babylonian }, moves: 0 },
          landTile
        ),
      ]),
      keyContext as any
    ),
    'prompted'
  );

  press('Break treaty');

  expect('then is overruled', shown().title, 'The Senate');
  expect('and sends Overruled', keySent.slice(-1), ['Overruled']);

  expect(
    'P elsewhere pillages at once',
    playUnitKey(
      'P',
      onLand([action('Pillage', {}, landTile)]),
      keyContext as any
    ),
    'sent'
  );

  // Under a Senate (#133), Break treaty is overruled: it says so, and sends `Overruled` for the moves it spends.
  const overruledMove = [
    action(
      'Overruled',
      { action: { _: 'SneakMove', enemy: babylonian }, moves: 1 },
      landTile
    ),
    action('AbortMove', { partner: babylonian }, landTile),
  ];

  chooseUnitAction(roman(0), overruledMove, perform);

  expect('an overruled move asks the same question', shown().buttons, [
    'Cancel action',
    'Break treaty',
  ]);

  press('Break treaty');

  expect('Break treaty is overruled', shown(), {
    title: 'The Senate',
    body: 'Overruled by the Senate. Action canceled.',
    options: [],
    buttons: [],
  });
  expect('and sends Overruled', sent.slice(-1), ['Overruled']);

  chooseUnitAction(
    roman(0),
    [
      action(
        'Overruled',
        { action: { _: 'SneakAttack', enemy: babylonian }, moves: 0 },
        unitTile
      ),
    ],
    perform
  );

  expect(
    'an overruled sneak attack asks as one does',
    shown().title,
    'Sneak attack?'
  );

  press('OK');

  expect('then is overruled', shown().title, 'The Senate');
  expect('and sends Overruled', sent.slice(-1), ['Overruled']);

  // Civ2 (M2d, #1007): an attack on a player met and not at war with, which the Senate overrules, asks whether to attack
  //  without war first, then says the Senate stopped it. A nuclear one too.
  ['UndeclaredAttack', 'UndeclaredNuclearAttack'].forEach((name) => {
    chooseUnitAction(
      roman(0),
      [
        action(
          'Overruled',
          { action: { _: name, enemy: babylonian }, moves: 0 },
          unitTile
        ),
      ],
      perform
    );

    expect(`an overruled ${name} asks whether to attack without war`, shown(), {
      title: 'Attack without war?',
      body: 'You are not at war with Babylon. Attacking them will start one. Attack anyway?',
      options: [],
      buttons: ['OK', 'Cancel'],
    });

    press('OK');

    expect(`then ${name} is overruled`, shown().title, 'The Senate');
    expect(`and ${name} sends Overruled`, sent.slice(-1), ['Overruled']);
  });

  // And a pillage of a treaty partner's land the Senate overrules (civ2-unit's overruled pillage form).
  chooseUnitAction(
    roman(0),
    [
      action(
        'Overruled',
        { action: { _: 'SneakPillage', enemy: babylonian }, moves: 1 },
        landTile
      ),
      action('AbortMove', { partner: babylonian }, landTile),
    ],
    perform
  );

  expect('an overruled pillage asks about the treaty', shown().buttons, [
    'Cancel action',
    'Break treaty',
  ]);

  press('Break treaty');

  expect('and is overruled', shown().title, 'The Senate');
  expect('sending Overruled', sent.slice(-1), ['Overruled']);

  // An overruled Diplomat is offered what it asked for, at its price.
  const overruledDiplomat = [
    action('Overruled', {
      action: { _: 'SneakStealTechnology', enemy: babylonian },
      moves: 0,
    }),
    action('Overruled', {
      action: { _: 'SneakInciteRevolt', cost: 900, enemy: babylonian },
      moves: 0,
    }),
    action('SubvertCity', { cost: 1800 }),
  ];

  chooseUnitAction(roman(1000), overruledDiplomat, perform);

  expect('an overruled Diplomat keeps its options', shown().options, [
    'Steal Technology',
    'Incite a Revolt',
  ]);

  choose('incite-revolt');

  expect(
    'and its price',
    shown().body,
    'Dissidents in Ur will revolt for 900 coins.'
  );

  press('Incite revolt');

  expect('inciting asks first', shown().buttons, [
    'Break treaty',
    'Cancel action',
  ]);

  press('Break treaty');

  expect('then is overruled', shown().title, 'The Senate');
  expect('and sends Overruled', sent.slice(-1), ['Overruled']);

  // Bribing a lone unit.
  performWithPrompts(
    roman(300),
    action('BribeUnit', { cost: 120 }, unitTile),
    [],
    perform
  );

  expect('the bribe window', shown(), {
    title: 'Bribe',
    body: 'Babylonian Chariot will desert for 120 coins. Our treasury currently contains 300 coins.',
    options: [],
    buttons: ['Bribe unit', 'Cancel action'],
  });

  press('Bribe unit');

  expect('bribing sends BribeUnit', sent.slice(-1), ['BribeUnit']);

  // An action's own window (#166): the bribe window is the built-in one, and a plugin's opens in its action's place,
  //  sending nothing until it says so. One that fails sends nothing.
  {
    expect(
      'the bribe window is registered',
      unitActionPrompts.has('BribeUnit'),
      true
    );

    const asked: string[] = [],
      unregister = unitActionPrompts.register('PluginOrder', {
        prompt: ({ action: asking, actionsOnTile, perform: send }) => {
          asked.push(`${asking._} of ${actionsOnTile.length}`);
          send(asking);
        },
      }),
      unregisterBroken = unitActionPrompts.register('BrokenOrder', {
        prompt: () => {
          throw new Error('broken');
        },
      }),
      error = console.error;

    performWithPrompts(
      roman(0),
      action('PluginOrder'),
      [action('PluginOrder'), action('Move')],
      perform
    );

    expect('a plugin’s window is opened with the action', asked, [
      'PluginOrder of 2',
    ]);
    expect('and sends it once it says so', sent.slice(-1), ['PluginOrder']);

    // Its window can open one of the player's actions first, by name (`openPlayerAction`): the research choice, for an
    //  order that finishes the advance being researched when none is. Only where the game provides them, and only one
    //  the player is offered now; one that fails to open is said, and wasn't opened.
    {
      const opened: string[] = [],
        results: boolean[] = [],
        player = {
          mandatoryActions: [{ _: 'ChooseResearch', id: 'research' }],
          actions: [{ _: 'EndTurn', id: 'end' }],
        } as any,
        unregisterResearch = unitActionPrompts.register('ResearchOrder', {
          prompt: ({ action: asking, openPlayerAction, perform: send }) => {
            results.push(
              openPlayerAction('ChooseResearch', () => void send(asking)),
              openPlayerAction('Revolution')
            );
          },
        }),
        give = (): void =>
          performWithPrompts(
            roman(0),
            action('ResearchOrder'),
            [action('ResearchOrder')],
            perform
          );

      give();

      expect(
        'with no game providing them, no player action opens',
        results.splice(0),
        [false, false]
      );

      let answer: (() => void) | undefined;

      const stop = providePlayerActions((name, complete) => {
        const offered = offeredPlayerAction(player, name);

        if (offered === null) {
          return false;
        }

        opened.push(offered.id);
        answer = complete;

        return true;
      });

      give();

      expect(
        'an action on offer opens, and one not on offer does not',
        [results.splice(0), opened.splice(0)],
        [[true, false], ['research']]
      );
      expect('nothing is sent before it is answered', sent.slice(-1), [
        'PluginOrder',
      ]);

      answer!();

      expect('once it is answered, the order can be sent', sent.slice(-1), [
        'ResearchOrder',
      ]);
      expect(
        "the player's actions are found by name, those they must answer first first",
        [
          offeredPlayerAction(player, 'EndTurn')?.id,
          offeredPlayerAction(
            {
              mandatoryActions: [{ _: 'EndTurn', id: 'mandatory' }],
              actions: [{ _: 'EndTurn', id: 'optional' }],
            } as any,
            'EndTurn'
          )?.id,
          offeredPlayerAction(player, 'Unheard'),
        ],
        ['end', 'mandatory', null]
      );

      stop();

      const stopFailing = providePlayerActions(() => {
          throw new Error('failing');
        }),
        loggedBefore = console.error;
      let logged = 0;

      console.error = () => {
        logged++;
      };
      give();
      console.error = loggedBefore;

      expect(
        'one that fails to open is said, and was not opened',
        [results.splice(0), logged],
        [[false, false], 2]
      );

      stopFailing();
      // Its game gone, an older one's stop does nothing to the next.
      stop();
      unregisterResearch();
    }

    // What the game's opener waits for (`completeOnceHandled`): the player's answer, and then the worker's word that it
    //  has handled what that sent, which follows the patch with its result, so an order sent then is acted on with the
    //  choice made. Whichever comes first; at once, for an answer that sent nothing.
    {
      const listening: ((handled: any) => void)[] = [],
        sentOn: unknown[] = [],
        worker = {
          receive: (channel: string, handler: (handled: any) => void) => {
            if (channel === 'actionHandled') {
              listening.push(handler);
            }

            return (): void => {
              listening.splice(listening.indexOf(handler), 1);
            };
          },
          send: (channel: string, data: any) =>
            sentOn.push([channel, data.name]),
        } as any,
        handled = (name: string, id = 'r'): void =>
          listening.slice().forEach((handler) => handler({ name, id })),
        completed: string[] = [],
        waiting = new Set<() => void>();

      let answer: () => void = () => {};

      // An answer sent with what it's given, the worker's word on it first where `atOnce` (a transport that answers
      //  before the window has said it's answered).
      const sends =
        (atOnce = false) =>
        (sending: any, complete: () => void): boolean => {
          answer = (): void => {
            sending.send('action', { name: 'ChooseResearch', id: 'r' });

            if (atOnce) {
              handled('ChooseResearch');
            }

            complete();
          };

          return true;
        };

      expect(
        'it opens as what it opens does, and waits',
        [
          completeOnceHandled(
            worker,
            sends(),
            () => completed.push('first'),
            waiting
          ),
          waiting.size,
        ],
        [true, 1]
      );

      answer();

      expect(
        'answered, what it sent goes to the worker, and it waits for the worker',
        [sentOn.splice(0), completed],
        [[['action', 'ChooseResearch']], []]
      );

      handled('EndTurn');

      expect('another action handled is not its answer', completed, []);

      handled('ChooseResearch');

      expect(
        'once the worker has handled it, it is complete, and waits no longer',
        [completed.splice(0), listening.length, waiting.size],
        [['first'], 0, 0]
      );

      completeOnceHandled(worker, sends(true), () => completed.push('at once'));
      answer();

      expect('handled before it is answered', completed.splice(0), ['at once']);
      sentOn.splice(0);

      // Another of the same name still in flight (an offer answered just before): its answer is not this one's.
      completeOnceHandled(
        worker,
        (sending, complete) => {
          answer = (): void => {
            sending.send('action', {
              name: 'AnswerOffer',
              id: 'offer-2',
              accept: true,
            });
            complete();
          };

          return true;
        },
        () => completed.push('this offer')
      );
      answer();
      handled('AnswerOffer', 'offer-1');

      expect(
        "the worker's answer to another of the same name is not its answer",
        completed,
        []
      );

      handled('AnswerOffer', 'offer-2');

      expect('its own is', completed.splice(0), ['this offer']);
      sentOn.splice(0);

      // A notice, which sends nothing as it's opened.
      completeOnceHandled(
        worker,
        (sending, complete) =>
          activatePlayerAction(
            {
              _: 'Notice',
              id: 'notice',
              value: {
                city: null,
                dismiss: () => {},
                notification: { key: 'City.Build.completed', data: {} },
                unit: null,
              },
            } as any,
            { portal: {} as any, transport: sending, complete }
          ),
        () => completed.push('noticed')
      );
      document
        .querySelectorAll('dialog.window')
        .forEach((window) => window.remove());

      expect(
        'an answer that sent nothing is complete at once',
        [completed.splice(0), sentOn.splice(0), listening.length],
        [['noticed'], [], 0]
      );

      expect(
        'one that does not open says so, and waits for nothing',
        [
          completeOnceHandled(
            worker,
            () => false,
            () => completed.push('never'),
            waiting
          ),
          listening.length,
          waiting.size,
        ],
        [false, 0, 0]
      );

      // A behaviour that never calls its `complete` (`AdjustTradeRates` among the built-in ones) opens, but is never
      //  complete: the order waiting on it isn't sent. It waits until the game goes.
      expect(
        'one whose window never says it is answered opens, and is never complete',
        [
          completeOnceHandled(
            worker,
            () => true,
            () => completed.push('never'),
            waiting
          ),
          (handled('AdjustTradeRates'), completed),
          waiting.size,
        ],
        [true, [], 1]
      );

      Array.from(waiting).forEach((stop) => stop());

      expect(
        'and stops waiting with the game',
        [waiting.size, listening.length],
        [0, 0]
      );
    }

    // What it sends with tells it the unit's actions once the worker has answered (plugin-promotions#4), so it can
    //  open again for what's still to choose: only from the answer to what it sent, and only where the page holds the
    //  unit's actions; never, where the turn ends first.
    {
      let send: PromptPerform | null = null;

      const unregisterAnswered = unitActionPrompts.register('AnsweredOrder', {
          prompt: ({ perform: given }) => {
            send = given;
          },
        }),
        answers: (string[] | null)[] = [],
        sendIt = (): Promise<void> => {
          performWithPrompts(
            roman(0),
            action('AnsweredOrder'),
            [action('AnsweredOrder')],
            perform
          );

          return send!(action('AnsweredOrder')).then((actions) => {
            answers.push(actions === null ? null : actions.map(({ _ }) => _));
          });
        },
        settled = () => new Promise((resolve) => setTimeout(resolve, 0)),
        withActions = {
          id: 'Diplomat-1',
          actions: [action('AnsweredOrder'), action('Move')],
          actionsForNeighbours: {},
        } as unknown as UnitData;

      const first = sendIt();

      expect('it sends at once', sent.slice(-1), ['AnsweredOrder']);

      unitActionAnswered({ id: 'Diplomat-1', unitAction: 'Move' }, withActions);
      unitActionAnswered(
        { id: 'Diplomat-2', unitAction: 'AnsweredOrder' },
        withActions
      );
      await settled();

      expect("another action's or unit's answer isn't its", answers, []);

      unitActionAnswered(
        { id: 'Diplomat-1', unitAction: 'AnsweredOrder' },
        withActions
      );
      await first;

      expect("its answer gives the unit's actions now", answers, [
        ['AnsweredOrder', 'Move'],
      ]);

      const second = sendIt();

      unitActionAnswered({ id: 'Diplomat-1', unitAction: 'AnsweredOrder' }, {
        id: 'Diplomat-1',
      } as unknown as UnitData);
      await second;

      const third = sendIt();

      unitActionAnswered(
        { id: 'Diplomat-1', unitAction: 'AnsweredOrder' },
        null
      );
      await third;

      const fourth = sendIt(),
        fifth = sendIt();

      await fourth;

      const answeredBefore = answers.length;

      forgetUnitActionAnswers();
      await fifth;

      expect(
        "none where the page doesn't hold the unit's actions, the unit is gone, it's asked again, or the turn ends first",
        [answers.slice(1, answeredBefore), answers.slice(answeredBefore)],
        [[null, null, null], [null]]
      );

      // A window after its own, closed, sends nothing: told so once the turn ends.
      const sentBeforeTheft = sent.length;
      let theft: string[] | null | undefined;

      send!(
        action('StealTechnology', { targets: ['Writing', 'Pottery'] })
      ).then((actions) => {
        theft = actions === null ? null : actions.map(({ _ }) => _);
      });
      await settled();

      expect(
        'a window after it, still open, has sent nothing and is waited for',
        [sent.length - sentBeforeTheft, theft],
        [0, undefined]
      );

      forgetUnitActionAnswers();
      await settled();

      expect('and is told there is no answer once the turn ends', theft, null);

      unregisterAnswered();
    }

    // An order one of the player's actions carries (#2088, `openCarriedOrder`), for a unit that isn't the active one: what
    //  the worker says it's offered, asked as it's opened and again once it's answered, as the page doesn't hold it.
    {
      type Asked = { unit: string; order: string };

      const tile = { id: 'tile-unit', x: 3, y: 4 },
        unit = { ...roman(0), tile, moves: { value: 0 } } as any,
        asked: Asked[] = [],
        replies: ((orders: UnitAction[] | null) => void)[] = [],
        failures: ((error: Error) => void)[] = [],
        sentActions: unknown[] = [],
        contexts: { targets?: string[]; tiles: boolean }[] = [],
        answers: (string[] | null)[] = [],
        settled = () => new Promise((resolve) => setTimeout(resolve, 0)),
        open = () =>
          openCarriedOrder(unit, 'CarriedFixture', {
            portal: { isVisible: () => true, setCenter: () => {} },
            transport: {
              request: (request: any) => {
                asked.push(request.args()[0]);

                return new Promise((resolve, reject) => {
                  replies.push(resolve);
                  failures.push(reject);
                });
              },
              send: (channel: string, data: unknown) => sentActions.push(data),
            } as any,
          }),
        order = (...targets: string[]): UnitAction[] => [
          {
            _: 'CarriedFixture',
            targets,
            // As the worker says them: where, and no more.
            from: { x: 3, y: 4 },
            to: { x: 3, y: 4 },
          } as any,
        ],
        answered = { id: unit.id, unitAction: 'CarriedFixture' };
      let choose: (choice: string) => void = () => {};

      const unregisterCarried = unitActionPrompts.register('CarriedFixture', {
        prompt: ({ action, perform: given }) => {
          contexts.push({
            targets: action.targets,
            tiles: action.from === tile && action.to === tile,
          });
          choose = (choice) =>
            void given({ ...action, choice, targets: [] }).then((actions) =>
              answers.push(
                actions?.flatMap(({ targets }) => targets ?? []) ?? null
              )
            );
        },
      });

      const opened = open();

      expect(
        'pressed again at once, it is opened once',
        await open(),
        'dropped'
      );

      replies[0]!(order('Hope', 'Charity'));

      expect(
        "its window opens with what the worker says is offered, on the unit's own tile",
        [await opened, asked, contexts],
        [
          'opened',
          [{ unit: 'Diplomat-1', order: 'CarriedFixture' }],
          [{ targets: ['Hope', 'Charity'], tiles: true }],
        ]
      );

      choose('Hope');

      expect('the choice is sent as the carried order', sentActions, [
        {
          name: 'CarriedOrder',
          id: 'Diplomat-1',
          unitAction: 'CarriedFixture',
          choice: 'Hope',
        },
      ]);

      // Answered with a unit sent without its actions, as it isn't the active one.
      unitActionAnswered(answered, unit);
      await settled();

      const asking = [asked.length, [...answers]];

      replies[1]!(order('Charity'));
      await settled();

      expect(
        "its answer has the worker asked again, and gives what's offered now",
        [asking, answers],
        [[2, []], [['Charity']]]
      );

      choose('Charity');
      unitActionAnswered(answered, unit);
      replies[2]!([]);
      await settled();
      choose('Charity');
      unitActionAnswered(answered, unit);
      forgetUnitActionAnswers();
      replies[3]!(order('Charity'));
      await settled();

      expect(
        'nothing once none is owed, and no answer where the turn ends before the worker says',
        answers.slice(1),
        [[], null]
      );

      const ended = open();

      forgetUnitActionAnswers();
      replies[4]!(order('Hope'));

      const none = [await ended],
        outcomes = [null, []] as (UnitAction[] | null)[];

      for (const outcome of outcomes) {
        const asking = open();

        replies[replies.length - 1]!(outcome);
        none.push(await asking);
      }

      const failed = open();

      failures[failures.length - 1]!(new RequestFailed('carriedOrders', 'No.'));
      none.push(await failed);

      expect(
        "no window where the turn ended first, no player's action carries it, it isn't offered, or the worker can't say",
        [none, contexts.length],
        [['dropped', 'not-carried', 'not-offered', 'dropped'], 1]
      );

      unregisterCarried();

      // With no window of its own: the one choice there is is sent, as the worker takes it only by name.
      sentActions.splice(0);

      const alone = open();

      replies[replies.length - 1]!(order('Hope'));

      expect('sent at once', await alone, 'opened');

      const plain = open();

      replies[replies.length - 1]!([{ ...order()[0]!, targets: undefined }]);
      await plain;
      expect(
        'an order with one choice and no window is sent with it, and one with none without',
        sentActions.map((sent: any) => sent.choice ?? null),
        ['Hope', null]
      );

      // The map stays on the unit while its order's window is on the page, as the game lists them (#2107): the
      //  Promotions plugin's own prompt, on a unit owed two levels.
      unitOrderWindows();

      const unregisterHeld = unitActionPrompts.register('PromoteUnit', {
          prompt: (context) => promotePrompt(context),
        }),
        promotion = (...targets: string[]): UnitAction[] => [
          { ...order(...targets)[0]!, _: 'PromoteUnit' },
        ],
        windows = () => document.querySelectorAll('dialog.window.promotions'),
        take = () =>
          windows()[0]!
            .querySelector('.ui-choice-row')!
            .dispatchEvent(new Event('dblclick', { bubbles: true })),
        answer = async (offered: UnitAction[]) => {
          unitActionAnswered({ id: unit.id, unitAction: 'PromoteUnit' }, null);
          replies[replies.length - 1]!(offered);
          await settled();
        },
        held: [number, boolean][] = [],
        look = () => held.push([windows().length, mapHeldForOrder()]),
        promoting = openCarriedOrder(unit, 'PromoteUnit', {
          portal: { isVisible: () => true, setCenter: () => {} },
          transport: {
            request: () =>
              new Promise((resolve) => {
                replies.push(resolve);
              }),
            send: () => {},
          } as any,
        });

      replies[replies.length - 1]!(promotion('One', 'Two', 'Three'));
      await promoting;
      look();
      take();
      look();
      await answer(promotion('Two', 'Three'));
      look();
      take();
      await answer([]);
      look();

      expect(
        'held from the first promotion window until the last has gone',
        held,
        [
          [1, true],
          [0, true],
          [1, true],
          [0, false],
        ]
      );

      unregisterHeld();
    }

    const sentBefore = sent.length;

    console.error = () => {};
    performWithPrompts(roman(0), action('BrokenOrder'), [], perform);
    console.error = error;

    expect('one that fails sends nothing', sent.length, sentBefore);
    expect(
      'a built-in window can’t be taken over',
      (() => {
        try {
          unitActionPrompts.register('BribeUnit', { prompt: () => {} });

          return 'registered';
        } catch (e) {
          return 'refused';
        }
      })(),
      'refused'
    );
    expect(
      'nor can the windows built in ahead of the registry: a treaty, the Senate’s, a sneak or undeclared attack, an incitement, a nuclear device',
      [
        'SneakMove',
        'SneakPillage',
        'Overruled',
        'SneakAttack',
        'UndeclaredAttack',
        'InciteRevolt',
        'SubvertCity',
        'PlantNuclearDevice',
      ].filter((name) => {
        try {
          unitActionPrompts.register(name, { prompt: () => {} })();

          return true;
        } catch (e) {
          return false;
        }
      }),
      []
    );

    unregister();
    unregisterBroken();

    performWithPrompts(roman(0), action('PluginOrder'), [], perform);

    expect('unregistered, it is sent as it is', sent.slice(-1), [
      'PluginOrder',
    ]);
    expect('without its window', asked.length, 1);
  }

  // An action's label can say its values (`Action.<name>.label`, given the action), and is its name without one.
  {
    i18next.addResources('en', 'unit', {
      'Action.PricedOrder.name': 'Priced order',
      'Action.PricedOrder.label':
        'Upgrade to $t(unit:{{action.target._}}.name) ({{action.cost}} gold)',
      'Pikemen.name': 'Pikemen',
    });

    expect(
      'a label with the action’s values',
      [
        actionLabel(
          action('PricedOrder', { cost: 40, target: { _: 'Pikemen' } })
        ),
        actionLabel(action('Move')),
      ],
      [
        'Upgrade to Pikemen (40 gold)',
        i18next.t('Action.Move.name', { ns: 'unit' }),
      ]
    );

    expect(
      'a move or pillaging that breaks a treaty says so, a Senate overruling it or not, and has the plain name in lists',
      ['SneakMove', 'SneakPillage'].map((name) => [
        actionLabel(action(name, { enemy: babylonian })),
        actionLabel(
          action('Overruled', { action: action(name, { enemy: babylonian }) })
        ),
        i18next.t(`Action.${name}.name`, { ns: 'unit' }),
      ]),
      [
        ['Move (breaks treaty)', 'Move (breaks treaty)', 'Move'],
        ['Pillage (breaks treaty)', 'Pillage (breaks treaty)', 'Pillage'],
      ]
    );

    const menuLabels = unitMenuActions(
      unitTile as any,
      {
        ...roman(1),
        tile: unitTile,
        actions: [
          action('PricedOrder', { cost: 40, target: { _: 'Pikemen' } }),
        ],
        actionsForNeighbours: {},
      } as any,
      { send: () => {} } as any
    ).actions.map(({ label }) => label);

    expect(
      'the long press menu’s entry says it too',
      menuLabels.includes('Upgrade to Pikemen (40 gold)'),
      true
    );

    const buttons = document.createElement('div');

    setSprites(new Map());

    new UnitActions(
      buttons,
      () => {},
      () => {}
    ).build(
      {
        ...roman(1),
        tile: unitTile,
        actions: [
          action('PricedOrder', { cost: 40, target: { _: 'Pikemen' } }),
        ],
        actionsForNeighbours: {},
      } as any,
      null
    );

    expect(
      'and so does its button',
      buttons.querySelector('button')?.getAttribute('aria-label'),
      'Upgrade to Pikemen (40 gold)'
    );

    // A label is text: one carrying markup (a rival's city name, say) is shown as it is, never made into elements.
    const launcher = {},
      menu = new PopupMenu(
        launcher,
        0,
        0,
        [{ label: '<img src=x onerror=alert(1)>Ur', action: () => {} }],
        { align: 'center' }
      );

    expect(
      'a popup menu shows its labels as text',
      [
        menu.element().querySelector('img'),
        menu.element().querySelector('button')?.textContent,
      ],
      [null, '<img src=x onerror=alert(1)>Ur']
    );

    menu.remove();
  }

  // A Caravan entering one of your cities.
  chooseUnitAction(
    roman(0),
    [action('Move'), action('HelpBuildWonder')],
    perform
  );

  expect('the Caravan’s choice', shown().title, 'Will you?');
  expect('lists every option at once', shown().options, [
    'Keep moving',
    'Help build Wonder',
  ]);
  expect(
    'as a list, not a drop-down',
    latest().querySelector('select')!.getAttribute('size'),
    '2'
  );

  // Anything else is sent straight away.
  chooseUnitAction(roman(0), [action('Move')], perform);

  expect('a plain move is sent with no window', sent.slice(-1), ['Move']);

  // A unit whose GoTo stopped next to a tile (#357) is offered the arrival window only: an attack or a capture opens
  //  none, and nothing is sent for the player.
  const sentBefore = sent.length;

  expect(
    'no arrival window for an attack',
    openArrivalWindow(roman(0), [action('Attack', {}, unitTile)], perform),
    null
  );
  expect(
    'no arrival window for capturing a city',
    openArrivalWindow(roman(0), [action('CaptureCity')], perform),
    null
  );
  expect('and nothing is sent for them', sent.length, sentBefore);

  const arrival = openArrivalWindow(
    roman(0),
    [action('Move'), action('HelpBuildWonder')],
    perform
  );

  let closed = 0;

  arrival?.on('close', () => closed++);

  expect('a Caravan’s arrival window', shown().title, 'Will you?');

  (latest().querySelector('header button') as HTMLElement).dispatchEvent(
    new Event('click', { bubbles: true })
  );

  expect('dismissing it says it closed', closed, 1);
  expect('and sends nothing', sent.length, sentBefore);

  // An attack with less than a full move left asks first: the engine makes it at reduced strength.
  const enemyTile = { ...unitTile, id: 'tile-enemy' },
    attacker = (moves: number, actions: UnitAction[] = []) =>
      ({
        ...roman(0),
        _: 'Chariot',
        moves: { value: moves },
        actions: [],
        actionsForNeighbours: { e: actions },
      } as unknown as UnitData),
    attack = action('Attack', {}, enemyTile),
    sentBeforeAttacks = sent.length;

  chooseUnitAction(attacker(1 / 3), [attack], perform);

  expect('an attack with a third of a move asks first', shown(), {
    title: 'Attack with part of a move?',
    body: 'Your Chariot has only part of a move left, so it will attack at reduced strength.',
    options: [],
    buttons: ['Attack', 'Cancel'],
  });
  expect('and sends nothing yet', sent.length, sentBeforeAttacks);

  press('Attack');

  expect('Attack sends the attack', sent.slice(-1), ['Attack']);

  const sentBeforeCancel = sent.length;

  chooseUnitAction(attacker(0.5), [attack], perform);
  press('Cancel');

  expect('Cancel sends nothing', sent.length, sentBeforeCancel);

  chooseUnitAction(attacker(1), [attack], perform);

  expect('a full move attacks at once', sent.slice(-1), ['Attack']);
  expect('with no window', sent.length, sentBeforeCancel + 1);

  chooseUnitAction(attacker(1 - 1e-12), [attack], perform);

  expect(
    'a full move short by a rounding error attacks at once',
    sent.length,
    sentBeforeCancel + 2
  );

  // A sneak attack asks about the treaty, then about the part of a move.
  performWithPrompts(
    attacker(0.5),
    action('SneakAttack', { enemy: babylonian }, enemyTile),
    [],
    perform
  );

  expect(
    'a sneak attack asks about the treaty first',
    shown().title,
    'Sneak attack?'
  );

  press('OK');

  expect(
    'then about the part of a move',
    shown().title,
    'Attack with part of a move?'
  );

  press('Attack');

  expect('then sends SneakAttack', sent.slice(-1), ['SneakAttack']);

  // The treaty it breaks is the one the rules say (#2439): Civ2's has ceasefires. Civ1's says nothing, and has only peace.
  const attackedUnder = (treaty?: string | null): string => {
    performWithPrompts(
      attacker(1),
      action('SneakAttack', { enemy: babylonian, treaty }, enemyTile),
      [],
      perform
    );

    const { title, body } = shown();

    press('Cancel');

    return `${title} ${body}`;
  };

  expect(
    'a sneak attack says whether it breaks a ceasefire or a peace treaty',
    [undefined, null, 'peace', 'ceasefire', 'standing-peace'].map(
      attackedUnder
    ),
    [
      'Sneak attack? Are you sure you want to attack Babylon? (This will terminate your current peace treaty)',
      'Sneak attack? Are you sure you want to attack Babylon? (This will terminate your current peace treaty)',
      'Sneak attack? Are you sure you want to attack Babylon? (This will terminate your current peace treaty)',
      'Sneak attack? Are you sure you want to attack Babylon? (This will break your ceasefire)',
      'At peace We are at peace with Babylon. Attacking them will start a war. Attack anyway?',
    ]
  );

  // Civ3's peace may be one nobody signed, so its words speak of no treaty.
  performWithPrompts(
    attacker(1),
    action(
      'SneakMove',
      { enemy: babylonian, treaty: 'standing-peace' },
      enemyTile
    ),
    [],
    perform
  );
  expect('a peace nobody signed is not called a treaty', shown(), {
    title: 'At peace',
    body: 'We are at peace with the Babylonians. This will start a war with them.',
    options: [],
    buttons: ['Cancel action', 'Go to war'],
  });
  press('Go to war');
  expect('Go to war sends SneakMove', sent.slice(-1), ['SneakMove']);

  // The treaty window closes before the part-of-a-move question opens. Closed after it, it took the focus back from the
  //  question, so a second Enter dismissed the question without attacking. linkedom can't move focus, so this checks
  //  the order: the treaty window has closed when the question is shown.
  const DialogPrototype = Object.getPrototypeOf(
      document.createElement('dialog')
    ),
    showModal = DialogPrototype.showModal,
    show = DialogPrototype.show,
    openAtShow: number[] = [],
    record = (original: (this: HTMLElement) => void) =>
      function (this: HTMLElement) {
        openAtShow.push(document.querySelectorAll('dialog[open]').length);

        original.call(this);
      };

  performWithPrompts(
    attacker(0.5),
    action('SneakAttack', { enemy: babylonian }, enemyTile),
    [],
    perform
  );

  // Earlier checks leave their windows open in linkedom, so count from here.
  const openBefore = document.querySelectorAll('dialog[open]').length;

  DialogPrototype.showModal = record(showModal);
  DialogPrototype.show = record(show);

  press('OK');

  DialogPrototype.showModal = showModal;
  DialogPrototype.show = show;

  expect(
    'the treaty window is closed when the part-of-a-move question opens',
    openAtShow,
    [openBefore - 1]
  );

  press('Attack');

  // Overruled by a Senate, it attacks nobody, so there's nothing to weaken.
  performWithPrompts(
    attacker(0.5),
    action(
      'Overruled',
      { action: { _: 'SneakAttack', enemy: babylonian }, moves: 0 },
      enemyTile
    ),
    [],
    perform
  );
  press('OK');

  expect(
    'an overruled sneak attack is only overruled',
    shown().title,
    'The Senate'
  );
  expect('and sends Overruled', sent.slice(-1), ['Overruled']);

  // The arrow keys, and the long press menu.
  const topology = topologyFor({ width: 3, height: 3 }),
    [eastKey] = Object.entries(directionKeys(topology)).find(
      ([, direction]) => direction === 'e'
    )!,
    attackKeySent: string[] = [],
    attackKeyContext = {
      apply: () => {},
      pendingMove: { start: () => {} },
      scheduleRender: () => {},
      send: (unitId: string, chosen: UnitAction) =>
        attackKeySent.push(chosen._),
      transport: { send: () => {} },
      prompts: unitOrderWindows(),
      world: { get: () => ({}), topology: () => topology },
    };

  expect(
    'the arrow key asks first with part of a move',
    [
      playUnitKey(eastKey!, attacker(0.5, [attack]), attackKeyContext as any),
      shown().title,
      attackKeySent,
    ],
    ['prompted', 'Attack with part of a move?', []]
  );

  press('Attack');

  expect('and Attack sends it', attackKeySent, ['Attack']);
  expect(
    'and attacks at once with a full move',
    [
      playUnitKey(eastKey!, attacker(2, [attack]), attackKeyContext as any),
      attackKeySent,
    ],
    ['sent', ['Attack', 'Attack']]
  );

  const menuSent: string[] = [],
    menuTransport = {
      send: (_: string, order: { unitAction: string }) =>
        menuSent.push(order.unitAction),
    },
    [menuAttack] = unitMenuActions(
      enemyTile as any,
      attacker(0.5, [attack]),
      menuTransport as any
    ).actions;

  menuAttack!.run();

  expect(
    'the long press menu asks first too',
    [shown().title, menuSent],
    ['Attack with part of a move?', []]
  );

  press('Attack');

  expect('and Attack sends it', menuSent, ['Attack']);

  // A plugin's order for a square beside the unit (`neighbourOrders`, #166): moving that way asks what to do, rather than
  //  doing it without a word; its button or key sends it to the one square it's offered for, or asks which.
  {
    // As the plugin gives it its name and key.
    i18next.addResource(
      'en',
      'unit',
      'Action.SpreadReligion.name',
      'Spread religion'
    );

    const removeKey = unitActionKeys.register('SpreadReligion', { key: 'R' }),
      removeOrder = neighbourOrders.register('SpreadReligion', true),
      orderSent: string[] = [],
      record = (chosen: UnitAction) =>
        orderSent.push(`${chosen._} ${chosen.to.id}`),
      otherCityTile = {
        id: 'tile-other',
        city: { name: 'Babylon', originalPlayer: babylonian },
        units: [],
      },
      spread = action('SpreadReligion'),
      missionary = (neighbours: { [direction: string]: UnitAction[] }) =>
        ({
          ...roman(0),
          _: 'Missionary',
          tile: { id: 'tile-here', x: 5, y: 0, city: null, units: [] },
          actions: [],
          actionsForNeighbours: neighbours,
        } as unknown as UnitData);

    chooseUnitAction(missionary({}), [spread], record);

    expect(
      'moving into a city asks first, naming the unit and the city',
      [shown().title, shown().options, orderSent],
      [
        'What will your Missionary do at Ur?',
        ['Spread religion', 'Nothing for now'],
        [],
      ]
    );

    choose('0');

    expect('and choosing it sends it', orderSent, ['SpreadReligion tile-city']);

    chooseUnitAction(missionary({}), [spread, action('Move')], record);

    expect('alongside whatever else is offered there', shown().options, [
      'Spread religion',
      'Move',
      'Nothing for now',
    ]);

    choose('nothing');

    expect('and nothing for now sends nothing', orderSent.length, 1);

    // Its own city, which it can move into.
    const ownCityTile = {
        id: 'tile-own',
        city: { name: 'Rome', originalPlayer: roman(0).player },
        units: [],
      },
      intoOwn = [
        action('Move', {}, ownCityTile),
        action('SpreadReligion', {}, ownCityTile),
      ],
      before = document.querySelectorAll('dialog').length;

    chooseUnitAction(missionary({}), intoOwn, record);

    expect(
      'where moving that way moves first, as into its own city, it moves, without asking',
      [document.querySelectorAll('dialog').length, orderSent.slice(-1)],
      [before, ['Move tile-own']]
    );

    orderSent.pop();

    openArrivalWindow(missionary({}), intoOwn, record, { halted: true });

    expect(
      'but a GoTo the engine stopped beside it is asked',
      [shown().title, shown().options],
      [
        'What will your Missionary do at Rome?',
        ['Move', 'Spread religion', 'Nothing for now'],
      ]
    );

    choose('nothing');

    chooseUnitAction(missionary({}), [spread], record);

    (latest().querySelector('header button') as HTMLElement).dispatchEvent(
      new Event('click', { bubbles: true })
    );

    expect('and closing it sends nothing', orderSent.length, 1);

    expect(
      'its button or key sends it to the one square it’s offered for, with no window',
      [
        chooseNeighbourTarget(
          missionary({ e: [spread], n: [action('Move', {}, unitTile)] }),
          'SpreadReligion',
          record
        ),
        orderSent.slice(-1),
      ],
      [null, ['SpreadReligion tile-city']]
    );

    chooseNeighbourTarget(
      missionary({
        e: [spread],
        w: [action('SpreadReligion', {}, otherCityTile)],
      }),
      'SpreadReligion',
      record
    );

    expect(
      'or asks which, where it’s offered for more than one',
      [shown().title, shown().options],
      ['Spread religion: where?', ['Babylon', 'Ur']]
    );

    choose('tile-other');

    expect('and sends it there', orderSent.slice(-1), [
      'SpreadReligion tile-other',
    ]);

    // One whose label says its values (`Action.<name>.label`), as its button does.
    i18next.addResources('en', 'unit', {
      'Action.NamedOrder.name': 'Preach',
      'Action.NamedOrder.label': 'Preach {{action.creed}}',
    });

    const removeNamed = neighbourOrders.register('NamedOrder', true),
      preach = action('NamedOrder', { creed: 'Buddhism' });

    chooseUnitAction(missionary({}), [preach], record);

    const arriving = shown().options;

    choose('nothing');

    chooseNeighbourTarget(
      missionary({
        e: [preach],
        w: [action('NamedOrder', { creed: 'Buddhism' }, otherCityTile)],
      }),
      'NamedOrder',
      record
    );

    expect(
      'an order with a label says it on arriving, and in asking which square',
      [arriving, shown().title],
      [['Preach Buddhism', 'Nothing for now'], 'Preach Buddhism: where?']
    );

    (latest().querySelector('header button') as HTMLElement).dispatchEvent(
      new Event('click', { bubbles: true })
    );

    // One that says something else for each square, and a name someone typed, which is no markup.
    chooseNeighbourTarget(
      missionary({
        e: [preach],
        w: [action('NamedOrder', { creed: 'Islam' }, otherCityTile)],
      }),
      'NamedOrder',
      record
    );

    const differing = [shown().title, shown().options];

    (latest().querySelector('header button') as HTMLElement).dispatchEvent(
      new Event('click', { bubbles: true })
    );
    chooseNeighbourTarget(
      missionary({
        e: [action('NamedOrder', { creed: '<b>A</b> & B' })],
        w: [action('NamedOrder', { creed: '<b>A</b> & B' }, otherCityTile)],
      }),
      'NamedOrder',
      record
    );

    expect(
      'where it would do something else on each square, each row says what; and a label is text, not markup',
      [
        ...differing,
        shown().title,
        latest().querySelectorAll('header b').length,
      ],
      [
        'Preach: where?',
        ['Babylon: Preach Islam', 'Ur: Preach Buddhism'],
        'Preach <b>A</b> & B: where?',
        0,
      ]
    );

    (latest().querySelector('header button') as HTMLElement).dispatchEvent(
      new Event('click', { bubbles: true })
    );
    removeNamed();

    expect(
      'not offered, it does nothing',
      [
        chooseNeighbourTarget(missionary({}), 'SpreadReligion', record),
        orderSent.length,
      ],
      [null, 3]
    );

    const asked: string[] = [];

    expect(
      'the key gives it for the square beside the unit',
      [
        playUnitKey('R', missionary({ e: [spread] }), {
          ...keyContext,
          orderNeighbour: (unit: UnitData, name: string) => {
            asked.push(`${unit._} ${name}`);

            return 'sent';
          },
        } as any),
        asked,
      ],
      ['sent', ['Missionary SpreadReligion']]
    );

    // The active unit's controller: its button sends it to the one square, or to the one chosen, while the unit is still
    //  active and still offered it there.
    {
      const controllerFor = (active: UnitData) => {
          const sent: string[] = [],
            controller = new ActiveUnitController({
              prompts: unitOrderWindows(),
              arrivalClosed: () => {},
              data: () => ({ player: { units: [active] } } as any),
              haltedUnits: new HaltedUnits(),
              map: { setActiveUnit() {}, showActiveUnit() {} },
              options: {
                get: (key: string, defaultValue: any = null) => defaultValue,
              },
              portal: {
                isVisible: () => true,
                render: () => {},
                setCenter: () => {},
              },
              scheduleRender: () => {},
              showUnitDetails: () => {},
              transport: {
                send: ((name: string, message: any) => {
                  if (name === 'action') {
                    sent.push(`${message.unitAction} ${message.target}`);
                  }
                }) as any,
              },
              world: {
                get: () => null,
                tiles: () => [],
                topology: () => topologyFor({ width: 21, height: 1 }),
              },
            } as any);

          controller.next([{ _: 'ActiveUnit', value: active } as any], false);

          return { controller, sent };
        },
        both = missionary({
          e: [spread],
          w: [action('SpreadReligion', {}, otherCityTile)],
        });

      {
        const { controller, sent } = controllerFor(both);

        expect(
          'the button asks which square, and sends nothing yet',
          [controller.act(both.id, 'SpreadReligion'), sent],
          [true, []]
        );

        choose('tile-other');

        expect('then sends it there', sent, ['SpreadReligion tile-other']);
      }

      {
        const { controller, sent } = controllerFor(both);

        controller.act(both.id, 'SpreadReligion');
        expect('(the list is open)', shown().title, 'Spread religion: where?');
        // Another unit made active gives up the list as a whole (`apply` ends the choosing): it's the change of unit
        //  that's checked here, not the active unit's id alone.
        controller.set({ ...both, id: 'Missionary-2' } as UnitData);
        choose('tile-other');

        expect('chosen once another unit is active, nothing is sent', sent, []);
      }

      {
        const fortify = action('Fortify', {}, { id: 'tile-here' }),
          fortifying = { ...both, actions: [fortify] } as UnitData,
          { controller, sent } = controllerFor(fortifying);

        controller.act(both.id, 'SpreadReligion');
        expect('(the list is open)', shown().title, 'Spread religion: where?');
        controller.act(both.id, 'Fortify');
        choose('tile-other');

        expect(
          'chosen while another order is answered, only that order is sent',
          sent,
          ['Fortify tile-here']
        );
      }

      {
        const { controller, sent } = controllerFor(both);

        controller.act(both.id, 'SpreadReligion');
        expect('(the list is open)', shown().title, 'Spread religion: where?');
        // The same unit, as new data has it: offered it only to the east now.
        controller.set(missionary({ e: [spread], w: [] }));
        choose('tile-other');

        expect(
          'chosen for a square it is no longer offered for, nothing is sent',
          sent,
          []
        );
      }

      {
        const { controller, sent } = controllerFor(both);

        controller.act(both.id, 'SpreadReligion');
        expect('(the list is open)', shown().title, 'Spread religion: where?');
        // The same unit, as new data has it: a Senate overrules it there now, which is another action to send.
        controller.set(
          missionary({
            e: [spread],
            w: [
              action(
                'Overruled',
                {
                  action: {
                    ...action('SpreadReligion', {}, otherCityTile),
                    enemy: babylonian,
                  },
                },
                otherCityTile
              ),
            ],
          })
        );
        choose('tile-other');

        expect(
          'chosen once it is offered there as another action, nothing is sent',
          sent,
          []
        );
      }

      {
        const one = missionary({ e: [spread] }),
          { controller, sent } = controllerFor(one);

        expect(
          'its key, through the controller, sends it to the one square',
          [controller.pressKey('R'), sent],
          [true, ['SpreadReligion tile-city']]
        );
      }

      {
        const { controller, sent } = controllerFor(both);

        expect(
          'or asks which, and sends nothing yet',
          [controller.pressKey('R'), sent],
          [true, []]
        );

        choose('tile-other');

        expect('then sends it there', sent, ['SpreadReligion tile-other']);
      }

      // One a Senate overrules goes by what was asked for, as the arrival window has it (#133): it keeps its button and
      //  its key, and sends what it was offered as, for the moves it spends.
      {
        const overruled = action(
            'Overruled',
            { action: { ...spread, enemy: babylonian } },
            cityTile
          ),
          underSenate = missionary({ e: [overruled] }),
          { controller, sent } = controllerFor(underSenate);

        expect(
          'overruled, it is still a button for the square beside the unit',
          [
            buttonActions(underSenate).map(nameOf),
            isNeighbourOrder(underSenate, overruled),
          ],
          [['SpreadReligion'], true]
        );

        expect(
          'and its key sends it',
          [controller.pressKey('R'), sent],
          [true, ['Overruled tile-city']]
        );
      }
    }

    removeOrder();
    removeKey();

    chooseUnitAction(missionary({}), [spread], record);

    expect(
      'unregistered, moving that way sends it, as before',
      orderSent.slice(-1),
      ['SpreadReligion tile-city']
    );
  }

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL unitActionPrompts (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS unitActionPrompts (${checks} checks)\n`);
})().catch((error) => {
  process.stderr.write(`FAIL unitActionPrompts: ${error?.stack ?? error}\n`);
  process.exit(1);
});
