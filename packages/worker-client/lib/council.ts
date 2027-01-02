// The High Council (#2122): five advisers, each with one thing to say of the player's position, worked out here so the
//  page knows no rules (#274). What they judge by is the computer players' own (`simple-ai-client`), so their advice is
//  as good as a computer player's play, and changes with it.
//
// **They know only what the player does.** Other players' units are counted only where the player sees them (`sees`), and
//  other civilizations are judged by the reports the player can open: the Intelligence Report and the Power list.
//
// It only reads: nothing here may change the game, draw a random number, or keep anything a computer player would
//  later use, as the player's own seat may be played by one (`Automation`).

import AdvanceGrade from '@civ-clone/base-leader-personality/Rules/Player/AdvanceGrade';
import Advance from '@civ-clone/core-science/Advance';
import City from '@civ-clone/core-city/City';
import { isAboard } from '../AdditionalData/aboard';
import CityGrowth from '@civ-clone/core-city-growth/CityGrowth';
import CityImprovement from '@civ-clone/core-city-improvement/CityImprovement';
import CivilDisorder from '@civ-clone/core-city-happiness/Rules/CivilDisorder';
import {
  CivilizationPowerRow,
  IntelligenceRow,
} from '@civ-clone/ui-protocol/reports';
import Cost from '@civ-clone/core-city/Rules/Cost';
import {
  CouncilAdvice,
  CouncilAdviser,
  CouncilReport,
  councilAdvisers,
} from '@civ-clone/ui-protocol/council';
import {
  Food,
  Gold,
  PopulationUnhappiness,
  Production,
} from '@civ-clone/library-city/Yields';
import { governmentOf } from './governmentOf';
import { Despotism } from '@civ-clone/library-government/Governments';
import Game from '@civ-clone/core-game/Game';
import Government from '@civ-clone/core-government/Government';
import { Palace } from '@civ-clone/library-city/CityImprovements';
import Player from '@civ-clone/core-player/Player';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import Yield from '@civ-clone/core-yield/Yield';
import YieldModifier from '@civ-clone/core-city/Rules/YieldModifier';
import YieldRule from '@civ-clone/core-city/Rules/Yield';
import {
  bestGovernment,
  scoresGovernments,
} from '@civ-clone/simple-ai-client/lib/Government/score';
import { currentWorkerRules } from '../workerRules';
import {
  THREAT_RADIUS,
  defendersWanted,
} from '@civ-clone/simple-ai-client/lib/Civ1/defence';
import { hasTreaty } from '@civ-clone/simple-ai-client/lib/Player/treaties';
import { isDefender } from '@civ-clone/simple-ai-client/lib/City/defence';
import { pendingRevolution } from '@civ-clone/base-government-change/lib/revolution';
import { preferredGovernment } from '@civ-clone/simple-ai-client/lib/Civ1/government';
import { reduceYield } from '@civ-clone/core-yield/lib/reduceYields';
import { revolutionTerms } from '@civ-clone/base-government-change/lib/terms';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import { wantedAdvances } from '@civ-clone/simple-ai-client/lib/Science/wantedAdvances';
import { willGrow } from '@civ-clone/simple-ai-client/lib/City/disorder';

// What the strategies read the game through.
type Strategies = Parameters<typeof defendersWanted>[0];

export type CouncilDependencies = {
  game: Game;
  /** Whether the page is sent `unit`, which isn't the player's, where it is now. What the map draws of those is less. */
  sees: (unit: Unit) => boolean;
  /** The Intelligence Report and the Power list, as the player would be shown them. */
  intelligence: () => IntelligenceRow[];
  power: () => CivilizationPowerRow[];
};

type Chamber = {
  player: Player;
  cities: City[];
  strategies: Strategies;
  // A city's yields, worked out once: they aren't cheap, and more than one adviser asks.
  yieldsOf: (city: City) => Yield[];
} & CouncilDependencies;

// A treasury that lasts longer than this isn't worth raising.
const BANKRUPT_WITHIN = 15;
// The most of the treasury to spend at once, and the fewest turns worth buying.
const SPEND_SHARE = 1 / 2;
const TURNS_WORTH_BUYING = 5;
// A wait longer than this is no worse than it: everything is a long way off in a city that makes next to nothing.
const LONGEST_WAIT = 30;
// What of an advance's gifts are named.
const MOST_GIFTS = 3;

/**
 * Whether `unit`, which isn't `player`'s, is one the map draws for them: seen where it is, the one on top of its tile, not
 *  in somebody else's city, which shows only that there's somebody in it, and not aboard a ship at sea. The page is sent
 *  the others too, but never shows them, and the council mustn't either.
 *
 * The one on top is the first on the tile: the map's `unitShown` goes by defence, but the page isn't told anybody else's.
 */
const shownTo = ({
  game,
  sees,
}: CouncilDependencies): ((player: Player, unit: Unit) => boolean) => {
  const tops = new Map<Tile, Unit | null>(),
    // Nor beside a unit of the player's own, which the map draws instead. No rules let that happen yet.
    top = (player: Player, tile: Tile): Unit | null =>
      game.cities.getByTile(tile) !== null ||
      game.units.getByTile(tile).some((unit) => unit.player() === player)
        ? null
        : game.units
            .getByTile(tile)
            .find(
              (unit) =>
                unit.player() !== player &&
                sees(unit) &&
                !(tile.isWater() && isAboard(unit, game.transports))
            ) ?? null;

  return (player, unit) => {
    const tile = unit.tile();

    if (!tops.has(tile)) {
      tops.set(tile, top(player, tile));
    }

    return tops.get(tile) === unit;
  };
};

/**
 * The game as the strategies read it, with the units on each tile those the player is shown. They have no random numbers
 *  to draw: advice is the same however often it's asked for, and a game's own dice aren't rolled for it.
 */
const strategiesOf = (
  player: Player,
  dependencies: CouncilDependencies
): Strategies => {
  const { game } = dependencies,
    { units } = game,
    shown = shownTo(dependencies),
    seen = (unit: Unit): boolean =>
      unit.player() === player || shown(player, unit),
    unitRegistry = {
      getByTile: (tile: Tile): Unit[] => units.getByTile(tile).filter(seen),
      getByPlayer: (owner: Player): Unit[] =>
        units.getByPlayer(owner).filter(seen),
      getByCity: (city: City): Unit[] => units.getByCity(city).filter(seen),
      entries: (): Unit[] => units.entries().filter(seen),
    };

  return {
    cityGrowthRegistry: game.cityGrowth,
    cityImprovementRegistry: game.cityImprovements,
    cityRegistry: game.cities,
    interactionRegistry: game.interactions,
    playerGovernmentRegistry: game.playerGovernments,
    playerTradeRatesRegistry: game.playerTradeRates,
    ruleRegistry: game.rules,
    turn: game.turn,
    unitRegistry,
    workedTileRegistry: game.workedTiles,
  } as unknown as Strategies;
};

// Whether the rules find `city` in disorder with these yields.
const disorderly = ({ game }: Chamber, city: City, yields: Yield[]): boolean =>
  game.rules.process(CivilDisorder, city, yields).some((result) => result);

const sizeOf = ({ game }: Chamber, city: City): number =>
  game.cityGrowth.getByCity(city).size();

// `city`'s yields with one more unhappy citizen, added up as `City#yields` adds them: before what calms its citizens
//  (`Cost`), so a Temple with nobody left to calm calms the new one. Added to the finished yields, it would look like
//  trouble in every city that has a Temple to spare.
const yieldsWithOneMore = ({ game }: Chamber, city: City): Yield[] => {
  const yields: Yield[] = [],
    push = (more: Yield | Yield[] | void): void => {
      if (more) {
        yields.push(...(more instanceof Yield ? [more] : more));
      }
    };

  game.rules.get(YieldRule).forEach((rule: YieldRule): void => {
    if (rule.validate(city, yields)) {
      push(rule.process(city, yields));
    }
  });

  push(new PopulationUnhappiness(1));

  const base = [...yields];

  game.rules.get(YieldModifier).forEach((rule: YieldModifier): void => {
    if (rule.validate(city, yields, base)) {
      push(rule.process(city, yields, base));
    }
  });

  game.rules.get(Cost).forEach((rule: Cost): void => {
    if (rule.validate(city, yields)) {
      push(rule.process(city, yields));
    }
  });

  return yields;
};

// Whether `city` can't grow past its size as it is, for want of an Aqueduct or the like: what the page says in place of
//  the turns to its growth (#781), by the rules' own data.
const heldBack = ({ game }: Chamber, city: City): boolean =>
  game.additionalData
    .getByType(CityGrowth)
    .some(
      (additional) =>
        additional.key() === 'limit' &&
        Boolean(additional.data(game.cityGrowth.getByCity(city)))
    );

// Whether `city` has a tile for its next citizen to work. Without one they're an Entertainer, whose luxuries can keep the
//  rest content, so nobody is warned of them.
const hasFreeTile = ({ game, player }: Chamber, city: City): boolean => {
  const known = game.playerWorlds.getByPlayer(player);

  return city
    .tiles()
    .entries()
    .some(
      (tile: Tile) =>
        game.workedTiles.tileCanBeWorkedBy(tile, city) && known.includes(tile)
    );
};

// Whether `city`'s next citizen would be born unhappy: where its size has made some so already, or it's at the number
//  the rules have born content. Not where the rules don't say: no warning is better than a false one.
const nextIsUnhappy = (
  chamber: Chamber,
  city: City,
  yields: Yield[]
): boolean => {
  const content = currentWorkerRules()?.bornContent?.(city) ?? null;

  return (
    yields.some(
      (cityYield) =>
        cityYield instanceof PopulationUnhappiness && cityYield.value() > 0
    ) ||
    (content !== null && sizeOf(chamber, city) >= content)
  );
};

const highest = <T>(items: T[], value: (item: T) => number): T | undefined =>
  items.reduce<T | undefined>(
    (best, item) =>
      best === undefined || value(item) > value(best) ? item : best,
    undefined
  );

const war = (chamber: Chamber): CouncilAdvice | null => {
  const { cities, player, strategies } = chamber,
    guarded = cities.map((city) => {
      const defenders = strategies.unitRegistry
          .getByTile(city.tile())
          .filter(
            (unit) => unit.player() === player && isDefender(unit)
          ).length,
        attackers = city
          .tile()
          .getSurroundingArea(THREAT_RADIUS)
          .entries()
          .flatMap((tile: Tile) => strategies.unitRegistry.getByTile(tile))
          .filter(
            (unit: Unit) =>
              unit.player() !== player &&
              unit.attack().value() > 0 &&
              !hasTreaty(strategies, player, unit.player())
          ),
        wanted = defendersWanted(strategies, city);

      return { attackers, city, defenders, wanted };
    }),
    short = guarded.filter(({ defenders, wanted }) => defenders < wanted),
    threatened = highest(
      short.filter(({ attackers }) => attackers.length > 0),
      // The shortest of defenders first, and of those the largest.
      ({ city, defenders, wanted }) =>
        (wanted - defenders) * 1000 + sizeOf(chamber, city)
    );

  if (threatened !== undefined) {
    const { attackers, city, defenders, wanted } = threatened,
      strongest = highest(attackers, (unit) => unit.attack().value())!,
      owner = strongest.player();

    return {
      adviser: 'war',
      say: 'threatened',
      city: city.id(),
      unit: strongest.sourceClass().name,
      civilization: typeNameOf(owner.civilization().sourceClass()),
      // Theirs alone, as it's they who are named, whoever else is there.
      attackers: attackers.filter((unit) => unit.player() === owner).length,
      defenders,
      wanted,
    };
  }

  const undefended = highest(
    short.filter(({ defenders }) => defenders === 0),
    ({ city }) => sizeOf(chamber, city)
  );

  return undefended === undefined
    ? null
    : {
        adviser: 'war',
        say: 'undefended',
        city: undefended.city.id(),
        wanted: undefended.wanted,
      };
};

// The government a computer player would change to in the player's place, if any: never back to Despotism, and not
//  while a revolution is under way.
const betterGovernment = ({
  game,
  player,
  strategies,
}: Chamber): typeof Government | null => {
  const terms = revolutionTerms(game.rules),
    playerGovernment = governmentOf(player, game.playerGovernments);

  if (
    terms === null ||
    playerGovernment === null ||
    playerGovernment.is(terms.Interim) ||
    pendingRevolution(terms.key, playerGovernment, game.pendingEffects) !== null
  ) {
    return null;
  }

  const available = playerGovernment.available(),
    // Where the rules give no scores, as Civ1's don't, a computer player goes by a fixed order, which is better than
    //  Despotism but says nothing of which of two others is better: it never goes back to Democracy, say.
    preferred = scoresGovernments(strategies, available)
      ? bestGovernment(strategies, player, available)
      : playerGovernment.is(Despotism)
      ? preferredGovernment(strategies, player, available)
      : null;

  return preferred === null ||
    preferred === Despotism ||
    !available.includes(preferred) ||
    playerGovernment.is(preferred)
    ? null
    : preferred;
};

const people = (chamber: Chamber): CouncilAdvice | null => {
  const { cities, game, strategies } = chamber,
    inCities = cities.map((city) => {
      const yields = chamber.yieldsOf(city);

      return { city, disorder: disorderly(chamber, city, yields), yields };
    }),
    largest = (among: typeof inCities) =>
      highest(among, ({ city }) => sizeOf(chamber, city)),
    disorder = inCities.filter((entry) => entry.disorder),
    worst = largest(disorder);

  if (worst !== undefined) {
    return {
      adviser: 'people',
      say: 'disorder',
      city: worst.city.id(),
      cities: disorder.length,
    };
  }

  const hungry = largest(
    inCities.filter(({ city, yields }) => {
      const food = reduceYield(yields, Food);

      return (
        food < 0 &&
        game.cityGrowth.getByCity(city).progress().value() + food < 0
      );
    })
  );

  if (hungry !== undefined) {
    return {
      adviser: 'people',
      say: 'hungry',
      city: hungry.city.id(),
      short: -reduceYield(hungry.yields, Food),
    };
  }

  const unrest = largest(
    inCities.filter(
      ({ city, yields }) =>
        willGrow(strategies, city, yields) &&
        !heldBack(chamber, city) &&
        hasFreeTile(chamber, city) &&
        nextIsUnhappy(chamber, city, yields) &&
        disorderly(chamber, city, yieldsWithOneMore(chamber, city))
    )
  );

  if (unrest !== undefined) {
    return { adviser: 'people', say: 'unrest', city: unrest.city.id() };
  }

  const government = betterGovernment(chamber);

  return government === null
    ? null
    : {
        adviser: 'people',
        say: 'government',
        government: typeNameOf(government),
      };
};

const trade = ({
  cities,
  game,
  player,
  yieldsOf,
}: Chamber): CouncilAdvice | null => {
  const treasury = game.playerTreasuries.getByPlayerAndType(player, Gold),
    gold = Math.floor(treasury.value()),
    perTurn = treasury.perTurn();

  if (perTurn < 0) {
    const turns = Math.floor(gold / -perTurn);

    if (turns <= BANKRUPT_WITHIN) {
      return {
        adviser: 'trade',
        say: 'bankrupt',
        gold,
        loss: Math.ceil(-perTurn),
        turns,
      };
    }
  }

  // The improvement or Wonder that saves the most turns for its price, of those that don't take too much of the gold.
  const offers = cities.flatMap((city) => {
      const cityBuild = game.cityBuilds.getByCity(city),
        item = cityBuild.building()?.item() as Function | undefined,
        remaining = cityBuild.remaining();

      if (
        item === undefined ||
        !(item.prototype instanceof CityImprovement) ||
        !(remaining > 0)
      ) {
        return [];
      }

      const price = treasury
          .cost(city)
          .find((cost) => cost.resource() === treasury.yield())
          ?.value(),
        shields = reduceYield(yieldsOf(city), Production),
        turns = shields > 0 ? Math.ceil(remaining / shields) : null;

      return price === undefined ||
        !(price > 0) ||
        price > gold * SPEND_SHARE ||
        (turns !== null && turns < TURNS_WORTH_BUYING)
        ? []
        : [{ city, item, price, turns }];
    }),
    // The turns saved, for less the more of the gold it takes: neither the cheapest thing going nor all there is to
    //  spend.
    best = highest(
      offers,
      ({ price, turns }) =>
        Math.min(turns ?? LONGEST_WAIT, LONGEST_WAIT) *
        (1 - price / (gold * SPEND_SHARE + 1))
    );

  return best === undefined
    ? null
    : {
        adviser: 'trade',
        say: 'buy',
        city: best.city.id(),
        item: best.item.name,
        cost: Math.ceil(best.price),
        gold,
        turns: best.turns,
      };
};

const science = ({
  game,
  player,
  strategies,
}: Chamber): CouncilAdvice | null => {
  const research = game.playerResearch.getByPlayer(player),
    researching = research.researching(),
    // With nothing being studied, one of those on offer, which can be fewer than could be studied (Civ1 leaves some
    //  out). Which will be on offer once this one's known can't be told yet.
    available = (
      researching === null ? research.offered() : research.available()
    ).filter((AdvanceType) => AdvanceType !== researching),
    wanted = wantedAdvances(strategies, player) ?? [],
    availableWanted = available.filter((AdvanceType) =>
      wanted.includes(AdvanceType)
    ),
    judged = (availableWanted.length > 0 ? availableWanted : available).map(
      (AdvanceType) => ({
        AdvanceType,
        gives: giftsOf(game, player, AdvanceType),
        grades: game.rules.process(AdvanceGrade, player, AdvanceType),
      })
    ),
    graded = judged.filter(({ grades }) => grades.length > 0),
    // By how keen the player's leader is on each: a computer player draws lots among them, weighted by that, and an
    //  adviser names the first. Where no rule says (most of Civilization II's leaders), it would take any of them: the
    //  adviser would have the one that gives the most to build.
    best =
      graded.length > 0
        ? highest(graded, ({ grades }) =>
            grades.reduce((total: number, grade: number) => total + grade, 0)
          )
        : highest(judged, ({ gives }) => gives.length);
  return best === undefined
    ? null
    : {
        adviser: 'science',
        say: researching === null ? 'choose' : 'next',
        advance: best.AdvanceType.name,
        gives: best.gives.slice(0, MOST_GIFTS),
      };
};

// The units, improvements and Wonders `AdvanceType` is needed for, and the governments it brings. Not a Wonder that's been
//  built, which nobody can build again and the Wonders report shows everyone, nor the Palace, which every player has, nor another
//  civilization's own unit.
const giftsOf = (
  game: Game,
  player: Player,
  AdvanceType: typeof Advance
): string[] => {
  const built = new Set<unknown>(
      game.wonders.entries().map((wonder) => wonder.sourceClass())
    ),
    buildable = new Set<unknown>(game.availableCityBuildItems.entries()),
    subjects = game.requirements
      .leadsTo(AdvanceType, 'requires')
      .map(({ subject }) => subject as Function)
      .filter(
        (subject) =>
          subject.prototype instanceof Government ||
          (buildable.has(subject) &&
            !built.has(subject) &&
            subject !== Palace &&
            (currentWorkerRules()?.buildableBy?.(subject, player) ?? true))
      );

  return [
    // A government first, as the larger change.
    ...new Set(
      [
        ...subjects.filter(
          (subject) => subject.prototype instanceof Government
        ),
        ...subjects,
      ].map((subject) => typeNameOf(subject))
    ),
  ];
};

const diplomacy = ({ intelligence, power }: Chamber): CouncilAdvice | null => {
  const ranked = power(),
    ours = ranked.find(({ own }) => own)?.power ?? 0,
    powerOf = ({ civilization }: IntelligenceRow): number =>
      ranked.find((row) => !row.own && row.civilization === civilization)
        ?.power ?? 0,
    stronger = intelligence().filter((row) => powerOf(row) > ours),
    atWar = highest(
      stronger.filter(({ treaty }) => treaty === 'war'),
      powerOf
    ),
    noTreaty = highest(
      stronger.filter(({ treaty }) => treaty === 'contact'),
      powerOf
    ),
    with_ = atWar ?? noTreaty;

  return with_ === undefined
    ? null
    : {
        adviser: 'diplomacy',
        say: atWar === undefined ? 'treaty' : 'war',
        civilization: with_.civilization,
      };
};

const speakers: {
  [adviser in CouncilAdviser]: (chamber: Chamber) => CouncilAdvice | null;
} = { war, people, trade, science, diplomacy };

/** What each adviser has to say to `player`, in the council's order. */
export const councilReport = (
  player: Player,
  dependencies: CouncilDependencies
): CouncilReport => {
  const known = new Map<City, Yield[]>(),
    yieldsOf = (city: City): Yield[] => {
      const yields = known.get(city) ?? city.yields();

      known.set(city, yields);

      return yields;
    };

  const chamber: Chamber = {
    ...dependencies,
    player,
    cities: dependencies.game.cities
      .getByPlayer(player)
      .filter((city) => !city.destroyed()),
    strategies: strategiesOf(player, dependencies),
    yieldsOf,
  };

  return councilAdvisers.map((adviser) => {
    // A plugin's rules may not expect what's asked of them here. One adviser with nothing to say mustn't silence the
    //  others.
    try {
      return speakers[adviser](chamber) ?? { adviser, say: 'quiet' };
    } catch (error) {
      console.error(`The council's ${adviser} adviser couldn't speak:`, error);

      return { adviser, say: 'quiet' };
    }
  });
};

export default councilReport;
