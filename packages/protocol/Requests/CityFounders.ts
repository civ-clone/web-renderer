import Request from '@civ-clone/core-data-client/Request';

/**
 * The units of the game being played that found cities, by class name, in the order a city lists them to build:
 *  Settlers under Civilization's rules, a scenario's own where it has replaced them (#2353). The page's help names the
 *  first. None in a game where nothing founds a city.
 */
export class CityFounders extends Request<[null], string[]> {
  constructor() {
    super('cityFounders', null);
  }
}

export default CityFounders;
