import {
  Point,
  SpriteAnchors,
  TilesetDescriptor,
  expandName,
} from '../tilesets/TilesetDescriptor';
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

/**
 * Pictures a game's plugin borrows for its own classes from whichever pack is drawing (#2353): each of its sprites, by
 *  the name a plugin's sprite has (`units/halberdier`, `city-improvements/ancestralshrine`: the class's name in lower
 *  case), with the sprite to draw in its place, named the same way after the class every pack draws
 *  (`units/spearman`, `city-improvements/temple`), or several, the first the pack has being drawn. Each pack's own
 *  name for that class is found for it, so one entry suits every pack, and the player's colours go on as they do on the
 *  unit borrowed from. Where the pack has none of them, the plugin's class is drawn as it is without art, a unit as a
 *  marker with its initial; and art the plugin brings for a pack (`pluginArt`) is drawn rather than what it borrows.
 */
export type SpriteAliases = { [name: string]: string | string[] };

export const spriteAliases = new Registry<SpriteAliases>(
  'sprite aliases',
  (aliases, id): void => {
    if (
      typeof aliases !== 'object' ||
      aliases === null ||
      !Object.entries(aliases).every(
        ([name, targets]) =>
          name !== '' &&
          [targets].flat().length > 0 &&
          [targets]
            .flat()
            .every((target) => typeof target === 'string' && target !== '')
      )
    ) {
      throw new TypeError(
        `${id}'s aliases must each name a sprite, or several, to draw in place of one.`
      );
    }
  }
);

/** The sprites to draw in place of the one named `name`, first choice first: none when no plugin borrows for it. */
export const spriteAliasTargets = (name: string): string[] =>
  spriteAliases
    .entries()
    .flatMap(([, aliases]) =>
      Object.prototype.hasOwnProperty.call(aliases, name)
        ? [aliases[name]!].flat()
        : []
    );

/** Every sprite a plugin borrows another for, by name. */
export const aliasedSprites = (): string[] => [
  ...new Set(
    spriteAliases.entries().flatMap(([, aliases]) => Object.keys(aliases))
  ),
];

/**
 * The name `pack` draws the sprite `name` by, where `name` is as a plugin gives it, after a class in lower case: a
 *  unit's is the pack's own word for that class (`units/knight` is Civ2's `units/knights`), the interface's is as the
 *  pack lists it (`city-improvements/temple` is Civ2's `buildings/temple`), and any other is `name` itself.
 */
export const packSpriteName = (
  pack: Pick<TilesetDescriptor, 'names' | 'units'>,
  name: string
): string => {
  const [, unit] = /^units\/(.+)$/.exec(name) ?? [],
    unitClass =
      unit === undefined
        ? undefined
        : Object.keys(pack.names.unit).find(
            (className) => className.toLowerCase() === unit
          ),
    ui = pack.names.ui;

  if (unitClass !== undefined) {
    return expandName(pack.units.sprite, { unit: pack.names.unit[unitClass]! });
  }

  return ui !== undefined && Object.prototype.hasOwnProperty.call(ui, name)
    ? ui[name]!
    : name;
};

/**
 * Whether a plugin brings a sprite named `name` for the pack `packId`, loaded yet or not: one of its own, or one it
 *  borrows from the pack (`spriteAliases`).
 */
export const isPluginSprite = (packId: string, name: string): boolean =>
  pluginArt
    .entries()
    .some(
      ([, { packs, sprites }]) =>
        packs.includes(packId) &&
        Object.prototype.hasOwnProperty.call(sprites, name)
    ) || spriteAliasTargets(name).length > 0;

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
