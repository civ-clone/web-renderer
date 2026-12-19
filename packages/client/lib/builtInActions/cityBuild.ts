import { CityBuild, PlayerAction } from '@civ-clone/ui-protocol/types';
import CityBuildAvailable from '@civ-clone/ui-protocol/Requests/CityBuildAvailable';
import { PlayerActionBehaviourContext } from '.';
import { answersEra } from '../unitActionPrompts';
import { openCityBuild } from '../choices';
import showCityAction from '../showCityAction';
import showCityOnMapAction from '../showCityOnMap';
import { unlessRequestFailed } from '../unlessRequestFailed';

// The builds whose picker is waiting for what the city can build: pressed again before the answer came, one picker is
//  enough (#484). By the turn (or game) too, so that one never answered doesn't keep the next turn's closed.
const opening = new Set<string>();

/** Asks what a city is to build, once the worker has said what it can. */
export const cityBuild = async (
  { value }: PlayerAction,
  { portal, transport, complete }: PlayerActionBehaviourContext
): Promise<void> => {
  const build = value as CityBuild,
    key = `${answersEra()} ${build.id}`;

  if (opening.has(key)) {
    return;
  }

  opening.add(key);

  let available;

  try {
    available = await transport.request(new CityBuildAvailable(build.id));
  } catch (error) {
    // Not answered: the player has been told, and can press it again (#580).
    unlessRequestFailed(error);

    return;
  } finally {
    opening.delete(key);
  }

  openCityBuild(build, available, transport, complete, {
    showCity: showCityAction(build.city, portal, transport),
    showCityOnMap: showCityOnMapAction(build.city, portal),
  });
};

export default cityBuild;
