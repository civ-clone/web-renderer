import { TilesetDescriptor, spriteKey } from '../tilesets/TilesetDescriptor';
import { mapTileset } from './tilesets';
import { s } from '@dom111/element';

// The sprites of the packs in use, decoded, by their whole key (`spriteKey`): filled by `AssetStore.load` (#730),
//  which awaits them all before the first draw, so a sprite is either here or missing, never on its way.
let sprites: Map<string, CanvasImageSource> = new Map();
// The keys a lookup has missed and said so: a sprite that is not there is reported once, not on every draw of it.
const reportedMissing = new Set<string>();
let missingImagePlaceholder: HTMLCanvasElement | null = null;
// The keys a load under way will bring (a game's plugins' art, #1822, loaded once the map is first drawn): a lookup of
//  one before it's there isn't reported, as it's looked up again when what drew it is drawn again with it. One still
//  missing then is reported as any other.
let awaited: ReadonlySet<string> = new Set();
// How many times the sprites have been replaced (`setSprites`), for what is drawn once from them and kept, such as the
//  active unit's panel, to tell that it's to be drawn again: a game's plugins' art arrives after it's first drawn.
let generation = 0;

/** The sprites lookups draw from, as they are now, in a map of the caller's own: to put back with `setSprites`. */
export const loadedSprites = (): Map<string, CanvasImageSource> =>
  new Map(sprites);

/** Which sprites lookups draw from: a number that changes each time they're replaced (`setSprites`). */
export const spritesGeneration = (): number => generation;

/** Says which keys a load under way will bring (`awaited`), or, given null, that it has finished. */
export const awaitSprites = (keys: Iterable<string> | null): void => {
  awaited = new Set(keys ?? []);
};

// Anything caching a canvas *derived* from a sprite has to drop it when the sprites change, or it would keep serving
//  the previous tileset's. Registered here rather than exported as a list of caches so the derived modules stay leaves
//  of the import graph.
const invalidationHandlers = new Set<() => void>();

export const onPreloadedImagesChanged = (handler: () => void): (() => void) => {
  invalidationHandlers.add(handler);

  // What stops it, for a handler that lives no longer than a map.
  return (): void => {
    invalidationHandlers.delete(handler);
  };
};

/** Replaces the sprites lookups draw from with `loaded`, and drops everything derived from the ones before. */
export const setSprites = (loaded: Map<string, CanvasImageSource>): void => {
  sprites = loaded;
  generation++;
  reportedMissing.clear();
  invalidationHandlers.forEach((handler) => handler());
};

/**
 * The decoded sprite `path` (`units/settlers`, `city/food`) of `tileset`, the game's map's unless another is given
 * (`mapTileset`, #1063), found by its whole key, or a blank canvas when there is none. Only the whole key matches: another pack's sprite of the same name is kept under another prefix, and
 * is never taken for this one (#56).
 */
export const getPreloadedImage = (
  path: string,
  tileset: TilesetDescriptor = mapTileset()
): CanvasImageSource => {
  const key = spriteKey(tileset, path),
    image = sprites.get(key);

  if (image !== undefined) {
    // The shared sprite, not a copy: nothing draws onto it, and a copy per lookup was allocation on the render hot
    //  path.
    return image;
  }

  if (!reportedMissing.has(key) && !awaited.has(key)) {
    reportedMissing.add(key);

    console.error(`Missing image: ${path}.`);
  }

  if (!missingImagePlaceholder) {
    // Sized 0 × 0 on purpose: a canvas left unsized is 300 × 150 in a browser, which callers would take for a real
    //  sprite. With no size, `isDrawable` says no and `Map.drawImage` skips it.
    missingImagePlaceholder = s<HTMLCanvasElement>(
      '<canvas width="0" height="0"></canvas>'
    );
  }

  return missingImagePlaceholder;
};

/** The decoded sprite kept by the whole key `key`, or null: for one that is no tileset's, as one drawn in code. */
export const spriteAt = (key: string): CanvasImageSource | null =>
  sprites.get(key) ?? null;

/**
 * Whether `tileset`'s sprite `path` is loaded, without reporting it missing: for drawing code that takes an optional
 *  sprite when the player has imported it and another one when not (#999).
 */
export const hasPreloadedImage = (
  path: string,
  tileset: TilesetDescriptor = mapTileset()
): boolean => sprites.has(spriteKey(tileset, path));

export default getPreloadedImage;
