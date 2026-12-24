// Whether the turn ends by itself after an update (#344): `shouldAutoEndTurn`,
// as `EndTurnFlow` calls it after each update. Checks each condition on its
// own: the `autoEndOfTurn` option, waiting for the other civilizations, End
// Turn being the one mandatory action, and the `autoEndOfTurnExceptions`
// option, less any the player has dismissed this turn (#416); and that the answer is a boolean whatever the option
// holds.

import shouldAutoEndTurn, {
  AutoEndTurnOptions,
} from '@civ-clone/ui-client/lib/autoEndTurn';
import { Player, PlayerAction } from '@civ-clone/ui-protocol/types';
import RaisedActions from '@civ-clone/ui-client/lib/raisedActions';
import playerActions from '@civ-clone/ui-client/lib/playerActions';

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
      `FAIL auto-end-turn: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

const action = (_: string): PlayerAction =>
    ({ _, id: _, value: null } as unknown as PlayerAction),
  player = (
    mandatory: string[],
    actions: string[] = mandatory
  ): Pick<Player, 'actions' | 'mandatoryActions'> => ({
    actions: actions.map(action),
    mandatoryActions: mandatory.map(action),
  }),
  // Like `GameOptionsRegistry#get`: the default when the option is not registered.
  optionsWith = (
    values: { [key: string]: any },
    asked: string[] = []
  ): AutoEndTurnOptions => ({
    get: (key: string, defaultValue: any = null): any => {
      asked.push(key);

      return key in values ? values[key] : defaultValue;
    },
  }),
  on = optionsWith({ autoEndOfTurn: true });

check(
  'ends the turn when End Turn is all that is left',
  !!shouldAutoEndTurn(player(['EndTurn'], ['EndTurn', 'Revolution']), on, false)
);
check('not while waiting', !shouldAutoEndTurn(player(['EndTurn']), on, true));
check(
  'not with the option off',
  !shouldAutoEndTurn(
    player(['EndTurn']),
    optionsWith({ autoEndOfTurn: false }),
    false
  )
);
check(
  'not with the option unset',
  !shouldAutoEndTurn(player(['EndTurn']), optionsWith({}), false)
);
check(
  'not with no mandatory action',
  !shouldAutoEndTurn(player([], ['EndTurn']), on, false)
);
check(
  'not with another mandatory action alongside End Turn',
  !shouldAutoEndTurn(player(['ChooseResearch', 'EndTurn']), on, false)
);
check(
  'not with two End Turns',
  !shouldAutoEndTurn(player(['EndTurn', 'EndTurn']), on, false)
);
check(
  'not when the one mandatory action is not End Turn',
  !shouldAutoEndTurn(player(['CityBuild']), on, false)
);
check(
  'not when an action is on the exceptions list',
  !shouldAutoEndTurn(
    player(['EndTurn'], ['EndTurn', 'ActiveUnit']),
    optionsWith({
      autoEndOfTurn: true,
      autoEndOfTurnExceptions: ['ActiveUnit'],
    }),
    false
  )
);
check(
  'ends the turn when no action is on the exceptions list',
  !!shouldAutoEndTurn(
    player(['EndTurn'], ['EndTurn', 'Revolution']),
    optionsWith({
      autoEndOfTurn: true,
      autoEndOfTurnExceptions: ['ActiveUnit'],
    }),
    false
  )
);
check(
  'the exceptions are checked against the actions, not the mandatory ones',
  !!shouldAutoEndTurn(
    player(['EndTurn'], ['Revolution']),
    optionsWith({
      autoEndOfTurn: true,
      autoEndOfTurnExceptions: ['EndTurn'],
    }),
    false
  )
);

// A yes or a no, whatever the option holds: `null` when it is unset, or a value other than `true`.
{
  const answers = [
    shouldAutoEndTurn(player(['EndTurn']), optionsWith({}), false),
    shouldAutoEndTurn(
      player(['EndTurn']),
      optionsWith({ autoEndOfTurn: 0 }),
      false
    ),
    shouldAutoEndTurn(
      player(['EndTurn']),
      optionsWith({ autoEndOfTurn: 'yes' }),
      false
    ),
    shouldAutoEndTurn(player(['EndTurn']), on, false),
  ];

  check(
    `the answer is always true or false (${answers.map((answer) =>
      JSON.stringify(answer)
    )})`,
    JSON.stringify(answers) === '[false,false,true,true]'
  );
}

// The exceptions are read first, whatever else decides it, as `Renderer`'s `updateState` did.
{
  const asked: string[] = [];

  shouldAutoEndTurn(player(['EndTurn']), optionsWith({}, asked), true);

  check(
    `the options read while waiting (${asked.join()})`,
    asked.join() === 'autoEndOfTurnExceptions'
  );
}

// Raised since the player last ended a turn, by an action whose placement has the turn wait for it (#2088): held back
//  while it's offered. Not by one kept from an earlier turn, or there as the game was loaded, nor by one whose placement
//  doesn't say so.
{
  playerActions.register('FixtureHolds', {
    panel: 'primary',
    queue: 45,
    holdsAutoEndTurn: true,
  });
  playerActions.register('FixtureDoesNotHold', { panel: 'primary', queue: 46 });

  const about = (_: string, id: string): PlayerAction =>
      ({ _, id: `${_}-${Math.random()}`, value: { id } } as any),
    raised = new RaisedActions(),
    ends = (
      turn: number,
      actions: PlayerAction[],
      waiting = false
    ): boolean => {
      raised.update(actions, turn, waiting);

      return shouldAutoEndTurn(
        {
          actions: [...actions, action('EndTurn')],
          mandatoryActions: [action('EndTurn')],
        },
        on,
        waiting,
        undefined,
        (offered) => raised.has(offered)
      );
    },
    kept = () => about('FixtureHolds', 'Warrior-1'),
    won = () => about('FixtureHolds', 'Warrior-2'),
    answers = [
      // The turn's start, then one raised, sent again, and taken.
      ends(1, [kept()]),
      ends(1, [kept(), won()]),
      ends(1, [kept(), won()]),
      ends(1, [kept()]),
      // The kept one taken, and raised again by another battle.
      ends(1, []),
      ends(1, [kept()]),
      ends(1, [about('FixtureDoesNotHold', 'Warrior-3')]),
      // Won and not taken: kept, in the next turn. Another won in a rival's turn holds it, once.
      ends(1, [won()]),
      ends(2, [won()]),
      ends(2, [won(), kept()], true),
      ends(3, [won(), kept()]),
      ends(4, [won(), kept()]),
      // Not sent while waiting, it's still the one kept.
      ends(4, [], true),
      ends(5, [won(), kept()]),
    ];

  check(
    `an action raised since the last turn ended holds the turn, until it's taken or the next turn (${answers.join()})`,
    answers.join() ===
      [
        true,
        false,
        false,
        true,
        true,
        false,
        true,
        false,
        true,
        false,
        false,
        true,
        false,
        true,
      ].join()
  );
}

// One action can stand for several, as its placement counts them: raised again by one more, not by one fewer.
{
  playerActions.register('FixtureCounted', {
    panel: 'primary',
    queue: 47,
    holdsAutoEndTurn: ({ value }) => (value as any).owed,
  });

  const raised = new RaisedActions(),
    ends = (turn: number, owed: number): boolean => {
      const counted = {
        _: 'FixtureCounted',
        id: 'FixtureCounted-1',
        value: { id: 'Warrior-1', owed },
      } as any;

      raised.update([counted], turn, false);

      return shouldAutoEndTurn(
        {
          actions: [counted, action('EndTurn')],
          mandatoryActions: [action('EndTurn')],
        },
        on,
        false,
        undefined,
        (offered) => raised.has(offered)
      );
    },
    answers = [
      // Two kept, one of them taken, then one more won: held until none is left, or the next turn.
      ends(1, 2),
      ends(1, 1),
      ends(1, 2),
      ends(1, 1),
      ends(2, 1),
      ends(2, 2),
    ];

  check(
    `an action that stands for more than it did is raised again (${answers.join()})`,
    answers.join() === [true, true, false, false, true, false].join()
  );
}

// A count of 0, or of nothing, stands for none: it doesn't hold the turn (#2107).
{
  const raised = new RaisedActions(),
    ends = (owed: unknown, turn: number): boolean => {
      const counted = {
        _: 'FixtureCounted',
        id: 'FixtureCounted-2',
        value: { id: 'Warrior-2', owed },
      } as any;

      raised.update([], turn, false);
      raised.update([counted], turn, false);

      return shouldAutoEndTurn(
        {
          actions: [counted, action('EndTurn')],
          mandatoryActions: [action('EndTurn')],
        },
        on,
        false,
        undefined,
        (offered) => raised.has(offered)
      );
    },
    answers = [ends(0, 1), ends(undefined, 2), ends(1, 3)];

  check(
    `an action that stands for none doesn't hold the turn (${answers.join()})`,
    answers.join() === [true, true, false].join()
  );
}

// One that never outlasts the turn holds it however it came: another person's offer waiting in a loaded game (#2259).
{
  const raised = new RaisedActions(),
    offer = {
      _: 'AnswerOffer',
      id: 'AnswerOffer-1',
      value: { id: 'o' },
    } as any,
    ends = (actions: PlayerAction[]): boolean => {
      raised.update(actions, 1, false);

      return shouldAutoEndTurn(
        {
          actions: [...actions, action('EndTurn')],
          mandatoryActions: [action('EndTurn')],
        },
        optionsWith({ autoEndOfTurn: true }),
        false,
        undefined,
        (offered) => raised.has(offered)
      );
    },
    answers = [ends([offer]), ends([])];

  check(
    `an offer a loaded game had holds the turn until it's answered (${answers.join()})`,
    answers.join() === [false, true].join()
  );
}

// Dismissed for the turn (#416): an exception the player has dismissed no longer holds it back; one still there does.
{
  const exceptions = optionsWith({
      autoEndOfTurn: true,
      autoEndOfTurnExceptions: ['CivilDisorder'],
    }),
    disorder = player(['EndTurn'], ['EndTurn', 'CivilDisorder']);

  check(
    'held back by an exception',
    !shouldAutoEndTurn(disorder, exceptions, false)
  );
  check(
    'but not once it is dismissed',
    !!shouldAutoEndTurn(
      disorder,
      exceptions,
      false,
      (action) => action._ === 'CivilDisorder'
    )
  );
  check(
    'and still by one that is not',
    !shouldAutoEndTurn(
      player(['EndTurn'], ['EndTurn', 'CivilDisorder', 'CivilDisorder']),
      exceptions,
      false,
      (() => {
        let first = true;

        return () => {
          const dismissed = first;

          first = false;

          return dismissed;
        };
      })()
    )
  );
}

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL auto-end-turn (${failures.length} of ${checks} checks)\n  ${failures
      .slice(0, 20)
      .join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS auto-end-turn (${checks} checks)\n`);
