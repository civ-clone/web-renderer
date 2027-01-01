// What Civ2's rules send the interface about its cities (M2c, #1007), with the civ2 set loaded as a game loads it and
//  rules-civ2's AdditionalData registered:
//
// - the citizens' moods worked out in Civ2's stages, with the counts after each (`citizens.stages`), and the worker
//   rules' `citizenMoods` from the same calculator;
// - what each square in a city's radius yields it (`squareYields`): a Harbour's ocean square differs from its own;
// - the city's style row and citizens' row by its owner's advances, and a capital drawn larger (`style`);
// - the player's age (`era`, D9): the citizens' row, a rival's on its stand-in;
// - the specialists the city may have (`specialistsAvailable`: Entertainers only below size 5);
// - the gold Capitalization makes (`goldPerTurn`), and the build list's progress after a change (`buildItemDetails`):
//   a person's change across categories halves it, and changing back the same turn restores it;
// - the Auto mode (`autoMode`), and the worker rules' `autoBuild` putting a city on Auto in a mode;
// - a rival's city, sent as a stand-in, with its style;
// - whether a city is walled (#688, #1069): City Walls, or its owner's Great Wall, a rival's too;
// - a person's new city starting on the best defender it can build, and building it again once finished, and a
//   computer player's building nothing (#1828);
// - an obsolete unit's replacement, a captured city's build, and meeting the owner of an empty city (#2422).

import './lib/seed';
import { instance as playerTreasuryRegistryInstance } from '@civ-clone/core-treasury/PlayerTreasuryRegistry';
import '@civ-clone/ui-worker-client/Game';
import {
  Alphabet,
  Automobile,
  CeremonialBurial,
  Corporation,
  Electronics,
  Feudalism,
  Gunpowder,
  Industrialization,
  Invention,
  Metallurgy,
  Philosophy,
} from '@civ-clone/civ2-science/Advances';
import {
  CityWalls,
  Harbour,
  Palace,
  Temple,
} from '@civ-clone/civ2-city-improvement/CityImprovements';
import { Grassland, Ocean } from '@civ-clone/civ2-world/Terrains';
import { Musketman, Settlers, Warrior } from '@civ-clone/civ2-unit/Units';
import { defenders as civ2Defenders } from '@civ-clone/civ2-unit/registerRules';
import PlayerPatches from '@civ-clone/ui-worker-client/Client/PlayerPatches';
import ActionsState from '@civ-clone/ui-worker-client/Client/ActionsState';
import { stubView } from './lib/view';
import AIClient from '@civ-clone/core-ai-client/AIClient';
import Advance from '@civ-clone/core-science/Advance';
import Civilization from '@civ-clone/core-civilization/Civilization';
import Contact from '@civ-clone/base-diplomacy-interaction-contact/Contact';
import ProcessYield from '@civ-clone/core-city/Rules/ProcessYield';
import Capitalization from '@civ-clone/base-city-improvement-capitalization/Capitalization';
import City from '@civ-clone/core-city/City';
import Client from '@civ-clone/core-client/Client';
import { Colossus, GreatWall } from '@civ-clone/civ2-wonder/Wonders';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import Player from '@civ-clone/core-player/Player';
import TurnStart from '@civ-clone/core-player/Rules/TurnStart';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import Tile from '@civ-clone/core-world/Tile';
import {
  Babylonian,
  German,
  Greek,
  Roman,
} from '@civ-clone/civ2-civilization/Civilizations';
import { Gold, Production } from '@civ-clone/civ2-city/Yields';
import processCityYields from '@civ-clone/base-player/lib/processCityYields';
import {
  unknownCityOf,
  unknownUnitOf,
} from '@civ-clone/ui-worker-client/Client/standIns';
import { playerView } from '@civ-clone/ui-worker-client/Client/View';
import { registerPatchEvents } from '@civ-clone/ui-worker-client/Client/events/patchEvents';
import Added from '@civ-clone/core-player/Rules/Added';
import UnknownCity from '@civ-clone/ui-worker-client/UnknownObjects/City';
import UnknownPlayer from '@civ-clone/ui-worker-client/UnknownObjects/Player';
import World from '@civ-clone/core-world/World';
import { instance as additionalDataRegistryInstance } from '@civ-clone/core-data-object/AdditionalDataRegistry';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { drawnLarger } from '@civ-clone/ui-rules-civ2/lib/cityStyle';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import stagedHappiness from '@civ-clone/civ2-city-happiness/lib/stagedHappiness';
import { citizenSummary } from '@civ-clone/base-city-happiness/lib/calculateCitizenState';
import { workerRules } from '@civ-clone/ui-worker-client/workerRules';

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
    process.stderr.write('FAIL civ2Cities: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

// The key's value for `object`, as the client's payload would carry it.
const additional = (object: any, key: string): any =>
  additionalDataRegistryInstance
    .getByType(object.sourceClass())
    .find((additionalData) => additionalData.key() === key)
    ?.data(object);

const run = async (): Promise<void> => {
  // Grassland with a column of Ocean at x 5, built before the rules are in, as are the cities.
  class Map extends FillGenerator {
    generate() {
      return Promise.resolve(
        new Array(60 * 40)
          .fill(0)
          .map((value, index) =>
            index % 60 === 5 ? new Ocean() : new Grassland()
          )
      );
    }
  }

  const world = await new World(
      new Map(60, 40, Grassland),
      defaultGame.rules,
      defaultGame.landMasses
    ).build(),
    addPlayer = () => {
      const player = new Player(defaultGame.rules);

      // Its research, trade rates, treasury and government come from the rules, once they're in (`Added`, below).
      defaultGame.players.register(player);
      defaultGame.playerWorlds.register(
        new PlayerWorld(player, world, defaultGame.rules)
      );

      return player;
    },
    us = addPlayer(),
    them = addPlayer(),
    addCity = (player: Player, tile: Tile, name: string) => {
      // The rules' `Created` registers it, its growth and its build, and gives it its squares.
      return new City(player, tile, name, defaultGame.rules);
    };

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ2')!
    .load();
  await import('@civ-clone/ui-rules-civ2');

  // What the rules give a player as it joins (its trade rates, treasury and government), as a game's players have, and
  //  the cities founded once the rules are in, so they have their squares.
  [us, them].forEach((player, index) => {
    player.setCivilization(index === 0 ? new Roman() : new Greek());
    defaultGame.rules.process(Added, player);
  });

  // The tradition each tribe's buildings are in on the 3D map, its city style.
  expect(
    "each tribe's buildings in the tradition of its city style",
    [
      us.civilization(),
      them.civilization(),
      new Babylonian(),
      new German(),
    ].map((civilization) =>
      civilization
        .attributes()
        .find((attribute) => attribute.name() === 'buildingStyle')
        ?.value()
    ),
    ['stone', 'stone', 'earthen', 'timber']
  );

  // Next to the column of Ocean.
  const [shore] = world
      .tiles()
      .filter(
        (tile: Tile) =>
          !(tile.terrain() instanceof Ocean) &&
          tile
            .getNeighbours()
            .some((neighbour: Tile) => neighbour.terrain() instanceof Ocean)
      ),
    coastal = addCity(us, shore, 'Coastal'),
    inland = addCity(us, world.get(20, 20), 'Inland'),
    theirs = addCity(them, world.get(30, 30), 'Theirs');

  // Moods and stages.

  const citizens = additional(coastal, 'citizens');

  expect(
    "the stages of a city's happiness, in Civ2's order",
    citizens.stages.map(({ name }: { name: string }) => name),
    ['base', 'luxuries', 'buildings', 'units', 'wonders']
  );
  expect(
    "the worker rules' moods are the staged calculator's",
    workerRules().citizenMoods(
      defaultGame.cityGrowth.getByCity(coastal),
      defaultGame.specialists
    ),
    citizenSummary(stagedHappiness(coastal).states)
  );

  // What a square yields its city.

  // The ocean square nearest the city.
  const [oceanSquare] = coastal
      .tiles()
      .entries()
      .filter((tile: Tile) => tile.terrain() instanceof Ocean)
      .sort(
        (a: Tile, b: Tile) =>
          a.distanceFrom(coastal.tile()) - b.distanceFrom(coastal.tile())
      ),
    ownYields = (tile: Tile) =>
      tile.yields(us).reduce(
        (total: { [name: string]: number }, tileYield) => ({
          ...total,
          [tileYield.constructor.name]:
            (total[tileYield.constructor.name] ?? 0) + tileYield.value(),
        }),
        {}
      ),
    squareOf = (city: City, tile: Tile) =>
      (
        additional(city, 'squareYields') as {
          x: number;
          y: number;
          yields: { _: string; value: number }[];
        }[]
      )
        .find(({ x, y }) => x === tile.x() && y === tile.y())!
        .yields.reduce(
          (total: { [name: string]: number }, { _, value }) => ({
            ...total,
            [_]: (total[_] ?? 0) + value,
          }),
          {}
        );

  expect(
    "every square in the city's radius is sent",
    additional(coastal, 'squareYields').length,
    coastal.tiles().entries().length
  );
  expect(
    'without a Harbour, the ocean square yields the city what it yields on its own',
    squareOf(coastal, oceanSquare),
    ownYields(oceanSquare)
  );

  defaultGame.cityImprovements.register(
    new Harbour(coastal, defaultGame.rules)
  );

  expect(
    'with a Harbour, 1 food more for the city than the square yields on its own',
    squareOf(coastal, oceanSquare).Food - ownYields(oceanSquare).Food,
    1
  );

  // Styles by era.

  const research = defaultGame.playerResearch.getByPlayer(us),
    styleOf = () => additional(inland, 'style'),
    // The player's age as it goes (D9), at each step: the citizens' row.
    eras = [additional(us, 'era')];

  expect('to begin with: ancient', styleOf(), {
    era: 'ancient',
    people: 'ancient',
    larger: false,
  });

  research.addAdvance(Invention);
  research.addAdvance(Philosophy);
  eras.push(additional(us, 'era'));

  expect(
    'Invention and Philosophy: the citizens are renaissance, the city still ancient',
    styleOf(),
    { era: 'ancient', people: 'renaissance', larger: false }
  );

  research.addAdvance(Industrialization);
  eras.push(additional(us, 'era'));

  expect('Industrialization: both industrial', styleOf(), {
    era: 'industrial',
    people: 'industrial',
    larger: false,
  });

  research.addAdvance(Automobile);
  eras.push(additional(us, 'era'));

  expect('Automobile alone: still industrial', styleOf().era, 'industrial');

  research.addAdvance(Electronics);
  eras.push(additional(us, 'era'));

  expect(
    "the player's age is the citizens' row, never classical or medieval",
    eras,
    ['ancient', 'renaissance', 'industrial', 'industrial', 'modern']
  );

  expect('Automobile and Electronics: both modern', styleOf(), {
    era: 'modern',
    people: 'modern',
    larger: false,
  });

  defaultGame.cityImprovements.register(new Palace(inland, defaultGame.rules));

  expect(
    "a computer player's capital at King isn't drawn larger, a person's is",
    [
      styleOf().larger,
      drawnLarger(inland, {
        clientRegistry: {
          getBy: () => [{}],
        } as any,
      }),
    ],
    [false, true]
  );

  // A rival's city goes as a stand-in, with its style as its owner's advances make it.
  const standIn = UnknownCity.fromCity(theirs);

  expect(
    "a rival's city sent as a stand-in carries its style",
    [standIn.keys().includes('style'), standIn.style()],
    [true, { era: 'ancient', people: 'ancient', larger: false }]
  );

  const theirStandIn = UnknownPlayer.fromPlayer(theirs.player());

  expect(
    'a rival sent as a stand-in carries its age, as ours goes',
    [
      theirStandIn.keys().includes('era'),
      theirStandIn.era(),
      workerRules().era!(us),
    ],
    [true, 'ancient', 'modern']
  );

  // Specialists.

  expect(
    'a city below size 5 may have only Entertainers',
    additional(inland, 'specialistsAvailable'),
    ['Entertainer']
  );

  const inlandGrowth = defaultGame.cityGrowth.getByCity(inland);

  while (inlandGrowth.size() < 5) {
    inlandGrowth.grow();
  }

  expect('at size 5, every kind', additional(inland, 'specialistsAvailable'), [
    'Entertainer',
    'TaxCollector',
    'Scientist',
  ]);

  // Capitalization and the change penalty.

  // What the builds below need: Temples, and Capitalization (The Corporation).
  research.addAdvance(CeremonialBurial);
  research.addAdvance(Corporation);

  const build = defaultGame.cityBuilds.getByCity(inland),
    details = (Item: any) =>
      workerRules().buildItemDetails!(build, Item, defaultGame.rules);

  build.build(Warrior);

  expect(
    'building anything else, no gold per turn',
    additional(build, 'goldPerTurn'),
    null
  );

  build.progress().set(10);

  expect(
    "a computer player's change: only to a Wonder is half lost",
    [Temple, Colossus, Settlers].map(
      (Item) => details(Item).progressAfterChange
    ),
    [10, 5, 10]
  );

  // A person's.
  class PersonClient extends Client {}

  defaultGame.clients.register(new PersonClient(us));

  expect(
    "a person's change across categories loses half, within one it keeps all",
    [Temple, Colossus, Settlers].map(
      (Item) => details(Item).progressAfterChange
    ),
    [5, 5, 10]
  );

  build.build(Temple);

  expect(
    'changed to an improvement, the progress is halved, and changing back the same turn would restore it',
    [build.progress().value(), details(Warrior).progressAfterChange],
    [5, 10]
  );

  expect(
    'Capitalization in the build list: the gold it would make each turn',
    typeof details(Capitalization).goldPerTurn,
    'number'
  );

  // With no capital, a city building the Palace wastes no shields, so a choice of build sends the city's yields too
  //  (#645).
  {
    const sent: string[] = [],
      patches = new PlayerPatches(
        {
          send: (_channel: string, data: any[]) =>
            data.forEach((patch) => sent.push(...Object.keys(patch))),
        } as any,
        ((filter: any) => filter ?? ((object: any) => object)) as any,
        new ActionsState(),
        () => stubView(() => us)
      );

    patches.cityBuild(build);
    patches.flush();

    // With the city go its player's treasuries, whose income its build can change (Capitalization).
    expect('a choice of build: the build, its city, and its treasury', sent, [
      build.id(),
      inland.id(),
      ...playerTreasuryRegistryInstance
        .getByPlayer(inland.player())
        .map((treasury) => treasury.id()),
    ]);
  }

  build.build(Capitalization);

  expect(
    'building Capitalization, its gold per turn, which is what the build list said',
    additional(build, 'goldPerTurn'),
    details(Capitalization).goldPerTurn
  );

  // The engine's own production step pays it: what the treasury gains is what was shown.
  const treasury = defaultGame.playerTreasuries.getByPlayerAndType(us, Gold),
    shown = additional(build, 'goldPerTurn'),
    before = treasury.value();

  processCityYields(
    us,
    [Production],
    {
      getByPlayer: () => [inland],
    } as any,
    defaultGame.rules
  );

  expect(
    "the gold shown is what the city's production step pays, and the box is kept",
    [shown > 0, treasury.value() - before],
    [true, shown]
  );

  // Auto modes.

  expect('not on Auto', additional(build, 'autoMode'), null);

  build.setAuto(true);
  workerRules().autoBuild(build, defaultGame.rules, 'units');

  // What it then chooses is civ2-city's (its scores rank improvements only, so units only keeps the build).
  expect(
    'put on Auto with units only, it says so',
    [additional(build, 'autoMode'), build.auto()],
    ['units', true]
  );

  workerRules().autoBuild(build, defaultGame.rules, 'nonsense');

  expect(
    'a mode it has none of is anything',
    additional(build, 'autoMode'),
    'any'
  );

  // What the client patches (M2c): a changed square's cities, a rival's upgraded unit, and a rival's cities drawn in a
  //  new era.
  {
    defaultGame.playerWorlds
      .getByPlayer(us)
      .register(
        ...world
          .tiles()
          .filter(
            (tile: Tile) =>
              defaultGame.playerWorlds.getByPlayer(us).getByTile(tile) === null
          )
      );

    const view = playerView(() => us, {
        cities: defaultGame.cities,
        interactions: defaultGame.interactions,
        playerWorlds: defaultGame.playerWorlds,
      } as any),
      listeners: { [event: string]: ((...args: any[]) => void)[] } = {},
      // What was queued, in order: an update's value is built when the queue is sent (`emit`, below), as the client's
      //  queue builds it, and one that comes back `undefined` is left out.
      patched: (string | (() => string | null))[] = [];

    registerPatchEvents(
      {
        on: (event: string, listener: (...args: any[]) => void) =>
          (listeners[event] = [...(listeners[event] ?? []), listener]),
        off: () => {},
      } as any,
      {
        view,
        cities: defaultGame.cities,
        units: defaultGame.units,
        players: defaultGame.players,
        cityNews: { of: () => ({}) },
        dataFilter: () => (object: any) => object,
        patches: {
          tile: (tile: any) => tile && patched.push(`tile ${tile.id()}`),
          unit: (unit: any) => patched.push(`unit ${unit.id()}`),
          city: (city: any) => patched.push(`city ${city.name()}`),
          update: (id: string, value: unknown) =>
            patched.push(() =>
              (typeof value === 'function' ? value() : value) === undefined
                ? null
                : `update ${id}`
            ),
          cities: () => patched.push('cities'),
          everyonesCities: () => patched.push("everyone's cities"),
          playerKey: () => {},
          flush: () => {},
        },
      } as any
    );

    // The event raised, then anything `before` the queue is sent (the rules that run after the event is raised), then
    //  what the queue sends.
    const emitThen = (
        before: () => void,
        event: string,
        ...args: unknown[]
      ): string[] => {
        patched.length = 0;
        listeners[event]!.forEach((listener) => listener(...args));
        before();

        return patched
          .map((entry) => (typeof entry === 'function' ? entry() : entry))
          .filter((entry): entry is string => entry !== null);
      },
      emit = (event: string, ...args: unknown[]): string[] =>
        emitThen(() => {}, event, ...args),
      tileId = (tile: Tile) => view.tile(tile)!.id();

    expect(
      "an improvement built in a city's radius sends the city again, with its figures; one out of every radius doesn't",
      [
        emit('tile-improvement:built', oceanSquare),
        emit('tile-improvement:built', world.get(45, 5)),
      ],
      [
        [`tile ${oceanSquare.id()}`, 'city Coastal'],
        [`tile ${world.get(45, 5).id()}`],
      ]
    );

    expect(
      'a delivery sends all our cities again, as any may have had the food of a route it replaced, and to a rival the one it reached (#1087)',
      [
        emit('unit:trade-route-established', us, inland, theirs),
        emit('unit:trade-route-established', them, theirs, inland),
        emit('unit:trade-route-established', them, theirs, theirs),
      ],
      [
        ["everyone's cities", `city ${inland.name()}`, `city ${theirs.name()}`],
        ["everyone's cities", `city ${inland.name()}`],
        ["everyone's cities"],
      ]
    );

    const research = defaultGame.playerResearch.getByPlayer(us);

    expect(
      'an advance of ours sends our cities again, as the goods they list are shown with Trade (#1087)',
      emit('player:research-complete', research),
      [`update ${research.id()}`, 'cities']
    );

    const rivalUnit = new Warrior(
        null,
        them,
        world.get(31, 30),
        defaultGame.rules
      ),
      standIn = unknownUnitOf(rivalUnit),
      was = standIn._();

    // Upgraded in place, as base-unit-upgrade does it.
    Object.setPrototypeOf(rivalUnit, Musketman.prototype);

    expect(
      "a rival's upgraded unit: its stand-in is its new type, its square goes again, and the unit itself doesn't",
      [was, standIn._(), emit('unit:upgraded', rivalUnit, Warrior, Musketman)],
      ['Warrior', 'Musketman', [`tile ${tileId(rivalUnit.tile())}`]]
    );

    const theirCity = unknownCityOf(theirs),
      theirResearch = defaultGame.playerResearch.getByPlayer(them);

    expect(
      "a rival's advance that doesn't change its cities' era sends nothing",
      emit('player:research-complete', theirResearch),
      []
    );

    theirResearch.addAdvance(Industrialization);

    // Its square is given twice here, for its style and for its age, which the queue sends once.
    expect(
      "a rival's advance into a new era: its city's stand-in is drawn in it, and goes again with its square, as its unit's square does",
      [emit('player:research-complete', theirResearch), theirCity.style()],
      [
        [
          `update ${theirCity.id()}`,
          `tile ${tileId(theirs.tile())}`,
          `tile ${tileId(theirs.tile())}`,
          `tile ${tileId(rivalUnit.tile())}`,
        ],
        { era: 'industrial', people: 'industrial', larger: false },
      ]
    );

    // Walls (#688, #1069).
    const theirBuild = defaultGame.cityBuilds.getByCity(theirs),
      walled = () =>
        [inland, coastal, theirs].map((city) => additional(city, 'walled'));

    expect('to begin with, no city is walled', walled(), [false, false, false]);
    expect(
      "a rival's building that isn't walls sends nothing",
      [emit('city:building-complete', theirBuild, null), theirCity.walled()],
      [[], false]
    );

    defaultGame.cityImprovements.register(
      new CityWalls(inland, defaultGame.rules)
    );

    expect('City Walls: that city alone is walled', walled(), [
      true,
      false,
      false,
    ]);

    defaultGame.wonders.register(new GreatWall(coastal, defaultGame.rules));

    expect(
      "the Great Wall: walls in every one of its owner's cities, not a rival's",
      [walled(), workerRules().walled!(coastal), workerRules().walled!(theirs)],
      [[true, true, false], true, false]
    );

    const theirWalls = new CityWalls(theirs, defaultGame.rules);

    defaultGame.cityImprovements.register(theirWalls);

    expect(
      "a rival's City Walls: its stand-in is walled, and goes again with its square, as its unit's square does",
      [
        emit('city:building-complete', theirBuild, null),
        theirCity.keys().includes('walled'),
        theirCity.walled(),
      ],
      [
        [`update ${theirCity.id()}`, `tile ${tileId(theirs.tile())}`],
        true,
        true,
      ]
    );
    expect(
      "a Wonder that changes none of a rival's walls sends nothing",
      emit('wonder:built', null, theirs),
      []
    );

    // A rival's Great Wall reaches its other city, and leaves it once it's obsolete (anyone's Metallurgy).
    const second = addCity(them, world.get(36, 30), 'Second'),
      secondStandIn = unknownCityOf(second),
      greatWall = new GreatWall(theirs, defaultGame.rules);

    defaultGame.wonders.register(greatWall);

    expect(
      "a rival's Great Wall: its other city's stand-in is walled, and goes again with its square, as its unit's square does",
      [emit('wonder:built', greatWall, theirs), secondStandIn.walled()],
      [[`update ${secondStandIn.id()}`, `tile ${tileId(second.tile())}`], true]
    );

    theirResearch.addAdvance(Metallurgy);

    expect(
      'obsolete: that city is no longer walled, the one with City Walls still is',
      [
        emit('wonder:obsolete', greatWall, theirs),
        secondStandIn.walled(),
        theirCity.walled(),
      ],
      [
        [`update ${secondStandIn.id()}`, `tile ${tileId(second.tile())}`],
        false,
        true,
      ]
    );
    expect(
      'our own Wonder made obsolete sends our cities in full, now',
      emit('wonder:obsolete', null, coastal),
      ['cities']
    );

    // A capture, a city lost, a civil war, a building sabotaged or lost for want of gold: the stand-ins are read when the
    //  patch is built, after the rules that run once the event is raised (a capture's buildings and Wonders go in
    //  `Captured` rules of their own). Walls built or lost in between are sent: read when the event is raised, they
    //  would be read as they were, and go nowhere.
    // Made walls are registered as they're made (the rules' `Created`), so each case first sets them as its stand-in
    //  was last drawn.
    const secondWalls = new CityWalls(second, defaultGame.rules),
      setWalls = (city: City, walls: CityWalls, on: boolean): void => {
        const has = defaultGame.cityImprovements
          .getByCity(city)
          .includes(walls);

        if (on && !has) {
          defaultGame.cityImprovements.register(walls);
        }

        if (!on && has) {
          defaultGame.cityImprovements.unregister(walls);
        }
      };

    (
      [
        ['city:captured', second, [theirs, us, them]],
        ['city:destroyed', second, [theirs, us]],
        ['player:civil-war', second, [them, them, []]],
        ['city:transferred', second, [second, them, them]],
        ['city:sabotaged', theirs, [theirs, us, theirWalls]],
        ['city:unsupported-improvement', theirs, [theirs, theirWalls]],
        // An earthquake or fire (#150), which the patch takes no more than the city from.
        ['city:disaster', theirs, [theirs, {}]],
      ] as [string, City, unknown[]][]
    ).forEach(([event, changed, args]) => {
      const standIn = unknownCityOf(changed),
        walls = changed === theirs ? theirWalls : secondWalls,
        was = standIn.walled()!;

      setWalls(changed, walls, was);

      expect(
        `${event}: walls changed after it's raised, before it's sent, are sent`,
        [
          emitThen(
            () => setWalls(changed, walls, !was),
            event,
            ...args
          ).includes(`update ${standIn.id()}`),
          standIn.walled(),
        ],
        [true, !was]
      );
    });

    // Ours sabotaged in a rival's turn goes in full, now.
    expect(
      'our own city sabotaged goes again',
      emit('city:sabotaged', inland, them, null),
      ['city Inland']
    );
    // A disaster's lost food and shields, which no other event sends (#150).
    expect(
      'our own city struck by a disaster goes again',
      emit('city:disaster', inland, {}),
      ['city Inland']
    );
  }

  // Taken off Auto, it forgets its mode, so a later Auto doesn't take it up again.
  workerRules().autoBuild(build, defaultGame.rules, 'units');
  build.setAuto(false);
  workerRules().autoBuildStopped!(build);

  expect(
    'off Auto: no mode, and none kept',
    [
      additional(build, 'autoMode'),
      defaultGame.pendingEffects
        .getByTarget(inland)
        .some((effect: any) => effect.handler() === 'civ2-city:auto-mode'),
    ],
    [null, false]
  );

  // A person's new city starts on the best defender it can build, as the original's does (#1828), found through the
  //  rules' own `Created`, which registers the city's build first; a computer player's (with no person's client) doesn't.
  //  Without civ2-enhanced, a city that finishes a unit builds another, as the original's does.
  const founded = addCity(us, world.get(40, 10), 'Founded'),
    foundedBuild = defaultGame.cityBuilds.getByCity(founded),
    first = foundedBuild.building()?.item() ?? null,
    rivals = addCity(them, world.get(40, 30), 'Rivals');

  foundedBuild.progress().set(foundedBuild.cost().value());

  const built = foundedBuild.check();

  expect(
    'a new city: ours starts on a defender, and builds another once it is finished; theirs on nothing of ours',
    [
      first !== null && civ2Defenders.includes(first as never),
      first !== null && built instanceof first,
      foundedBuild.building()?.item() === first,
      defaultGame.cityBuilds.getByCity(rivals).building() === null,
    ],
    [true, true, true, true]
  );

  // The income the page is sent, with a city building Capitalization, is what the treasury gains at the turn's end
  //  (#2282); `treasuryIncome` has Civ1's.
  {
    build.setAuto(false);
    build.build(Capitalization);

    const treasury = defaultGame.playerTreasuries.getByPlayerAndType(us, Gold);
    let sent: any = null;

    const patches = new PlayerPatches(
      {
        send: (_channel: string, data: any[]) =>
          data.forEach((patch) => {
            sent =
              patch[treasury.id()]?.value.objects[treasury.id()]?.income ??
              sent;
          }),
      } as any,
      ((filter: any) => filter ?? ((object: any) => object)) as any,
      new ActionsState(),
      () => stubView(() => us)
    );

    patches.cities(us);
    patches.flush();

    treasury.set(100);
    defaultGame.rules.process(TurnStart, us);

    expect(
      'at the turn’s end the treasury gains what the income sent says, Capitalization’s gold among it',
      [
        treasury.value() - 100,
        sent.some(
          ({ source, value }: { source: string; value: number }) =>
            source === 'capitalization' && value > 0
        ),
      ],
      [
        sent.reduce(
          (total: number, { value }: { value: number }) => total + value,
          0
        ),
        true,
      ]
    );
  }

  // Where Civ2 goes on as the original does (#2422), with every package's rules in: an obsolete unit's replacement, a
  //  captured city's build, and meeting the owner of an empty city.
  {
    const newcomer = (civilization: Civilization): Player => {
        const player = addPlayer();

        // The rules are in by now, so joining gave it its research and the rest.
        player.setCivilization(civilization);

        return player;
      },
      captor = newcomer(new Babylonian()),
      loser = newcomer(new German()),
      researchOf = (player: Player) =>
        defaultGame.playerResearch.getByPlayer(player),
      buildOf = (city: City) => defaultGame.cityBuilds.getByCity(city),
      buildingIn = (city: City) =>
        buildOf(city).building()?.item().name ?? null,
      settled = () => new Promise((resolve) => setTimeout(resolve, 0)),
      met = () =>
        defaultGame.interactions
          .getByPlayers(captor, loser)
          .some((interaction) => interaction instanceof Contact);

    let chosen: typeof Advance = Gunpowder;

    class Computer extends AIClient {
      async chooseFromList(meta: any): Promise<any> {
        return meta.choices()[0].value();
      }
    }

    class Person extends Client {
      async chooseFromList(): Promise<any> {
        return chosen;
      }
    }

    defaultGame.clients.register(new Person(captor), new Computer(loser));
    [Alphabet, Gunpowder].forEach((AdvanceType) =>
      researchOf(loser).addAdvance(AdvanceType)
    );

    // An obsolete build.
    const ours = addCity(captor, world.get(50, 5), 'Ours');

    buildOf(ours).build(Warrior as never);
    buildOf(ours).progress().set(3);
    researchOf(captor).addAdvance(Feudalism);

    const none = new Production(0);

    defaultGame.rules.process(ProcessYield, none, ours, [none]);
    expect(
      'a city building Warriors goes on to Pikemen with its shields once Feudalism is known (#2422)',
      [buildingIn(ours), buildOf(ours).progress().value()],
      ['Pikeman', 3]
    );

    // Contact, with a Warrior beside an empty city.
    const empty = addCity(loser, world.get(50, 20), 'Empty'),
      second = addCity(loser, world.get(50, 30), 'Second'),
      before = met(),
      scout = new Warrior(null, captor, world.get(51, 20), defaultGame.rules);

    expect(
      'a unit beside an empty city meets its owner (#2422)',
      [before, defaultGame.units.getByTile(empty.tile()).length, met()],
      [false, 0, true]
    );
    scout.destroy();

    // Captures: a person takes an advance for each.
    [empty, second].forEach((city) => {
      defaultGame.cityGrowth.getByCity(city).grow();
      defaultGame.cityGrowth.getByCity(city).grow();
      buildOf(city).build(Musketman as never);
    });
    chosen = Alphabet;
    second.capture(captor);
    await settled();
    expect(
      'a captured city goes on to the last defender its new owner can build, when they can’t build its item (#2422)',
      buildingIn(second),
      'Pikeman'
    );

    chosen = Gunpowder;
    empty.capture(captor);
    await settled();
    expect(
      'and keeps the item when the advance taken for the city lets them build it (#2422)',
      [researchOf(captor).completed(Gunpowder), buildingIn(empty)],
      [true, 'Musketman']
    );

    buildOf(empty).build(Musketman as never);
    empty.capture(loser);
    await settled();
    expect(
      'a computer player that takes a city chooses again (#2422)',
      buildingIn(empty),
      null
    );
  }

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL civ2Cities (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ2Cities (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL civ2Cities: ${error?.stack ?? error}\n`);
  process.exit(1);
});
