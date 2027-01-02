// What a person is told of units they or others lose out of battle, under the rules that have it happen.

import Notification from '@civ-clone/ui-protocol/Notification';
import Player from '@civ-clone/core-player/Player';
import Unit from '@civ-clone/core-unit/Unit';
import { NotificationContext } from './NotificationContext';

/** Where the treasury keeps units, and not their cities, so that no city says it. */
export const unpaidUnit = (
  ctx: NotificationContext,
  unit: Unit
): Notification | null =>
  ctx.view.owns(unit.player())
    ? new Notification('Units.unpaid', { gone: unit }, true)
    : null;

/** Ours that were on somebody's land, and are no longer let. */
export const withdrawnUnits = (
  ctx: NotificationContext,
  player: Player,
  holder: Player
): Notification | null =>
  ctx.view.owns(player)
    ? new Notification('Units.withdrawn', { player: holder }, true)
    : null;

/** Those who couldn't defend themselves, taken or destroyed: both sides are told, in one notice for those taken and one for the rest. */
export const capturedUnits = (
  ctx: NotificationContext,
  by: Unit,
  {
    from,
    captured,
    destroyed,
  }: { from: Player; captured: string[]; destroyed: string[] }
): Notification[] | null => {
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
            'Units',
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
};
