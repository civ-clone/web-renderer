// When the trade rates can be sent (#2177), with no window: they hold the turn while they're edited or unanswered
//  (#1058); wait out End Turn's answer, and are sent if it's refused and dropped if it isn't (#1169); are kept over a
//  hand-over that comes back; are taken over by the next editor rather than sent behind it; and go with the game.

import TradeRatesGate, {
  Rates,
  TradeRatesEditor,
} from '@civ-clone/ui-client/game/TradeRatesGate';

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
      `${description}: expected ${JSON.stringify(
        expected
      )}, got ${JSON.stringify(actual)}`
    );
  }
};

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL trade-rates-gate: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

const low: Rates = [['Tax', 10]],
  high: Rates = [['Tax', 70]];

const setup = () => {
  const log: string[] = [],
    gate = new TradeRatesGate((): void => void log.push('released')),
    // As an editor sends: only when it can, and counted.
    send = (rates: Rates): void => {
      if (gate.status() === 'ready') {
        gate.sent(rates);
        log.push(`send:${rates[0]![1]}`);
      } else {
        log.push('not sent');
      }
    },
    edit = (name = 'editor') => {
      let shown = true;
      const editor: TradeRatesEditor = {
        shown: () => shown,
        statusChanged: () => void log.push(`${name}:${gate.status()}`),
        resume: () => void log.push(`${name}:resume`),
        turnEnded: () => void log.push(`${name}:turnEnded`),
      };

      gate.open(editor);

      return {
        editor,
        close: (rates: Rates | null): void => {
          shown = false;
          gate.closed(editor, rates, send);
        },
        remove: (): void => {
          shown = false;
        },
      };
    };

  return { edit, gate, send, told: (): string[] => log.splice(0) };
};

const main = async (): Promise<void> => {
  // Holding the turn.
  {
    const { edit, gate, send, told } = setup();

    expect(
      'with no editor and nothing sent, the rates are settled',
      [gate.status(), gate.editing(), gate.settling(), gate.inFlight()],
      ['ready', false, false, null]
    );

    const { close } = edit();

    expect(
      'being edited, they are not',
      [gate.editing(), gate.settling()],
      [true, true]
    );

    send(low);
    send(high);
    told();
    expect('the rates last sent are in flight', gate.inFlight(), high);

    close(null);
    expect(
      'closed, they are not settled until the last of those sent is answered',
      [
        gate.editing(),
        gate.settling(),
        gate.answered(),
        gate.settling(),
        gate.answered(),
        gate.settling(),
        gate.inFlight(),
      ],
      [false, true, false, true, true, false, null]
    );
    expect('an answer too many is nothing outstanding', gate.answered(), true);
    expect('the close is told once what closed it is done', told(), []);
    await Promise.resolve();
    expect('and only once', told(), ['released']);
  }

  // Closed while nothing is in the way, and an editor that's gone without closing.
  {
    const { edit, gate, told } = setup();

    edit().close(high);
    expect('rates left as it closes are sent at once', told(), ['send:70']);
    await Promise.resolve();
    told();
    gate.answered();

    const { editor, remove } = edit();

    remove();
    expect('one taken off the page holds nothing', gate.settling(), false);
    gate.abandoned(editor);
    gate.endingTurn(true);
    await Promise.resolve();
    expect('and once let go of, is told nothing', told(), []);
  }

  // An older editor closing after a newer one has opened.
  {
    const { edit, gate, told } = setup(),
      first = edit('first');

    edit('second');
    first.close(null);
    gate.endingTurn(true);
    expect(
      'an older editor closing leaves the newer one in place',
      [gate.editing(), told()],
      [true, ['second:ending-turn']]
    );

    const third = edit('third');

    edit('fourth');
    third.close(high);
    gate.endingTurn(false);
    expect(
      'and its rates are neither sent nor held, as they would undo the newer one’s',
      [told(), gate.takeHeld()],
      [['fourth:ready', 'fourth:resume'], null]
    );

    const fifth = edit('fifth');

    edit('sixth');
    fifth.close(high);
    expect('nor sent at once with nothing in the way', told(), []);
  }

  // End Turn and a hand-over, both in the way at once: whichever goes first, it waits for the other.
  {
    const { edit, gate, told } = setup(),
      { close } = edit('first');

    gate.setWaiting(true, false);
    close(high);
    edit('second');
    gate.endingTurn(true);
    told();
    gate.setWaiting(false, false);
    expect('handed back behind an End Turn, nothing is sent yet', told(), [
      'second:ending-turn',
    ]);
    gate.endingTurn(false);
    expect('until it is refused', told(), [
      'second:ready',
      'send:70',
      'second:resume',
    ]);

    gate.endingTurn(true);
    gate.setWaiting(true, false);
    told();
    gate.endingTurn(false);
    expect('End Turn refused during a hand-over, nothing goes on yet', told(), [
      'second:waiting',
    ]);
    gate.setWaiting(false, false);
    expect('until it is handed back', told(), [
      'second:ready',
      'second:resume',
    ]);
  }

  // End Turn refused.
  {
    const { edit, gate, told } = setup(),
      { close } = edit();

    gate.endingTurn(true);
    expect('End Turn on its way is told', told(), ['editor:ending-turn']);
    close(high);
    expect('rates left then are held', told(), []);
    gate.endingTurn(false);
    expect('and sent if it is refused', told(), ['send:70']);
    gate.endingTurn(false);
    expect('once', told(), []);

    edit();
    gate.endingTurn(true);
    told();
    gate.endingTurn(false);
    expect('an editor still open goes on', told(), [
      'editor:ready',
      'editor:resume',
    ]);
  }

  // End Turn accepted.
  {
    const { edit, gate, send, told } = setup();

    send(low);
    edit().close(null);
    gate.endingTurn(true);
    edit().close(high);
    edit();
    told();
    gate.setWaiting(true, true);
    expect(
      'the turn ending closes an editor, with nothing outstanding',
      [told(), gate.status(), gate.inFlight(), gate.takeHeld()],
      [['editor:waiting', 'editor:turnEnded'], 'waiting', null, null]
    );
    send(high);
    expect('nothing is sent while the game waits', told(), ['not sent']);
    gate.setWaiting(false, true);
    expect(
      'and the next turn starts afresh, what was held dropped',
      [told(), gate.status()],
      [['editor:ready', 'editor:resume'], 'ready']
    );
  }

  // A UI that leaves it all to the gate: its `send` doesn't ask, and its editor closes as the turn ends, as it's told.
  {
    const sent: number[] = [],
      gate = new TradeRatesGate(),
      send = (rates: Rates): void => {
        gate.sent(rates);
        sent.push(rates[0]![1]);
      },
      open = (): TradeRatesEditor => {
        const editor: TradeRatesEditor = {
          shown: () => true,
          statusChanged: () => {},
          resume: () => {},
          turnEnded: () => gate.closed(editor, high, send),
        };

        gate.open(editor);

        return editor;
      };

    open();
    gate.endingTurn(true);
    gate.setWaiting(true, true);
    expect(
      'rates kept as the turn ends are not sent after it',
      [sent, gate.settling()],
      [[], false]
    );

    gate.closed(open(), low, send);
    gate.setWaiting(false, true);
    expect(
      'nor those left while the others move, then or at the next turn',
      [sent, gate.settling()],
      [[], false]
    );

    const last = open();

    gate.dispose();
    gate.closed(last, high, send);
    expect('nor those left once the game has gone', sent, []);
  }

  // Carried over to a new page, and handed back.
  {
    const { edit, gate, send, told } = setup(),
      { close } = edit();

    send(low);
    told();
    gate.setWaiting(true, false);
    expect(
      'a hand-over leaves the editor open, and what was sent unanswered',
      [told(), gate.inFlight()],
      [['editor:waiting'], low]
    );
    close(high);
    gate.setWaiting(false, false);
    expect('rates left during it are sent once handed back', told(), [
      'send:70',
    ]);
  }

  // Taken over by the next editor.
  {
    const { edit, gate, told } = setup();

    gate.endingTurn(true);
    edit().close(high);
    expect('the next editor starts from the rates held', gate.takeHeld(), high);
    expect('which are then its own to send', gate.takeHeld(), null);
    gate.endingTurn(false);
    expect('not sent behind it', told(), []);
  }

  // The game has gone.
  {
    const { edit, gate, send, told } = setup(),
      { close } = edit();

    gate.endingTurn(true);
    told();
    gate.dispose();
    close(high);
    gate.endingTurn(false);
    gate.setWaiting(false, true);
    send(high);
    await Promise.resolve();
    expect(
      'once the game has gone nothing is sent or told',
      [told(), gate.settling()],
      [['not sent'], false]
    );
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL trade-rates-gate (${
        failures.length
      } of ${checks} checks)\n${failures
        .map((failure) => `  - ${failure}`)
        .join('\n')}\n`
    );
    process.exitCode = 1;
  } else {
    process.stdout.write(`PASS trade-rates-gate (${checks} checks)\n`);
  }
};

main();
