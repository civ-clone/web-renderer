import { Element, s } from '@dom111/element';
import Action from './Actions/Action';
import AdjustTradeRates from './Actions/AdjustTradeRates';
import AnswerOffer from './Actions/AnswerOffer';
import ChooseGovernment from './Actions/ChooseGovernment';
import ChooseResearch from './Actions/ChooseResearch';
import CityBuild from './Actions/CityBuild';
import CivilDisorder from './Actions/CivilDisorder';
import EndTurn from './Actions/EndTurn';
import PicturedAction from './Actions/PicturedAction';
import Notice from './Actions/Notice';
import { Player, PlayerAction } from '@civ-clone/ui-protocol/types';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import Revolution from './Actions/Revolution';
import Spaceship from './Actions/Spaceship';
import Transport from '@civ-clone/ui-client/Transport';
import { getClosestAncestorMatching } from '@civ-clone/ui-widgets/lib/html';
import { cancelSpaceUp } from '@civ-clone/ui-widgets/lib/cancelSpaceUp';
import playerActions, {
  PlayerActionPlacement,
} from '@civ-clone/ui-client/lib/playerActions';
import { GameScope, Registry } from '@civ-clone/ui-platform/lib/registry';
import {
  PlayerActionBehaviour as PagePlayerActionBehaviour,
  PlayerActionContext,
  activatePlayerAction,
  playerActionBehaviours,
} from '@civ-clone/ui-client/lib/builtInActions';
import { PlayerActionBehaviour } from '@civ-clone/ui-client/lib/playerActionBehaviours';
import { hideTooltipWithin } from '@civ-clone/ui-component-tooltip/Tooltip';

declare global {
  interface GlobalEventHandlersEventMap {
    actioned: CustomEvent<Action>;
  }
}

export interface IActions {
  build(actions: PlayerAction[], player?: Player): void;
}

export type { PlayerActionContext };

/** Makes the `Action` that draws one of the player's actions. */
export type PlayerActionComponent = (
  playerAction: PlayerAction,
  context: PlayerActionContext
) => Action;

/**
 * What draws each of the player's actions, by its name (#166): read by `createAction`, so a new one is added by
 *  registering it, not by editing this file. Where each goes is the player-action registry's
 *  (`@civ-clone/ui-client/lib/playerActions`); `registerPlayerAction` adds them all through a game's scope. An action
 *  that's only data (`registerPlayerAction` in `@civ-clone/ui-client/lib/playerActionBehaviours`) has none here, and an
 *  orb from its picture and title.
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
    ['AdjustTradeRates', AdjustTradeRates],
    ['AnswerOffer', AnswerOffer],
    ['ChooseGovernment', ChooseGovernment],
    ['ChooseResearch', ChooseResearch],
    ['CityBuild', CityBuild],
    ['CivilDisorder', CivilDisorder],
    ['EndTurn', EndTurn],
    ['LaunchSpaceship', Spaceship],
    ['Notice', Notice],
    ['Revolution', Revolution],
  ] as [string, new (action: PlayerAction, transport: Transport) => Action][]
).forEach(([name, Component]) =>
  playerActionComponents.register(
    name,
    (action, { transport }) => new Component(action, transport)
  )
);

// The behaviours that are only their component's.
const doneByComponent = new WeakSet<PlayerActionBehaviour>();

// A plugin's action whose component does what pressing it does, as they all did before #2180: one is made for each
//  press, though it's drawn nowhere, so it can't keep anything from one press to the next.
const activateComponent = (
  component: PlayerActionComponent
): PlayerActionBehaviour => {
  const activate: PlayerActionBehaviour = (
    playerAction,
    { complete, ...context }
  ) => {
    // On this page it's the whole map an action is given.
    const action = draw(
      component,
      playerAction,
      context as PlayerActionContext
    );

    if (action === null) {
      return false;
    }

    action.element().addEventListener('actioned', complete);
    action.activate();
  };

  doneByComponent.add(activate);

  return activate;
};

/**
 * Adds one of the player's actions for a game (#166): where it goes and what it's called, what it does (`activate`),
 *  and what draws its orb. All go when the game is left. Refused, adding none, for a name any of the registries has
 *  already, or a part that isn't one. Without `activate`, the component is made each time it's activated, and its own
 *  `activate` called: for plugins from before #2180.
 */
export const registerPlayerAction = (
  scope: GameScope,
  name: string,
  {
    activate,
    component,
    ...placement
  }: PlayerActionPlacement & {
    activate?: PagePlayerActionBehaviour;
    component: PlayerActionComponent;
  }
): void => {
  if (
    playerActions.has(name) ||
    playerActionBehaviours.has(name) ||
    playerActionComponents.has(name)
  ) {
    throw new TypeError(`There is a player action '${name}' already.`);
  }

  const behaviour = activate ?? activateComponent(component);

  // All checked before any is added.
  playerActions.check(name, placement);
  playerActionBehaviours.check(name, behaviour);
  playerActionComponents.check(name, component);
  scope.register(playerActions, name, placement);
  scope.register(playerActionBehaviours, name, behaviour);
  scope.register(playerActionComponents, name, component);
};

// One that fails is logged and left out, so one action's failure leaves the rest of the panel standing.
const draw = (
  component: PlayerActionComponent,
  playerAction: PlayerAction,
  context: PlayerActionContext
): Action | null => {
  try {
    const action = component(playerAction, context);

    if (!(action instanceof Action)) {
      throw new TypeError(`${String(action)} is no action.`);
    }

    return action;
  } catch (error) {
    console.error(`The ${playerAction._} action couldn't be drawn:`, error);

    return null;
  }
};

/**
 * The `Action` that draws one of the player's actions as an orb, and activates it when it's pressed. Null for those
 *  handled elsewhere (the unit, the city screen), any not known, and any whose component fails.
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

  const behaviour = playerActionBehaviours.get(playerAction._),
    component: PlayerActionComponent | undefined =
      playerActionComponents.get(playerAction._) ??
      (behaviour &&
        ((action, { transport }) => new PicturedAction(action, transport)));

  if (component === undefined) {
    console.log('need to handle ' + playerAction._);

    return null;
  }

  const context = { portal, transport, player },
    action = draw(component, playerAction, context);

  // One whose component does it needs telling nothing: its own `activate` is what's pressed.
  if (behaviour !== undefined && !doneByComponent.has(behaviour)) {
    action?.onPressed(
      () =>
        void activatePlayerAction(playerAction, {
          ...context,
          complete: () => action.complete(),
        })
    );
  }

  return action;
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

    const { key } = event,
      children = Array.from(this.element().children) as HTMLElement[];

    // The keypad moves the active unit, diagonals and all, with an orb focused too (#2221). It's told from the arrows by
    //  its `code`: with Num Lock off its keys have the arrows' names, and Safari on a Mac gives the arrows the keypad's
    //  `location`. Its Enter is an Enter.
    if (event.code?.startsWith('Numpad') && key !== 'Enter') {
      return;
    }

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

      // What it opens takes the focus (the Revolution question's OK), before the key is let go (#2149).
      if (key === ' ' && action) {
        cancelSpaceUp(event);
      }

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
