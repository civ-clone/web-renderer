// Units that stand next to each other meet each turn, not only once one of them has moved (#1801), as v474.05's do:
//  with the Civ1 set loaded, a computer player playing as it does in a game (simple-ai-client) and the person's side
//  through the client's own `Talks`. Only a land unit on land meets, and only the owners of units beside it on land
//  that aren't aircraft; a computer player and the person meet again 32 turns after talks that made a treaty (16
//  without one, not checked here), and two computer players one turn in four.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import '@civ-clone/ui-worker-client/Game';
import {
  Aztec,
  Babylonian,
  Chinese,
  Egyptian,
  Greek,
  Roman,
} from '@civ-clone/civ1-civilization/Civilizations';
import { Fighter, Warrior } from '@civ-clone/civ1-unit/Units';
import Added from '@civ-clone/core-player/Rules/Added';
import City from '@civ-clone/core-city/City';
import Civilization from '@civ-clone/core-civilization/Civilization';
import Client from '@civ-clone/core-client/Client';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Fortify } from '@civ-clone/civ1-unit/Actions';
import { Grassland } from '@civ-clone/civ1-world/Terrains';
import { civilizationNumber } from '@civ-clone/civ1-diplomacy/Rules/Player/may-negotiate';
import Negotiation from '@civ-clone/core-diplomacy/Negotiation';
import Peace from '@civ-clone/base-diplomacy-declaration-peace/Peace';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import Talks, { TalksContext } from '@civ-clone/ui-worker-client/Client/Talks';
import Unit from '@civ-clone/core-unit/Unit';
import World from '@civ-clone/core-world/World';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as engine } from '@civ-clone/core-engine/Engine';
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
    process.stderr.write('FAIL meetEachTurn: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const reported: string[] = [],
  consoleError = console.error;

console.error = (...args: any[]): void => {
  reported.push(args.map((arg) => arg?.stack ?? String(arg)).join(' '));
};

const run = async (): Promise<void> => {
  const world = await new World(
      new FillGenerator(40, 40, Grassland),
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
    us = add(new Roman());

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ1')!
    .load();

  defaultGame.rules.process(Added, us);

  let startPersonsTurn = (): void => {};

  // The person: takes the first answer, the one that costs nothing (#674).
  const person = Object.assign(Object.create(Client.prototype), {
    player: () => us,
    takeTurn: (): Promise<void> => {
      startPersonsTurn();

      return new Promise<void>(() => {});
    },
    chooseFromList: async (meta: any) => meta.choices()[0].value(),
  });

  defaultGame.clients.register(person);

  const computerPlayer = (civilization: Civilization, x: number): Player => {
      const player = add(civilization);

      // Added once the rules are in, as a player joining a game is.
      if (defaultGame.playerResearch.getBy('player', player).length === 0) {
        defaultGame.rules.process(Added, player);
      }

      defaultGame.clients.register(new SimpleAIClient(player));

      // A defended city of its own, a long way off, so it is in the game whatever comes of the talks.
      const home = new City(
        player,
        world.get(x, 35),
        civilization.constructor.name,
        defaultGame.rules
      );

      new Warrior(home, player, home.tile(), defaultGame.rules);

      return player;
    },
    atPeaceWith = (player: Player): boolean =>
      defaultGame.interactions
        .getByPlayers(us, player)
        .some(
          (interaction) => interaction instanceof Peace && interaction.active()
        ),
    talksWith = (player: Player, other: Player = us): number =>
      defaultGame.interactions
        .getByPlayers(other, player)
        .filter((interaction) => interaction instanceof Negotiation).length,
    // A unit of `player`'s at (`x`, `y`), fortified, so it stands there all turn.
    fortified = (
      UnitType: typeof Warrior,
      player: Player,
      x: number,
      y: number
    ): Unit => {
      const unit = new UnitType(
        null,
        player,
        world.get(x, y),
        defaultGame.rules
      );

      new Fortify(unit.tile(), unit.tile(), unit, defaultGame.rules).perform();

      return unit;
    },
    // A computer player's turn, as the game runs it, until the person's begins.
    turnOf = (player: Player): Promise<unknown> => {
      const personsTurn = new Promise<string>((resolve) => {
        startPersonsTurn = () => resolve('the person’s turn');
      });

      defaultGame.currentPlayers
        .entries()
        .forEach((current) => defaultGame.currentPlayers.unregister(current));
      defaultGame.currentPlayers.register(player, us);
      engine.emit('player:turn-start', player);

      return Promise.race([
        personsTurn,
        new Promise((resolve) =>
          setTimeout(() => resolve('still going'), 5000)
        ),
      ]);
    },
    talks = new Talks({
      player: () => us,
      clients: defaultGame.clients,
      interactions: defaultGame.interactions,
      patches: {
        playerState: () => null,
        playerStateChanged: () => {},
        flush: () => {},
      },
      rules: defaultGame.rules,
      transport: { send: () => {} },
      turn: defaultGame.turn,
      units: defaultGame.units,
      players: defaultGame.players,
      notifier: { notify: () => {} },
    } as unknown as TalksContext),
    handOver = async (): Promise<void> => {
      talks.handOver();

      await talks.pending;
    },
    nextTurns = (count: number): void => {
      for (let i = 0; i < count; i++) {
        defaultGame.turn.increment();
      }
    };

  // A computer player's unit that stands beside the person's all turn, neither moving: the computer player meets the
  //  person as its turn starts.
  const first = computerPlayer(new Greek(), 5);

  const firstsWarrior = fortified(Warrior, first, 11, 10);

  fortified(Warrior, us, 10, 10);

  expect(
    'a computer player’s turn ends',
    await turnOf(first),
    'the person’s turn'
  );
  expect(
    'its unit standing beside the person’s meets the person, with neither moving',
    [
      talksWith(first),
      !firstsWarrior.destroyed() && firstsWarrior.tile() === world.get(11, 10),
    ],
    [1, true]
  );

  // The person's side: a unit of theirs standing beside a computer player's meets it as the turn starts, and again
  //  16 turns after they last met, not before.
  const second = computerPlayer(new Babylonian(), 15);

  fortified(Warrior, us, 20, 10);
  fortified(Warrior, second, 21, 10);

  await handOver();

  expect(
    'the person’s unit standing beside a computer player’s meets it as the turn starts',
    [talksWith(second), talksWith(first)],
    [1, 1]
  );

  await handOver();

  expect('and not again in the same turn', talksWith(second), 1);

  // Peace was made in the talks (the person accepts what is offered), so 32 turns on rather than 16.
  expect(
    'the talks brought peace',
    [atPeaceWith(second), atPeaceWith(first)],
    [true, true]
  );

  nextTurns(31);
  await handOver();

  expect('nor 31 turns on, after a treaty', talksWith(second), 1);

  nextTurns(1);
  await handOver();

  expect(
    '32 turns on, both meet again, neither having moved',
    [talksWith(second), talksWith(first)],
    [2, 2]
  );

  // Not beside an aircraft: only units on land, and not aircraft, are met.
  const third = computerPlayer(new Egyptian(), 25);

  fortified(Warrior, us, 30, 10);
  new Fighter(null, third, world.get(31, 10), defaultGame.rules);

  await handOver();

  expect(
    'an aircraft beside the person’s unit is not met',
    talksWith(third),
    0
  );

  // Two computer players whose units stand next to each other meet at first contact, as the turn starts.
  const fourth = computerPlayer(new Aztec(), 30),
    fifth = computerPlayer(new Chinese(), 32);

  const standing = [
      fortified(Warrior, fourth, 25, 20),
      fortified(Warrior, fifth, 26, 20),
    ],
    neitherMoved = (): boolean =>
      standing.every((unit) => !unit.destroyed()) &&
      standing[0].tile() === world.get(25, 20) &&
      standing[1].tile() === world.get(26, 20);

  expect(
    'a computer player’s turn ends',
    await turnOf(fourth),
    'the person’s turn'
  );
  expect(
    'two computer players’ units standing side by side meet at first contact',
    [talksWith(fourth, fifth), neitherMoved()],
    [1, true]
  );

  // And again on their next turn in four, not on the turns between.
  const meetsThisTurn = (): boolean =>
    (civilizationNumber(fourth) +
      civilizationNumber(fifth) +
      defaultGame.turn.value()) %
      4 ===
    0;

  do {
    nextTurns(1);
  } while (meetsThisTurn());

  expect(
    'a computer player’s turn ends, on a turn that isn’t theirs',
    await turnOf(fourth),
    'the person’s turn'
  );
  expect('not on a turn that isn’t theirs', talksWith(fourth, fifth), 1);

  while (!meetsThisTurn()) {
    nextTurns(1);
  }

  expect(
    'a computer player’s turn ends, on their turn',
    await turnOf(fourth),
    'the person’s turn'
  );
  expect(
    'but on the next that is, neither having moved',
    [talksWith(fourth, fifth), neitherMoved()],
    [2, true]
  );

  expect('with nothing thrown', reported, []);

  finished = true;
};

run().then(
  () => {
    console.error = consoleError;

    if (failures.length > 0) {
      process.stderr.write(
        `FAIL meetEachTurn (${
          failures.length
        } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS meetEachTurn (${checks} checks)\n`);
    process.exit(0);
  },
  (error) => {
    failures.forEach((failure) => process.stderr.write(`${failure}\n`));
    reported.forEach((line) => process.stderr.write(`${line}\n`));

    process.stderr.write(`FAIL meetEachTurn: ${error?.stack ?? error}\n`);
    process.exit(1);
  }
);
