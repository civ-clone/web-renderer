import { GameScope, Registry } from '@civ-clone/ui-platform/lib/registry';
import { Player, PlayerAction } from '@civ-clone/ui-protocol/types';
import playerActions, { PlayerActionPlacement } from './playerActions';
import Transport from '../Transport';

// What each of the player's actions does when it's activated (#2180), however the player is offered it: the orbs, the
//  Next Turn button and the notification rows all activate it here, and draw nothing to do so. What it's called and
//  where it goes is `playerActions`. The built-in ones, which open the interface's windows, are added by
//  `@civ-clone/ui-hud/lib/playerActionBehaviours`.

/** What an action is given: the view of the map, the transport to the worker, and the player, if known. */
export type PlayerActionContext = {
  portal: {
    isVisible(x: number, y: number, margin?: number): boolean;
    setCenter(x: number, y: number): void;
  };
  transport: Transport;
  player?: Player;
};

/** `complete` is to be called once the player has answered, so that whatever offered the action takes it away at once,
 *  rather than offer it again until the game's next update. Not where it's left for later, nor where it goes on being
 *  offered. */
export type Completes = { complete: () => void };

/**
 * Does what one of the player's actions does, usually opening its window. `false` where it couldn't be made out at
 *  all, so that it isn't offered again this turn.
 */
export type PlayerActionBehaviour = {
  // A method's type, so that a built-in one, which asks for the whole of the page's map, is one of these too. The
  //  compiler can't hold a caller to that: this page's is `activatePlayerAction` in
  //  `@civ-clone/ui-hud/lib/playerActionBehaviours`, which asks for the map, and an interface that has other built-in
  //  ones registers its own.
  does(
    action: PlayerAction,
    context: PlayerActionContext & Completes
  ): void | false | Promise<void>;
}['does'];

/** What each of the player's actions does, by its name. A plugin adds its own with `registerPlayerAction`. */
export const playerActionBehaviours = new Registry<PlayerActionBehaviour>(
  'player action behaviour',
  (activate, name): void => {
    if (typeof activate !== 'function') {
      throw new TypeError(`What ${name} does must be a function.`);
    }
  }
);

/**
 * Adds one of the player's actions for a game (#166): where it goes, what it's called and its picture, and what it does
 *  (`activate`). All go when the game is left. Refused, adding none, for a name there is already, or a part that isn't
 *  one. One with an orb of its own is `registerPlayerAction`'s in `@civ-clone/ui-hud/components/Actions`.
 */
export const registerPlayerAction = (
  scope: GameScope,
  name: string,
  {
    activate,
    ...placement
  }: PlayerActionPlacement & { activate: PlayerActionBehaviour }
): void => {
  // All checked before any is added.
  playerActions.check(name, placement);
  playerActionBehaviours.check(name, activate);
  scope.register(playerActions, name, placement);
  scope.register(playerActionBehaviours, name, activate);
};

/**
 * Activates one of the player's actions. `false` where there's nothing to activate, which is logged unless it's handled
 *  elsewhere (the unit, the city screen). One that fails as it begins throws, as nothing has been opened and it can be
 *  tried again; one that fails later, having asked the worker something first, is logged.
 */
export const activatePlayerAction = (
  action: PlayerAction,
  {
    complete = (): void => {},
    ...context
  }: PlayerActionContext & Partial<Completes>
): boolean => {
  if (playerActions.get(action._)?.panel === 'elsewhere') {
    return false;
  }

  const activate = playerActionBehaviours.get(action._);

  if (activate === undefined) {
    console.log('need to handle ' + action._);

    return false;
  }

  const result = activate(action, { ...context, complete });

  if (result instanceof Promise) {
    result.catch((error) =>
      console.error(`The ${action._} action failed:`, error)
    );
  }

  return result !== false;
};

export default activatePlayerAction;
