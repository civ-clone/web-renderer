import type { Map as MapLayer } from '../components/Map';
import type { Portal } from '../components/Portal';
import type World from '@civ-clone/ui-client/lib/World';
import type { Coordinate } from '@civ-clone/ui-protocol/types';
import { TilesetDescriptor } from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import { TopologyId } from '@civ-clone/ui-client/lib/topologyFor';
import { refuse } from './projectionFor';

// A grid brings its own minimap (#867): the overview layer the whole world is drawn into, a few pixels a tile, and the
//  minimap that shows it, so the game asks for them here and names neither. Apart from its projection, which needs no
//  canvas (#2183).

/** Which tile of the world the minimap marks as the active unit's, or `null` for none. */
export type ActiveUnitMarker = () => Coordinate | null;

/** The minimap: what the game asks of it. */
export interface GridMinimap {
  /** Draws the overview again, with the viewport's box and the active unit's marker over it. */
  update(): void;
}

/**
 * A grid's overview of the whole world: `layer`, which the portal feeds tile updates like any other layer but never
 * composites onto the map, and `minimap`, which shows it on `element` and centres the map where it is clicked.
 */
export type GridOverview = {
  layer: typeof MapLayer;
  minimap: new (
    element: HTMLCanvasElement,
    world: World,
    portal: Portal,
    layer: MapLayer,
    activeUnitMarker?: ActiveUnitMarker
  ) => GridMinimap;
};

const overviews = new Map<TopologyId, GridOverview>();

/** Gives `grid` its minimap. One registered again is replaced. */
export const registerOverview = (
  grid: TopologyId,
  overview: GridOverview
): void => {
  overviews.set(grid, overview);
};

/** The overview layer and minimap `tileset`'s grid draws the whole world with. Throws for a grid with none. */
export const overviewFor = (tileset: TilesetDescriptor): GridOverview =>
  overviews.get(tileset.grid) ??
  refuse(tileset, `no minimap is loaded for the ${tileset.grid} grid.`);

export default overviewFor;
