import {
  IconLayer,
  orderMarksGeneration,
} from '@civ-clone/ui-assets/lib/unitActionIcon';
import { spritesGeneration } from '@civ-clone/ui-assets/lib/getPreloadedImage';
import { currentOrderIcons } from '@civ-clone/ui-assets/lib/orderIcons';
import { TOptions, t } from 'i18next';
import { Tile, Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import { Element, s } from '@dom111/element';
import tooltip, {
  hideTooltipWithin,
} from '@civ-clone/ui-component-tooltip/Tooltip';
import button from '@civ-clone/ui-component-button/button';
import ScaledCanvases from '@civ-clone/ui-assets/lib/scaledCanvases';
import { keyName } from '@civ-clone/ui-client/lib/unitActionKeys';
import { performWithPrompts } from '@civ-clone/ui-hud/lib/unitActionPrompts';
import {
  unitButtonGroups,
  unitButtons,
  unitButtonsSignature,
} from '@civ-clone/ui-client/lib/unitCard';

// Every string here is set as text, not markup, so i18next's HTML escaping would show a name with `&` or `'` in it as
//  `&amp;` or `&#39;` (#704).
const text = (key: string, options: TOptions = {}): string =>
  t(key, { ...options, interpolation: { escapeValue: false } });

/**
 * The active unit's actions inside its card, under the new interface (#743, #735): picture buttons as the strip at the
 *  bottom left draws them (#348), grouped under an eyebrow each, with the action's name and key in the tooltip. The
 *  engine sends only what the unit can do, so a group with nothing in it isn't shown. A click asks for the action as
 *  the key would, through `act`, the active unit's controller (#543).
 */
export class UnitCardActions extends Element {
  #act: (unitId: string, unitAction: string, choice?: string) => void;
  #canvases = new ScaledCanvases((canvas) =>
    currentOrderIcons().canvasSize(canvas)
  );
  #draw: (canvas: HTMLCanvasElement, layers: IconLayer[]) => void;
  #signature = '';
  #unitId: string | null = null;

  constructor(
    container: HTMLElement,
    act: (unitId: string, unitAction: string, choice?: string) => void,
    draw: (canvas: HTMLCanvasElement, layers: IconLayer[]) => void = (
      canvas,
      layers
    ) => currentOrderIcons().draw(canvas, layers)
  ) {
    super(container);

    this.#act = act;
    this.#draw = draw;
  }

  /**
   * @param tile The unit's tile as the world holds it, for the city and the cargo on it.
   */
  build(unit: Unit | null, tile: Tile | null): void {
    const buttons = unitButtons(unit),
      actions = buttons.map(({ action }) => action),
      layers =
        unit === null
          ? []
          : buttons.map(({ action, name }) =>
              currentOrderIcons().layers(
                action,
                unit,
                tile,
                t(`Action.${name}.icon`, {
                  defaultValue: '',
                  ns: 'unit',
                })
              )
            ),
      // Rebuilt only when something it shows changed: this runs with every render.
      signature = JSON.stringify([
        unitButtonsSignature(unit, buttons),
        // The sprites the pictures are drawn from, which a game's plugins' art changes once it loads (#1926).
        spritesGeneration(),
        // And the marks drawn on them, which a game's UI package can register after a button is drawn.
        orderMarksGeneration(),
        layers.map((actionLayers) =>
          actionLayers.map((layer) =>
            layer.type === 'unit'
              ? [layer.type, layer.unit._, layer.fortified, layer.status]
              : layer
          )
        ),
      ]);

    if (signature === this.#signature) {
      return;
    }

    this.#signature = signature;

    // A keyboard player who has just pressed one keeps their place: the same action again, or the first.
    //  Not for another unit: its first action could be Disband, under a key about to be pressed again.
    const focused =
      document.activeElement instanceof HTMLElement &&
      this.element().contains(document.activeElement) &&
      unit?.id === this.#unitId
        ? document.activeElement.dataset.action ?? null
        : null;

    hideTooltipWithin(this.element());
    this.#canvases.clear();
    this.empty();

    this.#unitId = unit?.id ?? null;

    if (unit === null) {
      return;
    }

    unitButtonGroups.forEach((group) => {
      const listed = buttons
        .map((listing, index) => ({ ...listing, index }))
        .filter((listing) => listing.group === group);

      if (listed.length === 0) {
        return;
      }

      const row = s('<div class="ui-unit-card-buttons"></div>'),
        section = s(
          `<div class="ui-unit-card-group" data-group="${group}"><p class="ui-unit-card-eyebrow"></p></div>`,
          row
        );

      section.querySelector('.ui-unit-card-eyebrow')!.textContent = text(
        `UnitCard.group.${group}`
      );

      this.element().append(section);

      listed.forEach(
        ({ action, name, label, key: typed, forNeighbour, index }) => {
          const key = typed === null ? null : keyName(typed),
            actionButton = button('<canvas width="16" height="16"></canvas>', {
              variant: 'icon',
              hotkey: key,
              className: `ui-unit-card-action ${action._}`,
            });

          actionButton.setAttribute('aria-label', label);
          actionButton.dataset.action = action._;
          tooltip(actionButton, () => ({
            title: label,
            rows: key ? [[text('UnitCard.key'), key]] : [],
          }));

          // Through the same windows as the keys: pillaging a treaty partner's land asks first (#287). An order for a
          //  square beside the unit is asked for by name, and its windows are opened once its square is known
          //  (`orderNeighbour`).
          actionButton.addEventListener('click', () =>
            forNeighbour
              ? this.#act(unit.id, name)
              : performWithPrompts(unit, action, actions, (chosen) =>
                  this.#act(unit.id, chosen._, chosen.choice)
                )
          );

          row.append(actionButton);

          // Once it is on the page, so the picture can be drawn at the size it is shown at.
          this.#canvases.add(actionButton.querySelector('canvas')!, (canvas) =>
            this.#draw(canvas, layers[index]!)
          );
        }
      );
    });

    if (focused !== null) {
      (
        this.element().querySelector<HTMLElement>(
          `.ui-unit-card-action[data-action="${focused}"]`
        ) ?? this.element().querySelector<HTMLElement>('.ui-unit-card-action')
      )?.focus();
    }
  }
}

export default UnitCardActions;
