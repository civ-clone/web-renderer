// Global warming (base-global-warming), for a rule set that has it to tell of with its `notifications`: Civilization's
//  (#365) and Civilization II's (M2e) both do. News for every civilization. A warming says how many of the squares we
//  know have changed, not how many there are. The words are shared too (`translations/base-global-warming`).

import { NotificationContext, NotificationTable } from './NotificationContext';
import Notification from '@civ-clone/ui-protocol/Notification';
import Tile from '@civ-clone/core-world/Tile';

export const globalWarmingNotices: NotificationTable = [
  [
    'world:global-warming-warning',
    () => new Notification('World.global-warming-warning', {}, true),
  ],
  [
    'world:global-warming',
    (ctx: NotificationContext, warmings: number, changed: Tile[]) => {
      const seen = changed.filter((tile: Tile) => ctx.hasSeen(tile)).length;

      return new Notification(
        seen === 0 ? 'World.global-warming.unseen' : 'World.global-warming',
        { count: seen },
        true
      );
    },
  ],
];

export default globalWarmingNotices;
