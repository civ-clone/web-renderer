// Where a notice happened (#2283), for its "Show on map": a tile we have seen, as plain coordinates, so it can be shown
//  on the map whether or not what it's about is still there, a city lost or a unit destroyed. A tile we haven't seen
//  isn't given: the notice would tell where it is.

import { NotificationContext } from './NotificationContext';
import Notification from '@civ-clone/ui-protocol/Notification';
import Tile from '@civ-clone/core-world/Tile';

export interface Place {
  x: number;
  y: number;
}

const isTile = (tile: unknown): tile is Tile =>
  tile instanceof Object &&
  typeof (tile as Tile).x === 'function' &&
  typeof (tile as Tile).y === 'function';

/** `{ at }`, where `tile` is one we have seen, to spread into a notice's data; otherwise nothing. */
export const placeOf = (
  ctx: Pick<NotificationContext, 'hasSeen'>,
  tile: unknown
): { at?: Place } =>
  isTile(tile) && ctx.hasSeen(tile) ? { at: { x: tile.x(), y: tile.y() } } : {};

// What `thing` gives by calling its method `name`, where it has one: only the game's own objects do.
const call = (thing: unknown, name: string): unknown => {
  if (!(thing instanceof Object)) {
    return null;
  }

  const method = (thing as Record<string, unknown>)[name];

  return typeof method === 'function' ? method.call(thing) : null;
};

// The tile of what a notice's data names, a city before a unit: its city, a build's city, its unit or a goody hut.
const tilesOf = (data: Record<string, unknown>): unknown[] => [
  call(data.city, 'tile'),
  call(call(data.cityBuild, 'city'), 'tile'),
  call(data.unit, 'tile'),
  call(data.goodyHut, 'tile'),
];

/** A notice given where it happened, where it says none itself: its city's tile, or its unit's, if we have seen it. */
export const withPlace = (
  ctx: Pick<NotificationContext, 'hasSeen'>,
  notification: Notification
): Notification => {
  const data = notification.data();

  if (!(data instanceof Object) || Array.isArray(data) || 'at' in data) {
    return notification;
  }

  const place = placeOf(
    ctx,
    tilesOf(data).find((tile) => isTile(tile)) ?? null
  );

  if (place.at !== undefined) {
    data.at = place.at;
  }

  return notification;
};
