import { ActiveUnitMarker, GridMinimap } from '../lib/overviewFor';
import { Map as MapLayer } from './Map';
import Portal from './Portal';
import { Rect } from '../lib/viewport';
import StaggeredOverviewProjection from '../lib/StaggeredOverviewProjection';
import World from '@civ-clone/ui-client/lib/World';
import { on } from '@dom111/element';

const wrap = (value: number, size: number): number =>
  ((value % size) + size) % size;

/**
 * A staggered grid's minimap, the isometric or the hexagonal: its `StaggeredOverview`, the map's viewport as a box over
 * it, and the active unit's brick flashing. A click centres the map on the brick clicked.
 *
 * A staggered grid's pixels are the world's tiles laid out by an affine map, the same on the map and on the overview,
 * so the map's viewport is a rectangle on the overview too: the map's pixels scaled by how far apart columns and rows
 * are on each, and moved up by where in its tile's box a brick is (`brickOffset`), since a brick is the middle of its
 * tile.
 */
export abstract class StaggeredMinimap implements GridMinimap {
  #activeUnitMarker: ActiveUnitMarker;
  #context: CanvasRenderingContext2D;
  #element: HTMLCanvasElement;
  #layer: MapLayer;
  #portal: Portal;
  #world: World;

  constructor(
    element: HTMLCanvasElement,
    world: World,
    portal: Portal,
    layer: MapLayer,
    activeUnitMarker: ActiveUnitMarker = () => null
  ) {
    this.#element = element;
    this.#world = world;
    this.#portal = portal;
    this.#layer = layer;
    this.#activeUnitMarker = activeUnitMarker;

    this.#context = this.#element.getContext('2d')!;

    on(this.#element, 'click', (event) => {
      // `offsetX`/`offsetY` are in the CSS size that was clicked, which is not the backing store's size.
      const [x, y] = this.tileAt(
        (event.offsetX / this.#element.offsetWidth) * this.#element.width,
        (event.offsetY / this.#element.offsetHeight) * this.#element.height
      );

      this.#portal.setCenter(x, y);
      this.update();
    });
  }

  /** The tile under a pixel of the overview's canvas, wrapped into the world. */
  tileAt(px: number, py: number): [number, number] {
    const [x, y] = this.projection().pixelToTile(px, py);

    return [
      // The nearest column of a world with edges east and west, for a click on the half brick beside an edge.
      this.#world.wrapsX?.() ?? true
        ? wrap(x, this.#world.width())
        : Math.min(Math.max(x, 0), this.#world.width() - 1),
      Math.min(Math.max(y, 0), this.#world.height() - 1),
    ];
  }

  update(): void {
    const canvas = this.#layer.canvas();

    // The layer is drawn one to one and the element is scaled by CSS.
    if (
      this.#element.width !== canvas.width ||
      this.#element.height !== canvas.height
    ) {
      this.#element.width = canvas.width;
      this.#element.height = canvas.height;
    }

    this.#context.clearRect(0, 0, canvas.width, canvas.height);
    this.#context.drawImage(canvas, 0, 0);

    this.drawActiveUnit();
    this.drawViewport();
  }

  /**
   * How far, in the overview's px, a tile's brick is below where the top of the tile's box on the map lands on the
   *  overview, for a brick `rowHeight` tall: each grid's own, as its boxes are a different number of rows tall.
   */
  protected abstract brickOffset(rowHeight: number): number;

  /** The overview's bricks, as its layer lays them out. */
  protected projection(): StaggeredOverviewProjection {
    return new StaggeredOverviewProjection(
      this.#layer.tileSize(),
      this.#world,
      true,
      this.#world.wrapsX?.() ?? true
    );
  }

  protected drawActiveUnit(): void {
    const marker = this.#activeUnitMarker();

    if (marker === null) {
      return;
    }

    // Drawn here rather than into the layer because it flashes; the caller returns `null` for the off phase.
    const projection = this.projection(),
      { width, height } = projection.footprint(),
      [px, py] = projection.tileToPixel(marker.x, marker.y),
      period = projection.wrapPeriod().x;

    this.#context.fillStyle = '#fff';

    // The last brick of an odd row runs off the right edge and comes back on the left, on a world that goes round.
    (period === null
      ? [px]
      : [px, px - period].filter((left) => left < period && left + width > 0)
    ).forEach((left) =>
      this.#context.fillRect(left, py, Math.max(1, width), Math.max(1, height))
    );
  }

  protected drawViewport(): void {
    const projection = this.projection(),
      { width: columnWidth, height: rowHeight } = projection.footprint(),
      // The world's width on the overview: how far apart its copies are, or all of it where it has edges (#2354).
      wrapsX = projection.wrapPeriod().x !== null,
      periodX = projection.wrapPeriod().x ?? projection.worldSize().width,
      periodY = this.#world.height() * rowHeight,
      viewport = this.viewport(),
      // How far apart columns and rows are on the map: the overview's bricks are as far apart in their own px.
      { x: mapColumn, y: mapRow } = this.#portal.projection().tileStep(),
      scaleX = mapColumn === 0 ? 0 : columnWidth / mapColumn,
      scaleY = mapRow === 0 ? 0 : rowHeight / mapRow,
      left = Math.floor(viewport.x * scaleX),
      // A brick is the middle of its tile's box, `brickOffset` below the box's top.
      top = Math.floor(viewport.y * scaleY - this.brickOffset(rowHeight)),
      boxLeft = wrapsX ? left : Math.max(0, left),
      // Cut to the world's columns where it has edges east and west, as to its rows below.
      boxWidth = wrapsX
        ? Math.min(Math.round(viewport.width * scaleX), periodX)
        : Math.min(left + Math.round(viewport.width * scaleX), periodX) -
          boxLeft,
      // A world that doesn't wrap over the poles is never shown past them either, whatever the portal's lock says.
      locked =
        this.#portal.lockVerticalEdges() ||
        this.#portal.projection().wrapPeriod().y === null,
      boxTop = locked ? Math.max(0, top) : top,
      boxHeight = locked
        ? Math.min(top + Math.round(viewport.height * scaleY), periodY) - boxTop
        : Math.min(Math.round(viewport.height * scaleY), periodY),
      // The world wraps, so a box that runs off one side comes back on the other: drawn from its wrapped origin, and
      //  again a world earlier on whichever axis overflows. With the poles locked it is cut to the world's rows.
      x = wrapsX ? wrap(left, periodX) : boxLeft,
      y = locked ? boxTop : wrap(boxTop, periodY),
      columns = wrapsX && x + boxWidth > periodX ? [x, x - periodX] : [x],
      rows = !locked && y + boxHeight > periodY ? [y, y - periodY] : [y];

    if (boxWidth <= 0 || boxHeight <= 0) {
      return;
    }

    this.#context.lineWidth = 1;
    this.#context.strokeStyle = '#fff';
    this.#context.fillStyle = 'rgba(255, 255, 255, .2)';

    columns.forEach((boxX) =>
      rows.forEach((boxY) => {
        this.#context.beginPath();
        this.#context.rect(boxX, boxY, boxWidth, boxHeight);
        this.#context.stroke();
        this.#context.fill();
      })
    );
  }

  /**
   * The rectangle of the world, in the map's px, that the portal shows: its canvas, at the origin the portal scrolled
   * it to, drag included. The portal doesn't say where that is, but where it puts a tile does: a tile's box on the
   * canvas is its world px less the origin.
   *
   * TODO: ask the portal for its viewport once it has a method for it, rather than working it back from `boxOf`.
   */
  protected viewport(): Rect {
    const [worldX, worldY] = this.#portal.projection().tileToPixel(0, 0),
      box = this.#portal.boxOf({ x: 0, y: 0 }),
      { width, height } = this.#portal.canvas();

    return { x: worldX - box.x, y: worldY - box.y, width, height };
  }
}

export default StaggeredMinimap;
