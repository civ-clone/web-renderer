import plainText from '@civ-clone/ui-platform/lib/plainText';
import { isPromotion, promotionsOf } from '@civ-clone/ui-client/lib/promotions';
import { Unit } from '@civ-clone/ui-protocol/types';

/** The unit's name, as its type is translated: `Musketman`. */
export const unitName = (unit: Pick<Unit, '_'>): string =>
  plainText(`${unit._}.name`, {
    defaultValue: unit._,
    ns: 'unit',
  });

// Improvements the engine keeps on a unit as marks for its rules, not as anything it has earned or is doing (M2b):
//  that it moved this turn (for healing), its turns out of fuel (`Aloft`, which the card shows as fuel), and that it
//  has paradropped this turn.
export const hiddenMarks: readonly string[] = [
  'Aloft',
  'MovedThisTurn',
  'Paradropped',
];

/**
 * What the unit is doing and what it has earned, each once (#694): its activity (`Sleeping`, `Building road`), then
 *  its improvements (`Fortified`, `Veteran`), in the order the engine sends them, less the rules' marks
 *  (`hiddenMarks`). A lone promotion (`Promotion` in its class chain, as `Veteran`'s is) is named; more than one, as
 *  an add-on's can be, is said as a count (`3 promotions`) where the first is. Another player's unit has no activity
 *  (#1233, #1234): it reaches the page as a stand-in, with what it is, where and whose (`UnknownObjects/Unit`), and
 *  only the improvements a plugin shows everyone (its promotions, where Promotions is active, #2060).
 */
export const unitStates = (
  unit: Partial<Pick<Unit, 'busy' | 'improvements'>>
): string[] => {
  const promotions = promotionsOf(unit),
    states = [
      ...(unit.busy
        ? [
            plainText(`Busy.${unit.busy._}.name`, {
              defaultValue: unit.busy._,
              ns: 'unit',
            }),
          ]
        : []),
      ...(unit.improvements ?? [])
        .filter((improvement) => !hiddenMarks.includes(improvement._))
        // More than one promotion is said as a count, where the first of them is.
        .filter(
          (improvement) =>
            promotions.length < 2 ||
            !isPromotion(improvement) ||
            improvement === promotions[0]
        )
        .map((improvement) =>
          promotions.length > 1 && improvement === promotions[0]
            ? plainText('UnitLabel.promotions', { count: promotions.length })
            : plainText(`Improvement.${improvement._}.name`, {
                defaultValue: improvement._,
                ns: 'unit',
              })
        ),
    ];

  return states.filter((state, index) => states.indexOf(state) === index);
};

/**
 * The unit's name, then its state in brackets: `Musketman (Fortified, Veteran)` (#694). The stack window and the active
 *  unit's card both say it this way (#699). As text, for `textContent`.
 */
export const unitLabel = (
  unit: Pick<Unit, '_'> & Partial<Pick<Unit, 'busy' | 'improvements'>>
): string => {
  const states = unitStates(unit);

  return plainText('UnitLabel.label', {
    unit: unitName(unit),
    states,
    context: states.length ? 'state' : undefined,
  });
};

export default unitLabel;
