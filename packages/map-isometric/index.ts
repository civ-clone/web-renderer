import {
  GridOverview,
  registerOverview,
} from '@civ-clone/ui-map/lib/overviewFor';
import Minimap from './Minimap';
import Overview from './Overview';
import './projection';

// The staggered isometric grid, made drawable (#97): the page loads this for the map to draw isometric tilesets. It is
//  offered, and a save on it loads, once one is installed too (`supportedTopologies`, `drawnTopologies`): Civ2's,
//  once its art has been imported.

/** The isometric grid's minimap: the world a flat brick a tile in staggered rows, and the map's box over it. */
export const isoOverview: GridOverview = {
  layer: Overview,
  minimap: Minimap,
};

registerOverview('staggered-iso', isoOverview);
