// Why the game takes no orders, and carrying it over to a new page (#2176), with no page: `GameWaiting` tells the state,
//  the page and the trade rates in that order at each change; updates the state as the turn ends and as the game is
//  handed back, and leaves it to the caller as a turn starts; carries the game over once at a time, and not while the
//  turn is ending or has ended; hands it back only where it was being carried over; and does neither once disposed.

import GameWaiting from '@civ-clone/ui-client/game/GameWaiting';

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
      `FAIL game-waiting: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

const setup = () => {
  const log: string[] = [],
    world = { endTurnPending: false, waiting: false };

  return {
    world,
    // What has been told since last asked.
    told: (): string[] => log.splice(0),
    waiting: new GameWaiting({
      state: {
        waiting: () => world.waiting,
        setWaiting: (waiting): void => {
          world.waiting = waiting;
          log.push(`state:${waiting}`);
        },
        update: (): void => {
          log.push('update');
        },
      },
      show: (cause): void => {
        log.push(`show:${cause}`);
      },
      tradeRates: (waiting, turnChanging): void => {
        log.push(`rates:${waiting},${turnChanging}`);
      },
      endTurnPending: () => world.endTurnPending,
      saveToCarryOver: (): void => {
        log.push('save');
      },
    }),
  };
};

const handedOver = [
    'state:true',
    'show:carrying-over',
    'rates:true,false',
    'save',
  ],
  handedBack = ['state:false', 'show:null', 'rates:false,false', 'update'];

// The turn changing hands.
{
  const { told, waiting } = setup();

  expect('nothing is told before anything happens', told(), []);

  waiting.turnEnded();
  expect(
    'the turn ending is told to the state, the page, then the trade rates, and the state is updated',
    told(),
    ['state:true', 'show:turn', 'rates:true,true', 'update']
  );

  waiting.turnStarted();
  expect(
    'a turn starting is told in the same order, the update left to the caller',
    told(),
    ['state:false', 'show:null', 'rates:false,true']
  );
}

// The game carried over, and handed back.
{
  const { told, waiting } = setup();

  waiting.carryOverFailed();
  expect("a game that wasn't being carried over isn't handed back", told(), []);

  expect('the game can be carried over', waiting.carryOver(), true);
  expect(
    'it waits, the trade rates keeping what they hold, before its save is asked for',
    told(),
    handedOver
  );

  expect('but once at a time', [waiting.carryOver(), told()], [false, []]);

  waiting.carryOverFailed();
  expect('handed back, it goes on as it was', told(), handedBack);

  waiting.carryOverFailed();
  expect('once', told(), []);

  expect('and can be tried again', waiting.carryOver(), true);
}

// When it can't be carried over.
{
  const { told, waiting, world } = setup();

  world.endTurnPending = true;
  expect(
    'not while an End Turn is on its way',
    [waiting.carryOver(), told()],
    [false, []]
  );
  world.endTurnPending = false;

  waiting.turnEnded();
  told();
  expect(
    'nor while the other civilizations move',
    [waiting.carryOver(), told()],
    [false, []]
  );

  waiting.carryOverFailed();
  expect("and a failure then doesn't end the wait for the turn", told(), []);

  waiting.turnStarted();
  told();
  expect('but again in the next turn', waiting.carryOver(), true);
}

// A turn starting while the game is still being carried over.
{
  const { told, waiting } = setup();

  waiting.carryOver();
  waiting.turnStarted();
  told();
  expect(
    'a turn starting meanwhile leaves the save on its way: no second is asked for',
    [waiting.carryOver(), told()],
    [false, []]
  );
}

// The game has gone.
{
  const { told, waiting } = setup();

  waiting.carryOver();
  told();
  waiting.dispose();
  waiting.carryOverFailed();
  expect('a game that has gone is not handed back', told(), []);

  const gone = setup();

  gone.waiting.dispose();
  expect(
    'nor carried over',
    [gone.waiting.carryOver(), gone.told()],
    [false, []]
  );
}

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL game-waiting (${failures.length} of ${checks} checks)\n${failures
      .map((failure) => `  - ${failure}`)
      .join('\n')}\n`
  );
  process.exitCode = 1;
} else {
  process.stdout.write(`PASS game-waiting (${checks} checks)\n`);
}
