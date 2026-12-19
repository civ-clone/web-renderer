import { City, Player } from '@civ-clone/ui-protocol/types';
import { ObserverState } from '@civ-clone/ui-protocol/observer';

/**
 * The cities of everyone watched (#2022): the player's own, or, while several civilizations are watched together
 *  (#613), all of theirs, found on the map, as the player sent is only the first of them.
 */
export const watchedCities = (
  player: Player,
  observer: ObserverState | null
): City[] => {
  const view = observer?.view;

  if (view?.kind !== 'players' || view.playerIds.length < 2) {
    return player.cities;
  }

  const ids = new Set(view.playerIds);

  return player.world.tiles.flatMap(({ city }) =>
    // One not sent in full, as between a change of view and its data, has no build to show yet.
    city && ids.has(city.player.id) && city.build && city.growth ? [city] : []
  );
};

export default watchedCities;
