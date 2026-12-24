// What Civ2's rules tell a person of Diplomats, Spies and Caravans (M2d part 2, #1007): water poisoned, an agent caught
//  or lost, a nuclear device set off or found out, what an espionage incident came to, a Senate's scandal, and a
//  Caravan's or Freight's delivery, which pays research as well as gold, and (#1079) a Spy's escape and a theft
//  stopped. A theft, a sabotage, an incited city and a bribed unit are told by the shared notices, as Civ1's are. A
//  civilization the person hasn't met isn't named (#59).

import {
  Notification,
  NotificationContext,
  NotificationTable,
} from '@civ-clone/ui-worker-client/workerRules';
import Action from '@civ-clone/core-unit/Action';
import City from '@civ-clone/core-city/City';
import EstablishEmbassy from '@civ-clone/base-unit-action-establish-embassy/EstablishEmbassy';
import InvestigateCity from '@civ-clone/base-unit-action-investigate-city/InvestigateCity';
import Player from '@civ-clone/core-player/Player';
import Unit from '@civ-clone/core-unit/Unit';
import { isSpy } from '@civ-clone/civ2-unit/lib/espionage';
import { nuclearAttackStopped } from '@civ-clone/ui-worker-client/Client/notifications/unit';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

// `key`, or its `.unmet` form when `player` hasn't been met.
const naming = (ctx: NotificationContext, key: string, player: Player) =>
  ctx.hasMet(player) ? key : `${key}.unmet`;

// What a notice says of an agent: what it is, and its own name (#2301) only to its own player.
const unitName = (
  ctx: NotificationContext,
  unit: Unit
): { _: string; name?: string } => {
  const name = ctx.view.owns(unit.player()) ? unit.name() : null;

  return {
    _: typeNameOf(unit.sourceClass()),
    ...(name === null ? {} : { name }),
  };
};

// The incidents told, by civ2-diplomacy's outcome. Not `none`; not `offered`, which is asked of the victim
//  (`incidentOffer`); and not `war` or `alliance-cancelled`, which the war and the end of the alliance tell themselves
//  (`civ2-diplomacy:war-declared`, `civ2:war-on`, `civ2-diplomacy:alliance-cancelled`), so each is told once.
const incidentOutcomes = ['attitude', 'terror', 'wimp-out'];

export const espionageNotices = (): NotificationTable => [
  // Water poisoned (civ2-unit): the city's owner and the poisoner are told.
  [
    'city:water-poisoned',
    (ctx: NotificationContext, city: City, poisoner: Player) =>
      ctx.view.owns(poisoner)
        ? new Notification('Espionage.water-poisoned-by-us', { city })
        : ctx.view.owns(city.player())
        ? new Notification(naming(ctx, 'Espionage.water-poisoned', poisoner), {
            city,
            player: poisoner,
          })
        : null,
  ],

  // An agent caught before its mission, or one that didn't come back from it (a Spy that failed to escape): told to its
  //  player, and a catch to the city's owner too. A Diplomat used up as missions always use it, and an agent used up
  //  by an embassy or an investigation, aren't news.
  [
    'civ2:agent-lost',
    (
      ctx: NotificationContext,
      unit: Unit,
      city: City | null,
      mission: Action,
      caught: boolean
    ) => {
      if (ctx.view.owns(unit.player())) {
        if (caught) {
          return new Notification(
            city === null
              ? 'Espionage.agent-caught-at-unit'
              : 'Espionage.agent-caught',
            { city, unit: unitName(ctx, unit) }
          );
        }

        return isSpy(unit) &&
          !(mission instanceof EstablishEmbassy) &&
          !(mission instanceof InvestigateCity)
          ? new Notification(
              city === null
                ? 'Espionage.agent-lost-at-unit'
                : 'Espionage.agent-lost',
              { city, unit: unitName(ctx, unit) }
            )
          : null;
      }

      return caught && city !== null && ctx.view.owns(city.player())
        ? new Notification(
            naming(ctx, 'Espionage.foreign-agent-caught', unit.player()),
            { city, player: unit.player(), unit: unitName(ctx, unit) }
          )
        : null;
    },
  ],

  // A Spy that escaped after its mission, to its player, with the city it reached (civ2-unit, #1079).
  [
    'unit:escaped',
    (ctx: NotificationContext, unit: Unit, city: City, reached: City | null) =>
      ctx.view.owns(unit.player()) && reached !== null
        ? new Notification('Espionage.agent-escaped', {
            city,
            reached,
            unit: unitName(ctx, unit),
          })
        : null,
  ],

  // A theft the city's defenders stopped (civ2-unit, #1079): told to the city's owner, and to the thief's player. The
  //  agent stays where it is, its moves spent.
  [
    'unit:mission-detected',
    (ctx: NotificationContext, unit: Unit, city: City) =>
      ctx.view.owns(unit.player())
        ? new Notification('Espionage.theft-stopped-ours', {
            city,
            unit: unitName(ctx, unit),
          })
        : ctx.view.owns(city.player())
        ? new Notification(
            naming(ctx, 'Espionage.theft-stopped', unit.player()),
            { city, player: unit.player(), unit: unitName(ctx, unit) }
          )
        : null,
  ],

  // A nuclear detonation, in place of the shared notice, which names whose unit it was: a Spy's planted device goes off
  //  unnamed, as whether its planter is found out is the rules' roll (`civ2-diplomacy:nuclear-device-discovered`). A
  //  missile's is told as before, to everyone but its player, unless a missile defence stopped it.
  [
    'unit:nuclear-detonation',
    (ctx: NotificationContext, unit: Unit) =>
      ctx.view.owns(unit.player()) || nuclearAttackStopped(unit)
        ? null
        : isSpy(unit)
        ? new Notification('Espionage.device-detonated', {})
        : new Notification('Unit.nuclear-attack', { player: unit.player() }),
  ],

  // Our own device set off.
  [
    'civ2:device-planted',
    (ctx: NotificationContext, unit: Unit, city: City) =>
      ctx.view.owns(unit.player())
        ? new Notification('Espionage.device-planted', { city })
        : null,
  ],

  // A planted device found out (civ2-diplomacy): every civilization in contact with its planter goes to war with it.
  //  Told to the planter; the others are told of the war itself (`civ2:war-on`), once.
  [
    'civ2-diplomacy:nuclear-device-discovered',
    (ctx: NotificationContext, player: Player) =>
      ctx.view.owns(player)
        ? new Notification('Espionage.device-discovered-ours', {})
        : null,
  ],

  // What an espionage incident came to (civ2-diplomacy), told to whichever of the two is ours.
  [
    'civ2-diplomacy:espionage-incident',
    (
      ctx: NotificationContext,
      perpetrator: Player,
      victim: Player,
      outcome: string
    ) => {
      if (!incidentOutcomes.includes(outcome)) {
        return null;
      }

      if (ctx.view.owns(perpetrator)) {
        return new Notification(
          naming(ctx, `Diplomacy.incident.${outcome}`, victim),
          { player: victim }
        );
      }

      return ctx.view.owns(victim)
        ? new Notification(
            naming(
              ctx,
              `Diplomacy.incident-against-us.${outcome}`,
              perpetrator
            ),
            { player: perpetrator }
          )
        : null;
    },
  ],

  // A Senate's scandal (civ2-government), from an incident or a refused withdrawal: the government falls.
  [
    'civ2-government:senate-scandal',
    (ctx: NotificationContext, player: Player, other: Player | null) =>
      !ctx.view.owns(player)
        ? null
        : other
        ? new Notification(naming(ctx, 'Diplomacy.senate-scandal', other), {
            player: other,
          })
        : new Notification('Diplomacy.senate-scandal.unmet', {}),
  ],

  // A delivery pays its bonus in gold and as much again in research (civ2-city): told in place of the shared notice,
  //  which speaks of coins alone.
  [
    'unit:trade-route-established',
    (
      ctx: NotificationContext,
      player: Player,
      home: City,
      city: City,
      goods: string,
      bonus: number
    ) =>
      !ctx.view.owns(player)
        ? null
        : new Notification('Unit.trade-route-delivered', {
            bonus,
            city,
            goods,
            home,
          }),
  ],
];

export default espionageNotices;
