// Whether the turn is ended for the player (#2176), with no page: `EndTurnFlow` sends End Turn once when there's
//  nothing left to do, and not again until the worker answers it (#151) or a new turn is handed over; notes an End Turn
//  sent by hand the same way; holds the turn while the trade rates settle, and looks again once their last answer is in
//  (#1058); tells the trade rates when End Turn is on its way and when a refusal means it isn't (#1169); reads the
//  player's dismissals by the turn (#416); and sends nothing once disposed.

import EndTurnFlow, {
  EndTurnFlowPorts,
} from '@civ-clone/ui-client/game/EndTurnFlow';
import { Player, PlayerAction } from '@civ-clone/ui-protocol/types';

const failures: string[] = [];
let checks = 0,
  finished = false;

const check = (description: string, passed: boolean): void => {
  checks++;

  if (!passed) {
    failures.push(description);
  }
};

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL end-turn-flow: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

const action = (_: string): PlayerAction =>
    ({ _, id: _, value: null } as unknown as PlayerAction),
  onlyEndTurn = (): Pick<Player, 'actions' | 'mandatoryActions'> => ({
    actions: [action('EndTurn')],
    mandatoryActions: [action('EndTurn')],
  });

type World = {
  dismissedAsked: number[];
  endingTurn: boolean[];
  // What was told, in order: `send`, and `ending:<value>`.
  order: string[];
  flow: EndTurnFlow;
  sent: () => number;
  state: {
    actions: Pick<Player, 'actions' | 'mandatoryActions'>;
    autoEndOfTurn: boolean;
    settling: boolean;
    unanswered: number;
    waiting: boolean;
  };
};

const setup = (
  overrides: Partial<EndTurnFlowPorts> = {},
  handedOver: boolean = true
): World => {
  const dismissedAsked: number[] = [],
    endingTurn: boolean[] = [],
    state: World['state'] = {
      actions: onlyEndTurn(),
      autoEndOfTurn: true,
      settling: false,
      unanswered: 0,
      waiting: false,
    };
  const order: string[] = [];
  let sent = 0;

  const flow = new EndTurnFlow({
    player: () => state.actions,
    turn: () => 7,
    waiting: () => state.waiting,
    options: {
      get: (key: string, defaultValue: any = null): any =>
        key === 'autoEndOfTurn'
          ? state.autoEndOfTurn
          : key === 'autoEndOfTurnExceptions'
          ? ['CityBuild']
          : defaultValue,
    },
    dismissed: (_action, turn) => {
      dismissedAsked.push(turn);

      return true;
    },
    raised: () => false,
    tradeRates: {
      settling: () => state.settling || state.unanswered > 0,
      answered: () => {
        state.unanswered = Math.max(0, state.unanswered - 1);

        return state.unanswered === 0;
      },
      endingTurn: (ending) => {
        endingTurn.push(ending);
        order.push(`ending:${ending}`);
      },
    },
    sendEndTurn: () => {
      sent++;
      order.push('send');
    },
    ...overrides,
  });

  if (handedOver) {
    flow.turnStarted();
  }

  return { dismissedAsked, endingTurn, flow, order, sent: () => sent, state };
};

// Not before a turn is handed over: a loaded game can arrive while another player's goes on.
{
  const { flow, sent } = setup({}, false);

  flow.check();

  check(
    'a turn not yet handed over is not ended (#2266)',
    sent() === 0 && !flow.pending()
  );

  flow.turnStarted();
  flow.check();

  check('and is once it has been', sent() === 1);
}

// A game whose turns only the player ends, as a campaign's chapter: nothing left to do or not.
{
  let byHand = true;

  const { flow, sent } = setup({ byHand: () => byHand });

  flow.check();

  check(
    'a turn that only the player ends is not ended for them',
    sent() === 0 && !flow.pending()
  );

  byHand = false;
  flow.check();

  check('and is where the game leaves it to the option', sent() === 1);
}

// Sent once, until answered.
{
  const { endingTurn, flow, order, sent } = setup();

  flow.check();

  check('ends the turn when nothing is left', sent() === 1);
  check(
    'End Turn is sent before the trade rates are told it is on its way',
    order.join() === 'send,ending:true'
  );
  check('End Turn is then on its way', flow.pending());
  check('the trade rates are told', endingTurn.join() === 'true');

  flow.check();

  check('not sent again before its answer (#151)', sent() === 1);

  flow.answered({ name: 'EndTurn', turnEnded: true });

  check('answered, it is no longer on its way', !flow.pending());
  check(
    'an accepted End Turn leaves the trade rates to drop theirs with the turn',
    endingTurn.join() === 'true'
  );
}

// Refused: the trade rates send what they held, and End Turn may go again.
{
  const { endingTurn, flow, sent } = setup();

  flow.check();
  flow.answered({ name: 'EndTurn' });

  check(
    'a refused End Turn tells the trade rates',
    endingTurn.join() === 'true,false'
  );

  flow.check();

  check('and End Turn may be sent again', sent() === 2);
}

// A new turn clears an End Turn never answered.
{
  const { flow, sent } = setup();

  flow.check();
  flow.turnStarted();

  check('a new turn clears End Turn on its way', !flow.pending());

  flow.check();

  check('so the next turn can be ended', sent() === 2);
}

// Sent by hand: noted, and auto end of turn doesn't send another.
{
  const { endingTurn, flow, sent } = setup();

  flow.sentByHand();

  check('an End Turn sent by hand is on its way', flow.pending());
  check(
    'the trade rates are told of one sent by hand',
    endingTurn.join() === 'true'
  );

  flow.check();

  check('auto end of turn sends no second one', sent() === 0);
}

// What holds the turn.
{
  const { flow, sent, state } = setup();

  state.waiting = true;
  flow.check();
  state.waiting = false;
  state.autoEndOfTurn = false;
  flow.check();
  state.autoEndOfTurn = true;
  state.actions = {
    actions: [action('EndTurn'), action('CityBuild')],
    mandatoryActions: [action('EndTurn'), action('CityBuild')],
  };
  flow.check();

  check(
    'nothing is sent while waiting, with the option off, or with more to do',
    sent() === 0
  );
}

// An exception the player has dismissed: asked by the turn the data is on.
{
  const { dismissedAsked, flow, sent, state } = setup();

  state.actions = {
    actions: [action('EndTurn'), action('CityBuild')],
    mandatoryActions: [action('EndTurn')],
  };
  flow.check();

  check('a dismissed exception holds nothing (#416)', sent() === 1);
  check('dismissals are read for the turn', dismissedAsked.join() === '7');
}

// The trade rates settling hold the turn, and their last answer looks again (#1058).
{
  const { flow, sent, state } = setup();

  state.unanswered = 2;
  flow.check();

  check('not while the trade rates are settling', sent() === 0);

  flow.answered({ name: 'AdjustTradeRates' });

  check('not while an answer is still to come', sent() === 0);

  flow.answered({ name: 'AdjustTradeRates' });

  check('the last answer ends the turn', sent() === 1);
}

// Another action's answer doesn't count as the trade rates'.
{
  const { flow, sent, state } = setup();

  state.unanswered = 1;
  flow.answered({ name: 'Move', id: 'unit-1' });

  check(
    "another action's answer doesn't count",
    state.unanswered === 1 && sent() === 0
  );
}

// The window still open holds the turn even once its answers are in.
{
  const { flow, sent, state } = setup();

  state.settling = true;
  state.unanswered = 1;
  flow.answered({ name: 'AdjustTradeRates' });

  check('an open window still holds the turn', sent() === 0);
}

// Disposed: nothing more is sent.
{
  const { flow, sent } = setup();

  flow.dispose();
  flow.check();

  check('nothing is sent once disposed', sent() === 0);
}

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL end-turn-flow (${failures.length} of ${checks} checks)\n  ${failures
      .slice(0, 20)
      .join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS end-turn-flow (${checks} checks)\n`);
