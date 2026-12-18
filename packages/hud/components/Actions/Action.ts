import {
  City,
  CityBuild,
  PlayerAction,
  PlayerGovernment,
  PlayerResearch,
  PlayerTradeRates,
  Spaceship,
  Unit,
} from '@civ-clone/ui-protocol/types';
import { Element, s } from '@dom111/element';
import Transport from '@civ-clone/ui-client/Transport';
import tooltip, {
  hideTooltipWithin,
} from '@civ-clone/ui-component-tooltip/Tooltip';

declare global {
  interface GlobalEventHandlersEventMap {
    actioned: CustomEvent<Action>;
  }
}

export interface IAction {
  activate(): void;
  build(): void;
  complete(): void;
  element(): HTMLElement;
  value():
    | City
    | CityBuild
    | PlayerResearch
    | Unit
    | PlayerGovernment
    | PlayerTradeRates
    | Spaceship;
}

// A key as a tooltip shows it, where `aria-keyshortcuts` names it otherwise.
const keyLabels: { [key: string]: string } = {
  Plus: '+',
};

export class Action extends Element implements IAction {
  #action: PlayerAction;
  #pressed: () => void = (): void => {};
  #transport: Transport;

  constructor(action: PlayerAction, transport: Transport) {
    super(s('<div class="action"></div>'));

    this.#action = action;
    this.#transport = transport;

    // The keys its button uses are kept from the game: Tab would go back to the first orb each time (`firstAction`),
    //  Space is the active unit's order, and Enter presses the orb. The panel takes the last two first, and the arrows,
    //  which move between the orbs: they're stopped here for an orb the panel doesn't answer for. The game hears the
    //  rest, as anywhere else (#2200).
    this.on('keydown', (event) => {
      if (['Tab', 'Enter', ' '].includes(event.key)) {
        event.stopPropagation();
      }
    });

    this.build();
  }

  /**
   * What pressing it does: what the action itself does (`activatePlayerAction`), which the panel gives it
   *  (`onPressed`). A plugin's that was registered with no `activate` of its own does it here instead.
   */
  activate(): void {
    this.#pressed();
  }

  onPressed(pressed: () => void): void {
    this.#pressed = pressed;
  }

  // The buttons an action adds, some once an icon has loaded, have the interface's tooltip rather than the browser's
  //  (#703): it shows on keyboard focus too. Their title names them for a screen reader, as their icon can't, and their
  //  key, if they have one, follows it.
  override append(...nodes: (Node | Element)[]): void {
    super.append(...nodes);

    nodes.forEach((node) => {
      const element = node instanceof Element ? node.element() : node;

      if (!(element instanceof HTMLElement)) {
        return;
      }

      (element.matches('button[title]')
        ? [element]
        : Array.from(element.querySelectorAll<HTMLElement>('button[title]'))
      ).forEach((button) => {
        const name = button.title,
          key = button.getAttribute('aria-keyshortcuts'),
          title = key ? `${name} (${keyLabels[key] ?? key})` : name;

        button.setAttribute('aria-label', name);
        tooltip(button, () => ({ title, rows: [] }));
      });
    });
  }

  build(): void {}

  // Its tooltip with it: a removed button fires no `mouseleave` or `blur`, which would otherwise close it.
  override remove(): void {
    hideTooltipWithin(this.element());

    super.remove();
  }

  complete(): void {
    this.emit(
      new CustomEvent('actioned', {
        bubbles: true,
        detail: this,
      })
    );
  }

  transport(): Transport {
    return this.#transport;
  }

  value():
    | City
    | CityBuild
    | PlayerResearch
    | Unit
    | PlayerGovernment
    | PlayerTradeRates
    | Spaceship {
    return this.#action.value;
  }
}

export default Action;
