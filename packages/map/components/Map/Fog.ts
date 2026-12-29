import TerrainAbstract from './TerrainAbstract';
import { Tile } from '@civ-clone/ui-protocol/types';
import { TileArt, fogArt } from '../../lib/tileArt';

/** The edge of what the player has seen. */
export class Fog extends TerrainAbstract {
  protected override art(tile: Tile): readonly TileArt[] {
    return fogArt(tile, this.artView(tile));
  }
}

export default Fog;
