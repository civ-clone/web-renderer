// The yields' tokens as the 3D map draws them itself (#1463): the icons drawn in code for it (`drawnIcons.ts`), each
//  kind a shape of its own, told apart by its outline before its colour, drawn large with a dark edge round it, so it
//  reads on light land and dark alike and is soft, not blocks, seen close, as the 2D map's pixel icons weren't; and
//  the digits of how many. A kind with no drawing keeps the map's pack's icon, or the interface's (`yieldIcons.ts`),
//  so a set of rules with yields of its own still shows them.
//
// Each is drawn in a box one unit across, from its top left, `y` down the page.

import {
  DRAWN_ICONS,
  drawIcon,
  drawsIcon,
} from '@civ-clone/ui-client/lib/drawnIcons';
import { digitName } from './yields';

/** Which drawings these are: a part of the atlas's key, so one drawn before they changed is drawn again. */
export const YIELD_ART = `${DRAWN_ICONS}.1`;

type Context = CanvasRenderingContext2D;

// The dark edge round a digit, as round every token.
const EDGE = '#1b222c';

// A digit: white, the dark edge round it, in the system's own font, so there's none to wait for.
const digit =
  (text: string) =>
  (context: Context): void => {
    // Set a hundred px high in a box a hundred across: a font asked for at 1px is rounded as each browser likes.
    context.scale(0.01, 0.01);
    context.font =
      "800 100px system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    context.lineJoin = 'round';
    context.strokeStyle = EDGE;
    context.lineWidth = 22;
    context.strokeText(text, 50, 86);
    context.fillStyle = '#ffffff';
    context.fillText(text, 50, 86);
  };

const digits: { [name: string]: (context: Context) => void } =
  Object.fromEntries(
    Array.from({ length: 10 }, (_, value) => [
      digitName(value),
      digit(String(value)),
    ])
  );

const isDigit = (name: string): boolean =>
  Object.prototype.hasOwnProperty.call(digits, name);

/** Whether the map draws `name` itself: a yield it has a token for, or a digit. */
export const drawsYield = (name: string): boolean =>
  isDigit(name) || drawsIcon(name);

/** Draws `name` in the box `size` px across whose top left is at (`x`, `y`): nothing for one the map doesn't draw. */
export const drawYield = (
  context: Context,
  name: string,
  x: number,
  y: number,
  size: number
): void => {
  if (!isDigit(name)) {
    drawIcon(context, name, x, y, size);

    return;
  }

  context.save();
  context.translate(x, y);
  context.scale(size, size);
  digits[name]!(context);
  context.restore();
};
