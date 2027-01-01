import { Element, s } from '@dom111/element';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { Unit as UnitData } from '@civ-clone/ui-protocol/types';
import { spritesGeneration } from '@civ-clone/ui-assets/lib/getPreloadedImage';
import { UnitPanelDeps } from '@civ-clone/ui-hud/components/unitPanel';
import Unit from '@civ-clone/ui-hud/components/Unit';
import { mapTileset } from '@civ-clone/ui-assets/lib/tilesets';
import { openUnitSelection } from '@civ-clone/ui-client/lib/choices';
import { cityName } from '@civ-clone/ui-client/components/lib/city';
import unitLabel from '@civ-clone/ui-client/lib/unitLabel';
import { unitDetailsFor } from '@civ-clone/ui-client/lib/unitDetailRows';
import {
  combatFigures,
  movePips as pipsOf,
  othersInStack,
  ownStack,
  tileParts,
  unitCardSignature,
} from '@civ-clone/ui-client/lib/unitCard';
import unitDetailsList from '@civ-clone/ui-hud/lib/unitDetailsList';
import glyph from '@civ-clone/ui-platform/lib/glyphs';
import renameUnit from '@civ-clone/ui-client/lib/renameUnit';
import { unitGoodsText, unitName } from '@civ-clone/ui-client/lib/unitLabel';

export type UnitDetailsDeps = Omit<UnitPanelDeps, 'unitAction'>;

// One pip a whole move, the moves left lit: a fraction of a move (a road's third) lights part of a pip.
const movePips = (unit: UnitData): HTMLElement => {
  const pips = s('<span class="moves" role="img"></span>');

  pips.setAttribute(
    'aria-label',
    plainText('UnitDetails.moves', {
      remaining: Math.max(unit.moves.value, 0),
      total: unit.movement.value,
    })
  );
  pips.title = pips.getAttribute('aria-label')!;

  pipsOf(unit).forEach((lit) => {
    const pip = s('<span class="pip"><span class="fill"></span></span>');

    (pip.firstElementChild as HTMLElement).style.width = `${
      Math.round(lit * 1000) / 10
    }%`;

    pips.append(pip);
  });

  return pips;
};

// Attack, defence and visibility, each a letter and its value, named in full for the tooltip and a screen reader. Then,
//  for a transport, what it can carry, and for the rules that send them (M2b), hit points left of the most, firepower, and fuel left of the range.
const stats = (unit: UnitData): HTMLElement => {
  const row = s('<p class="stats"></p>');

  (
    [
      [
        'attack',
        'Attack',
        plainText('UnitDetails.value', { value: unit.attack.value }),
      ],
      [
        'defence',
        'Defence',
        plainText('UnitDetails.value', { value: unit.defence.value }),
      ],
      [
        'visibility',
        'Visibility',
        plainText('UnitDetails.value', { value: unit.visibility.value }),
      ],
      ...combatFigures(unit).map(({ id, name, value, max }) => [
        id,
        name,
        id === 'hit-points'
          ? plainText('UnitDetails.hit-points-value', { current: value, max })
          : id === 'fuel'
          ? plainText('UnitDetails.fuel-value', {
              turnsLeft: value,
              range: max,
            })
          : plainText('UnitDetails.value', { value }),
      ]),
    ] as [string, string, string][]
  ).forEach(([className, yieldName, value]) => {
    const stat = s(
        `<span class="stat ${className}"><abbr aria-hidden="true"></abbr><span class="visually-hidden"></span><span class="value"></span></span>`
      ),
      name = plainText(`Yield.${yieldName}.name`, {
        defaultValue: yieldName,
        ns: 'unit',
      });

    stat.title = name;
    stat.querySelector('abbr')!.textContent = plainText(
      `UnitDetails.${className}`
    );
    stat.querySelector('.visually-hidden')!.textContent = `${name}: `;
    stat.querySelector('.value')!.textContent = value;

    row.append(stat);
  });

  return row;
};

// The square: its terrain, then its features and improvements, and where it is.
const tile = (unit: UnitData): HTMLElement => {
  const row = s('<p class="tile"></p>');

  row.textContent = plainText('UnitDetails.tile', {
    parts: tileParts(unit.tile),
    x: unit.tile.x,
    y: unit.tile.y,
  });

  return row;
};

// What the card shows, so a render that changes none of it leaves the card (and the focus in it) alone: the map's art
//  too, which the unit is drawn with, and which can be chosen again during a game (#1118).
const shown = (unit: UnitData | null): string =>
  unit === null
    ? ''
    : JSON.stringify([
        mapTileset().id,
        // And the sprites it's drawn from, which a game's plugins' art changes once it loads (#1924).
        spritesGeneration(),
        unitCardSignature(unit),
      ]);

/**
 * The active unit's card in the sidebar (#699): its icon, name and state, its moves as pips, its attack, defence and
 *  visibility, its home city (which opens the city), the square it's on, and the other units there, which open the
 *  stack window. With no unit active the section is hidden (#697), so the card is left empty.
 */
export class UnitDetails extends Element {
  #deps: UnitDetailsDeps;
  #shown: string | null = null;
  #unit: UnitData | null = null;

  constructor(element: HTMLElement, deps: UnitDetailsDeps) {
    super(element);

    this.#deps = deps;
  }

  /** Shows `unit`, redrawing the card only when something on it has changed. */
  update(unit: UnitData | null): void {
    const next = shown(unit);

    this.#unit = unit;

    if (next === this.#shown) {
      return;
    }

    this.#shown = next;

    this.build();
  }

  build(): void {
    this.empty();

    const unit = this.#unit;

    if (unit === null) {
      return;
    }

    const header = s(
      '<div class="unit-header"><span class="label"></span></div>'
    );

    header.prepend(new Unit(unit).element());
    header.querySelector('.label')!.textContent = unitLabel(unit);

    // Naming the unit (#2301), by its name.
    const rename = s<HTMLButtonElement>(
      `<button type="button" class="btn-bare rename">${glyph(
        'rename'
      )}</button>`
    );

    rename.title = plainText('UnitDetails.rename', { unit: unitName(unit) });
    rename.setAttribute('aria-label', rename.title);
    rename.addEventListener('click', () =>
      renameUnit(unit, this.#deps.transport)
    );
    header.append(rename);

    this.append(header, movePips(unit), stats(unit));

    // A free unit has no home city, so no row for one.
    if (unit.city) {
      const city = unit.city,
        button = s<HTMLButtonElement>(
          '<button type="button" class="btn-bare home-city"></button>'
        );

      button.textContent = cityName(city);
      button.title = plainText('UnitDetails.home-city', {
        city: cityName(city),
      });
      button.addEventListener('click', () => this.#deps.portal.openCity(city));

      this.append(button);
    }

    // What a Caravan or Freight carries (Civ2, #1087).
    const goods = unitGoodsText(unit);

    if (goods !== null) {
      const carried = s('<span class="goods"></span>');

      carried.textContent = goods;
      this.append(carried);
    }

    this.append(tile(unit));

    // A game's plugins' lines (`unitDetailRows`), under the square.
    const details = unitDetailsList(unitDetailsFor(unit), 'unit-details');

    if (details) {
      this.append(details);
    }

    const others = othersInStack(unit);

    if (others.length) {
      const strip = s<HTMLButtonElement>(
        '<button type="button" class="btn-bare tile-units"><span class="visually-hidden"></span></button>'
      );

      strip.title = plainText('UnitDetails.tile-units', {
        count: others.length,
      });
      strip.querySelector('.visually-hidden')!.textContent = strip.title;
      strip.append(...others.map((other) => new Unit(other, 1).element()));
      // The stack window, as clicking the square on the map opens it: every unit there, this one included.
      strip.addEventListener('click', () =>
        openUnitSelection(ownStack(unit), this.#deps.transport, (chosen) =>
          this.#deps.setActiveUnit(chosen)
        )
      );

      this.append(strip);
    }
  }
}

export default UnitDetails;
