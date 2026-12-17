// A civilization that loses its capital splits in civil war (#125). In a seeded game with the plugins the game is
//  built with, on turn 2, with the first player made a person's and given a capital of size 4 and four more cities,
//  a Warrior in each:
//  - with Civ1 Enhanced's option unticked, as v474.05, a computer player's empire that outranks the person splits
//    when its capital is taken, the cities `rebelCitiesOf` names going over, and the person's empire doesn't;
//  - with it on, as a game starts, the person's does when the second player takes the capital again: a new civilization joins the
//    game with a computer player's client, and takes some of the cities with their units, half the gold, the
//    government and the advances; the person keeps the rest; each side has a Palace; the two have met, with no
//    treaty and the rebels holding a grudge (#398), and the rebels have met nobody else;
//  - the person's rule set tells of it (`civ1Rules.notifications`).
//  - then the world warms (#365), forced: land changes, the person is told and the page is sent the squares it knows;
//    the loaded game still counts that warming, and warms again.
// The game is then saved, as the worker saves it, and loaded in a second process (loading needs an engine that has
//  not started a game), through the renderer's own load path: the civilization that joined mid-game is there with
//  its cities, Palace, gold and contact, and starts a turn.
//
//   node tools/run-suite.js engine civilWar -- --save <file>
//   node tools/run-suite.js engine civilWar -- --load <file>
//  (`npm run test:civil-war` runs both, `tools/civil-war.js`.)

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import { config } from './lib/seed';
import './lib/spawnedClients';

import { CIVIL_WAR_BY_CAPTOR } from '@civ-clone/civ1-enhanced/RuleSets';
import City from '@civ-clone/core-city/City';
import DataObject, { ObjectMap } from '@civ-clone/core-data-object/DataObject';
import applyDataPatches from '@civ-clone/ui-client/lib/applyDataPatches';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import End from '@civ-clone/core-turn-based-game/Rules/End';
import { reconstituteData } from '@civ-clone/core-data-client/reconstituteData';
import Client from '@civ-clone/core-client/Client';
import { Palace } from '@civ-clone/library-city/CityImprovements';
import Player from '@civ-clone/core-player/Player';
import { SaveGame } from '@civ-clone/core-save-game/SaveGame';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import Tile from '@civ-clone/core-world/Tile';
import TurnStart from '@civ-clone/core-player/Rules/TurnStart';
import WorkedTile from '@civ-clone/core-city/WorkedTile';
import { Warrior } from '@civ-clone/civ1-unit/Units';
import { defaultGame as g } from '@civ-clone/core-game/defaultGame';
import {
  globalWarmingState,
  setGlobalWarmingState,
} from '@civ-clone/base-global-warming/lib/state';
import { goldOf, rebelCitiesOf } from '@civ-clone/civ1-game-end/lib/civilWar';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import isBarbarian from '@civ-clone/base-civilization-barbarian/isBarbarian';
import { plugins } from '../../src/js/plugins';
import { readFileSync, writeFileSync } from 'fs';
import { registerClasses } from '@civ-clone/core-save-game/registerClasses';
import { restoreGame } from '@civ-clone/ui-worker-client/loadGame';
import { save } from '@civ-clone/core-save-game/save';

const mode = process.argv.includes('--load') ? 'load' : 'save';
const file = process.argv[process.argv.indexOf(`--${mode}`) + 1]!;
const name = `civilWar${mode === 'load' ? ' (loaded)' : ''}`;

const OTHERS = ['One', 'Two', 'Three', 'Four'];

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

const fail = (reason: string, error?: unknown): never => {
  process.stderr.write(
    `FAIL ${name}: ${reason}\n${
      error instanceof Error ? error.stack : String(error ?? '')
    }\n`
  );
  process.exit(1);

  throw new Error(reason);
};

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL ${name}: stopped before the checks ran\n`);
    process.exitCode = 1;
  }
});

const report = (summary: string): void => {
  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL ${name} (${failures.length} of ${checks})\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  console.log(`PASS ${name} (${checks} checks: ${summary})`);
  process.exit(0);
};

// The civilizations, without the barbarians.
const players = (): Player[] =>
  g.players.entries().filter((player) => !isBarbarian(player));

const cityNamed = (cityName: string): City => {
  const city = g.cities.entries().find((city) => city.name() === cityName);

  return city ?? fail(`there is no city called ${cityName}`);
};

const palaceCities = (player: Player): string[] =>
  g.cities
    .getByPlayer(player)
    .filter((city) =>
      g.cityImprovements
        .getByCity(city)
        .some((improvement) => improvement instanceof Palace)
    )
    .map((city) => city.name());

const dealings = (a: Player, b: Player): string[] =>
  g.interactions
    .getByPlayers(a, b)
    .map((interaction) => interaction.constructor.name);

// The two sides of the split, by who holds the four cities that weren't taken: the loyal side first (it is the
//  earlier player).
const sides = (cityNames: string[] = OTHERS): [Player, Player] => {
  const owners = players().filter((player) =>
    cityNames.some((cityName) => cityNamed(cityName).player() === player)
  );

  if (owners.length !== 2) {
    fail(`the four cities are held by ${owners.length} civilizations`);
  }

  return owners as [Player, Player];
};

// What a side holds, as the save must keep it.
const holdings = (player: Player) => ({
  cities: OTHERS.filter((cityName) => cityNamed(cityName).player() === player),
  gold: goldOf(g, player),
  palaces: palaceCities(player).length,
  // Each of the four cities it holds has its Warrior still, and every unit in any city of its own is its own.
  garrisons:
    OTHERS.map(cityNamed)
      .filter((city) => city.player() === player)
      .every((city) =>
        g.units
          .getByTile(city.tile())
          .some((unit) => unit instanceof Warrior && unit.player() === player)
      ) &&
    g.cities
      .getByPlayer(player)
      .every((city) =>
        g.units.getByTile(city.tile()).every((unit) => unit.player() === player)
      ),
});

// Global warming (#365), forced: the level is set as high as it goes for the round before this one, and the round's
//  `End` rules are run, as the last player's turn ending would. Returns the terrain of every land square before it, to
//  count what changed.
const warm = (): { before: Map<Tile, string>; changed: Tile[] } => {
  const squares = g.landMasses
      .entries()
      .flatMap((landMass) => landMass.tiles()),
    before = new Map<Tile, string>(
      squares.map((tile) => [tile, tile.terrain().constructor.name])
    );

  setGlobalWarmingState(
    {
      level: 99,
      warmings: globalWarmingState(g.pendingEffects).warmings,
      turn: g.turn.value() - 1,
    },
    g.pendingEffects
  );

  g.rules.process(End, g.turn);

  return {
    before,
    changed: squares.filter(
      (tile) => tile.terrain().constructor.name !== before.get(tile)
    ),
  };
};

class Person extends Client {}

// What the person's real client sends the page: its notices, and how many patches of the game's data.
// The game as the person's page holds it: what the first handover sends, with every patch since applied.
const page: ObjectMap = { hierarchy: {}, objects: {} };

const sent: { notices: any[]; patches: number; errors: unknown[] } = {
    notices: [],
    patches: 0,
    errors: [],
  },
  transport = {
    receive: () => () => false,
    receiveOnce: () => () => undefined,
    send: (channel: string, data: any): void => {
      if (channel === 'gameNotification') {
        sent.notices.push(reconstituteData(JSON.parse(JSON.stringify(data))));
      }

      // Round-tripped, as `postMessage` would, and kept as the page keeps it (`GameState`).
      if (channel === 'gameData') {
        Object.assign(
          page,
          JSON.parse(
            JSON.stringify(
              data instanceof DataObject ? data.toPlainObject() : data
            )
          )
        );
      }

      if (channel === 'gameDataPatch') {
        applyDataPatches(page, JSON.parse(JSON.stringify(data)), {
          changed: () => {},
        });

        if (data.length > 0) {
          sent.patches++;
        }
      }

      if (channel === 'workerError') {
        sent.errors.push(data);
      }
    },
  };

const playSave = async (): Promise<void> => {
  const [first, second, third] = players() as [Player, Player, Player];

  // The first player is a person's.
  clientRegistryInstance.unregister(
    ...clientRegistryInstance.getBy('player', first)
  );
  clientRegistryInstance.register(new Person(first));

  const site = (near: Tile): Tile =>
    near
      .map()
      .entries()
      .find(
        (tile) =>
          tile.isLand() &&
          g.cities
            .entries()
            .every((other: City) => other.tile().distanceFrom(tile) >= 4)
      ) ?? fail('there is no room for another city');

  const [anyUnit] = g.units.entries();
  const near = (
    g.cities.entries()[0] ??
    anyUnit ??
    fail('nothing on the map')
  ).tile();

  const capital = new City(first, site(near), 'Capital'),
    others = OTHERS.map((cityName) => new City(first, site(near), cityName)),
    // A computer player's empire, the same.
    THEIRS = ['A1', 'A2', 'A3', 'A4'],
    theirCapital = new City(third, site(near), 'Their capital'),
    theirs = THEIRS.map((cityName) => new City(third, site(near), cityName));

  [capital, ...others].forEach((city) => new Warrior(city, first, city.tile()));
  theirs.forEach((city) => new Warrior(city, third, city.tile()));
  [capital, theirCapital].forEach((city) => {
    [1, 2, 3].forEach(() => g.cityGrowth.getByCity(city).grow());
    new Palace(city);
  });

  // The computer player far the richest, then the person, so each is stronger than those after it.
  g.playerTreasuries
    .getByPlayer(third)
    .forEach((treasury) => treasury.add(12800));
  g.playerTreasuries
    .getByPlayer(first)
    .forEach((treasury) => treasury.add(6400));

  const known = g.playerResearch
    .getByPlayer(first)
    .complete()
    .map((advance) => advance.constructor.name)
    .sort();

  g.ruleSets.set(CIVIL_WAR_BY_CAPTOR, false);

  // As v474.05: a computer player that outranks the person.
  const toRebel = rebelCitiesOf(g, third, theirCapital)
    .map((city) => city.name())
    .sort();
  let before = players().length;

  theirCapital.capture(second);

  const [, theirRebels] = sides(THEIRS);

  expect(
    "with the option unticked, as v474.05, a computer player's empire that outranks the person splits, and the cities picked go over",
    [
      players().length,
      players().indexOf(theirRebels) >= before,
      THEIRS.filter(
        (cityName) => cityNamed(cityName).player() === theirRebels
      ).sort(),
      toRebel.length > 0 && toRebel.length < THEIRS.length,
      g.cities.getByPlayer(third).length > 0,
    ],
    [before + 1, true, toRebel, true, true]
  );

  before = players().length;
  capital.capture(second);

  expect(
    "with the option unticked, a person's empire doesn't split",
    [players().length, others.every((city) => city.player() === first)],
    [before, true]
  );

  // The capital is the person's again, as it was, for the option on.
  capital.transfer(first);
  new Warrior(capital, first, capital.tile());
  new Palace(capital);
  g.ruleSets.set(CIVIL_WAR_BY_CAPTOR, true);
  // The captor has plundered the computer player's capital since: the person is the stronger of the two again.
  g.playerTreasuries
    .getByPlayer(first)
    .forEach((treasury) => treasury.add(32000));

  // The person plays through the real client from here, so that what the page is sent is what a game sends it.
  clientRegistryInstance.unregister(
    ...clientRegistryInstance.getBy('player', first)
  );
  const person = new DataTransferClient(first, transport as any);

  clientRegistryInstance.register(person);

  // Each of the others works a square two from it, as the person has seen, which no unit and no neighbour's patch
  //  sends (#645).
  const farWorked = others.map((city): [City, Tile] => {
    const tile = city
      .tiles()
      .entries()
      .find(
        (tile: Tile) =>
          tile.distanceFrom(city.tile()) >= 2 && !g.workedTiles.getByTile(tile)
      )!;

    g.playerWorlds.getByPlayer(first).register(tile);
    g.workedTiles.register(new WorkedTile(tile, city));

    return [city, tile];
  });

  // The page is sent the game as it stands, so that the split reaches it as patches. Nothing is awaited from here
  //  until the page has been read: the turn the first player's computer client had begun would play on.
  person.initialData();
  // What setting this up queued goes now, so that only the split's own patches can send it again.
  person.flush();

  const sentBefore = sent.patches,
    gold = goldOf(g, first);

  capital.capture(second);
  person.flush();

  // The page, patched: the person's own cities, and who it shows holding each of the five squares.
  const held = (value: any): any =>
      value?.['#ref'] ? page.objects[value['#ref']] : value,
    shownHolding = (city: City): string | undefined =>
      held(
        held(
          held(
            held(
              page.objects[
                g.playerWorlds.getByPlayer(first).getByTile(city.tile())!.id()
              ]
            )?.city
          )?.player
        )?.civilization
      )?._,
    // Whose city the page says works a square, as it says who holds one.
    shownWorking = (tile: Tile): string | undefined =>
      held(
        held(
          held(
            held(
              page.objects[
                g.playerWorlds.getByPlayer(first).getByTile(tile)!.id()
              ]
            )?.workedBy
          )?.player
        )?.civilization
      )?._,
    civilizationOf = (player: Player): string =>
      player.civilization().constructor.name;

  const pageShows = [
      sent.patches > sentBefore,
      (held(page.objects[first.id()])?.cities ?? [])
        .map((city: any) => city['#ref'] ?? city.id)
        .sort(),
      [capital, ...OTHERS.map(cityNamed)].map(shownHolding),
      farWorked.map(([, tile]) => shownWorking(tile)),
    ],
    gameHas = [
      true,
      g.cities
        .getByPlayer(first)
        .map((city) => city.id())
        .sort(),
      [capital, ...OTHERS.map(cityNamed)].map((city) =>
        civilizationOf(city.player())
      ),
      farWorked.map(([city]) => civilizationOf(city.player())),
    ];

  // The capital fell outside the person's turn, so the notice waits for their own: it is handed over, and never
  //  ended, as nothing answers.
  void person.takeTurn();

  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(
    'the capital is taken, and a new civilization has joined the game',
    [capital.player() === second, players().length],
    [true, before + 1]
  );

  const [loyal, rebels] = sides();

  expect(
    'the person keeps some of the cities, and a civilization new to the game takes the rest',
    [
      loyal === first,
      players().indexOf(rebels) >= before,
      holdings(loyal).cities.length + holdings(rebels).cities.length,
      holdings(rebels).cities.length > 0,
    ],
    [true, true, 4, true]
  );

  expect(
    "the person still plays the loyal side, and the rebels have a computer player's client",
    [
      clientRegistryInstance
        .getBy('player', first)
        .map((client) => client instanceof DataTransferClient),
      clientRegistryInstance
        .getBy('player', rebels)
        .map((client) => client instanceof SimpleAIClient),
    ],
    [[true], [true]]
  );

  expect(
    "the person's page is patched: its own cities are the ones it kept, the capital is its captor's, and the rebels, new to the page, hold theirs, with the squares each works, two away too",
    pageShows,
    gameHas
  );

  const civilWarNotice = sent.notices.find(({ key }) => /civil-war/.test(key));

  expect(
    "the person's client tells them of the civil war, with the rebels named and the cities counted, and patches the page",
    [
      civilWarNotice?.key,
      civilWarNotice?.data?.rebels?.civilization?._ ===
        rebels.civilization().constructor.name,
      civilWarNotice?.data?.count,
      sent.patches > 0,
      sent.errors,
    ],
    ['Player.civil-war-ours', true, holdings(rebels).cities.length, true, []]
  );

  expect(
    'the rebels take half the gold, the government and every advance, and each side has a Palace and its garrisons',
    [
      goldOf(g, rebels),
      g.playerGovernments.getByPlayer(rebels).current()?.constructor.name,
      g.playerResearch
        .getByPlayer(rebels)
        .complete()
        .map((advance) => advance.constructor.name)
        .sort(),
      holdings(loyal).palaces,
      holdings(rebels).palaces,
      holdings(loyal).garrisons,
      holdings(rebels).garrisons,
    ],
    [
      Math.floor(gold / 2),
      g.playerGovernments.getByPlayer(first).current()?.constructor.name,
      known,
      1,
      1,
      true,
      true,
    ]
  );

  expect(
    'the two sides have met, with no treaty and a grudge, and each has seen the other’s cities as they changed hands (#955), and the rebels have met nobody else',
    [dealings(rebels, loyal), dealings(rebels, second)],
    [['Sighting', 'Sighting', 'Contact', 'Vendetta'], []]
  );

  const { civ1Rules } = await import('@civ-clone/ui-rules-civ1');

  expect(
    'Civilization’s rule set tells of a civil war, and of global warming',
    civ1Rules.notifications?.map(([event]) => event),
    ['player:civil-war', 'world:global-warming-warning', 'world:global-warming']
  );

  // How near the world is to warming, as the status display's sun shows it (#365): handed over with the player, none
  //  while nothing warms; a stage once the level rises, as the next hand-over would send it.
  const handedOver = held(page.objects[first.id()]) ?? {},
    levelBefore = globalWarmingState(g.pendingEffects);

  setGlobalWarmingState({ ...levelBefore, level: 9 }, g.pendingEffects);

  const risen = (first.toPlainObject() as ObjectMap).objects[first.id()]
    ?.warming;

  setGlobalWarmingState(levelBefore, g.pendingEffects);

  expect(
    "the player is handed over with no sun while nothing warms, and a stage once the level's risen",
    ['warming' in handedOver, handedOver.warming, risen],
    [true, null, 2]
  );

  // Global warming under Civilization's rules (#365), through the same client: the world warms, the person is told,
  //  and the squares it changed reach the page.
  const noticesBefore = sent.notices.length,
    patchesBefore = sent.patches,
    warming = warm();

  person.flush();
  await new Promise((resolve) => setTimeout(resolve, 50));

  const shownTerrain = (tile: Tile): string | undefined => {
    const shown = g.playerWorlds.getByPlayer(first).getByTile(tile);

    return shown === null || shown === undefined
      ? undefined
      : held(held(page.objects[shown.id()])?.terrain)?._;
  };

  expect(
    'the world warms: land changes, the count is kept with the level back at 0, the person is told, and the page shows the changed squares it knows as they now are',
    [
      warming.changed.length > 0,
      {
        level: globalWarmingState(g.pendingEffects).level,
        warmings: globalWarmingState(g.pendingEffects).warmings,
      },
      sent.notices
        .slice(noticesBefore)
        .map((notice) => notice.key)
        .filter((key: string) => /global-warming/.test(key)).length,
      sent.patches > patchesBefore,
      warming.changed.some((tile) => shownTerrain(tile) !== undefined),
      warming.changed
        .map((tile) => [shownTerrain(tile), tile.terrain().constructor.name])
        .filter(([shown, real]) => shown !== undefined && shown !== real),
    ],
    [true, { level: 0, warmings: 1 }, 1, true, true, []]
  );

  writeFileSync(
    file,
    JSON.stringify({
      game: save(g, { name: 'civilWar' }),
      holdings: [holdings(loyal), holdings(rebels)],
    })
  );

  report(
    `a person's empire split when the option is on, ${holdings(
      rebels
    ).cities.join(' and ')} to a new computer player, saved`
  );
};

const playLoad = (): void => {
  const saved = JSON.parse(readFileSync(file, 'utf8')) as {
    game: SaveGame;
    holdings: unknown[];
  };

  restoreGame(
    saved.game,
    (player: Player): SimpleAIClient => new SimpleAIClient(player),
    plugins
  );

  const [loyal, rebels] = sides(),
    capital = cityNamed('Capital');

  expect(
    'loaded: each side holds what it held, the civilization that joined mid-game too',
    [holdings(loyal), holdings(rebels)],
    saved.holdings
  );

  expect(
    'loaded: the two sides have met, with no treaty and a grudge, each has seen the other’s cities (#955), and the rebels have still met nobody else',
    [dealings(rebels, loyal), dealings(rebels, capital.player())],
    [['Sighting', 'Sighting', 'Contact', 'Vendetta'], []]
  );

  expect(
    'loaded: every civilization has a client, and the rule sets are sound',
    [
      players().map(
        (player) => clientRegistryInstance.getBy('player', player).length
      ),
      g.ruleSets.validate(),
    ],
    [players().map(() => 1), []]
  );

  // The warming before the save is still counted, and the loaded game warms again (#365).
  const warmingsLoaded = globalWarmingState(g.pendingEffects).warmings,
    warming = warm();

  expect(
    'loaded: the warming is still counted, and the world warms a second time',
    [
      warmingsLoaded,
      globalWarmingState(g.pendingEffects).warmings,
      warming.changed.length > 0,
    ],
    [1, 2, true]
  );

  g.rules.process(TurnStart, rebels);

  expect(
    'loaded: the rebels start a turn with their cities',
    holdings(rebels).cities,
    (saved.holdings[1] as { cities: string[] }).cities
  );

  report('all as saved, and the rebels start a turn');
};

process.on('uncaughtException', (error) => fail('uncaught exception', error));
process.on('unhandledRejection', (error) => fail('unhandled rejection', error));

if (mode === 'load') {
  import('../../src/js/plugins')
    .then(playLoad)
    .catch((error) => fail('could not load the game', error));
} else {
  let stopped = false;
  const LOOP = [
    'player:turn-end',
    'player:turn-start',
    'turn:end',
    'turn:start',
  ];
  const emitDirect = engine.emit.bind(engine);

  // The scenario runs as turn 2 starts; nothing after it is played.
  engine.emit = (event: string, ...args: any[]): void => {
    if (stopped && LOOP.includes(event)) {
      return;
    }

    emitDirect(event, ...args);
  };

  engine.on('turn:start', (turn: number): void => {
    if (stopped || turn < 2) {
      return;
    }

    stopped = true;

    playSave().catch((error) =>
      fail('the scenario could not be played', error)
    );
  });

  engine.on('engine:start', (): void => {
    engine.registerPlugins(plugins);
    registerClasses(g);
  });

  engine.on('engine:start', (): void => {
    new Array(Math.max(3, config.players)).fill(0).forEach((): void => {
      const player = new Player();

      g.players.register(player);
      clientRegistryInstance.register(new SimpleAIClient(player));
    });
  });

  engine.setOption('players', Math.max(3, config.players));
  engine.setOption('height', config.height);
  engine.setOption('width', config.width);
  engine.start();

  import('../../src/js/plugins')
    .then(() => engine.emit('plugins:load:end'))
    .catch((error) => fail('failed to load plugins', error));
}
