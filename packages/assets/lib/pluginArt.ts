import { Point, SpriteAnchors } from '../tilesets/TilesetDescriptor';
import { Registry } from '@civ-clone/ui-platform/lib/registry';

/**
 * A sprite a plugin brings: the URL of its image, or what loads it. A loader is given a signal that aborts when its
 *  sprite is no longer wanted: the plugin's art gone, or the loader left too long (`PLUGIN_ART_GIVE_UP`, #1929).
 */
export type PluginSprite =
  | string
  | ((signal?: AbortSignal) => Promise<CanvasImageSource>);

/**
 * Sprites a game's plugin brings for packs that exist (#1822): `packs`, the ids of the packs they suit (each drawn for
 *  one grid, square, isometric or hex, at its own size), and `sprites`, each image by the name the pack draws it by
 *  (`units/missionary`, as the pack's `units.sprite` names a unit, `city/faith` for a yield's icon). They're drawn as if
 *  the pack had them, once loaded, for as long as the plugin's game lasts. On a pack with none of the plugin's art, a
 *  unit is drawn as a marker with its initial, and a yield with its initial, never as nothing.
 *
 * `anchors` says where things go on those sprites, by sprite and then by the pack's name for the place, in the pack's own
 *  px from the sprite's top left: where Civ2's shield goes on a unit, `{ 'units/missionary': { shield: { x: 42, y: 12 } } }`.
 *  Civ2's own sprites bring theirs with the player's import (`spriteAnchors`); a plugin's unit without one has no shield.
 */
export type PluginArt = {
  packs: string[];
  sprites: { [name: string]: PluginSprite };
  anchors?: SpriteAnchors;
};

export const pluginArt = new Registry<PluginArt>(
  'plugin art',
  (art, id): void => {
    const { anchors, packs, sprites } = (art ?? {}) as Partial<PluginArt>;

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

    if (
      anchors !== undefined &&
      (typeof anchors !== 'object' ||
        anchors === null ||
        !Object.values(anchors).every(
          (points) =>
            typeof points === 'object' &&
            points !== null &&
            Object.values(points).every(
              (point) => Number.isFinite(point?.x) && Number.isFinite(point?.y)
            )
        ))
    ) {
      throw new TypeError(
        `${id}'s anchors must each be an x and a y, by sprite and name.`
      );
    }
  }
);

/** Whether a plugin brings a sprite named `name` for the pack `packId`, loaded yet or not. */
export const isPluginSprite = (packId: string, name: string): boolean =>
  pluginArt
    .entries()
    .some(
      ([, { packs, sprites }]) =>
        packs.includes(packId) &&
        Object.prototype.hasOwnProperty.call(sprites, name)
    );

/** Where a plugin says `anchor` is on its sprite `sprite` in the pack `packId`, or null when none does. */
export const pluginAnchor = (
  packId: string,
  sprite: string,
  anchor: string
): Point | null => {
  for (const [, { anchors, packs }] of pluginArt.entries()) {
    const point = packs.includes(packId)
      ? anchors?.[sprite]?.[anchor]
      : undefined;

    if (point !== undefined) {
      return point;
    }
  }

  return null;
};

export default pluginArt;
