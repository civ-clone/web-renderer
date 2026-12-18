import {
  GridOverview,
  registerOverview,
} from '@civ-clone/ui-map/lib/overviewFor';
import Minimap from './Minimap';
import Overview from './Overview';
import './projection';

// The square grid, made drawable (#825): the page loads this for the map to draw square tilesets.

/** The square grid's minimap: the world a flat square a tile, and the box the map shows drawn over it. */
export const squareOverview: GridOverview = {
  layer: Overview,
  minimap: Minimap,
};

registerOverview('square', squareOverview);
