// What the High Council says (#2122), under Civ1's rules, on a world laid by hand: each piece of advice where it should be
//  given and not where it shouldn't; that nothing the player can't see changes a word of it; that a warning of disorder is
//  followed by disorder; and that asking changes nothing. Units hidden from the player are in `hiddenUnits`.

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import {
  Catapult,
  Settlers,
  Spearman,
  Warrior,
} from '@civ-clone/civ1-unit/Units';
import {
  CityWalls,
  Marketplace,
  Temple,
} from '@civ-clone/civ1-city-improvement/CityImprovements';
import { Food, Gold } from '@civ-clone/civ1-city/Yields';
import { Grassland, Ocean, River } from '@civ-clone/civ1-world/Terrains';
import {
  Egyptian,
  Greek,
  Roman,
} from '@civ-clone/civ1-civilization/Civilizations';
import {
  Anarchy,
  Democracy,
  Despotism,
} from '@civ-clone/civ1-government/Governments';
import {
  Alphabet,
  CeremonialBurial,
  Monarchy,
} from '@civ-clone/civ1-science/Advances';
import { CouncilAdvice } from '@civ-clone/ui-protocol/council';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import City from '@civ-clone/core-city/City';
import CityGrowth from '@civ-clone/core-city-growth/CityGrowth';
import Client from '@civ-clone/core-client/Client';
import CivilDisorder from '@civ-clone/core-city-happiness/Rules/CivilDisorder';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import World from '@civ-clone/core-world/World';
import { councilReport } from '@civ-clone/ui-worker-client/lib/council';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import {
  makeDataFilter,
  serialiseTile,
} from '@civ-clone/ui-worker-client/Client/visibilityFilter';
import { unitShown } from '@civ-clone/ui-map/lib/unitShown';
import { playerView } from '@civ-clone/ui-worker-client/Client/View';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { reduceYield } from '@civ-clone/core-yield/lib/reduceYields';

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
    process.stderr.write('FAIL council: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const size = 40;

// River for trade and food, with a block of sea a city in the middle of starves by.
class Map_ extends FillGenerator {
  generate() {
    return Promise.resolve(
      Array.from({ length: size * size }, (_, index) => {
        const [x, y] = [index % size, Math.floor(index / size)];

        return x > 24 && y > 24 ? new Ocean() : new River();
      })
    );
  }
}

const run = async (): Promise<void> => {
  // Built before the rules are in, which would start a game of their own in it.
  const { rules, transports } = defaultGame,
    world = await new World(
      new Map_(size, size, Grassland),
      rules,
      defaultGame.landMasses
    ).build();

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ1')!
    .load();
  await import('@civ-clone/ui-rules-civ1');

  const [us, them, others] = [new Roman(), new Greek(), new Egyptian()].map(
      (civilization) => {
        const player = new Player(rules);

        defaultGame.players.register(player);
        defaultGame.playerWorlds.register(
          new PlayerWorld(player, world, rules)
        );
        player.setCivilization(civilization);

        return player;
      }
    ) as [Player, Player, Player],
    ours = defaultGame.playerWorlds.getByPlayer(us),
    see = (x: number, y: number): void => {
      const tile = world.get(x, y);

      if (ours.getByTile(tile) === null) {
        ours.register(tile);
      }
    },
    put = (Type: any, owner: Player, x: number, y: number) =>
      new Type(null, owner, world.get(x, y), rules, transports),
    grow = (city: City, to: number): void => {
      const growth = defaultGame.cityGrowth.getByCity(city);

      while (growth.size() < to) {
        growth.grow();
      }

      while (growth.size() > to) {
        growth.shrink();
      }
    },
    view = playerView(() => us, defaultGame as any);

  // A person's: the rules keep a computer player's improvements for nothing, and count its citizens otherwise.
  defaultGame.clients.register(new (class extends Client {})(us));

  // The reports the council reads of other civilizations, as they'd be shown.
  let intelligence: any[] = [],
    power: any[] = [];

  const report = (): CouncilAdvice[] =>
      councilReport(us, {
        game: defaultGame,
        sees: (unit) => view.hasSeen(unit.tile()) && view.sees(unit),
        intelligence: () => intelligence,
        power: () => power,
      }),
    says = (adviser: string): any => {
      const { adviser: _, ...rest } = report().find(
        (advice) => advice.adviser === adviser
      )!;

      return rest;
    },
    quiet = { say: 'quiet' };

  const roma = new City(us, world.get(10, 10), 'Roma', rules),
    veii = new City(us, world.get(20, 10), 'Veii', rules),
    treasury = defaultGame.playerTreasuries.getByPlayerAndType(us, Gold),
    research = defaultGame.playerResearch.getByPlayer(us),
    government = defaultGame.playerGovernments.getByPlayer(us);

  government.set(new Despotism());
  new City(them, world.get(5, 30), 'Athens', rules);

  // War: nobody at home, the larger city first.
  grow(roma, 2);
  grow(veii, 3);
  expect('an empty city, the largest, is to have a defender', says('war'), {
    say: 'undefended',
    city: veii.id(),
    wanted: 1,
  });

  put(Settlers, us, 20, 10);
  expect('Settlers don’t defend it', says('war').city, veii.id());

  put(Warrior, us, 20, 10);
  expect('with one there, it’s the other', says('war').city, roma.id());

  put(Warrior, us, 10, 10);
  expect('and with one in each, there’s nothing to ask', says('war'), quiet);

  // Somebody else's army, where we can't see it, then where we can.
  const before = JSON.stringify(report());

  put(Catapult, them, 13, 12);
  put(Warrior, them, 13, 12);
  expect('the army is out of sight', ours.getByTile(world.get(13, 12)), null);
  expect(
    'an army on a tile we haven’t discovered changes nothing that’s said',
    JSON.stringify(report()),
    before
  );

  // Two of theirs on one tile, by a city with nobody in it, made in either order: what's said is of the one the map
  //  draws, from what the page is sent.
  const [guard] = defaultGame.units.getByTile(roma.tile()),
    filter = makeDataFilter(() => view, {
      unitActionsPermitted: () => false,
    } as any),
    drawn = (x: number, y: number): string => {
      const { objects, hierarchy } = JSON.parse(
          JSON.stringify(
            serialiseTile(filter, ours.getByTile(world.get(x, y))!)
          )
        ),
        full = (value: any): any => objects[value?.['#ref']] ?? value;

      return unitShown(full(hierarchy).units.map(full))!._;
    };

  defaultGame.units.unregister(guard!);
  see(8, 12);

  const named = [
    [Settlers, Spearman],
    [Spearman, Settlers],
    [Catapult, Spearman],
    [Spearman, Catapult],
  ].map((Types) => {
    const stack = Types.map((Type) => put(Type, them, 8, 12)),
      { say, unit } = says('war'),
      map = drawn(8, 12);

    defaultGame.units.unregister(...stack);

    return [map, say, unit];
  });

  expect('the Marshal names the unit the map draws, and no other', named, [
    ['Settlers', 'undefended', undefined],
    ['Spearman', 'threatened', 'Spearman'],
    ['Catapult', 'threatened', 'Catapult'],
    ['Spearman', 'threatened', 'Spearman'],
  ]);
  defaultGame.units.register(guard!);

  see(13, 12);
  expect(
    'seen, a stack is the one unit the map draws of it, which one defender is enough for',
    says('war'),
    quiet
  );

  // Another of theirs, and somebody else's, who the Greeks aren't to be charged with.
  see(13, 11);
  see(13, 13);
  put(Warrior, them, 13, 11);
  put(Warrior, others, 13, 13);
  expect('with more of them, it’s what the Marshal asks about', says('war'), {
    say: 'threatened',
    city: roma.id(),
    unit: 'Catapult',
    civilization: 'Greek',
    attackers: 2,
    defenders: 1,
    // One for each of the three, the other's too.
    wanted: 3,
  });

  // What's in their city, which the map doesn't show.
  const asBefore = JSON.stringify(report()),
    sparta = new City(them, world.get(7, 10), 'Sparta', rules);

  see(7, 10);
  expect(
    'a city of theirs changes nothing',
    JSON.stringify(report()),
    asBefore
  );

  const garrison = [put(Catapult, them, 7, 10), put(Catapult, them, 7, 10)];

  expect(
    'nor what’s in it, which the map doesn’t show',
    JSON.stringify(report()),
    asBefore
  );
  defaultGame.units.unregister(...garrison);
  defaultGame.cities.unregister(sparta);

  put(Warrior, us, 10, 10);
  put(Warrior, us, 10, 10);
  expect('with enough at home it isn’t', says('war'), quiet);

  // People. Each size, with a Temple and without: a warning that one more citizen brings disorder is right.
  const disorderly = (city: City): boolean =>
      rules
        .process(CivilDisorder, city, city.yields())
        .some((result: boolean) => result),
    fill = (city: City): void => {
      const growth = defaultGame.cityGrowth.getByCity(city);

      growth.empty();
      growth.add(new Food(growth.cost().value()));
    };

  grow(roma, 1);

  // Each size up to the first in disorder: whether the next citizen is warned of, and whether they bring it.
  const sweep = (): [number, boolean, boolean][] => {
      const warnings: [number, boolean, boolean][] = [];

      for (let citizens = 1; citizens < 12; citizens++) {
        grow(veii, citizens);

        if (disorderly(veii)) {
          break;
        }

        fill(veii);

        const { say } = says('people');

        grow(veii, citizens + 1);
        warnings.push([citizens, say === 'unrest', disorderly(veii)]);
      }

      return warnings;
    },
    check = (what: string): number => {
      const warnings = sweep();

      expect(
        `${what}, a city is warned of exactly when one more citizen does bring disorder`,
        warnings.map(([citizens, warned]) => [citizens, warned]),
        warnings.map(([citizens, , came]) => [citizens, came])
      );
      expect(
        `${what}, it does at some size, and not at every one`,
        [
          warnings.some(([, warned]) => warned),
          warnings.some(([, warned]) => !warned),
        ],
        [true, true]
      );

      return warnings.find(([, warned]) => warned)?.[0] ?? 0;
    };

  const troubled = check('with no Temple');

  grow(veii, troubled + 1);

  expect('a city in disorder is the Steward’s first concern', says('people'), {
    say: 'disorder',
    city: veii.id(),
    cities: 1,
  });

  new Temple(veii, rules);
  research.addAdvance(CeremonialBurial);
  check('with a Temple');

  // Held at its size, as for want of an Aqueduct, it doesn't grow however full its store.
  const fullest = check('with a Temple still'),
    limitAt = (citizens: number): unknown => {
      grow(veii, citizens);

      return defaultGame.additionalData
        .getByType(CityGrowth)
        .find((additional) => additional.key() === 'limit')
        ?.data(defaultGame.cityGrowth.getByCity(veii));
    };

  expect(
    'Civ1 says what holds a city back at 10, and not before',
    [Boolean(limitAt(9)), Boolean(limitAt(10))],
    [false, true]
  );

  // With no tile left to work, the next citizen is an Entertainer, who may keep the rest content.
  const canWork = defaultGame.workedTiles.tileCanBeWorkedBy;

  grow(veii, fullest);
  fill(veii);
  defaultGame.workedTiles.tileCanBeWorkedBy = () => false;
  expect(
    'and nobody is warned of a citizen with no tile to work',
    says('people').say === 'unrest',
    false
  );
  defaultGame.workedTiles.tileCanBeWorkedBy = canWork;

  const held = new AdditionalData(CityGrowth, 'limit', () => ({}));

  grow(veii, fullest);
  fill(veii);
  expect('it’s warned of when it can grow', says('people').say, 'unrest');
  defaultGame.additionalData.register(held);
  expect('and not when it can’t', says('people').say === 'unrest', false);
  defaultGame.additionalData.unregister(held);

  // A city with nothing but sea and no Harbour's worth of food, which can't feed this many.
  const ostia = new City(us, world.get(32, 32), 'Ostia', rules);

  put(Warrior, us, 32, 32);
  put(Warrior, us, 32, 32);
  grow(veii, 2);
  grow(ostia, 3);
  defaultGame.workedTiles
    .getByCity(ostia)
    .filter((worked) => worked.tile() !== ostia.tile())
    .forEach((worked) => defaultGame.workedTiles.unregister(worked));
  defaultGame.cityGrowth.getByCity(ostia).empty();
  expect('a city about to starve is said to be', says('people'), {
    say: 'hungry',
    city: ostia.id(),
    short: -reduceYield(ostia.yields(), Food),
  });

  defaultGame.cityGrowth.getByCity(ostia).add(new Food(30));
  expect(
    'and not while its store lasts',
    says('people').say === 'hungry',
    false
  );

  // A better government, once one is known.
  research.addAdvance(Alphabet);
  research.addAdvance(Monarchy);
  expect(
    'a better government is suggested once it can be had',
    says('people'),
    {
      say: 'government',
      government: 'Monarchy',
    }
  );

  government.set(new Democracy());
  expect(
    'and never one for another, which can’t be told',
    says('people'),
    quiet
  );

  government.set(new Anarchy());
  expect('and not while there’s a revolution', says('people'), quiet);
  government.set(new Despotism());

  // Trade.
  treasury.set(0);
  expect('with no gold, nothing is to be bought', says('trade').say, 'quiet');

  const build = defaultGame.cityBuilds.getByCity(veii);

  build.build(
    build
      .available()
      .map((item: any) => item.item())
      .find((Item: any) => Item === Warrior)
  );
  treasury.set(1000);
  expect('a unit isn’t the Treasurer’s to buy', says('trade'), quiet);

  // Known for the check: City Walls and a Marketplace are only offered with their advances.
  const improvement = build
    .available()
    .map((item: any) => item.item())
    .find(
      (Item: any) =>
        [CityWalls, Marketplace].includes(Item) ||
        /Barracks|Palace/.test(Item.name)
    );

  build.build(improvement);

  const buy = says('trade'),
    price = treasury
      .cost(veii)
      .find((cost: any) => cost.resource() === Gold)!
      .value();

  expect('an improvement a long way off is', buy, {
    say: 'buy',
    city: veii.id(),
    item: improvement.name,
    cost: Math.ceil(price),
    gold: 1000,
    turns: buy.turns,
  });
  expect('and saves turns', buy.turns === null || buy.turns >= 5, true);

  treasury.set(price * 2 - 1);
  expect('but not for more than half of what there is', says('trade'), quiet);

  // Improvements enough to be kept up that the treasury empties.
  defaultGame.playerTradeRates
    .getByPlayer(us)
    .all()
    .forEach((rate: any) =>
      rate.set(/Tax/.test(rate.constructor.name) ? 0 : 0.5)
    );
  new Marketplace(roma, rules);
  new CityWalls(roma, rules);
  new CityWalls(veii, rules);
  treasury.set(20);

  const loss = -treasury.perTurn();

  expect('the treasury is emptying', loss > 0, true);
  expect('which is what the Treasurer warns of', says('trade'), {
    say: 'bankrupt',
    gold: 20,
    loss: Math.ceil(loss),
    turns: Math.floor(20 / loss),
  });
  treasury.set(loss * 50);
  expect('unless it’s a long way off', says('trade').say === 'bankrupt', false);

  // Science.
  const choose = says('science');

  expect(
    'with nothing being studied, something is to be',
    choose.say,
    'choose'
  );
  expect(
    'that can be',
    research.offered().some(({ name }: any) => name === choose.advance),
    true
  );

  // Civ1 leaves some of what could be studied off the list. Whatever's left, it's from the list.
  const names = research.offered().map(({ name }: any) => name),
    offered = research.offered.bind(research);

  names.forEach((name) => {
    research.offered = () => offered().filter((Type) => Type.name === name);
    expect(`offered only ${name}, it’s ${name}`, says('science'), {
      ...says('science'),
      say: 'choose',
      advance: name,
    });
  });
  research.offered = offered;
  research.research(
    research.available().find(({ name }: any) => name === choose.advance)!
  );

  const next = says('science');

  expect(
    'and with it being studied, something else is for afterwards',
    [next.say, next.advance === choose.advance],
    ['next', false]
  );

  // Diplomacy, from the reports alone.
  const row = (civilization: string, treaty: string) => ({
      civilization,
      treaty,
    }),
    strength = (civilization: string | null, power: number, own = false) => ({
      civilization,
      power,
      own,
    });

  intelligence = [row('Greek', 'war'), row('Zulu', 'contact')];
  power = [
    strength(null, 90),
    strength('Zulu', 60),
    strength('Greek', 50),
    strength('Roman', 40, true),
  ];
  expect('peace with a stronger enemy comes first', says('diplomacy'), {
    say: 'war',
    civilization: 'Greek',
  });
  power[2].power = 30;
  expect('then a treaty with a stronger neighbour', says('diplomacy'), {
    say: 'treaty',
    civilization: 'Zulu',
  });
  intelligence = [row('Greek', 'war'), row('Zulu', 'peace')];
  expect(
    'and nobody weaker, or at peace, is a worry',
    says('diplomacy'),
    quiet
  );

  // Asking is only asking.
  const state = () =>
      JSON.stringify([
        [defaultGame.rng.seed(), defaultGame.rng.calls()],
        defaultGame.cities
          .entries()
          .map((city) => [
            city.id(),
            defaultGame.cityGrowth.getByCity(city).size(),
            defaultGame.cityGrowth.getByCity(city).progress().value(),
            defaultGame.cityBuilds.getByCity(city).building()?.item().name,
          ]),
        treasury.value(),
        research.researching()?.name,
        defaultGame.units.length,
      ]),
    was = state(),
    first = JSON.stringify(report());

  expect('asked again, it says the same', JSON.stringify(report()), first);
  expect('and the game is as it was, its dice included', state(), was);

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL council (${failures.length} of ${checks}):\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exitCode = 1;

    return;
  }

  process.stdout.write(`PASS council (${checks} checks)\n`);
};

run().then(
  () => process.exit(),
  (error) => {
    process.stderr.write(`FAIL council: ${error.stack ?? error}\n`);
    process.exit(1);
  }
);
