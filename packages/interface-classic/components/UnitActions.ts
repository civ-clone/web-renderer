import {
  IconLayer,
  orderMarksGeneration,
} from '@civ-clone/ui-assets/lib/unitActionIcon';
import { spritesGeneration } from '@civ-clone/ui-assets/lib/getPreloadedImage';
import { currentOrderIcons } from '@civ-clone/ui-assets/lib/orderIcons';
import { Tile, Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import { Element, s } from '@dom111/element';
import ScaledCanvases from '@civ-clone/ui-assets/lib/scaledCanvases';
import { performWithPrompts } from '@civ-clone/ui-client/lib/unitActionPrompts';
import { t } from 'i18next';
import {
  unitButtons,
  unitButtonsSignature,
} from '@civ-clone/ui-client/lib/unitCard';

const keyName = (key: string): string => (key === ' ' ? 'Space' : key);

// The active unit's own-tile actions as picture buttons (#348), for finding what Explore, Automate and the Workers'
//  actions do without knowing the keys. A click asks for the action as the key would, through `act`: the active unit's
//  controller, which sends it and keeps the keys typed after it until it is answered (#543).
export class UnitActions extends Element {
  #act: (unitId: string, unitAction: string, choice?: string) => void;
  #canvases = new ScaledCanvases((canvas) =>
    currentOrderIcons().canvasSize(canvas)
  );
  #draw: (canvas: HTMLCanvasElement, layers: IconLayer[]) => void;
  #signature = '';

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

    this.#canvases.clear();
    this.empty();

    if (unit === null) {
      return;
    }

    buttons.forEach(({ action, name, label, key, asksWhere }, index) => {
      const button = s<HTMLButtonElement>(
          `<button type="button" class="btn-bare unit-action ${action._}"><canvas width="16" height="16"></canvas></button>`
        ),
        title = key ? `${label} (${keyName(key)})` : label;

      button.title = title;
      button.setAttribute('aria-label', title);

      // Through the same windows as the keys: pillaging a treaty partner's land asks first (#287). An order for a tile
      //  still to be chosen is asked for by name, and its windows are opened once its tile is known (`orderNeighbour`,
      //  `chooseTarget`).
      button.addEventListener('click', () =>
        asksWhere
          ? this.#act(unit.id, name)
          : performWithPrompts(unit, action, actions, (chosen) =>
              this.#act(unit.id, chosen._, chosen.choice)
            )
      );

      this.element().append(button);

      // Once it is on the page, so the picture can be drawn at the size it is shown at.
      this.#canvases.add(button.querySelector('canvas')!, (canvas) =>
        this.#draw(canvas, layers[index]!)
      );
    });
  }
}

export default UnitActions;
