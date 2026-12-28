import { isSea } from '@civ-clone/ui-client/lib/tileFacts';
import { Coordinate, Tile, Unit } from '@civ-clone/ui-protocol/types';
import { Map, IMap } from '../Map';
import renderUnit, {
  drawUnitHitPoints,
  drawUnitStatus,
} from '@civ-clone/ui-assets/lib/renderUnit';
import { Reach } from '../../lib/projection';
import unitShown from '../../lib/unitShown';
import { DrawnAttempt } from '../../lib/MoveAttempt';
import { drawUnitMarks } from '@civ-clone/ui-client/lib/unitMarks';

export class Units extends Map implements IMap {
  #activeUnit: Unit | null = null;
  // Where the active unit has been moved to before the engine has answered (#326). Its data still puts it on the
  //  tile it left.
  #pendingTile: Coordinate | null = null;
  // The unit trying a step the rules may refuse (#968), the active one or, once it's refused, often not: drawn part of the
  //  way on the active unit's layer.
  #attempt: DrawnAttempt | null = null;

  protected override drawTile(
    tile: Tile,
    offsetX: number,
    offsetY: number
  ): void {
    const activeTile = this.activeTile();

    // The active unit's own layer draws that tile. But for one that's part of the way to another, which leaves the rest
    //  of its stack behind.
    if (
      activeTile !== null &&
      !this.#activeAttempts() &&
      activeTile.x === tile.x &&
      activeTile.y === tile.y
    ) {
      return;
    }

    // A city drawn by style (Civ2's, the hexagonal pixel art's) shows that it's occupied by a box in its player's colours
    //  (`Cities`) rather than with a unit over it, which would hide it. Civ1's box city is drawn over its units.
    if (tile.city && this.tileset().cities.mode === 'styles') {
      return;
    }

    const units = this.otherUnits(tile);

    if (units.length === 0) {
      return;
    }

    const unit = unitShown(units, null, isSea(tile) && !tile.city);

    // Only what a ship that's moving on carries (#2379).
    if (unit === null) {
      return;
    }

    const stacked = units.length > 1,
      image = this.renderUnit(unit, stacked),
      [anchorX, anchorY] = this.anchor();

    if (stacked && this.showsStackByCopy()) {
      const [stackX, stackY] = this.stackOffset();

      this.putImage(
        image,
        offsetX + anchorX + stackX,
        offsetY + anchorY + stackY
      );
    }

    this.putImage(image, offsetX + anchorX, offsetY + anchorY);

    this.drawStatus(unit, offsetX, offsetY);
  }

  /**
   * Where a unit's sprite has its top-left corner from the tile's, in px at this scale, as the tileset says: above it
   *  for a sprite taller than the tile (Civ2's 64 × 48 on 64 × 32).
   */
  protected anchor(): [number, number] {
    const { x, y } = this.tileset().units.anchor ?? { x: 0, y: 0 },
      scale = this.scale();

    return [x * scale, y * scale];
  }

  /** Whether a stack is shown by a copy of its unit behind it (Civ1's), rather than by the unit's colouring alone. */
  protected showsStackByCopy(): boolean {
    return this.tileset().units.stackOffset !== undefined;
  }

  /**
   * Writes `unit`'s busy letter over it, drawn at `offsetX`/`offsetY`, and a damaged unit's hit points (M2b), then the
   *  marks a game's plugins give it (`unitMarks`) at the tile's top right-hand corner: straight after the unit, so the
   *  next unit drawn covers them as it covers the unit.
   */
  protected drawStatus(unit: Unit, offsetX: number, offsetY: number): void {
    drawUnitHitPoints(
      this.context(),
      unit,
      offsetX,
      offsetY,
      this.scale(),
      this.nativeTileSize(),
      this.tileset()
    );

    drawUnitStatus(
      this.context(),
      unit,
      offsetX,
      offsetY,
      this.scale(),
      this.nativeTileSize(),
      this.tileset()
    );

    // As large as the busy letter's capitals, a pixel of the art at the least.
    const scale = this.scale();

    drawUnitMarks(
      this.context(),
      unit,
      offsetX,
      offsetY,
      this.nativeTileSize().width * scale,
      Math.round(
        Math.max(4, Math.round(this.tileset().units.status.fontSize * 0.75)) *
          scale
      )
    );
  }

  // The copy behind a stack reaches past the tile on the sides the tileset moves it to (Civ1's, a scale step up and
  //  left). A sprite taller than the tile reaches above it as far as its anchor puts it, which the projection's own
  //  reach already leaves room for (`validateDescriptor` holds the anchor to the geometry's overhang).
  protected override reach(): Reach {
    const reach = super.reach(),
      [anchorX, anchorY] = this.anchor(),
      [stackX, stackY] = this.stackOffset(),
      left = anchorX + stackX,
      top = anchorY + stackY;

    // The unit reaches as far up and left as its anchor or the projection's sprites do, whichever is further, and the
    //  copy behind a stack as far again as it is moved from the unit. Right and down, a sprite the size of the tile
    //  reaches past it as far as the unit or the copy is moved that way, whichever is further.
    return {
      top: Math.max(reach.top, -anchorY) + Math.max(0, -stackY),
      right: reach.right + Math.max(0, anchorX, left),
      bottom: reach.bottom + Math.max(0, anchorY, top),
      left: Math.max(reach.left, -anchorX) + Math.max(0, -stackX),
    };
  }

  /** `unit` as the tileset draws it, `stacked` when it is one of several on its square. */
  protected renderUnit(
    unit: Unit,
    stacked: boolean = false
  ): CanvasImageSource {
    return renderUnit(unit, this.tileset(), stacked);
  }

  /**
   * Where the copy behind a stack is drawn from the unit, in px at this scale, as the tileset says: nowhere, for a
   *  tileset that shows a stack by the unit's colouring alone (Civ2's back-shield).
   */
  protected stackOffset(): [number, number] {
    const { x, y } = this.tileset().units.stackOffset ?? { x: 0, y: 0 },
      scale = this.scale();

    return [x * scale, y * scale];
  }

  hasActiveUnit(): boolean {
    return this.#activeUnit !== null;
  }

  setActiveUnit(
    unit: Unit | null,
    pendingTile: Coordinate | null = null
  ): void {
    this.#activeUnit = unit;
    this.#pendingTile = unit === null ? null : pendingTile;
  }

  /** The unit trying a step drawn part of the way from now on, or none. Not drawn yet. */
  setAttempt(attempt: DrawnAttempt | null): void {
    this.#attempt = attempt;
  }

  /**
   * The unit trying a step, as its data has it now (an update can rebuild it): none once that puts it elsewhere, or it's
   *  lost.
   */
  protected attempt(): DrawnAttempt | null {
    const attempt = this.#attempt;

    if (attempt === null) {
      return null;
    }

    const unit = this.world()
      .get(attempt.from.x, attempt.from.y)
      .units.find(({ id }): boolean => id === attempt.unit.id);

    return unit === undefined ? null : { ...attempt, unit };
  }

  // Whether the active unit is the one trying a step.
  #activeAttempts(): boolean {
    const attempting = this.attempt();

    return attempting !== null && attempting.unit.id === this.#activeUnit?.id;
  }

  protected activeUnit(): Unit | null {
    return this.#activeUnit;
  }

  /** Where the active unit is drawn: the tile it is moving to, while that move is answered, or its own. */
  protected activeTile(): Coordinate | null {
    return this.#pendingTile ?? this.#activeUnit?.tile ?? null;
  }

  /**
   * The units on `tile` other than the active unit, which is drawn on its own layer: while a move is answered, the
   * tile it left still lists it. Nor one trying a step (`attempt`), drawn there too.
   */
  protected otherUnits(tile: Tile): Unit[] {
    const active = this.#activeUnit,
      attempting = this.attempt()?.unit ?? null;

    if (active === null && attempting === null) {
      return tile.units;
    }

    const isElsewhere = ({ id }: Unit): boolean =>
      (active !== null && id === active.id) ||
      (attempting !== null && id === attempting.id);

    // Every tile is drawn through here, so the list is only copied for one that holds such a unit.
    return tile.units.some(isElsewhere)
      ? tile.units.filter((unit) => !isElsewhere(unit))
      : tile.units;
  }
}

export default Units;
