import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import UnitAction from '@civ-clone/core-unit/Action';
import { currentWorkerRules } from '../workerRules';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

/**
 * The terrain a unit action will leave behind, for the buttons that show it (#348). The action classes that change the
 * terrain say so with a static `result`, unless the rules in play say what it is on that tile (`WorkerRules.actionResult`):
 * this only reads them, so no ruleset is known here. `null` for every other action.
 */
export const actionResult = (): AdditionalData =>
  new AdditionalData(
    UnitAction,
    'result',
    (action: UnitAction): string | null => {
      const { result } = action.constructor as { result?: Function },
        left = currentWorkerRules()?.actionResult?.(action) ?? result;

      return typeof left === 'function'
        ? typeNameOf(left as { type?: string; name: string })
        : null;
    }
  );

export default actionResult;
