import { Projection, Size, WorldDimensions } from './projection';
import { TilesetDescriptor } from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import { TopologyId } from '@civ-clone/ui-client/lib/topologyFor';

// Where the map's tiles go comes from the tileset (#92): the grid it is drawn for picks the projection, and its
//  geometry says how far apart the tiles are. The rest of the renderer asks the projection, so a tileset on another
//  grid needs a projection registered here, a minimap (`registerOverview`), and nothing else to change.
//
// Each grid's own code registers its projection (#825): the square grid's is `map-square`, the staggered isometric
//  grid's `map-isometric` (#97), and the hexagonal grid's `map-hex` (#94). The map knows none of
//  them by name, so the page chooses which grids it draws by which it loads.
//
// Nothing here or in a grid's projection draws, so a renderer of its own can use them with no canvas (#2183). A grid's
//  minimap is registered apart (`overviewFor`).

/**
 * Makes the projection for `tileset` on one grid, or throws (through `refuse`) for geometry that grid's projection
 * cannot draw.
 *
 * `tileSize` is one tile on screen, across and down: the tileset's native `tile` scaled, usually by the map's scale,
 * though a caller can ask for any size (the overview's are its own). The descriptor's geometry is in native px, so a
 * grid scales it by the same factors, each by its own axis: `columnStep`, `oddRowShift`, `anchor.x` and the left and
 * right overhang by `tileSize.width / tile.width`; `rowStep`, `anchor.y` and the top and bottom overhang by
 * `tileSize.height / tile.height`. Tiles need not be square: a staggered isometric tile is twice as wide as it is tall.
 */
export type GridProjection = (
  tileset: TilesetDescriptor,
  world: WorldDimensions,
  tileSize: Size,
  wrapVertical: boolean,
  wrapHorizontal?: boolean
) => Projection;

const grids = new Map<TopologyId, GridProjection>();

/** Makes `grid` drawable, with `projection` making its projections. A grid registered again is replaced. */
export const registerGrid = (
  grid: TopologyId,
  projection: GridProjection
): void => {
  grids.set(grid, projection);
};

/** The grids there is a projection for: a tileset drawn for any other is not offered (`supportedTopologies`). */
export const drawableGrids = (): TopologyId[] => [...grids.keys()];

/** Refuses `tileset`, saying why, rather than drawing it wrong. */
export const refuse = (tileset: TilesetDescriptor, problem: string): never => {
  throw new Error(`Tileset "${tileset.id}": ${problem}`);
};

/**
 * The projection the map draws `tileset` with, over `world`, each tile `tileSize` px across and down on screen: the
 * tileset's native tile, scaled up. `wrapVertical` is whether the world's copies go on above and below it, as over the
 * poles, and `wrapHorizontal` whether they go on to its east and west: not on an axis where the world has an edge (#2354).
 *
 * Throws for a grid there is no projection for, and for geometry its grid's projection cannot draw, so a tileset that
 * would be drawn wrong is refused instead.
 */
export const projectionFor = (
  tileset: TilesetDescriptor,
  world: WorldDimensions,
  tileSize: Size,
  wrapVertical: boolean = true,
  wrapHorizontal: boolean = true
): Projection => {
  const projection = grids.get(tileset.grid);

  // A grid nothing has registered: one whose code the page, or a suite, has not loaded.
  if (projection === undefined) {
    return refuse(
      tileset,
      `no projection is loaded for the ${tileset.grid} grid.`
    );
  }

  return projection(tileset, world, tileSize, wrapVertical, wrapHorizontal);
};

export default projectionFor;
