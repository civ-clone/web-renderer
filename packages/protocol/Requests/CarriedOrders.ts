import { UnitAction } from '../types';
import Request from '@civ-clone/core-data-client/Request';

// A unit's order for its own tile that one of the player's actions carries (#2088), by the unit's id and the order's
//  name: in a list, empty when the unit isn't offered it now, or `null` where no plugin's player action carries it. Its
//  tiles say only who and where (`standalone`): the page has the unit's.
export class CarriedOrders extends Request<
  [{ unit: string; order: string }],
  UnitAction[] | null
> {
  constructor(unit: string, order: string) {
    super('carriedOrders', { unit, order });
  }
}

export default CarriedOrders;
