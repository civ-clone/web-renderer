// What Civilization IV's rules tell a person of that no other game's have. A civilization the person hasn't met isn't named.

import {
  Notification,
  NotificationContext,
  NotificationTable,
} from '@civ-clone/ui-worker-client/workerRules';
import {
  capturedUnits,
  unpaidUnit,
  withdrawnUnits,
} from '@civ-clone/ui-worker-client/Client/notifications/units';
import {
  noteNuclearAttackStopped,
  nuclearAttackStopped,
} from '@civ-clone/ui-worker-client/Client/notifications/unit';
import Advance from '@civ-clone/core-science/Advance';
import CityImprovement from '@civ-clone/core-city-improvement/CityImprovement';
import City from '@civ-clone/core-city/City';
import FoundedReligion from '@civ-clone/core-religion/FoundedReligion';
import { GreatGeneral } from '@civ-clone/civ4/unit/Units';
import Motion from '@civ-clone/base-council/Motion';
import { Outcome } from '@civ-clone/civ4/councils/lib/sessions';
import Player from '@civ-clone/core-player/Player';
import Project from '@civ-clone/civ4/projects/Project';
import Tile from '@civ-clone/core-world/Tile';
import { holderOf } from '@civ-clone/core-territory/TileOwner';
import Unit from '@civ-clone/core-unit/Unit';
import Wonder from '@civ-clone/core-wonder/Wonder';
import { voteCalled } from '@civ-clone/civ4/councils/lib/inForce';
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
  // A nuclear weapon, and who used it if we've met them.
  [
    'unit:nuclear-detonation',
    (ctx: NotificationContext, unit: Unit) =>
      ctx.view.owns(unit.player()) || nuclearAttackStopped(unit)
        ? null
        : ctx.hasMet(unit.player())
        ? new Notification('Unit.nuclear-attack', { player: unit.player() })
        : new Notification('Unit.nuclear-attack.unmet', {}),
  ],
  [
    'unit:nuclear-stopped',
    (ctx: NotificationContext, unit: Unit) => {
      noteNuclearAttackStopped(unit);

      return ctx.view.owns(unit.player())
        ? new Notification('Unit.nuclear-stopped.sdi.ours', { unit })
        : ctx.hasMet(unit.player())
        ? new Notification('Unit.nuclear-stopped.sdi', {
            player: unit.player(),
          })
        : new Notification('Unit.nuclear-stopped.sdi.unmet', {});
    },
  ],
  // A little at a time here, and as often as every turn, so it's only for those whose land it is.
  [
    'world:global-warming',
    (ctx: NotificationContext, _warmings: number, changed: Tile[]) => {
      const ours = changed.filter((tile) => {
        const holder = holderOf(tile);

        return holder !== null && ctx.view.owns(holder);
      }).length;

      return ours > 0
        ? new Notification('World.global-warming.ours', { count: ours }, true)
        : null;
    },
  ],
  // It's nobody's doing here, where other games have one for a city in disorder.
  [
    'city:nuclear-meltdown',
    (ctx: NotificationContext, city: City) =>
      ctx.view.owns(city.player())
        ? new Notification('City.nuclear-meltdown.accident', { city })
        : null,
  ],
  // Whoever finished it is told as of anything a city finishes.
  [
    'project:completed',
    (ctx: NotificationContext, project: Project, city: City) => {
      const player = project.player(),
        name = typeNameOf(project.constructor as typeof Project);

      return ctx.view.owns(player)
        ? null
        : ctx.hasMet(player)
        ? // Where, only if it's a city we've seen.
          ctx.hasSeen(city.tile())
          ? new Notification(
              'Civ4.project-completed',
              { player, city, project: name },
              true
            )
          : new Notification(
              'Civ4.project-completed.unseen',
              { player, project: name },
              true
            )
        : new Notification(
            'Civ4.project-completed.unmet',
            { project: name },
            true
          );
    },
  ],
  // What a council a person sits in has made of a motion. They've met everybody who sits there.
  [
    'council:decided',
    (
      ctx: NotificationContext,
      motion: Motion,
      { defiedBy, needed, passed, votes, winner }: Outcome,
      members: Player[]
    ) => {
      if (!members.some((member) => ctx.view.owns(member))) {
        return null;
      }

      const entry = voteCalled(motion.kind()),
        gained = votes.reduce(
          (total, { choice, votes: count }) =>
            total +
            (choice ===
            (entry.secretaryGeneral || entry.victory ? winner : 'yes')
              ? count
              : 0),
          0
        ),
        told = {
          council: motion.council(),
          count: gained,
          motion,
          needed,
        };

      if (entry.secretaryGeneral || entry.victory) {
        const election = `Civ4.council.${entry.victory ? 'leader' : 'head'}`;

        // Nobody has stood, or nobody has voted for anybody.
        return winner === null
          ? new Notification(`${election}.nobody`, told)
          : new Notification(
              `${election}.${passed ? 'chosen' : 'short'}${
                ctx.view.owns(winner) ? '.ours' : ''
              }`,
              { ...told, player: winner }
            );
      }

      const ours = defiedBy.some((player) => ctx.view.owns(player));

      return new Notification(
        `Civ4.council.${
          passed
            ? 'carried'
            : defiedBy.length === 0
            ? 'lost'
            : ours
            ? 'defied.ours'
            : 'defied'
        }`,
        {
          ...told,
          // All of them, where it's more than the one.
          ...(defiedBy.length > 0 ? { by: defiedBy } : {}),
        }
      );
    },
  ],
  [
    'council:cancelled',
    (ctx: NotificationContext, motion: Motion, members: Player[]) =>
      !members.some((member) => ctx.view.owns(member))
        ? null
        : // Having never met whom it's about is a reason for it to be called off.
        [
            motion.player(),
            motion.other(),
            motion.city()?.player() ?? null,
          ].every(
            (player) =>
              player === null || ctx.view.owns(player) || ctx.hasMet(player)
          )
        ? new Notification(
            'Civ4.council.cancelled',
            { council: motion.council(), motion },
            true
          )
        : new Notification(
            'Civ4.council.cancelled.unmet',
            { council: motion.council() },
            true
          ),
  ],
  // News to everybody: there are only so many turns left to stop it in.
  [
    'player:spaceship:launched',
    (ctx: NotificationContext, player: Player, year: number, count: number) =>
      ctx.view.owns(player)
        ? new Notification('Civ4.spaceship-launched.ours', { count, year })
        : ctx.hasMet(player)
        ? new Notification('Civ4.spaceship-launched', { player, count, year })
        : new Notification('Civ4.spaceship-launched.unmet', { count, year }),
  ],
  // Those who have met its owner are told as in any game. The others have been told that it's on its way.
  [
    'player:spaceship:lost',
    (ctx: NotificationContext, player: Player, launched: boolean) =>
      launched && !ctx.view.owns(player) && !ctx.hasMet(player)
        ? new Notification('Civ4.spaceship-lost.unmet', {})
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
  ['unit:unpaid', unpaidUnit],
  ['units:captured', capturedUnits],
  ['units:withdrawn', withdrawnUnits],
  [
    'unit:pillaged-gold',
    (ctx: NotificationContext, unit: Unit, _tile: Tile, gold: number) =>
      ctx.view.owns(unit.player())
        ? new Notification('Civ4.pillaged', { unit, gold }, true)
        : null,
  ],
  [
    'city:culture-grown',
    (ctx: NotificationContext, city: City) =>
      ctx.view.owns(city.player())
        ? new Notification('Civ4.culture-grown', { city }, true)
        : null,
  ],
  [
    'city:unrest',
    (ctx: NotificationContext, city: City, admired: Player) =>
      ctx.view.owns(city.player())
        ? ctx.hasMet(admired)
          ? new Notification('Civ4.unrest', { city, player: admired })
          : new Notification('Civ4.unrest.unmet', { city })
        : // Nor is anybody told of a city they can't have heard of.
        ctx.view.owns(admired) && ctx.hasMet(city.player())
        ? new Notification(
            'Civ4.unrest.theirs',
            { city, player: city.player() },
            true
          )
        : null,
  ],
  // Whoever it's preached to is told of it as it spreads.
  [
    'religion:mission',
    (
      ctx: NotificationContext,
      unit: Unit,
      city: City,
      religion: FoundedReligion,
      succeeds: boolean
    ) =>
      !ctx.view.owns(unit.player()) ||
      (succeeds && ctx.view.owns(city.player()))
        ? null
        : new Notification(
            `Civ4.mission.${succeeds ? 'done' : 'failed'}`,
            { city, religion: nameOf(religion) },
            true
          ),
  ],
  // What great people do is told in the Great People add-on's words, where it's the same.
  [
    'great-people:born',
    (ctx: NotificationContext, unit: Unit, city: City) =>
      ctx.view.owns(unit.player())
        ? new Notification(
            `GreatPeople.${
              unit instanceof GreatGeneral ? 'generalBorn' : 'born'
            }`,
            { unit, city },
            true
          )
        : null,
  ],
  [
    'great-people:hurried',
    (ctx: NotificationContext, player: Player, city: City, count: number) =>
      ctx.view.owns(player)
        ? new Notification('GreatPeople.hurried', { city, count }, true)
        : null,
  ],
  [
    'great-people:traded',
    (ctx: NotificationContext, player: Player, city: City, count: number) =>
      ctx.view.owns(player)
        ? new Notification('GreatPeople.traded', { city, count }, true)
        : null,
  ],
  [
    'great-people:joined',
    (ctx: NotificationContext, unit: Unit, city: City) =>
      ctx.view.owns(unit.player())
        ? new Notification(
            'GreatPeople.joined',
            { city, kind: unit.sourceClass().name },
            true
          )
        : null,
  ],
  [
    'great-people:great-work-created',
    (ctx: NotificationContext, player: Player, city: City) =>
      ctx.view.owns(player)
        ? new Notification('Civ4.great-work', { city }, true)
        : null,
  ],
  [
    'city:bombarded',
    (ctx: NotificationContext, city: City, unit: Unit, left: number) =>
      ctx.view.owns(unit.player())
        ? new Notification(
            'Civ4.bombarded.theirs',
            { city, unit, left: Math.round(left) },
            true
          )
        : ctx.view.owns(city.player())
        ? new Notification('Civ4.bombarded.ours', { city, unit })
        : null,
  ],
  [
    'great-people:constructed',
    (
      ctx: NotificationContext,
      player: Player,
      city: City,
      building: typeof CityImprovement
    ) =>
      ctx.view.owns(player)
        ? new Notification(
            `Civ4.constructed${
              Object.prototype.isPrototypeOf.call(Wonder, building)
                ? '.wonder'
                : ''
            }`,
            { city, building: building.name },
            true
          )
        : null,
  ],
  // Learnt outright, it's told of as anything learnt is.
  [
    'great-people:discovered',
    (ctx: NotificationContext, player: Player, advance: typeof Advance) =>
      ctx.view.owns(player) &&
      !defaultGame.playerResearch.getByPlayer(player).completed(advance)
        ? new Notification('Civ4.discovered', { advance: advance.name }, true)
        : null,
  ],
  [
    'great-people:led',
    (ctx: NotificationContext, player: Player, unit: Unit) =>
      ctx.view.owns(player)
        ? new Notification('Civ4.led', { unit }, true)
        : null,
  ],
  [
    'great-people:first-to-learn',
    (ctx: NotificationContext, player: Player, advance: typeof Advance) =>
      ctx.view.owns(player)
        ? new Notification(
            'Civ4.first-to-learn',
            { advance: advance.name },
            true
          )
        : null,
  ],
  [
    'great-people:golden-age-started',
    (
      ctx: NotificationContext,
      player: Player,
      _cause: string,
      count: number,
      extended: boolean
    ) =>
      ctx.view.owns(player)
        ? new Notification(
            `Civ4.golden-age.${extended ? 'extended' : 'started'}`,
            { count },
            true
          )
        : ctx.hasMet(player) && !extended
        ? new Notification('Civ4.golden-age.theirs', { player }, true)
        : null,
  ],
  [
    'great-people:golden-age-ended',
    (ctx: NotificationContext, player: Player) =>
      ctx.view.owns(player)
        ? new Notification('Civ4.golden-age.ended', {}, true)
        : null,
  ],
];

export default notifications;
