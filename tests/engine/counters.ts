// The soak's and the arena's counts (`lib/counters`, M2e) move when what they count happens. Most of these never
//  happen in a short soak, so this makes each happen:
//
// - treaties through base-diplomacy's own `makeCeasefire`, `makePeace`, `makeAlliance` and `declareWar`, which
//   register real declarations: each counted once for the game and once for each of its players, an alliance as an
//   alliance only (its class extends `Peace`), and the peace `makeAlliance` makes first, where there was none, not
//   counted at all, while the registry still holds every declaration as it would uncounted;
// - a government change after the player's first turn, and a revolution into Anarchy;
// - units a city builds, by kind, from stand-in units of each type and trait;
// - Wonders and Apollo, the space race, barbarians, huts, meltdowns, collapses and the rest of the events' tables.

import Air from '@civ-clone/base-unit-type-air/Air';
import Barbarian from '@civ-clone/base-civilization-barbarian/Barbarian';
import City from '@civ-clone/core-city/City';
import CityGrowth from '@civ-clone/core-city-growth/CityGrowth';
import Civilization from '@civ-clone/core-civilization/Civilization';
import Detonates from '@civ-clone/base-unit-trait-detonates/Detonates';
import DiplomaticMissions from '@civ-clone/base-unit-trait-diplomatic-missions/DiplomaticMissions';
import Government from '@civ-clone/core-government/Government';
import Leader from '@civ-clone/core-civilization/Leader';
import Naval from '@civ-clone/base-unit-type-naval/Naval';
import Player from '@civ-clone/core-player/Player';
import PlayerGovernment from '@civ-clone/core-government/PlayerGovernment';
import PlayerResearch from '@civ-clone/core-science/PlayerResearch';
import SingleUse from '@civ-clone/base-unit-trait-single-use/SingleUse';
import Spaceship from '@civ-clone/core-spaceship/Spaceship';
import TileImprovement from '@civ-clone/core-tile-improvement/TileImprovement';
import TradeMissions from '@civ-clone/base-unit-trait-trade-missions/TradeMissions';
import Trait from '@civ-clone/core-civilization/Trait';
import Unit from '@civ-clone/core-unit/Unit';
import {
  TreatyLevel,
  treatyLevel,
} from '@civ-clone/base-diplomacy/lib/treatyLevel';
import {
  declareWar,
  makeAlliance,
  makeCeasefire,
  makePeace,
} from '@civ-clone/base-diplomacy/lib/declareWar';
import { instance as cityGrowthRegistryInstance } from '@civ-clone/core-city-growth/CityGrowthRegistry';
import { instance as cityRegistryInstance } from '@civ-clone/core-city/CityRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as interactionRegistryInstance } from '@civ-clone/core-diplomacy/InteractionRegistry';
import { instance as landMassRegistryInstance } from '@civ-clone/core-world/LandMassRegistry';
import { instance as playerGovernmentRegistryInstance } from '@civ-clone/core-government/PlayerGovernmentRegistry';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';
import { instance as spaceshipRegistryInstance } from '@civ-clone/core-spaceship/SpaceshipRegistry';
import { instance as tileImprovementRegistryInstance } from '@civ-clone/core-tile-improvement/TileImprovementRegistry';
import { instance as traitRegistryInstance } from '@civ-clone/core-civilization/TraitRegistry';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';
import startCounting from './lib/counters';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}: expected ${JSON.stringify(
        expected
      )}, got ${JSON.stringify(actual)}`
    );
  }
};

class Anarchy extends Government {}
class Monarchy extends Government {}
// What `wonder:built` and a hut name, by class.
class ApolloProgram {}
class Pyramids {}
// What `city-improvement:created` names: an improvement, a Wonder, which is one too, and the Palace.
class Temple {}
class Wonder {}
class Colossus extends Wonder {}
class Palace {}
class Barbarians {}

// A unit of `Type` whose rule set gives it `traits`, made without a tile or player: only its class and traits are read.
const unitOf = (Type: typeof Unit, ...traits: unknown[]): Unit =>
  Object.assign(Object.create(Type.prototype), {
    hasTrait: (Trait: unknown): boolean => traits.includes(Trait),
  });

// A player's research that has completed `advances`, made without a player's rules: only its player and what it has
//  completed are read.
const researchOf = (player: Player, ...advances: unknown[]): PlayerResearch =>
  Object.assign(Object.create(PlayerResearch.prototype), {
    player: () => player,
    complete: () => advances,
  });

// A leader with a trait of each of two kinds, as a rule set's leaders have, and its civilization.
class Aggression extends Trait {}
class Friendly extends Aggression {}
class Development extends Trait {}
class Expansionist extends Development {}
class Cleopatra extends Leader {}
class Egyptian extends Civilization {}

// A city of `player`'s with `size` citizens, standing or destroyed, made without a tile: only its player, whether it
//  stands and its size are read.
const cityOfSize = (
  player: Player,
  size: number,
  destroyed: boolean = false
): [City, CityGrowth] => {
  const city: City = Object.assign(Object.create(City.prototype), {
    player: () => player,
    destroyed: () => destroyed,
    tile: () => null,
  });

  return [
    city,
    Object.assign(Object.create(CityGrowth.prototype), {
      city: () => city,
      size: () => size,
    }),
  ];
};

// A spaceship of `player`'s, launched and landed as asked.
const spaceshipOf = (
  player: Player,
  launched: boolean,
  successful: boolean
): Spaceship =>
  Object.assign(Object.create(Spaceship.prototype), {
    player: () => player,
    launched: () => (launched ? 400 : false),
    successful: () => (successful ? true : null),
  });

(async (): Promise<void> => {
  const counting = startCounting(),
    first = new Player(),
    second = new Player(),
    third = new Player(),
    fourth = new Player(),
    barbarians = new Player(),
    dependencies = {
      interactionRegistry: interactionRegistryInstance,
      ruleRegistry: ruleRegistryInstance,
    } as any,
    cityOf = (player: Player) => ({ player: () => player }),
    buildIn = (player: Player, built: unknown): void =>
      engine.emit(
        'city:building-complete',
        { city: () => cityOf(player) },
        built
      );

  playerRegistryInstance.register(first, second, third, fourth);

  // The barbarians' player, by its civilization, as `isBarbarian` reads it.
  barbarians.setCivilization(new Barbarian());

  // Before any turn: a player's first government isn't a change.
  const government = new PlayerGovernment(first);

  playerGovernmentRegistryInstance.register(government);
  government.set(new Monarchy());
  engine.emit('player:government:changed', first, new Monarchy());
  engine.emit('turn:start', 1);
  engine.emit('player:government:changed', first, new Anarchy());
  engine.emit('player:government:changed', first, new Monarchy());

  // Treaties, through the engine's own diplomacy. Each agreement is its own call, as the AI's negotiations yield between
  //  steps: a peace is counted once the call that made it is over.
  makeCeasefire(dependencies, first, second);
  makePeace(dependencies, first, second);
  await Promise.resolve();
  // A peace already stands, so only the alliance is made.
  makeAlliance(dependencies, first, second);
  await Promise.resolve();
  // No peace yet: `makeAlliance` makes one, then the alliance, which is the one treaty.
  makeAlliance(dependencies, first, third);
  await Promise.resolve();
  // A peace and then an alliance in one call, as civ2-diplomacy's turn start makes an alliance: the one treaty too.
  makePeace(dependencies, second, fourth);
  makeAlliance(dependencies, second, fourth);
  await Promise.resolve();
  declareWar(dependencies, second, third);

  const between = (player: Player, other: Player): string[] =>
    interactionRegistryInstance
      .getByPlayers(player, other)
      .map((interaction) => interaction.constructor.name);

  expect(
    'the registry holds every declaration made, as it would uncounted',
    [
      between(first, second),
      between(first, third),
      between(second, fourth),
      between(second, third),
    ],
    [
      ['Ceasefire', 'Peace', 'Alliance'],
      ['Peace', 'Alliance'],
      ['Peace', 'Alliance'],
      ['War'],
    ]
  );
  expect(
    'and the diplomacy reads them as it would',
    [
      treatyLevel(dependencies, first, second),
      treatyLevel(dependencies, first, third),
      treatyLevel(dependencies, second, third),
    ],
    [TreatyLevel.Alliance, TreatyLevel.Alliance, TreatyLevel.War]
  );

  // Units built, by kind: a fighter, a cruise missile, a nuclear missile, a Civ1-style Nuclear (which detonates but
  //  isn't spent by its attack), a ship, a Caravan and a Diplomat; and an improvement, which isn't a unit.
  buildIn(first, unitOf(Air));
  buildIn(first, unitOf(Air, SingleUse));
  buildIn(first, unitOf(Air, SingleUse, Detonates));
  buildIn(first, unitOf(Air, Detonates));
  buildIn(first, unitOf(Naval));
  buildIn(first, unitOf(Unit, TradeMissions));
  buildIn(first, unitOf(Unit, DiplomaticMissions));
  buildIn(first, {});

  engine.emit('wonder:built', new Pyramids(), cityOf(second));
  engine.emit('wonder:built', new ApolloProgram(), cityOf(second));
  // A fight the first player's unit won over the second's, twice; a city of the third's in disorder and polluted.
  [1, 2].forEach(() =>
    engine.emit(
      'unit:defeated',
      { player: () => second },
      { player: () => first },
      {}
    )
  );
  engine.emit('city:civil-disorder', cityOf(third));
  engine.emit('city:polluted', cityOf(third), {});
  [new Temple(), new Temple(), new Colossus(), new Palace()].forEach(
    (improvement) =>
      engine.emit('city-improvement:created', improvement, cityOf(second))
  );

  engine.emit('player:spaceship:part-built', third);
  engine.emit('player:spaceship:part-built', third);
  engine.emit('player:spaceship:landed', third);
  spaceshipRegistryInstance.register(
    spaceshipOf(third, true, true),
    spaceshipOf(third, true, false),
    spaceshipOf(second, false, false)
  );

  engine.emit('city:captured', {}, barbarians, first);
  engine.emit('city:captured', {}, second, first);
  engine.emit('barbarians:ransom', second, null, 100);

  // Cities: two founded, and at the end two standing with five citizens between them, the destroyed one left out.
  const standing = [cityOfSize(third, 3), cityOfSize(third, 2)],
    gone = cityOfSize(third, 4, true);

  // Tiles around the two standing cities, one of them reached by both. Two are polluted, the shared one among them,
  //  and another only has a road: the shared tile counts once, and the road not at all. The shared one is irrigated,
  //  one is mined and one farmed; the tile the first city stands on is irrigated too, as founding it does, and isn't
  //  counted as improved.
  class Pollution extends TileImprovement {}
  class Road extends TileImprovement {}
  class Irrigation extends TileImprovement {}
  class Mine extends TileImprovement {}
  class Farmland extends TileImprovement {}

  const [near, shared, far, mined, farmed] = [{}, {}, {}, {}, {}] as any[];

  Object.assign(standing[0]![0], {
    tile: () => near,
    tiles: () => ({ entries: () => [near, shared, mined] }),
  });
  Object.assign(standing[1]![0], {
    tiles: () => ({ entries: () => [shared, far, farmed] }),
  });
  tileImprovementRegistryInstance.register(
    new Pollution(near),
    new Pollution(shared),
    new Road(far),
    new Irrigation(near),
    new Irrigation(shared),
    new Mine(mined),
    new Farmland(farmed)
  );

  [...standing, gone].forEach(([city, growth]): void => {
    cityRegistryInstance.register(city);
    cityGrowthRegistryInstance.register(growth);
  });
  standing.forEach(([city]): void => engine.emit('city:created', city));

  // A leader, whose traits are read from the registry by its class when asked: one registered once the leader is
  //  made, which the leader itself doesn't hold, counts too.
  traitRegistryInstance.register(new Expansionist(Cleopatra, 1));

  const egyptian = new Egyptian();

  egyptian.setLeader(new Cleopatra());
  third.setCivilization(egyptian);
  traitRegistryInstance.register(new Friendly(Cleopatra, 1));

  // A city with no growth of its own yet counts as a city, with no citizens.
  cityRegistryInstance.register(cityOfSize(fourth, 6)[0]);
  engine.emit('goody-hut:action-performed', {}, new Barbarians());
  engine.emit('goody-hut:action-performed', {}, {});
  [
    'barbarians:raiders-at-sea',
    'barbarians:uprising',
    'barbarians:landed',
    'player:civil-war',
    'world:global-warming',
    'city:nuclear-meltdown',
  ].forEach((event) => engine.emit(event, first));
  engine.emit('player:government:collapsed', second, {});
  engine.emit('player:respawned', second, null);

  // The advances known, read at the end: three for the first player, two for the barbarians (the soak sums theirs),
  //  one for the second; the fourth has no research at all. The barbarians are a player of the game, as they are in
  //  one.
  playerRegistryInstance.register(barbarians);
  playerResearchRegistryInstance.register(
    researchOf(first, {}, {}, {}),
    researchOf(barbarians, {}, {}),
    researchOf(second, {})
  );

  // Turns at war, attackers kept and cities overseas (#2361). The second and third players are at war (above). Two
  //  turns start; they make peace; a third starts. The third player has one attacker by land throughout: its other
  //  land unit defends better than it attacks, and its ship isn't a land unit.
  class Land extends Unit {}

  const unitWith = (
    Type: typeof Unit,
    player: Player,
    attack: number,
    defence: number,
    tile: unknown = far
  ): Unit =>
    Object.assign(Object.create(Type.prototype), {
      player: () => player,
      attack: () => ({ value: () => attack }),
      defence: () => ({ value: () => defence }),
      destroyed: () => false,
      tile: () => tile,
    });

  unitRegistryInstance.register(
    unitWith(Land, third, 4, 1),
    // One in its own city.
    unitWith(Land, third, 4, 1, near),
    unitWith(Land, third, 1, 2),
    unitWith(Naval, third, 4, 1)
  );
  engine.emit('turn:start', 2);
  engine.emit('turn:start', 3);
  makePeace(dependencies, second, third);
  await Promise.resolve();
  engine.emit('turn:start', 4);

  // The peace is broken with nothing declared: the war before it stands again, for one turn. Then the third player
  //  leaves the game, as a destroyed player does, and the war is over for the second; it comes back for the report.
  interactionRegistryInstance
    .getByPlayers(second, third)
    .filter((interaction) => interaction.constructor.name === 'Peace')
    .forEach((peace) => (peace as any).expire());
  engine.emit('turn:start', 5);
  playerRegistryInstance.unregister(third);
  engine.emit('turn:start', 6);
  playerRegistryInstance.register(third);

  // A fifth player's cities: its first on one landmass, another beside it, one on a second landmass, and one whose
  //  landmass can't be told. Only the one on the second landmass is overseas.
  const fifth = new Player(),
    onLand = (land: string | null): City =>
      Object.assign(cityOfSize(fifth, 1)[0], { tile: () => ({ land }) });

  playerRegistryInstance.register(fifth);
  // The landmass registry, read as the counters read it: by the tile, as this world has no tiles of its own.
  (landMassRegistryInstance as any).getByTile = (
    tile: { land: string | null } | null
  ) => tile?.land ?? null;
  ['home', 'home', 'away', null].forEach((land): void => {
    const city = onLand(land);

    cityRegistryInstance.register(city);
    engine.emit('city:created', city);
  });

  const report = counting.report(),
    of = (player: Player) =>
      report.players.find(({ id }) => id === player.id())!;

  expect(
    'each treaty in its own bucket, for each of its players',
    [
      of(first).treaties,
      of(second).treaties,
      of(third).treaties,
      of(fourth).treaties,
    ],
    [
      { ceasefire: 1, peace: 1, alliance: 2, war: 0 },
      { ceasefire: 1, peace: 2, alliance: 2, war: 1 },
      { ceasefire: 0, peace: 1, alliance: 1, war: 1 },
      { ceasefire: 0, peace: 0, alliance: 1, war: 0 },
    ]
  );
  expect(
    "the game's treaties, each once",
    [
      report.game.ceasefire,
      report.game.peace,
      report.game.alliance,
      report.game.war,
    ],
    [1, 2, 3, 1]
  );
  expect(
    'the turns that started at war: until the peace and once it is broken, not once the enemy is gone, and none for players never at war',
    [
      of(second).turnsAtWar,
      of(third).turnsAtWar,
      of(first).turnsAtWar,
      of(fourth).turnsAtWar,
    ],
    [3, 3, 0, 0]
  );
  expect(
    "a player's attackers by land, added up over each turn's start",
    [of(third).attackerTurns, of(first).attackerTurns],
    [8, 0]
  );
  expect(
    'those of them outside its own cities',
    [of(third).attackersOutTurns, of(first).attackersOutTurns],
    [4, 0]
  );
  expect(
    "cities on another landmass than a player's first, and none where its first city's landmass can't be told",
    [of(fifth).citiesOverseas, of(third).citiesOverseas],
    [1, 0]
  );
  expect(
    'government changes after the first turn, revolutions into Anarchy, and a collapse',
    [
      of(first).governmentChanges,
      of(first).revolutions,
      of(second).governmentCollapses,
    ],
    [2, 1, 1]
  );
  expect(
    'units built, in all and by kind',
    [of(first).unitsBuilt, of(first).unitsBuiltByKind],
    [7, { air: 4, naval: 1, missile: 2, nuclear: 2, trade: 1, agent: 1 }]
  );
  expect(
    'fights won and units lost, disorder and pollution',
    [
      [of(first).battlesWon, of(first).unitsLost],
      [of(second).battlesWon, of(second).unitsLost],
      [of(third).disorders, of(third).pollutions, of(first).disorders],
    ],
    [
      [2, 0],
      [0, 2],
      [1, 1, 0],
    ]
  );
  expect(
    'improvements built: not a Wonder, nor the Palace',
    [of(second).improvementsBuilt, of(first).improvementsBuilt],
    [2, 0]
  );
  expect(
    'Wonders built, and Apollo',
    [of(second).wondersBuilt, of(second).apolloBuilt],
    [2, 1]
  );
  expect(
    'the space race: parts and arrivals by event, launches and arrivals by ship',
    [
      of(third).spaceshipParts,
      of(third).spaceshipArrivals,
      of(third).spaceshipsLaunched,
      of(third).spaceshipsArrived,
      of(second).spaceshipsLaunched,
    ],
    [2, 1, 2, 1, 0]
  );
  expect(
    'cities taken by the barbarians only, for the player and the game',
    [of(first).citiesTakenByBarbarians, report.game.citiesTakenByBarbarians],
    [1, 1]
  );
  expect(
    'cities taken and lost by capture, whoever took them',
    [
      of(first).citiesLost,
      of(second).citiesCaptured,
      of(barbarians).citiesCaptured,
      of(second).citiesLost,
    ],
    [2, 1, 1, 0]
  );
  expect(
    'cities founded, and those standing at the end with their citizens',
    [
      of(third).citiesFounded,
      of(third).cities,
      of(third).population,
      of(first).cities,
      [of(fourth).cities, of(fourth).population],
    ],
    [2, 2, 5, 0, [1, 0]]
  );
  expect(
    'the polluted tiles left around its cities, each once, and none for a city whose tiles cannot be read',
    [
      of(third).pollutedTiles,
      of(first).pollutedTiles,
      of(fourth).pollutedTiles,
    ],
    [2, 0, 0]
  );
  expect(
    'the tiles around its cities irrigated, mined or farmed, each once, and none a city stands on',
    [of(third).improvedTiles, of(first).improvedTiles],
    [3, 0]
  );
  expect(
    "a player's leader and its traits by kind, and none for a player without a leader",
    [of(third).leader, of(third).traits, of(first).leader, of(first).traits],
    ['Cleopatra', ['Aggression:Friendly', 'Development:Expansionist'], null, []]
  );
  expect(
    'a ransom, for the player and the game',
    [of(second).ransomsReceived, report.game.barbarianRansoms],
    [1, 1]
  );
  expect(
    "the game's events",
    {
      barbarianRaidsAtSea: report.game.barbarianRaidsAtSea,
      barbarianUprisings: report.game.barbarianUprisings,
      barbarianLandings: report.game.barbarianLandings,
      barbarianHuts: report.game.barbarianHuts,
      civilWars: report.game.civilWars,
      globalWarmings: report.game.globalWarmings,
      nuclearMeltdowns: report.game.nuclearMeltdowns,
      respawns: report.game.respawns,
      respawned: of(second).respawned,
    },
    {
      barbarianRaidsAtSea: 1,
      barbarianUprisings: 1,
      barbarianLandings: 1,
      barbarianHuts: 1,
      civilWars: 1,
      globalWarmings: 1,
      nuclearMeltdowns: 1,
      respawns: 1,
      respawned: 1,
    }
  );

  expect(
    'the advances each player knows, the barbarians as barbarians, and none for a player without research',
    [
      of(first).advancesKnown,
      [of(barbarians).barbarian, of(barbarians).advancesKnown],
      of(second).advancesKnown,
      of(fourth).advancesKnown,
    ],
    [3, [true, 2], 1, 0]
  );

  if (failures.length > 0) {
    process.stderr.write(`FAIL counters\n${failures.join('\n')}\n`);
    process.exit(1);
  }

  process.stdout.write(`PASS counters (${checks} checks)\n`);
  process.exit(0);
})().catch((error) => {
  process.stderr.write(`FAIL counters\n${error?.stack ?? error}\n`);
  process.exit(1);
});
