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
import {
  handleDraftWith,
  handleHurryWith,
} from '@civ-clone/ui-worker-client/Client/actions/people';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import draft from '@civ-clone/civ3/city-orders/lib/draft';
import hurryWithCitizens from '@civ-clone/civ3/city-orders/lib/hurry';

export const handleHurryWithCitizens: ActionHandler<HurryWithCitizens> =
  handleHurryWith((city) => hurryWithCitizens(city, defaultGame));

export const handleDraftCitizen: ActionHandler<DraftCitizen> = handleDraftWith(
  (city) => draft(city, defaultGame)
);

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
