import {
  PlayerResearchRegistry,
  instance as playerResearchRegistryInstance,
} from '@civ-clone/core-science/PlayerResearchRegistry';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import Advance from '@civ-clone/core-science/Advance';
import type { Era, EraShares } from '@civ-clone/ui-worker-client/workerRules';
import Player from '@civ-clone/core-player/Player';
import type { TiersGame } from '@civ-clone/civ1-enhanced/lib/advanceTiers';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
// The functions alone: the package's index registers civ1-enhanced's rules, which a plain Civ1 game doesn't have.
import advanceTiers from '@civ-clone/civ1-enhanced/lib/advanceTiers';
import latestTier from '@civ-clone/civ1-enhanced/lib/latestTier';

/**
 * The era each of civ1-enhanced's research tiers draws a city in (D9), by the tier's index: its eight ages
 *  (`Ages`) folded into the six the map draws, its Electric age with the Industrial and its Space age with the Modern.
 */
const tierEras: readonly Era[] = [
  'ancient',
  'classical',
  'medieval',
  'renaissance',
  'industrial',
  'industrial',
  'modern',
  'modern',
];

/**
 * The age `player` is in, which the map draws their cities in (D9): the latest research tier they know an advance of,
 *  as civ1-enhanced's ages and research costs reckon it, whether those are switched on or not.
 */
export const era = (
  player: Player,
  game: TiersGame = defaultGame,
  playerResearchRegistry: PlayerResearchRegistry = playerResearchRegistryInstance
): Era => {
  let playerResearch;

  try {
    playerResearch = playerResearchRegistry.getByPlayer(player);
  } catch {
    // A player with no research yet, as one is while it's added.
    return 'ancient';
  }

  // Past the last tier, should a set add more, it's the last age.
  return tierEras[latestTier(game, playerResearch)] ?? 'modern';
};

/** How finely a share of an age's advances is told: in tenths, so it changes no more than ten times an age. */
export const ERA_SHARE_STEPS = 10;

/**
 * How much of each age `player` knows, from 0 to 1, for their own age (`era`) and every age before it, so the map can
 *  bring their cities' houses up a few at a time as they learn (`lotEraOf`): the share of its tiers' advances they
 *  know, of every tier folded into it, down to a tenth. An advance in no tier, as one that can be repeated is, counts
 *  for none. None with no research yet.
 */
export const eraShares = (
  player: Player,
  game: TiersGame = defaultGame,
  playerResearchRegistry: PlayerResearchRegistry = playerResearchRegistryInstance
): EraShares => {
  let playerResearch;

  try {
    playerResearch = playerResearchRegistry.getByPlayer(player);
  } catch {
    return {};
  }

  const tiers = advanceTiers(game),
    eraOf = (tier: number): Era => tierEras[tier] ?? 'modern',
    ages = [...new Set(tierEras)],
    latest = ages.indexOf(eraOf(latestTier(game, playerResearch))),
    known = playerResearch
      .complete()
      .map((advance) => tiers.get(advance.sourceClass<typeof Advance>()))
      .filter((tier): tier is number => tier !== undefined);

  return Object.fromEntries(
    ages.slice(0, latest + 1).map((age): [Era, number] => {
      const all = [...tiers.values()].filter(
          (tier) => eraOf(tier) === age
        ).length,
        knows = known.filter((tier) => eraOf(tier) === age).length;

      return [
        age,
        all === 0
          ? 1
          : Math.floor(Math.min(1, knows / all) * ERA_SHARE_STEPS + 1e-9) /
            ERA_SHARE_STEPS,
      ];
    })
  );
};

/** `era` for your own player: a rival's goes on its stand-in (`WorkerRules.era`). */
export const eraData = (): AdditionalData =>
  new AdditionalData(Player, 'era', (player: Player): Era => era(player));

/** `eraShares` for your own player: a rival's goes on its stand-in (`WorkerRules.eraShares`). */
export const eraSharesData = (): AdditionalData =>
  new AdditionalData(
    Player,
    'eraShares',
    (player: Player): EraShares => eraShares(player)
  );

export default eraData;
