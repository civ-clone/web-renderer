// Offers between people (#1835) as each interface shows them: what the Intelligence Report says and sends for a person,
//  and nothing for a computer player; and an offer to the player, answered, or left for later, which sends nothing.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import { IntelligenceRow, OfferKinds } from '@civ-clone/ui-protocol/reports';
import playerActions, {
  actionTitle,
} from '@civ-clone/ui-client/lib/playerActions';
import { PlayerAction } from '@civ-clone/ui-protocol/types';
import Transport from '@civ-clone/ui-client/Transport';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import {
  answerOffer,
  closeOfferWindows,
  offerLines,
} from '@civ-clone/ui-client/lib/offers';
import GameFeed, { GameFeedPorts } from '@civ-clone/ui-client/game/GameFeed';
import { closeOpened } from '@civ-clone/ui-platform/lib/opened';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import nextTurnQueue from '@civ-clone/ui-client/lib/nextTurnQueue';
import { noticeText } from '@civ-clone/ui-client/lib/noticeText';
import {
  OfferDealContext,
  OfferDeals,
  offerDeals,
} from '@civ-clone/ui-client/lib/offerDeals';
import { noticeCategory } from '@civ-clone/ui-interface-modern/components/lib/noticeCategory';
import IntelligenceTable, {
  renderIntelligenceDetails,
} from '@civ-clone/ui-interface-modern/components/IntelligenceTable';
import IntelligenceReport, {
  renderIntelligenceRow,
} from '@civ-clone/ui-interface-classic/components/IntelligenceReport';

import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { registerOfferSaying } from '@civ-clone/ui-client/lib/offerSayings';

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
    process.stderr.write(`FAIL offers: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0)),
  sent: unknown[] = [],
  transport = {
    send: (_channel: string, data: unknown): void => {
      sent.push(data);
    },
  } as unknown as Transport,
  rowWith = (
    offers: OfferKinds | null,
    mayDeclareWar?: boolean
  ): IntelligenceRow => ({
    ...(mayDeclareWar === undefined ? {} : { mayDeclareWar }),
    civilization: 'Mongol',
    colors: null,
    leader: null,
    leaderTitle: null,
    treaty: 'war',
    attitude: null,
    theirEmbassy: false,
    talks: false,
    offers,
    firstMet: null,
    details: null,
  }),
  open = (): HTMLElement[] =>
    Array.from(
      document.querySelectorAll<HTMLElement>(
        'dialog.window:not(.ui-window-ghost)'
      )
    ),
  press = (label: string, within: HTMLElement): void =>
    Array.from(within.querySelectorAll<HTMLElement>('button'))
      .find(({ textContent }) => textContent?.trim() === label)!
      .click();

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  addFormatters(i18next);
  await import('./lib/strings');
  await import('../../translations/civ1-civilization/en');

  for (const look of ['classic', 'modern']) {
    applyInterface(look, null);

    let changed = 0;

    const shown = (
        offers: OfferKinds | null,
        mayDeclareWar?: boolean
      ): HTMLElement => {
        const row = rowWith(offers, mayDeclareWar),
          lines = offerLines(row, transport, () => changed++);

        return look === 'classic'
          ? renderIntelligenceRow(row, null, lines)
          : renderIntelligenceDetails(row, null, lines);
      },
      labels = (element: HTMLElement): (string | undefined)[] =>
        Array.from(element.querySelectorAll('button')).map(({ textContent }) =>
          textContent?.trim()
        );

    expect(
      `a computer player has nothing to offer (${look})`,
      labels(shown(null)),
      []
    );

    // War is declared on anybody, where the rules have it declared here, and never by one press alone.
    expect(
      `war comes after whatever else there is to do (${look})`,
      [
        labels(shown(null, true)),
        labels(shown({ may: ['PeaceTerm'], made: null, put: null }, true)),
      ],
      [['Declare war'], ['Offer peace', 'Declare war']]
    );

    for (const answer of ['Cancel', 'Declare war']) {
      press('Declare war', shown(null, true));
      await settle();

      const [asked] = open().slice(-1);

      expect(
        `and is asked about first (${look})`,
        [sent.length, asked.textContent?.includes('at war with the Mongols')],
        [0, true]
      );
      press(answer, asked);
      await settle();
    }

    expect(
      `then sent, and the report asked for again (${look})`,
      [sent.splice(0), changed],
      [[{ name: 'DeclareWar', civilization: 'Mongol' }], 1]
    );
    changed = 0;

    const fresh = shown({ may: ['PeaceTerm'], made: null, put: null });

    expect(`a person may be offered peace (${look})`, labels(fresh), [
      'Offer peace',
    ]);
    press('Offer peace', fresh);
    expect(
      `which is sent, and the report asked for again (${look})`,
      [sent.splice(0), changed],
      [[{ name: 'MakeOffer', civilization: 'Mongol', kind: 'PeaceTerm' }], 1]
    );

    // Asked first where it goes back on somebody else.
    for (const answer of ['Cancel', 'Send it']) {
      press(
        'Offer peace',
        shown({
          may: ['PeaceTerm'],
          breaks: { PeaceTerm: ['French'] },
          made: null,
          put: null,
        })
      );
      await settle();

      const [question] = open();

      expect(
        `an offer that breaks an agreement says so (${look})`,
        [
          question?.textContent?.includes(
            'it breaks our agreement with the French'
          ),
          sent.length,
        ],
        [true, 0]
      );
      press(answer, question!);
      await settle();
      expect(
        `and is sent only if they say so: ${answer} (${look})`,
        sent.splice(0).map(({ name }: any) => name),
        answer === 'Cancel' ? [] : ['MakeOffer']
      );
    }

    changed = 1;

    const made = shown({
      may: ['PeaceTerm'],
      made: { id: 'Offer-1', kinds: ['PeaceTerm'] },
      put: null,
    });

    expect(
      `one that stands is said, and may be withdrawn, not sent again (${look})`,
      [
        labels(made),
        made.textContent!.includes('We have offered the Mongols peace.'),
      ],
      [['Withdraw offer'], true]
    );
    press('Withdraw offer', made);
    expect(`withdrawn by its id (${look})`, sent.splice(0), [
      { name: 'WithdrawOffer', id: 'Offer-1' },
    ]);

    const put = shown({
      may: [],
      made: null,
      put: { id: 'Offer-2', kinds: ['PeaceTerm'] },
    });

    expect(
      `theirs is said, with a way to answer (${look})`,
      [labels(put), put.textContent!.includes('The Mongols offer us peace.')],
      [['Answer'], true]
    );
    press('Answer', put);
    await settle();
    press('Decline', open().pop()!);
    expect(`declined there (${look})`, sent.splice(0), [
      { name: 'AnswerOffer', id: 'Offer-2', accept: false },
    ]);

    // As the player's action opens it.
    const offer = {
      id: 'Offer-3',
      civilization: 'Mongol',
      kinds: ['PeaceTerm'],
    };
    let answered = 0;

    answerOffer(offer, transport, () => answered++);
    await settle();
    press('Later', open().pop()!);
    expect(
      `left for later, nothing is sent (${look})`,
      [sent.splice(0), answered, open().length],
      [[], 0, 0]
    );

    answerOffer(offer, transport, () => answered++);
    await settle();
    press('Accept', open().pop()!);
    expect(
      `accepted (${look})`,
      [sent.splice(0), answered, open().length],
      [[{ name: 'AnswerOffer', id: 'Offer-3', accept: true }], 1, 0]
    );
  }

  // Left open past the turn's end, its window goes, as the offer has lapsed (#2253).
  const received: { [channel: string]: () => void } = {};

  // The offers we have an action to answer, as the page's data has them.
  const answerable = [{ _: 'AnswerOffer', value: { id: 'Offer-8' } }];

  {
    new GameFeed({
      transport: {
        receive: (channel: string, handler: () => void) => {
          received[channel] = handler;

          return () => {};
        },
      },
      page: {
        forgetUnitActions: () => {},
        turnStarted: () => {},
        openMapAt: () => {},
      },
      waiting: { turnEnded: () => {}, turnStarted: () => {} },
      endTurn: { turnStarted: () => {} },
      render: { now: () => {}, schedule: () => {} },
      units: { turnStarted: () => {} },
      observing: true,
      state: {
        data: () => ({
          player: { actions: answerable, cities: [], units: [] },
        }),
        update: () => {},
      },
    } as unknown as GameFeedPorts).start();

    for (const look of ['classic', 'modern'] as const) {
      applyInterface(look, null);
      answerOffer(
        { id: 'Offer-7', civilization: 'Mongol', kinds: ['PeaceTerm'] },
        transport
      );
      await settle();

      const before = open().length;

      received.turnEnded!();
      await settle();
      expect(
        `left open past the end of the turn, it closes, and nothing is sent (${look})`,
        [before, open().length, sent.splice(0)],
        [1, 0, []]
      );
    }
  }

  // An Answer button there as the turn ends, which goes with it (#2344), does nothing if it's pressed (#2253).
  {
    applyInterface('classic', null);
    received.turnStarted!();

    const [line] = offerLines(
        rowWith({
          may: [],
          made: null,
          put: { id: 'Offer-8', kinds: ['PeaceTerm'] },
        }),
        transport,
        () => {}
      ),
      // How many windows pressing it opens.
      opens = async (): Promise<number> => {
        line!.does();
        await settle();

        const count = open().length;

        closeOfferWindows();
        await settle();

        return count;
      };

    const whileItStands = await opens();

    received.turnEnded!();

    const afterTheTurn = await opens();

    // The next turn, with the offer gone from our actions.
    answerable.splice(0);
    received.turnStarted!();

    expect(
      'Answer opens the offer while it stands, and nothing once the turn has ended, nor in the next',
      [whileItStands, afterTheTurn, await opens(), sent.splice(0)],
      [1, 0, 0, []]
    );
  }

  // What leaders have come with opens as the turn starts, one at a time, where the game has words for it. What another
  //  person offers waits to be looked at, and nothing opens for whoever's only watching.
  {
    const scope = new GameScope(),
      actions = [
        { id: 'Offer-20', kinds: ['PeaceTerm'] },
        { id: 'Offer-21', kinds: [], said: 'bread' },
        { id: 'Offer-22', kinds: [], said: 'salt' },
      ].map((value) => ({
        _: 'AnswerOffer',
        value: { ...value, civilization: 'Mongol' },
      })),
      heard: { [channel: string]: () => void } = {},
      feed = (observing: boolean): void => {
        new GameFeed({
          transport: {
            ...transport,
            receive: (channel: string, handler: () => void) => {
              heard[channel] = handler;

              return () => {};
            },
          },
          page: {
            forgetUnitActions: () => {},
            turnStarted: () => {},
            openMapAt: () => {},
            autosave: () => {},
          },
          waiting: { turnEnded: () => {}, turnStarted: () => {} },
          endTurn: { turnStarted: () => {} },
          render: { now: () => {}, schedule: () => {} },
          units: { turnStarted: () => {} },
          turn: () => 5,
          autosaveChoice: () => 'never',
          observing,
          state: {
            data: () => ({ player: { actions, cities: [], units: [] } }),
            update: () => {},
          },
        } as unknown as GameFeedPorts).start();
      },
      texts = (): (boolean | undefined)[][] =>
        open().map((window) =>
          ['bread', 'salt'].map((what) =>
            window.textContent?.includes(`They want ${what}`)
          )
        );

    registerOfferSaying(scope, 'test', ({ said }) => ({
      heading: 'A visit',
      title: `They want ${said}`,
      text: [`They want ${said}.`],
      accept: 'Give in',
      decline: 'Refuse',
    }));

    for (const look of ['classic', 'modern'] as const) {
      applyInterface(look, null);
      feed(true);
      heard.turnStarted!();
      await settle();
      expect(`a watcher is asked nothing (${look})`, texts(), []);

      feed(false);
      heard.turnStarted!();
      await settle();
      expect(`the first leader is heard (${look})`, texts(), [[true, false]]);
      // The connection went and came back, which says the turn's started again.
      heard.turnStarted!();
      await settle();
      expect(
        `it isn't opened twice, nor the next beside it (${look})`,
        [texts(), open()[0]!.querySelector('h3')?.textContent?.trim()],
        [[[true, false]], 'A visit']
      );
      press('Refuse', open().pop()!);
      await settle();
      expect(
        `then the next, once they've been answered (${look})`,
        [texts(), sent.splice(0)],
        [
          [[false, true]],
          [{ name: 'AnswerOffer', id: 'Offer-21', accept: false }],
        ]
      );
      press('Later', open().pop()!);
      await settle();
      expect(`and then nobody (${look})`, [texts(), sent.splice(0)], [[], []]);
      heard.turnStarted!();
      await settle();
      expect(`nor again for the connection's sake (${look})`, texts(), []);

      feed(false);
      heard.turnStarted!();
      await settle();
      press('Later', open().pop()!);
      await settle();
      // They may have been about to end the turn, or to do whatever else Enter does.
      open()
        .pop()!
        .dispatchEvent(
          new KeyboardEvent('keydown', {
            bubbles: true,
            cancelable: true,
            key: 'Enter',
          })
        );
      await settle();
      expect(
        `and an Enter meant for something else says neither yes nor no (${look})`,
        [texts(), sent.splice(0)],
        [[], []]
      );

      // The turn ended with one still open: the next isn't put to them after it.
      feed(false);
      heard.turnStarted!();
      await settle();
      heard.turnEnded!();
      await settle();
      expect(`nor any once the turn has ended (${look})`, texts(), []);
    }

    // Our turn again, for what follows.
    received.turnStarted!();
    expect(
      'the action that answers one is called by what they want',
      actionTitle(actions[1] as unknown as PlayerAction),
      'They want bread'
    );
    scope.dispose();
  }

  // The report itself, as one is sent: the button pressed goes, so the keyboard is put on what may be done now. The page
  //  here has no focus of its own to ask.
  const { focus } = HTMLElement.prototype;

  for (const [look, Report] of [
    ['classic', IntelligenceReport],
    ['modern', IntelligenceTable],
  ] as const) {
    applyInterface(look, null);

    const focused: (string | undefined)[] = [],
      none: OfferKinds = { may: [], made: null, put: null },
      others = ['Aztec', 'Mongol', 'Roman'].map((civilization) => ({
        ...rowWith({ ...none, may: ['PeaceTerm'] }),
        civilization,
      })),
      report = new Report({
        ...transport,
        request: async () =>
          others.map((row) =>
            sent.length > 0 && row.civilization === 'Mongol'
              ? {
                  ...row,
                  offers: { ...none, made: { id: 'o', kinds: ['PeaceTerm'] } },
                }
              : row
          ),
      } as unknown as Transport);

    await settle();

    if (look === 'modern') {
      (report as IntelligenceTable)
        .table()
        .element()
        .querySelectorAll<HTMLElement>('tbody tr')[1]!
        .click();
    }

    const buttons = Array.from(
      report
        .element()
        .querySelectorAll<HTMLElement>('button.offer, button.ui-report-offer')
    );

    HTMLElement.prototype.focus = function (this: HTMLElement): void {
      focused.push(this.textContent?.trim());
    };
    buttons[look === 'modern' ? 0 : 1]!.click();
    await settle();
    HTMLElement.prototype.focus = focus;
    expect(
      `the keyboard is left on what can be done now (${look})`,
      [sent.splice(0), focused],
      [
        [{ name: 'MakeOffer', civilization: 'Mongol', kind: 'PeaceTerm' }],
        ['Withdraw offer'],
      ]
    );
    report.close();
  }

  // Left open as the turn ends, what it could send goes, as nothing listens for it; it's back, as things are then, with
  //  the next turn (#2344).
  for (const [look, Report] of [
    ['classic', IntelligenceReport],
    ['modern', IntelligenceTable],
  ] as const) {
    applyInterface(look, null);

    let asked = 0;

    const put = { id: 'Offer-9', kinds: ['PeaceTerm'] },
      before = {
        ...rowWith({ may: ['PeaceTerm'], made: null, put }),
        talks: true,
      },
      after = {
        ...rowWith({ may: ['PeaceTerm'], made: null, put: null }),
        talks: true,
      },
      reportOf = (rows: IntelligenceRow[][]) =>
        new Report({
          ...transport,
          request: () => {
            asked++;

            return Promise.resolve(rows.length > 1 ? rows.shift() : rows[0]);
          },
        } as unknown as Transport),
      report = reportOf([[before], [after]]),
      // One with nothing to send isn't touched.
      quiet = reportOf([[rowWith(null)]]),
      buttons = (from: typeof report): (string | undefined)[] =>
        Array.from(
          from
            .element()
            .querySelectorAll(':scope > .body button:not(.btn-bare)')
        ).map(({ textContent }) => textContent?.trim());

    await settle();

    if (look === 'modern') {
      [report, quiet].forEach((shown) =>
        (shown as IntelligenceTable)
          .table()
          .element()
          .querySelector<HTMLElement>('tbody tr')!
          .click()
      );
    }

    const kept = quiet.element().querySelector('.body p, .ui-report-details'),
      inTurn = buttons(report);

    received.turnEnded!();

    const between = [buttons(report), asked];

    received.turnStarted!();
    await settle();

    expect(
      `an Intelligence Report left open: nothing to press between turns, and what can be done now in the next (${look})`,
      [
        inTurn,
        between,
        buttons(report),
        asked,
        quiet.element().contains(kept),
        sent.splice(0),
      ],
      [
        ['Send an emissary', 'Answer', 'Offer peace'],
        [[], 2],
        ['Send an emissary', 'Offer peace'],
        3,
        true,
        [],
      ]
    );

    // War declared from it goes with the turn too, where that's all there is to do.
    const warring = reportOf([[rowWith(null, true)]]),
      shown = (): (string | undefined)[] => {
        if (look === 'modern' && buttons(warring).length === 0) {
          (warring as IntelligenceTable)
            .table()
            .element()
            .querySelector<HTMLElement>('tbody tr')!
            .click();
        }

        return buttons(warring);
      };

    await settle();

    const inTurnToo = shown();

    received.turnEnded!();

    const betweenToo = buttons(warring);

    received.turnStarted!();
    await settle();
    expect(
      `nor is war declared between turns (${look})`,
      [inTurnToo, betweenToo, shown()],
      [['Declare war'], [], ['Declare war']]
    );
    warring.close();

    // And one opened between turns, which has nothing to do in it yet, has it once the turn starts.
    received.turnEnded!();

    const early = reportOf([[rowWith(null, false)], [rowWith(null, true)]]);

    await settle();

    if (look === 'modern') {
      (early as IntelligenceTable)
        .table()
        .element()
        .querySelector<HTMLElement>('tbody tr')!
        .click();
    }

    const earlyButtons = buttons(early);

    received.turnStarted!();
    await settle();
    expect(
      `a report opened between turns has war to declare once it’s the player’s (${look})`,
      [earlyButtons, buttons(early)],
      [[], ['Declare war']]
    );
    early.close();
    asked = 3;

    // One whose answer comes only after the turn has ended has none either; and one that's closed isn't asked about.
    const late = reportOf([[after]]);

    received.turnEnded!();
    await settle();

    if (look === 'modern') {
      (late as IntelligenceTable)
        .table()
        .element()
        .querySelector<HTMLElement>('tbody tr')!
        .click();
    }

    const lateButtons = buttons(late);

    [report, quiet, late].forEach((shown) => shown.close());
    received.turnStarted!();
    await settle();
    expect(
      `nor has one opened as the turn ended, and one closed asks nothing (${look})`,
      [lateButtons, asked],
      [[], 4]
    );
  }

  // The modern report asks again as the next turn starts whichever row's details are open, or none: any may be opened
  //  then, and mustn't bring back last turn's buttons.
  {
    applyInterface('modern', null);

    const rows = (put: { id: string; kinds: string[] } | null) => [
        {
          ...rowWith({ may: ['PeaceTerm'], made: null, put } as OfferKinds),
          talks: true,
        },
        { ...rowWith(null), civilization: 'Zulu' },
      ],
      answers = [rows({ id: 'Offer-10', kinds: ['PeaceTerm'] }), rows(null)];

    for (const open of [null, 1]) {
      let asked = 0;

      const report = new IntelligenceTable({
          ...transport,
          request: () => Promise.resolve(answers[Math.min(asked++, 1)]),
        } as unknown as Transport),
        press = (row: number): void =>
          report
            .table()
            .element()
            .querySelectorAll<HTMLElement>('tbody tr')
            [row]!.click();

      await settle();

      const order = Array.from(
          report.table().element().querySelectorAll('tbody tr')
        ).map(({ textContent }) => /Zulu/.test(textContent ?? '')),
        zulu = order.indexOf(true),
        other = order.indexOf(false);

      if (open !== null) {
        press(zulu);
      }

      received.turnEnded!();
      received.turnStarted!();
      await settle();
      press(other);

      expect(
        `the modern report, with ${
          open === null ? 'no row open' : 'one open that can send nothing'
        } as the turn ends, has none of last turn’s buttons for another opened in the next`,
        [
          asked,
          Array.from(
            report.element().querySelectorAll('.ui-report-details-area button')
          ).map(({ textContent }) => textContent?.trim()),
        ],
        [2, ['Send an emissary', 'Offer peace']]
      );
      report.close();
    }
  }

  const action = {
      _: 'AnswerOffer',
      id: 'AnswerOffer-1',
      value: { id: 'Offer-4', civilization: 'Mongol', kinds: ['PeaceTerm'] },
    } as unknown as PlayerAction,
    end = { _: 'EndTurn', id: 'e', value: null } as unknown as PlayerAction;

  expect(
    'an offer to us is in the Next Turn queue, and says what it is',
    [
      nextTurnQueue([action], [action, end], false).map(
        ({ id }) => id.split(':')[0]
      ),
      actionTitle(action),
    ],
    [['AnswerOffer'], 'The Mongols offer us peace']
  );
  expect(
    'it holds a turn that would end by itself',
    playerActions.get('AnswerOffer')?.holdsAutoEndTurn,
    'offered'
  );
  expect(
    'what becomes of one is news of diplomacy',
    noticeCategory('Offers.accepted'),
    'diplomacy'
  );
  // Nothing is named after it that it isn't.
  expect(
    'a kind the page has no words for is called by its name',
    actionTitle({
      ...action,
      value: { id: 'Offer-5', civilization: 'Mongol', kinds: ['OtherTerm'] },
    } as unknown as PlayerAction),
    'The Mongols offer us OtherTerm'
  );

  // A whole deal, put together and worded by a plugin.
  const notice = (deal?: unknown): string =>
      noticeText(
        {
          key: 'Offers.lapsed',
          data: {
            player: { civilization: { _: 'Mongol' } },
            kinds: ['GoldTerm', 'PeaceTerm'],
            ...(deal === undefined ? {} : { deal }),
          },
        } as never,
        'body',
        true
      ),
    withDeal = {
      id: 'Offer-6',
      civilization: 'Mongol',
      kinds: ['GoldTerm'],
      deal: { gold: 50 },
    },
    dealRow = (more: Partial<OfferKinds> = {}): IntelligenceRow =>
      rowWith({ may: [], made: null, put: null, deals: true, ...more }),
    labelsOf = (row: IntelligenceRow): string[] =>
      offerLines(row, transport, () => {}).map(({ label }) => label);

  expect('with no plugin, no deal is offered', labelsOf(dealRow()), []);
  expect(
    'nor has one words of its own',
    notice({ gold: 50 }),
    'Our offer of GoldTerm, peace to Mongolia has lapsed.'
  );

  const contexts: OfferDealContext[] = [],
    opened = { closed: 0 },
    deals: OfferDeals = {
      words: (deal) => `${(deal as { gold: number }).gold} gold & O'Brien`,
      open: (context) => {
        contexts.push(context);

        return { close: () => void opened.closed++, on: () => {} };
      },
    },
    unregister = offerDeals.register('fixture', deals);

  expect('a plugin can have one offered', labelsOf(dealRow()), [
    'Offer a deal…',
  ]);
  expect(
    'and one that stands withdrawn or changed, in its words',
    offerLines(dealRow({ made: withDeal }), transport, () => {}).map(
      ({ label, text }) => [label, text]
    ),
    [
      ['Withdraw offer', "We have offered the Mongols 50 gold & O'Brien."],
      ['Change this offer…', null],
    ]
  );
  expect(
    'a treaty can be offered alone in place of one with more on it, and not of itself',
    [['GoldTerm', 'PeaceTerm'], ['PeaceTerm']].map((kinds) =>
      labelsOf(
        rowWith({ may: ['PeaceTerm'], made: { id: 'o', kinds }, put: null })
      )
    ),
    [['Withdraw offer', 'Offer peace'], ['Withdraw offer']]
  );
  expect(
    'but not out of turn',
    labelsOf(rowWith({ may: [], made: null, put: null })),
    []
  );
  expect(
    'a notice has its words too',
    notice({ gold: 50 }),
    "Our offer of 50 gold & O'Brien to Mongolia has lapsed."
  );

  let changed = 0;

  offerLines(dealRow(), transport, () => changed++)[0].does();
  contexts[0].send({ gold: 5 });
  expect(
    'sent, it goes as an offer does, with nothing to refuse',
    [contexts[0].offer, contexts[0].civilization, sent.splice(0), changed],
    [
      null,
      'Mongol',
      [{ name: 'MakeOffer', civilization: 'Mongol', put: { gold: 5 } }],
      1,
    ]
  );

  let dealAnswered = 0;

  answerOffer(withDeal, transport, () => dealAnswered++);
  expect(
    'theirs opens in its window, rather than a message',
    [contexts[1].offer?.id, open().length, sent.length, dealAnswered],
    ['Offer-6', 0, 0, 0]
  );
  contexts[1].answer(true);
  contexts[1].send({ gold: 6 });
  expect(
    'accepted there, or refused with another in its place',
    [sent.splice(0), dealAnswered],
    [
      [
        { name: 'AnswerOffer', id: 'Offer-6', accept: true },
        {
          name: 'MakeOffer',
          civilization: 'Mongol',
          put: { gold: 6 },
          instead: 'Offer-6',
        },
      ],
      2,
    ]
  );
  closeOpened();
  expect('its windows go with the game', opened.closed, 2);

  answerOffer(withDeal, transport);

  const closedBefore = opened.closed;

  closeOfferWindows();
  expect(
    'and one left open as the turn ends goes then',
    opened.closed > closedBefore,
    true
  );

  let refusal = 0;

  for (const entry of [deals, { words: deals.words }, { open: deals.open }]) {
    try {
      offerDeals.register('another', entry as OfferDeals);
    } catch {
      refusal++;
    }
  }

  expect('one plugin has them, with a window and words', refusal, 3);
  unregister();

  const error = console.error,
    failing = offerDeals.register('failing', {
      words: () => {
        throw new Error('no words');
      },
      open: () => {
        throw new Error('no window');
      },
    });

  console.error = () => {};
  answerOffer(withDeal, transport);
  await settle();
  expect(
    'one that fails leaves an offer to be answered as any is',
    open().pop()!.textContent!.includes('The Mongols offer us GoldTerm.'),
    true
  );
  console.error = error;
  failing();

  finished = true;

  if (failures.length) {
    console.error(`FAIL offers\n  ${failures.join('\n  ')}`);
    process.exit(1);
  }

  console.log(`PASS offers (${checks} checks)`);
  process.exit(0);
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
