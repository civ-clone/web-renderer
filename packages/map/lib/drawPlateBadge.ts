import { PlateBadge } from '@civ-clone/ui-client/lib/cityPlateBadges';
import { Rect } from './viewport';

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
