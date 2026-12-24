// The buildings the 3D map draws as landmarks among a city's houses (docs/3d-renderer.md §7.3), and what a game's
//  plugin's own building may be drawn as. Here, rather than with the map's sprawl (`overlay/landmarks.ts` in
//  `@civ-clone/ui-map-3d`, which takes them from here), so the page's registry of plugins' landmarks (`landmarkLooks`
//  in `@civ-clone/ui-map`) can check what it's given against them, as `units.ts`' table is for units.

/**
 * The buildings the map draws as landmarks, by type name, in the order they're found room for: each clear of those
 *  before it, whether the city has them or not, so a building's place never moves as others are built or sold. One
 *  added goes at the end, so those before it keep theirs, but one a street's moved (`sprawl.ts`'s `sitesFor`). A
 *  plugin's (`LandmarkLook`) are found room for after all of them.
 */
export const LANDMARKS = [
  'Palace',
  'Temple',
  'Marketplace',
  'Factory',
  'Library',
  'Colosseum',
  'Cathedral',
  'Granary',
  'University',
  'Barracks',
  'Courthouse',
  'Bank',
] as const;

/** A building the map draws as a landmark. */
export type Landmark = (typeof LANDMARKS)[number];

/**
 * How much smaller and larger than the landmark it's drawn like a plugin's landmark may be. Smaller than half, a
 *  temple's steps, a fixed size each, would leave its floor no depth.
 */
export const LANDMARK_LOOK_SMALLEST = 0.5,
  LANDMARK_LOOK_LARGEST = 1.5;

/**
 * What a game's plugin's city building is drawn as on the 3D map, among its houses: the built-in landmark it's `like`,
 *  drawn as that one is, `scale` its size each way (`LANDMARK_LOOK_SMALLEST` to `LANDMARK_LOOK_LARGEST`), facing as
 *  that one does. `{ like: 'Temple', scale: 0.6 }` for a shrine, say.
 */
export type LandmarkLook = {
  like: Landmark;
  scale: number;
};

/**
 * Refuses, saying why, a look a game's plugin gives its city building `type` that the map can't draw: one for a
 *  building the map draws already, so a plugin can't draw a Temple as something else; a name that isn't an engine's
 *  class name; one like no built-in landmark; or a scale out of its range. The page keeps those it takes
 *  (`landmarkLooks` in `@civ-clone/ui-map`).
 */
export const checkLandmarkLook = (look: unknown, type: string): void => {
  const { like, scale } = (look ?? {}) as Partial<LandmarkLook>;

  if ((LANDMARKS as readonly string[]).includes(type)) {
    throw new TypeError(`${type} is drawn as a landmark already.`);
  }

  // A class's name, and none an object has of its own (`toString`), which the sites it's laid on are kept by.
  if (!/^[A-Za-z]+$/.test(type) || type in Object.prototype) {
    throw new TypeError(
      `A landmark's look is given by its building's class name, not '${type}'.`
    );
  }

  if (!(LANDMARKS as readonly unknown[]).includes(like)) {
    throw new TypeError(`${type}'s look needs a landmark the map draws.`);
  }

  if (
    typeof scale !== 'number' ||
    !Number.isFinite(scale) ||
    scale < LANDMARK_LOOK_SMALLEST ||
    scale > LANDMARK_LOOK_LARGEST
  ) {
    throw new TypeError(
      `${type}'s look needs a scale from ${LANDMARK_LOOK_SMALLEST} to ${LANDMARK_LOOK_LARGEST}.`
    );
  }
};

/** The looks of a game's plugins' city buildings, by type: the page's, handed to the 3D map (`MapView3DDeps`). */
export type PluginLandmarkLooks = (type: string) => LandmarkLook | undefined;

const noPluginLooks: PluginLandmarkLooks = () => undefined;

let pluginLooks: PluginLandmarkLooks = noPluginLooks;

/** Where `landmarkLookOf` finds a game's plugins' buildings' looks from now on: the 3D map sets it from the page. */
export const lookUpPluginLandmarks = (
  looks: PluginLandmarkLooks
): (() => void) => {
  // A function of this call's own, so what stops it can't stop a later one's.
  const installed: PluginLandmarkLooks = (type) => looks(type);

  pluginLooks = installed;

  return (): void => {
    if (pluginLooks === installed) {
      pluginLooks = noPluginLooks;
    }
  };
};

/** What a game's plugin's city building of `type` is drawn as (`lookUpPluginLandmarks`), or nothing for none. */
export const landmarkLookOf = (type: string): LandmarkLook | undefined =>
  (LANDMARKS as readonly string[]).includes(type)
    ? undefined
    : pluginLooks(type);
