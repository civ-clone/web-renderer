// Does a saved game come back as a game you can carry on playing?
//
// The save suite proves a file round-trips byte-identically. That is not the
// same question. This one goes through the renderer's own load path —
// `packages/worker-client/loadGame.ts`, what the "Load Game" menu item runs — in a
// *second process*, because loading needs an engine that has not started a
// game: plugins register their rules on import, closing over the singleton
// registries, so a save cannot be laid over a game in progress.
//
//   --save <file>   play to `until`, save, then play on to `then`
//   --load <file>   load, then play on to `then`
//
// Two comparisons come out of that. The state right after loading must match
// the state at the moment of saving — a round trip through the real path. And
// playing on from a loaded game must reach the same state as never having
// stopped: replay equivalence, the last open Stage 5 criterion.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import { config } from './lib/seed';
import './lib/spawnedClients';

import Player from '@civ-clone/core-player/Player';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import { SaveGame } from '@civ-clone/core-save-game/SaveGame';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { instance as randomInstance } from '@civ-clone/core-random';
import { instance as turnInstance } from '@civ-clone/core-turn-based-game/Turn';
import World from '@civ-clone/core-world/World';
import { instance as playerWorldRegistryInstance } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import { restoreGame, resumeGame } from '@civ-clone/ui-worker-client/loadGame';
import {
  gameRepairImplementations,
  repairGame,
  repairSave,
} from '@civ-clone/ui-worker-client/saveRepair';
import { repairsNeeded } from '@civ-clone/ui-protocol/lib/saveRepairs';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import ChoiceMeta from '@civ-clone/core-client/ChoiceMeta';
import Client from '@civ-clone/core-client/Client';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import { plugins } from '../../src/js/plugins';
import { readFileSync, writeFileSync } from 'fs';
import { registerClasses } from '@civ-clone/core-save-game/registerClasses';
import { save } from '@civ-clone/core-save-game/save';
import snapshot, { checksum } from './lib/checksum';
import Embark from '@civ-clone/base-unit-action-embark/Embark';
import { Trireme, Warrior } from '@civ-clone/civ1-unit/Units';
import CityBuild from '@civ-clone/core-city-build/CityBuild';
import { Production } from '@civ-clone/civ1-city/Yields';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import type Action from '@civ-clone/core-unit/Action';
import Yield from '@civ-clone/core-yield/Yield';
import { instance as cityRegistryInstance } from '@civ-clone/core-city/CityRegistry';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';
import { saveFile } from './lib/saveFile';

const { mode, file } = saveFile();
// Loads the file as one saved before there were difficulty levels (#173).
const old = process.argv.includes('--old');
const until = Number(process.env.LOAD_UNTIL ?? 6);
const then = Number(process.env.LOAD_THEN ?? 8);

// There is no world registry to read the world back from — `World.build()`
// hands it to the `Built` rules and nothing else — and a loaded game never
// builds one. Every tile knows its world, and every player has a `PlayerWorld`
// over it, so that is the way back to it from saved state alone.
const world = (): World =>
  playerWorldRegistryInstance.entries()[0].tiles()[0].tile().map();

const digest = (): string =>
  checksum(snapshot(turnInstance.value(), randomInstance.calls(), world(), 0));

const report: Record<string, string> = {};

// The level a game is played at, by name (#173).
const difficulty = (): string => {
  const Level = defaultGame.difficulty.get();

  return Level ? typeNameOf(Level) : 'none';
};

// Shields the cities' production has put into what they are building since the
// save (or the load), which is the cheapest question that catches a loaded game
// quietly not working. `PlayerTreasury._yield` was written as
// `{ $class: 'Gold' }`, three packages declare a class called `Gold`, and the
// reference came back as a terrain feature — so the treasury lookup threw
// inside `ProcessYield` and a loaded game applied no production, food or trade.
// The state round-tripped perfectly; only playing showed it.
//
// Counted as it is added, not read off the builds' progress: progress goes
// back to zero whenever a city finishes something. Only `Production` counts,
// which is what `ProcessYield` adds; buying adds a plain `Yield`.
let shields = 0;
const addToBuild = CityBuild.prototype.add;

CityBuild.prototype.add = function (this: CityBuild, value: Yield): void {
  if (value instanceof Production) {
    shields += value.value();
  }

  addToBuild.call(this, value);
};

// The city names still to be handed out. A fresh boot fills the pool again,
// so a loaded game that has not taken the used names back out would name its
// next city after one already standing, the capital's first (#120).
const namePool = (): string =>
  defaultGame.cityNames
    .entries()
    .map(
      (cityName): string =>
        `${cityName.civilization()?.name ?? '-'}:${cityName.name()}`
    )
    .join(',');

// Any name handed out twice in this game, counting the names restored from the
// save and those of cities since destroyed. Empty is the answer wanted. Keyed
// by civilization as well, because two civilizations can each have an Athens,
// and founding both is not a repeat.
const repeatedCityNames = (): string =>
  defaultGame.cityNames
    .taken()
    .map(
      (cityName): string =>
        `${cityName.civilization()?.name ?? '-'}:${cityName.name()}`
    )
    .filter((name, index, names): boolean => names.indexOf(name) !== index)
    .join(',');

// Every ship's cargo, as `<ship>:<unit>`, asked of the ship itself. A ship's
// registries used to be saved as plain arrays, so after a load this threw, and
// so did the turn of any computer player that owned a ship (#228).
const cargo = (): string =>
  defaultGame.transports
    .entries()
    .map((manifest) => manifest.transport())
    .filter((ship, index, ships) => ships.indexOf(ship) === index)
    .flatMap((ship) =>
      ship.cargo().map((unit: Unit): string => `${ship.id()}:${unit.id()}`)
    )
    .sort()
    .join(',');

// Each unit with a name of its own (#2301), by its id, as `id:name`.
const namedUnits = (): string =>
  unitRegistryInstance
    .entries()
    .filter((unit) => unit.name() !== null)
    .map((unit) => `${unit.id()}:${unit.name()}`)
    .sort()
    .join(',');

// A name for the first player's first unit, put there directly as nothing in the game names one yet.
const nameUnit = (): string => {
  const [player] = playerRegistryInstance.entries(),
    [unit] = unitRegistryInstance.getByPlayer(player);

  if (!unit) {
    return 'no unit to name';
  }

  unit.setName('Ada Lovelace');

  return `${unit.id()}:${unit.name()}`;
};

// A Trireme with a Warrior aboard, both the first player's, on the coast
// nearest their first city. Put there directly, as the computer players don't
// build one this early, and the Warrior made for it, as there may be no unit
// of theirs beside the sea; they move both as they play on.
const launchShip = (): string => {
  const [player] = playerRegistryInstance.entries(),
    [city] = cityRegistryInstance.getByPlayer(player),
    [unit] = unitRegistryInstance.getByPlayer(player),
    home = city?.tile() ?? unit?.tile() ?? world().entries()[0],
    empty = (tile: Tile): boolean =>
      unitRegistryInstance.getByTile(tile).length === 0,
    ours = (tile: Tile): boolean =>
      unitRegistryInstance
        .getByTile(tile)
        .every((other) => other.player() === player) &&
      (cityRegistryInstance.getByTile(tile)?.player() ?? player) === player;

  for (const land of world()
    .entries()
    .filter((tile) => tile.isLand() && ours(tile))
    .sort((a, b) => a.distanceFrom(home) - b.distanceFrom(home))) {
    const sea = land
      .getNeighbours()
      .find((tile) => tile.isWater() && empty(tile));

    if (!sea) {
      continue;
    }

    const warrior = new Warrior(null, player, land, ruleRegistryInstance),
      ship = new Trireme(null, player, sea, ruleRegistryInstance);

    unitRegistryInstance.register(warrior, ship as unknown as Unit);
    warrior.action(
      new Embark(
        land,
        sea,
        warrior,
        ship,
        ruleRegistryInstance
      ) as unknown as Action
    );

    return `${ship.id()}:${warrior.id()}`;
  }

  return 'no coast to launch from';
};

// Errors logged while playing on: a computer player's turn that throws is
// caught and logged, and the game carries on without it.
let errors = 0;
const logError = console.error.bind(console);

console.error = (...args: unknown[]): void => {
  errors += 1;
  logError(...args);
};

// The same loop-stopper the other suites use: once stopped, the turn events
// that would drive the game on are dropped rather than the process being
// killed mid-turn.
let stopped = false;
const LOOP = ['player:turn-end', 'player:turn-start', 'turn:end', 'turn:start'];
const emitDirect = engine.emit.bind(engine);

engine.emit = (event: string, ...args: any[]): void => {
  if (stopped && LOOP.includes(event)) {
    return;
  }

  emitDirect(event, ...args);
};

const finish = (): void => {
  stopped = true;

  process.stdout.write(JSON.stringify(report) + '\n');
  process.exit(0);
};

engine.on('turn:start', (turn: number): void => {
  if (stopped) {
    return;
  }

  if (mode === 'save' && turn === until) {
    report.shipLaunched = launchShip();
    report.unitNamed = nameUnit();

    // Saved *before* the digest is taken, because taking one is not free: its
    // DTO half calls `toPlainObject`, which processes yield and support rules,
    // and `civ1-city`'s `Unsupported` rule destroys a unit a city can no longer
    // feed. Measured the other way round, the file was missing a unit the
    // measurement had just killed, and the loaded game was blamed for it.
    //
    // `createdAt` fixed so two runs of this file produce identical bytes.
    //
    // And which set of plugins it's played with, as the worker records it (#668): `save` can't know, and a save that
    //  doesn't say is one made by an older version, which isn't loaded as it is.
    //  As are the add-ons it starts a new game with, and the plugins that came with them (#2298), which
    //  `src/js/plugins` plays too.
    const { addOns, also } = pluginsFrom(pluginSets).compose!(
        pluginSets.default
      ),
      saved = {
        ...save(defaultGame, { name: 'load-suite', createdAt: 0 }),
        pluginSet: pluginSets.default,
        ...(addOns.length > 0 ? { addOns: [...addOns] } : {}),
        ...(also.length > 0 ? { also: [...also] } : {}),
      };

    writeFileSync(file, JSON.stringify(saved));

    // The stream the file says to resume, against the one `seed.ts` put the
    // generator on.
    report.rngAtSave = `${saved.rng.seed}:${saved.rng.calls}`;
    report.rngPlayed = `${config.seed}:${randomInstance.calls()}`;

    report.atSave = digest();
    report.difficultyAtSave = difficulty();
    report.namePoolAtSave = namePool();
    report.cargoAtSave = cargo();
    report.namedAtSave = namedUnits();

    errors = 0;
    shields = 0;
  }

  if (turn >= then) {
    report.errorsThen = String(errors);
    report.atThen = digest();
    report.shieldsThen = String(shields);
    report.repeatedCityNamesAtThen = repeatedCityNames();
    // Drawn last, once everything else is measured: two games on different
    // streams can agree on state for a few turns and still differ here.
    report.nextDrawAtThen = String(randomInstance());

    finish();
  }
});

// The repairs the save is given, for one made by an older version.
let repairs: string[] = [];

if (mode === 'load') {
  const file_ = JSON.parse(readFileSync(file, 'utf8')) as SaveGame;

  // A save this version made needs no fixing (`saveRepairs.ts`).
  report.repairsAtLoad = repairsNeeded(file_).join(', ') || 'none';

  // Every Trireme as a save from before #228 holds it: its two registries
  // written in as state, an empty array and the rules as markers. Loading has
  // to put the game's own back either way.
  file_.entities
    .filter(({ type }) => type === 'Trireme')
    .forEach(({ state }) => {
      state._transportRegistry = [];
      state._transportRuleRegistry = [{ $busy: 'Yield' }];
    });

  if (old) {
    // As a file written before #173 holds it: no level, and no entity for one.
    const [gameDifficultyId] = file_.registries.difficulty ?? [];

    delete file_.registries.difficulty;
    file_.entities = file_.entities.filter(({ id }) => id !== gameDifficultyId);

    // And before #304: a Diplomat met a king, from a plugin by that name, and the class's id counter went with it
    //  (#915).
    const leader = '@civ-clone/base-unit-action-meet-with-leader';

    if (!(leader in file_.engine.plugins)) {
      throw new Error(`The save's manifest has no ${leader} to make old.`);
    }

    file_.engine.plugins['@civ-clone/base-unit-action-meet-with-king'] =
      file_.engine.plugins[leader];
    delete file_.engine.plugins[leader];
    file_.idCounters.MeetWithKing = file_.idCounters.MeetWithLeader ?? 108;
    delete file_.idCounters.MeetWithLeader;

    // And before the Religion advance became `ReligionAdvance` (#1825): a player who knows it, as a save then named it.
    const research = file_.entities.find(({ id }) => id === 'PlayerResearch-1');

    if (!research || !Array.isArray(research.state._complete)) {
      throw new Error("The save has no player's research to make old.");
    }

    (research.state._complete as unknown[]).push({ $class: 'Religion' });

    // And before #120: no city names recorded, which `hydrate` used to work out from the cities, and the fix now does.
    delete (file_ as Partial<SaveGame>).cityNames;

    // Which is a save made by an older version: refused as it is, and loaded fixed.
    report.repairsOld = repairsNeeded(file_).join(', ');

    repairs = repairSave(file_, {
      setForSavesWithoutOne: pluginSets.withoutOne,
    });
  }

  // No `engine.start()`: that is what generates a world. Plugins are imported
  // for their rules, exactly as the worker does before handing over.
  import('../../src/js/plugins')
    .then(async (): Promise<void> => {
      restoreGame(
        file_,
        (player: Player): SimpleAIClient => new SimpleAIClient(player),
        plugins
      );

      report.difficultyAtLoad = difficulty();

      if (old) {
        // The names the fix recorded, against what `hydrate` worked out for a save without them (`reclaimCityNames`):
        //  each city's name, against the civilization that founded it, and the next `City #n`.
        const describe = (
            names: { name: string; civilization: string | null }[],
            counter: number
          ): string =>
            JSON.stringify([
              names
                .map(({ name, civilization }) => `${name}/${civilization}`)
                .sort(),
              counter,
            ]),
          cities = cityRegistryInstance.entries();

        report.cityNamesFixed = `${cities.length > 0} ${
          describe(
            defaultGame.cityNames.taken().map((cityName) => ({
              name: cityName.name(),
              civilization: cityName.civilization()?.name ?? null,
            })),
            defaultGame.cityNames.counter()
          ) ===
          describe(
            cities.map((city) => ({
              name: city.name(),
              civilization: (city.originalPlayer?.() ?? city.player())
                .civilization()
                .sourceClass().name,
            })),
            cities.reduce((highest, city) => {
              const [, number] = city.name().match(/^City #(\d+)$/) ?? [];

              return number ? Math.max(highest, Number(number) + 1) : highest;
            }, 1)
          )
        }`;
      }

      if (old) {
        // The advance it named `Religion` is known as `ReligionAdvance`, and a save made now names that.
        const [first] = playerRegistryInstance.entries(),
          known = playerResearchRegistryInstance
            .getByPlayer(first)
            .complete()
            // Typed as advances, but what research keeps is their classes.
            .map((Advance) => typeNameOf(Advance as never)),
          resaved = JSON.stringify(
            save(defaultGame, { name: 'load-suite', createdAt: 0 })
          );

        report.religionAdvance = `${known.includes(
          'ReligionAdvance'
        )} ${resaved.includes(
          '{"$class":"ReligionAdvance"}'
        )} ${resaved.includes('{"$class":"Religion"}')}`;
      }

      if (old) {
        // Nobody is playing, so it's the easiest level, without asking.
        await repairGame(repairs, defaultGame);

        report.difficultyHeadless = difficulty();

        // Saved again, it needs no fixing: but for its set, which only the worker records.
        report.repairsResaved =
          repairsNeeded(
            JSON.parse(
              JSON.stringify(
                save(defaultGame, { name: 'load-suite', createdAt: 0 })
              )
            )
          )
            .filter((id) => id !== 'plugin-set')
            .join(', ') || 'none';

        // With somebody playing, they're asked, with every level, easiest first.
        const human = new (class extends Client {
          async chooseFromList(meta: ChoiceMeta<any>): Promise<any> {
            report.difficultyAsked = `${meta.key()}: ${meta
              .choices()
              .map((choice) => typeNameOf(choice.value()))
              .join(', ')}`;

            return meta.choices()[meta.choices().length - 1].value();
          }
        })(new Player());

        defaultGame.difficulty.unregister(...defaultGame.difficulty.entries());
        clientRegistryInstance.register(human);

        await gameRepairImplementations.difficulty(defaultGame, null);

        report.difficultyChosen = difficulty();

        finish();

        return;
      }

      // Before resuming: the comparison is with the state that was saved, and
      // resuming hands the turn straight back to a client, which starts moving.
      report.atLoad = digest();
      report.namePoolAtLoad = namePool();
      report.cargoAtLoad = cargo();
      report.namedAtLoad = namedUnits();

      errors = 0;
      shields = 0;

      resumeGame();

      if (turnInstance.value() >= then) {
        report.atThen = report.atLoad;
        report.repeatedCityNamesAtThen = repeatedCityNames();

        finish();
      }
    })
    .catch((error: Error): void => {
      process.stdout.write(
        JSON.stringify({ error: error.message, stack: error.stack }) + '\n'
      );
      process.exit(1);
    });
} else {
  engine.on('engine:start', (): void => {
    engine.registerPlugins(plugins);
    registerClasses(defaultGame);
  });

  engine.on('engine:start', (): void => {
    // Not the level a game with none plays at (King), so a level that isn't carried shows.
    const Emperor = defaultGame.availableDifficulties
      .sorted()
      .find((Level) => typeNameOf(Level) === 'Emperor');

    if (Emperor) {
      defaultGame.difficulty.set(Emperor);
    }

    new Array(config.players).fill(0).forEach((): void => {
      const player = new Player();

      clientRegistryInstance.register(new SimpleAIClient(player));
      playerRegistryInstance.register(player);
    });
  });

  engine.setOption('players', config.players);
  engine.setOption('height', config.height);
  engine.setOption('width', config.width);
  engine.start();

  import('../../src/js/plugins')
    .then(() => engine.emit('plugins:load:end'))
    .catch((error) => {
      process.stderr.write(`${error?.stack ?? error}\n`);
      process.exit(1);
    });
}
