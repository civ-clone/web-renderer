import plainText from '@civ-clone/ui-platform/lib/plainText';
import glyph, { GlyphName } from '@civ-clone/ui-platform/lib/glyphs';
import { promotionsOf } from '@civ-clone/ui-client/lib/promotions';
import {
  ownName,
  unitKindName,
  unitName,
  unitStates,
} from '@civ-clone/ui-client/lib/unitLabel';
import Unit from '../components/Unit';
import { Unit as UnitData } from '@civ-clone/ui-protocol/types';
import { s } from '@dom111/element';
import statPill from '@civ-clone/ui-component-stat-pill/StatPill';

// The top of the unit card (#743): its portrait, name and state, and its attack, defence, moves and visibility as pills,
//  shared by the card and the City screen's units (#2003).

const yieldName = (name: string): string =>
  plainText(`Yield.${name}.name`, { defaultValue: name, ns: 'unit' });

// Whether the unit has a promotion, `Veteran` or an add-on's (`Promotion` in its class chain), for the mark on its
//  portrait. Another player's unit has no `improvements` (#1233): it's a stand-in.
export const isVeteran = (unit: UnitData): boolean =>
  promotionsOf(unit).length > 0;

/** The unit's picture, with a mark on its corner when it's a veteran. */
export const unitPortrait = (unit: UnitData): HTMLElement => {
  const portrait = s(
    '<span class="ui-unit-card-portrait"></span>',
    new Unit(unit).element()
  );

  if (isVeteran(unit)) {
    portrait.append(
      s(
        `<span class="ui-unit-card-veteran" aria-hidden="true">${glyph(
          'veteran'
        )}</span>`
      )
    );
  }

  return portrait;
};

/**
 * The portrait beside the unit's name, over its state (fortified, veteran and the like) and then `status`, what the
 *  caller adds there (the card's link to the home city).
 */
export const unitHeader = (
  unit: UnitData,
  status: Node[] = []
): HTMLElement => {
  const header = s(
      '<div class="ui-unit-card-header"><div class="ui-unit-card-heading"><p class="ui-unit-card-name"></p></div></div>'
    ),
    line = s('<p class="ui-unit-card-status"></p>'),
    // A unit with a name of its own (#2301) says what kind it is first, as its name no longer does.
    states = [
      ...(ownName(unit) === null ? [] : [unitKindName(unit)]),
      ...unitStates(unit),
    ];

  header.prepend(unitPortrait(unit));
  header.querySelector('.ui-unit-card-name')!.textContent = unitName(unit);

  if (states.length) {
    const stateText = s('<span class="ui-unit-card-states"></span>');

    stateText.textContent = plainText('UnitCard.states', { states });
    line.append(stateText);
  }

  line.append(...status);

  if (line.childNodes.length) {
    header.querySelector('.ui-unit-card-heading')!.append(line);
  }

  return header;
};

/** Attack, defence, moves and visibility as pills, each with its glyph. */
export const unitStats = (unit: UnitData): HTMLElement =>
  s(
    '<div class="ui-unit-card-stats"></div>',
    ...(
      [
        ['attack', 'Attack', unit.attack.value],
        ['defence', 'Defence', unit.defence.value],
        ['moves', 'Moves', null],
        ['visibility', 'Visibility', unit.visibility.value],
      ] as [string, string, number | null][]
    ).map(([className, name, value]) =>
      statPill({
        // Not `moves`: the classic card's `#unitInfo .moves` rule would reach it, on the same element.
        className: `ui-unit-card-stat ui-unit-card-stat-${className}`,
        label: yieldName(name),
        value:
          value === null
            ? plainText('UnitCard.moves', {
                remaining: Math.max(unit.moves.value, 0),
                total: unit.movement.value,
              })
            : plainText('UnitCard.value', { value }),
        before: [s(glyph(`stat-${className}` as GlyphName))],
      })
    )
  );

// Whether the unit came with its figures: another player's stand-in (#1233) may not have.
const hasStats = (unit: UnitData): boolean =>
  !!(
    unit.attack &&
    unit.defence &&
    unit.moves &&
    unit.movement &&
    unit.visibility
  );

/**
 * The unit as the top of its card shows it, on its own (#2003): for a tooltip, which is styled as the card is. With no
 *  figures sent, its portrait and name alone.
 */
export const unitSummary = (unit: UnitData): HTMLElement =>
  s(
    '<div class="ui-unit-card ui-unit-summary"></div>',
    unitHeader(unit),
    ...(hasStats(unit) ? [unitStats(unit)] : [])
  );

export default unitSummary;
