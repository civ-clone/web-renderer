// The pace of research in a headless game (civ-clone/web-renderer#1133): what each player had every so many turns, and
//  each advance as it was gained, with how. `tools/soak.js --pace` turns it on.
//
// Only listens and reads, as `lib/counters` does: no random number, no rule, no new entity, so a game measured plays as
//  one that isn't (`tools/soak-self-test.js` compares the two). A city's yields are the ones the engine worked out for
//  its turn, seen as they go to the `ProcessYield` rules, never asked for again, as asking makes new ones.
//
// It writes as it goes, a line of JSON for each sample and one at the end, so a game that is stopped keeps what it had.

import AIClient from '@civ-clone/core-ai-client/AIClient';
import City from '@civ-clone/core-city/City';
import Player from '@civ-clone/core-player/Player';
import PlayerResearch from '@civ-clone/core-science/PlayerResearch';
import ProcessYield from '@civ-clone/core-city/Rules/ProcessYield';
import Unit from '@civ-clone/core-unit/Unit';
import isBarbarian from '@civ-clone/base-civilization-barbarian/isBarbarian';
import { instance as cityBuildRegistryInstance } from '@civ-clone/core-city-build/CityBuildRegistry';
import { instance as cityGrowthRegistryInstance } from '@civ-clone/core-city-growth/CityGrowthRegistry';
import { instance as cityImprovementRegistryInstance } from '@civ-clone/core-city-improvement/CityImprovementRegistry';
import { instance as cityRegistryInstance } from '@civ-clone/core-city/CityRegistry';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as interactionRegistryInstance } from '@civ-clone/core-diplomacy/InteractionRegistry';
import { instance as playerGovernmentRegistryInstance } from '@civ-clone/core-government/PlayerGovernmentRegistry';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { instance as playerTradeRatesRegistryInstance } from '@civ-clone/core-trade-rate/PlayerTradeRatesRegistry';
import { instance as playerTreasuryRegistryInstance } from '@civ-clone/core-treasury/PlayerTreasuryRegistry';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';
import { instance as tileImprovementRegistryInstance } from '@civ-clone/core-tile-improvement/TileImprovementRegistry';
import { instance as turnInstance } from '@civ-clone/core-turn-based-game/Turn';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';
import { instance as wonderRegistryInstance } from '@civ-clone/core-wonder/WonderRegistry';
import { appendFileSync, readFileSync } from 'fs';

/** How an advance was gained. `other` names its source file in the log, so a new way shows itself. */
export type Route =
  | 'researched'
  | 'swapped'
  | 'talks'
  | 'stolen'
  | 'captured'
  | 'hut'
  | 'wonder'
  | 'start'
  | 'other';

// The source file that called `addAdvance`, or that completed research at once: the first line that matches wins.
const ROUTES: [Route, RegExp][] = [
  ['swapped', /civ2-diplomacy\/lib\/rules\/turnStart\.ts$/],
  ['talks', /(-diplomacy|base-deal-[a-z-]+)\//],
  ['stolen', /steal-technology\//],
  ['captured', /base-science-research\/lib\/captured\.ts$/],
  ['hut', /goody-hut/],
  ['wonder', /-wonder\//],
  [
    'start',
    /(balanceStarts|startHandicap|respawn|civilWar|playerResearch)\.ts$/,
  ],
];

/** The route of an advance gained by a call from `sources`, the nearest caller first. */
export const routeOf = (sources: string[], otherwise: Route = 'other'): Route =>
  sources
    .map((source) => ROUTES.find(([, matches]) => matches.test(source))?.[0])
    .find((route) => route !== undefined) ?? otherwise;

/**
 * Where each line of the bundle this runs from came from: esbuild leaves a comment naming the file ahead of each. So a
 *  caller is told by the package it's in, which names a mechanism, rather than by a function's name.
 */
export const sourcesOf = (bundle: string): ((stack: string) => string[]) => {
  const starts: [line: number, source: string][] = [];

  bundle.split('\n').forEach((text, index) => {
    const [, source] = /^\s*\/\/ (\S+\.[jt]sx?)$/.exec(text) ?? [];

    if (source !== undefined) {
      starts.push([index + 1, source]);
    }
  });

  return (stack) =>
    [...stack.matchAll(/:(\d+):\d+\)?$/gm)]
      .map(([, line]) => {
        let low = 0,
          high = starts.length;

        while (low < high) {
          const middle = (low + high) >> 1;

          if (starts[middle]![0] <= Number(line)) {
            low = middle + 1;
          } else {
            high = middle;
          }
        }

        return starts[low - 1]?.[1] ?? '';
      })
      .filter((source) => source !== '');
};

const attempt = <T>(read: () => T, fallback: T): T => {
  try {
    return read();
  } catch (e) {
    return fallback;
  }
};

const nameOf = (value: unknown): string =>
  (value as object | null)?.constructor?.name ?? 'none';

const countBy = (names: string[]): { [name: string]: number } =>
  names.reduce((counts, name) => {
    counts[name] = (counts[name] ?? 0) + 1;

    return counts;
  }, {} as { [name: string]: number });

export type Gained = {
  turn: number;
  advance: string;
  route: Route;
  // The nearest caller outside core-science, for `other` and to tell a swap at a meeting from one between allies.
  by: string;
};

/** What one player had done since the last sample, summed over its turns. */
type Period = {
  turns: number;
  yields: { [name: string]: number };
  bulbs: { city: number; other: number };
  disorder: number;
  celebrations: number;
  governments: { [government: string]: number };
};

const emptyPeriod = (): Period => ({
  turns: 0,
  yields: {},
  bulbs: { city: 0, other: 0 },
  disorder: 0,
  celebrations: 0,
  governments: {},
});

export type PaceOptions = {
  // A sample every this many turns, and at turn 1 and the end.
  every: number;
  // The file each line is added to, or `null` to keep them only in the report.
  file: string | null;
  seed: number;
};

export type Pace = {
  /** Writes the last sample and the game's end. */
  finish(): object;
};

const EVENTS = [
  'civ2-diplomacy:computers-allied',
  'civ2-diplomacy:computers-ended-alliance',
  'civ2-diplomacy:computers-made-peace',
  'civ2-diplomacy:computers-went-to-war',
  'civ2-diplomacy:contact-lapsed',
  'city:captured',
  'city:destroyed',
  'unit:trade-route-established',
];

/** Starts measuring: called once the set has loaded, before the game starts. */
export const startPace = ({ every, file, seed }: PaceOptions): Pace => {
  const callers = sourcesOf(readFileSync(__filename, 'utf8')),
    gained = new Map<Player, Gained[]>(),
    periods = new Map<Player, Period>(),
    // Each city's yields on its last turn.
    lastYields = new Map<City, { [name: string]: number }>(),
    yieldsOn = new Map<City, number>(),
    events: { [event: string]: number } = {},
    milestones: { turn: number; what: string; player: string }[] = [],
    // How often the units of two computer players came side by side on one turn, and how many swaps they made, by pair:
    //  a rule that decides once a turn makes one, however often they meet.
    meetings = new Map<string, number>(),
    swaps: object[] = [],
    samples: object[] = [],
    turn = (): number => turnInstance.value(),
    gainedBy = (player: Player): Gained[] => {
      if (!gained.has(player)) {
        gained.set(player, []);
      }

      return gained.get(player)!;
    },
    periodOf = (player: Player): Period => {
      if (!periods.has(player)) {
        periods.set(player, emptyPeriod());
      }

      return periods.get(player)!;
    },
    // Who called, nearest first, leaving out this file and core-science itself.
    calledFrom = (): string[] => {
      const limit = Error.stackTraceLimit;

      Error.stackTraceLimit = 40;

      const { stack = '' } = new Error();

      Error.stackTraceLimit = limit;

      return callers(stack).filter(
        (source) =>
          !source.includes('lib/pace.ts') && !source.includes('core-science/')
      );
    },
    civilizationOf = (player: Player): string =>
      attempt(() => nameOf(player.civilization()), 'unknown'),
    knownBy = (player: Player): string[] =>
      attempt(
        () =>
          playerResearchRegistryInstance
            .getByPlayer(player)
            .complete()
            .map(nameOf),
        []
      ),
    write = (line: object): void => {
      if (file !== null) {
        appendFileSync(file, `${JSON.stringify({ seed, ...line })}\n`);
      }
    };

  // Advances gained: `check()` completes research, `addAdvance()` is every other way.
  const research = PlayerResearch.prototype,
    { add, addAdvance, check } = research;

  // The yield a city's turn hands to the rules now, so its bulbs are told from a Caravan's or a Wonder's.
  let processing = false,
    // Who is adding bulbs, while they're added: none for a city's own. A gift that completes an advance without adding
    //  any (Darwin's Voyage) leaves it `null`.
    adding: string[] | null = null;

  research.add = function (this: PlayerResearch, researchYield) {
    const { bulbs } = periodOf(this.player()),
      before = adding;

    bulbs[processing ? 'city' : 'other'] += researchYield.value();
    adding = processing ? [] : calledFrom();

    try {
      return add.call(this, researchYield);
    } finally {
      adding = before;
    }
  };

  const noted = <Args extends unknown[]>(
    call: (this: PlayerResearch, ...args: Args) => void,
    sources: () => string[],
    otherwise: Route
  ) =>
    function (this: PlayerResearch, ...args: Args): void {
      const complete = this.complete(),
        before = complete.length,
        // Read before the call, as an advance can bring another (the Great Library's) before it returns.
        at = gainedBy(this.player()).length;

      call.apply(this, args);

      if (complete.length === before) {
        return;
      }

      const from = sources();

      gainedBy(this.player()).splice(at, 0, {
        turn: turn(),
        advance: nameOf(complete[before]),
        route: routeOf(from, otherwise),
        // From its package on: pnpm's own folder for it says nothing more.
        by: (from[0] ?? 'research').replace(/^.*\/@civ-clone\//, ''),
      });
    };

  research.addAdvance = noted(addAdvance, calledFrom, 'other');
  research.check = noted(check, () => adding ?? calledFrom(), 'researched');

  // A city's yields for its turn, as the rules are given them.
  const { process: processRules } = ruleRegistryInstance;

  ruleRegistryInstance.process = function (
    this: typeof ruleRegistryInstance,
    ...args: any[]
  ) {
    if (args[0] !== ProcessYield) {
      return (processRules as any).apply(this, args);
    }

    const [, cityYield, city] = args as [unknown, any, City],
      { yields } = periodOf(city.player()),
      name = nameOf(cityYield),
      before = processing;

    yields[name] = (yields[name] ?? 0) + cityYield.value();

    // A city's yields come a kind at a time as its player's turn starts, and are kept until the next one's.
    if (yieldsOn.get(city) !== turn()) {
      yieldsOn.set(city, turn());
      lastYields.set(city, {});
    }

    const last = lastYields.get(city)!;

    last[name] = (last[name] ?? 0) + cityYield.value();
    processing = true;

    try {
      return (processRules as any).apply(this, args);
    } finally {
      processing = before;
    }
  } as typeof ruleRegistryInstance.process;

  EVENTS.forEach((event) => {
    events[event] = 0;
    engine.on(event, (): void => {
      events[event] += 1;
    });
  });

  engine.on('city:civil-disorder', (city: City): void => {
    periodOf(city.player()).disorder += 1;
  });
  engine.on('city:leader-celebration', (city: City): void => {
    periodOf(city.player()).celebrations += 1;
  });

  (
    [
      ['launched', 'player:spaceship:launched'],
      ['landed', 'player:spaceship:landed'],
      ['part', 'player:spaceship:part-built'],
    ] as const
  ).forEach(([what, event]) =>
    engine.on(event, (first: any): void => {
      const player = first instanceof Player ? first : first?.player?.();

      milestones.push({
        turn: turn(),
        what,
        player: player instanceof Player ? player.id() : 'unknown',
      });
    })
  );
  engine.on('wonder:built', (wonder: unknown, city: City): void => {
    milestones.push({
      turn: turn(),
      what: nameOf(wonder),
      player: attempt(() => city.player().id(), 'unknown'),
    });
  });

  // Each tile beside a computer player's land unit, once it has moved on land, that another's land unit is on.
  engine.on('unit:moved', (unit: Unit): void => {
    const tile = unit.tile();

    if (tile.isWater() || isBarbarian(unit.player())) {
      return;
    }

    tile.getNeighbours().forEach((neighbour) => {
      if (neighbour.isWater()) {
        return;
      }

      const other = unitRegistryInstance.getByTile(neighbour)[0]?.player();

      if (
        other !== undefined &&
        other !== unit.player() &&
        !isBarbarian(other)
      ) {
        const pair = [unit.player().id(), other.id()].sort().join(' ');

        meetings.set(pair, (meetings.get(pair) ?? 0) + 1);
      }
    });
  });

  const settleMeetings = (): void => {
      // The turn before this one: `turn:start` has just moved the turn on.
      const last = turn() - 1,
        players = new Map(
          playerRegistryInstance
            .entries()
            .map((player) => [player.id(), player])
        );

      meetings.forEach((times, pair) => {
        const [one, two] = pair.split(' ').map((id) => players.get(id)),
          swapped = (player: Player | undefined): number =>
            player === undefined
              ? 0
              : gainedBy(player).filter(
                  ({ turn: at, route }) => at === last && route === 'swapped'
                ).length;

        if (one === undefined || two === undefined) {
          return;
        }

        const made = Math.min(swapped(one), swapped(two));

        if (made > 0) {
          const [ones, twos] = [new Set(knownBy(one)), new Set(knownBy(two))];

          swaps.push({
            turn: last,
            pair: [one.id(), two.id()],
            meetings: times,
            // Swaps either made this turn, with anyone.
            made,
            // What each could still have had from the other, once they had swapped.
            left: [
              [...twos].filter((name) => !ones.has(name)).length,
              [...ones].filter((name) => !twos.has(name)).length,
            ],
          });
        }
      });
      meetings.clear();
    },
    sampleOf = (player: Player): object => {
      const cities = cityRegistryInstance.getByPlayer(player),
        units = unitRegistryInstance.getByPlayer(player),
        playerResearch = attempt(
          () => playerResearchRegistryInstance.getByPlayer(player),
          null
        ),
        worked = cities.flatMap((city) =>
          attempt(() => city.tilesWorked().entries(), [])
        ),
        period = periodOf(player);

      periods.set(player, emptyPeriod());

      return {
        id: player.id(),
        civilization: civilizationOf(player),
        computer: clientRegistryInstance
          .getBy('player', player)
          .some((client) => client instanceof AIClient),
        advances: knownBy(player).length,
        gained: countBy(gainedBy(player).map(({ route }) => route)),
        cities: cities.length,
        citizens: cities.reduce(
          (sum, city) =>
            sum +
            attempt(() => cityGrowthRegistryInstance.getByCity(city).size(), 0),
          0
        ),
        government: attempt(
          () =>
            nameOf(
              playerGovernmentRegistryInstance.getByPlayer(player).current()
            ),
          'none'
        ),
        rates: attempt(
          () =>
            Object.fromEntries(
              playerTradeRatesRegistryInstance
                .getByPlayer(player)
                .all()
                .map((rate) => [nameOf(rate), rate.value()])
            ),
          {}
        ),
        gold: attempt(
          () =>
            playerTreasuryRegistryInstance
              .getByPlayer(player)
              .reduce((sum, treasury) => sum + treasury.value(), 0),
          0
        ),
        researching: playerResearch?.researching()?.name ?? null,
        progress: playerResearch?.progress().value() ?? 0,
        cost: attempt(() => playerResearch!.cost().value(), 0),
        // A city a line, for a close look at an opening with `--pace-every 1`.
        each: cities.map((city) => {
          const build = attempt(
              () => cityBuildRegistryInstance.getByCity(city),
              null
            ),
            growth = attempt(
              () => cityGrowthRegistryInstance.getByCity(city),
              null
            );

          return {
            name: city.name(),
            at: [city.tile().x(), city.tile().y()],
            size: growth?.size() ?? 0,
            food: [
              growth?.progress().value() ?? 0,
              growth?.cost().value() ?? 0,
            ],
            building: attempt(
              () => (build!.building()!.item() as unknown as Function).name,
              null
            ),
            shields: [
              build?.progress().value() ?? 0,
              attempt(() => build!.cost().value(), 0),
            ],
            yields: lastYields.get(city) ?? {},
          };
        }),
        improvements: countBy(
          cities.flatMap((city) =>
            cityImprovementRegistryInstance.getByCity(city).map(nameOf)
          )
        ),
        wonders: wonderRegistryInstance
          .entries()
          .filter((wonder) =>
            attempt(() => wonder.city().player() === player, false)
          )
          .map(nameOf),
        worked: worked.length,
        workedWater: worked.filter((tile) => tile.isWater()).length,
        workedImprovements: countBy(
          worked.flatMap((tile) =>
            tileImprovementRegistryInstance.getByTile(tile).map(nameOf)
          )
        ),
        units: countBy(units.map(nameOf)),
        relations: countBy(
          interactionRegistryInstance
            .getByPlayer(player)
            .filter((interaction: any) =>
              attempt(() => interaction.active?.() === true, false)
            )
            .map(nameOf)
        ),
        period,
      };
    },
    sample = (): void => {
      const line = {
        turn: turn(),
        players: playerRegistryInstance
          .entries()
          .filter((player) => !attempt(() => isBarbarian(player), false))
          .map(sampleOf),
        events: { ...events },
      };

      samples.push(line);
      write(line);
    };

  // Counts the turn that ended as this one started, once: a game stopped as a turn starts asks before it's told of it.
  let counted: number | null = null;

  const countTurn = (): void => {
    if (counted === turn()) {
      return;
    }

    counted = turn();

    playerRegistryInstance.entries().forEach((player) => {
      const period = periodOf(player),
        government = attempt(
          () =>
            nameOf(
              playerGovernmentRegistryInstance.getByPlayer(player).current()
            ),
          'none'
        );

      period.turns += 1;
      period.governments[government] =
        (period.governments[government] ?? 0) + 1;
    });
  };

  engine.on('turn:start', (): void => {
    settleMeetings();
    countTurn();

    // The first is where it starts from, on turn 1 or as a save is played on.
    if (samples.length === 0 || turn() % every === 0) {
      sample();
    }
  });

  return {
    finish: () => {
      if ((samples[samples.length - 1] as any)?.turn !== turn()) {
        countTurn();
        sample();
      }

      const end = {
        end: turn(),
        milestones,
        swaps,
        advances: [...gained.entries()].map(([player, list]) => ({
          id: player.id(),
          civilization: civilizationOf(player),
          known: knownBy(player).length,
          list,
        })),
      };

      write(end);

      return { samples, ...end };
    },
  };
};

export default startPace;
