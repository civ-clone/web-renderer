// The turn's events and what lasts until them, with no page (#2179). Ending a turn says so before and after it's sent,
//  and a listener that fails doesn't stop it; the notices go as the player ends their turn, and not at auto end of turn;
//  and the notifications are shown one at a time, each once there's room for it.

import NotificationQueue, {
  Notification,
} from '@civ-clone/ui-client/game/NotificationQueue';
import endTurn, {
  beforeEndTurn,
  onBeforeEndTurn,
  onEndTurn,
} from '@civ-clone/ui-client/lib/endTurn';
import Notices from '@civ-clone/ui-client/game/Notices';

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
      `FAIL turn-notices: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

expect('there is no page', typeof document, 'undefined');

const log: string[] = [],
  told = (): string[] => log.splice(0),
  transport = {
    send: ((channel: string, { name }: { name: string }) =>
      log.push(`${channel}:${name}`)) as any,
  };

// The turn's events.
{
  const stop = [
    onBeforeEndTurn(() => void log.push('before')),
    onEndTurn(() => void log.push('ended')),
  ];

  endTurn(transport);
  expect('ending the turn says so on both sides of it', told(), [
    'before',
    'action:EndTurn',
    'ended',
  ]);

  beforeEndTurn();
  expect('one sent automatically only says it is coming', told(), ['before']);

  // A listener that fails, one that stops the next, and one that begins another.
  const { error } = console;
  let stopLast = (): void => {};

  console.error = (problem: Error): void => void log.push(problem.message);
  stop.push(
    onBeforeEndTurn(() => {
      throw new Error('failed');
    }),
    onBeforeEndTurn(() => {
      stopLast();
      stop.push(onBeforeEndTurn(() => void log.push('begun')));
    })
  );
  stopLast = onBeforeEndTurn(() => void log.push('last'));
  endTurn(transport);
  console.error = error;
  expect(
    'a listener that fails stops nothing, and one stopped or begun meanwhile is not told',
    told(),
    ['before', 'failed', 'action:EndTurn', 'ended']
  );

  stop.forEach((end) => end());
  endTurn(transport);
  expect('once stopped, none is told', told(), ['action:EndTurn']);
}

// The notices.
{
  const data = { player: { cities: [], units: [] } } as any,
    notices = new Notices(),
    shown = (): string[] =>
      notices.actions(data).map(({ value }) => value.notification.key),
    add = (key: string): void => notices.add({ key, data: {} });

  add('one');
  add('two');
  notices.actions(data)[0]!.value.dismiss();
  expect('a notice dismissed goes', shown(), ['two']);
  beforeEndTurn();
  expect('the rest stay when the turn ends by itself', shown(), ['two']);
  endTurn(transport);
  expect('and go when the player ends it', shown(), []);
  add('three');
  expect('one that comes after is there for the next', shown(), ['three']);
  notices.dispose();
  add('four');
  endTurn(transport);
  expect('once the game has gone it no longer listens', shown(), ['four']);
  told();
}

// The notifications, with the time they ask again in moved on by hand.
{
  const real = { clearInterval, setInterval };
  let ask: (() => void) | null = null;

  (globalThis as any).setInterval = (callback: () => void): number => {
    ask = callback;

    return 1;
  };
  (globalThis as any).clearInterval = (): void => {
    ask = null;
  };

  const busyFor = new Set<string>(),
    closing: (() => void)[] = [],
    queue = new NotificationQueue<Notification>({
      busy: ({ key }) => closing.length > 0 || busyFor.has(key),
      show: ({ key }, closed): void => {
        log.push(key);
        closing.push(closed);
      },
    }),
    receive = (...keys: string[]): void =>
      keys.forEach((key) => queue.receive({ key, data: {} })),
    close = (): void => closing.shift()!();

  queue.onShown(({ key }) => void log.push(`heard ${key}`));
  receive('one', 'two', 'three');
  expect('the first is shown at once, the rest wait', told(), [
    'one',
    'heard one',
  ]);
  ask!();
  expect('for as long as it is open', told(), []);
  close();
  expect('closing it brings the next', told(), ['two', 'heard two']);

  busyFor.add('three');
  close();
  expect('which waits for something else in its way', told(), []);
  ask!();
  expect('still there', told(), []);
  busyFor.clear();
  ask!();
  expect('and is shown once it has gone', told(), ['three', 'heard three']);
  close();
  expect('with none left, it stops asking', ask, null);
  receive('four');
  expect(
    'and starts again for another',
    [told(), ask !== null],
    [['four', 'heard four'], true]
  );

  receive('five', 'six');
  queue.discard(({ key }) => key === 'five');
  close();
  expect('one discarded is passed over', told(), ['six', 'heard six']);

  receive('seven');
  expect('while one waits, it goes on asking', ask !== null, true);
  queue.dispose();
  expect('once the game has gone, it stops', ask, null);
  close();
  expect('and none is shown', told(), []);
  receive('eight');
  expect('nor heard, were one to come', told(), ['eight']);

  Object.assign(globalThis, real);
}

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL turn-notices (${failures.length} of ${checks} checks)\n${failures
      .map((failure) => `  - ${failure}`)
      .join('\n')}\n`
  );
  process.exitCode = 1;
} else {
  process.stdout.write(`PASS turn-notices (${checks} checks)\n`);
}
