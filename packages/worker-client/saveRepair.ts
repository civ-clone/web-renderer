import AIClient from '@civ-clone/core-ai-client/AIClient';
import ChoiceMeta from '@civ-clone/core-client/ChoiceMeta';
import Client from '@civ-clone/core-client/Client';
import Difficulty from '@civ-clone/core-difficulty/Difficulty';
import { Game } from '@civ-clone/core-game/Game';
import {
  GameRepairId,
  RawSave,
  SaveRepairContext,
  SaveRepairId,
  gameRepairs,
  repairFile,
  repairsNeeded,
} from '@civ-clone/ui-protocol/lib/saveRepairs';
import { SaveGame } from '@civ-clone/core-save-game/SaveGame';
import { WorkerRules, currentWorkerRules } from './workerRules';

declare global {
  interface ChoiceMetaDataMap {
    'choose-difficulty': typeof Difficulty;
  }
}

/**
 * The repairs a save made by an older version is given when the player asks for it to be fixed (`saveRepairs.ts`
 *  lists them all, and says which each save needs): here, those made on the game once the file is hydrated into it,
 *  which need the engine.
 */
export const gameRepairImplementations: {
  [id in GameRepairId]: (
    game: Game,
    rules: WorkerRules | null
  ) => void | Promise<void>;
} = {
  // `civ1-city` used to leave a destroyed city working a tile (#4): capturing a size 1 city destroyed it, and
  //  `reassign-workers` then handed it its centre back; a city later founded on the site took the centre and gave the
  //  dead city the best tile left instead. Released, so the city there can work it.
  'released-tiles': (game) =>
    game.workedTiles
      .entries()
      .filter((workedTile) => workedTile.city().destroyed())
      .forEach((workedTile) => game.workedTiles.unregister(workedTile)),

  // A game saved before there were difficulty levels (#173). The person playing is asked, with the levels the rules
  //  offer. With nobody playing (the load suites and harnesses) it takes the easiest, Chieftain, whose research costs
  //  are the closest to what those games were played with. Either way the level is set in the game, so the fixed copy
  //  carries it.
  difficulty: async (game) => {
    if (game.difficulty.get() !== null) {
      return;
    }

    const levels = game.availableDifficulties.sorted(),
      human = game.clients
        .entries()
        .find((client: Client): boolean => !(client instanceof AIClient));

    if (levels.length === 0) {
      return;
    }

    game.difficulty.set(
      human
        ? await human.chooseFromList(
            new ChoiceMeta(levels, 'choose-difficulty')
          )
        : levels[0]!
    );
  },

  // What the rules keep now that a save made before they did lacks: Civ1's sightings (#955) and Civ2's temporary
  //  embassies (#2050).
  'civ1-sightings': (game, rules) => rules?.repairSightings?.(game),
  'civ2-temporary-embassies': (game, rules) =>
    rules?.repairTemporaryEmbassies?.(game),
};

/**
 * The repairs `file` needs, made on the file itself: those that are made before it's hydrated, with what this worker
 *  knows (`context`). Returns every one it needs, for `repairGame` to make the rest of once it's hydrated.
 */
export const repairSave = (
  file: SaveGame,
  context: SaveRepairContext
): SaveRepairId[] => {
  const raw = file as unknown as RawSave,
    needed = repairsNeeded(raw);

  repairFile(raw, needed, context);

  return needed;
};

/** Makes the repairs of `ids` that are made on the hydrated game, in their order. */
export const repairGame = async (
  ids: readonly string[],
  game: Game,
  rules: WorkerRules | null = currentWorkerRules()
): Promise<void> => {
  for (const id of gameRepairs(ids)) {
    await gameRepairImplementations[id](game, rules);
  }
};
