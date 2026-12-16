import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import { Move } from '@civ-clone/library-unit/Actions';
import { currentWorkerRules } from '../workerRules';

/**
 * Whether a unit's step is certain (#968): `false` where the rules may refuse it once it's tried, as they do by chance for
 *  a unit short of the moves it costs. The page shows a certain one before it's answered, and another as an attempt.
 */
export const stepCertain = (): AdditionalData =>
  new AdditionalData(Move, 'certain', (move: Move): boolean => {
    const unit = move.unit(),
      cost = move.movementCost();

    return (
      unit.moves().value() >= cost ||
      (currentWorkerRules()?.shortStepCertain?.(unit, cost) ?? true)
    );
  });

export default stepCertain;
