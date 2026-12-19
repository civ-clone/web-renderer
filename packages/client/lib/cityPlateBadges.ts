import { City } from '@civ-clone/ui-protocol/types';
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

export default cityPlateBadges;
