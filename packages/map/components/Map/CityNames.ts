import { Tile } from '@civ-clone/ui-protocol/types';
import { Map } from '../Map';
import { Reach } from '../../lib/projection';
import { Rect } from '../../lib/viewport';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { imageSize } from '@civ-clone/ui-assets/lib/imageSize';
import citySprite from '@civ-clone/ui-assets/lib/citySprite';
import { resolveAnchor } from '@civ-clone/ui-assets/lib/spriteAnchors';
import {
  DrawnPlateBadge,
  plateBadgeCount,
} from '@civ-clone/ui-client/lib/cityPlateBadges';
import { drawPlateBadge } from '../../lib/drawPlateBadge';
import { cityPlateSummary } from '../../lib/cityPlate';

const disorderIconPath = 'city/people_unhappy_m';

export class CityNames extends Map {
  // The tiles a label was last drawn for, as `x,y`, each with what it says (`bannerKey`): an update has to clear the
  //  label of a city that has gone, and needn't touch a tile that has no city and had none, or whose banner says what it
  //  did (#1236). `null` where that isn't known of the whole of it: a layer that can't say, or a scroll or a neighbour's
  //  redraw that drew only a part of it.
  #labelled: globalThis.Map<string, string | null> = new globalThis.Map();
  // While every label is drawn whole, rather than a region of the canvas; and the tiles an update draws whole.
  #whole: boolean = false;
  #updating: Set<string> = new Set();

  override render(tiles: Tile[] = this.visibleTiles()): void {
    this.#labelled.clear();
    this.#whole = true;

    try {
      super.render(tiles);
    } finally {
      this.#whole = false;
    }
  }

  // A label is wider than its tile and overlaps its neighbours' labels, so it is redrawn as a region (`reach()`): the
  //  labels it overlaps are cleared and drawn again with it, rather than drawn over themselves (#486).
  override update(tilesToUpdate: Tile[]): void {
    const changed = tilesToUpdate.filter(({ x, y }: Tile) => {
      const tile = this.world().get(x, y);

      if (!tile.city) {
        return this.#labelled.has(`${x},${y}`);
      }

      const key = this.#keyOf(tile);

      return key === null || this.#labelled.get(`${x},${y}`) !== key;
    });

    this.#updating = new Set(changed.map(({ x, y }: Tile) => `${x},${y}`));

    try {
      super.update(changed);
    } finally {
      this.#updating.clear();
    }

    // Only once its label has been cleared. A redraw that comes first, a scroll before the update reaches the map,
    //  finds the city gone and draws nothing there, but clears only its own part of the label.
    changed.forEach(({ x, y }: Tile) => {
      if (!this.world().get(x, y).city) {
        this.#labelled.delete(`${x},${y}`);
      }
    });
  }

  protected override drawTile(
    tile: Tile,
    offsetX: number,
    offsetY: number
  ): void {
    if (!tile.city) {
      const at = `${tile.x},${tile.y}`;

      // Its city has gone, and a part of its label may have been cleared: the same city back is drawn whole again.
      if (this.#labelled.has(at)) {
        this.#labelled.set(at, null);
      }

      return;
    }

    this.labelling(tile, () => this.#drawLabel(tile, offsetX, offsetY));
  }

  /**
   * `tile`'s city's banner on its own, for a map that places it itself (the 3D map, docs/3d-renderer.md §7.5): laid out
   *  as this layer lays it on the map, and painted on this layer's canvas, sized to it, with `density` of the canvas's
   *  pixels to each of the map's, its top left at the canvas's. Its size in the canvas's pixels, and how far across it
   *  the middle of its square is. Nothing, for a layer that draws no banner: the classic label is placed by the 2D
   *  map's city sprite, which another map doesn't draw.
   */
  paintBanner(
    tile: Tile,
    density: number = 1
  ): { width: number; height: number; centre: number } | null {
    return null;
  }

  /**
   * What `tile`'s city's banner says, as `paintBanner` would paint it now, to tell when it's to be painted again: the
   *  same for the same banner. Nothing, for a layer that draws no banner.
   */
  bannerKey(tile: Tile): string | null {
    return null;
  }

  // `draw`s a city's label or banner, noting that the tile has one, which an update has to clear if the city goes, and
  //  what it says. Drawn as a part of a region, it's only known to say the same all over if it said this before; and one
  //  that couldn't be drawn isn't known at all, so its next update tries again.
  protected labelling(tile: Tile, draw: () => void): void {
    const at = `${tile.x},${tile.y}`,
      key = this.#keyOf(tile),
      whole =
        this.#whole || this.#updating.has(at) || this.#labelled.get(at) === key;

    this.#labelled.set(at, null);

    draw();

    this.#labelled.set(at, whole ? key : null);
  }

  // `bannerKey`, or unknown where it can't be worked out: one city mustn't stop the rest (#32), and drawing it says why.
  #keyOf(tile: Tile): string | null {
    try {
      return this.bannerKey(tile);
    } catch {
      return null;
    }
  }

  // A label is centred on its tile and much wider than it, so a city several tiles off the canvas can still have its
  //  name reach on to it, and the region an update clears has to be as wide as the widest name. The widest in the city
  //  lists, "Augusta Praetoria Salassorum" and "Raurkela Industrial Township" (28 characters), reach about three
  //  and a quarter tiles past their tile in a bold sans-serif at the tileset's size; four leaves room for a wider
  //  system font. Tiles across, as names run across. Past that, room for each badge a game's plugins put on the plate
  //  (`cityPlateBadges`), as wide as it's drawn with the gap before it, and the gap after the name: the whole row, as
  //  the classic label puts it all after the name, where the banner puts half of it either side of its middle.
  protected override overhang(): number {
    const badges = plateBadgeCount();

    return (
      this.tileSize().width * 4 +
      (badges === 0
        ? 0
        : Math.ceil(
            badges * (this.#fontSize() + this.scale()) + this.scale() * 2
          ))
    );
  }

  // As far as a label can reach past its tile: the overhang either side, and from the top of the size to the bottom of
  //  the name, which hangs below the tile. Generous rather than measured: the text is taken to rise a scale step more
  //  than the font size, and to fall two below its baseline, with a pixel more each way for rounding, so the region
  //  never crops a glyph. The unhappy citizen in place of the size, a citizen no taller than the tile drawn a scale
  //  step down, ends well above the name; its image isn't looked at here, as it is only drawn for a city in disorder.
  //  A size written at its city sprite's own anchor (Civ2's) starts somewhere on the sprite, which is no higher than
  //  the sprite's top and no lower than the tile's bottom, and hangs a font size below that.
  protected override reach(): Reach {
    const reach = super.reach(),
      overhang = this.overhang(),
      scale = this.scale(),
      fontSize = this.#fontSize(),
      { height } = this.projection().footprint(),
      { digitBaseline, nameBaseline } = this.#anchor(0, 0),
      spriteTop = Math.min(0, (this.tileset().cities.anchor?.y ?? 0) * scale),
      [top, bottom] =
        this.tileset().cities.labels.size === undefined
          ? [
              digitBaseline - fontSize - scale * 3,
              Math.max(nameBaseline + scale * 2, height + scale),
            ]
          : [
              Math.min(digitBaseline - fontSize, spriteTop) - scale * 3,
              Math.max(nameBaseline + scale * 2, height + fontSize + scale * 2),
            ];

    return {
      top: reach.top + Math.max(0, Math.ceil(-top) + 1),
      right: reach.right + overhang,
      bottom: reach.bottom + Math.max(0, Math.ceil(bottom - height) + 1),
      left: reach.left + overhang,
    };
  }

  // Where the unhappy citizen goes in place of the size, where the tileset puts it: Civ1's is one pixel in from the
  //  centre of the city square, and one down, as Civ1 draws a city in civil disorder (CivOne's `Icons.City` puts it
  //  at 5, 1).
  #disorderIcon(offsetX: number, offsetY: number): Rect {
    const scale = this.scale(),
      { x, y } = this.tileset().cities.labels.disorderIcon,
      [width, height] = imageSize(this.getInterfaceImage(disorderIconPath)).map(
        (dimension) => dimension * scale
      );

    return {
      x: Math.floor(offsetX + x * scale),
      y: Math.floor(offsetY + y * scale),
      width: Math.ceil(width!),
      height: Math.ceil(height!),
    };
  }

  #drawLabel(tile: Tile, offsetX: number, offsetY: number): void {
    const scale = this.scale(),
      { name, size, disorder, badges } = cityPlateSummary(tile.city!),
      { centreX, digitBaseline, nameBaseline } = this.#anchor(offsetX, offsetY),
      sizeAt = this.#sizeAt(tile, offsetX, offsetY),
      sizeText = localeProvider.number(size);

    // In civil disorder the size gives way to an unhappy citizen. Centred on the tile with the name, or from where its
    //  city sprite has it (`#sizeAt`).
    const lines: [string, number][] = [[name, nameBaseline]];
    let sizeLine: [string, number, number] | null = null;

    if (disorder) {
      const { x, y } = this.#disorderIcon(offsetX, offsetY);

      this.putImage(this.getInterfaceImage(disorderIconPath), x, y);
    } else if (sizeAt === null) {
      lines.unshift([sizeText, digitBaseline]);
    } else {
      sizeLine = [sizeText, sizeAt.x, sizeAt.y + this.#fontSize()];
    }

    this.#applyFont();

    this.context().fillStyle = 'black';
    lines.forEach(([text, baseline]) =>
      this.context().fillText(text, centreX + scale, baseline)
    );
    this.context().fillStyle = 'white';
    lines.forEach(([text, baseline]) =>
      this.context().fillText(text, centreX, baseline - scale)
    );

    this.#drawPlateBadges(badges, centreX, nameBaseline, name);

    if (sizeLine !== null) {
      const [text, x, baseline] = sizeLine;

      this.context().textAlign = 'left';
      this.context().fillStyle = 'black';
      this.context().fillText(text, x + scale, baseline);
      this.context().fillStyle = 'white';
      this.context().fillText(text, x, baseline - scale);
    }
  }

  // The plugins' badges (`cityPlateBadges`) in a row after the name, each a disc as tall as the label's text: the label
  //  is the size and the name alone, so they go where they're read with the name.
  #drawPlateBadges(
    badges: DrawnPlateBadge[],
    centreX: number,
    nameBaseline: number,
    name: string
  ): void {
    if (badges.length === 0) {
      return;
    }

    const context = this.context(),
      scale = this.scale(),
      size = this.#fontSize(),
      start =
        centreX + Math.ceil(context.measureText(name).width / 2) + scale * 2,
      top = nameBaseline - scale - Math.round(size * 0.85);

    badges.forEach((badge, index) => {
      const image =
          badge.icon === undefined ? null : this.getInterfaceImage(badge.icon),
        [width = 0, height = 0] = image === null ? [] : imageSize(image);

      drawPlateBadge(
        context,
        badge,
        {
          x: start + index * (size + scale),
          y: top,
          width: size,
          height: size,
        },
        {
          edge: '#000000',
          image: image === null ? null : { source: image, width, height },
        }
      );
    });
  }

  // Where a city's size starts, top left, for a tileset whose city sprites each say where theirs goes (`labels.size`,
  //  Civ2's): the sprite's anchor, from where the city's sprite is drawn. `null` for one that writes the size at a part
  //  of the tile (Civ1's), or a sprite without the anchor, whose size is written there too.
  #sizeAt(
    tile: Tile,
    offsetX: number,
    offsetY: number
  ): { x: number; y: number } | null {
    const tileset = this.tileset(),
      { anchor = { x: 0, y: 0 }, labels } = tileset.cities;

    if (labels.size === undefined) {
      return null;
    }

    const at = resolveAnchor(
      tileset,
      citySprite(tileset, tile.city!),
      labels.size
    );

    if (at === null) {
      return null;
    }

    // A box city's sprite is drawn `inset` in from the tile's corner; a styles city's at its anchor alone.
    const scale = this.scale(),
      inset = tileset.cities.mode === 'box' ? tileset.cities.inset ?? 0 : 0;

    return {
      x: offsetX + (anchor.x + inset + at.x) * scale,
      y: offsetY + (anchor.y + inset + at.y) * scale,
    };
  }

  // Where a label goes on the tile's box, as parts of it, where the tileset says: Civ1's are centred across it, the
  //  size three quarters of the way down and the name hanging below it.
  #anchor(
    offsetX: number,
    offsetY: number
  ): { centreX: number; digitBaseline: number; nameBaseline: number } {
    const { width, height } = this.projection().footprint(),
      { x, sizeBaseline, nameBaseline } = this.tileset().cities.labels;

    return {
      centreX: offsetX + width * x,
      digitBaseline: offsetY + height * sizeBaseline,
      nameBaseline: offsetY + height * nameBaseline,
    };
  }

  // The tileset's label size, in px at this scale.
  #fontSize(): number {
    return this.tileset().cities.labels.fontSize * this.scale();
  }

  #applyFont(): void {
    this.context().font = `bold ${this.#fontSize()}px sans-serif`;
    this.context().textAlign = 'center';
  }
}

export default CityNames;
