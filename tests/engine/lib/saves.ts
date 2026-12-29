// A soak's games saved at a turn and played on from there (civ-clone/web-renderer#1133), so a change to the late game can
//  be tried without playing the early one again. `tools/soak.js --save-at` and `--from-saves` ask for it. A game played
//  on from its save isn't the one that carried on, as the computer players' memories aren't saved: compare it only with
//  another played from the same save.
import { gunzipSync, gzipSync } from 'zlib';
import { readFileSync, writeFileSync } from 'fs';
import { restoreGame, resumeGame } from '@civ-clone/ui-worker-client/loadGame';
import BarbarianClient from '@civ-clone/simple-ai-client/BarbarianClient';
import Client from '@civ-clone/core-client/Client';
import Player from '@civ-clone/core-player/Player';
import { PluginManifest } from '@civ-clone/ui-worker-client/Plugins';
import World from '@civ-clone/core-world/World';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import isBarbarian from '@civ-clone/base-civilization-barbarian/isBarbarian';
import { registerBarbarianClasses } from '@civ-clone/ui-worker-client/barbarians';
import { registerClasses } from '@civ-clone/core-save-game/registerClasses';
import { registerDiplomacyClasses } from '@civ-clone/ui-worker-client/diplomacy';
import { registerPersonalities } from '@civ-clone/base-leader-personality/registerPersonalities';
import { save } from '@civ-clone/core-save-game/save';

/**
 * Names the classes a save refers to. Called once the set has loaded, before the game starts, as the worker does it: a
 * civilization leaves its registry as it's claimed.
 */
export const prepareToSave = (manifest: PluginManifest): void => {
  registerClasses(defaultGame);
  registerDiplomacyClasses(defaultGame);
  registerBarbarianClasses(defaultGame);
  registerPersonalities(defaultGame);

  engine.registerPlugins(manifest);
};

/**
 * Saves the game to `file`: as a turn starts, before any player has it, so that a load starts that turn. `seats` are the
 *  players' ids in the order they were seated, kept as one defeated since is no longer in the game to be counted.
 */
export const saveTo = (file: string, seats: string[]): void => {
  writeFileSync(
    file,
    gzipSync(JSON.stringify({ ...save(defaultGame, { name: 'soak' }), seats }))
  );
};

/** Puts the game in `file` back, each player's client made by `createClient`, given the seat they had. Returns its world; `resumeGame` plays on. */
export const restoreFrom = (
  file: string,
  createClient: (player: Player, seat: number) => Client,
  manifest: PluginManifest
): World => {
  const { seats, ...saved } = JSON.parse(
    gunzipSync(readFileSync(file)).toString('utf8')
  );

  restoreGame(
    saved,
    // The barbarians' own client plays them, as it does in the worker.
    (player) =>
      isBarbarian(player)
        ? new BarbarianClient(player)
        : createClient(player, seats.indexOf(player.id())),
    manifest
  );

  const [playerWorld] = defaultGame.playerWorlds.entries();

  // It has no accessor.
  return (playerWorld as unknown as { _world: World })._world;
};

export { resumeGame };
