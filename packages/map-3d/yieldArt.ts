// The yields' tokens as the 3D map draws them itself (#1463): each kind a shape of its own, told apart by its outline
//  before its colour, drawn large with a dark edge round it, so it reads on light land and dark alike and is soft,
//  not blocks, seen close, as the 2D map's pixel icons weren't. A sheaf for food, a shield for
//  production, a coin for trade; and the digits of how many. A kind with no drawing here keeps the map's pack's icon,
//  or the interface's (`yieldIcons.ts`), so a set of rules with yields of its own still shows them.
//
// Each is drawn in a box one unit across, from its top left, `y` down the page.

import { digitName } from './yields';

/** Which drawings these are: a part of the atlas's key, so one drawn before they changed is drawn again. */
export const YIELD_ART = '1';

type Context = CanvasRenderingContext2D;

// The dark edge round every token, and how wide it is.
const EDGE = '#1b222c',
  EDGE_WIDTH = 0.085;

// A shape filled from light at its top left to dark at its bottom right, as the sun lights the land, with the dark
//  edge round it.
const solid = (
  context: Context,
  trace: () => void,
  light: string,
  dark: string
): void => {
  const shade = context.createLinearGradient(0.15, 0.1, 0.85, 0.9);

  shade.addColorStop(0, light);
  shade.addColorStop(1, dark);
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.beginPath();
  trace();
  context.closePath();
  context.strokeStyle = EDGE;
  context.lineWidth = EDGE_WIDTH * 2;
  context.stroke();
  context.fillStyle = shade;
  context.fill();
};

// A line inside a shape, for what's on it.
const line = (
  context: Context,
  trace: () => void,
  colour: string,
  width: number
): void => {
  context.beginPath();
  trace();
  context.strokeStyle = colour;
  context.lineWidth = width;
  context.stroke();
};

// A sheaf of wheat: its ears fanned out at the top, tied at the waist, its stalks spread at the foot.
const sheaf = (context: Context): void => {
  solid(
    context,
    () => {
      context.moveTo(0.1, 0.24);
      context.quadraticCurveTo(0.5, -0.04, 0.9, 0.24);
      context.lineTo(0.62, 0.56);
      context.lineTo(0.8, 0.9);
      context.lineTo(0.2, 0.9);
      context.lineTo(0.38, 0.56);
    },
    '#f6ecb4',
    '#b99a4a'
  );

  // Its stalks, from the tie out to its ears and down to its foot.
  [-0.3, -0.15, 0, 0.15, 0.3].forEach((lean) => {
    line(
      context,
      () => {
        context.moveTo(0.5 + lean * 0.25, 0.54);
        context.lineTo(0.5 + lean * 1.05, 0.17 + Math.abs(lean) * 0.2);
      },
      'rgba(122, 78, 14, 0.55)',
      0.03
    );
    line(
      context,
      () => {
        context.moveTo(0.5 + lean * 0.25, 0.62);
        context.lineTo(0.5 + lean * 0.75, 0.86);
      },
      'rgba(122, 78, 14, 0.55)',
      0.03
    );
  });

  // Its tie.
  line(
    context,
    () => {
      context.moveTo(0.37, 0.58);
      context.lineTo(0.63, 0.58);
    },
    '#4f7a2a',
    0.1
  );
};

// A shield: flat across the top, straight down its sides, to a point at its foot; a boss on it.
const shield = (context: Context): void => {
  solid(
    context,
    () => {
      context.moveTo(0.12, 0.1);
      context.lineTo(0.88, 0.1);
      context.lineTo(0.88, 0.48);
      context.quadraticCurveTo(0.88, 0.77, 0.5, 0.9);
      context.quadraticCurveTo(0.12, 0.77, 0.12, 0.48);
    },
    '#c9d3df',
    '#5d6b7d'
  );

  // Its rim, inside its edge, and the boss at its middle.
  line(
    context,
    () => {
      context.moveTo(0.24, 0.22);
      context.lineTo(0.76, 0.22);
      context.lineTo(0.76, 0.48);
      context.quadraticCurveTo(0.76, 0.69, 0.5, 0.78);
      context.quadraticCurveTo(0.24, 0.69, 0.24, 0.48);
      context.closePath();
    },
    'rgba(40, 52, 68, 0.6)',
    0.045
  );
  context.beginPath();
  context.arc(0.5, 0.47, 0.1, 0, Math.PI * 2);
  context.fillStyle = '#e9eef4';
  context.fill();
  context.strokeStyle = 'rgba(40, 52, 68, 0.75)';
  context.lineWidth = 0.035;
  context.stroke();
};

// A coin: round, a ring inside its rim.
const coin = (context: Context): void => {
  solid(
    context,
    () => context.arc(0.5, 0.5, 0.39, 0, Math.PI * 2),
    '#ffd95e',
    '#cf7d0c'
  );
  line(
    context,
    () => context.arc(0.5, 0.5, 0.26, 0, Math.PI * 2),
    'rgba(138, 86, 8, 0.7)',
    0.05
  );
  // The light on its face.
  line(
    context,
    () => context.arc(0.5, 0.5, 0.26, Math.PI * 1.05, Math.PI * 1.55),
    'rgba(255, 250, 220, 0.85)',
    0.05
  );
};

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

const drawings: { [name: string]: (context: Context) => void } = {
  Food: sheaf,
  Production: shield,
  Trade: coin,
  ...Object.fromEntries(
    Array.from({ length: 10 }, (_, value) => [
      digitName(value),
      digit(String(value)),
    ])
  ),
};

/** Whether the map draws `name` itself: a yield it has a token for, or a digit. */
export const drawsYield = (name: string): boolean =>
  Object.prototype.hasOwnProperty.call(drawings, name);

/** Draws `name` in the box `size` px across whose top left is at (`x`, `y`): nothing for one the map doesn't draw. */
export const drawYield = (
  context: Context,
  name: string,
  x: number,
  y: number,
  size: number
): void => {
  if (!drawsYield(name)) {
    return;
  }

  context.save();
  context.translate(x, y);
  context.scale(size, size);
  drawings[name]!(context);
  context.restore();
};
