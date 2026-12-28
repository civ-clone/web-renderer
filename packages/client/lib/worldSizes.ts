import {
  CustomWorldSizeOption,
  WorldSizesAnswer,
} from '@civ-clone/ui-protocol/Requests/WorldSizes';
import topologyFor, { TopologyId } from './topologyFor';

/**
 * The world sizes New Game offers (#55). Each is Civ1's 8:5 shape, with Normal being Civ1's own 80 × 50 map, and
 * each offers its own range of civilizations, with one selected: a bigger world has room for more of them. Civ1 has 14
 * civilizations, so no size offers more. The Civilizations add-on adds 12 more to choose from (#466, #2298), but a game still
 * has at most 14. Customize World remains the place for exact values.
 *
 * `landCoverage` and `landSize` are proportions of the world, so they need no scaling here.
 */
export interface WorldSize {
  key: string;
  width: number;
  height: number;
  minPlayers: number;
  maxPlayers: number;
  players: number;
  /** Whether there is an Earth map this size, so Earth offers it. */
  earth: boolean;
}

export const worldSizes: WorldSize[] = [
  {
    key: 'tiny',
    earth: false,
    width: 40,
    height: 25,
    minPlayers: 2,
    maxPlayers: 4,
    players: 3,
  },
  {
    key: 'small',
    earth: false,
    width: 64,
    height: 40,
    minPlayers: 3,
    maxPlayers: 6,
    players: 5,
  },
  {
    key: 'normal',
    earth: true,
    width: 80,
    height: 50,
    minPlayers: 3,
    maxPlayers: 7,
    players: 7,
  },
  {
    key: 'large',
    earth: true,
    width: 104,
    height: 65,
    minPlayers: 3,
    maxPlayers: 10,
    players: 9,
  },
  {
    key: 'huge',
    earth: true,
    width: 128,
    height: 80,
    minPlayers: 3,
    maxPlayers: 14,
    players: 12,
  },
];

/** How many city states a game on `size` has (#2299), where its rules have them: one for each civilization it has. */
export const defaultCityStates = ({
  players,
}: Pick<WorldSize, 'players'>): number => players;

/** The most it can be given: two for each. */
export const mostCityStates = ({
  players,
}: Pick<WorldSize, 'players'>): number => players * 2;

/** Of `sizes`, the one nearest `width` by `height` tiles in area, or null with none, or for a size that isn't one. */
export const nearestSize = (
  sizes: WorldSize[],
  width: number,
  height: number
): WorldSize | null => {
  const area = width * height,
    away = (size: WorldSize): number =>
      Math.abs(size.width * size.height - area);

  return area > 0
    ? [...sizes].sort((a, b) => away(a) - away(b))[0] ?? null
    : null;
};

/** The sizes Earth comes in: Civ1's own map for Normal, and larger versions of it. */
export const earthWorldSizes: WorldSize[] = worldSizes.filter(
  ({ earth }) => earth
);

export const defaultWorldSize: WorldSize = worldSizes.find(
  ({ key }) => key === 'normal'
)!;

/**
 * Each size's width and height on the other grids (#89), keeping its number of tiles and its shape on screen. A
 * staggered isometric row is half a tile tall and its tiles twice as wide as they are tall, so the same world is half
 * as many tiles across and twice as many down, and a hexagonal row is three-quarters of a tile tall. Both grids need an
 * even height, to wrap north to south.
 */
const gridDimensions: {
  [id in Exclude<TopologyId, 'square'>]: { [key: string]: [number, number] };
} = {
  'staggered-iso': Object.fromEntries(
    worldSizes.map(({ key, width, height }) => [key, [width / 2, height * 2]])
  ),
  'hex-odd-r': {
    tiny: [38, 26],
    small: [61, 42],
    normal: [74, 54],
    large: [97, 70],
    huge: [119, 86],
  },
};

/**
 * The sizes Civilization's Earth comes in on the hexagonal grid (#1555): Civilization V's map sizes, Duel aside, each
 *  offering as many civilizations as the same size does on the other grids. They must match civ1-earth-generator's hex
 *  Earth maps exactly, as it has a map for no other size.
 */
const hexEarthDimensions: { [key: string]: [number, number] } = {
  tiny: [56, 36],
  small: [66, 42],
  normal: [80, 52],
  large: [104, 64],
  huge: [128, 80],
};

export const hexEarthWorldSizes: WorldSize[] = worldSizes.map((size) => {
  // Each of the sizes has a hex Earth, above.
  const [width, height] = hexEarthDimensions[size.key]!;

  return { ...size, width, height, earth: true };
});

/**
 * The sizes Civilization's Earth comes in on `topologyId`'s grid: Civ1's own map and larger ones on the square grid, and
 *  each size on the hexagonal grid (#1555). There's none on the isometric grid.
 */
export const earthWorldSizesFor = (topologyId: TopologyId): WorldSize[] =>
  topologyId === 'square'
    ? earthWorldSizes
    : topologyId === 'hex-odd-r'
    ? hexEarthWorldSizes
    : [];

/** The sizes New Game offers on `topologyId`'s grid: the same sizes, each with that grid's width and height. */
export const worldSizesFor = (topologyId: TopologyId): WorldSize[] =>
  topologyId === 'square'
    ? worldSizes
    : worldSizes.map((size) => {
        const [width, height] = gridDimensions[topologyId][size.key];

        return { ...size, width, height };
      });

/**
 * The sizes the rules offer (#1175), as New Game offers its own, or `null` for rules that offer none (Civ1's), which
 *  leave New Game offering `worldSizes`.
 */
export const ruleWorldSizes = (
  answer: WorldSizesAnswer | null | undefined
): WorldSize[] | null =>
  !Array.isArray(answer?.sizes) || answer!.sizes.length === 0
    ? null
    : answer!.sizes.map(
        ({ key, width, height, minPlayers, maxPlayers, players, earth }) => ({
          key,
          width,
          height,
          minPlayers,
          maxPlayers,
          players,
          earth,
        })
      );

/**
 * `sizes`, each offering only as many civilizations as from `minPlayers` to `maxPlayers` (#1249): the page's own sizes
 *  for rules with a range of their own (Civ2's 3 to 7), where its sizes aren't on the grid. A size whose range is
 *  wholly outside is held to the nearest end.
 */
export const withinPlayers = (
  sizes: WorldSize[],
  minPlayers: number,
  maxPlayers: number
): WorldSize[] =>
  sizes.map((size) => {
    const min = Math.min(Math.max(size.minPlayers, minPlayers), maxPlayers),
      max = Math.max(Math.min(size.maxPlayers, maxPlayers), min);

    return {
      ...size,
      minPlayers: min,
      maxPlayers: max,
      players: Math.min(max, Math.max(min, size.players)),
    };
  });

/** A problem with a size typed in: the field to fix, and the message to show there, with what it needs to say. */
export type CustomSizeProblem = {
  field: 'height' | 'width';
  message: string;
  data?: { min: number; max: number };
};

/**
 * What is wrong with a world `width` by `height` on `topologyId`'s grid, as Customize World is given them: the field
 * to fix and the message to show there, or `null` for a size the world can be. `limits` are the rules' own bounds
 * (#1175), Civ2's, when they have any.
 */
export const customSizeProblem = (
  topologyId: TopologyId,
  width: string,
  height: string,
  limits: CustomWorldSizeOption | null = null
): CustomSizeProblem | null => {
  const dimensions = { width: Number(width), height: Number(height) },
    notWhole = (['width', 'height'] as const).find(
      (field) => !Number.isInteger(dimensions[field]) || dimensions[field] < 1
    );

  if (notWhole) {
    return { field: notWhole, message: 'CustomizeWorld.whole-number' };
  }

  try {
    topologyFor({ topologyId, ...dimensions });
  } catch {
    // Any whole size will do for a square world, so this is a staggered or hexagonal world with an odd height.
    return { field: 'height', message: 'CustomizeWorld.even-height' };
  }

  if (limits === null) {
    return null;
  }

  const outside = (
    [
      ['width', dimensions.width, limits.minWidth, limits.maxWidth],
      ['height', dimensions.height, limits.minHeight, limits.maxHeight],
    ] as const
  ).find(([, value, min, max]) => value < min || value > max);

  if (outside !== undefined) {
    const [field, , min, max] = outside;

    return {
      field,
      message: `CustomizeWorld.${field}-range`,
      data: { min, max },
    };
  }

  const area = dimensions.width * dimensions.height;

  if (area < limits.minArea || area > limits.maxArea) {
    return {
      field: 'width',
      message: 'CustomizeWorld.area-range',
      data: { min: limits.minArea, max: limits.maxArea },
    };
  }

  return null;
};

/** The numbers of civilizations to offer for `size`, largest first, as the list has always been ordered. */
export const playerCounts = ({ minPlayers, maxPlayers }: WorldSize): number[] =>
  new Array(maxPlayers - minPlayers + 1)
    .fill(0)
    .map((value, index) => maxPlayers - index);

export default worldSizes;
