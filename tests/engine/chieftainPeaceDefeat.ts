// On Chieftain, a computer player that makes peace with a person loses its units around that person's cities
//  (civ1-diplomacy's `withdrawOnPeace`, #174). With no city yet, and those its last units, the peace defeats it from
//  inside the meeting (#1686). Checked with the civ1 set loaded and a computer player answering as it does in a game
//  (simple-ai-client), each way a meeting is held: through the client's own `Talks`, on the person's turn, and through
//  the computer player's own, in the middle of its turn. Either way the meeting ends, is recorded, and nothing is
//  thrown or left waiting; the computer player's turn ends as any other.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
// A civilization that comes back asks its host for a client, as `Game` gives it one.
import './lib/spawnedClients';
import '@civ-clone/ui-worker-client/Game';
import { Greek, Roman } from '@civ-clone/civ1-civilization/Civilizations';
import { Horseman, Settlers, Warrior } from '@civ-clone/civ1-unit/Units';
import { Alphabet } from '@civ-clone/civ1-science/Advances';
import Accept from '@civ-clone/core-diplomacy/Proposal/Accept';
import Added from '@civ-clone/core-player/Rules/Added';
import { Chieftain } from '@civ-clone/civ1-difficulty/Difficulties';
import City from '@civ-clone/core-city/City';
import Client from '@civ-clone/core-client/Client';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Grassland } from '@civ-clone/civ1-world/Terrains';
import Negotiation from '@civ-clone/core-diplomacy/Negotiation';
import OfferPeace from '@civ-clone/library-diplomacy/Proposals/OfferPeace';
import Peace from '@civ-clone/base-diplomacy-declaration-peace/Peace';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import Talks, { TalksContext } from '@civ-clone/ui-worker-client/Client/Talks';
import Unit from '@civ-clone/core-unit/Unit';
import World from '@civ-clone/core-world/World';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as gameDifficultyRegistryInstance } from '@civ-clone/core-difficulty/GameDifficultyRegistry';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';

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
    process.stderr.write(
      'FAIL chieftainPeaceDefeat: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

// Whatever the talks catch and report is a failure here: nothing in either meeting should throw.
const reported: string[] = [],
  consoleError = console.error;

// The computer player's own complaints go to `console.log`: a unit it gave up on (`moveUnit`'s loop check), an action
//  it couldn't handle.
const logged: string[] = [],
  consoleLog = console.log;

console.log = (...args: any[]): void => {
  logged.push(args.map(String).join(' '));
};

console.error = (...args: any[]): void => {
  reported.push(args.map((arg) => arg?.stack ?? String(arg)).join(' '));
};

const run = async (): Promise<void> => {
  const world = await new World(
      new FillGenerator(30, 30, Grassland),
      defaultGame.rules,
      defaultGame.landMasses
    ).build(),
    add = (): Player => {
      const player = new Player(defaultGame.rules);

      defaultGame.players.register(player);
      defaultGame.playerWorlds.register(
        new PlayerWorld(player, world, defaultGame.rules)
      );

      return player;
    },
    us = add();

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ1')!
    .load();

  us.setCivilization(new Roman());
  defaultGame.rules.process(Added, us);
  // An advance the computer players don't have, so the second of them asks for it before offering peace: Civ1's own
  //  rules give nobody one to start with (#1646).
  defaultGame.playerResearch
    .getByPlayer(us)
    .addAdvance(Alphabet, { starting: true });
  gameDifficultyRegistryInstance.set(Chieftain);

  let startPersonsTurn = (): void => {};
  const personsTurn = new Promise<void>((resolve) => {
    startPersonsTurn = resolve;
  });

  // The moves the computer player's unit has left at each of the person's answers in the second meeting.
  let watched: Unit | null = null;
  const movesLeft = new Set<number>();

  // The person: takes the first answer, the one that costs nothing (#674), which accepts a peace offered.
  const said: string[] = [],
    person = Object.assign(Object.create(Client.prototype), {
      player: () => us,
      // The person's turn, once the game hands it to them: left open, as a person's is.
      takeTurn: (): Promise<void> => {
        startPersonsTurn();

        return new Promise<void>(() => {});
      },
      chooseFromList: async (meta: any) => {
        const step = meta.choices()[0].value();

        if (meta.key() === 'negotiation.next-step') {
          if (watched !== null) {
            movesLeft.add(watched.moves().value());
          }

          said.push(
            step instanceof Accept
              ? `${step.constructor.name} ${step.proposal().constructor.name}`
              : step.constructor.name
          );
        }

        return step;
      },
    });

  defaultGame.clients.register(person);

  const capital = new City(us, world.get(10, 10), 'Roma', defaultGame.rules);

  new Warrior(capital, us, capital.tile(), defaultGame.rules);

  // A computer player with no city, and its only unit beside the person's city, as at the start of a game.
  const defeated: Player[] = [],
    onDefeated = (player: Player): void => {
      defeated.push(player);
    };

  engine.on('player:defeated', onDefeated);

  const respawned: [Player, Player][] = [],
    onRespawned = (player: Player, old: Player): void => {
      respawned.push([player, old]);
    };

  engine.on('player:respawned', onRespawned);

  const computerPlayer = (
      x: number,
      y: number,
      UnitType: typeof Settlers | typeof Horseman = Settlers
    ): [Player, Unit] => {
      const player = add();

      player.setCivilization(new Greek());

      // Added once the rules are in, as a player joining a game is.
      if (defaultGame.playerResearch.getBy('player', player).length === 0) {
        defaultGame.rules.process(Added, player);
      }

      defaultGame.clients.register(new SimpleAIClient(player));

      return [
        player,
        new UnitType(null, player, world.get(x, y), defaultGame.rules),
      ];
    },
    sent: [string, any][] = [],
    negotiations: Negotiation[] = [],
    talks = new Talks({
      player: () => us,
      clients: defaultGame.clients,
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
      transport: {
        send: (channel: string, data: any) => sent.push([channel, data]),
      },
      turn: defaultGame.turn,
      units: defaultGame.units,
      players: defaultGame.players,
      notifier: { notify: () => {} },
    } as unknown as TalksContext),
    peaceWith = (player: Player): boolean =>
      defaultGame.interactions
        .getByPlayers(us, player)
        .some((interaction) => interaction instanceof Peace),
    accepted = (negotiation: Negotiation | undefined): boolean =>
      negotiation !== undefined &&
      negotiation
        .interactions()
        .some(
          (interaction: any) =>
            interaction instanceof Accept &&
            interaction.proposal() instanceof OfferPeace
        );

  // On the person's turn: the client's own talks, the computer player leading them.
  const [first, firstUnit] = computerPlayer(11, 10),
    firstTalks = await talks.handleNegotiation(first);

  expect(
    'on the person’s turn: the computer player offers peace and the person accepts it',
    [accepted(firstTalks), peaceWith(first)],
    [true, true]
  );

  expect(
    'its only unit is withdrawn, which defeats it: it leaves the game',
    [
      firstUnit.destroyed(),
      defeated.includes(first),
      defaultGame.players.entries().includes(first),
    ],
    [true, true, false]
  );

  expect(
    'the meeting ends and is recorded, with nothing thrown and no error sent to the page',
    [
      firstTalks.terminated(),
      negotiations.includes(firstTalks),
      reported,
      sent.filter(([channel]) => channel === 'workerError'),
    ],
    [true, true, [], []]
  );

  // Civ1 brings another civilization in for one destroyed this early (civ1-game-end's respawn), from inside the
  //  meeting too.
  expect(
    'and another civilization takes its place, with a computer player of its own',
    [
      respawned.length,
      respawned.every(([, old]) => old === first),
      respawned.every(
        ([player]) =>
          defaultGame.players.entries().includes(player) &&
          defaultGame.clients.getByPlayer(player) instanceof SimpleAIClient
      ),
    ],
    [1, true, true]
  );

  said.splice(0);

  // In the middle of its own turn: its unit's step brings the meeting about, and the rest of the turn follows.
  //  Between two of the person's cities, and whichever way it steps it comes beside one of the person's units.
  [
    [20, 10],
    [24, 10],
  ].forEach(([x, y], index) => {
    const city = new City(
      us,
      world.get(x!, y!),
      ['Antium', 'Cumae'][index]!,
      defaultGame.rules
    );

    new Warrior(city, us, city.tile(), defaultGame.rules);
  });

  // With no city to support them: the person's turn, when it comes, disbands nothing for want of shields.
  new Warrior(null, us, world.get(22, 8), defaultGame.rules);
  new Warrior(null, us, world.get(22, 12), defaultGame.rules);

  // A unit with two moves, so it has one left when the meeting defeats it. The turn is the game's own: the players
  //  still to move, the computer player first, and its turn started as the game starts it.
  const [second, secondUnit] = computerPlayer(22, 10, Horseman),
    turnsEnded: Player[] = [],
    turnsStarted: Player[] = [],
    // What the person has once the computer player's turn is over.
    kept: number[][] = [],
    onTurnEnd = (player: Player): void => {
      turnsEnded.push(player);
      kept.push([
        defaultGame.cities.getByPlayer(us).length,
        defaultGame.units.getByPlayer(us).length,
      ]);
    },
    onTurnStart = (player: Player): void => {
      turnsStarted.push(player);
    };

  watched = secondUnit;

  engine.on('player:turn-end', onTurnEnd);
  engine.on('player:turn-start', onTurnStart);

  defaultGame.currentPlayers.register(second, us);
  engine.emit('player:turn-start', second);

  // Counted in timers rather than waited for without end: a turn left waiting on the meeting would hang the game.
  expect(
    'in its own turn: the turn ends, once, and the person’s starts',
    await Promise.race([
      personsTurn.then(() => 'the person’s turn'),
      new Promise((resolve) => setTimeout(() => resolve('still going'), 5000)),
    ]),
    'the person’s turn'
  );

  expect(
    'its turn ends once, the person’s starts once, and only the person is still to move',
    [
      turnsEnded.map((player) => player === second),
      turnsStarted.map((player) => (player === second ? 'it' : player === us)),
      defaultGame.currentPlayers.entries().map((player) => player === us),
    ],
    [[true], ['it', true], [true]]
  );

  const [secondTalks] = defaultGame.interactions
    .getByPlayers(us, second)
    .filter(
      (interaction): interaction is Negotiation =>
        interaction instanceof Negotiation
    );

  expect(
    'its step beside the person’s unit brings the meeting about, the peace is made and it is defeated by it',
    [
      said,
      accepted(secondTalks),
      peaceWith(second),
      secondUnit.destroyed(),
      defeated.includes(second),
      defaultGame.players.entries().includes(second),
    ],
    [
      [
        'Accept Initiate',
        'Acknowledge',
        'Decline',
        'Accept OfferPeace',
        'Acknowledge',
        // The audience carries on to the hand-over, which the person ends (#1746).
        'Terminate',
      ],
      true,
      true,
      true,
      true,
      false,
    ]
  );

  expect(
    'that meeting ends too, once, with nothing thrown, and another civilization takes its place',
    [
      secondTalks?.terminated(),
      defaultGame.interactions
        .getByPlayers(us, second)
        .filter((interaction) => interaction instanceof Negotiation).length,
      reported,
      respawned.length,
    ],
    [true, 1, [], 2]
  );

  expect('the person keeps every city and unit', kept, [[3, 5]]);

  // The civilizations that came in take their turns, none left waiting.
  expect(
    'and the civilizations that came in take their turns',
    await Promise.race([
      respawned
        .reduce(
          (promise, [player]) =>
            promise.then(() =>
              (
                defaultGame.clients.getByPlayer(player) as SimpleAIClient
              ).takeTurn()
            ),
          Promise.resolve()
        )
        .then(() => 'taken'),
      new Promise((resolve) => setTimeout(() => resolve('still going'), 5000)),
    ]),
    'taken'
  );

  expect('with nothing thrown or logged', [reported, logged], [[], []]);

  // The unit had a move left at every answer: the meeting came mid-move, and the rest of the move was the defeated
  //  player's to make.
  expect(
    'the meeting came with a move left, and no turn ended or started twice by the end',
    [[...movesLeft], turnsEnded.length, turnsStarted.length],
    [[1], 1, 2]
  );

  engine.off('player:turn-end', onTurnEnd);
  engine.off('player:turn-start', onTurnStart);
  engine.off('player:defeated', onDefeated);
  engine.off('player:respawned', onRespawned);

  finished = true;
};

run().then(
  () => {
    console.error = consoleError;
    console.log = consoleLog;

    if (failures.length > 0) {
      process.stderr.write(
        `FAIL chieftainPeaceDefeat (${
          failures.length
        } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS chieftainPeaceDefeat (${checks} checks)\n`);
    process.exit(0);
  },
  (error) => {
    // What was caught on the way, and the checks that had failed, say why.
    failures.forEach((failure) => process.stderr.write(`${failure}\n`));
    reported
      .concat(logged)
      .forEach((line) => process.stderr.write(`${line}\n`));

    process.stderr.write(
      `FAIL chieftainPeaceDefeat: ${error?.stack ?? error}\n`
    );
    process.exit(1);
  }
);
