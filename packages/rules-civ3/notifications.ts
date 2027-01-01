import { defaultGame } from '@civ-clone/core-game/defaultGame';
import isHuman from '@civ-clone/civ3/difficulty/isHuman';
import {
  Notification,
  NotificationContext,
  NotificationTable,
} from '@civ-clone/ui-worker-client/workerRules';
import Colony from '@civ-clone/civ3/colonies/Colony';
import City from '@civ-clone/core-city/City';
import { Peace } from '@civ-clone/civ3/diplomacy/Declarations';
import Player from '@civ-clone/core-player/Player';
import { Structure } from '@civ-clone/civ3/structures/Structure';
import Tile from '@civ-clone/core-world/Tile';
import { agentNotSentNotice, agentNotice } from './espionage';
import { holderOf } from '@civ-clone/core-territory/TileOwner';
import { keeperOf } from '@civ-clone/civ3/resources/lib/ranOut';
import knowsOf from '@civ-clone/civ3/resources/lib/knowsOf';
import type { Target } from '@civ-clone/civ3/bombard/lib/targets';
import Unit from '@civ-clone/core-unit/Unit';
import { noteNuclearAttackStopped } from '@civ-clone/ui-worker-client/Client/notifications/unit';
import { isRevolt } from '@civ-clone/base-territory/Revolt';

/** What a bombardment did, by the shot that did most: a building or a citizen lost, then an improvement, then a unit hurt. */
const worst = (struck: Target[]): Target | null =>
  (['building', 'citizen', 'improvement', 'unit'] as const)
    .map((kind) => struck.find((target) => target.kind === kind))
    .find((target) => target !== undefined) ?? null;

/** The words for `target`, and whose it was. */
const hitOf = (target: Target): { key: string; data: object } =>
  target.kind === 'building'
    ? {
        key: 'building',
        data: {
          city: target.building.city(),
          hit: { _: target.building.sourceClass().name },
        },
      }
    : target.kind === 'citizen'
    ? { key: 'citizen', data: { city: target.city } }
    : target.kind === 'improvement'
    ? {
        key: 'improvement',
        data: { hit: { _: target.improvement.sourceClass().name } },
      }
    : { key: 'unit', data: { hit: { _: target.unit.sourceClass().name } } };

/** That a structure was lost to `other`'s borders, or gained from them: named only where the person has met them. */
const structureNotice = (
  ctx: NotificationContext,
  what: 'lost' | 'gained',
  structure: Structure,
  other: Player | null
): Notification => {
  const known = other !== null && ctx.hasMet(other),
    tile = structure.tile();

  return new Notification(
    `Civ3.structure.${what}${known ? '' : '.unmet'}`,
    {
      hit: { _: structure.sourceClass().name },
      at: { x: tile.x(), y: tile.y() },
      ...(known ? { player: other } : {}),
    },
    true
  );
};

// Two have signed something against a third: `Civ3.<what>`. Whoever signed it knows already.
const agreedAgainst =
  (what: 'alliance' | 'embargo') =>
  (
    ctx: NotificationContext,
    one: Player,
    two: Player,
    enemy: Player
  ): Notification | null => {
    const isOurs = ctx.view.owns(enemy);

    if ([one, two].some((player) => ctx.view.owns(player))) {
      return null;
    }

    return [one, two, ...(isOurs ? [] : [enemy])].every((player) =>
      ctx.hasMet(player)
    )
      ? new Notification(
          `Civ3.${what}.${isOurs ? 'against-us' : 'theirs'}`,
          { one, two, enemy },
          !(isOurs && what === 'alliance')
        )
      : null;
  };

/**
 * That a United Nations vote elected nobody, with the votes we had, where we stood, or the most anybody had, where one
 *  had it alone and the person has met them.
 */
const inconclusive = (
  ctx: NotificationContext,
  standing: Player[],
  votes: (Player | null)[]
): Notification => {
  const votesFor = (player: Player): number =>
      votes.filter((vote) => vote === player).length,
    all = votes.length,
    us = standing.find((player) => ctx.view.owns(player));

  if (us !== undefined) {
    return new Notification('Civ3.vote.inconclusive.ours', {
      all,
      won: votesFor(us),
    });
  }

  const most = Math.max(...standing.map(votesFor)),
    [first, ...level] = standing.filter((player) => votesFor(player) === most);

  return first !== undefined && level.length === 0 && ctx.hasMet(first)
    ? new Notification('Civ3.vote.inconclusive.most', {
        all,
        player: first,
        won: most,
      })
    : new Notification('Civ3.vote.inconclusive', { all });
};

// Told quietly, beside the actions, but for what stops play as it does in every game (a city taken, a nuclear attack
//  stopped) and a war somebody joins against us or by our pact.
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
        ? new Notification('Civ3.golden-age.theirs', { player }, true)
        : null,
  ],
  [
    'player:demobilised',
    (ctx: NotificationContext, player: Player) =>
      ctx.view.owns(player)
        ? new Notification('Civ3.demobilised', {}, true)
        : null,
  ],
  // Whoever ended it knows; it's news to the other. A peace that nobody ended went with a pact kept, which is told of
  //  for itself (`player:came-to-aid`).
  [
    'player:declaration-expired',
    (
      ctx: NotificationContext,
      player: Player,
      declaration: Pick<Peace, 'players'>,
      by: Player | null = null
    ) => {
      if (!ctx.view.owns(player)) {
        return null;
      }

      const isOurs = by !== null && ctx.view.owns(by),
        [enemy] = declaration.players().filter((other) => other !== player);

      if (declaration instanceof Peace && by === null) {
        return null;
      }

      return declaration instanceof Peace
        ? new Notification(
            `Civ3.peace-ended.${isOurs ? 'ours' : 'theirs'}`,
            { enemy },
            isOurs
          )
        : // As every game tells it.
          new Notification(
            `Player.declaration-${isOurs ? 'broken' : 'expired'}`,
            { player, declaration, enemy }
          );
    },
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
        ? new Notification('Civ3.resistance', { city, count }, true)
        : null,
  ],
  [
    'city:resistance-ended',
    (ctx: NotificationContext, city: City) =>
      ctx.view.owns(city.player())
        ? new Notification('Civ3.resistance-ended', { city }, true)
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
  // By whoever took it, once they had it: one razed as it was taken is told as destroyed by them.
  [
    'city:razed',
    (
      ctx: NotificationContext,
      city: City,
      by: Player,
      loser: Player,
      workers: number
    ) => {
      if (ctx.view.owns(by)) {
        ctx.cityNews.toldGone(city);

        return new Notification(
          workers > 0 ? 'Civ3.razed.workers' : 'Civ3.razed',
          { city, count: workers },
          true
        );
      }

      return ctx.view.owns(loser) && isHuman(by, defaultGame.clients)
        ? new Notification('Civ3.razed.theirs', { city, player: by }, true)
        : null;
    },
  ],
  [
    'palace:moved',
    (ctx: NotificationContext, player: Player, city: City, from: City) =>
      ctx.view.owns(player)
        ? new Notification('Civ3.palace-moved', { city, from }, true)
        : null,
  ],
  [
    'city:deserted',
    (ctx: NotificationContext, city: City, player: Player) => {
      if (!ctx.view.owns(player)) {
        return null;
      }

      ctx.cityNews.toldGone(city);

      return new Notification('Civ3.abandoned', { city }, true);
    },
  ],
  [
    'city:ransacked',
    (
      ctx: NotificationContext,
      city: City,
      _barbarians: Player,
      { gold, shields }: { gold: number; shields: number }
    ) => {
      if (!ctx.view.owns(city.player())) {
        return null;
      }

      // Either is told only where there was something to take.
      const what = gold > 0 ? '.gold' : shields > 0 ? '.shields' : '';

      return new Notification(
        `Civ3.ransacked${what}`,
        { city, gold, shields },
        true
      );
    },
  ],
  [
    // The treasury keeps units here, so no city says it.
    'unit:unpaid',
    (ctx: NotificationContext, unit: Unit) =>
      ctx.view.owns(unit.player())
        ? new Notification('Civ3.unpaid', { gone: unit }, true)
        : null,
  ],
  [
    'barbarians:camp-scattered',
    (ctx: NotificationContext, player: Player, tile: Tile, gold: number) =>
      ctx.view.owns(player)
        ? new Notification('Civ3.camp-scattered', { tile, gold }, true)
        : null,
  ],
  // What our guns, ships and aircraft did, and what was done to us.
  [
    'unit:bombarded',
    (
      ctx: NotificationContext,
      unit: Unit,
      _from: Tile,
      to: Tile,
      struck: Target[] | null
    ) => {
      const by = { _: unit.sourceClass().name },
        at = { x: to.x(), y: to.y() },
        ours = ctx.view.owns(unit.player());

      if (struck === null || struck.length === 0) {
        return ours
          ? new Notification(
              struck === null
                ? unit.destroyed()
                  ? 'Civ3.bombard.shot-down'
                  : 'Civ3.bombard.driven-off'
                : 'Civ3.bombard.missed',
              { by, at },
              true
            )
          : null;
      }

      const target = worst(struck)!,
        { key, data } = hitOf(target);

      if (ours) {
        return new Notification(
          `Civ3.bombard.${key}`,
          { by, at, ...data },
          true
        );
      }

      // Theirs to tell where it was one of ours: a city, a unit, or what we had built on our land.
      const owner =
        target.kind === 'unit'
          ? target.unit.player()
          : target.kind === 'improvement'
          ? target.improvement instanceof Colony ||
            target.improvement instanceof Structure
            ? target.improvement.player()
            : holderOf(to)
          : (target.kind === 'citizen'
              ? target.city
              : target.building.city()
            ).player();

      return owner !== null && ctx.view.owns(owner)
        ? new Notification(`Civ3.bombarded.${key}`, { by, at, ...data }, true)
        : null;
    },
  ],
  // As every game tells it, but for the name of what stopped it.
  [
    'unit:nuclear-stopped',
    (ctx: NotificationContext, unit: Unit) => {
      noteNuclearAttackStopped(unit);

      return ctx.view.owns(unit.player())
        ? new Notification('Unit.nuclear-stopped.missile-defence.ours', {
            unit,
          })
        : new Notification('Unit.nuclear-stopped.missile-defence', {
            player: unit.player(),
          });
    },
  ],
  [
    'unit:zone-shot',
    (ctx: NotificationContext, by: Unit, unit: Unit) =>
      ctx.view.owns(unit.player())
        ? new Notification(
            'Civ3.zone-shot',
            {
              by: { _: by.sourceClass().name },
              unit,
            },
            true
          )
        : null,
  ],
  [
    'city:zone-shot',
    (ctx: NotificationContext, city: City, unit: Unit) =>
      ctx.view.owns(unit.player())
        ? new Notification('Civ3.zone-shot.city', { city, unit }, true)
        : null,
  ],
  // A submarine we ran into, which its own player isn't told of.
  [
    'unit:found',
    (ctx: NotificationContext, vessel: Unit, unit: Unit) => {
      if (!ctx.view.owns(unit.player())) {
        return null;
      }

      const met = ctx.hasMet(vessel.player());

      return new Notification(
        `Civ3.found${met ? '' : '.unmet'}`,
        {
          unit,
          found: { _: vessel.sourceClass().name },
          ...(met ? { player: vessel.player() } : {}),
        },
        true
      );
    },
  ],
  // Ordered, and not asked, they are to answer as their turn starts.
  [
    'player:told-to-leave',
    (
      ctx: NotificationContext,
      player: Player,
      holder: Player,
      isOrder: boolean
    ) =>
      !isOrder && ctx.view.owns(player)
        ? new Notification('Civ3.trespass.asked', { player: holder })
        : null,
  ],
  [
    'units:withdrawn',
    (ctx: NotificationContext, player: Player, holder: Player) =>
      ctx.view.owns(holder)
        ? new Notification('Civ3.trespass.left', { player }, true)
        : ctx.view.owns(player)
        ? new Notification('Civ3.trespass.we-left', { player: holder }, true)
        : null,
  ],
  [
    'player:resettled',
    (ctx: NotificationContext, player: Player) =>
      ctx.view.owns(player)
        ? new Notification('Civ3.resettled', {}, true)
        : null,
  ],
  [
    'unit:retreated',
    (ctx: NotificationContext, unit: Unit, opponent: Unit, to: Tile) =>
      ctx.view.owns(unit.player())
        ? new Notification('Civ3.retreated', { unit }, true)
        : // Not two others' battle, which is no enemy of ours getting away.
        ctx.view.owns(opponent.player()) && ctx.hasSeen(to)
        ? new Notification(
            'Civ3.retreated.theirs',
            {
              unit: { _: unit.sourceClass().name },
              at: { x: to.x(), y: to.y() },
            },
            true
          )
        : null,
  ],
  [
    'unit:enslaved',
    (ctx: NotificationContext, by: Unit, unit: Unit, loser: Unit) =>
      ctx.view.owns(by.player())
        ? new Notification(
            'Civ3.enslaved',
            {
              unit,
              loser: { _: loser.sourceClass().name },
            },
            true
          )
        : null,
  ],
  // Those who couldn't defend themselves, taken or destroyed: both sides are told, in one notice for those taken and one for the rest.
  [
    'units:captured',
    (
      ctx: NotificationContext,
      by: Unit,
      {
        from,
        captured,
        destroyed,
      }: { from: Player; captured: string[]; destroyed: string[] }
    ) => {
      const ours = ctx.view.owns(by.player());

      if (!ours && !ctx.view.owns(from)) {
        return null;
      }

      return (
        [
          ['captured', captured],
          ['overrun', destroyed],
        ] as [string, string[]][]
      )
        .filter(([, units]) => units.length > 0)
        .map(
          ([what, units]) =>
            new Notification(
              [
                'Civ3',
                what,
                ...(ours ? [] : ['theirs']),
                ...(units.length > 1 ? ['many'] : []),
              ].join('.'),
              {
                by: { _: by.sourceClass().name },
                unit: { _: units[0]! },
                count: units.length,
              },
              true
            )
        );
    },
  ],
  // A great leader of ours, by the win that made one, or by an advance.
  [
    'unit:leader',
    (ctx: NotificationContext, leader: Unit, winner: Unit | null) =>
      ctx.view.owns(leader.player())
        ? new Notification(
            winner === null ? 'Civ3.leader.scientific' : 'Civ3.leader.military',
            {
              unit: leader,
              ...(winner === null
                ? {}
                : { by: { _: winner.sourceClass().name } }),
            },
            true
          )
        : null,
  ],
  // What the world does of itself, to somebody it touches.
  [
    'city:disease',
    (ctx: NotificationContext, city: City, count: number) =>
      ctx.view.owns(city.player())
        ? new Notification('Civ3.disease', { city, count }, true)
        : null,
  ],
  [
    'resource:ran-out',
    (
      ctx: NotificationContext,
      resource: { name: string },
      from: Tile,
      to: Tile | null
    ) => {
      // Theirs by their land or a colony, and only of what they can make out.
      const keeper = keeperOf(from, defaultGame);

      return keeper !== null &&
        ctx.view.owns(keeper) &&
        knowsOf(keeper, resource, defaultGame)
        ? new Notification(
            to === null ? 'Civ3.ran-out.gone' : 'Civ3.ran-out',
            {
              resource: { _: resource.name },
              at: { x: from.x(), y: from.y() },
            },
            true
          )
        : null;
    },
  ],
  ...(['smoking', 'erupted'] as const).map(
    (what): NotificationTable[number] => [
      `volcano:${what}`,
      (ctx: NotificationContext, tile: Tile) =>
        ctx.hasSeen(tile)
          ? new Notification(
              `Civ3.volcano.${what}`,
              {
                at: { x: tile.x(), y: tile.y() },
              },
              true
            )
          : null,
    ]
  ),
  [
    'colony:given-up',
    (ctx: NotificationContext, colony: Colony, holder: Player | null) =>
      ctx.view.owns(colony.player())
        ? new Notification(
            // With no borders there, what it was for is gone.
            holder === null
              ? 'Civ3.colony.spent'
              : holder === colony.player()
              ? 'Civ3.colony.ours'
              : ctx.hasMet(holder)
              ? 'Civ3.colony.theirs'
              : 'Civ3.colony.unmet',
            {
              at: { x: colony.tile().x(), y: colony.tile().y() },
              ...(holder !== null &&
              (holder === colony.player() || ctx.hasMet(holder))
                ? { player: holder }
                : {}),
            }
          )
        : null,
  ],
  // An outpost, a radar tower or an airfield of ours that another civilization's borders reached, or that nobody is left to
  //  hold; and an airfield that came to us with the land.
  [
    'structure:lost',
    (ctx: NotificationContext, structure: Structure, holder: Player | null) =>
      ctx.view.owns(structure.player())
        ? structureNotice(ctx, 'lost', structure, holder)
        : null,
  ],
  [
    'structure:taken',
    (ctx: NotificationContext, structure: Structure, loser: Player) =>
      ctx.view.owns(loser)
        ? structureNotice(ctx, 'lost', structure, structure.player())
        : ctx.view.owns(structure.player())
        ? structureNotice(ctx, 'gained', structure, loser)
        : null,
  ],
  // The one that flew it sees what it saw.
  [
    'unit:reconnoitred',
    (ctx: NotificationContext, unit: Unit, tile: Tile, looked: boolean) =>
      ctx.view.owns(unit.player()) && !looked
        ? new Notification(
            `Civ3.scout.${unit.destroyed() ? 'lost' : 'back'}`,
            {
              by: { _: unit.sourceClass().name },
              at: { x: tile.x(), y: tile.y() },
            },
            true
          )
        : null,
  ],
  [
    'unit:disease',
    (ctx: NotificationContext, unit: Unit, tile: Tile) =>
      ctx.view.owns(unit.player())
        ? new Notification(
            'Civ3.unit-disease',
            {
              by: { _: unit.sourceClass().name },
              at: { x: tile.x(), y: tile.y() },
            },
            true
          )
        : null,
  ],
  [
    // A mutual protection pact has brought somebody into a war. Only those the person has met are named, so where they
    //  don't know one of the others it's told without, or not at all where it's no war of theirs.
    'player:came-to-aid',
    (
      ctx: NotificationContext,
      protector: Player,
      victim: Player,
      attacker: Player
    ) => {
      const data = { protector, victim, attacker };

      if (ctx.view.owns(protector)) {
        return new Notification('Civ3.aid.ours', data);
      }

      if (ctx.view.owns(attacker)) {
        return ctx.hasMet(victim)
          ? new Notification('Civ3.aid.against-us', data)
          : new Notification('Civ3.aid.against-us.unmet', {
              protector,
              attacker,
            });
      }

      if (ctx.view.owns(victim)) {
        return ctx.hasMet(attacker)
          ? new Notification('Civ3.aid.for-us', data, true)
          : new Notification(
              'Civ3.aid.for-us.unmet',
              { protector, victim },
              true
            );
      }

      return [protector, victim, attacker].every((player) => ctx.hasMet(player))
        ? new Notification('Civ3.aid.theirs', data, true)
        : null;
    },
  ],
  ['player:agent-not-sent', agentNotSentNotice],
  ['player:agent-sent', agentNotice],
  ['player:allied-against', agreedAgainst('alliance')],
  ['player:embargoed', agreedAgainst('embargo')],
  ['united-nations:inconclusive', inconclusive],
  [
    'barbarians:era-uprising',
    () => new Notification('Civ3.uprising', {}, true),
  ],
];

export default notifications;
