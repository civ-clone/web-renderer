// A civil war (base-civil-war), for a rule set that has one to tell of with its `notifications`: Civilization's (#125)
//  and Civilization II's (M2e) both do. Told to the civilization that split, which hears how many cities left, and
//  to everyone who has met it, who hear only that it split. Worded in the shared translations
//  (`packages/protocol/translations`).

import City from '@civ-clone/core-city/City';
import { NotificationContext, NotificationTable } from './NotificationContext';
import Notification from '@civ-clone/ui-protocol/Notification';
import Player from '@civ-clone/core-player/Player';

export const civilWarNotices: NotificationTable = [
  [
    'player:civil-war',
    (
      ctx: NotificationContext,
      loser: Player,
      rebels: Player,
      cities: City[]
    ) => {
      // The rebels go in the notice only once met: a player sent is sent with its civilization, named or not.
      const met = ctx.hasMet(rebels);

      if (ctx.view.owns(loser)) {
        return new Notification(
          met ? 'Player.civil-war-ours' : 'Player.civil-war-ours.unmet',
          met ? { rebels, count: cities.length } : { count: cities.length },
          true
        );
      }

      if (ctx.view.owns(rebels) || !ctx.hasMet(loser)) {
        return null;
      }

      return new Notification(
        met ? 'Player.civil-war' : 'Player.civil-war.unmet',
        met ? { loser, rebels } : { loser },
        true
      );
    },
  ],
];

export default civilWarNotices;
