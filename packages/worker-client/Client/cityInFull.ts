// A city sent once, in full, as its owner sees it: what a Diplomat's investigation opens (#58), and what a watcher
//  opens by clicking a city of a civilisation they watch (#613). Nothing else of its owner's goes with it: players are
//  sent as their civilization, and other cities and every unit as the wrappers the map has for them; and nothing the
//  plugins keep for its owner alone.

import AdditionalDataRegistry, {
  instance as additionalDataRegistryInstance,
} from '@civ-clone/core-data-object/AdditionalDataRegistry';
import City from '@civ-clone/core-city/City';
import Player from '@civ-clone/core-player/Player';
import Unit from '@civ-clone/core-unit/Unit';
import { ObjectMap } from '@civ-clone/core-data-object/DataObject';
import UnknownCity from '../UnknownObjects/City';
import UnknownUnit from '../UnknownObjects/Unit';
import { ClientContext } from './ClientContext';
import { contributedOwnerOnlyCityKeys } from '../contributions';
import foreignForViewer from './foreignForViewer';

export type CityInFullContext = Pick<
  ClientContext,
  // What is known of each square.
  | 'view'
  // What the player may see, which the city's tiles go through.
  | 'dataFilter'
>;

export const cityInFull = (city: City, ctx: CityInFullContext): ObjectMap => {
  const playerWorld = ctx.view.world(),
    // Tiles as the player knows them, in full, as nothing else is sent with it, and `Busy` by name.
    otherwise = ctx.dataFilter(undefined, { tilesInFull: true }),
    // One wrapper per unit and city, so each is the same object wherever it appears.
    wrappers = new Map<Unit | City, UnknownUnit | UnknownCity>(),
    wrap = (object: Unit | City, make: () => UnknownUnit | UnknownCity) => {
      if (!wrappers.has(object)) {
        wrappers.set(object, make());
      }

      return wrappers.get(object)!;
    };

  // Not what only its own player is sent (#166), of the plugins': what it can buy with its player's faith, say. Never
  //  read, so nothing it holds goes with it either.
  const ownerOnly = new Set(contributedOwnerOnlyCityKeys()),
    additionalData =
      ownerOnly.size === 0
        ? additionalDataRegistryInstance
        : new AdditionalDataRegistry();

  if (additionalData !== additionalDataRegistryInstance) {
    // What would be read of this city, by its own class: a subclass's entries too.
    const forCity = additionalDataRegistryInstance.getByType(
      city.sourceClass()
    );

    additionalDataRegistryInstance
      .entries()
      .filter((data) => !(ownerOnly.has(data.key()) && forCity.includes(data)))
      .forEach((data) => additionalData.register(data));
  }

  const map = city.toPlainObject((object: any) => {
    if (object === city) {
      return object;
    }

    if (object instanceof Player) {
      return {
        _: 'Player',
        id: object.id(),
        civilization: object.civilization(),
        // The city screen's map is laid out in the world's dimensions, on its grid.
        world: {
          height: playerWorld.height(),
          topologyId: playerWorld.topologyId(),
          width: playerWorld.width(),
        },
      };
    }

    if (object instanceof Unit) {
      return wrap(object, () => UnknownUnit.fromUnit(object));
    }

    if (object instanceof City) {
      // As this view may know it (plugin-culture#4), as the filter sends it.
      return wrap(object, () =>
        ctx.view.owns(object.player())
          ? UnknownCity.fromCity(object)
          : foreignForViewer(UnknownCity.fromCity(object), ctx.view)
      );
    }

    return otherwise(object);
  }, additionalData);

  return map;
};

export default cityInFull;
