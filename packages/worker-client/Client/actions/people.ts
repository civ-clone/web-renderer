// The orders a city's people are given, under rules that have them: to finish what it builds at the cost of some of them,
//  and to serve as conscripts. Each game's rules say what each does.

import { ActionHandler } from './ActionContext';
import City from '@civ-clone/core-city/City';
import PlayerAction from '@civ-clone/core-player/PlayerAction';

type CityOrder = PlayerAction<City>;

/** `hurry` finishes the city's build with some of its people, and says whether it did. */
export const handleHurryWith =
  (hurry: (city: City) => boolean): ActionHandler<CityOrder> =>
  async (ctx, _action, playerAction) => {
    const city = playerAction.value();

    if (hurry(city)) {
      ctx.patches.city(city);
    }

    return false;
  };

/** `draft` makes a unit of one of the city's people, or gives nothing where it can't. */
export const handleDraftWith =
  (draft: (city: City) => unknown): ActionHandler<CityOrder> =>
  async (ctx, _action, playerAction) => {
    const city = playerAction.value();

    if (draft(city) !== null) {
      // Each of their cities, as how many a player drafts can be for all of them together.
      ctx.patches.cities(city.player());
      ctx.patches.onTiles(city.tile());
    }

    return false;
  };
