import { City, Tile } from '@civ-clone/ui-protocol/types';
import { Colouring } from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import { Map } from '../Map';
import { Reach } from '../../lib/projection';
import citySprite from '@civ-clone/ui-assets/lib/citySprite';
import {
  cityStateColour,
  isCityState,
} from '@civ-clone/ui-protocol/lib/cityState';
import { imageSize } from '@civ-clone/ui-assets/lib/imageSize';
import {
  playerColours,
  replacementColours,
} from '@civ-clone/ui-assets/lib/renderUnit';
import { resolveAnchor } from '@civ-clone/ui-assets/lib/spriteAnchors';

// The occupied box drawn on a `styles` city, in native px across and down, and where it starts across the tile, as a part
//  of its width.
const occupiedBox = 6,
  occupiedAcross = 0.15;

export class Cities extends Map {
  // The city glyph is drawn the tileset's inset right of and below the tile's corner (Civ1's, a scale step). A sprite
  //  taller than the tile reaches above it as far as its anchor puts it (Civ2's), which the projection's own reach
  //  already leaves room for (`validateDescriptor` holds the anchor to the geometry's overhang).
  protected override reach(): Reach {
    const reach = super.reach(),
      inset = this.inset(),
      [anchorX, anchorY] = this.anchor();

    return {
      top: Math.max(reach.top, -anchorY),
      right: reach.right + inset + Math.max(0, anchorX),
      bottom: reach.bottom + inset + Math.max(0, anchorY),
      left: Math.max(reach.left, -anchorX),
    };
  }

  /**
   * Where a city's sprite has its top-left corner from the tile's, in px at this scale, as the tileset says: above it
   *  for a sprite taller than the tile.
   */
  protected anchor(): [number, number] {
    const { x, y } = this.tileset().cities.anchor ?? { x: 0, y: 0 },
      scale = this.scale();

    return [x * scale, y * scale];
  }

  /** How far in from the tile the player's box and the city's sprite go, in px at this scale: none but a box city's. */
  protected inset(): number {
    return (this.tileset().cities.inset ?? 0) * this.scale();
  }

  protected override drawTile(
    tile: Tile,
    offsetX: number,
    offsetY: number
  ): void {
    if (!tile.city) {
      return;
    }

    if (this.tileset().cities.mode === 'styles') {
      this.#drawStyled(tile.city, offsetX, offsetY);

      if (tile.units.length > 0) {
        this.#drawOccupied(tile.city, offsetX, offsetY);
      }

      return;
    }

    // A city in a box of the player's first colour, on one of the tileset's colour when it has units in it. A box
    //  city's colouring swaps colour keys: `validateDescriptor` refuses an overlay for one.
    const { width, height } = this.projection().footprint(),
      { sprite, occupied, colouring } = this.tileset().cities,
      replaceKeys = colouring as Extract<Colouring, { mode: 'replaceColours' }>,
      playerColour = playerColours(tile.city.player),
      inset = this.inset();

    if (tile.units.length > 0) {
      // A box city has one: `validateDescriptor` refuses it without.
      this.context().fillStyle = occupied!;
      this.context().fillRect(offsetX, offsetY, width, height);
    }

    // Every civilization has at least one colour.
    this.context().fillStyle = playerColour[0]!;
    this.context().fillRect(
      offsetX + inset,
      offsetY + inset,
      width - inset * 2,
      height - inset * 2
    );

    this.drawImage(sprite, offsetX, offsetY, {
      augment: (image) =>
        this.replaceColours(
          image,
          replaceKeys.keys,
          replacementColours(replaceKeys, playerColour)
        ),
      offsetX: inset,
      offsetY: inset,
    });

    this.#drawWalls(tile.city, offsetX, offsetY);

    if (isCityState(tile.city.player)) {
      this.#drawCityStateFrame(tile.city, offsetX, offsetY);
    }
  }

  // A city state's box is framed in black (#2299), so it's told from a civilization's whatever its colours. Over its
  //  walls, where it has them, and half as thick there, to leave them showing inside it.
  #drawCityStateFrame(city: City, offsetX: number, offsetY: number): void {
    const { width, height } = this.projection().footprint(),
      line =
        Math.max(1, Math.round(width / 16)) * (city.walled === true ? 1 : 2),
      inset = this.inset() + line / 2,
      context = this.context();

    context.strokeStyle = cityStateColour;
    context.lineWidth = line;
    context.strokeRect(
      offsetX + inset,
      offsetY + inset,
      width - inset * 2,
      height - inset * 2
    );
  }

  // A walled city's walls (#688), where the pack draws them over the city rather than in its sprite: Civ1's, the
  //  fortified unit's frame, as v474.05 draws it, last, over the box and its streets. Not recoloured. Cut off at the
  //  tile, so walls that run past it leave nothing behind when they go (#486): a frame the tile's size drawn a pixel in,
  //  as the pixel art's is, loses its last row and column.
  #drawWalls(city: City, offsetX: number, offsetY: number): void {
    const { walls } = this.tileset().cities;

    if (walls === undefined || city.walled !== true) {
      return;
    }

    const { x, y } = walls.at ?? { x: 0, y: 0 },
      { width, height } = this.projection().footprint(),
      scale = this.scale(),
      context = this.context();

    context.save();
    context.beginPath();
    context.rect(offsetX, offsetY, width, height);
    context.clip();
    this.drawImage(walls.sprite, offsetX + x * scale, offsetY + y * scale);
    context.restore();
  }

  // A `styles` city with units in it shows a small box in its player's colours, the first edged with the second (black
  //  for a civilization with one), as its units aren't drawn over it (`Units`). The box is on the left of the tile,
  //  halfway down, where the tile is its full width on every grid (a square, the isometric grid's diamond, a
  //  pointy-topped hexagon), so it stays within the tile, off the size and name the labels write across its middle. In
  //  whole pixels, so it stays crisp.
  #drawOccupied(city: City, offsetX: number, offsetY: number): void {
    const { width, height } = this.projection().footprint(),
      scale = this.scale(),
      size = occupiedBox * scale,
      x = offsetX + Math.round(width * occupiedAcross),
      y = offsetY + Math.round((height - size) / 2),
      context = this.context(),
      [fill, second = '#000'] = playerColours(city.player),
      // A city state's is edged in black, as its banner is (#2299).
      edge = isCityState(city.player) ? cityStateColour : second;

    context.fillStyle = edge;
    context.fillRect(x, y, size, size);
    // Every civilization has at least one colour.
    context.fillStyle = fill!;
    context.fillRect(x + scale, y + scale, size - scale * 2, size - scale * 2);
  }

  // A `styles` city (Civ2's): the sprite for its style, size and walls, with no box round it, and its player's flag over
  //  it, the flag's keys swapped for the player's colours, at the sprite's own anchor for it. A sprite with no such
  //  anchor has no flag drawn rather than one in the wrong place.
  #drawStyled(city: City, offsetX: number, offsetY: number): void {
    const tileset = this.tileset(),
      // A styles city's colouring is the flag's overlay: `validateDescriptor` refuses anything else for one.
      flag = tileset.cities.colouring as Extract<
        Colouring,
        { mode: 'overlay' }
      >,
      sprite = citySprite(tileset, city),
      [anchorX, anchorY] = this.anchor(),
      cityX = offsetX + anchorX,
      cityY = offsetY + anchorY,
      flagAt = resolveAnchor(tileset, sprite, flag.anchor),
      scale = this.scale();

    this.drawImage(sprite, cityX, cityY);
    // Under the flag, which stays in front.
    this.#drawWalls(city, offsetX, offsetY);

    if (flagAt === null) {
      return;
    }

    // Within the city's sprite, which is as far as `reach()` leaves room for: a flag whose anchor puts it partly past
    //  the sprite's edge is cut off there.
    const [spriteWidth, spriteHeight] = imageSize(
        this.getPreloadedImage(sprite)
      ),
      [flagWidth, flagHeight] = imageSize(this.getPreloadedImage(flag.sprite)),
      clipped =
        flagAt.x < 0 ||
        flagAt.y < 0 ||
        flagAt.x + flagWidth > spriteWidth ||
        flagAt.y + flagHeight > spriteHeight,
      context = this.context();

    if (clipped) {
      context.save();
      context.beginPath();
      context.rect(cityX, cityY, spriteWidth * scale, spriteHeight * scale);
      context.clip();
    }

    this.drawImage(flag.sprite, cityX, cityY, {
      augment: (image) =>
        this.replaceColours(
          image,
          flag.keys,
          replacementColours(flag, playerColours(city.player))
        ),
      offsetX: flagAt.x * scale,
      offsetY: flagAt.y * scale,
    });

    if (clipped) {
      context.restore();
    }
  }
}

export default Cities;
