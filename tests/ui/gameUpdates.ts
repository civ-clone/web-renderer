// What follows each update of the game's data (#2176), with no page: `GameUpdates` runs once as it starts and then after
//  every update, telling each of the game's parts and the page in order; gives each the data, the turn and whether the
//  game is waiting as they are then, and the page the unit made active by that update; rolls a watched game's turn once,
//  as it changes, and never a played one's; and stops.

import GameUpdates, {
  GameUpdatesPorts,
} from '@civ-clone/ui-client/game/GameUpdates';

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
      `FAIL game-updates: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

const setup = ({ observing = false }: { observing?: boolean } = {}) => {
  const log: string[] = [],
    world = { actions: ['A'], active: 'none', turn: 3, waiting: false };
  let listener: (() => void) | null = null;

  const ports = {
      state: {
        data: () => ({ player: { actions: [...world.actions] } }),
        onUpdated: (added: () => void) => {
          listener = added;

          return (): void => {
            listener = null;
          };
        },
        update: (): void => listener?.(),
        waiting: () => world.waiting,
      },
      units: {
        active: () => world.active,
        drain: (): void => {
          log.push('drain');
        },
        next: (actions: string[], waiting: boolean): void => {
          log.push(`next:${actions},${waiting}`);
          world.active = `for ${actions}`;
        },
      },
      raisedActions: {
        update: (actions: string[], turn: number, waiting: boolean): void => {
          log.push(`raised:${actions},${turn},${waiting}`);
        },
      },
      endTurn: {
        check: (): void => {
          log.push('endTurn');
        },
      },
      render: {
        schedule: (): void => {
          log.push('render');
        },
      },
      page: {
        watchedTurn: (): void => {
          log.push('watchedTurn');
        },
        takeUpTiles: (): void => {
          log.push('tiles');
        },
        updated: (
          { actions }: { actions: string[] },
          active: string,
          turn: number
        ): void => {
          log.push(`updated:${actions},${active},${turn}`);
        },
      },
      turn: () => world.turn,
      observing,
    } as unknown as GameUpdatesPorts,
    updates = new GameUpdates(ports);

  return {
    world,
    start: () => updates.start(),
    told: (): string[] => log.splice(0),
    // Updates the data, and says what that told.
    update: (): string[] => {
      listener?.();

      return log.splice(0);
    },
  };
};

// Played.
{
  const { start, told, update, world } = setup();

  expect('nothing is told before it starts', told(), []);

  const stop = start();

  expect(
    'as it starts, everything is told of the data as it is, in order',
    told(),
    [
      'tiles',
      'next:A,false',
      'raised:A,3,false',
      'render',
      'updated:A,for A,3',
      'drain',
      'endTurn',
    ]
  );

  world.actions = ['B', 'C'];
  world.turn = 4;
  world.waiting = true;
  expect('each update tells them again, of what has changed since', update(), [
    'tiles',
    'next:B,C,true',
    'raised:B,C,4,true',
    'render',
    'updated:B,C,for B,C,4',
    'drain',
    'endTurn',
  ]);

  stop();
  expect('stopped, it follows no more', update(), []);
}

// Watched.
{
  const { start, told, update, world } = setup({ observing: true }),
    rolled = (messages: string[]): number[] =>
      messages.flatMap((message, index) =>
        message === 'watchedTurn' ? [index] : []
      );

  start();
  expect("a watched game's turn doesn't roll as it starts", rolled(told()), []);
  expect('nor while the turn is the same', rolled(update()), []);

  world.turn = 4;
  expect(
    'it does as the turn changes, before all the rest, which still follows',
    update(),
    [
      'watchedTurn',
      'tiles',
      'next:A,false',
      'raised:A,4,false',
      'render',
      'updated:A,for A,4',
      'drain',
      'endTurn',
    ]
  );
  expect('once', rolled(update()), []);
}

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL game-updates (${failures.length} of ${checks} checks)\n${failures
      .map((failure) => `  - ${failure}`)
      .join('\n')}\n`
  );
  process.exitCode = 1;
} else {
  process.stdout.write(`PASS game-updates (${checks} checks)\n`);
}
