import { drawnFlat } from '@civ-clone/ui-client/lib/drawnTile';
import {
  CoastQuartersArt,
  CoastStripArt,
  DotArt,
  GroundCornersArt,
  TileArt,
  TileArtView,
} from '../../lib/tileArt';
import { Map, IMap } from '../Map';
import { Tile } from '@civ-clone/ui-protocol/types';
import {
  hasPreloadedImage,
  spritesGeneration,
} from '@civ-clone/ui-assets/lib/getPreloadedImage';
import DrawnTiles from '../../lib/DrawnTiles';
import tileMarksDrawn from '../../lib/tileMarksDrawn';

/** A layer of the land, that draws each tile with the pictures `art` chooses for it. */
export abstract class TerrainAbstract extends Map implements IMap {
  // What each tile was last drawn with. A tile is updated whenever anything on it changes, a unit moving over it for one,
  //  and its land is mostly what it was (#1236).
  #drawn: DrawnTiles<readonly TileArt[]> = new DrawnTiles((tile) =>
    this.art(tile)
  );
  // The sprites it was drawn from (`spritesGeneration`), as others are other pictures by the same names.
  #sprites: number = spritesGeneration();

  /** What `tile` is drawn with, in order. */
  protected abstract art(tile: Tile): readonly TileArt[];

  override render(tiles: Tile[] = this.visibleTiles()): void {
    this.#sprites = spritesGeneration();
    this.#drawn.rendering(() => super.render(tiles));
  }

  protected override drawTile(
    tile: Tile,
    offsetX: number,
    offsetY: number
  ): void {
    // Where its art couldn't be chosen, choosing it again says why.
    this.#drawn.drawing(tile, (art) =>
      this.drawArt(art ?? this.art(tile), offsetX, offsetY)
    );
  }

  override update(tilesToUpdate: Tile[]): void {
    // A tile's terrain joins up with its neighbours', so they are drawn again too, each of them once. Told apart by
    //  where they are, as the tiles an update names aren't the world's own objects and an unseen tile is a new object
    //  each time it is asked for: comparing objects drew most tiles of a whole-map update (a change of government)
    //  twice and unseen ones up to eight times, after comparing every tile with every other (#488).
    const world = this.world(),
      directions = world.topology().directions(),
      seen = new Set<string>(),
      extendedTilesToUpdate: Tile[] = [],
      // Past an edge of the world there's no tile, and nothing drawn.
      isInWorld = ({ x, y }: Tile): boolean =>
        x >= 0 && y >= 0 && x < world.width() && y < world.height(),
      add = ({ x, y }: Tile): void => {
        const tile = world.get(x, y),
          key = `${tile.x},${tile.y}`;

        if (seen.has(key) || !isInWorld(tile)) {
          return;
        }

        seen.add(key);
        extendedTilesToUpdate.push(tile);
      };

    tilesToUpdate.forEach(add);

    tilesToUpdate.forEach((tile) =>
      directions.forEach((direction) =>
        add(world.getNeighbour(tile, direction))
      )
    );

    // Sprites loaded since are drawn as they always were, wherever a tile is updated.
    const changed =
      this.#sprites === spritesGeneration()
        ? extendedTilesToUpdate.filter((tile) => this.#drawn.changed(tile))
        : extendedTilesToUpdate;

    this.#drawn.updating(changed, () => super.update(changed));
  }

  /** What the pictures of `tile` are chosen by (`tileArt`): this layer's tileset, and the world round it. */
  protected artView(tile: Tile): TileArtView {
    const world = this.world(),
      topology = world.topology(),
      tileset = this.tileset();

    return {
      tileset,
      directions: topology.directions(),
      edgeDirections: topology.edgeDirections(),
      neighbour: (direction) => drawnFlat(world.getNeighbour(tile, direction)),
      hasSprite: (name) => hasPreloadedImage(name, tileset),
      mark: () => tileMarksDrawn(tile, tileset).sprite,
    };
  }

  /** Draws `art` for the tile whose box is at `offsetX`, `offsetY`, in its order. */
  protected drawArt(
    art: readonly TileArt[],
    offsetX: number,
    offsetY: number
  ): void {
    const scale = this.scale();

    [offsetX, offsetY] = this.anchored(offsetX, offsetY);

    art.forEach((piece): void => {
      if ('sprite' in piece) {
        this.drawImage(
          piece.sprite,
          offsetX + piece.x * scale,
          offsetY + piece.y * scale
        );
      } else if ('dot' in piece) {
        this.drawDot(piece, offsetX, offsetY);
      } else if ('ground' in piece) {
        this.drawGround(piece, offsetX, offsetY);
      } else {
        this.drawCoast(piece, offsetX, offsetY);
      }
    });
  }

  /** Draws a coast put together from pieces: only the layer with the land has any. */
  protected drawCoast(
    _art: CoastStripArt | CoastQuartersArt,
    _offsetX: number,
    _offsetY: number
  ): void {}

  /** Draws a ground of the pictures that meet on the tile: only the layer with the land has any. */
  protected drawGround(
    _art: GroundCornersArt,
    _offsetX: number,
    _offsetY: number
  ): void {}

  /**
   * Where a tile-sized sprite's top-left corner goes for the tile whose box is at `offsetX`, `offsetY`: moved by the
   *  tileset's `geometry.anchor`, at this layer's scale. Nothing for Civ1's and Civ2's scenery, whose sprites are their
   *  tiles' size and fill their boxes; the terrain layers apply it once a tile, so a pack whose scenery sits otherwise
   *  in its tiles is drawn where it says.
   */
  protected anchored(offsetX: number, offsetY: number): [number, number] {
    const { x, y } = this.tileset().geometry.anchor,
      scale = this.scale();

    return [offsetX + x * scale, offsetY + y * scale];
  }

  /** A square of `dot`'s colour, `size` native px across, in the middle of the tile. */
  protected drawDot(
    { dot, size }: DotArt,
    offsetX: number,
    offsetY: number
  ): void {
    const side = size * this.scale(),
      { width, height } = this.tileSize(),
      centerX = Math.floor(width / 2) - Math.floor(side / 2),
      centerY = Math.floor(height / 2) - Math.floor(side / 2);

    this.context().fillStyle = dot;
    // `rect()` without a `beginPath()` appends to the path the last tile
    // left behind, so every `fill()` used to re-fill every dot drawn so far.
    this.context().beginPath();
    this.context().rect(offsetX + centerX, offsetY + centerY, side, side);
    this.context().fill();
  }
}

export default TerrainAbstract;
