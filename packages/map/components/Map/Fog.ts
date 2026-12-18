import TerrainAbstract from './TerrainAbstract';
import { Tile } from '@civ-clone/ui-protocol/types';
import { fogArt } from '../../lib/tileArt';

/** The edge of what the player has seen. */
export class Fog extends TerrainAbstract {
  protected override drawTile(
    tile: Tile,
    offsetX: number,
    offsetY: number
  ): void {
    this.drawArt(fogArt(tile, this.artView(tile)), offsetX, offsetY);
  }
}

export default Fog;
