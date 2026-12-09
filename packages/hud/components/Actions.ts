import { Element, s } from '@dom111/element';
import Action from './Actions/Action';
import AdjustTradeRates from './Actions/AdjustTradeRates';
import ChooseGovernment from './Actions/ChooseGovernment';
import ChooseResearch from './Actions/ChooseResearch';
import CityBuild from './Actions/CityBuild';
import CivilDisorder from './Actions/CivilDisorder';
import EndTurn from './Actions/EndTurn';
import Notice from './Actions/Notice';
import { Player, PlayerAction } from '@civ-clone/ui-protocol/types';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import Revolution from './Actions/Revolution';
import Spaceship from './Actions/Spaceship';
import Transport from '@civ-clone/ui-client/Transport';
import { getClosestAncestorMatching } from '@civ-clone/ui-widgets/lib/html';
import playerActions, {
  PlayerActionPlacement,
} from '@civ-clone/ui-client/lib/playerActions';
import { GameScope, Registry } from '@civ-clone/ui-platform/lib/registry';
import { hideTooltipWithin } from '@civ-clone/ui-component-tooltip/Tooltip';
import { mappedKeyFromEvent } from '@civ-clone/ui-platform/lib/mappedKey';

declare global {
  interface GlobalEventHandlersEventMap {
    actioned: CustomEvent<Action>;
  }
}

export interface IActions {
  build(actions: PlayerAction[], player?: Player): void;
}

/** What every action's component is made with: the map, the transport to the worker, and the player, if known. */
export type PlayerActionContext = {
  portal: MapPortal;
  transport: Transport;
  player?: Player;
};

/** Makes the `Action` that draws one of the player's actions and does what pressing it does. */
export type PlayerActionComponent = (
  playerAction: PlayerAction,
  context: PlayerActionContext
) => Action;

/**
 * What draws each of the player's actions, by its name (#166): read by `createAction`, so a new one is added by
 *  registering it, not by editing this file. Where each goes is the player-action registry's
 *  (`@civ-clone/ui-client/lib/playerActions`); `registerPlayerAction` adds both through a game's scope.
 */
export const playerActionComponents = new Registry<PlayerActionComponent>(
  'player action component',
  (component, name): void => {
    if (typeof component !== 'function') {
      throw new TypeError(`${name}'s component must be a function.`);
    }
  }
);

(
  [
    [
      'AdjustTradeRates',
      (action, { transport }) => new AdjustTradeRates(action, transport),
    ],
    [
      'ChooseGovernment',
      (action, { transport }) => new ChooseGovernment(action, transport),
    ],
    [
      'ChooseResearch',
      (action, { transport, player }) =>
        new ChooseResearch(action, transport, player),
    ],
    [
      'CityBuild',
      (action, { portal, transport }) =>
        new CityBuild(action, portal, transport),
    ],
    [
      'CivilDisorder',
      (action, { portal, transport }) =>
        new CivilDisorder(action, portal, transport),
    ],
    ['EndTurn', (action, { transport }) => new EndTurn(action, transport)],
    [
      'Notice',
      (action, { portal, transport }) => new Notice(action, portal, transport),
    ],
    [
      'LaunchSpaceship',
      (action, { transport }) => new Spaceship(action, transport),
    ],
    [
      'Revolution',
      (action, { transport }) => new Revolution(action, transport),
    ],
  ] as [string, PlayerActionComponent][]
).forEach(([name, component]) =>
  playerActionComponents.register(name, component)
);

/**
 * Adds one of the player's actions for a game (#166): where it goes, and what draws it. Both go when the game is left.
 *  Refused, adding neither, for a name either registry has already, or a placement or component that isn't one.
 */
export const registerPlayerAction = (
  scope: GameScope,
  name: string,
  {
    component,
    ...placement
  }: PlayerActionPlacement & { component: PlayerActionComponent }
): void => {
  if (playerActions.has(name) || playerActionComponents.has(name)) {
    throw new TypeError(`There is a player action '${name}' already.`);
  }

  // Both checked before either is added.
  playerActions.check(name, placement);
  playerActionComponents.check(name, component);
  scope.register(playerActions, name, placement);
  scope.register(playerActionComponents, name, component);
};

/**
 * The `Action` for one of the player's actions, which draws its orb and does what pressing it does: shared by the orbs
 *  and the Next Turn button (#702). Null for those handled elsewhere (the unit, the city screen) and any not known. A
 *  component that fails is logged and left out, so one action's failure leaves the rest of the panel standing.
 */
export const createAction = (
  playerAction: PlayerAction,
  portal: MapPortal,
  transport: Transport,
  player?: Player
): Action | null => {
  if (playerActions.get(playerAction._)?.panel === 'elsewhere') {
    return null;
  }

  const component = playerActionComponents.get(playerAction._);

  if (component === undefined) {
    console.log('need to handle ' + playerAction._);

    return null;
  }

  try {
    const action = component(playerAction, { portal, transport, player });

    if (!(action instanceof Action)) {
      throw new TypeError(`${String(action)} is no action.`);
    }

    return action;
  } catch (error) {
    console.error(`The ${playerAction._} action couldn't be drawn:`, error);

    return null;
  }
};

export class Actions extends Element implements IActions {
  #actions = new Map<Node, Action>();
  #portal: MapPortal;
  #transport: Transport;

  #actionedHandler = (event: CustomEvent<Action>) => event.detail.remove();
  #clickHandler = (event: MouseEvent) => {
    // The page's `Element`, not `@dom111/element`'s, which this file imports as `Element` too: no click is one of those,
    //  so the orbs answered no click or tap at all. Any element, as the target can be a glyph's `<svg>` (#741).
    const target = getClosestAncestorMatching(
      event.target instanceof globalThis.Element ? event.target : null,
      '.action'
    );

    if (!target) {
      return;
    }

    const actionElement = this.#actions.get(target) ?? null;

    if (!actionElement) {
      return;
    }

    actionElement.activate();
  };
  #keyDownHandler = (event: KeyboardEvent) => {
    const currentChild = document.activeElement;

    if (!this.element().contains(currentChild)) {
      return;
    }

    const key = mappedKeyFromEvent(event),
      children = Array.from(this.element().children) as HTMLElement[];

    if (
      ![
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        ' ',
        'Enter',
      ].includes(key) ||
      children.length === 0
    ) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    if ([' ', 'Enter'].includes(key)) {
      const actionElement = currentChild
          ? getClosestAncestorMatching(currentChild ?? null, '.action')
          : null,
        action = actionElement && this.#actions.get(actionElement);

      action?.activate();

      return;
    }

    let currentAction =
      currentChild === this.element()
        ? ['ArrowLeft', 'ArrowUp'].includes(key)
          ? (currentChild.firstElementChild as HTMLElement)
          : (currentChild.lastElementChild as HTMLElement)
        : (currentChild as HTMLElement);

    while (currentAction.parentElement !== this.element()) {
      currentAction = currentAction.parentElement as HTMLElement;
    }

    const currentIndex = children.indexOf(currentAction);

    if (['ArrowUp', 'ArrowLeft'].includes(key)) {
      if (currentIndex > 0) {
        children[currentIndex - 1]!.querySelector('button')?.focus();

        return;
      }

      children.pop()!.querySelector('button')!.focus();

      return;
    }

    if (['ArrowDown', 'ArrowRight'].includes(key)) {
      if (currentIndex < children.length - 1) {
        children[currentIndex + 1]!.querySelector('button')!.focus();

        return;
      }

      children.shift()!.querySelector('button')!.focus();

      return;
    }
  };

  constructor(
    container: HTMLElement = s('<div class="actions"></div>'),
    portal: MapPortal,
    transport: Transport
  ) {
    super(container);

    this.#portal = portal;
    this.#transport = transport;

    this.bindEvents();
  }

  protected bindEvents(): void {
    this.on('actioned', this.#actionedHandler);

    this.on('keydown', this.#keyDownHandler, true);

    this.on('click', this.#clickHandler);
  }

  build(actions: PlayerAction[], player?: Player): void {
    this.unbindEvents();

    // An action's tooltip goes with it (#703).
    hideTooltipWithin(this.element());

    this.empty();

    // `empty()` only detaches the DOM nodes; without clearing, this registry
    // retains every `Action` (and its `PlayerAction` slice of the data graph)
    // ever built, growing on each rebuild for the lifetime of the page.
    this.#actions.clear();

    actions.forEach((playerAction) => {
      const action = createAction(
        playerAction,
        this.#portal,
        this.#transport,
        player
      );

      if (action === null) {
        return;
      }

      this.append(action);
      this.#actions.set(action.element(), action);
    });

    this.bindEvents();
  }

  protected unbindEvents(): void {
    this.off('actioned', this.#actionedHandler);

    this.off('keydown', this.#keyDownHandler, true);

    this.off('click', this.#clickHandler);
  }
}

export default Actions;
