// What the client tells the player about players: research, the game's end drawing near, civilizations defeated and
//  arising, governments, spaceships and declarations (#449), moved out of `DataTransferClient`. What these events
//  change goes out as patches, which the client queues itself, before these.

import Action from '@civ-clone/core-unit/Action';
import Advance from '@civ-clone/core-science/Advance';
import Age from '@civ-clone/base-science-age/Age';
import City from '@civ-clone/core-city/City';
import Declaration from '@civ-clone/core-diplomacy/Declaration';
import Government from '@civ-clone/core-government/Government';
import { NotificationContext, NotificationTable } from './NotificationContext';
import Notification from '@civ-clone/ui-protocol/Notification';
import Player from '@civ-clone/core-player/Player';
import PlayerResearch from '@civ-clone/core-science/PlayerResearch';
import { placeOf } from './place';

export const playerNotifications: NotificationTable = [
  [
    'player:research-complete',
    (
      ctx: NotificationContext,
      playerResearch: PlayerResearch,
      advance: Advance
    ) =>
      !ctx.view.owns(playerResearch.player()) ||
      // What a civilization starts with isn't a discovery: the advances given as the game is set up, before the
      //  first turn (a rule set's help for a poor start, #1646, Civilization II's included), and any it marks as
      //  starting advances. The turn is 0 until the game starts, which makes it 1 before anyone plays, and a loaded
      //  game's is its own.
      ctx.turn.value() === 0 ||
      playerResearch.startingAdvances().includes(advance)
        ? null
        : new Notification('Player.research-complete', {
            playerResearch,
            advance,
            // Which one this is, for an advance a player can hold more than one of (Future Technology 1, 2, …).
            number: playerResearch
              .complete()
              .filter(
                (known: Advance) => known instanceof advance.sourceClass()
              ).length,
          }),
  ],

  // Our civilization entering a new age, under rules with ages (#1076): after the advance that starts it.
  [
    'player:age-reached',
    (
      ctx: NotificationContext,
      playerResearch: PlayerResearch,
      age: typeof Age,
      previous: typeof Age
    ) =>
      !ctx.view.owns(playerResearch.player())
        ? null
        : new Notification('Player.age-reached', {
            age: age.name,
            previous: previous.name,
          }),
  ],

  [
    'game:retirement-warning',
    (ctx: NotificationContext) =>
      new Notification('Game.retirement-warning', {
        player: ctx.player(),
      }),
  ],

  // Another civilization destroyed: our own destruction is the game's end, which the client sends itself. A
  //  civilization we have not met is neither named nor sent (#59). A watcher is told of one they watched, as the game
  //  goes on (#1854).
  [
    'player:defeated',
    (
      ctx: NotificationContext,
      defeatedPlayer: Player,
      player: Player | null
    ) => {
      if (ctx.view.owns(defeatedPlayer) && !ctx.watching) {
        return null;
      }

      const victor = player !== null && ctx.hasMet(player) ? player : null;

      return ctx.hasMet(defeatedPlayer)
        ? new Notification(
            victor === null ? 'Player.defeated.unknown' : 'Player.defeated.by',
            {
              defeatedPlayer,
              player: victor,
            }
          )
        : new Notification(
            victor === null
              ? 'Player.defeated.unmet'
              : 'Player.defeated.unmet-by',
            {
              player: victor,
            }
          );
    },
  ],

  // The collapse falls into Anarchy, and with the Pyramids there's none to wait out: the new government can be chosen
  //  straight away (#1018).
  [
    'player:government:collapsed',
    (ctx: NotificationContext, player: Player, city: City) =>
      !ctx.view.owns(player)
        ? null
        : new Notification(
            ctx.governmentChoiceDue(player)
              ? 'Player.government-collapsed.pyramids'
              : 'Player.government-collapsed',
            {
              city,
            }
          ),
  ],

  // Another civilization's government changes, told only where we have an embassy with it, as v474.05 tells it (civd
  //  `DIPLOMAC.C` `set_government`, #1840): its fall into Anarchy, and the government it comes out to. Not the
  //  government each civilization is given as the game is set up, nor those a civil
  //  war's rebels are given as they split: their first, and then the loser's. Nor one it already had, chosen again
  //  (#2077).
  [
    'player:government:changed',
    (
      ctx: NotificationContext,
      player: Player,
      government: Government,
      previous: Government | null
    ) =>
      ctx.view.owns(player) ||
      ctx.turn.value() === 0 ||
      previous === null ||
      ctx.isNewcomer(player) ||
      previous.sourceClass() === government.sourceClass() ||
      !ctx.hasEmbassy(player)
        ? null
        : ctx.isInterim(government)
        ? new Notification('Player.government-overthrown', { player })
        : new Notification('Player.government-changed', {
            player,
            government,
          }),
  ],

  // A destroyed civilization comes back as a new one (#178). We haven't met the new one, so it isn't named (#59); the
  //  one it replaces is, if we knew it.
  [
    'player:respawned',
    (ctx: NotificationContext, player: Player, defeatedPlayer: Player) =>
      ctx.hasMet(defeatedPlayer)
        ? new Notification('Player.respawned', { defeatedPlayer }, true)
        : new Notification('Player.respawned.unmet', {}, true),
  ],

  [
    'player:spaceship:part-built',
    (ctx: NotificationContext, player: Player) =>
      ctx.view.owns(player)
        ? null
        : ctx.hasMet(player)
        ? new Notification('Spaceship.part-built', {
            player,
          })
        : new Notification('Spaceship.part-built.unmet', {}),
  ],

  // A ship is lost when its civilization loses its capital or is destroyed (#177): one in flight returns to Earth, one
  //  being built is cancelled. News of a civilization we haven't met doesn't reach us.
  [
    'player:spaceship:lost',
    (ctx: NotificationContext, player: Player, launched: boolean) =>
      !ctx.view.owns(player) && !ctx.hasMet(player)
        ? null
        : new Notification(
            launched ? 'Spaceship.returned' : 'Spaceship.cancelled',
            {
              player,
            }
          ),
  ],

  [
    'player:spaceship:landed',
    (ctx: NotificationContext, player: Player) =>
      !ctx.view.owns(player)
        ? null
        : new Notification('Player.spaceship-landed', {
            player,
          }),
  ],

  [
    'player:declaration-expired',
    // `by` is who ended it (#641): a treaty we broke ourselves isn't the other side's sneak attack.
    (
      ctx: NotificationContext,
      player: Player,
      declaration: Declaration,
      by: Player | null = null
    ) =>
      !ctx.view.owns(player)
        ? null
        : new Notification(
            by !== null && ctx.view.owns(by)
              ? 'Player.declaration-broken'
              : 'Player.declaration-expired',
            {
              player,
              declaration,
              enemy: declaration
                .players()
                .filter((declarationPlayer) => declarationPlayer !== player)[0],
            }
          ),
  ],

  // The first battle after a computer player dropped a peace it only pretended to keep (#2283), told as Civ1 tells it,
  //  whoever won: "Sneak attack by Babylonian forces!", with where it was.
  [
    'player:sneak-attacked',
    (ctx: NotificationContext, player: Player, enemy: Player, action: Action) =>
      !ctx.view.owns(player)
        ? null
        : // The attacker is `player`, as the text's civilization falls back to its (`Generic.civilization-name`).
          new Notification('Player.sneak-attacked', {
            player: enemy,
            ...(action instanceof Action ? placeOf(ctx, action.to()) : {}),
          }),
  ],
];

export default playerNotifications;
