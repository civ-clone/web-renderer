import { Registry } from '@civ-clone/ui-platform/lib/registry';
import { Unit } from '@civ-clone/ui-protocol/types';

/** Where a mark is drawn on the 2D map: a square `size` px across, its top-left corner at `x`, `y`, on the map's canvas. */
export type UnitMarkBox = { x: number; y: number; size: number };

/**
 * A unit as a mark is given it: the page's, with whatever fields its game's plugins have it sent (`experience`), read
 *  without a cast.
 */
export type MarkedUnit = Unit & { readonly [field: string]: unknown };

/**
 * How a mark looks:
 *  - `text`, a character or two the 3D map adds to the unit's flag label (`⌃`), after what it already says there (the
 *    stack's size, what the unit's busy with, a promotion's ★);
 *  - `draw`, what draws it, on the 2D map into `box`, a square at the corner of the unit's tile, as the map is drawn:
 *    at the size it's shown at, never into the unit's cached sprite. It's clipped to the box, and should draw the same
 *    thing for the same unit, as it's drawn again each time the unit's tile is;
 *  - `flag`, for a mark better drawn than said on the 3D map too (a religion's icon): what names how it looks, so it's
 *    drawn once for all that look the same, and again when that changes (the art its picture is from, say). The flag's
 *    label then has the mark as `draw` draws it, in place of `text`, which is there only where it can't be drawn: into a box
 *    of the label's size, on a canvas of its own.
 */
export type UnitMarkLook = {
  text: string;
  flag?: string;
  draw: (context: CanvasRenderingContext2D, box: UnitMarkBox) => void;
};

/** A mark drawn on the 3D map's flag: `id` names how it looks, and `text` is what's said where it can't be drawn. */
export type FlagDrawing = Pick<UnitMarkLook, 'text' | 'draw'> & { id: string };

/** A mark as the 3D map's flag has it: its text, or its drawing. */
export type FlagMark = string | FlagDrawing;

/**
 * A mark a game's plugin adds to a unit on the map (docs/promotions-plan.md §11): `mark` says how it looks for a unit,
 *  from what the unit's data carries, or `null` for a unit it doesn't mark. Read whenever the unit is drawn, so it should
 *  be cheap. The maps know nothing of whose the unit is or what the mark means: a mark for the player's own units alone
 *  reads what only they are sent (`experience`, say), which another player's unit doesn't have. Drawn in `order`,
 *  lowest first: on the 2D map from the right-hand corner leftwards, each straight after the unit and its status, so
 *  the next unit drawn covers it as it covers the unit (no z-index), as many as fit across the tile; on the 3D map, on
 *  its flag's label, those said and then those drawn there (`flag`), each in that order. Register marks as the game starts: one registered or dropped later shows on a unit
 *  only as its tile is next drawn.
 */
export type UnitMark = {
  order: number;
  mark: (unit: MarkedUnit) => UnitMarkLook | null;
  /**
   * The unit's fields `mark` reads (`['experience']`), so a patch that changes only them draws the unit again. Its type,
   *  owner, tile, what it's busy with and its improvements are watched already (`GameState`). Only a field the unit
   *  carries inline (as its AdditionalData is sent) is compared: a change inside another object it refers to isn't seen.
   */
  reads?: readonly string[];
};

export const unitMarks = new Registry<UnitMark>('unit mark', (entry, id) => {
  const { order, mark } = (entry ?? {}) as Partial<UnitMark>;

  if (!Number.isFinite(order)) {
    throw new TypeError(`${id}'s order must be a number.`);
  }

  if (typeof mark !== 'function') {
    throw new TypeError(`${id} must have a mark function.`);
  }

  const { reads } = entry as Partial<UnitMark>;

  if (
    reads !== undefined &&
    !(
      Array.isArray(reads) &&
      reads.every((field) => typeof field === 'string' && field !== '')
    )
  ) {
    throw new TypeError(`${id}'s reads must be a list of the unit's fields.`);
  }
});

// The entries in order, kept as the registry changes rather than sorted afresh for every unit drawn.
let sorted: [string, UnitMark][] = [];

// The unit fields the marks read, beyond those the map watches already.
let fields: string[] = [];

// The entries that have failed, each said once rather than for every unit drawn: again once they change.
const failed = new Set<string>();

unitMarks.onChange((): void => {
  failed.clear();
  sorted = unitMarks.entries().sort(([, a], [, b]) => a.order - b.order);
  fields = [...new Set(sorted.flatMap(([, { reads }]) => reads ?? []))].sort();
});

const isLook = (look: unknown): look is UnitMarkLook => {
  const { text, draw, flag } = (look ?? {}) as Partial<UnitMarkLook>;

  return (
    typeof text === 'string' &&
    typeof draw === 'function' &&
    (flag === undefined || typeof flag === 'string')
  );
};

/** Whether any mark is registered: with none, the maps ask nothing of a unit. */
export const hasUnitMarks = (): boolean => sorted.length > 0;

/** The unit fields the marks read (`UnitMark['reads']`), sorted: what a patch changing redraws the unit's tile. */
export const unitMarkFields = (): readonly string[] => fields;

// `unit`'s marks, in order, each with its entry's id.
const marksOf = (unit: Unit): [string, UnitMarkLook][] =>
  sorted.flatMap(([id, { mark }]): [string, UnitMarkLook][] => {
    try {
      const look = mark(unit as MarkedUnit);

      if (look === null || look === undefined) {
        return [];
      }

      if (!isLook(look)) {
        throw new TypeError(`${id} gave a mark without its text and drawing.`);
      }

      return [[id, look]];
    } catch (error) {
      if (!failed.has(id)) {
        failed.add(id);
        console.error(error);
      }

      return [];
    }
  });

/**
 * `unit`'s marks, in order. One that fails, or gives something that isn't a look, is logged once and left out, so the
 *  rest are drawn.
 */
export const unitMarksFor = (unit: Unit): UnitMarkLook[] =>
  marksOf(unit).map(([, look]) => look);

/**
 * `unit`'s marks as the 3D map puts them on its flag's label, in order: the text of each, or its drawing where it's to
 *  be drawn there (`UnitMarkLook['flag']`), named by its entry and how it looks.
 */
export const unitFlagMarksFor = (unit: Unit): FlagMark[] =>
  marksOf(unit).map(([id, { text, draw, flag }]) =>
    flag === undefined ? text : { id: `${id}:${flag}`, text, draw }
  );

/**
 * Draws `unit`'s marks onto `context` (the 2D map's), on its tile drawn at `offsetX`/`offsetY`, `width` px across at
 *  this scale: each a square `size` px across, from the tile's top right-hand corner leftwards, in order, as many as
 *  fit across the tile, each clipped to its square, so nothing is drawn past what the layer clears. A mark that fails
 *  to draw is logged once, and the rest are drawn.
 */
export const drawUnitMarks = (
  context: CanvasRenderingContext2D,
  unit: Unit,
  offsetX: number,
  offsetY: number,
  width: number,
  size: number
): void => {
  if (!hasUnitMarks()) {
    return;
  }

  const left = Math.round(offsetX);

  marksOf(unit).forEach(([id, look], index) => {
    const box = {
      x: Math.round(offsetX + width - size * (index + 1)),
      y: Math.round(offsetY),
      size,
    };

    if (box.x < left) {
      return;
    }

    context.save();

    try {
      context.beginPath();
      context.rect(box.x, box.y, box.size, box.size);
      context.clip();
      look.draw(context, box);
    } catch (error) {
      if (!failed.has(`${id}:draw`)) {
        failed.add(`${id}:draw`);
        console.error(`${id}'s mark couldn't be drawn:`, error);
      }
    } finally {
      context.restore();
    }
  });
};

export default unitMarks;
