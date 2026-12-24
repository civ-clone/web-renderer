// What a game's plugin's tile improvement is drawn as on the 3D map (docs/3d-renderer.md §7.3): one of the built-in
//  landmarks (`landmarks.ts`), or a shape of its own (`IMPROVEMENT_SHAPES`), scaled, standing on its tile as a mine
//  does. Here, with the landmarks, so the page's
//  registry of them (`improvementLooks` in `@civ-clone/ui-map`) can check what it's given, as `landmarkLooks` does.

import {
  LANDMARKS,
  LANDMARK_LOOK_LARGEST,
  LANDMARK_LOOK_SMALLEST,
} from './landmarks';
import type { Landmark } from './landmarks';

/** The tile improvements the map draws by code of its own, which a plugin can't give another look. */
export const IMPROVEMENTS = [
  'Road',
  'Railroad',
  'Irrigation',
  'Farmland',
  'Mine',
  'Fortress',
  'Airbase',
  'Pollution',
] as const;

/**
 * What a tile improvement can be drawn as that no city building is: a `Camp`, a hide tent in a fenced yard; and a
 *  `Derrick`, a lattice tower over an oil well, its engine house beside it. Not among `LANDMARKS`, whose order and
 *  number say where a city's stand.
 */
export const IMPROVEMENT_SHAPES = ['Camp', 'Derrick'] as const;

export type ImprovementShape = (typeof IMPROVEMENT_SHAPES)[number];

/**
 * What a game's plugin's tile improvement is drawn as on the 3D map, on its tile: the built-in landmark, or the shape
 *  (`IMPROVEMENT_SHAPES`), it's `like`, drawn as that one is, `scale` its size each way (`LANDMARK_LOOK_SMALLEST` to
 *  `LANDMARK_LOOK_LARGEST`, as a landmark's), and smaller where its square hasn't the room. Where it `clears` its
 *  ground, nothing grows there, and its tile's woods keep a glade round it; where it `takes` it, no city's houses
 *  spread onto it and no Wonder stands there, as with a mine. `{ like: 'Temple', scale: 1, clears: true, takes: true }`
 *  for a holy site, say.
 */
export type ImprovementLook = {
  like: Landmark | ImprovementShape;
  scale: number;
  clears?: boolean;
  takes?: boolean;
};

/**
 * Refuses, saying why, a look a game's plugin gives its tile improvement `type` that the map can't draw: one for an
 *  improvement the map draws already; a name that isn't an engine's class name, or that every object has
 *  (`toString`); one like no built-in landmark or shape; a scale out of its range; or `clears` or `takes` that aren't true or
 *  false. The page keeps those it takes (`improvementLooks` in `@civ-clone/ui-map`).
 */
export const checkImprovementLook = (look: unknown, type: string): void => {
  const { like, scale, clears, takes } = (look ?? {}) as Partial<
    Record<keyof ImprovementLook, unknown>
  >;

  if ((IMPROVEMENTS as readonly string[]).includes(type)) {
    throw new TypeError(`${type} is drawn on the map already.`);
  }

  if (!/^[A-Za-z]+$/.test(type) || type in Object.prototype) {
    throw new TypeError(
      `An improvement's look is given by its class name, not '${type}'.`
    );
  }

  if (
    !([...LANDMARKS, ...IMPROVEMENT_SHAPES] as readonly unknown[]).includes(
      like
    )
  ) {
    throw new TypeError(
      `${type}'s look needs a landmark or a shape the map draws.`
    );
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

  if (
    (clears !== undefined && typeof clears !== 'boolean') ||
    (takes !== undefined && typeof takes !== 'boolean')
  ) {
    throw new TypeError(`${type}'s look's clears and takes are true or false.`);
  }
};

/** The looks of a game's plugins' tile improvements, by type: the page's, handed to the 3D map (`MapView3DDeps`). */
export type PluginImprovementLooks = (
  type: string
) => ImprovementLook | undefined;

const noPluginLooks: PluginImprovementLooks = () => undefined;

let pluginLooks: PluginImprovementLooks = noPluginLooks;

/** Where `improvementLookOf` finds a game's plugins' improvements' looks from now on: the 3D map sets it from the page. */
export const lookUpPluginImprovements = (
  looks: PluginImprovementLooks
): (() => void) => {
  // A function of this call's own, so what stops it can't stop a later one's.
  const installed: PluginImprovementLooks = (type) => looks(type);

  pluginLooks = installed;

  return (): void => {
    if (pluginLooks === installed) {
      pluginLooks = noPluginLooks;
    }
  };
};

/** What a game's plugin's tile improvement of `type` is drawn as (`lookUpPluginImprovements`), or nothing for none. */
export const improvementLookOf = (type: string): ImprovementLook | undefined =>
  (IMPROVEMENTS as readonly string[]).includes(type) || type in Object.prototype
    ? undefined
    : pluginLooks(type);
