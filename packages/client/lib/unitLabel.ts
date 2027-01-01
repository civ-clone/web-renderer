import goodsName from './goodsName';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { isPromotion, promotionsOf } from './promotions';
import { cityName } from '../components/lib/city';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import { Unit } from '@civ-clone/ui-protocol/types';

/** What kind of unit it is, as its type is translated: `Musketman`. */
export const unitKindName = (unit: Pick<Unit, '_'>): string =>
  plainText(`${unit._}.name`, {
    defaultValue: unit._,
    ns: 'unit',
  });

// The unit's own name (#2301), given by an add-on or the player, or `null` where it has none. Another player's unit
//  never comes with one.
export const ownName = (unit: Partial<Pick<Unit, 'name'>>): string | null =>
  typeof unit.name === 'string' && unit.name !== '' ? unit.name : null;

/** What the unit is called: its own name (#2301), `Ada`, or else its kind's, `Musketman`. */
export const unitName = (
  unit: Pick<Unit, '_'> & Partial<Pick<Unit, 'name'>>
): string => ownName(unit) ?? unitKindName(unit);

/**
 * The unit's own name with its kind, `Ada, Great Scientist` (#2301), or its kind's alone where it has no name of its
 *  own: for a line that has nothing else to say what it is.
 */
export const unitFullName = (
  unit: Pick<Unit, '_'> & Partial<Pick<Unit, 'name'>>
): string => {
  const name = ownName(unit);

  return name === null
    ? unitKindName(unit)
    : plainText('UnitLabel.named', { name, unit: unitKindName(unit) });
};

// Improvements the engine keeps on a unit as marks for its rules, not as anything it has earned or is doing (M2b):
//  that it moved this turn (for healing), its turns out of fuel (`Aloft`, which the card shows as fuel), and that it
//  has paradropped this turn.
export const hiddenMarks: readonly string[] = [
  'Aloft',
  'MovedThisTurn',
  'Paradropped',
];

/**
 * What else a unit is said to be, after what it is doing and has earned, by a rule set or an add-on: each gives a text,
 *  or `null` where there is nothing to say of that unit (whose people it was taken from, in Civilization III).
 */
export const unitStateTexts = new Registry<
  (unit: Partial<Unit>) => string | null
>('unit state text', (text, name): void => {
  if (typeof text !== 'function') {
    throw new TypeError(`${name} must be a function of a unit.`);
  }
});

/** What the rule set and the add-ons say of `unit` besides, in order (`unitStateTexts`). */
export const unitStateTextsFor = (unit: Partial<Unit>): string[] =>
  unitStateTexts
    .entries()
    .map(([, text]) => text(unit))
    .filter((text): text is string => text !== null);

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
      ...unitStateTextsFor(unit),
    ];

  return states.filter((state, index) => states.indexOf(state) === index);
};

/**
 * The unit's name, then its state in brackets: `Musketman (Fortified, Veteran)` (#694), or `Ada, Musketman (Fortified)`
 *  where it has a name of its own (#2301). The stack window and the active
 *  unit's card both say it this way (#699). As text, for `textContent`.
 */
export const unitLabel = (
  unit: Pick<Unit, '_'> & Partial<Pick<Unit, 'busy' | 'improvements' | 'name'>>
): string => {
  const states = unitStates(unit);

  return plainText('UnitLabel.label', {
    unit: unitFullName(unit),
    states,
    context: states.length ? 'state' : undefined,
  });
};

/** What a unit that trades carries (Civ2's Caravan, #1087), `Carrying Silk`, as text, or `null` for any other. */
export const unitGoodsText = (
  unit: Partial<Pick<Unit, 'goods'>>
): string | null =>
  unit.goods
    ? plainText('UnitGoods.carrying', { goods: goodsName(unit.goods) })
    : null;

/**
 * The line under a unit in a list: its home city, with what it carries where it trades, `Rome, carrying Silk`, or
 *  either alone, or `null` with neither.
 */
export const unitHomeText = (
  unit: Pick<Unit, 'city'> & Partial<Pick<Unit, 'goods'>>
): string | null =>
  !unit.city
    ? unitGoodsText(unit)
    : unit.goods
    ? plainText('UnitGoods.city-and-goods', {
        city: cityName(unit.city),
        goods: goodsName(unit.goods),
      })
    : cityName(unit.city);

export default unitLabel;
