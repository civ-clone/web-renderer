import { Map } from '../components/Map';
import { Registry } from '@civ-clone/ui-platform/lib/registry';

/**
 * The 2D map's own layers, bottom to top, that a game's plugin's layer can go above: the land, the fog, the yields
 *  (`y`), the units and cities (in the order the art stacks them), the city names, and the active unit.
 */
export const mapLayerPlaces = [
  'landscape',
  'fog',
  'yields',
  'units',
  'cities',
  'cityNames',
  'activeUnit',
] as const;

export type MapLayerPlace = (typeof mapLayerPlaces)[number];

/**
 * A layer a game's plugin adds to the 2D map (#166), such as each city's religion. `layer` is a `Map` (from
 *  `@civ-clone/ui-map/components/Map`) that draws its tiles as the map's own layers do, made with the map's world,
 *  scale and tile size. It goes just above the map's own layer `above`; plugins' layers above the same one are in
 *  `order`, lowest first. The 3D map doesn't draw them.
 */
export type MapLayer = {
  above: MapLayerPlace;
  layer: typeof Map;
  order: number;
};

export const mapLayers = new Registry<MapLayer>(
  'map layer',
  (entry, id): void => {
    const { above, layer, order } = (entry ?? {}) as Partial<MapLayer>;

    if (!mapLayerPlaces.includes(above as MapLayerPlace)) {
      throw new TypeError(`${id} must go above one of ${mapLayerPlaces}.`);
    }

    if (
      typeof layer !== 'function' ||
      !(layer.prototype instanceof Map || layer === Map)
    ) {
      throw new TypeError(`${id}'s layer must be a Map.`);
    }

    if (!Number.isFinite(order)) {
      throw new TypeError(`${id}'s order must be a number.`);
    }
  }
);

/**
 * The map's own layers with the plugins' put in, each above its place: `own` names each of the map's own layers'
 *  place, in the order they're stacked.
 */
export const withPluginLayers = (
  own: [MapLayerPlace | null, typeof Map][]
): (typeof Map)[] => {
  const entries = mapLayers
    .entries()
    .map(([, entry]) => entry)
    .sort((a, b) => a.order - b.order);

  return own.flatMap(([place, layer]) => [
    layer,
    ...entries
      .filter((entry) => place !== null && entry.above === place)
      .map((entry) => entry.layer),
  ]);
};

export default mapLayers;
