import Transport from '@civ-clone/ui-client/Transport';
import Unit from '@civ-clone/ui-hud/components/Unit';
import { GameData, Unit as UnitData } from '@civ-clone/ui-protocol/types';
import Window from '@civ-clone/ui-component-window/Window';
import { h } from '@civ-clone/ui-widgets/lib/html';
import { s } from '@dom111/element';
import { t } from 'i18next';
import { instance as dataChanges } from '@civ-clone/ui-client/lib/DataChanges';
import unitLabel, { unitHomeText } from '@civ-clone/ui-client/lib/unitLabel';

type OnComplete = (unit: UnitData) => void;

// One unit as a row (#694): its icon, its name and state, and under them the city that supports it. A free unit, such
//  as a barbarian's, has no city, so no second line. A Caravan's says what it carries too (Civ2, #1087).
export const unitRow = (unit: UnitData): HTMLButtonElement => {
  const row = s<HTMLButtonElement>(
      '<button type="button" class="btn-bare unit-row"><span class="text"><span class="label"></span></span></button>'
    ),
    text = row.querySelector('.text') as HTMLElement,
    home = unitHomeText(unit);

  // As text: these are translations and names, not markup.
  (text.querySelector('.label') as HTMLElement).textContent = unitLabel(unit);

  if (home !== null) {
    const city = s('<span class="city"></span>');

    city.textContent = home;
    text.append(city);
  }

  row.prepend(new Unit(unit).element());

  return row;
};

// A unit clicked is the one chosen, awake or not: a fortified or sentried one is woken first (#482).
const build = (
  units: UnitData[],
  transport: Transport,
  choose: OnComplete
): HTMLDivElement =>
  s(
    '<div class="unit-rows"></div>',
    ...units.map((unit: UnitData) =>
      h(unitRow(unit), {
        click: () => {
          if (!unit.active) {
            transport.send('action', {
              name: 'InactiveUnit',
              id: unit.id,
            });
          }

          choose(unit);
        },
      })
    )
  );

export class UnitSelectionWindow extends Window {
  #unwatch: () => void;

  constructor(
    units: UnitData[],
    transport: Transport,
    onComplete: OnComplete = () => {},
    // The unit whose button opened it, for the keyboard to start on (#2012).
    pressed?: string
  ) {
    super(t('UnitSelectionWindow.title'), s('<div></div>'), {
      classes: 'unit-selection-window',
    });

    const unitIds = units.map((unit) => unit.id),
      // The window has done its job once a unit is chosen (#482).
      choose = (unit: UnitData): void => {
        onComplete(unit);

        this.close();
      };

    // Wakes on the render after any of the units shown changes or is removed (#344), and redraws those still in the
    //  player's list, closing when none are.
    this.#unwatch = dataChanges.watch(
      () => unitIds,
      (data: GameData) => {
        const updatedUnits = ((data.player?.units ?? []) as UnitData[]).filter(
          (unit: UnitData) => unitIds.includes(unit.id)
        );

        if (!updatedUnits.length) {
          this.close();

          return;
        }

        this.update(build(updatedUnits, transport, choose));
      }
    );

    this.update(build(units, transport, choose));

    const row = unitIds.indexOf(pressed ?? '');

    if (row !== -1) {
      this.element().querySelectorAll<HTMLElement>('.unit-row')[row]?.focus();
    }
  }

  override close() {
    this.#unwatch();

    super.close();
  }
}

export default UnitSelectionWindow;
