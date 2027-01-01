// The orders a city's people are given: to finish what it builds at the cost of some of them, and to serve as a
//  conscript. And to leave the city, or be driven from it.

import {
  AbandonCity,
  DraftCitizen,
  HurryWithCitizens,
  RazeCity,
} from '@civ-clone/civ3/city-orders/PlayerActions';
import { abandon, raze } from '@civ-clone/civ3/city-orders/lib/raze';
import { ActionHandler } from '@civ-clone/ui-worker-client/Client/actions/ActionContext';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import draft from '@civ-clone/civ3/city-orders/lib/draft';
import hurryWithCitizens from '@civ-clone/civ3/city-orders/lib/hurry';

export const handleHurryWithCitizens: ActionHandler<HurryWithCitizens> = async (
  ctx,
  _action,
  playerAction
) => {
  const city = playerAction.value();

  if (hurryWithCitizens(city, defaultGame)) {
    ctx.patches.city(city);
  }

  return false;
};

export const handleDraftCitizen: ActionHandler<DraftCitizen> = async (
  ctx,
  _action,
  playerAction
) => {
  const city = playerAction.value();

  if (draft(city, defaultGame) !== null) {
    ctx.patches.city(city);
    ctx.patches.onTiles(city.tile());
  }

  return false;
};

// What becomes of the city and its people goes to the page as the engine says it.
export const handleRazeCity: ActionHandler<RazeCity> = async (
  _ctx,
  _action,
  playerAction
) => {
  raze(playerAction.value(), defaultGame);

  return false;
};

export const handleAbandonCity: ActionHandler<AbandonCity> = async (
  _ctx,
  _action,
  playerAction
) => {
  abandon(playerAction.value(), defaultGame);

  return false;
};
