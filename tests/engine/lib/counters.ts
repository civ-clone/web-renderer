// What happened in a headless game, per player and for the game (M2e): the soak (`run.ts`) and the arena with `--set`
//  report these, so a Civ2 game can be measured as Civ1's are. Every count is read from the engine's events or its
//  state, by mechanism (a unit's type and traits, a declaration's class, a government's class), never from a rule set's
//  name, so it means the same under any set.
//
// A mechanism that doesn't exist yet in any rule set has its event in the tables below already: nothing emits it, so
//  it counts 0, and when the engine gains it, its event goes in its line (or the line's event changes) and nothing
//  else.
//
// Only listens and reads: no random number, no new entity, so a game counted plays as one that isn't. Imported only
//  once the set has loaded (`run.ts`'s `measure`, the arena with `--set`), never by the conformance run.

import Player from '@civ-clone/core-player/Player';
import Unit from '@civ-clone/core-unit/Unit';
import Detonates from '@civ-clone/base-unit-trait-detonates/Detonates';
import DiplomaticMissions from '@civ-clone/base-unit-trait-diplomatic-missions/DiplomaticMissions';
import SingleUse from '@civ-clone/base-unit-trait-single-use/SingleUse';
import TradeMissions from '@civ-clone/base-unit-trait-trade-missions/TradeMissions';
import isBarbarian from '@civ-clone/base-civilization-barbarian/isBarbarian';
import {
  TreatyLevel,
  treatyLevel,
} from '@civ-clone/base-diplomacy/lib/treatyLevel';
import { instance as cityGrowthRegistryInstance } from '@civ-clone/core-city-growth/CityGrowthRegistry';
import { instance as cityRegistryInstance } from '@civ-clone/core-city/CityRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as interactionRegistryInstance } from '@civ-clone/core-diplomacy/InteractionRegistry';
import { instance as landMassRegistryInstance } from '@civ-clone/core-world/LandMassRegistry';
import { instance as playerGovernmentRegistryInstance } from '@civ-clone/core-government/PlayerGovernmentRegistry';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { instance as spaceshipRegistryInstance } from '@civ-clone/core-spaceship/SpaceshipRegistry';
import { instance as tileImprovementRegistryInstance } from '@civ-clone/core-tile-improvement/TileImprovementRegistry';
import { instance as traitRegistryInstance } from '@civ-clone/core-civilization/TraitRegistry';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';

// What workers make of a tile so that it's worth more to a city, in any of the games: Civilization IV's
//  (#2604) with the rest.
const worked = [
  'Irrigation',
  'Mine',
  'Farmland',
  'Camp',
  'Cottage',
  'Farm',
  'FishingBoats',
  'ForestPreserve',
  'Hamlet',
  'Lumbermill',
  'OffshorePlatform',
  'Pasture',
  'Plantation',
  'Quarry',
  'Town',
  'Village',
  'Watermill',
  'Well',
  'WhalingBoats',
  'Windmill',
  'Winery',
  'Workshop',
];

/** By the name of a class in the prototype chain, as the arena tells unit types apart. */
const isA = (value: unknown, name: string): boolean => {
  for (
    let prototype =
      value === null || value === undefined
        ? null
        : Object.getPrototypeOf(value);
    prototype !== null;
    prototype = Object.getPrototypeOf(prototype)
  ) {
    if (prototype.constructor?.name === name) {
      return true;
    }
  }

  return false;
};

const attempt = <T>(read: () => T, fallback: T): T => {
  try {
    return read();
  } catch (e) {
    return fallback;
  }
};

// The kinds of unit a city builds that are counted, each by its type or a trait its rule set gives it. A unit can be
//  of more than one kind. `missile` is a unit spent by its own attack (`SingleUse`): Civ2's Cruise Missile and Nuclear
//  Missile, which are air units too; Civ1's Nuclear isn't one, as it isn't spent that way. `nuclear` is any unit that
//  detonates (`Detonates`), Civ1's Nuclear included.
const UNIT_KINDS: [kind: string, is: (unit: Unit) => boolean][] = [
  ['air', (unit) => isA(unit, 'Air')],
  ['naval', (unit) => isA(unit, 'Naval')],
  ['missile', (unit) => unit.hasTrait(SingleUse)],
  ['nuclear', (unit) => unit.hasTrait(Detonates)],
  // Caravans and Freight.
  ['trade', (unit) => unit.hasTrait(TradeMissions)],
  // Diplomats and Spies.
  ['agent', (unit) => unit.hasTrait(DiplomaticMissions)],
];

// The treaties counted as they are made, by the declaration's class: a war declared, a ceasefire, a peace and an
//  alliance agreed.
const TREATIES = ['ceasefire', 'peace', 'alliance', 'war'] as const;

type Treaty = (typeof TREATIES)[number];

// The order a declaration is matched in, by its class or a base of it: an `Alliance` extends `Peace`, so it comes first.
//  A `ShamPeace` (a peace one side means to drop) is a declaration of its own, and isn't counted.
const MATCH_ORDER: Treaty[] = ['alliance', 'ceasefire', 'peace', 'war'];

const TREATY_CLASSES: { [treaty in Treaty]: string } = {
  ceasefire: 'Ceasefire',
  peace: 'Peace',
  alliance: 'Alliance',
  war: 'War',
};

// Counts a player's event moves, by the player it names. One line per counter.
const PLAYER_EVENTS: [
  counter: string,
  event: string,
  playerOf: (...args: any[]) => Player | null,
  // Whether this one counts, where not every such event does.
  counts?: (...args: any[]) => boolean
][] = [
  // A government that fell into Anarchy by itself (disorder under a Democracy).
  ['governmentCollapses', 'player:government:collapsed', (player) => player],
  ['spaceshipParts', 'player:spaceship:part-built', (player) => player],
  ['spaceshipArrivals', 'player:spaceship:landed', (player) => player],
  // The barbarian leaders a player captured and was paid for.
  ['ransomsReceived', 'barbarians:ransom', (player) => player],
  // A destroyed civilization brought back.
  ['respawned', 'player:respawned', (player) => player],
  ['citiesFounded', 'city:created', (city) => city.player()],
  // Fights (#2361): a unit beaten counts for the player whose unit beat it, and against the player it was.
  ['battlesWon', 'unit:defeated', (unit, by) => by.player()],
  ['unitsLost', 'unit:defeated', (unit) => unit.player()],
  // A city falling into disorder, and a tile near one polluted.
  ['disorders', 'city:civil-disorder', (city) => city.player()],
  ['pollutions', 'city:polluted', (city) => city.player()],
  // The improvements its cities gained, built or bought (#2361): what a leader who prizes building should have more of.
  //  Not a Wonder, which is an improvement too and has a counter of its own, nor the Palace, which a capital is given.
  [
    'improvementsBuilt',
    'city-improvement:created',
    (improvement, city) => city.player(),
    (improvement) => !isA(improvement, 'Wonder') && !isA(improvement, 'Palace'),
  ],
];

// Counts for the game, one per event.
const GAME_EVENTS: [counter: string, event: string][] = [
  ['barbarianRaidsAtSea', 'barbarians:raiders-at-sea'],
  ['barbarianUprisings', 'barbarians:uprising'],
  ['barbarianLandings', 'barbarians:landed'],
  ['barbarianRansoms', 'barbarians:ransom'],
  ['civilWars', 'player:civil-war'],
  ['globalWarmings', 'world:global-warming'],
  ['nuclearMeltdowns', 'city:nuclear-meltdown'],
  ['respawns', 'player:respawned'],
];

export type PlayerCounts = {
  id: string;
  civilization: string;
  // Its leader's class, and each of the leader's traits as `Kind:Trait` by class (`Aggression:Friendly`), so that how
  //  a game went can be set beside the personality that played it (#2361). `null` and none for a player without one.
  leader: string | null;
  traits: string[];
  barbarian: boolean;
  // Turns started under each government, by its class name.
  governmentTurns: { [government: string]: number };
  // Every change of government, and those into Anarchy (a revolution, or a collapse).
  governmentChanges: number;
  revolutions: number;
  // Treaties the player was party to as they were made.
  treaties: { [treaty in Treaty]: number };
  // Units its cities built, in all and by kind.
  unitsBuilt: number;
  unitsBuiltByKind: { [kind: string]: number };
  apolloBuilt: number;
  wondersBuilt: number;
  // Its ships launched, and those that arrived, read from the spaceships at the end.
  spaceshipsLaunched: number;
  spaceshipsArrived: number;
  // Its cities barbarians took.
  citiesTakenByBarbarians: number;
  // The advances it knows at the end: the Barbarians should know none, as v474.05's (#972).
  advancesKnown: number;
  // The cities it took and lost by capture, and at the end the cities it holds and the citizens in them.
  citiesCaptured: number;
  citiesLost: number;
  cities: number;
  population: number;
  // At the end, the tiles around its cities that are still polluted: `pollutions` counts pollution appearing, which
  //  a player that cleans up well and one that never does show alike.
  pollutedTiles: number;
  // At the end, the tiles around its cities that are irrigated, mined or farmed, whoever did it: what a leader who looks
  //  after the land has to show for it (#2361). Not a tile one of its cities stands on, which founding the city irrigates
  //  for nothing. More cities reach more tiles, so it's best read beside `cities`. `improvementsBuilt` is what its cities
  //  have built.
  improvedTiles: number;
  // What three of a leader's finer scales change (#2361), which the counts above can't show:
  //  - the turns that started with the player at war with somebody still in the game: a war declared, with no treaty
  //    in force over it. A bolder leader declares no more wars than another, but makes peace less readily. Under
  //    Civilization's rules two players who have met with no peace also fight undeclared, which isn't counted;
  //  - its attackers, land units with more attack than defence, added up over each turn's start: the army a leader
  //    keeps, where `unitsBuilt` counts what is built to replace losses too;
  //  - at the end, its cities on another landmass than the first city it founded.
  turnsAtWar: number;
  attackerTurns: number;
  // Those of them outside its own cities: a leader weary of war keeps its attackers at home, however many it has.
  attackersOutTurns: number;
  citiesOverseas: number;
  // And `PLAYER_EVENTS`' counters.
  [counter: string]: unknown;
};

export type GameCounts = {
  players: PlayerCounts[];
  // `GAME_EVENTS`' counters, and the treaties made and the barbarians' cities taken, each counted once.
  game: { [counter: string]: number };
};

export type Counting = {
  /** The counts so far for `player`, or `null` for one never seen. */
  of(player: Player): PlayerCounts | null;
  /** Everything counted so far: every player ever seen, barbarians included. */
  report(): GameCounts;
};

/** Starts counting: called once the set has loaded, before the game starts. */
export const startCounting = (): Counting => {
  const counts = new Map<Player, PlayerCounts>(),
    game: { [counter: string]: number } = {
      ...Object.fromEntries(GAME_EVENTS.map(([counter]) => [counter, 0])),
      ...Object.fromEntries(TREATIES.map((treaty) => [treaty, 0])),
      citiesTakenByBarbarians: 0,
    },
    countsOf = (player: Player | null | undefined): PlayerCounts | null => {
      if (!(player instanceof Player)) {
        return null;
      }

      if (!counts.has(player)) {
        counts.set(player, {
          id: player.id(),
          civilization: 'unknown',
          leader: null,
          traits: [],
          barbarian: false,
          governmentTurns: {},
          governmentChanges: 0,
          revolutions: 0,
          treaties: { ceasefire: 0, peace: 0, alliance: 0, war: 0 },
          unitsBuilt: 0,
          unitsBuiltByKind: Object.fromEntries(
            UNIT_KINDS.map(([kind]) => [kind, 0])
          ),
          apolloBuilt: 0,
          wondersBuilt: 0,
          spaceshipsLaunched: 0,
          spaceshipsArrived: 0,
          citiesTakenByBarbarians: 0,
          advancesKnown: 0,
          citiesCaptured: 0,
          citiesLost: 0,
          cities: 0,
          population: 0,
          pollutedTiles: 0,
          improvedTiles: 0,
          turnsAtWar: 0,
          attackerTurns: 0,
          attackersOutTurns: 0,
          citiesOverseas: 0,
          ...Object.fromEntries(PLAYER_EVENTS.map(([counter]) => [counter, 0])),
        });
      }

      return counts.get(player)!;
    };

  // Where each player founded its first city.
  const homes = new Map<Player, unknown>(),
    // The landmass `tile` is on; `null` at sea, or where it can't be read.
    landMassAt = (tile: unknown): unknown =>
      attempt(
        () => landMassRegistryInstance.getByTile(tile as any) ?? null,
        null
      ),
    // Whether a war is in force between two players, as the rules read it (base-diplomacy's `treatyLevel`): one
    //  declared, with no treaty in force over it. A peace that is dropped or broken leaves the war before it standing.
    atWar = (player: Player, other: Player): boolean =>
      attempt(
        () =>
          treatyLevel(
            { interactionRegistry: interactionRegistryInstance } as any,
            player,
            other
          ) === TreatyLevel.War,
        false
      );

  engine.on('city:created', (city: any): void => {
    attempt((): void => {
      const player = city.player();

      if (!homes.has(player)) {
        homes.set(player, city.tile());
      }
    }, undefined);
  });

  // Each player's wars and attackers at each turn's start. Only players still in the game are asked about: a war
  //  with one who has been destroyed is over.
  engine.on('turn:start', (): void => {
    const players = playerRegistryInstance.entries();

    players.forEach((player: Player): void => {
      const entry = countsOf(player)!;

      if (players.some((other) => other !== player && atWar(player, other))) {
        entry.turnsAtWar += 1;
      }

      const attackers = attempt(
        () =>
          unitRegistryInstance
            .getByPlayer(player)
            .filter(
              (unit) =>
                isA(unit, 'Land') &&
                unit.attack().value() > unit.defence().value()
            ),
        []
      );

      entry.attackerTurns += attackers.length;
      entry.attackersOutTurns += attempt(
        () =>
          attackers.filter(
            (unit) =>
              cityRegistryInstance.getByTile(unit.tile())?.player() !== player
          ).length,
        0
      );
    });
  });

  // Each player's government at each turn's start.
  engine.on('turn:start', (): void => {
    playerRegistryInstance.entries().forEach((player: Player): void => {
      const government = attempt(
        () =>
          playerGovernmentRegistryInstance.getByPlayer(player).current()
            ?.constructor.name ?? null,
        null
      );

      if (government === null) {
        return;
      }

      const entry = countsOf(player)!;

      entry.governmentTurns[government] =
        (entry.governmentTurns[government] ?? 0) + 1;
    });
  });

  engine.on(
    'player:government:changed',
    (player: Player, government: unknown): void => {
      const entry = countsOf(player);

      // A player's first government, set as it joins the game, before any turn of theirs has started, isn't a change.
      if (!entry || Object.keys(entry.governmentTurns).length === 0) {
        return;
      }

      entry.governmentChanges += 1;

      if (isA(government, 'Anarchy')) {
        entry.revolutions += 1;
      }
    }
  );

  // Treaties as they are made: the registry is wrapped on this instance, and registers exactly as it would.
  const register = interactionRegistryInstance.register.bind(
      interactionRegistryInstance
    ),
    countTreaty = (treaty: Treaty, players: Player[]): void => {
      game[treaty] += 1;

      players.forEach((player: Player): void => {
        const entry = countsOf(player);

        if (entry) {
          entry.treaties[treaty] += 1;
        }
      });
    },
    pairOf = (players: Player[]): string =>
      players
        .map((player) => player.id())
        .sort()
        .join(':'),
    // An alliance is made with a peace first, where there's none (base-diplomacy's `makeAlliance`, civ2-diplomacy's
    //  `makeTreatyPeace` then `makeAlliance`), so a peace is counted only once the call that made it is over, and not
    //  at all when an alliance between the same players came with it: that is one treaty, the alliance.
    pendingPeaces = new Map<string, Player[]>(),
    countPendingPeaces = (): void => {
      pendingPeaces.forEach((players) => countTreaty('peace', players));
      pendingPeaces.clear();
    };

  interactionRegistryInstance.register = (...interactions: any[]): void => {
    // Only what the registry doesn't hold yet is new (it ignores what it already has), and the registry acts first, so
    //  counting can never stop a declaration being made, nor count one the registry refused.
    const fresh = interactions.filter(
      (interaction) => !interactionRegistryInstance.includes(interaction)
    );

    register(...interactions);

    attempt(
      () =>
        fresh.forEach((interaction): void => {
          // Most specific first: an `Alliance` is a `Peace` too.
          const treaty = MATCH_ORDER.find((candidate) =>
              isA(interaction, TREATY_CLASSES[candidate])
            ),
            players = attempt(() => interaction.players() as Player[], []);

          if (
            treaty === undefined ||
            !interactionRegistryInstance.includes(interaction)
          ) {
            return;
          }

          if (treaty === 'peace') {
            if (pendingPeaces.size === 0) {
              queueMicrotask(countPendingPeaces);
            }

            pendingPeaces.set(pairOf(players), players);

            return;
          }

          if (treaty === 'alliance') {
            pendingPeaces.delete(pairOf(players));
          }

          countTreaty(treaty, players);
        }),
      undefined
    );
  };

  engine.on(
    'city:building-complete',
    (cityBuild: { city(): { player(): Player } }, built: unknown): void => {
      const entry = countsOf(attempt(() => cityBuild.city().player(), null));

      if (!entry || !(built instanceof Unit)) {
        return;
      }

      entry.unitsBuilt += 1;

      UNIT_KINDS.forEach(([kind, is]): void => {
        if (attempt(() => is(built), false)) {
          entry.unitsBuiltByKind[kind] += 1;
        }
      });
    }
  );

  engine.on(
    'wonder:built',
    (built: unknown, city: { player(): Player }): void => {
      const entry = countsOf(attempt(() => city.player(), null));

      if (!entry) {
        return;
      }

      entry.wondersBuilt += 1;

      if (isA(built, 'ApolloProgram')) {
        entry.apolloBuilt += 1;
      }
    }
  );

  engine.on(
    'city:captured',
    (city: unknown, capturingPlayer: Player, previousPlayer: Player): void => {
      const taker = countsOf(capturingPlayer),
        loser = countsOf(previousPlayer);

      if (taker) {
        taker.citiesCaptured += 1;
      }

      if (loser) {
        loser.citiesLost += 1;
      }

      if (!isBarbarian(capturingPlayer)) {
        return;
      }

      game.citiesTakenByBarbarians += 1;

      const entry = countsOf(previousPlayer);

      if (entry) {
        entry.citiesTakenByBarbarians += 1;
      }
    }
  );

  PLAYER_EVENTS.forEach(([counter, event, playerOf, counts]): void =>
    engine.on(event, (...args: any[]): void => {
      if (counts && !attempt(() => counts(...args), false)) {
        return;
      }

      const entry = countsOf(attempt(() => playerOf(...args), null));

      if (entry) {
        (entry[counter] as number) += 1;
      }
    })
  );

  GAME_EVENTS.forEach(([counter, event]): void =>
    engine.on(event, (): void => {
      game[counter] += 1;
    })
  );

  // Barbarians that came out of a hut.
  game.barbarianHuts = 0;

  engine.on(
    'goody-hut:action-performed',
    (goodyHut: unknown, action: unknown): void => {
      if (isA(action, 'Barbarians')) {
        game.barbarianHuts += 1;
      }
    }
  );

  // What is read only at the end: who each player is, their spaceships, the advances they know and their cities.
  const settle = (player: Player, entry: PlayerCounts): PlayerCounts => {
    const ships = attempt(
        () => spaceshipRegistryInstance.getBy('player', player),
        []
      ),
      leader = attempt(() => player.civilization().leader(), null),
      cities = attempt(() => cityRegistryInstance.getByPlayer(player), []),
      centres = new Set(cities.map((city) => attempt(() => city.tile(), null)));

    return {
      ...entry,
      civilization: attempt(
        () => player.civilization().constructor.name,
        entry.civilization
      ),
      leader: leader?.sourceClass().name ?? entry.leader,
      // Looked up by the leader's class when asked, as the personality rules do, not taken from the leader.
      traits: attempt(
        () =>
          leader === null
            ? entry.traits
            : traitRegistryInstance
                .getByLeader(leader.sourceClass() as any)
                .map(
                  (trait) =>
                    `${Object.getPrototypeOf(trait.constructor).name}:${
                      trait.constructor.name
                    }`
                )
                .sort(),
        entry.traits
      ),
      barbarian: attempt(() => isBarbarian(player), entry.barbarian),
      cities: cities.length,
      population: cities.reduce(
        (total, city) =>
          total +
          attempt(() => cityGrowthRegistryInstance.getByCity(city).size(), 0),
        0
      ),
      // Each tile once, however many of the player's cities reach it. Pollution is known by its class's name, as the
      //  rule sets each bring their own package for it.
      pollutedTiles: new Set(
        cities
          .flatMap((city) => attempt(() => city.tiles().entries(), []))
          .filter((tile) =>
            attempt(
              () =>
                tileImprovementRegistryInstance
                  .getByTile(tile)
                  .some((improvement) => isA(improvement, 'Pollution')),
              false
            )
          )
      ).size,
      improvedTiles: new Set(
        cities
          .flatMap((city) => attempt(() => city.tiles().entries(), []))
          .filter((tile) =>
            attempt(
              () =>
                !centres.has(tile) &&
                tileImprovementRegistryInstance
                  .getByTile(tile)
                  .some((improvement) =>
                    worked.some((name) => isA(improvement, name))
                  ),
              false
            )
          )
      ).size,
      // A city whose landmass can't be read, or a player with no first city on record, counts none.
      citiesOverseas: ((): number => {
        const home = homes.has(player) ? landMassAt(homes.get(player)) : null;

        return home === null
          ? 0
          : cities.filter((city) => {
              const landMass = landMassAt(attempt(() => city.tile(), null));

              return landMass !== null && landMass !== home;
            }).length;
      })(),
      spaceshipsLaunched: ships.filter((ship) => ship.launched() !== false)
        .length,
      spaceshipsArrived: ships.filter((ship) => ship.successful() === true)
        .length,
      advancesKnown: attempt(
        () =>
          playerResearchRegistryInstance.getByPlayer(player).complete().length,
        entry.advancesKnown
      ),
    };
  };

  return {
    of: (player: Player): PlayerCounts | null => {
      countPendingPeaces();

      return counts.has(player) ? settle(player, counts.get(player)!) : null;
    },
    report: (): GameCounts => {
      countPendingPeaces();

      // Every player still in the game, whether or not anything happened to them.
      playerRegistryInstance.entries().forEach((player) => countsOf(player));

      return {
        players: [...counts.entries()].map(([player, entry]) =>
          settle(player, entry)
        ),
        game: { ...game },
      };
    },
  };
};

export default startCounting;
