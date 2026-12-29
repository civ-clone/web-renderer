// What the client tells the player about cities, their builds and their improvements (#449), moved out of
//  `DataTransferClient`. What these events change goes out as patches, which the client queues itself, before these.

import Advance from '@civ-clone/core-science/Advance';
import City from '@civ-clone/core-city/City';
import CityBuildItem from '@civ-clone/core-city-build/CityBuild';
import CityImprovement from '@civ-clone/core-city-improvement/CityImprovement';
import { NotificationContext, NotificationTable } from './NotificationContext';
import Notification from '@civ-clone/ui-protocol/Notification';
import Part from '@civ-clone/core-spaceship/Part';
import Player from '@civ-clone/core-player/Player';
import FoundsCities from '@civ-clone/base-unit-trait-founds-cities/FoundsCities';
import NonCombatant from '@civ-clone/base-unit-trait-non-combatant/NonCombatant';
import Unit from '@civ-clone/core-unit/Unit';
import Wonder from '@civ-clone/core-wonder/Wonder';
import CelebrateLeader from '@civ-clone/core-city-happiness/Rules/CelebrateLeader';
import InciteRevolt from '@civ-clone/base-unit-action-incite-revolt/InciteRevolt';
import { workerRules } from '../../workerRules';

// What kind of thing a city has built, which says where its name is translated.
export const buildingCompleteKind = (build: unknown): string =>
  build instanceof Unit
    ? 'unit'
    : build instanceof Wonder
    ? 'wonder'
    : build instanceof CityImprovement
    ? 'city-improvement'
    : build instanceof Part
    ? 'spaceship-part'
    : 'other';

// Told only if the city is ours.
const ours =
  (key: string) =>
  (ctx: NotificationContext, city: City): Notification | null =>
    ctx.view.owns(city.player())
      ? new Notification(key, {
          city,
        })
      : null;

// Civ1's city disasters (#150), from civ1-city-disaster's `city:disaster`, by the disaster's class: what each one
//  carries for its notice. The client knows them by name only, as the rules are a plugin's. One it doesn't know isn't
//  told.
const disasterNotice = (
  ctx: NotificationContext,
  city: City,
  disaster: any
):
  | [
      key: string,
      headline: string,
      data: Record<string, unknown>,
      // What the headline carries, when more than the city.
      seen?: Record<string, unknown>,
      // Whether a player who hasn't seen the city is given the headline too.
      told?: boolean
    ]
  | null => {
  const name: string = disaster?.constructor?.name ?? '';

  switch (name) {
    case 'Earthquake':
    case 'Fire':
      return [
        `City.disaster.${name}`,
        `City.disaster.seen.${name}`,
        { city, cityImprovement: disaster.improvement() },
      ];

    case 'Plague':
    case 'Flood':
    case 'Volcano':
    case 'Famine':
      return [
        `City.disaster.${name}`,
        `City.disaster.seen.${name}`,
        { city, lost: disaster.lost() },
      ];

    case 'Pirates':
      return ['City.disaster.Pirates', 'City.disaster.seen.Pirates', { city }];

    case 'Discontent': {
      const kind: string = disaster.kind(),
        demand: Function | null = disaster.demand();

      return [
        `City.disaster.Discontent.${kind}${demand === null ? '.taxes' : ''}`,
        `City.disaster.seen.${kind}`,
        demand === null ? { city } : { city, demand: { _: demand.name } },
      ];
    }

    // Instead of the unrest, the city goes over to the player of a happier city (#123). Told the same to whoever
    //  sees it, and to the player it goes over to, who may never have seen it; the hand-over itself is told as an
    //  incitement's is (`city:incited`). The city it admires isn't named to a player who has never seen it (#43).
    case 'Defection': {
      const admired: City = disaster.admired(),
        gaining = ctx.view.owns(admired.player()),
        known = gaining || ctx.hasSeen(admired.tile()),
        data = known ? { city, admired } : { city },
        unseen = known ? '' : '.unseen';

      return [
        `City.disaster.Defection${unseen}`,
        `City.disaster.seen.Defection${unseen}`,
        data,
        data,
        gaining,
      ];
    }
  }

  return null;
};

// A rival's wonder, or anything we build.
const buildingComplete = (
  ctx: NotificationContext,
  cityBuild: CityBuildItem,
  build: unknown
): Notification | null => {
  if (!ctx.view.owns(cityBuild.city().player()) && build instanceof Wonder) {
    // Only the city (sent as an `UnknownCity`) and the wonder: `cityBuild` is the other player's build queue, and
    //  a city we have never seen is not named at all (#43).
    return ctx.hasSeen(cityBuild.city().tile())
      ? new Notification('Wonder.building-complete.other-player.known', {
          city: cityBuild.city(),
          build,
        })
      : new Notification('Wonder.building-complete.other-player.unknown', {
          build,
        });
  }

  if (!ctx.view.owns(cityBuild.city().player())) {
    return null;
  }

  // Already building another, as the rules or the city's lock started it (#1813, #1815): they run before the
  //  completion is announced. A military unit is left unsaid, as told every few turns it would only be noise (#690).
  //  Any other is told, saying the city carries on, as v474.05 opens the city to say so (#1826): Settlers cost the
  //  city a citizen each. Which is which is the unit's traits, as the engine's own repeat rule asks.
  if (
    build instanceof Unit &&
    cityBuild.building()?.item() === build.constructor
  ) {
    return build.hasTrait(NonCombatant) || build.hasTrait(FoundsCities)
      ? new Notification('City.building-complete.unit-again', {
          cityBuild,
          build,
        })
      : null;
  }

  return new Notification(
    'City.building-complete.' + buildingCompleteKind(build),
    {
      cityBuild,
      build,
    }
  );
};

// What our queue dropped on its way to the next item, as the city could no longer build it (#774): the first, by kind,
//  and how many more, which is rare.
const queueDropped = (
  ctx: NotificationContext,
  cityBuild: CityBuildItem
): Notification | null => {
  const [first, ...more] = cityBuild.queueDropped();

  if (!ctx.view.owns(cityBuild.city().player()) || first === undefined) {
    return null;
  }

  return new Notification(
    'City.queue-dropped.' + buildingCompleteKind(first.prototype),
    {
      city: cityBuild.city(),
      item: { _: first.name },
      more: more.length,
    }
  );
};

// The waits each client has seen (#970): for each city build, the item it last waited on and the turn it last did. The
//  engine says a paid-for build is waiting on every turn's check while it waits, so a wait is a run of consecutive turns
//  with the event for the same build and item: told on the first, and not while it goes on, however the item is chosen
//  again in the meantime. A turn without the event ends it, whatever the reason (completed, cancelled, changed, or its
//  shields lost to sabotage), and the next wait is told afresh. Nothing is saved: after loading a game the builds are
//  new and none has been seen, so a build still waiting is told once more.
const waitsSeen: WeakMap<
  NotificationContext,
  WeakMap<CityBuildItem, { Item: Function; turn: number }>
> = new WeakMap();

// Our build, paid for and waiting, as `Hold` rules hold it (#970): what it is and the ids of the rules, which the page
//  words as the city screen does. A bubble, as it asks nothing, opening the city; the page withdraws it once the city's
//  build is no longer waiting (`judgeHeldNotice`).
const buildingHeld = (
  ctx: NotificationContext,
  cityBuild: CityBuildItem,
  Item: Function,
  held: (string | null)[]
): Notification | null => {
  if (!ctx.view.owns(cityBuild.city().player())) {
    return null;
  }

  if (!waitsSeen.has(ctx)) {
    waitsSeen.set(ctx, new WeakMap());
  }

  const seen = waitsSeen.get(ctx)!,
    last = seen.get(cityBuild),
    turn = ctx.turn.value();

  seen.set(cityBuild, { Item, turn });

  // The same wait, seen this turn or the one before.
  if (last !== undefined && last.Item === Item && last.turn >= turn - 1) {
    return null;
  }

  return new Notification(
    'City.building-held.' + buildingCompleteKind(Item.prototype),
    {
      city: cityBuild.city(),
      item: { _: Item.name },
      held,
      // The turn it waits from: the page judges whether it still waits only on data for this turn or later.
      turn,
    },
    true
  );
};

// The rules' growth while a city celebrates (Civ2's rapture growth, M2c): the engine grows the city with the celebration
//  as the cause (`CelebrateLeader`). Told only under rules that ask for it (`celebrationGrowthNotice`), so Civ1's own
//  growth while celebrating goes untold, as it always has.
const celebrationGrowth = (
  ctx: NotificationContext,
  city: City,
  cause: unknown
): Notification | null =>
  cause === CelebrateLeader &&
  workerRules().celebrationGrowthNotice === true &&
  ctx.view.owns(city.player())
    ? new Notification('City.celebration-growth', { city }, true)
    : null;

export const cityNotifications: NotificationTable = [
  // Our capture of a city. Losing one is the city's news (`Client/cityNews.ts`). A city incited to revolt is told as that
  //  (`city:incited`), so not here as well (#1080).
  [
    'city:captured',
    (
      ctx: NotificationContext,
      city: City,
      capturingPlayer: Player,
      originalPlayer: Player,
      cause?: unknown
    ) =>
      !(cause instanceof InciteRevolt) &&
      !ctx.view.owns(originalPlayer) &&
      ctx.view.owns(capturingPlayer)
        ? new Notification('City.captured-by-us', {
            city,
            capturingPlayer,
            originalPlayer,
          })
        : null,
  ],

  // A city given on a deal (#2133), told to both who have it and who had it: either may have agreed to it earlier.
  [
    'city:transferred',
    (
      ctx: NotificationContext,
      city: City,
      player: Player,
      previousPlayer: Player
    ) =>
      ctx.view.owns(player) === ctx.view.owns(previousPlayer)
        ? null
        : new Notification(
            ctx.view.owns(player) ? 'City.given-to-us' : 'City.given-by-us',
            { city, player, previousPlayer },
            true
          ),
  ],

  // "Pollution near Rome." (#32).
  ['city:polluted', ours('City.polluted')],

  [
    'city:sdi-protected',
    (ctx: NotificationContext, city: City, unit: Unit) =>
      !ctx.view.owns(city.player()) && !ctx.view.owns(unit.player())
        ? null
        : new Notification('City.sdi-protected', {
            city,
          }),
  ],

  [
    'city:unsupported-improvement',
    (ctx: NotificationContext, city: City, cityImprovement: CityImprovement) =>
      !ctx.view.owns(city.player())
        ? null
        : new Notification('City.improvement-unsupported', {
            city,
            cityImprovement,
          }),
  ],

  // A rival's wonder, or anything we build, and what our queue dropped on its way to the next item (#774). Nothing for
  //  a city of ours that its Settlers abandon: its news says so, once (`Client/cityNews.ts`, #969).
  [
    'city:building-complete',
    (ctx: NotificationContext, cityBuild: CityBuildItem, build: unknown) => {
      if (
        ctx.view.owns(cityBuild.city().player()) &&
        ctx.cityNews.abandoned(cityBuild.city())
      ) {
        return null;
      }

      const notifications = [
        buildingComplete(ctx, cityBuild, build),
        queueDropped(ctx, cityBuild),
      ].filter(
        (notification): notification is Notification => notification !== null
      );

      return notifications.length === 0
        ? null
        : notifications.length === 1
        ? notifications[0]!
        : notifications;
    },
  ],

  // What our queue dropped when a city on Auto could no longer build what it was building (#787), say as a rival
  //  finished the Wonder: it goes on to its queue, past anything it can't build either. Only then: a build cancelled
  //  any other way leaves the queue alone, and `queueDropped` still holds what the last completion dropped, told then.
  [
    'city:building-cancelled',
    (
      ctx: NotificationContext,
      cityBuild: CityBuildItem,
      _item: unknown,
      reason: unknown
    ) =>
      reason === 'unavailable' && cityBuild.auto()
        ? queueDropped(ctx, cityBuild)
        : null,
  ],

  // Told once while it waits (#970).
  ['city:building-held', buildingHeld],

  // A unit gone obsolete in the build, and the one that took its place with its shields (Civ2's, #2422).
  [
    'city:building-replaced',
    (
      ctx: NotificationContext,
      cityBuild: CityBuildItem,
      Item: Function,
      Replacement: Function
    ) =>
      !ctx.view.owns(cityBuild.city().player())
        ? null
        : new Notification('City.building-replaced', {
            city: cityBuild.city(),
            item: { _: Item.name },
            replacement: { _: Replacement.name },
          }),
  ],

  [
    'wonder:obsolete',
    (ctx: NotificationContext, wonder: Wonder, city: City) =>
      !ctx.view.owns(city.player())
        ? null
        : new Notification(
            'Wonder.obsolete',
            {
              city,
              wonder,
            },
            true
          ),
  ],

  // Barracks at Gunpowder and Combustion (#184). As in Civ1, the player is told even when there were none to remove,
  //  because rebuilding them now costs more.
  [
    'city-improvement:obsolete',
    (
      ctx: NotificationContext,
      player: Player,
      advance: Advance,
      ImprovementType: typeof CityImprovement
    ) =>
      !ctx.view.owns(player)
        ? null
        : new Notification(
            'CityImprovement.obsolete',
            {
              advance,
              improvement: ImprovementType.name,
            },
            true
          ),
  ],

  ['city:civil-disorder', ours('City.civil-disorder')],

  ['city:order-restored', ours('City.order-restored')],

  ['city:leader-celebration', ours('City.leader-celebration')],

  ['city:leader-celebration-ended', ours('City.leader-celebration-ended')],

  ['city:grow', celebrationGrowth],

  // Civ2's Partisans (M2c), rising in a city its loser has just lost: told to both.
  [
    'city:partisans',
    (
      ctx: NotificationContext,
      city: City,
      loser: Player,
      partisans: Unit[],
      captor: Player
    ) =>
      ctx.view.owns(loser)
        ? new Notification('City.partisans', {
            city,
            count: partisans.length,
          })
        : ctx.view.owns(captor)
        ? new Notification('City.partisans-against-us', {
            city,
            count: partisans.length,
          })
        : null,
  ],

  // Civ2's Nuclear Plant meltdown (M2c), in a city of ours in disorder.
  ['city:nuclear-meltdown', ours('City.nuclear-meltdown')],

  // Civ1's city disasters (#150): told in full to the city's owner, and as a headline to a player who has seen the city,
  //  as Civ1 tells a disaster in a rival's city that is in view.
  [
    'city:disaster',
    (ctx: NotificationContext, city: City, disaster: unknown) => {
      const notice = disasterNotice(ctx, city, disaster);

      if (notice === null) {
        return null;
      }

      const [key, headline, data, seen = { city }, told = false] = notice;

      return ctx.view.owns(city.player())
        ? new Notification(key, data)
        : told || ctx.hasSeen(city.tile())
        ? new Notification(headline, seen, true)
        : null;
    },
  ],

  // Civ2's Apollo Program (M2c), which shows every player the whole map: told to everyone, its builder named only once
  //  met (#59). Seeing a city of theirs on the revealed map isn't contact, as it isn't in Civ2.
  [
    'wonder:apollo-revealed',
    (ctx: NotificationContext, wonder: Wonder, city: City) =>
      ctx.view.owns(city.player())
        ? new Notification('Wonder.apollo-revealed.ours', { city, wonder })
        : ctx.hasMet(city.player())
        ? new Notification('Wonder.apollo-revealed', {
            wonder,
            player: city.player(),
          })
        : new Notification('Wonder.apollo-revealed.unmet', { wonder }),
  ],

  // A computer player's Wonder a turn from finished (Civ2, #2440), told to everyone else, its builder named only once
  //  met (#59). The Wonder isn't built, so it's its class that comes.
  [
    'wonder:almost-built',
    (ctx: NotificationContext, WonderType: typeof Wonder, city: City) =>
      ctx.view.owns(city.player())
        ? null
        : ctx.hasMet(city.player())
        ? new Notification('Wonder.almost-built', {
            player: city.player(),
            wonder: WonderType.name,
          })
        : new Notification('Wonder.almost-built.unmet', {
            wonder: WonderType.name,
          }),
  ],
];

export default cityNotifications;
