// What Civilization II's rules owe from one turn to the next, saved and loaded, with the civ2 set as a game loads it
//  (#2437, #2440):
//
// - the first civilization to discover Philosophy is owed an advance, after a load too;
// - a second civilization to discover it is owed nothing;
// - a city taken in civil disorder is still in it after a load, and still makes nothing on its next turn.
//
// The load is into the game's own rules, as a fresh worker's is.

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import { CIVIL_DISORDER } from '@civ-clone/civ2-city/lib/chooseProductionState';
import { Greek, Roman } from '@civ-clone/civ2-civilization/Civilizations';
import {
  startInDisorder,
  takeCapturedDisorder,
} from '@civ-clone/civ2-city/lib/capturedDisorder';
import City from '@civ-clone/core-city/City';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Game } from '@civ-clone/core-game/Game';
import { Grassland } from '@civ-clone/civ2-world/Terrains';
import { PHILOSOPHY } from '@civ-clone/civ2-science/RuleIds';
import Philosophy from '@civ-clone/base-science-advance-philosophy/Philosophy';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import World from '@civ-clone/core-world/World';
import { cityStatus } from '@civ-clone/base-city-happiness-status/lib/cityStatus';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { gameForLoad } from '@civ-clone/core-save-game/gameForLoad';
import { hydrate } from '@civ-clone/core-save-game/hydrate';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { registerClasses } from '@civ-clone/core-save-game/registerClasses';
import { save } from '@civ-clone/core-save-game/save';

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
    process.stderr.write(
      'FAIL civ2SavedDebts: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

const run = async (): Promise<void> => {
  const world = await new World(
    new FillGenerator(20, 20, Grassland),
    defaultGame.rules,
    defaultGame.landMasses
  ).build();

  const civ2 = pluginsFrom(pluginSets).sets.find(({ id }) => id === 'civ2')!;

  await civ2.load();
  await import('@civ-clone/ui-rules-civ2');

  // What a save names, to be checked as it loads.
  defaultGame.engine.registerPlugins(civ2.manifest);

  registerClasses(defaultGame);

  // Made with the rules loaded, so a player's own `Added` rules run as it's made.
  const [first, second] = [Roman, Greek].map((Civilization) => {
    const player = new Player(defaultGame.rules);

    defaultGame.players.register(player);
    defaultGame.playerWorlds.register(
      new PlayerWorld(player, world, defaultGame.rules)
    );
    player.setCivilization(new Civilization());

    return player;
  });

  // Philosophy known before the first turn is nobody's discovery.
  defaultGame.turn.increment();

  const owedTo = (game: Game, player: Player): number =>
    game.pendingEffects
      .getByTarget(game.playerResearch.getByPlayer(player))
      .filter((pendingEffect) => pendingEffect.handler() === PHILOSOPHY).length;

  [first, second].forEach((player) =>
    defaultGame.playerResearch.getByPlayer(player).addAdvance(Philosophy)
  );

  expect(
    'the first to discover Philosophy is owed an advance, and the second is not',
    [owedTo(defaultGame, first), owedTo(defaultGame, second)],
    [1, 0]
  );

  const city = new City(first, world.get(5, 5), 'Roma', defaultGame.rules);

  startInDisorder(city, defaultGame.pendingEffects);

  // Loaded with the game's rules, as `ui-worker-client/loadGame` does.
  const loaded = gameForLoad({
    classes: defaultGame.classes,
    engine: defaultGame.engine,
    rules: defaultGame.rules,
  });

  hydrate(
    JSON.parse(JSON.stringify(save(defaultGame, { name: 'civ2SavedDebts' }))),
    loaded
  );

  const [player] = loaded.players.getBy('id', first.id()),
    [restored] = loaded.cities.getBy('id', city.id());

  expect(
    'a load keeps what is owed, and the disorder',
    [
      owedTo(loaded, player),
      cityStatus(CIVIL_DISORDER, restored, loaded.pendingEffects) !== null,
    ],
    [1, true]
  );
  expect(
    'the loaded city makes nothing on its next turn, once',
    [1, 2].map(() => takeCapturedDisorder(restored, loaded.pendingEffects)),
    [true, false]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL civ2SavedDebts (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ2SavedDebts (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL civ2SavedDebts: ${error?.stack ?? error}\n`);
  process.exit(1);
});
