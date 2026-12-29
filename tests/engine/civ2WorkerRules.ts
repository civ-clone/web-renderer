// Civ2's worker rules dispatch Civ2's revolution (M2a, #1008): with civ2-government's rules loaded and
//  `@civ-clone/ui-rules-civ1` never imported, the client's own `handleAction` finds the player's Revolution and Choose
//  Government actions and acts on them through rules-civ2's handlers. A Revolution puts the player into Anarchy,
//  pending under civ2-government's key and none of Civ1's. Choose Government is offered only on civ2's schedule (the
//  next turn that is a multiple of 4, civ2-government's `AnarchyDuration`), and choosing then ends the Anarchy.
//  `clientHandleAction.ts` checks the handler table with Civ1's rules; this is Civ2's.

// civ2-government registers its governments, availability, Anarchy duration and player actions on the shared
//  registries as it is imported, as the civ2 set loads it.
import '@civ-clone/civ2-government';
import {
  REVOLUTION,
  pendingRevolution,
  turnsUntilChoice,
} from '@civ-clone/civ2-government/lib/revolution';
import civ2Rules from '@civ-clone/ui-rules-civ2';
import {
  handleChooseGovernment,
  handleRevolution,
} from '@civ-clone/ui-rules-civ2/actions/government';
import {
  actionHandlers,
  handleAction,
} from '@civ-clone/ui-worker-client/Client/handleAction';
import ChooseGovernment from '@civ-clone/base-player-action-choose-government/ChooseGovernment';
import { Monarchy as MonarchyAdvance } from '@civ-clone/base-science-advance-monarchy/Monarchy';
import Player from '@civ-clone/core-player/Player';
import PlayerAction from '@civ-clone/core-player/PlayerAction';
import PlayerResearch from '@civ-clone/core-science/PlayerResearch';
import Revolution from '@civ-clone/base-player-action-revolution/Revolution';
import { instance as pendingEffectRegistryInstance } from '@civ-clone/core-pending-effect';
import { instance as playerGovernmentRegistryInstance } from '@civ-clone/core-government/PlayerGovernmentRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import {
  RuleRegistry,
  instance as ruleRegistryInstance,
} from '@civ-clone/core-rule/RuleRegistry';
import { instance as turnInstance } from '@civ-clone/core-turn-based-game/Turn';
import { instance as engineInstance } from '@civ-clone/core-engine/Engine';
import { Monarchy } from '@civ-clone/civ2-government/Governments';
import registerRevolutionOffers from '@civ-clone/ui-worker-client/Client/revolutionOffers';
import rechoose from '@civ-clone/ui-rules-civ2/AdditionalData/rechoose';
import brokenTreaty from '@civ-clone/ui-rules-civ2/AdditionalData/brokenTreaty';
import {
  shorterAnarchy,
  shorterAnarchyFor,
} from '@civ-clone/ui-worker-client/AdditionalData/shorterAnarchy';
import { getRules as pyramidsRules } from '@civ-clone/civ1-wonder/Rules/Player/anarchy-duration';
import { getRules as statueOfLibertyRules } from '@civ-clone/civ2-wonder/Rules/Player/anarchy-duration';
import { Pyramids, StatueOfLiberty } from '@civ-clone/civ2-wonder/Wonders';
import AnarchyDuration from '@civ-clone/base-government-change/Rules/AnarchyDuration';
import Ceasefire from '@civ-clone/base-diplomacy-declaration-ceasefire/Ceasefire';
import Criterion from '@civ-clone/core-rule/Criterion';
import {
  Description,
  EffectDescription,
} from '@civ-clone/core-rule/Description';
import Effect from '@civ-clone/core-rule/Effect';
import InteractionRegistry from '@civ-clone/core-diplomacy/InteractionRegistry';
import Peace from '@civ-clone/base-diplomacy-declaration-peace/Peace';
import { SneakAttack } from '@civ-clone/civ2-unit/Actions';
import Client from '@civ-clone/core-client/Client';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';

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

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      'FAIL civ2WorkerRules: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

const run = async (): Promise<void> => {
  // Civ2's own start: a new player gets Despotism from civ2-government's `Added` rule.
  const player = new Player(ruleRegistryInstance),
    research = new PlayerResearch(player);

  playerResearchRegistryInstance.register(research);
  research.addAdvance(MonarchyAdvance);

  const playerGovernment = playerGovernmentRegistryInstance.getByPlayer(player),
    patched: string[] = [],
    ctx: any = {
      player: () => player,
      patches: { player: () => patched.push('player') },
      talks: { underWay: false, pending: Promise.resolve() },
    },
    offered = (): string[] =>
      player
        .actions()
        .filter(
          (action: PlayerAction): boolean =>
            action instanceof Revolution || action instanceof ChooseGovernment
        )
        .map((action: PlayerAction): string => action.constructor.name),
    governmentName = (): string | null =>
      playerGovernment.current()?.constructor.name ?? null,
    // The pending revolutions on the shared registry, by key: civ2-government's, and Civ1's spelled out, as nothing
    //  here may import civ1-government.
    pendingKeys = (): string[] =>
      pendingEffectRegistryInstance
        .entries()
        .filter(
          (effect: any): boolean => effect.target?.() === playerGovernment
        )
        .map((effect: any): string => effect.handler());

  expect(
    "rules-civ2's table acts on Revolution and Choose Government with its own handlers",
    civ2Rules.actionHandlers
      .filter(
        ([ActionType]) =>
          ActionType === Revolution || ActionType === ChooseGovernment
      )
      .map(([ActionType, handler]) => [ActionType.name, handler.name]),
    [
      ['Revolution', handleRevolution.name],
      ['ChooseGovernment', handleChooseGovernment.name],
    ]
  );
  expect(
    'and the client takes them from it, after the shared ones',
    actionHandlers()
      .filter(
        ([ActionType]) =>
          ActionType === Revolution || ActionType === ChooseGovernment
      )
      .map(
        ([, handler]) =>
          handler === handleRevolution || handler === handleChooseGovernment
      ),
    [true, true]
  );

  turnInstance.set(5);

  expect(
    'a new player is under Despotism, and offered a Revolution only',
    [governmentName(), offered()],
    ['Despotism', ['Revolution']]
  );

  const revolutionTaken = await handleAction(ctx, {
    name: 'Revolution',
    id: playerGovernment.id(),
  });

  expect(
    'the Revolution, dispatched by name, puts the player into Anarchy and tells the UI',
    [revolutionTaken, governmentName(), patched],
    [false, 'Anarchy', ['player']]
  );
  expect(
    "pending under civ2-government's key, and no other",
    [REVOLUTION, pendingKeys()],
    ['civ2-government:revolution', ['civ2-government:revolution']]
  );
  expect(
    'and civ2-government finds it',
    pendingRevolution(playerGovernment) !== null,
    true
  );
  expect(
    "on civ2's schedule: Anarchy to the next turn that is a multiple of 4, 3 turns from turn 5",
    turnsUntilChoice(playerGovernment),
    3
  );

  const schedule: [number, string[], number | null][] = [];

  for (const turn of [5, 6, 7, 8]) {
    turnInstance.set(turn);
    schedule.push([turn, offered(), turnsUntilChoice(playerGovernment)]);
  }

  expect(
    'Choose Government is offered only once the Anarchy is over, at turn 8, and no Revolution while it lasts',
    schedule,
    [
      [5, [], 3],
      [6, [], 2],
      [7, [], 1],
      [8, ['ChooseGovernment'], 0],
    ]
  );

  const tooEarly: string[] = [];

  turnInstance.set(7);
  // The client logs that the player has no such action; that is the answer checked here.
  const log = console.log;

  console.log = (): void => {};
  tooEarly.push(
    String(
      await handleAction(ctx, {
        name: 'ChooseGovernment',
        id: playerGovernment.id(),
        chosen: 'Monarchy',
      })
    ),
    String(governmentName())
  );
  console.log = log;
  expect(
    'before then, choosing is not an action the player has, and changes nothing',
    tooEarly,
    ['false', 'Anarchy']
  );

  turnInstance.set(8);
  patched.length = 0;

  const chosen = await handleAction(ctx, {
    name: 'ChooseGovernment',
    id: playerGovernment.id(),
    chosen: 'Monarchy',
  });

  expect(
    'at turn 8, Choose Government, dispatched by name, ends the Anarchy with the government chosen',
    [chosen, governmentName(), patched],
    [false, 'Monarchy', ['player']]
  );
  expect(
    'and leaves nothing pending, and a Revolution on offer again',
    [pendingKeys(), turnsUntilChoice(playerGovernment), offered()],
    [[], null, ['Revolution']]
  );

  // In the turn a person chose a government, a Revolution is a free re-choice (M2d): no Anarchy, and the choice at once.
  //  A person's: the player's client isn't a computer player's.
  clientRegistryInstance.register(
    Object.assign(Object.create(Client.prototype), { player: () => player })
  );

  turnInstance.set(9);
  await handleAction(ctx, { name: 'Revolution', id: playerGovernment.id() });
  turnInstance.set(12);
  await handleAction(ctx, {
    name: 'ChooseGovernment',
    id: playerGovernment.id(),
    chosen: 'Monarchy',
  });

  const rechooseData = rechoose();

  expect(
    'the government chosen this turn, the Revolution window is told a revolution is a free re-choice',
    rechooseData.data(playerGovernment),
    true
  );

  // The Wonder the question names is the one the rules in play have shortening Anarchy (#2439).
  const named = (rules: AnarchyDuration[]): unknown => {
    const ruleRegistry = new RuleRegistry();

    ruleRegistry.register(...rules);

    return shorterAnarchy(ruleRegistry).data(playerGovernment);
  };

  expect(
    'the Wonder that shortens Anarchy is the Statue of Liberty under Civ2’s rules, and the Pyramids under Civ1’s',
    [named(statueOfLibertyRules()), named(pyramidsRules())],
    [
      { wonder: 'StatueOfLiberty', turns: 1, active: false },
      { wonder: 'Pyramids', turns: 0, active: false },
    ]
  );

  const ownRules = new RuleRegistry(),
    shortening = (type: string, subject: unknown, value: number, has = true) =>
      new AnarchyDuration(
        new Criterion((): boolean => has),
        new Effect((): number => value),
        new Description({ type, subject, value } as EffectDescription)
      );

  expect(
    'none is named under rules with none',
    shorterAnarchyFor(player, ownRules),
    null
  );

  ownRules.register(
    shortening('no_anarchy', Pyramids, 0, false),
    shortening('anarchy_turns', StatueOfLiberty, 1),
    shortening('no_anarchy', Player, 0)
  );

  expect(
    'and with more than one, the one that works for the player is',
    shorterAnarchyFor(player, ownRules),
    { wonder: 'StatueOfLiberty', turns: 1, active: true }
  );

  // The treaty an attack breaks (#2439).
  const them = new Player(ruleRegistryInstance),
    treatyOf = (interactions: InteractionRegistry): unknown =>
      brokenTreaty(interactions)[0]!.data(
        Object.assign(Object.create(SneakAttack.prototype), {
          unit: () => ({ player: () => player }),
          enemy: () => them,
        })
      ),
    under = (...Types: (typeof Peace | typeof Ceasefire)[]): unknown => {
      const interactions = new InteractionRegistry();

      interactions.register(
        ...Types.map((Type) =>
          Object.assign(Object.create(Type.prototype), {
            active: () => true,
            players: () => [player, them],
          })
        )
      );

      return treatyOf(interactions);
    };

  expect(
    'an attack says whether it breaks a ceasefire, a peace, or nothing',
    [under(Ceasefire), under(Peace), under()],
    ['ceasefire', 'peace', null]
  );

  const rechosen = await handleAction(ctx, {
    name: 'Revolution',
    id: playerGovernment.id(),
  });

  expect(
    'a Revolution in the turn a government was chosen keeps it, and offers the choice again at once',
    [rechosen, governmentName(), offered(), turnsUntilChoice(playerGovernment)],
    [false, 'Monarchy', ['ChooseGovernment'], 0]
  );

  await handleAction(ctx, {
    name: 'ChooseGovernment',
    id: playerGovernment.id(),
    chosen: 'Despotism',
  });

  expect(
    'and the government chosen again is taken',
    governmentName(),
    'Despotism'
  );

  turnInstance.set(13);

  expect(
    'and the next turn it isn’t',
    rechooseData.data(playerGovernment),
    false
  );

  turnInstance.set(12);

  // The revolution offered as an advance makes a government available (M2d): asked of the person, the refusal first.
  const asked: unknown[][] = [],
    // As `Automation` answers: for a player who is waited for (#2128), outside their own turn.
    automation = {
      enabled: false,
      answers: false,
      // The computer player's own taking of it, which isn't for somebody who is only waited for.
      client: {
        governmentAvailable: (): boolean => {
          taken.push('computer');

          return true;
        },
      },
    },
    taken: string[] = [],
    whileAsked: (() => void)[] = [];
  let answer = false;
  const dispose = registerRevolutionOffers(engineInstance, {
    view: { owns: (other: Player) => other === player },
    automation,
    patches: { player: () => patched.push('player'), flush: () => {} },
    rules: ruleRegistryInstance,
    turn: turnInstance,
    choose: async (meta: any) => {
      asked.push([
        meta.key(),
        meta.choices().map((choice: any) => choice.value()),
        meta.data(),
      ]);
      whileAsked.splice(0).forEach((does) => does());

      return answer;
    },
  } as any);

  engineInstance.emit('player:government:available', player, Monarchy);
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(
    'an offer is asked, Not now first, naming the government, and refused changes nothing',
    [asked, governmentName()],
    [
      [
        [
          'government.revolution-offer',
          [false, true],
          { government: 'Monarchy' },
        ],
      ],
      'Despotism',
    ]
  );

  answer = true;

  // Somebody who is waited for is coming back: nothing is asked, and no revolution is started for them, nor for one
  //  who went while it was asked, whatever is answered for them.
  automation.answers = true;
  engineInstance.emit('player:government:available', player, Monarchy);
  await new Promise((resolve) => setTimeout(resolve, 0));

  const stoodIn = [asked.length, governmentName(), [...taken]];

  automation.answers = false;
  whileAsked.push(() => (automation.answers = true));
  engineInstance.emit('player:government:available', player, Monarchy);
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(
    'for a player who is waited for, nothing is asked and no revolution starts; nor for one who goes while it is asked',
    [stoodIn, asked.length, governmentName()],
    [[1, 'Despotism', []], 2, 'Despotism']
  );

  automation.answers = false;
  asked.length = 1;
  engineInstance.emit('player:government:available', player, Monarchy);
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(
    'accepted, it starts a revolution with Anarchy, even in the turn a government was chosen, as the original sets it',
    [governmentName(), turnsUntilChoice(playerGovernment)],
    ['Anarchy', 4]
  );

  engineInstance.emit('player:government:available', player, Monarchy);
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(
    'and another offer while it lasts starts nothing more',
    [governmentName(), turnsUntilChoice(playerGovernment)],
    ['Anarchy', 4]
  );

  dispose();

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL civ2WorkerRules (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ2WorkerRules (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error: unknown): void => {
  process.stderr.write(
    `FAIL civ2WorkerRules: ${
      error instanceof Error ? error.stack : String(error)
    }\n`
  );
  process.exit(1);
});
