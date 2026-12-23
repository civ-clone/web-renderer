// A city with no units in it isn't walked into without a word (#733). With the Civ1 Enhanced set loaded and a computer player
//  playing as it does in a game (simple-ai-client): its unit beside a person's empty city meets the person before it
//  moves, while Civ1 Enhanced's "talks before an empty city" is on, and doesn't once it's off, as in the original.
//  Then the person's side, through the client's own `Talks`: a unit of theirs beside a computer player's empty city
//  meets its owner, and neither side is met again while the rules say they've only just talked. A ship or an aircraft of
//  theirs that moves beside one meets its owner too (#1916).

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import '@civ-clone/ui-worker-client/Game';
import {
  Babylonian,
  Greek,
  Roman,
} from '@civ-clone/civ1-civilization/Civilizations';
import {
  Fighter,
  Horseman,
  Trireme,
  Warrior,
} from '@civ-clone/civ1-unit/Units';
import Added from '@civ-clone/core-player/Rules/Added';
import City from '@civ-clone/core-city/City';
import Civilization from '@civ-clone/core-civilization/Civilization';
import Client from '@civ-clone/core-client/Client';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Grassland, Ocean } from '@civ-clone/civ1-world/Terrains';
import Negotiation from '@civ-clone/core-diplomacy/Negotiation';
import Peace from '@civ-clone/base-diplomacy-declaration-peace/Peace';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import Talks, {
  TalksContext,
  registerTalkEvents,
} from '@civ-clone/ui-worker-client/Client/Talks';
import Unit from '@civ-clone/core-unit/Unit';
import World from '@civ-clone/core-world/World';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';

const OPTION = 'civ1-enhanced:talks-before-an-empty-city';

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
      'FAIL talksBeforeAnEmptyCity: stopped before the checks ran\n'
    );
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
    .sets.find(({ id }) => id === 'civ1-enhanced')!
    .load();

  defaultGame.rules.process(Added, us);

  let startPersonsTurn = (): void => {};

  // What stood where at each of the person's answers: who held the city being talked over, and the moves its
  //  visitor had left.
  let watched: { city: City; unit: Unit } | null = null;
  const seen: [boolean, number][] = [];

  // The person: takes the first answer, the one that costs nothing (#674), which accepts a peace offered.
  const person = Object.assign(Object.create(Client.prototype), {
    player: () => us,
    takeTurn: (): Promise<void> => {
      startPersonsTurn();

      return new Promise<void>(() => {});
    },
    chooseFromList: async (meta: any) => {
      if (meta.key() === 'negotiation.next-step' && watched !== null) {
        seen.push([watched.city.player() === us, watched.unit.moves().value()]);
      }

      return meta.choices()[0].value();
    },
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
    talksWith = (player: Player): Negotiation[] =>
      defaultGame.interactions
        .getByPlayers(us, player)
        .filter(
          (interaction): interaction is Negotiation =>
            interaction instanceof Negotiation
        ),
    atPeaceWith = (player: Player): boolean =>
      defaultGame.interactions
        .getByPlayers(us, player)
        .some(
          (interaction) => interaction instanceof Peace && interaction.active()
        ),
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
    // A city of the person's with nobody in it, and a computer player's Horseman `away` squares from it as its turn
    //  starts: beside it, or a step off, with the moves to step beside it and in.
    emptyCityBeside = (
      player: Player,
      x: number,
      name: string,
      away: number = 1
    ): { city: City; unit: Unit } => ({
      city: new City(us, world.get(x, 10), name, defaultGame.rules),
      unit: new Horseman(
        null,
        player,
        world.get(x + away, 10),
        defaultGame.rules
      ),
    });

  expect(
    'the option is on to start with',
    defaultGame.ruleSets.state(OPTION),
    'on'
  );

  // On: the meeting comes first.
  const first = computerPlayer(new Greek(), 5);

  watched = emptyCityBeside(first, 10, 'Roma');

  expect(
    'on: the computer player’s turn ends',
    await turnOf(first),
    'the person’s turn'
  );
  expect(
    'on: its unit beside the empty city brings a meeting about, once',
    talksWith(first).length,
    1
  );
  expect(
    'on: the meeting is held before the unit has moved, with the city still the person’s',
    [seen.length > 0, seen.every(([ours, moves]) => ours && moves === 2)],
    [true, true]
  );
  // What comes of the talks is the two players' doing: peace keeps the city, as a computer player takes nothing from
  //  a treaty partner.
  expect(
    'on: with peace made in the talks, the city is not taken',
    [atPeaceWith(first), watched.city.player() === us],
    [true, true]
  );

  // On, from a step away: the meeting comes between the step beside the city and the step in.
  seen.splice(0);

  const stepping = computerPlayer(new Babylonian(), 10);

  watched = emptyCityBeside(stepping, 15, 'Cumae', 2);

  expect(
    'on, a step away: the computer player’s turn ends',
    await turnOf(stepping),
    'the person’s turn'
  );
  expect(
    'on, a step away: the meeting is held once it is beside the city, with a move left and the city still the person’s',
    [
      talksWith(stepping).length,
      seen.length > 0,
      seen.every(([ours, moves]) => ours && moves === 1),
    ],
    [1, true, true]
  );
  expect(
    'on, a step away: with peace made, the city is not taken',
    [atPeaceWith(stepping), watched.city.player() === us],
    [true, true]
  );

  // Off: as in the original, no meeting, and the city is walked into.
  defaultGame.ruleSets.set(OPTION, false);
  seen.splice(0);

  const second = computerPlayer(new Greek(), 15);

  watched = emptyCityBeside(second, 20, 'Antium');

  expect(
    'off: the computer player’s turn ends',
    await turnOf(second),
    'the person’s turn'
  );
  expect(
    'off: no meeting is held, and the city is taken without a word',
    [talksWith(second).length, seen.length, watched.city.player() === second],
    [0, 0, true]
  );

  defaultGame.ruleSets.set(OPTION, true);

  // The person's side, through the client's own talks: a unit of theirs beside a computer player's empty city.
  const third = computerPlayer(new Greek(), 25),
    theirs = new City(third, world.get(30, 10), 'Sparta', defaultGame.rules),
    ours = new Warrior(null, us, world.get(29, 10), defaultGame.rules),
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
    } as unknown as TalksContext);

  watched = null;

  // Off: nobody is met beside an empty city, by a unit that has just moved there or as the turn starts.
  defaultGame.ruleSets.set(OPTION, false);
  talks.meetNeighboursOf(ours);

  expect('off: nobody is met there', talks.metOnTheWay.size, 0);

  talks.handOver();
  await talks.pending;

  expect(
    'off: and no talks are held as the turn starts',
    talksWith(third).length,
    0
  );

  // On: a unit that has just moved there meets the city's owner.
  defaultGame.ruleSets.set(OPTION, true);
  talks.meetNeighboursOf(ours);

  expect(
    'the person’s unit beside a computer player’s empty city meets its owner',
    [...talks.metOnTheWay].map((player) => player === third),
    [true]
  );

  talks.metOnTheWay.clear();

  // And one that stood there all along is met as the turn starts, with no move made.
  talks.handOver();
  await talks.pending;

  expect(
    'standing there as the turn starts, the talks are held, once',
    talksWith(third).length,
    1
  );

  talks.handOver();
  await talks.pending;

  expect(
    'and not again at the next hand-over, with the city still its owner’s',
    [talksWith(third).length, theirs.player() === third],
    [1, true]
  );

  // A ship or an aircraft that has moved beside one meets its owner too (#1916), through the client's own `unit:moved`
  //  listener, which a guard for land units there would stop.
  const dispose = registerTalkEvents(engine, {
    view: { owns: (player: Player) => player === us },
    transport: { send: () => {} },
    talks,
    automation: { enabled: false },
    isPerson: () => false,
  } as unknown as Parameters<typeof registerTalkEvents>[1]);

  [Trireme, Fighter].forEach((UnitType, i) => {
    const owner = computerPlayer(new Babylonian(), 30 + i * 3),
      x = 5 + i * 10;

    new City(owner, world.get(x, 22), `Coast-${i}`, defaultGame.rules);

    // The ship is at sea.
    world.get(x + 1, 22).setTerrain(new Ocean());

    talks.metOnTheWay.clear();
    engine.emit(
      'unit:moved',
      new UnitType(null, us, world.get(x + 1, 22), defaultGame.rules)
    );

    expect(
      `the person’s ${UnitType.name} beside a computer player’s empty city meets its owner`,
      [...talks.metOnTheWay].map((player) => player === owner),
      [true]
    );
  });

  dispose();

  expect('with nothing thrown', reported, []);

  finished = true;
};

run().then(
  () => {
    console.error = consoleError;

    if (failures.length > 0) {
      process.stderr.write(
        `FAIL talksBeforeAnEmptyCity (${
          failures.length
        } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS talksBeforeAnEmptyCity (${checks} checks)\n`);
    process.exit(0);
  },
  (error) => {
    failures.forEach((failure) => process.stderr.write(`${failure}\n`));
    reported.forEach((line) => process.stderr.write(`${line}\n`));

    process.stderr.write(
      `FAIL talksBeforeAnEmptyCity: ${error?.stack ?? error}\n`
    );
    process.exit(1);
  }
);
