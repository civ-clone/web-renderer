import Request from '@civ-clone/core-data-client/Request';

/** The types a city state can be, by class name: what one is chosen from for its seat. None, with no city states to play. */
export class CityStateTypes extends Request<[null], string[]> {
  constructor() {
    super('cityStateTypes', null);
  }
}

export default CityStateTypes;
