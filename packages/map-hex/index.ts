import {
  GridOverview,
  registerOverview,
} from '@civ-clone/ui-map/lib/overviewFor';
import Minimap from './Minimap';
import Overview from './Overview';
import './projection';

// The hexagonal grid, made drawable (#94): the page loads this for the map to draw hex tilesets, such as the pixel art's
//  that ships with civ.one (`@civ-clone/ui-tileset-pixelart`, #1063), and new games offer it (#1122).

/** The hexagonal grid's minimap: the world a flat brick a tile in staggered rows, and the map's box over it. */
export const hexOverview: GridOverview = {
  layer: Overview,
  minimap: Minimap,
};

registerOverview('hex-odd-r', hexOverview);
