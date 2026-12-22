import { City, Tile } from '@civ-clone/ui-protocol/types';
import { CityNames } from '@civ-clone/ui-map/components/Map/CityNames';
import { Reach } from '@civ-clone/ui-map/lib/projection';
import { Rect } from '@civ-clone/ui-map/lib/viewport';
import cityPlate, {
  CityPlate,
  cityPlateSummary,
} from '@civ-clone/ui-map/lib/cityPlate';
import { drawnSpriteImage } from '@civ-clone/ui-assets/lib/interfaceArt';
import { groupIcons } from '@civ-clone/ui-assets/lib/groupIcons';
import { imageSize } from '@civ-clone/ui-assets/lib/imageSize';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { playerColours } from '@civ-clone/ui-assets/lib/renderUnit';
import { readableOn } from '@civ-clone/ui-widgets/lib/contrast';
import {
  cityStateColour,
  isCityState,
} from '@civ-clone/ui-protocol/lib/cityState';
import { drawHoldGlyph } from '@civ-clone/ui-platform/lib/glyphs';
import {
  DrawnPlateBadge,
  plateBadgesKey,
} from '@civ-clone/ui-client/lib/cityPlateBadges';
import { drawPlateBadge } from '@civ-clone/ui-map/lib/drawPlateBadge';

// The cities on the map under the new interface (#747): a banner below each city's square, as Civ V draws them, so the
//  empire reads without opening anything. The theme says which, through `--ui-city-banner`: `full` draws the banner,
//  `label` the name and size `CityNames` draws, so the Civ1-classic theme keeps today's look. Everything a banner says
//  is what the city's data carries: a city seen in full (your own) shows what it's building and how it grows, a rival's
//  only its size and name (#274).

const disorderIconPath = 'city/people_unhappy_m',
  celebratingIconPath = 'city/people_happy_m',
  productionIconPath = groupIcons.Production;

// What the banners take from the theme's tokens, read from the page's root when the layer draws.
export type BannerStyle = {
  // `full` for the banner, anything else for the classic label.
  form: string;
  background: string;
  foreground: string;
  edge: string;
  radius: number;
  family: string;
  weight: string;
  food: string;
  short: string;
  track: string;
  // The inks a badge's size is written in where its civilization's second colour doesn't read on its first.
  light: string;
  shade: string;
};

const token = (style: CSSStyleDeclaration, name: string): string =>
  style.getPropertyValue(name).trim();

/** The banners' tokens as the page's stylesheet sets them now. */
export const readBannerStyle = (
  root: HTMLElement = document.documentElement
): BannerStyle => {
  const style = getComputedStyle(root);

  return {
    form: token(style, '--ui-city-banner'),
    background: token(style, '--ui-city-banner-bg'),
    foreground: token(style, '--ui-city-banner-fg'),
    edge: token(style, '--ui-city-banner-edge'),
    radius: parseFloat(token(style, '--ui-city-banner-radius')) || 0,
    family: token(style, '--ui-city-banner-family') || 'sans-serif',
    weight: token(style, '--type-strong-weight') || 'bold',
    food: token(style, '--y-food'),
    short: token(style, '--y-short'),
    track: token(style, '--ui-city-banner-track'),
    light: token(style, '--ui-light'),
    shade: token(style, '--ui-shade'),
  };
};

// Where each part of one city's banner goes, in px on the layer's canvas.
type BannerLayout = {
  pill: Rect;
  badge: Rect;
  size: string;
  fontSize: number;
  // The plugins' badges (`cityPlateBadges`), after the size: each its own square.
  plateBadges: { badge: DrawnPlateBadge; rect: Rect }[];
  // Nothing past the badge when the map is drawn too small for words.
  name: { text: string; x: number } | null;
  // `hold` where a rule holds the build once paid for (#970): the hold glyph's square, in place of the turns.
  production: { icon: Rect; text: string; x: number; hold: Rect | null } | null;
  flags: { path: string; rect: Rect }[];
  food: { track: Rect; fill: Rect; starving: boolean } | null;
  baseline: number;
};

// What one city's banner says, which is all it changes with (`#content`), but for the theme, the fonts and the art.
type BannerContent = {
  size: string;
  plateBadges: DrawnPlateBadge[];
  name: string;
  production: { text: string; held: boolean } | null;
  flags: string[];
  food: CityPlate['food'];
  colours: string[];
  cityState: boolean;
};

export class CityBanners extends CityNames {
  #cachedStyle: BannerStyle | null = null;

  // The tokens are read again for each whole drawing: the theme, light or dark, or the fonts loaded, may have changed.
  override render(tiles: Tile[] = this.visibleTiles()): void {
    this.#cachedStyle = null;

    super.render(tiles);
  }

  /** The city whose banner is under `x`, `y` on the canvas, if there is one: of banners that overlap, the one on top. */
  override bannerAt(x: number, y: number): { city: City; box: Rect } | null {
    if (!this.isVisible() || !this.#full()) {
      return null;
    }

    const reach = this.reach(),
      candidates = this.tilesIn({
        x: x - reach.left,
        y: y - reach.bottom,
        width: reach.left + reach.right,
        height: reach.top + reach.bottom,
      }).filter((tile) => tile.city);

    // Front to back: the reverse of the order they're drawn in.
    for (const { tile, px, py } of this.placementsOf(candidates).reverse()) {
      const { pill, food } = this.#layout(tile, px, py),
        bottom = food ? food.track.y + food.track.height : pill.y + pill.height;

      if (x >= pill.x && x < pill.x + pill.width && y >= pill.y && y < bottom) {
        return {
          city: tile.city!,
          box: { ...pill, height: bottom - pill.y },
        };
      }
    }

    return null;
  }

  override paintBanner(
    tile: Tile,
    density: number = 1
  ): { width: number; height: number; centre: number } | null {
    if (!tile.city || !this.#full()) {
      return null;
    }

    // Laid out as on its square at the canvas's corner, then drawn moved up and left by as much as that puts it in, as
    //  many of the canvas's pixels to each of the map's as `density` says: as big as on the map, and as sharp as the
    //  screen.
    const { pill, food } = this.#layout(tile, 0, 0),
      bottom = food ? food.track.y + food.track.height : pill.y + pill.height,
      canvas = this.canvas(),
      context = this.context(),
      { width } = this.projection().footprint();

    canvas.width = Math.ceil(pill.width * density);
    canvas.height = Math.ceil((bottom - pill.y) * density);
    context.setTransform(density, 0, 0, density, 0, 0);
    this.#drawBanner(tile, -pill.x, -pill.y);
    context.setTransform(1, 0, 0, 1, 0, 0);

    return {
      width: canvas.width,
      height: canvas.height,
      centre: (width * this.tileset().cities.labels.x - pill.x) * density,
    };
  }

  override bannerKey(tile: Tile): string | null {
    return !tile.city || !this.#full()
      ? null
      : this.#key(this.#content(tile.city));
  }

  #key(content: BannerContent): string {
    return JSON.stringify({
      ...content,
      plateBadges: plateBadgesKey(content.plateBadges),
    });
  }

  protected override drawTile(
    tile: Tile,
    offsetX: number,
    offsetY: number
  ): void {
    if (!tile.city || !this.#full()) {
      super.drawTile(tile, offsetX, offsetY);

      return;
    }

    this.markLabelled(tile);
    this.#drawBanner(tile, offsetX, offsetY);
  }

  // A banner is wider than the classic label by its badge, what's being built and its flags, nearly two tiles either side
  //  for the widest name with both flags: two more, so a wider fallback font, before the theme's has loaded, still fits.
  protected override overhang(): number {
    return super.overhang() + this.tileSize().width * 2;
  }

  // As the label's, and down to the bottom of the banner and its food bar.
  protected override reach(): Reach {
    const reach = super.reach(),
      { height } = this.projection().footprint(),
      bottom = this.#top(0) + this.#pillHeight() + this.#foodHeight() * 2;

    return {
      ...reach,
      bottom: Math.max(reach.bottom, reach.bottom + Math.ceil(bottom - height)),
    };
  }

  #style(): BannerStyle {
    if (this.#cachedStyle === null) {
      this.#cachedStyle = this.bannerStyle();
    }

    return this.#cachedStyle;
  }

  /** The tokens to draw with; the page's own, unless a test says otherwise. */
  protected bannerStyle(): BannerStyle {
    return readBannerStyle();
  }

  #full(): boolean {
    return this.#style().form === 'full';
  }

  // Too small for more than the size and the name (#822): no production, flags or food bar. By the tile's width on
  //  screen, Civ1's at 1×, so a larger pack's (Civ2's 64 px, #97) is not compact at 1×.
  #compact(): boolean {
    return this.tileSize().width < 32;
  }

  #fontSize(): number {
    return Math.round(this.tileset().cities.labels.fontSize * this.scale());
  }

  #padding(): number {
    return this.scale() * 2;
  }

  #pillHeight(): number {
    return Math.round(this.#fontSize() * 1.25) + this.scale() * 2;
  }

  #foodHeight(): number {
    return this.scale();
  }

  // Just below the city's square, which the city and the units in it keep to themselves.
  #top(offsetY: number): number {
    const { height } = this.projection().footprint();

    return offsetY + height + this.scale();
  }

  #font(): string {
    const { family, weight } = this.#style();

    return `${weight} ${this.#fontSize()}px ${family}`;
  }

  #measure(text: string): number {
    return Math.ceil(this.context().measureText(text).width);
  }

  // What a city's banner says (`cityPlate`), before it's laid out: worded, with a dash for a build that takes no known
  //  turns and the hold glyph for one that's held, which the banner's tooltip words, and in its player's colours. Too
  //  small for more than the size and the name (#822), only those, and the plugins' badges: a city's status at a glance,
  //  as its size is.
  #content(city: City): BannerContent {
    const compact = this.#compact(),
      plate: CityPlate = compact
        ? { ...cityPlateSummary(city), production: null, food: null }
        : cityPlate(city),
      { production } = plate;

    return {
      size: localeProvider.number(plate.size),
      plateBadges: plate.badges,
      name: plate.name,
      production:
        production === null
          ? null
          : {
              text: production.held
                ? ''
                : production.turns === null
                ? '–'
                : localeProvider.number(production.turns),
              held: production.held,
            },
      flags: compact
        ? []
        : [
            ...(plate.disorder ? [disorderIconPath] : []),
            ...(plate.celebrating ? [celebratingIconPath] : []),
          ],
      food: plate.food,
      colours: playerColours(city.player),
      cityState: isCityState(city.player),
    };
  }

  #layout(tile: Tile, offsetX: number, offsetY: number): BannerLayout {
    const content = this.#content(tile.city!),
      { width } = this.projection().footprint(),
      { x: labelX } = this.tileset().cities.labels,
      scale = this.scale(),
      fontSize = this.#fontSize(),
      padding = this.#padding(),
      height = this.#pillHeight(),
      top = this.#top(offsetY),
      { size, name } = content,
      plateBadgeWidth = content.plateBadges.length * (fontSize + scale);

    // Measured in the banner's font, which the label's drawing sets again for itself.
    this.context().save();
    this.context().font = this.#font();

    const badgeWidth = Math.max(height, this.#measure(size) + padding * 2),
      nameWidth = this.#measure(name),
      iconSize = fontSize,
      productionWidth =
        content.production === null
          ? 0
          : iconSize +
            scale +
            (content.production.held
              ? iconSize
              : this.#measure(content.production.text)),
      flagWidth = content.flags.length * (iconSize + scale),
      contentWidth =
        badgeWidth +
        padding +
        plateBadgeWidth +
        nameWidth +
        padding +
        (productionWidth > 0 ? productionWidth + padding : 0) +
        flagWidth,
      left = Math.round(offsetX + width * labelX - contentWidth / 2),
      baseline = top + Math.round((height + fontSize * 0.7) / 2),
      iconTop = top + Math.round((height - iconSize) / 2);

    this.context().restore();

    let cursor = left + badgeWidth + padding;

    const plateBadges = content.plateBadges.map((badge, index) => ({
      badge,
      rect: {
        x: cursor + index * (iconSize + scale),
        y: iconTop,
        width: iconSize,
        height: iconSize,
      },
    }));

    cursor += plateBadgeWidth;

    const nameLayout = { text: name, x: cursor };

    cursor += nameWidth + padding;

    const production =
      content.production === null
        ? null
        : {
            icon: { x: cursor, y: iconTop, width: iconSize, height: iconSize },
            text: content.production.text,
            x: cursor + iconSize + scale,
            hold: content.production.held
              ? {
                  x: cursor + iconSize + scale,
                  y: iconTop,
                  width: iconSize,
                  height: iconSize,
                }
              : null,
          };

    cursor += productionWidth > 0 ? productionWidth + padding : 0;

    const flags = content.flags.map((path, index) => ({
        path,
        rect: {
          x: cursor + index * (iconSize + scale),
          y: iconTop,
          width: iconSize,
          height: iconSize,
        },
      })),
      foodTrack = {
        x: left,
        y: top + height,
        width: contentWidth,
        height: this.#foodHeight(),
      };

    return {
      pill: { x: left, y: top, width: contentWidth, height },
      badge: { x: left, y: top, width: badgeWidth, height },
      size,
      fontSize,
      plateBadges,
      name: nameLayout,
      production,
      flags,
      food:
        content.food === null
          ? null
          : {
              track: foodTrack,
              fill: {
                ...foodTrack,
                // Starving, at least a sliver, so an empty store still shows red.
                width: Math.max(
                  content.food.starving ? this.scale() * 2 : 0,
                  Math.round(
                    foodTrack.width *
                      Math.min(
                        1,
                        Math.max(0, content.food.progress) /
                          Math.max(1, content.food.cost)
                      )
                  )
                ),
              },
              starving: content.food.starving,
            },
      baseline,
    };
  }

  #drawBanner(tile: Tile, offsetX: number, offsetY: number): void {
    const context = this.context(),
      style = this.#style(),
      layout = this.#layout(tile, offsetX, offsetY),
      [primary, secondary] = playerColours(tile.city!.player),
      { pill, badge } = layout,
      radius = Math.min(style.radius * this.scale(), pill.height / 2);

    context.save();
    context.font = this.#font();
    context.textAlign = 'left';
    context.textBaseline = 'alphabetic';

    // The pill, then the badge in the civilization's colours over its left end.
    context.fillStyle = style.background;
    context.strokeStyle = style.edge;
    context.lineWidth = 1;
    context.beginPath();
    context.roundRect(
      pill.x + 0.5,
      pill.y + 0.5,
      pill.width - 1,
      pill.height - 1,
      radius
    );
    context.fill();
    context.stroke();

    // A city state's badge is in a black ring (#2299), so it's told from a civilization's whatever its colours.
    const ring = isCityState(tile.city!.player)
      ? Math.max(2, Math.round(this.scale() * 1.5))
      : 0;

    if (ring > 0) {
      context.fillStyle = cityStateColour;
      context.beginPath();
      context.roundRect(badge.x, badge.y, badge.width, badge.height, radius);
      context.fill();
    }

    // Every civilization has at least one colour.
    context.fillStyle = primary!;
    context.beginPath();
    context.roundRect(
      badge.x + ring,
      badge.y + ring,
      badge.width - ring * 2,
      badge.height - ring * 2,
      Math.max(0, radius - ring)
    );
    context.fill();

    // The size in the civilization's second colour, where it reads on its first, which a sliver of a city's sprite
    //  doesn't need to (#778).
    context.fillStyle = readableOn(primary!, secondary ?? style.foreground, [
      style.shade,
      style.light,
    ]);
    context.textAlign = 'center';
    context.fillText(layout.size, badge.x + badge.width / 2, layout.baseline);
    context.textAlign = 'left';

    layout.plateBadges.forEach(({ badge, rect }) => {
      // As the banner's own icons are: the one drawn in code, where there is one, or else the interface's.
      const drawn =
          badge.icon === undefined ? null : drawnSpriteImage(badge.icon),
        image =
          badge.icon === undefined
            ? null
            : drawn ?? this.getInterfaceImage(badge.icon),
        [width = 0, height = 0] = image === null ? [] : imageSize(image);

      drawPlateBadge(context, badge, rect, {
        edge: style.background,
        family: style.family,
        image:
          image === null
            ? null
            : { source: image, width, height, smooth: drawn !== null },
        weight: style.weight,
      });
    });

    context.fillStyle = style.foreground;

    if (layout.name !== null) {
      context.fillText(layout.name.text, layout.name.x, layout.baseline);
    }

    if (layout.production !== null) {
      this.#drawIcon(productionIconPath, layout.production.icon);

      const { hold } = layout.production;

      if (hold === null) {
        context.fillText(
          layout.production.text,
          layout.production.x,
          layout.baseline
        );
      } else {
        drawHoldGlyph(context, hold.x, hold.y, hold.width, style.foreground);
      }
    }

    layout.flags.forEach(({ path, rect }) => this.#drawIcon(path, rect));

    // How far the city is towards its next size, red when it's starving.
    if (layout.food !== null) {
      const { track, fill, starving } = layout.food;

      context.fillStyle = style.track;
      context.fillRect(track.x, track.y, track.width, track.height);
      context.fillStyle = starving ? style.short : style.food;
      context.fillRect(fill.x, fill.y, fill.width, fill.height);
    }

    context.restore();
  }

  // An icon from the interface's tileset, whatever the map is drawn with, fitted to `rect` and kept sharp; or the one
  //  drawn in code in its place (#1463), which is far larger than it's shown, smoothed.
  #drawIcon(path: string, rect: Rect): void {
    const drawn = drawnSpriteImage(path),
      image = drawn ?? this.getInterfaceImage(path),
      [width, height] = imageSize(image);

    // A missing icon is the placeholder, which has no size, and `drawImage` throws on a zero-sized source.
    if (width === 0 || height === 0) {
      return;
    }

    const fit = Math.min(rect.width / width, rect.height / height),
      context = this.context();

    context.imageSmoothingEnabled = drawn !== null;
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      image,
      Math.round(rect.x + (rect.width - width * fit) / 2),
      Math.round(rect.y + (rect.height - height * fit) / 2),
      Math.round(width * fit),
      Math.round(height * fit)
    );
  }
}

export default CityBanners;
