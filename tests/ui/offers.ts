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
import { answerOffer, offerLines } from '@civ-clone/ui-client/lib/offers';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import nextTurnQueue from '@civ-clone/ui-client/lib/nextTurnQueue';
import { noticeCategory } from '@civ-clone/ui-interface-modern/components/lib/noticeCategory';
import IntelligenceTable, {
  renderIntelligenceDetails,
} from '@civ-clone/ui-interface-modern/components/IntelligenceTable';
import IntelligenceReport, {
  renderIntelligenceRow,
} from '@civ-clone/ui-interface-classic/components/IntelligenceReport';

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
  rowWith = (offers: OfferKinds | null): IntelligenceRow => ({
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

    const shown = (offers: OfferKinds | null): HTMLElement => {
        const row = rowWith(offers),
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
    true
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
