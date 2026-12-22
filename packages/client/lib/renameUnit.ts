// Naming one of the player's units (#2301): a box filled with the name it has, if any. Another name is sent, and an
//  empty box takes its name away, so it's known by its kind's again. The worker holds to the same rules: its own unit,
//  and a name no longer than the box allows.

import { Opened } from '@civ-clone/ui-platform/lib/opened';
import Transport from '../Transport';
import { Unit } from '@civ-clone/ui-protocol/types';
import { askText } from './messages';
import { ownName, unitKindName } from './unitLabel';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { unitNameMaxLength } from '@civ-clone/ui-protocol/unitName';

export const renameUnit = (
  unit: Pick<Unit, '_' | 'id' | 'name'>,
  transport: Pick<Transport, 'send'>
): Opened => {
  const current = ownName(unit) ?? '';

  return askText({
    title: plainText('UnitName.title'),
    label: plainText('UnitName.label', { unit: unitKindName(unit) }),
    value: current,
    maxLength: unitNameMaxLength,
    emptyAllowed: true,
    name: 'unit-name',
    onGiven: (name) => {
      if (name === current) {
        return;
      }

      transport.send('action', {
        name: 'RenameUnit',
        id: unit.id,
        unitName: name,
      });
    },
  });
};

export default renameUnit;
