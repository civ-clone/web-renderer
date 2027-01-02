import {
  UnitActionPromptContext,
  actionTargetNames,
  unitActionPrompts,
} from '@civ-clone/ui-client/lib/unitActionPrompts';
import type { GameScope } from '@civ-clone/ui-platform/lib/registry';
import type { Unit } from '@civ-clone/ui-protocol/types';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { openChoice } from '@civ-clone/ui-client/lib/choiceList';
import plainText from '@civ-clone/ui-platform/lib/plainText';

const unitName = (type: string): string =>
  plainText(`${type}.name`, { defaultValue: type, ns: 'unit' });

/** Asks whom a Great General is to lead, if there's more than one with them: what each is, and how hurt. */
export const leadPrompt = ({
  action,
  perform,
}: UnitActionPromptContext): void => {
  const choices = (action as unknown as { choices: Unit[] }).choices,
    lead = (choice: string) =>
      // Chosen here, so what's asked of any other order isn't asked too.
      perform({ ...action, targets: [], choice });

  // The one there is, by who it is: if it has gone meanwhile, nobody else is led in its place.
  if (choices.length < 2) {
    if (choices.length === 1) {
      lead(choices[0]!.id);
    }

    return;
  }

  openChoice(
    plainText('Civ4.lead.title'),
    choices.map(({ _, hitPoints, id }) => ({
      label:
        hitPoints && hitPoints.current < hitPoints.max
          ? plainText('Civ4.lead.hurt', {
              unit: unitName(_),
              left: localeProvider.percent(hitPoints.current / hitPoints.max),
            })
          : unitName(_),
      value: id,
    })),
    lead,
    { canClose: true }
  );
};

/** What's asked before an order only Civilization IV has is given. */
export default (scope: GameScope): void => {
  scope.register(unitActionPrompts, 'LeadUnit', { prompt: leadPrompt });
  scope.register(actionTargetNames, 'ConstructBuilding', (target) =>
    // A holy city's shrine is a Wonder.
    plainText([`${target}.name`, `Improvement.${target}.name`], {
      defaultValue: target,
      ns: ['wonder', 'city'],
    })
  );
};
