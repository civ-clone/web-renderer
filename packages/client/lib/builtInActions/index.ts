import {
  PlayerAction,
  PlayerGovernment,
  PlayerTradeRates,
  Spaceship,
} from '@civ-clone/ui-protocol/types';
import GameMap from '../GameMap';
import activate, {
  Completes,
  PlayerActionContext as ActionContext,
  playerActionBehaviours,
} from '../playerActionBehaviours';
import { chooseGovernment } from './chooseGovernment';
import { chooseResearch } from './chooseResearch';
import { cityBuild } from './cityBuild';
import { civilDisorder } from './civilDisorder';
import { confirmRevolution } from './revolution';
import { PutOffer } from '../offerText';
import { answerOffer } from '../offers';
import endTurn from '../endTurn';
import { openNotice } from './notice';
import { openSpaceship } from '../spaceship';
import { openTradeRates } from '../tradeRates';

// What the built-in actions do (#2180), each opening its window, added to `playerActionBehaviours` in
//  `@civ-clone/ui-client/lib/playerActionBehaviours`, which says what one is. Whatever activates an action comes
//  through here, so that these are there.

/** What every action is given on this page: the whole map, where a plugin's is promised only its view. */
export type PlayerActionContext = Omit<ActionContext, 'portal'> & {
  portal: GameMap;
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
    [
      'AnswerOffer',
      ({ value }, { transport, complete }) =>
        answerOffer(value as unknown as PutOffer, transport, complete),
    ],
    ['EndTurn', (action, { transport }) => endTurn(transport)],
    [
      'LaunchSpaceship',
      ({ value }, { transport }) =>
        void openSpaceship(value as Spaceship, transport, true),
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
