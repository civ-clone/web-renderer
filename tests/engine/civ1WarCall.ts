// A leader's call to war under Civ1's rules (#1788): on its turn of the 32, a computer player that has fought a
//  stronger civilisation the person is at peace with waits for an audience (`WorkerRules.audiencesWaiting`), heard at
//  the person's next hand-over through the talks, and calls the person to its war.

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import Talks, {
  TalksContext,
  registerTalkEvents,
} from '@civ-clone/ui-worker-client/Client/Talks';
import {
  Egyptian,
  Greek,
  Roman,
  Zulu,
} from '@civ-clone/civ1-civilization/Civilizations';
import Added from '@civ-clone/core-player/Rules/Added';
import Civilization from '@civ-clone/core-civilization/Civilization';
import Client from '@civ-clone/core-client/Client';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Gold } from '@civ-clone/library-city/Yields';
import { Grassland } from '@civ-clone/civ1-world/Terrains';
import Negotiation from '@civ-clone/core-diplomacy/Negotiation';
import Never from '@civ-clone/core-diplomacy/Expiries/Never';
import Peace from '@civ-clone/base-diplomacy-declaration-peace/Peace';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import TurnStart from '@civ-clone/core-player/Rules/TurnStart';
import Vendetta from '@civ-clone/library-diplomacy/Declarations/Vendetta';
import { Warrior } from '@civ-clone/civ1-unit/Units';
import WarCall from '@civ-clone/civ1-diplomacy/Records/WarCall';
import World from '@civ-clone/core-world/World';
import { currentWorkerRules } from '@civ-clone/ui-worker-client/workerRules';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { dependenciesOf } from '@civ-clone/civ1-diplomacy/registerRules';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { interactionLabel } from '@civ-clone/ui-client/lib/interactionLabels';
import makeContact from '@civ-clone/base-diplomacy-interaction-contact/makeContact';
import { civilizationNumber } from '@civ-clone/civ1-diplomacy/Rules/Player/may-negotiate';
import { markFought } from '@civ-clone/civ1-diplomacy/lib/warCall';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { stubView } from './lib/view';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

  if (a !== e) {
    failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
  }
};

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL civ1WarCall: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const run = async (): Promise<void> => {
  const world = await new World(
      new FillGenerator(20, 20, Grassland),
      defaultGame.rules,
      defaultGame.landMasses
    ).build(),
    add = (civilization: Civilization): Player => {
      const player = new Player(defaultGame.rules);

      defaultGame.players.register(player);
      defaultGame.playerWorlds.register(
        new PlayerWorld(player, world, defaultGame.rules)
      );
      player.setCivilization(civilization);

      return player;
    },
    us = add(new Roman()),
    caller = add(new Greek()),
    enemy = add(new Zulu()),
    // A second leader, to call against the same enemy.
    second = add(new Egyptian());

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ1')!
    .load();

  [us, caller, enemy, second].forEach((player) =>
    defaultGame.rules.process(Added, player)
  );

  expect(
    'the civ1 set reads the audiences waiting from the game, raising none by event',
    [
      typeof currentWorkerRules()?.audiencesWaiting,
      currentWorkerRules()?.audienceEvents ?? [],
    ],
    ['function', []]
  );

  // The person: receives the emissary and answers the call as `answer` says.
  let answer: 'Accept' | 'Decline' = 'Accept';
  const offered: string[][] = [],
    person = Object.assign(Object.create(Client.prototype), {
      player: () => us,
      chooseFromList: async (meta: any) => {
        const choices = meta.choices().map((choice: any) => choice.value());

        offered.push(choices.map((step: any) => step.constructor.name));

        const isCall = choices.some(
          (step: any) =>
            typeof step.proposal === 'function' &&
            step.proposal().constructor.name.startsWith('JoinWar')
        );

        return (
          choices.find(
            (step: any) =>
              step.constructor.name === (isCall ? answer : 'Accept')
          ) ?? choices[0]
        );
      },
    }),
    computers = new Map<Player, SimpleAIClient>(
      [caller, enemy, second].map((player) => [
        player,
        new SimpleAIClient(player),
      ])
    );

  defaultGame.clients.register(person, ...computers.values());

  // The caller holds one Warrior (2), the enemy three (6), more than twice as strong, far off. One of ours stands
  //  beside the caller's.
  defaultGame.units.register(
    new Warrior(null, caller, world.get(1, 1), defaultGame.rules)
  );
  [enemy, enemy, enemy].forEach((player) =>
    defaultGame.units.register(
      new Warrior(null, player, world.get(10, 10), defaultGame.rules)
    )
  );

  const ours = new Warrior(null, us, world.get(2, 1), defaultGame.rules);

  defaultGame.units.register(ours);

  makeContact(
    defaultGame.interactions,
    us,
    caller,
    defaultGame.rules,
    defaultGame.turn
  );
  makeContact(
    defaultGame.interactions,
    us,
    enemy,
    defaultGame.rules,
    defaultGame.turn
  );
  // The caller calls only a person it has talked to before.
  defaultGame.interactions.register(
    new Negotiation(caller, us, defaultGame.rules)
  );
  defaultGame.interactions.register(
    new Peace(us, enemy, new Never(), defaultGame.rules)
  );
  defaultGame.playerTreasuries
    .getByPlayerAndType(caller, Gold)
    .add(
      250 -
        defaultGame.playerTreasuries.getByPlayerAndType(caller, Gold).value()
    );

  const dependencies = dependenciesOf(defaultGame);

  markFought(dependencies, caller, enemy);

  const negotiations: Negotiation[] = [],
    talks = new Talks({
      player: () => us,
      clients: {
        getByPlayer: (player: Player) =>
          player === us ? person : computers.get(player)!,
      },
      interactions: {
        register: (...interactions: any[]) => {
          negotiations.push(
            ...interactions.filter(
              (interaction) => interaction instanceof Negotiation
            )
          );

          return defaultGame.interactions.register(...interactions);
        },
        getByPlayers: (...players: Player[]) =>
          defaultGame.interactions.getByPlayers(...players),
      },
      patches: {
        playerState: () => null,
        playerStateChanged: () => {},
        flush: () => {},
      },
      rules: defaultGame.rules,
      transport: { send: () => {} },
      turn: defaultGame.turn,
      units: {
        getByPlayer: () => [],
        getByTile: (tile: any) => defaultGame.units.getByTile(tile),
      },
      players: defaultGame.players,
      notifier: { notify: () => {} },
    } as unknown as TalksContext),
    dispose = registerTalkEvents(engine, {
      view: stubView(() => us),
      talks,
      automation: { enabled: false } as any,
      isPerson: () => false,
      transport: { send: () => {} } as any,
    }),
    // The caller's turn of the 32, from a number for its civilization that holds all game.
    callersTurn = (civilizationNumber(caller) % 8) * 4;

  // Off its turn of the 32, nothing.
  defaultGame.turn.set(32 + callersTurn + 1);
  defaultGame.rules.process(TurnStart, caller);
  talks.handOver();
  await talks.pending;

  expect('off its turn, no call and no audience', negotiations.length, 0);

  // On its turn, a call, which has lapsed by a hand-over two turns on: no audience is held for it (#1849).
  defaultGame.turn.set(64 + callersTurn);
  defaultGame.rules.process(TurnStart, caller);
  defaultGame.turn.set(64 + callersTurn + 2);
  talks.handOver();
  await talks.pending;

  expect('a call lapsed by the hand-over, no audience', negotiations.length, 0);

  // Its next turn of the 32, having fought the enemy again.
  markFought(dependencies, caller, enemy);
  defaultGame.turn.set(96 + callersTurn);
  defaultGame.rules.process(TurnStart, caller);

  expect(
    'on its turn, a call for 100 gold (250 held) waits for an audience',
    defaultGame.interactions
      .entries()
      .filter((interaction) => interaction instanceof WarCall)
      .map((call) => [
        (call as WarCall).against() === enemy,
        (call as WarCall).gold(),
        (call as WarCall).negotiation(),
      ]),
    [[true, 100, null]]
  );

  const ourGold = defaultGame.playerTreasuries
    .getByPlayerAndType(us, Gold)
    .value();

  // The talks heard no event for the call: the hand-over reads it from the game, as it would after a load.
  // Met at the border too, this hand-over: the audience is held first, so the border talks aren't taken for it (#1788).
  talks.meetNeighboursOf(ours);
  talks.handOver();
  await talks.pending;

  const [audience, ...after] = negotiations;

  expect(
    'the hand-over holds it, led by the caller: received, the call asked, accepted, and ended',
    [
      audience?.initiator() === caller,
      audience?.interactions().map((step) => step.constructor.name),
      offered.slice(0, 2),
    ],
    [
      true,
      ['Initiate', 'Accept', 'JoinWarWithGift', 'Accept', 'Terminate'],
      [
        ['Accept', 'Decline'],
        ['Decline', 'Accept'],
      ],
    ]
  );

  // Under the original's rules a call doesn't restart the clock, so a meeting at the border may follow it, as civd holds
  //  the call apart from the meetings (`DIPLOMAC.C` ~66-114): one, and not a call.
  expect(
    'then the border meeting, once, and not a call',
    [
      after.length,
      after.some((negotiation) =>
        negotiation
          .interactions()
          .some((step) => step.constructor.name.startsWith('JoinWar'))
      ),
    ],
    [1, false]
  );

  expect(
    'accepted: peace with the caller, the peace with the enemy over, a grudge held, and the gold paid',
    [
      defaultGame.interactions
        .getByPlayers(us, caller)
        .some(
          (interaction) => interaction instanceof Peace && interaction.active()
        ),
      defaultGame.interactions
        .getByPlayers(us, enemy)
        .some(
          (interaction) => interaction instanceof Peace && interaction.active()
        ),
      defaultGame.interactions
        .getByPlayers(enemy, us)
        .some(
          (interaction) =>
            interaction instanceof Vendetta &&
            interaction.players()[0] === enemy
        ),
      defaultGame.playerTreasuries.getByPlayerAndType(caller, Gold).value(),
      defaultGame.playerTreasuries.getByPlayerAndType(us, Gold).value() -
        ourGold,
    ],
    [true, false, true, 150, 100]
  );

  // Two leaders call against the same enemy at one hand-over: accepting the first ends the peace the second asked
  //  about, so its audience isn't held, rather than held as an ordinary meeting (#1849).
  defaultGame.interactions.register(
    new Peace(us, enemy, new Never(), defaultGame.rules)
  );
  [caller, second].forEach((leader) => {
    makeContact(
      defaultGame.interactions,
      us,
      leader,
      defaultGame.rules,
      defaultGame.turn
    );
    defaultGame.interactions.register(
      new Negotiation(leader, us, defaultGame.rules),
      new WarCall(
        leader,
        us,
        enemy,
        0,
        null,
        defaultGame.rules,
        defaultGame.turn
      )
    );
  });

  const heard = negotiations.length;

  talks.handOver();
  await talks.pending;

  expect(
    'two calls against one enemy: the first heard and accepted, the second not held',
    negotiations
      .slice(heard)
      .map((negotiation) => [
        negotiation.initiator() === caller
          ? 'caller'
          : negotiation.initiator() === second
          ? 'second'
          : 'other',
        negotiation.interactions().map((step) => step.constructor.name),
      ]),
    [['caller', ['Initiate', 'Accept', 'JoinWar', 'Accept', 'Terminate']]]
  );

  dispose();

  // Every step is worded: none falls back to its class name.
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('../ui/lib/strings');
  await import('../../translations/civ1-civilization/en');
  await import('../../translations/civ1-diplomacy/en');
  await import('../../translations/civ2-diplomacy/en');

  const inheritance = (object: object): string[] => {
      const names: string[] = [];

      for (
        let prototype = Object.getPrototypeOf(object);
        prototype !== null && prototype !== Object.prototype;
        prototype = Object.getPrototypeOf(prototype)
      ) {
        names.push(prototype.constructor.name);
      }

      return names;
    },
    plain = (step: any): any => ({
      _: step.constructor.name,
      __: inheritance(step),
      against:
        typeof step.against === 'function'
          ? {
              civilization: {
                _: step.against().civilization().constructor.name,
              },
            }
          : undefined,
      gift:
        typeof step.gift === 'function'
          ? { _: 'Gold', value: step.gift().value() }
          : undefined,
      by: typeof step.by === 'function' ? { id: step.by()?.id() } : undefined,
      proposal:
        typeof step.proposal === 'function'
          ? plain(step.proposal())
          : undefined,
    }),
    labels = audience!
      .interactions()
      .filter((step) => step.constructor.name !== 'Terminate')
      .map((step) => {
        const value = plain(step),
          own = value.by?.id === us.id(),
          label = interactionLabel(value, own);

        return label === value._ || label === '' ? `(${value._})` : label;
      });

  expect(
    'every step is worded',
    labels.filter((label) => label.startsWith('(')),
    []
  );
  expect('the call is worded, naming the enemy and the gold', labels.slice(2), [
    'The Zulus are too strong for us alone. Declare war on them, and 100 gold is yours.',
    'Take the gold, and declare war.',
  ]);

  finished = true;
};

run().then(
  () => {
    if (failures.length > 0) {
      process.stderr.write(
        `FAIL civ1WarCall (${
          failures.length
        } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS civ1WarCall (${checks} checks)\n`);
    process.exit(0);
  },
  (error) => {
    process.stderr.write(`FAIL civ1WarCall: ${error?.stack ?? error}\n`);
    process.exit(1);
  }
);
