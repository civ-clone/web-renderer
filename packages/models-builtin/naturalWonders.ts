// What a game's plugin's natural wonder is drawn as on the 3D map (docs/3d-renderer.md §7.7): one of a few shapes of the
//  land, made by code as the Wonders' looks are (`wonderLooks.ts`), filling its square. A natural wonder is a terrain
//  feature, as a special is (Horse, Oil), named by the engine's class name for it (`MountFuji`); one the page gives a
//  look (`naturalWonderLooks` in `@civ-clone/ui-map`) is a natural wonder, drawn so in place of a special. Here, with
//  the built-in specials, so the page's registry can check what it's given, as `landmarkLooks` does.

import { specialTable } from './specials';
import type { WonderPart, WonderShape } from './wonderLooks';

/**
 * The shapes a natural wonder is drawn as, each of the land, not a building:
 *  - `peak`: a snow-capped cone of rock (Mount Fuji, Kilimanjaro, Mount Sinai);
 *  - `volcano`: a dark cone, glowing at its top, smoke rising from it (Krakatoa);
 *  - `rock`: a red monolith, steep-sided and rounded on top (Uluru);
 *  - `geyser`: a pool in its pale terrace, its plume of steam rising (Old Faithful);
 *  - `reef`: coral in the shallows, at the water's surface (the Great Barrier Reef).
 */
export const NATURAL_WONDER_SHAPES = [
  'peak',
  'volcano',
  'rock',
  'geyser',
  'reef',
] as const;

export type NaturalWonderShape = (typeof NATURAL_WONDER_SHAPES)[number];

/** How much smaller and larger than its shape's own size a natural wonder may be drawn. */
export const NATURAL_WONDER_LOOK_SMALLEST = 0.5,
  NATURAL_WONDER_LOOK_LARGEST = 1.5;

/**
 * What a game's plugin's natural wonder is drawn as on the 3D map: its `shape`, and `scale`, how much larger or smaller
 *  than that shape's own size (`NATURAL_WONDER_LOOK_SMALLEST` to `NATURAL_WONDER_LOOK_LARGEST`, 1 where it's left out),
 *  smaller where its square hasn't the room. `{ shape: 'peak' }` for Mount Fuji, say.
 */
export type NaturalWonderLook = {
  shape: NaturalWonderShape;
  scale?: number;
};

/**
 * The terrain features the map draws already, which a plugin can't make natural wonders: each special the built-in
 *  set knows (`specialTable`, but those keyed by a terrain too), and rivers, drawn as rivers.
 */
export const BUILT_IN_FEATURES: readonly string[] = [
  ...Object.keys(specialTable).filter((key) => !key.includes(':')),
  'River',
];

/**
 * Refuses, saying why, a look a game's plugin gives its terrain feature `type` that the map can't draw: one for a
 *  feature the map draws already (`BUILT_IN_FEATURES`); a name that isn't an engine's class name, or that every object
 *  has (`toString`); a shape the map doesn't draw; or a scale out of its range. The page keeps those it takes
 *  (`naturalWonderLooks` in `@civ-clone/ui-map`).
 */
export const checkNaturalWonderLook = (look: unknown, type: string): void => {
  if (BUILT_IN_FEATURES.includes(type)) {
    throw new TypeError(`${type} is drawn on the map already.`);
  }

  if (!/^[A-Za-z]+$/.test(type) || type in Object.prototype) {
    throw new TypeError(
      `A natural wonder's look is given by its feature's class name, not '${type}'.`
    );
  }

  if (typeof look !== 'object' || look === null) {
    throw new TypeError(`${type}'s look needs a shape.`);
  }

  const { shape, scale } = look as Partial<
    Record<keyof NaturalWonderLook, unknown>
  >;

  if (!(NATURAL_WONDER_SHAPES as readonly unknown[]).includes(shape)) {
    throw new TypeError(
      `${type}'s look needs a shape the map draws: ${NATURAL_WONDER_SHAPES.join(
        ', '
      )}.`
    );
  }

  if (
    scale !== undefined &&
    (typeof scale !== 'number' ||
      !Number.isFinite(scale) ||
      scale < NATURAL_WONDER_LOOK_SMALLEST ||
      scale > NATURAL_WONDER_LOOK_LARGEST)
  ) {
    throw new TypeError(
      `${type}'s look's scale is from ${NATURAL_WONDER_LOOK_SMALLEST} to ${NATURAL_WONDER_LOOK_LARGEST}.`
    );
  }
};

/** The looks of a game's plugins' natural wonders, by type: the page's, handed to the 3D map (`MapView3DDeps`). */
export type PluginNaturalWonderLooks = (
  type: string
) => NaturalWonderLook | undefined;

const noPluginLooks: PluginNaturalWonderLooks = () => undefined;

let pluginLooks: PluginNaturalWonderLooks = noPluginLooks;

/** Where `naturalWonderLookOf` finds a game's plugins' natural wonders' looks from now on: the 3D map sets it. */
export const lookUpPluginNaturalWonders = (
  looks: PluginNaturalWonderLooks
): (() => void) => {
  // A function of this call's own, so what stops it can't stop a later one's.
  const installed: PluginNaturalWonderLooks = (type) => looks(type);

  pluginLooks = installed;

  return (): void => {
    if (pluginLooks === installed) {
      pluginLooks = noPluginLooks;
    }
  };
};

/**
 * What a game's plugin's terrain feature of `type` is drawn as (`lookUpPluginNaturalWonders`), so whether it's a
 *  natural wonder: nothing for one that isn't, or one the map draws already.
 */
export const naturalWonderLookOf = (
  type: string
): NaturalWonderLook | undefined =>
  BUILT_IN_FEATURES.includes(type) || type in Object.prototype
    ? undefined
    : pluginLooks(type);

const ROCK = '#7d7266',
  SCREE = '#6a6158',
  SNOW = '#f2f4f6',
  ASH = '#4f4642',
  EMBER = '#e0582a',
  SMOKE = '#a8a6a2',
  OCHRE = '#b8562e',
  OCHRE_TOP = '#c96a3a',
  SINTER = '#e4dac2',
  POOL = '#4aa8c4',
  STEAM = '#f4f7f9',
  SAND = '#e2d6a4';

const part = (
  shape: WonderShape,
  at: readonly [number, number, number],
  size: readonly [number, number, number],
  colour: string
): WonderPart => ({ shape, at, size, colour });

/**
 * Each shape's parts, as a Wonder's are (`WonderPart`, in world units as the largest Wonder's footing,
 *  `WONDER_LOOK_FOOTING`: x within ±0.13, z within ±0.1), scaled to the site it's given. A reef, at sea, from the
 *  water's surface, its coral a little below it.
 */
export const NATURAL_WONDER_PARTS: {
  readonly [shape in NaturalWonderShape]: readonly WonderPart[];
} = {
  // A broad cone of rock, a shoulder beside it, and snow on its top: the cap a cone of the same slope, a little over it.
  peak: [
    part('cone', [-0.07, 0, 0.03], [0.12, 0.09, 0.1], SCREE),
    part('cone', [0, 0, 0], [0.25, 0.24, 0.2], ROCK),
    part('cone', [0, 0.152, 0], [0.098, 0.09, 0.079], SNOW),
  ],
  // A dark cone, its top glowing, smoke rising off it and drifting.
  volcano: [
    part('cone', [0, 0, 0], [0.25, 0.18, 0.2], ASH),
    part('cone', [0, 0.135, 0], [0.065, 0.047, 0.052], EMBER),
    part('plume', [0, 0.17, 0], [0.6, 0.6, 0.6], SMOKE),
  ],
  // A long red monolith, steep-sided, its top rounded.
  rock: [
    part('box', [0, 0, 0], [0.23, 0.06, 0.13], OCHRE),
    part('dome', [0, 0.06, 0], [0.23, 0.035, 0.13], OCHRE_TOP),
  ],
  // A pale terrace, its pool, the low cone of its vent, and the plume of steam rising from it.
  geyser: [
    part('cylinder', [0, 0, 0], [0.22, 0.012, 0.18], SINTER),
    part('cylinder', [0.02, 0.012, 0.01], [0.12, 0.003, 0.1], POOL),
    part('cone', [0.02, 0.012, 0.01], [0.04, 0.02, 0.04], SINTER),
    part('steam', [0.02, 0.028, 0.01], [0.1, 0.5, 0.1], STEAM),
  ],
  // Sand under the shallows, and coral on it: mounds and branches of several colours, their tops at the surface.
  reef: [
    part('cylinder', [0, -0.02, 0], [0.25, 0.012, 0.19], SAND),
    ...(
      [
        [-0.08, -0.05, 0.06, '#e07a6a'],
        [-0.03, 0.04, 0.05, '#e8a04a'],
        [0.02, -0.03, 0.07, '#9a5aa8'],
        [0.07, 0.05, 0.05, '#e07a6a'],
        [0.09, -0.04, 0.04, '#e8c64a'],
        [-0.06, 0.06, 0.04, '#d85a8a'],
        [0.04, 0.0, 0.045, '#e8a04a'],
      ] as const
    ).map(([x, z, wide, colour]) =>
      part('dome', [x, -0.012, z], [wide, 0.016, wide * 0.8], colour)
    ),
    ...(
      [
        [-0.01, -0.07],
        [0.06, 0.08],
        [-0.1, 0.02],
      ] as const
    ).map(([x, z]) =>
      part('cylinder', [x, -0.012, z], [0.008, 0.02, 0.008], '#d85a8a')
    ),
  ],
};
