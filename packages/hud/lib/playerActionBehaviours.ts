import {
  Player,
  PlayerAction,
  PlayerGovernment,
  PlayerTradeRates,
  Spaceship,
} from '@civ-clone/ui-protocol/types';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import Transport from '@civ-clone/ui-client/Transport';
import { chooseGovernment } from './playerActions/chooseGovernment';
import { chooseResearch } from './playerActions/chooseResearch';
import { cityBuild } from './playerActions/cityBuild';
import { civilDisorder } from './playerActions/civilDisorder';
import { confirmRevolution } from '../components/Actions/Revolution';
import endTurn from '@civ-clone/ui-client/lib/endTurn';
import { openNotice } from './playerActions/notice';
import { openSpaceshipWindow } from '../components/Actions/Spaceship';
import { openTradeRates } from '../components/Actions/AdjustTradeRates';
import playerActions from '@civ-clone/ui-client/lib/playerActions';

// What each of the player's actions does when it's activated (#2180), however the player is offered it: the orbs, the
//  Next Turn button and the notification rows all activate it here, and draw nothing to do so. What it's called and
//  where it goes is `@civ-clone/ui-client/lib/playerActions`.

/** What every action is given: the map, the transport to the worker, and the player, if known. */
export type PlayerActionContext = {
  portal: MapPortal;
  transport: Transport;
  player?: Player;
};

export type PlayerActionBehaviourContext = PlayerActionContext & {
  /**
   * To be called once the player has answered, so that whatever offered the action takes it away at once, rather than
   *  offer it again until the game's next update. Not where it's left for later, nor where it goes on being offered.
   */
  complete: () => void;
};

/**
 * Does what one of the player's actions does, usually opening its window. `false` where it couldn't be made out at
 *  all, so that it isn't offered again this turn.
 */
export type PlayerActionBehaviour = (
  action: PlayerAction,
  context: PlayerActionBehaviourContext
) => void | false | Promise<void>;

/**
 * What each of the player's actions does, by its name. A plugin adds its own with `registerPlayerAction`
 *  (`@civ-clone/ui-hud/components/Actions`).
 */
export const playerActionBehaviours = new Registry<PlayerActionBehaviour>(
  'player action behaviour',
  (activate, name): void => {
    if (typeof activate !== 'function') {
      throw new TypeError(`What ${name} does must be a function.`);
    }
  }
);

(
  [
    [
      'AdjustTradeRates',
      ({ value }, { transport }) =>
        void openTradeRates(value as PlayerTradeRates, transport),
    ],
    ['ChooseGovernment', chooseGovernment],
    ['ChooseResearch', chooseResearch],
    ['CityBuild', cityBuild],
    ['CivilDisorder', civilDisorder],
    ['EndTurn', (action, { transport }) => endTurn(transport)],
    [
      'LaunchSpaceship',
      ({ value }, { transport }) =>
        void openSpaceshipWindow(value as Spaceship, transport, true),
    ],
    ['Notice', openNotice],
    [
      'Revolution',
      ({ value }, { transport, complete }) =>
        void confirmRevolution(value as PlayerGovernment, transport, complete),
    ],
  ] as [string, PlayerActionBehaviour][]
).forEach(([name, activate]) =>
  playerActionBehaviours.register(name, activate)
);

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
  }: PlayerActionContext & { complete?: () => void }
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
