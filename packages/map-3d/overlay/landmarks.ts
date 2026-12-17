// A city's landmarks on the 3D map (docs/3d-renderer.md §7.3, plan 4.0 and 4.2): those of its buildings the map draws
//  among its houses, by their type names, as the rules name them, each where its sprawl finds room for it
//  (`sprawl.ts`), built by code in its owner's era (`overlayMesh.ts`): a capital's palace, a temple, a marketplace, a
//  factory, a library, a colosseum, a cathedral, a granary, a university, barracks, a courthouse and a bank; and a game's
//  plugin's buildings drawn as one of those, smaller or larger (`pluginLandmarksOf`). A rival's buildings aren't sent,
//  so only your own cities have landmarks.

import {
  LANDMARKS,
  landmarkLookOf,
} from '@civ-clone/ui-models-builtin/landmarks';
import type { ImprovementShape } from '@civ-clone/ui-models-builtin/improvements';
import type { Landmark } from '@civ-clone/ui-models-builtin/landmarks';

// The kit's names live with the built-in models, where the page's registry of plugins' landmarks checks against them.
export { LANDMARKS };
export type { Landmark };

/** Which of the buildings named `names` the map draws as landmarks, in `LANDMARKS`' order, whatever theirs is. */
export const landmarksOf = (names: readonly string[]): Landmark[] =>
  LANDMARKS.filter((name) => names.includes(name));

/**
 * A game's plugin's building a city has that the map draws as a landmark (`LandmarkLook` in
 *  `@civ-clone/ui-models-builtin/landmarks`): its type name, the built-in landmark it's drawn as, and how much larger.
 */
export type PluginLandmark = {
  name: string;
  like: Landmark;
  scale: number;
};

/**
 * Which of the buildings named `names` are a game's plugin's that the map draws as landmarks, as the page's
 *  `landmarkLooks` say, in their names' order (by code point, so the same whatever the player's language). Found room
 *  for after every built-in landmark (`sprawl.ts`'s `pluginSitesFor`), so none of those moves for one.
 */
export const pluginLandmarksOf = (names: readonly string[]): PluginLandmark[] =>
  [...new Set(names)]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .flatMap((name): PluginLandmark[] => {
      const look = landmarkLookOf(name);

      return look === undefined
        ? []
        : [{ name, like: look.like, scale: look.scale }];
    });

/**
 * How a landmark's place is found (`sprawl.ts`): how wide it is across its front, and how deep; the way round from
 *  north it's tried first (east of north, a whole turn being 2π); and how far round from there it's tried each way,
 *  clockwise first, in thirty-seconds of a turn, sixteen at the most: no more than a quarter turn each way from north
 *  keeps a tall one's middle no further forward than its city's, beyond its units, as they're seen from the south.
 */
export type Footing = {
  width: number;
  depth: number;
  heading: number;
  round: number;
};

/**
 * Each landmark's footing.
 *  - A palace is about three lots by two, behind the plaza, as near north as there's room. With a street out every
 *    way, there's room for it on the square and diamond grids only on the last ring out its sprawl tries inside the
 *    walls, so a larger one would leave some capitals with none.
 *  - The others are about two lots across, so they stand out among the houses: a temple tried first to the north-west,
 *    a marketplace to the east, each as far round as there's room, and a factory, whose chimneys rise over the city,
 *    behind its middle, as a palace is. A fifth larger each way, some cities on the hex grid with four streets or
 *    more would have no room for a factory.
 *  - A library is smaller, about a lot across, so it crowds out few houses, tried first to the south-west.
 *  - A colosseum is about two lots across and a little less deep, low enough to stand in front, to the south-east.
 *  - A cathedral is long and narrow, its spire over the city, so behind its middle, as a factory is.
 *  - A granary is small, two silos side by side, tried first to the south.
 *  - A university is about a lot and a half across, a hall with a tower over its middle, tried first to the east.
 *  - Barracks are long and shallow, two low wings with a yard between, tried first to the west.
 *  - A courthouse is about a lot across, with a portico at its front, tried first to the north-east.
 *  - A bank is about a lot across and three storeys tall, tried first to the south-east.
 *  The sprawl suite's check says where each finds room, and that a factory's chimneys, at its back, stand behind the
 *  middle.
 */
export const FOOTINGS: { readonly [landmark in Landmark]: Footing } = {
  Palace: { width: 0.16, depth: 0.1, heading: 0, round: 8 },
  Temple: { width: 0.1, depth: 0.08, heading: -Math.PI / 4, round: 16 },
  Marketplace: { width: 0.1, depth: 0.1, heading: Math.PI / 2, round: 16 },
  Factory: { width: 0.11, depth: 0.08, heading: 0, round: 8 },
  Library: { width: 0.06, depth: 0.05, heading: (-Math.PI * 3) / 4, round: 16 },
  Colosseum: { width: 0.1, depth: 0.08, heading: (Math.PI * 3) / 4, round: 16 },
  Cathedral: { width: 0.06, depth: 0.09, heading: 0, round: 8 },
  Granary: { width: 0.05, depth: 0.035, heading: Math.PI, round: 16 },
  University: { width: 0.08, depth: 0.05, heading: Math.PI / 2, round: 16 },
  Barracks: { width: 0.07, depth: 0.045, heading: -Math.PI / 2, round: 16 },
  Courthouse: { width: 0.05, depth: 0.05, heading: Math.PI / 4, round: 16 },
  Bank: { width: 0.045, depth: 0.045, heading: (Math.PI * 3) / 4, round: 16 },
};

/**
 * How much room each shape only a tile improvement is drawn as takes (`IMPROVEMENT_SHAPES`), at a scale of 1, as a
 *  landmark's footing: a camp's yard, and a derrick's floor with its engine house.
 */
export const IMPROVEMENT_FOOTINGS: {
  readonly [shape in ImprovementShape]: Pick<Footing, 'width' | 'depth'>;
} = {
  Camp: { width: 0.2, depth: 0.13 },
  Derrick: { width: 0.13, depth: 0.08 },
};

/** A plugin's landmark's footing: that of the landmark it's drawn like, `scale` its size each way, facing as it does. */
export const footingOf = ({ like, scale }: PluginLandmark): Footing => {
  const { width, depth, heading, round } = FOOTINGS[like];

  return { width: width * scale, depth: depth * scale, heading, round };
};

/** How wide a palace is across its front, and how deep. */
export const PALACE = {
  width: FOOTINGS.Palace.width,
  depth: FOOTINGS.Palace.depth,
} as const;

export default landmarksOf;
