import { assetStore } from '../../AssetStore';
import { s } from '@dom111/element';
import { followSprites, interfaceSpriteKey } from '../../lib/interfaceArt';

// The city screen's picture of an improvement or a Wonder (#64), cut from SP299.PIC. It's optional: where the player
//  hasn't imported it, or the tileset has none, nothing is drawn, and the name beside it says it all.

/** How wide the icon is shown: Civ1's are 18 pixels, so twice that. */
export const BUILDING_ICON_WIDTH = 36;

/** An improvement's or a Wonder's sprite: the engine's name, lower-cased, as a unit's is. */
export const buildingSprite = (_: string, wonder: boolean): string =>
  `${wonder ? 'wonders' : 'city-improvements'}/${_.toLowerCase()}`;

/**
 * The icon for an improvement or a Wonder, drawn once its picture has loaded, if there is one, and again if the sprites
 *  it's drawn from change (`followSprites`): a game's plugin's own picture may still be loading (#1926), and be slow
 *  (#2404). Decorative.
 */
export const buildingIcon = (_: string, wonder: boolean): HTMLElement => {
  const icon = s('<span class="building-icon" aria-hidden="true"></span>'),
    sprite = buildingSprite(_, wonder);
  let shown: string | null = null,
    asked = 0;

  const show = (key: string, url: string): void => {
      shown = key;
      icon.replaceChildren(s(`<img src="${url}" alt="">`));
    },
    // Where the sprite is kept is asked again each time: a plugin's isn't known of until it's here.
    draw = (): void => {
      const key = interfaceSpriteKey(sprite),
        ask = ++asked;

      if (key === shown) {
        return;
      }

      const cached = assetStore.cachedURL(key, BUILDING_ICON_WIDTH);

      // Shown before: drawn at once, so the row doesn't lay out without it first on every render.
      if (cached !== null) {
        show(key, cached);

        return;
      }

      assetStore
        .has(key)
        .then((has) =>
          has ? assetStore.shownAtURL(key, BUILDING_ICON_WIDTH) : null
        )
        .then((url) => {
          // Unless it's been asked for again since, as the sprites changed.
          if (url !== null && ask === asked) {
            show(key, url);
          }
        })
        // Not there after all: the name says it all.
        .catch(() => {});
    };

  draw();
  followSprites(icon, draw);

  return icon;
};

export default buildingIcon;
