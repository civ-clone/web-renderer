// Leonardo's Workshop in a Civ2 game (#1007, base-unit-upgrade 0.2), with the civ2 set loaded as a game loads it: an
//  advance that makes a better unit available upgrades the owner's units, and only the owner's. An upgraded unit is
//  the same unit, still on its tile, still fortified, with the moves it had left, but it is no longer a veteran.
//  The engine sends one `unit:upgraded` per unit, giving the Wonder as the cause, and the client turns those into one
//  notice for each old and new type in a turn, naming the Wonder.

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import { Pikeman, Spearman, Warrior } from '@civ-clone/civ2-unit/Units';
import i18next, { t } from 'i18next';
import City from '@civ-clone/core-city/City';
import CityGrowth from '@civ-clone/core-city-growth/CityGrowth';
import { Feudalism } from '@civ-clone/civ2-science/Advances';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import Fortified from '@civ-clone/base-unit-improvement-fortified/UnitImprovements/Fortified';
import { Grassland } from '@civ-clone/civ2-world/Terrains';
import { LeonardosWorkshop } from '@civ-clone/civ2-wonder/Wonders';
import { NotificationContext } from '@civ-clone/ui-worker-client/Client/notifications/NotificationContext';
import Player from '@civ-clone/core-player/Player';
import PlayerResearch from '@civ-clone/core-science/PlayerResearch';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import { Roman } from '@civ-clone/civ2-civilization/Civilizations';
import Unit from '@civ-clone/core-unit/Unit';
import Veteran from '@civ-clone/base-unit-improvement-veteran/UnitImprovements/Veteran';
import World from '@civ-clone/core-world/World';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as engineInstance } from '@civ-clone/core-engine/Engine';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { stubView } from './lib/view';
import unitNotifications from '@civ-clone/ui-worker-client/Client/notifications/unit';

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
    process.stderr.write('FAIL civ2Leonardo: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  addFormatters(i18next);
  await import('../ui/lib/strings');
  await import('../../translations/civ1-unit/en');
  await import('../../translations/civ2-unit/en');
  await import('../../translations/civ2-wonder/en');

  const world = await new World(
      new FillGenerator(20, 20, Grassland),
      defaultGame.rules,
      defaultGame.landMasses
    ).build(),
    addPlayer = () => {
      const player = new Player(defaultGame.rules);

      // What a city trades depends on it (#1087).
      player.setCivilization(new Roman());
      defaultGame.players.register(player);
      defaultGame.playerResearch.register(new PlayerResearch(player));
      defaultGame.playerWorlds.register(
        new PlayerWorld(player, world, defaultGame.rules)
      );

      return player;
    },
    us = addPlayer(),
    them = addPlayer();

  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ2')!
    .load();
  await import('@civ-clone/ui-rules-civ2');

  const home = new City(us, world.get(10, 10), 'Home', defaultGame.rules);

  defaultGame.cities.register(home);
  defaultGame.cityGrowth.register(new CityGrowth(home, defaultGame.rules));
  defaultGame.wonders.register(new LeonardosWorkshop(home, defaultGame.rules));

  const isVeteran = (unit: Unit): boolean =>
      defaultGame.unitImprovements
        .getByUnit(unit)
        .some((improvement) => improvement instanceof Veteran),
    isFortified = (unit: Unit): boolean =>
      defaultGame.unitImprovements
        .getByUnit(unit)
        .some((improvement) => improvement instanceof Fortified),
    unit = (UnitType: typeof Unit, player: Player, x: number): Unit => {
      const created = new UnitType(
        home,
        player,
        world.get(x, 10),
        defaultGame.rules
      );

      defaultGame.units.register(created);
      created.moves().set(created.movement());

      return created;
    },
    events: unknown[][] = [];

  engineInstance.on('unit:upgraded', (...args: unknown[]): void => {
    events.push([...args, isVeteran(args[0] as Unit)]);
  });

  const guard = unit(Warrior, us, 10),
    scout = unit(Warrior, us, 11),
    spearmen = unit(Spearman, us, 12),
    rivals = unit(Warrior, them, 15),
    ids = [guard, scout, spearmen].map((upgraded) => upgraded.id()),
    tiles = [guard, scout, spearmen].map((upgraded) => upgraded.tile());

  defaultGame.unitImprovements.register(
    new Veteran(guard),
    new Veteran(spearmen),
    new Fortified(guard)
  );
  // The scout has spent its move: it doesn't get it back by being upgraded.
  scout.moves().set(0);

  defaultGame.playerResearch.getByPlayer(us).addAdvance(Feudalism);
  defaultGame.playerResearch.getByPlayer(them).addAdvance(Feudalism);

  const ours = [guard, scout, spearmen];

  expect(
    'our Warriors and Spearmen are Pikemen now, and the rival’s Warriors are not',
    [...ours, rivals].map((each) => each.constructor.name),
    ['Pikeman', 'Pikeman', 'Pikeman', 'Warrior']
  );
  expect(
    'each is the same unit, on the same tile',
    [
      ours.map((each) => each.id()),
      ours.map((each) => each.tile() === tiles[ours.indexOf(each)]),
    ],
    [ids, [true, true, true]]
  );
  expect('veteran status is lost', ours.map(isVeteran), [false, false, false]);
  expect(
    'the guard is still fortified',
    [isFortified(guard), isFortified(scout)],
    [true, false]
  );
  expect(
    'moves left are kept: a Pikeman moves 1, as a Warrior and Spearmen do',
    ours.map((each) => each.moves().value()),
    [1, 0, 1]
  );

  const described = events.map(([upgraded, from, to, cause, veteran]) => [
    ours.indexOf(upgraded as Unit),
    (from as typeof Unit).name,
    (to as typeof Unit).name,
    (cause as { kind: string }).kind,
    (cause as { Wonder: typeof LeonardosWorkshop }).Wonder ===
      LeonardosWorkshop,
    veteran,
  ]);

  expect(
    'one event for each of our units, giving the Wonder as the cause, sent after veteran status is gone',
    described,
    [
      [0, 'Warrior', 'Pikeman', 'wonder', true, false],
      [1, 'Warrior', 'Pikeman', 'wonder', true, false],
      [2, 'Spearman', 'Pikeman', 'wonder', true, false],
    ]
  );

  // The client's notices for those events: one for each old and new type in a turn, as the page words them (the unit
  //  itself is left out: the body doesn't name it).
  const ctx = {
      player: () => us,
      view: stubView(() => us),
      turn: { value: () => 1 },
    } as unknown as NotificationContext,
    [, handler] = unitNotifications.find(([name]) => name === 'unit:upgraded')!,
    told = events
      .map(([...args]) => handler(ctx, ...args.slice(0, 4)) as any)
      .map((notification) => {
        if (notification === null) {
          return null;
        }

        // What the page reads of it: the key, and the names, as the client sends them.
        const { unit: _unit, ...names } = notification.data(),
          sent = { key: notification.key(), data: names };

        return `${t(`${sent.key}.title`, {
          ...sent.data,
          ns: 'notification',
        })}: ${t(`${sent.key}.body`, {
          ...sent.data,
          ns: 'notification',
          skipOnVariables: false,
        })}`;
      });

  expect('the notices name the Wonder, one for each old type', told, [
    "Units upgraded: Leonardo's Workshop has upgraded our Warrior units to Pikeman.",
    null,
    "Units upgraded: Leonardo's Workshop has upgraded our Spearman units to Pikeman.",
  ]);

  expect('Pikeman is the type the table gives', guard instanceof Pikeman, true);

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL civ2Leonardo (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ2Leonardo (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL civ2Leonardo: ${error?.stack ?? error}\n`);
  process.exit(1);
});
