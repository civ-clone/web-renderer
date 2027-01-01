// Another player's city as one player is sent it (plugin-culture#4): the plugins' fields narrowed to what that player
//  may know (`ForeignCityField.forViewer`), such as a rival's territory on the tiles they have seen. The stand-in a city
//  is sent as (`unknownCityOf`) is one for every player, holding what each field read as the city was last seen, so the
//  narrowing is made on the way out, for each player, and never kept on it.

import { DataObject } from '@civ-clone/core-data-object/DataObject';
import Player from '@civ-clone/core-player/Player';
import Tile from '@civ-clone/core-world/Tile';
import UnknownCity from '../UnknownObjects/City';
import { View } from './View';
import {
  ForeignNarrowing,
  ForeignValue,
  ForeignViewer,
  contributedForeignCityNarrowing,
  plainData,
} from '../contributions';

// The stand-ins as each view is sent them, by the view: so one view's are never another's, and the same object goes
//  each time to the same view, as the stand-in does. Made afresh when what's narrowed changes (a plugin contributes).
let narrowedFor: ReadonlyMap<string, ForeignNarrowing> | null = null,
  narrowed: WeakMap<View, WeakMap<UnknownCity, UnknownCity>> = new WeakMap();

// Those made here, which are never narrowed again.
const made: WeakSet<object> = new WeakSet();

// The stand-ins each view has been sent, narrowed or not.
const sent: WeakMap<View, WeakSet<UnknownCity>> = new WeakMap();

/**
 * Whether `view` has been sent `standIn`, narrowed or as it is: by itself, as one of a payload's objects, or as what another
 *  refers to, a unit's home say. The stand-ins are every client's in the worker (each seat's in a network game), so one
 *  another view was sent says nothing of this one.
 */
export const wasSentTo = (standIn: UnknownCity, view: View): boolean =>
  sent.get(view)?.has(standIn) ?? false;

/** Whether `standIn` is one already narrowed for a view. */
export const isNarrowedForViewer = (standIn: UnknownCity): boolean =>
  made.has(standIn);

// The player `view` is as a plugin's narrowing sees them: the tiles they know of, as the view's world has them.
const viewerOf = (view: View, standIn: UnknownCity): ForeignViewer => ({
  seen: (x: number, y: number): boolean => {
    try {
      const tile: Tile | undefined = standIn.tile().map().get(x, y);

      return tile !== undefined && tile !== null && view.tile(tile) !== null;
    } catch {
      return false;
    }
  },
  owns: (player: Player): boolean => view.owns(player),
});

/**
 * Whether `standIn`, as last seen, has a narrowed field that says something of the tile at `x`, `y`
 *  (`ForeignCityField.onTile`): one a player has just seen, so the city goes to them again.
 */
export const narrowedOnTile = (
  standIn: UnknownCity,
  x: number,
  y: number
): boolean =>
  [...contributedForeignCityNarrowing()].some(([key, { onTile }]) => {
    if (onTile === undefined) {
      return false;
    }

    try {
      const value = (standIn as unknown as Record<string, () => ForeignValue>)[
        key
      ]?.();

      return value !== undefined && onTile(value, x, y);
    } catch (error) {
      console.error(
        `A plugin couldn't say whether '${key}' of another player's city is about a tile:`,
        error
      );

      return false;
    }
  });

/**
 * `standIn` as `view` is sent it: itself, where no plugin narrows a field; otherwise one that reads as it does but for
 *  the narrowed fields, each read from it and narrowed for `view` as it's read, so it is always the stand-in's latest.
 *  A narrowing that fails sends nothing for its field rather than all of it.
 *
 * It's only for sending: `toPlainObject` (the filter's walk, or called on it) reads it narrowed, and its own keys,
 *  `in` and property descriptors are the stand-in's, with the narrowed values. Anything else of it is the stand-in's.
 */
export const foreignForViewer = (
  standIn: UnknownCity,
  view: View
): UnknownCity => {
  const narrowing = contributedForeignCityNarrowing();

  if (made.has(standIn)) {
    return standIn;
  }

  const sentTo = sent.get(view) ?? new WeakSet();

  sent.set(view, sentTo.add(standIn));

  if (narrowing.size === 0) {
    return standIn;
  }

  if (narrowedFor !== narrowing) {
    narrowedFor = narrowing;
    narrowed = new WeakMap();
  }

  let forView = narrowed.get(view);

  if (forView === undefined) {
    forView = new WeakMap();
    narrowed.set(view, forView);
  }

  const existing = forView.get(standIn);

  if (existing !== undefined) {
    return existing;
  }

  const viewer = viewerOf(view, standIn),
    target = standIn,
    // A narrowed field's value for the view, read from the stand-in as it is now.
    narrowedValue =
      (key: string, { forViewer }: ForeignNarrowing, read: Function) =>
      (): ForeignValue => {
        try {
          return plainData(forViewer(read.call(target), viewer));
        } catch (error) {
          console.error(
            `A plugin couldn't say what '${key}' another player's city shows this player:`,
            error
          );

          return null;
        }
      },
    get = (property: string | symbol): unknown => {
      const field =
          typeof property === 'string' ? narrowing.get(property) : undefined,
        value = Reflect.get(target, property, target);

      if (field !== undefined && typeof value === 'function') {
        return narrowedValue(property as string, field, value);
      }

      // Walked from the proxy, so what it reads is narrowed, with no filter given as with one.
      if (property === 'toPlainObject') {
        return DataObject.prototype.toPlainObject.bind(proxy);
      }

      // The stand-in's own methods read its private fields, which only it has.
      return typeof value === 'function' ? value.bind(target) : value;
    },
    // Over an empty object of the stand-in's class, not the stand-in itself: a plugin's field is a read-only property
    //  of the stand-in's own, which a proxy of it would have to give as it is. So every property the proxy says it has
    //  is configurable, as the empty object has none of its own to hold it to.
    proxy: UnknownCity = new Proxy(
      Object.create(Object.getPrototypeOf(standIn)),
      {
        get: (_, property) => get(property),
        has: (_, property) => Reflect.has(target, property),
        ownKeys: () => Reflect.ownKeys(target),
        getOwnPropertyDescriptor: (_, property) => {
          const descriptor = Reflect.getOwnPropertyDescriptor(target, property);

          return descriptor === undefined
            ? undefined
            : 'value' in descriptor
            ? { ...descriptor, value: get(property), configurable: true }
            : { ...descriptor, configurable: true };
        },
      }
    );

  made.add(proxy);
  forView.set(standIn, proxy);

  return proxy;
};

export default foreignForViewer;
