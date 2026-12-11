import { City } from '@civ-clone/ui-protocol/types';
import { Rect } from './viewport';
import { Registry } from '@civ-clone/ui-platform/lib/registry';

/**
 * What a badge on a city's plate shows for one city: the interface's icon at `icon` where it has one, or else `glyph`
 *  (a character or two), on a disc of `colour` (a hex colour), ringed in `ring` where it's given, for a city that stands
 *  out among those with the same badge (a religion's holy city). `tooltip` says what it means, in the city's tooltips
 *  where the interface has them. It needs a glyph or an icon. A pixel-art icon is drawn across the disc to the middle
 *  of its edge, so it's drawn as round as the disc is, with its corners clear, at the largest whole multiple of its
 *  size that fits, or smoothed down where it doesn't fit once; one drawn in code is fitted to the square within it.
 */
export type PlateBadge = {
  colour: string;
  glyph?: string;
  icon?: string;
  ring?: string | null;
  tooltip: string;
};

/**
 * A status a game's plugin shows on each city's plate on the map, beside its size (#166), such as the religion it
 *  follows: `badge` says what it shows for a city, from what the city's data carries, or nothing for a city it has
 *  nothing to show for. Both interfaces draw them on the 2D map, on the banner and the classic label, and the 3D map on
 *  the banner it hangs below each city (it has no classic label), in `order`, lowest first. `title` names it in the
 *  city's tooltips.
 */
export type CityPlateBadge = {
  badge: (city: City) => PlateBadge | null;
  order: number;
  title: () => string;
};

export const cityPlateBadges = new Registry<CityPlateBadge>(
  'city plate badge',
  (entry, id): void => {
    const { badge, order, title } = (entry ?? {}) as Partial<CityPlateBadge>;

    if (!Number.isFinite(order)) {
      throw new TypeError(`${id}'s order must be a number.`);
    }

    if (typeof badge !== 'function' || typeof title !== 'function') {
      throw new TypeError(`${id} must have a badge and a title function.`);
    }
  }
);

/** One of a city's badges, as drawn: which entry it's from, and what it shows. */
export type DrawnPlateBadge = PlateBadge & { id: string };

// A badge that says something: a colour, a glyph or an icon to draw on it, and words for its tooltip. A ring, if any,
//  is a colour.
const isBadge = (badge: unknown): badge is PlateBadge => {
  const { colour, glyph, icon, ring, tooltip } = (badge ??
    {}) as Partial<PlateBadge>;

  return (
    typeof colour === 'string' &&
    (typeof glyph === 'string' || typeof icon === 'string') &&
    (glyph === undefined || typeof glyph === 'string') &&
    (icon === undefined || typeof icon === 'string') &&
    (ring === undefined || ring === null || typeof ring === 'string') &&
    typeof tooltip === 'string'
  );
};

// The entries in order, and whether there are any, kept as the registry changes rather than sorted afresh for each
//  city each time it's drawn.
let sorted: [string, CityPlateBadge][] = [];

// The entries that have failed, each said once, rather than each time a plate is drawn: again once the entries change.
const failed = new Set<string>();

cityPlateBadges.onChange((): void => {
  failed.clear();
  sorted = cityPlateBadges.entries().sort(([, a], [, b]) => a.order - b.order);
});

/** How many badges a game's plugins could put on a plate: the most a city has. */
export const plateBadgeCount = (): number => sorted.length;

/**
 * `city`'s badges, in order. One that fails, or gives something that isn't a badge, is logged and left out, so the
 *  rest of the plate is drawn.
 */
export const plateBadgesFor = (city: City): DrawnPlateBadge[] =>
  sorted.flatMap(([id, entry]): DrawnPlateBadge[] => {
    try {
      const badge = entry.badge(city);

      if (badge === null || badge === undefined) {
        return [];
      }

      if (!isBadge(badge)) {
        throw new TypeError(
          `${id} gave a badge without a colour, a glyph or an icon, and a tooltip.`
        );
      }

      return [{ ...badge, id }];
    } catch (error) {
      if (!failed.has(id)) {
        failed.add(id);
        console.error(error);
      }

      return [];
    }
  });

/** What a city's badges show, as a key: the same for badges drawn the same. */
export const plateBadgesKey = (badges: DrawnPlateBadge[]): string[] =>
  badges.map(({ colour, glyph, icon, ring }) =>
    [colour, glyph ?? '', icon ?? '', ring ?? ''].join('|')
  );

// Black or white, whichever reads better on `colour`: white on anything that can't be measured.
const inkOn = (colour: string): string => {
  const hex = colour.trim().replace(/^#/, ''),
    full =
      hex.length === 3 ? [...hex].map((digit) => digit + digit).join('') : hex;

  if (!/^[0-9a-f]{6}$/i.test(full)) {
    return '#ffffff';
  }

  const [r, g, b] = [0, 2, 4].map((index) => {
      const value = parseInt(full.slice(index, index + 2), 16) / 255;

      return value <= 0.03928
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    }),
    luminance = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;

  // Where black's contrast with it, (L + 0.05) / 0.05, passes white's, 1.05 / (L + 0.05).
  return luminance > 0.179 ? '#000000' : '#ffffff';
};

/**
 * Draws `badge` as a disc filling `rect` (a square) on `context`: its colour, ringed in its ring or else edged in
 *  `edge`, and its icon (`image`, where there is one with a size) or else its glyph, in black or white, whichever reads,
 *  in `weight` and `family`, squeezed to fit the disc. The context is left as it was.
 */
export const drawPlateBadge = (
  context: CanvasRenderingContext2D,
  badge: PlateBadge,
  rect: Rect,
  {
    edge,
    family = 'sans-serif',
    image = null,
    weight = 'bold',
  }: {
    edge: string;
    family?: string;
    // `smooth` for an icon drawn in code, far larger than it's shown; a pixel-art one is kept sharp where it fits.
    image?: {
      source: CanvasImageSource;
      width: number;
      height: number;
      smooth?: boolean;
    } | null;
    weight?: string;
  }
): void => {
  const radius = Math.min(rect.width, rect.height) / 2,
    x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2,
    ring = badge.ring ?? null,
    // A ring is to be seen; an edge only parts the disc from what's behind it.
    line = Math.max(1, Math.round(radius / (ring === null ? 8 : 5)));

  context.save();
  context.beginPath();
  context.arc(x, y, radius - line / 2, 0, Math.PI * 2);
  context.fillStyle = badge.colour;
  context.fill();
  context.lineWidth = line;
  context.strokeStyle = ring ?? edge;
  context.stroke();

  if (image !== null && image.width > 0 && image.height > 0) {
    // Pixel art across the disc to the middle of its edge, as round as the disc, its corners clear, at the largest whole
    //  multiple of its size that fits, so each of its pixels is as big as the next; or smoothed down where it doesn't fit
    //  once, which keeps its shape where the nearest pixels would drop its lines. Its outermost pixels may lie on the
    //  inside of the edge, which keeps an 11-pixel icon sharp on a 12-pixel disc. One drawn in code, far larger than
    //  it's shown and filling its square, is smoothed to fit the square within the disc.
    const drawnInCode = image.smooth === true,
      inner = drawnInCode
        ? (radius - line) * Math.SQRT2
        : (radius - line / 2) * 2,
      fit = Math.min(inner / image.width, inner / image.height),
      smooth = drawnInCode || fit < 1,
      times = smooth ? fit : Math.floor(fit),
      width = Math.round(image.width * times),
      height = Math.round(image.height * times);

    context.imageSmoothingEnabled = smooth;
    context.imageSmoothingQuality = 'high';
    context.drawImage(
      image.source,
      Math.round(x - width / 2),
      Math.round(y - height / 2),
      width,
      height
    );
  } else if (badge.glyph !== undefined && badge.glyph !== '') {
    context.fillStyle = inkOn(badge.colour);
    context.font = `${weight} ${Math.max(
      1,
      Math.round((radius - line) * 1.7)
    )}px ${family}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(badge.glyph, x, y + 0.5, (radius - line) * 2);
  }

  context.restore();
};

export default cityPlateBadges;
