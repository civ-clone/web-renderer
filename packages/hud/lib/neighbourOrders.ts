import { ChoiceList, openChoice } from '../components/choiceList';
import { Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import { cityNameText } from '@civ-clone/ui-client/components/lib/city';
import {
  nameOf,
  neighbourOrderActions,
} from '@civ-clone/ui-client/lib/unitActions';
import { performWithPrompts } from './unitActionPrompts';
import { t } from 'i18next';

// Where an order for a square beside the unit goes (`neighbourOrders`, #166), given from its button or its key rather
//  than by moving the unit that way: the one square it's offered for, or the one the player chooses.

const text = (key: string, options: object = {}): string =>
  t(key, { ...options, interpolation: { escapeValue: false } });

// Everything offered on the square `action` is aimed at, for the windows that read what else is (a treaty's).
const offeredWith = (unit: Unit, action: UnitAction): UnitAction[] =>
  Object.values(unit.actionsForNeighbours ?? {}).find((actions) =>
    actions.includes(action)
  ) ?? [action];

const placeOf = (action: UnitAction): string =>
  action.to.city
    ? cityNameText(action.to.city)
    : text('NeighbourOrder.square', { x: action.to.x, y: action.to.y });

/**
 * Gives `unit`'s neighbour order `name`: `perform`s it, through the windows any action needs first, aimed at the square
 *  beside the unit it's offered for, or, where it's offered for more than one, the one the player chooses from a list.
 *  Returns the list, if it opened one, or `null`.
 */
export const chooseNeighbourTarget = (
  unit: Unit,
  name: string,
  perform: (action: UnitAction) => void
): ChoiceList | null => {
  const aimed = neighbourOrderActions(unit).filter(
    (action) => nameOf(action) === name
  );

  if (aimed.length === 0) {
    return null;
  }

  if (aimed.length === 1) {
    performWithPrompts(unit, aimed[0]!, offeredWith(unit, aimed[0]!), perform);

    return null;
  }

  return openChoice(
    text('NeighbourOrder.where', {
      action: text(`Action.${name}.name`, { defaultValue: name, ns: 'unit' }),
    }),
    aimed
      .map((action) => ({ label: placeOf(action), value: action.to.id }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    (chosen) => {
      const action = aimed.find(({ to }) => to.id === chosen);

      if (action) {
        performWithPrompts(unit, action, offeredWith(unit, action), perform);
      }
    },
    { canClose: true }
  );
};

export default chooseNeighbourTarget;
