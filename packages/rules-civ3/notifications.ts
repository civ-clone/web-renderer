import {
  Notification,
  NotificationContext,
  NotificationTable,
} from '@civ-clone/ui-worker-client/workerRules';
import City from '@civ-clone/core-city/City';
import Player from '@civ-clone/core-player/Player';
import Tile from '@civ-clone/core-world/Tile';
import { isRevolt } from '@civ-clone/civ3/unit/lib/revolt';

// What Civilization III's rules tell a person of that no other game's have: a golden age, a city that goes over to another
//  culture or resists its new owner, a war its people are weary of, and the barbarians' camps. A civilization the person
//  hasn't met isn't told of.
export const notifications: NotificationTable = [
  [
    'player:golden-age',
    (ctx: NotificationContext, player: Player) =>
      ctx.view.owns(player)
        ? new Notification('Civ3.golden-age', { player }, true)
        : ctx.hasMet(player)
        ? new Notification('Civ3.golden-age.theirs', { player })
        : null,
  ],
  [
    'player:government:war-weary',
    (ctx: NotificationContext, player: Player) =>
      ctx.view.owns(player)
        ? new Notification('Civ3.war-weary', {}, true)
        : null,
  ],
  [
    'city:resistance',
    (ctx: NotificationContext, city: City, count: number) =>
      ctx.view.owns(city.player())
        ? new Notification('Civ3.resistance', { city, count })
        : null,
  ],
  [
    'city:resistance-ended',
    (ctx: NotificationContext, city: City) =>
      ctx.view.owns(city.player())
        ? new Notification('Civ3.resistance-ended', { city })
        : null,
  ],
  [
    'city:captured',
    (
      ctx: NotificationContext,
      city: City,
      capturingPlayer: Player,
      originalPlayer: Player,
      cause?: unknown
    ) => {
      const [ours, wasOurs] = [
        ctx.view.owns(capturingPlayer),
        ctx.view.owns(originalPlayer),
      ];

      if (ours === wasOurs) {
        return null;
      }

      if (isRevolt(cause)) {
        // Rather than as a capture, which the city's news would tell the loser of.
        if (wasOurs) {
          ctx.cityNews.told(city);
        }

        return new Notification(
          ours ? 'Civ3.joined-us' : 'Civ3.left-us',
          { city, capturingPlayer, originalPlayer },
          true
        );
      }

      return ours
        ? new Notification('City.captured-by-us', {
            city,
            capturingPlayer,
            originalPlayer,
          })
        : null;
    },
  ],
  [
    'barbarians:camp-scattered',
    (ctx: NotificationContext, player: Player, tile: Tile, gold: number) =>
      ctx.view.owns(player)
        ? new Notification('Civ3.camp-scattered', { tile, gold })
        : null,
  ],
  ['barbarians:era-uprising', () => new Notification('Civ3.uprising', {})],
];

export default notifications;
