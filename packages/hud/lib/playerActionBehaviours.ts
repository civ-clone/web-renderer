import {
  PlayerAction,
  PlayerGovernment,
  PlayerTradeRates,
  Spaceship,
} from '@civ-clone/ui-protocol/types';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import activate, {
  Completes,
  PlayerActionContext as ActionContext,
  playerActionBehaviours,
} from '@civ-clone/ui-client/lib/playerActionBehaviours';
import { chooseGovernment } from './playerActions/chooseGovernment';
import { chooseResearch } from './playerActions/chooseResearch';
import { cityBuild } from './playerActions/cityBuild';
import { civilDisorder } from './playerActions/civilDisorder';
import { confirmRevolution } from '../components/Actions/Revolution';
import endTurn from '@civ-clone/ui-client/lib/endTurn';
import { openNotice } from './playerActions/notice';
import { openSpaceshipWindow } from '../components/Actions/Spaceship';
import { openTradeRates } from '../components/Actions/AdjustTradeRates';

// What the built-in actions do (#2180), each opening its window, added to `playerActionBehaviours` in
//  `@civ-clone/ui-client/lib/playerActionBehaviours`, which says what one is. Whatever activates an action comes
//  through here, so that these are there.

/** What every action is given on this page: the whole map, where a plugin's is promised only its view. */
export type PlayerActionContext = Omit<ActionContext, 'portal'> & {
  portal: MapPortal;
};

export type PlayerActionBehaviourContext = PlayerActionContext & Completes;

/** What an action does on this page, given its whole map. */
export type PlayerActionBehaviour = (
  action: PlayerAction,
  context: PlayerActionBehaviourContext
) => void | false | Promise<void>;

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
).forEach(([name, does]) => playerActionBehaviours.register(name, does));

export { playerActionBehaviours };

/** `activatePlayerAction`, with the map the built-in ones need. */
export const activatePlayerAction: (
  action: PlayerAction,
  context: PlayerActionContext & Partial<Completes>
) => boolean = activate;

export default activatePlayerAction;
