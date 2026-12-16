// What each square yields, on the 3D map (docs/3d-renderer.md §11, the `y` key): tokens standing in the world over
//  each square's middle, facing the camera, as strategy maps show them. One token for each kind it yields, in the 2D
//  map's order, two to a row, with how many beside it where there's more than one (#1463): a row of the same icon over
//  and over hid the land it described. As big as fits the square seen from above, so they shrink with distance like
//  the land, and a nearer hill hides them.

import { Yield } from '@civ-clone/ui-protocol/types';
import { netTileYields } from '@civ-clone/ui-client/lib/yieldMap';
import type { Topology } from '@civ-clone/ui-client/lib/topologyFor';
import type { GroundLayout } from './layouts';
import { TILE_MARK_SIZE } from '@civ-clone/ui-client/lib/tileMarkLook';

/** How much of the circle inside a square a block of tokens takes, so neighbouring blocks don't touch. */
export const YIELDS_FILL = 0.9;

/**
 * How many of a kind a square shows as that many tokens, side by side: more than that, and it's one token and a
 *  number.
 */
export const YIELD_REPEATS = 1;

/** A digit's name among a mesh's `names`: no yield is called by one. */
export const digitName = (digit: number): string => `#${digit}`;

// A block's shape, in tokens: how many kinds a row has at the most, the room between two kinds, how far a token
//  repeated is from the one before it, and how big a number's digits are, how far each is from the one before it, and
//  where the first is from its token's middle, right and up: at its foot, on its right. Two kinds to a row, so three
//  kinds are two over one, and tokens and their numbers are as big as the square has room for: a number has to be
//  read from as far out as a game begins.
const ROW = 2,
  BETWEEN = 0.14,
  REPEAT = 0.6,
  DIGIT = 0.7,
  DIGIT_STEP = 0.62,
  DIGIT_AT: readonly [number, number] = [0.36, -0.15],
  // As wide and as far down as a block's taken to be at the least, two rows of kinds each with a number of one
  //  digit: so a square with one kind hasn't a token twice the size of its neighbour's with three.
  NARROWEST = ROW * (0.5 + DIGIT_AT[0] + DIGIT / 2) + (ROW - 1) * BETWEEN,
  SHORTEST = 2;

// How many marks a tile has room for, as a square one has on the 2D map; and how big each is, of the circle inside a tile: a row of them
//  across its middle has its lower corners on the circle.
const MARKS = Math.floor(1 / TILE_MARK_SIZE),
  MARK_SIZE = 0.5 / Math.hypot(MARKS / 2, 1);

/** A square's yields, and where they stand: over its middle (`u`, height, `v`) on the land as it's drawn. */
export type YieldSquare = {
  at: readonly [number, number, number];
  yields: Pick<Yield<string>, '_' | 'value'>[];
};

/**
 * One thing drawn of a square's yields, a token or a digit of its number: which, its place in the block, in tokens
 *  from the block's middle, right and up, and how big it is, in tokens.
 */
export type YieldSlot = { _: string; right: number; up: number; scale: number };

/**
 * Every token and digit to draw, as the stage takes them: each one's square's middle (`u`, height, `v`, three to
 *  each), its place in its block (right and up, in its own size, two to each), how big it is (in the world's units,
 *  one to each), and which of `names` it is (one to each).
 */
export type YieldMesh = {
  count: number;
  anchors: Float32Array;
  slots: Float32Array;
  sizes: Float32Array;
  cells: Float32Array;
  names: string[];
};

// One kind's part of a block: what's drawn of it, from its own left edge and middle line, and how wide it is.
const kindOf = (
  _: string,
  value: number,
  repeats: number
): { wide: number; slots: YieldSlot[] } => {
  if (value <= repeats) {
    return {
      wide: 1 + (value - 1) * REPEAT,
      slots: Array.from({ length: value }, (__, index) => ({
        _,
        right: 0.5 + index * REPEAT,
        up: 0,
        scale: 1,
      })),
    };
  }

  const digits = [...String(value)].map(Number);

  return {
    // Its token, and as far as its number's last digit reaches past it.
    wide:
      0.5 + DIGIT_AT[0] + (digits.length - 1) * DIGIT_STEP * DIGIT + DIGIT / 2,
    slots: [
      { _, right: 0.5, up: 0, scale: 1 },
      ...digits.map((digit, index) => ({
        _: digitName(digit),
        right: 0.5 + DIGIT_AT[0] + index * DIGIT_STEP * DIGIT,
        up: DIGIT_AT[1],
        scale: DIGIT,
      })),
    ],
  };
};

/**
 * A square's tokens, centred on the block they make, and how far across and down that block is, in tokens: each kind
 *  it yields, in the 2D map's order, `ROW` to a row; one of up to `repeats` shown as that many tokens, and of more as
 *  one token and a number.
 */
export const yieldSlots = (
  yields: Pick<Yield<string>, '_' | 'value'>[],
  repeats = YIELD_REPEATS
): { across: number; down: number; slots: YieldSlot[] } => {
  const kinds = netTileYields(yields)
      // As the 2D map sorts them (`tileYieldGrid`).
      .sort((a, b) => a._.charCodeAt(0) - b._.charCodeAt(0))
      .map(({ _, value }) => kindOf(_, value, repeats)),
    rows = Array.from({ length: Math.ceil(kinds.length / ROW) }, (_, row) =>
      kinds.slice(row * ROW, (row + 1) * ROW)
    ),
    widths = rows.map(
      (row) =>
        row.reduce((total, { wide }) => total + wide, 0) +
        (row.length - 1) * BETWEEN
    ),
    down = rows.length;

  return {
    across: Math.max(0, ...widths),
    down,
    slots: rows.flatMap((row, at) => {
      let left = -widths[at]! / 2;

      return row.flatMap(({ wide, slots }) => {
        const from = left;

        left += wide + BETWEEN;

        return slots.map((slot) => ({
          ...slot,
          right: from + slot.right,
          up: (down - 1) / 2 - at + slot.up,
        }));
      });
    }),
  };
};

/**
 * How big a square's tokens are, in the world's units, on a square with a circle `inner` across inside it: its block,
 *  `across` tokens by `down`, fitted in that circle, so it fits the square from above however the camera's turned. A
 *  block narrower than `NARROWEST` or with fewer rows than `SHORTEST` is fitted as if it were that big, so the tokens
 *  of squares with up to four kinds, their numbers of one digit, are all one size.
 */
export const yieldIconSize = (
  across: number,
  down: number,
  inner: number
): number =>
  (YIELDS_FILL * inner) /
  Math.hypot(Math.max(across, NARROWEST), Math.max(down, SHORTEST));

/**
 * How wide a circle fits inside a square of `layout`, in the world's units: as far as it is to a neighbour across an
 *  edge, from its middle to theirs, the nearest. The grid's squares are all alike.
 */
export const innerOf = (
  layout: Pick<GroundLayout, 'centre'>,
  topology: Pick<Topology, 'edgeDirections' | 'offset'>
): number => {
  const [u, v] = layout.centre(0, 0);

  return Math.min(
    ...topology.edgeDirections().map((direction) => {
      const [x, y] = topology.offset(direction, 0, 0),
        [toU, toV] = layout.centre(x, y);

      return Math.hypot(toU - u, toV - v);
    })
  );
};

/** A square's tokens, laid out: where they stand, how big they are, and each one's place in its block. */
export type LaidYields = {
  at: readonly [number, number, number];
  size: number;
  slots: YieldSlot[];
};

/** A square's tokens laid out on squares `inner` across, or nothing where it yields nothing. */
export const laidYields = (
  { at, yields }: YieldSquare,
  inner: number
): LaidYields | null => {
  const { across, down, slots } = yieldSlots(yields);

  return slots.length === 0
    ? null
    : { at, size: yieldIconSize(across, down, inner), slots };
};

/** A mark's name among a mesh's `names`: no yield is called by one. */
export const markName = (id: string): string => `mark:${id}`;

/**
 * The marks a game's plugins put on a tile (`tileMarks`), by id, laid out at `at` on a tile `inner` across: each a badge
 *  in its lower left as the camera sees it, the next beside it, as many as a square tile has on the 2D map. A row of them, the lower half
 *  of their block, fits in the circle, as the yields' does, so it's on its own tile however the camera's turned.
 */
export const laidMarks = (
  at: LaidYields['at'],
  ids: readonly string[],
  inner: number
): LaidYields => ({
  at,
  size: inner * MARK_SIZE,
  slots: ids.slice(0, MARKS).map((id, index) => ({
    _: markName(id),
    right: index + 0.5 - MARKS / 2,
    up: -0.5,
    scale: 1,
  })),
});

/**
 * Every token and digit of `squares`, laid out already, as the stage draws them: its `names` in order, whichever
 *  square came first, so the same kinds and digits are the same atlas, whatever order squares come in.
 */
export const yieldMesh = (squares: Iterable<LaidYields>): YieldMesh => {
  const laid = [...squares],
    count = laid.reduce((total, { slots }) => total + slots.length, 0),
    mesh: YieldMesh = {
      count,
      anchors: new Float32Array(count * 3),
      slots: new Float32Array(count * 2),
      sizes: new Float32Array(count),
      cells: new Float32Array(count),
      names: [],
    },
    cells = new Map<string, number>();
  let index = 0;

  laid.forEach(({ at, size, slots }) => {
    slots.forEach(({ _, right, up, scale }) => {
      let cell = cells.get(_);

      if (cell === undefined) {
        cell = mesh.names.push(_) - 1;
        cells.set(_, cell);
      }

      mesh.anchors[index * 3] = at[0];
      mesh.anchors[index * 3 + 1] = at[1];
      mesh.anchors[index * 3 + 2] = at[2];
      // Its place in its own size, as the stage moves it.
      mesh.slots[index * 2] = right / scale;
      mesh.slots[index * 2 + 1] = up / scale;
      mesh.sizes[index] = size * scale;
      mesh.cells[index] = cell;
      index++;
    });
  });

  // In order, and each one's cell with it.
  const sorted = [...mesh.names].sort(),
    moved = mesh.names.map((name) => sorted.indexOf(name));

  mesh.cells.forEach((cell, at) => {
    mesh.cells[at] = moved[cell]!;
  });
  mesh.names = sorted;

  return mesh;
};
