import { isSeen } from '@civ-clone/ui-client/lib/tileFacts';
import { Attribute, Tile } from '@civ-clone/ui-protocol/types';
import { Projection, Size } from '../lib/projection';
import { Map } from './Map';
import StaggeredOverviewProjection from '../lib/StaggeredOverviewProjection';
import { terrainColour } from '../lib/overview';

/**
 * The whole world of a staggered grid, the isometric or the hexagonal, at a few pixels a tile, for the minimap: one
 * flat brick a tile, in the map's staggered rows (`StaggeredOverviewProjection`), so the overview has the shape of the
 * map it stands for. Plotting the storage grid as squares, as the square overview does, would draw a 40 × 100
 * isometric world twice as tall as it looks. Each grid says how big its bricks are (`tileSize`), so they have the shape
 * of its rows.
 *
 * The canvas is one world across, `W` bricks, not the half brick more the world's own size has: the last brick of each
 * odd row runs off the right edge and comes back on the left, as the map does across its seam. On a world with edges
 * east and west (#2354) nothing comes back, so the canvas is that half brick wider and each brick is drawn once. Down,
 * it is the rows' height, as nothing reaches past a row.
 *
 * Like the square overview, it ignores the portal's viewport, scale and pole lock, is never composited onto the map,
 * and rides in the portal's layer list only so `build()` feeds it tile updates.
 */
export abstract class StaggeredOverview extends Map {
  #projection: Projection | null = null;

  constructor(...args: ConstructorParameters<typeof Map>) {
    super(...args);

    this.setCanvasSize();

    // It ignores viewports, so it draws the world it was given now, or a loaded game's minimap stays black (#270).
    this.render();
  }

  override composited(): boolean {
    return false;
  }

  protected override projection(): Projection {
    if (this.#projection === null) {
      // The overview shows the world whole, so over the poles is nothing to it, but an edge east and west is: there
      //  the last brick of an odd row stays where it is, rather than coming back on the left (#2354).
      this.#projection = new StaggeredOverviewProjection(
        this.tileSize(),
        this.world(),
        true,
        this.world().wrapsX?.() ?? true
      );
    }

    return this.#projection;
  }

  // Bricks stay in their own box, and the canvas is a world across, so nothing reaches past a tile.
  protected override overhang(): number {
    return 0;
  }

  protected override setCanvasSize(): void {
    const projection = this.projection();

    // A world across where it goes round, and the half brick more its odd rows reach where it has edges.
    this.canvas().width =
      projection.wrapPeriod().x ?? projection.worldSize().width;
    this.canvas().height = projection.worldSize().height;
  }

  override setViewport(): void {}

  override setScale(): void {}

  // Nor the map's art (#1118): its bricks are the terrain's colours, not its sprites.
  override retile(): void {}

  override setWrapVertical(): void {}

  // The overview's own brick, whatever the portal's scale and tile size: its grid's.
  abstract override tileSize(): Size;

  protected override drawTile(
    tile: Tile,
    offsetX: number,
    offsetY: number
  ): void {
    const { width, height } = this.tileSize(),
      context = this.context();

    // Unexplored draws nothing, so how much of the world is still dark reads at a glance.
    if (!isSeen(tile)) {
      return;
    }

    context.fillStyle = terrainColour(tile);
    context.fillRect(offsetX, offsetY, width, height);

    if (tile.city === null) {
      return;
    }

    // Cities take the owner's colour, as on the square overview.
    const [colours] = tile.city.player.civilization.attributes.filter(
      (attribute: Attribute) => attribute.name === 'colors'
    ) as { value: string[] }[];

    if (!colours) {
      return;
    }

    context.fillStyle = colours.value[0]!;
    context.fillRect(offsetX, offsetY, width, height);
  }
}

export default StaggeredOverview;
