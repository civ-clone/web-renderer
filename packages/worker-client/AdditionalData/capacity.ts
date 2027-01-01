import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import {
  ITransport,
  isTransport,
} from '@civ-clone/core-unit-transport/Transport';
import Unit from '@civ-clone/core-unit/Unit';

/** How many units a unit can carry, for its card, or `null` for one that carries none. */
export const capacity = (): AdditionalData =>
  new AdditionalData(Unit, 'capacity', (unit: Unit): number | null =>
    isTransport(unit)
      ? (unit as unknown as ITransport).capacity().value() || null
      : null
  );

export default capacity;
