import ChoiceWindow, {
  ChoiceRow,
} from '@civ-clone/ui-component-choice-window/ChoiceWindow';
import { GameData, Unit as UnitData } from '@civ-clone/ui-protocol/types';
import Transport from '@civ-clone/ui-client/Transport';
import Unit from '@civ-clone/ui-hud/components/Unit';
import { cityName } from '@civ-clone/ui-client/components/lib/city';
import { instance as dataChanges } from '@civ-clone/ui-client/lib/DataChanges';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
import unitLabel, { unitName } from '@civ-clone/ui-client/lib/unitLabel';

type OnComplete = (unit: UnitData) => void;

/** One unit as a row (#694): its sprite in its player's colours, its name and state, its home city, and its numbers. */
export const unitRow = (unit: UnitData): ChoiceRow => ({
  value: unit.id,
  label: unitLabel(unit),
  sprite: () => new Unit(unit).element(),
  // A free unit, such as a barbarian's, has no city.
  meta: unit.city ? cityName(unit.city) : null,
  facts: [
    {
      glyph: 'stat-attack',
      label: t('ChoiceWindow.Build.attack'),
      value: localeProvider.number(unit.attack.value),
    },
    {
      glyph: 'stat-defence',
      label: t('ChoiceWindow.Build.defence'),
      value: localeProvider.number(unit.defence.value),
    },
    {
      glyph: 'stat-moves',
      label: t('ChoiceWindow.Units.moves'),
      value: t('UnitCard.moves', {
        remaining: Math.max(unit.moves.value, 0),
        total: unit.movement.value,
      }),
    },
  ],
  primary: plainText('ChoiceWindow.Units.activate', {
    unit: unitName(unit),
  }),
});

/**
 * The units in a stack, under the new interface (#745): each with its sprite, name and state, home city, attack,
 *  defence and moves left. The one chosen becomes the active unit, woken first if it's fortified or sentried (#482).
 *  The list follows the units while it's open (#344), and closes when none of them are left.
 */
export class UnitStackChoice extends ChoiceWindow {
  #unwatch: () => void = () => {};

  constructor(
    units: UnitData[],
    transport: Transport,
    onComplete: OnComplete = () => {}
  ) {
    const unitIds = units.map(({ id }) => id);

    let current = units;

    super(
      t('UnitSelectionWindow.title'),
      units.map(unitRow),
      (id) => {
        const unit = current.find((unit) => unit.id === id);

        if (unit === undefined) {
          return;
        }

        if (!unit.active) {
          transport.send('action', {
            name: 'InactiveUnit',
            id: unit.id,
          });
        }

        onComplete(unit);
      },
      { classes: ['unit-stack'] }
    );

    if (this.autoChosen()) {
      return;
    }

    this.#unwatch = dataChanges.watch(
      () => unitIds,
      (data: GameData) => {
        current = ((data.player?.units ?? []) as UnitData[]).filter((unit) =>
          unitIds.includes(unit.id)
        );

        if (current.length === 0) {
          this.close();

          return;
        }

        this.replaceRows(current.map(unitRow));
      }
    );
  }

  override close(): void {
    this.#unwatch();

    super.close();
  }
}

export default UnitStackChoice;
