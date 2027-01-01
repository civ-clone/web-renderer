// What the notification handlers read (#449): the player they are for, and the little of the game a notice depends
//  on, so that each handler can be checked with plain data.

import { ClientContext } from '../ClientContext';
import { CityNewsCollector } from '../cityNews';
import Notification from '@civ-clone/ui-protocol/Notification';

export type NotificationContext = Pick<
  ClientContext,
  | 'player'
  // Which players are our own, whose events are told as ours.
  | 'view'
  // Whether nobody here plays them: the end of one of them is news, and not the game's end.
  | 'watching'
  // Whether we have met a player, which says whether a notice may name them (#59).
  | 'hasMet'
  // Whether we have an embassy with a player, which says whether news from inside their civilization reaches us
  //  (#1840).
  | 'hasEmbassy'
  // Whether we have seen a square, which says whether a rival's wonder is told with its city (#43).
  | 'hasSeen'
  // The units on a square: a goody hut is told to the player whose unit found it.
  | 'unitsOn'
  // A player's government.
  | 'government'
  // Whether a government is the one between two others, as a revolution lasts.
  | 'isInterim'
  // Whether a player came into the game this turn, whose government is no change of it.
  | 'isNewcomer'
  // Whether a player's new government can be chosen now, which says how its collapse is told (#1018).
  | 'governmentChoiceDue'
  // The turn, which says whether a waiting build was already waiting the turn before (#970).
  | 'turn'
> & {
  // Whether a city was abandoned in the engine call under way, whose Settlers aren't told as a build complete (#969);
  //  and a defender lost, told once that call is over, with the city that shrank for it (#2288).
  cityNews: Pick<
    CityNewsCollector,
    'abandoned' | 'lostDefender' | 'shrankFor' | 'told' | 'toldGone'
  >;
};

// An engine event's arguments as the notice it is told as, or `null` for none. A build complete can be two: the
//  completion, and what the queue dropped on its way to the next item (#774).
export type NotificationHandler = (
  ctx: NotificationContext,
  ...args: any[]
) => Notification | Notification[] | null;

export type NotificationTable = [string, NotificationHandler][];
