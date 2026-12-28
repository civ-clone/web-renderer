// A civilization watched loses its last city, and that defeats it (#1854): the capture disbands the units the city
//  supported, which is what defeats it, before the city is said to be lost. The watcher is told of the city, and of
//  the gold it gave up, though the view is made again without the civilization; and is told once, whoever else is
//  watched. By the real Civ1 rules, played through the `Observer` itself.
//
// And what a view of several is sent as one of them changes (#1860): that one's cities, whoever the view is shaped as.
//
// And whose embassies a view has (#2077): a view of several has any of theirs, and the whole map all of them.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import {
  Babylonian,
  Greek,
  Roman,
} from '@civ-clone/library-civilization/Civilizations';
import { Grassland } from '@civ-clone/library-world/Terrains';
import {
  unionView,
  worldView,
} from '@civ-clone/ui-worker-client/ObserverViews';
import Added from '@civ-clone/core-player/Rules/Added';
import City from '@civ-clone/core-city/City';
import Client from '@civ-clone/core-client/Client';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import { Despotism, Monarchy } from '@civ-clone/library-government/Governments';
import GameState from '@civ-clone/ui-client/game/GameState';
import GameResult from '@civ-clone/core-turn-based-game/GameResult';
import Embassy from '@civ-clone/base-unit-action-establish-embassy/Embassy';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Gold } from '@civ-clone/civ1-city/Yields';
import Observer from '@civ-clone/ui-worker-client/Observer';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import { Warrior } from '@civ-clone/library-unit/Units';
import World from '@civ-clone/core-world/World';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import pluginSets from '../../src/js/pluginSets';
import registries from '@civ-clone/ui-worker-client/Client/registries';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (
  description: string,
  actual: unknown,
  expected: unknown
): void => {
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
      'FAIL observerDefeat: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

const run = async (): Promise<void> => {
  const { cityGrowth, clients, interactions, players, rules, turn, units } =
      defaultGame,
    world = await new World(
      new FillGenerator(20, 40, Grassland),
      rules,
      defaultGame.landMasses
    ).build();

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ1')!
    .load();

  const addPlayer = (CivilizationType: new () => any): Player => {
      const player = new Player(rules);

      players.register(player);
      clients.register(new Client(player));

      const known = new PlayerWorld(player, world, rules);

      known.register(...world.tiles());
      defaultGame.playerWorlds.register(known);
      player.setCivilization(new CivilizationType());

      if (defaultGame.playerResearch.getBy('player', player).length === 0) {
        rules.process(Added, player);
      }

      defaultGame.playerGovernments.getByPlayer(player).set(new Despotism());

      return player;
    },
    addCity = (player: Player, x: number, y: number, name: string): City => {
      const city = new City(player, world.get(x, y), name, rules);

      // Three people: a city of 1 is destroyed when it's captured.
      cityGrowth.getByCity(city).grow();
      cityGrowth.getByCity(city).grow();

      return city;
    },
    captor = addPlayer(Roman),
    // Before the one to be defeated, so a view of both is shaped as this one.
    other = addPlayer(Greek),
    victim = addPlayer(Babylonian);

  addCity(captor, 5, 5, 'Rome');
  addCity(other, 30, 5, 'Athens');

  // A game played on after an ending: one's own destruction then ends it for a person, and never for a watcher.
  const ended = new GameResult('retired', null, 1);

  ended.completeScoring();
  registries.gameResults.register(ended);

  const last = addCity(victim, 15, 5, 'Babylon'),
    // Supported by the city, and away from it: disbanded as it's captured, which is what defeats them.
    unit = new Warrior(last, victim, world.get(17, 5), rules);

  if (!units.includes(unit)) {
    units.register(unit);
  }

  defaultGame.playerTreasuries.getByPlayerAndType(victim, Gold).add(100);
  turn.increment();

  // What the page is sent, in order: each view's `gameData`, by whose game it is, and each notice, by its key.
  const sent: string[] = [],
    // The classes of what each notice carries.
    carried = new Set<string>(),
    observer = new Observer({
      receive: () => () => {},
      receiveOnce: () => () => {},
      reply: () => {},
      request: () => new Promise(() => {}),
      send: (channel: string, data: any) => {
        const plain = JSON.parse(JSON.stringify(data ?? null)),
          root = plain?.objects?.[plain.hierarchy?.['#ref']];

        if (channel === 'gameNotification') {
          sent.push(root?.key ?? plain?.key);
          Object.values<any>(plain.objects ?? {}).forEach(({ _ }) =>
            carried.add(_)
          );
        } else if (channel === 'observer') {
          sent.push(
            `observer ${
              plain.view.kind === 'world'
                ? 'world'
                : plain.view.playerIds.map(nameOf).join('+')
            }`
          );
        } else if (channel === 'gameData' || channel === 'gameOver') {
          sent.push(channel);
        }
      },
    } as any),
    nameOf = (id: string): string =>
      [captor, victim, other]
        .find((player) => player.id() === id)
        ?.civilization().constructor.name ?? id;

  observer.observe({
    kind: 'players',
    playerIds: [victim.id(), other.id()],
  });
  sent.splice(0);

  // As the observer has it at each turn's end. Nothing has said these cities changed, as a turn's production doesn't.
  // One of them was the first's, and captured since: its founder is sent with it.
  const taken = addCity(other, 30, 12, 'Sparta');

  taken.transfer(victim);

  let page: GameState | null = null;

  const patches: object[] = [],
    both = unionView([other, victim], registries),
    refreshed = new DataTransferClient(
      other,
      {
        receive: () => () => {},
        receiveOnce: () => () => {},
        send: (channel: string, data: any) => {
          const plain = JSON.parse(JSON.stringify(data ?? null));

          if (channel === 'gameData') {
            page = new GameState(plain, {
              frames: { request: () => 0, cancel: () => {} },
              tiles: { queueTile: () => {}, setTiles: () => {} },
            });
          } else if (channel === 'gameDataPatch') {
            patches.push(...plain);
            page?.applyPatches(plain);
          }
        },
      } as any,
      { automationEnabled: true, readOnly: true, view: both.view }
    );

  refreshed.initialData();
  patches.splice(0);

  const progress = defaultGame.cityBuilds.getByCity(last).progress(),
    // What the page holds: the first's own map, and what the other's cities have built of their items.
    held = () => {
      const { player } = page!.data();

      return [
        player.world.tiles.length,
        player.world.tiles
          .flatMap(({ city }) =>
            city?.player.id === victim.id() ? [city] : []
          )
          .map((city) => [city.name, city.build.progress.value])
          .sort(),
      ];
    },
    before = held();

  progress.add(7);
  refreshed.refresh();

  const after = held();

  const turnsEnd = patches.splice(0);

  // What each change to one of them sends, sent at once: the cities in full, by name, and whose list of cities.
  const sentFor = (change: () => void): [string[], string[]] => {
      refreshed.flush();
      patches.splice(0);
      change();
      refreshed.flush();

      const names = [other, victim, captor]
          .flatMap((player) => defaultGame.cities.getByPlayer(player))
          .filter((city) =>
            patches.some(
              (patch: any) =>
                patch[city.id()]?.value?.objects?.[city.id()]?.build
            )
          )
          .map((city) => city.name())
          .sort(),
        lists = [other, victim].filter((player) =>
          patches.some((patch: any) => patch[player.id()]?.index === 'cities')
        );

      return [names, lists.map((player) => nameOf(player.id()))];
    },
    emit = (event: string, ...args: unknown[]) =>
      sentFor(() => defaultGame.engine.emit(event, ...args)),
    governmentOf = (player: Player) =>
      defaultGame.playerGovernments.getByPlayer(player),
    changes = [
      emit('palace:changed', other),
      emit('palace:changed', victim),
      sentFor(() => governmentOf(other).set(new Monarchy())),
      sentFor(() => governmentOf(victim).set(new Monarchy())),
      emit('world:global-warming', 1, [world.get(0, 0)]),
      // The second's list has changed, as well as the captor's, who isn't watched.
      emit('city:captured', taken, captor, victim),
      emit('city:transferred', taken, victim, other),
    ];

  // A unit bribed (#1860): the second's list of units, on the page, as it's bribed from a rival, by one, from the first
  //  watched and by them.
  const spy = new Warrior(null, captor, world.get(17, 7), rules),
    listed = () => {
      refreshed.flush();

      const { units } = page!
        .data()
        .player.world.tiles.flatMap(({ city }) => (city ? [city] : []))
        .find(({ name }) => name === 'Babylon')!.player as any;

      return units
        .filter((held: any) => held?.id === spy.id())
        .map((held: any) => [held._, held.player.id === victim.id()]);
    },
    bribes = [captor, victim, captor, victim, other].map((player, index) => {
      if (index > 0) {
        spy.transfer(player);
      }

      return listed();
    });

  refreshed.dispose();
  both.dispose();
  taken.transfer(other);

  expect(
    'a turn’s end brings the page every civilization’s cities up to date, one founded by the first watched among them, and keeps its map',
    [before, after],
    [
      [
        world.entries().length,
        [
          ['Babylon', 0],
          ['Sparta', 0],
        ],
      ],
      [
        world.entries().length,
        [
          ['Babylon', 7],
          ['Sparta', 0],
        ],
      ],
    ]
  );

  expect(
    'a change to one civilization watched sends its own cities, and not the first’s in their place (#1860); and one to the world, everyone’s',
    changes,
    [
      [['Athens'], []],
      [['Babylon', 'Sparta'], []],
      [['Athens'], []],
      [['Babylon', 'Sparta'], []],
      [['Athens', 'Babylon', 'Sparta'], []],
      [['Babylon', 'Sparta'], ['Babylonian']],
      [['Athens', 'Babylon', 'Sparta'], ['Babylonian']],
    ]
  );

  expect(
    'a unit bribed by a civilization watched that isn’t the first joins its units, in full, and one bribed from it leaves them',
    bribes,
    [[], [['Warrior', true]], [], [['Warrior', true]], []]
  );

  const sentOf = (player: Player): any[] =>
      turnsEnd.flatMap((patch: any) =>
        patch[player.id()]?.value?.objects ? [patch[player.id()].value] : []
      ),
    [theirs] = sentOf(victim);

  expect(
    'a turn’s end sends each civilization watched once, with its cities in full',
    [
      sentOf(other).some(({ objects }) => objects[other.id()]),
      sentOf(victim).length,
      typeof theirs?.objects[last.id()]?.name,
      theirs?.objects[last.id()]?.build !== undefined,
    ],
    [true, 1, 'string', true]
  );
  expect(
    'and without the map, which the page has, or their actions, which nobody watching can take',
    [
      JSON.stringify(theirs).includes('"PlayerTile"'),
      Object.keys(theirs.objects).some((id) => id.startsWith('PlayerWorld')),
      'actions' in theirs.objects[victim.id()],
    ],
    [false, false, false]
  );

  const order: string[] = [];

  // What the changes above told the watcher.
  sent.splice(0);

  ['city:plundered', 'player:defeated', 'city:lost'].forEach((event) =>
    defaultGame.engine.on(event, () => order.push(event))
  );

  last.capture(captor);

  expect(
    'the capture defeats the civilization before the city is said to be lost',
    [order, players.includes(victim)],
    [['city:plundered', 'player:defeated', 'city:lost'], false]
  );

  // Told once the engine call is over.
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(
    'the watcher is told of the defeat, the city and its gold, once each, and then sees the game as the other does',
    sent,
    [
      'Player.defeated.unknown',
      'City.captured-from-us',
      'City.plundered',
      'observer Greek',
      'gameData',
    ]
  );

  expect(
    'and no notice carries what its civilization knows of the map',
    [
      carried.has('City'),
      carried.has('PlayerWorld'),
      carried.has('PlayerTile'),
    ],
    [true, false, false]
  );

  // A civil war's rebels (#2077): given a government as they join, and then the loser's, with an embassy with them
  //  by then under Civ2's rules.
  const rebels = addPlayer(Roman);

  interactions.register(new Embassy(other, rebels, rules) as never);
  sent.splice(0);

  const rebelGovernment = defaultGame.playerGovernments.getByPlayer(rebels);

  rebelGovernment.set(new Monarchy());

  const splitting = sent.splice(0);

  turn.increment();
  rebelGovernment.set(new Despotism());

  expect(
    'rebels are not said to change their government as they split off, but are from the next turn',
    [splitting, sent],
    [[], ['Player.government-changed']]
  );

  observer.dispose();

  // Embassies.
  const embassyWithCaptor = new Embassy(other, captor, rules);

  interactions.register(embassyWithCaptor as never);

  const third = addPlayer(Babylonian),
    views = [
      unionView([third, other], registries),
      unionView([captor, third], registries),
      worldView(captor, registries),
    ];

  expect(
    'a view of several has the embassies of any of them, and the whole map has everyone’s',
    views.map(({ view }) =>
      [captor, other, third].map((host) => view.hasEmbassy(host))
    ),
    [
      [true, false, false],
      [false, false, false],
      [true, true, true],
    ]
  );
  views.forEach(({ dispose }) => dispose());

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL observerDefeat (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS observerDefeat (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL observerDefeat: ${error?.stack ?? error}\n`);
  process.exit(1);
});
