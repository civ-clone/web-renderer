import { Registry } from '@civ-clone/ui-platform/lib/registry';

/** A sprite a plugin brings: the URL of its image, or what loads it. */
export type PluginSprite = string | (() => Promise<CanvasImageSource>);

/**
 * Sprites a game's plugin brings for packs that exist (#1822): `packs`, the ids of the packs they suit (each drawn for
 *  one grid, square, isometric or hex, at its own size), and `sprites`, each image by the name the pack draws it by
 *  (`units/missionary`, as the pack's `units.sprite` names a unit, `city/faith` for a yield's icon). They're drawn as if
 *  the pack had them, once loaded, for as long as the plugin's game lasts. On a pack with none of the plugin's art, a
 *  unit is drawn as a marker with its initial, and a yield with its initial, never as nothing.
 */
export type PluginArt = {
  packs: string[];
  sprites: { [name: string]: PluginSprite };
};

export const pluginArt = new Registry<PluginArt>(
  'plugin art',
  (art, id): void => {
    const { packs, sprites } = (art ?? {}) as Partial<PluginArt>;

    if (
      !Array.isArray(packs) ||
      packs.length === 0 ||
      !packs.every((pack) => typeof pack === 'string' && pack !== '')
    ) {
      throw new TypeError(`${id} must name the packs its art suits.`);
    }

    if (
      typeof sprites !== 'object' ||
      sprites === null ||
      !Object.entries(sprites).every(
        ([name, sprite]) =>
          name !== '' &&
          ((typeof sprite === 'string' && sprite !== '') ||
            typeof sprite === 'function')
      )
    ) {
      throw new TypeError(
        `${id}'s sprites must each be an image's URL, or what loads it, by name.`
      );
    }
  }
);

export default pluginArt;
