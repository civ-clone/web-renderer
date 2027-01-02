// What Civilization IV's rules tell a person of that no other game's have. A civilization the person hasn't met isn't named.

import {
  Notification,
  NotificationContext,
  NotificationTable,
} from '@civ-clone/ui-worker-client/workerRules';
import City from '@civ-clone/core-city/City';
import FoundedReligion from '@civ-clone/core-religion/FoundedReligion';
import Player from '@civ-clone/core-player/Player';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

const nameOf = (founded: FoundedReligion): string =>
  typeNameOf(founded.religion());

export const notifications: NotificationTable = [
  [
    'player:anarchy-over',
    (ctx: NotificationContext, player: Player) =>
      ctx.view.owns(player)
        ? new Notification('Civ4.anarchy-over', {}, true)
        : null,
  ],
  [
    'religion:founded',
    (ctx: NotificationContext, founded: FoundedReligion) => {
      const founder = founded.founder(),
        religion = nameOf(founded);

      return ctx.view.owns(founder)
        ? new Notification('Civ4.religion-founded.ours', {
            city: founded.holyCity(),
            religion,
          })
        : ctx.hasMet(founder)
        ? new Notification(
            'Civ4.religion-founded.theirs',
            { player: founder, religion },
            true
          )
        : new Notification('Civ4.religion-founded.unmet', { religion }, true);
    },
  ],
  [
    'religion:spread',
    (ctx: NotificationContext, city: City, founded: FoundedReligion) =>
      ctx.view.owns(city.player()) &&
      // Whoever founded it has just been told that it's there.
      !(
        city === founded.holyCity() &&
        founded.turn() === defaultGame.turn.value()
      )
        ? new Notification(
            'Civ4.religion-spread',
            { city, religion: nameOf(founded) },
            true
          )
        : null,
  ],
  // Whoever changed theirs knows.
  [
    'player:religion-changed',
    (
      ctx: NotificationContext,
      player: Player,
      founded: FoundedReligion | null
    ) =>
      !ctx.view.owns(player) && ctx.hasMet(player)
        ? new Notification(
            `Civ4.religion-changed${founded === null ? '.none' : ''}`,
            {
              player,
              ...(founded === null ? {} : { religion: nameOf(founded) }),
            },
            true
          )
        : null,
  ],
];

export default notifications;
