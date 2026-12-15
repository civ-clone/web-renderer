// The interface's icons drawn in code, not cut from a tileset's sheet (#1463): made for the 3D map, whose land they
//  stand on, and drawn by every screen while that map is in use. Each kind is a shape of its own, told apart by its
//  outline before its colour, with a dark edge round it, so it reads on light and dark alike, at a token's size on
//  the map and an icon's in a table: a sheaf for food, a shield for production, a pair of arrows for trade, a coin
//  for gold, a flask for research, a gem for luxuries, a cloud of smoke for pollution, a frowning face for
//  unhappiness and a broken coin for corruption. Named as the yields' groups are (`groupIcons`). And the status
//  bar's sun, for how near the world is to warming (#1806), in four steps from a pale one to a red one with its rays
//  flaring. And the Heal order's cross, over the unit on its button.
//
// Each is drawn in a box one unit across, from its top left, `y` down the page. Imports nothing: the map and the
//  interface both draw with it.

/** Which drawings these are: a part of any key a picture of them is kept by, so one made before they changed isn't used. */
export const DRAWN_ICONS = '3';

type Context = CanvasRenderingContext2D;

/** The dark edge round every token, and how wide it is: for a plugin's drawing of its yield to match (`yieldKinds`). */
export const EDGE = '#1b222c',
  EDGE_WIDTH = 0.085;

/**
 * A shape filled from light at its top left to dark at its bottom right, as the sun lights the land, with the dark
 *  edge round it.
 */
export const solid = (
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

/** A line inside a shape, for what's on it. */
export const line = (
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

// A pair of arrows, one going each way: goods exchanged.
const arrows = (context: Context): void => {
  const arrow = (y: number, towards: 1 | -1, light: string, dark: string) =>
    solid(
      context,
      () => {
        const from = towards === 1 ? 0.12 : 0.88,
          neck = towards === 1 ? 0.58 : 0.42,
          tip = towards === 1 ? 0.9 : 0.1;

        context.moveTo(from, y - 0.07);
        context.lineTo(neck, y - 0.07);
        context.lineTo(neck, y - 0.19);
        context.lineTo(tip, y);
        context.lineTo(neck, y + 0.19);
        context.lineTo(neck, y + 0.07);
        context.lineTo(from, y + 0.07);
      },
      light,
      dark
    );

  arrow(0.3, 1, '#ffd08a', '#d9661a');
  arrow(0.7, -1, '#ffbf73', '#c2500f');
};

// A flask: a narrow neck, widening to a flat foot, half full.
const flask = (context: Context): void => {
  const glass = (): void => {
    context.moveTo(0.38, 0.1);
    context.lineTo(0.62, 0.1);
    context.lineTo(0.62, 0.36);
    context.lineTo(0.88, 0.8);
    context.quadraticCurveTo(0.92, 0.9, 0.8, 0.9);
    context.lineTo(0.2, 0.9);
    context.quadraticCurveTo(0.08, 0.9, 0.12, 0.8);
    context.lineTo(0.38, 0.36);
  };

  solid(context, glass, '#f2fbff', '#b9d3e6');

  // What's in it, up to halfway.
  context.save();
  context.beginPath();
  glass();
  context.closePath();
  context.clip();
  context.fillStyle = '#2f8fe0';
  context.fillRect(0, 0.58, 1, 0.5);
  context.fillStyle = '#7cc4ff';
  context.fillRect(0, 0.58, 1, 0.045);
  context.restore();

  // Its lip, and two bubbles.
  line(
    context,
    () => {
      context.moveTo(0.32, 0.1);
      context.lineTo(0.68, 0.1);
    },
    EDGE,
    0.085
  );
  [
    [0.44, 0.72, 0.045],
    [0.6, 0.8, 0.03],
  ].forEach(([x, y, radius]) => {
    context.beginPath();
    context.arc(x!, y!, radius!, 0, Math.PI * 2);
    context.fillStyle = 'rgba(255, 255, 255, 0.85)';
    context.fill();
  });
};

// A cut gem: a flat table, sloping shoulders, down to a point.
const gem = (context: Context): void => {
  solid(
    context,
    () => {
      context.moveTo(0.28, 0.14);
      context.lineTo(0.72, 0.14);
      context.lineTo(0.9, 0.4);
      context.lineTo(0.5, 0.9);
      context.lineTo(0.1, 0.4);
    },
    '#f3b6ff',
    '#8f2fc4'
  );

  // Its facets.
  line(
    context,
    () => {
      context.moveTo(0.1, 0.4);
      context.lineTo(0.9, 0.4);
      context.moveTo(0.28, 0.14);
      context.lineTo(0.36, 0.4);
      context.lineTo(0.5, 0.9);
      context.lineTo(0.64, 0.4);
      context.lineTo(0.72, 0.14);
    },
    'rgba(74, 16, 110, 0.6)',
    0.035
  );
  line(
    context,
    () => {
      context.moveTo(0.33, 0.21);
      context.lineTo(0.5, 0.21);
    },
    'rgba(255, 255, 255, 0.8)',
    0.04
  );
};

// A cloud of smoke: three billows over a flat foot.
const smoke = (context: Context): void => {
  solid(
    context,
    () => {
      context.moveTo(0.25, 0.8);
      context.bezierCurveTo(0.07, 0.8, 0.07, 0.53, 0.25, 0.51);
      context.bezierCurveTo(0.21, 0.29, 0.46, 0.18, 0.55, 0.34);
      context.bezierCurveTo(0.7, 0.24, 0.88, 0.38, 0.79, 0.53);
      context.bezierCurveTo(0.95, 0.56, 0.93, 0.8, 0.75, 0.8);
    },
    '#b9b2a6',
    '#5c554c'
  );
  line(
    context,
    () => {
      context.moveTo(0.3, 0.64);
      context.bezierCurveTo(0.34, 0.52, 0.5, 0.52, 0.52, 0.64);
      context.moveTo(0.58, 0.58);
      context.bezierCurveTo(0.62, 0.48, 0.76, 0.5, 0.76, 0.6);
    },
    'rgba(48, 42, 36, 0.6)',
    0.04
  );
};

// A frowning face, on a square with its corners rounded, so it isn't a coin.
const frown = (context: Context): void => {
  solid(
    context,
    () => {
      context.moveTo(0.3, 0.12);
      context.lineTo(0.7, 0.12);
      context.quadraticCurveTo(0.88, 0.12, 0.88, 0.3);
      context.lineTo(0.88, 0.7);
      context.quadraticCurveTo(0.88, 0.88, 0.7, 0.88);
      context.lineTo(0.3, 0.88);
      context.quadraticCurveTo(0.12, 0.88, 0.12, 0.7);
      context.lineTo(0.12, 0.3);
      context.quadraticCurveTo(0.12, 0.12, 0.3, 0.12);
    },
    '#ff9a8a',
    '#c2312b'
  );
  context.lineCap = 'round';

  // Its brows drawn down, its eyes, and its mouth turned down.
  line(
    context,
    () => {
      context.moveTo(0.26, 0.3);
      context.lineTo(0.42, 0.36);
      context.moveTo(0.74, 0.3);
      context.lineTo(0.58, 0.36);
      context.moveTo(0.3, 0.72);
      context.quadraticCurveTo(0.5, 0.54, 0.7, 0.72);
    },
    '#3a0d0b',
    0.06
  );
  [0.35, 0.65].forEach((x) => {
    context.beginPath();
    context.arc(x, 0.46, 0.05, 0, Math.PI * 2);
    context.fillStyle = '#3a0d0b';
    context.fill();
  });
};

// A coin gone dull, a wedge broken out of its top and a crack running down from it: trade lost.
const brokenCoin = (context: Context): void => {
  solid(
    context,
    () => {
      context.arc(0.5, 0.5, 0.39, Math.PI * 1.8, Math.PI * 1.4);
      context.lineTo(0.5, 0.46);
    },
    '#b9ad9a',
    '#6b5f4f'
  );
  line(
    context,
    () => context.arc(0.5, 0.5, 0.26, Math.PI * 1.95, Math.PI * 1.25),
    'rgba(48, 40, 30, 0.6)',
    0.05
  );
  // Where it's cracked, down from the break.
  line(
    context,
    () => {
      context.moveTo(0.5, 0.46);
      context.lineTo(0.44, 0.58);
      context.lineTo(0.54, 0.66);
      context.lineTo(0.48, 0.78);
    },
    EDGE,
    0.04
  );
};

// The sun, for how near the world is to warming: `step` 0 to 3, from pale yellow, its rays short, to red, its rays
//  long, so the steps differ in shape as well as colour. Even the shortest reaches past the disc's dark edge (its
//  radius and `EDGE_WIDTH` more), so every step has rays to see.
const SUNS: [light: string, dark: string, rays: number][] = [
  ['#fff6c2', '#d8b440', 0.14],
  ['#ffe27a', '#d98e1c', 0.16],
  ['#ffb35c', '#c8551a', 0.18],
  ['#ff8a6a', '#a8231b', 0.2],
];

const sun =
  (step: number) =>
  (context: Context): void => {
    const [light, dark, rays] = SUNS[step]!,
      disc = 0.2;

    // Its rays, eight of them, each a point out from its edge, drawn first so the disc is over their feet: in its
    //  darker colour, their edge thinner than a token's, so a ray isn't all edge.
    context.lineJoin = 'round';
    context.beginPath();
    for (let ray = 0; ray < 8; ray++) {
      const angle = (ray / 8) * Math.PI * 2 - Math.PI / 2,
        side = Math.PI / 9;

      context.moveTo(
        0.5 + Math.cos(angle - side) * (disc - 0.02),
        0.5 + Math.sin(angle - side) * (disc - 0.02)
      );
      context.lineTo(
        0.5 + Math.cos(angle) * (disc + rays),
        0.5 + Math.sin(angle) * (disc + rays)
      );
      context.lineTo(
        0.5 + Math.cos(angle + side) * (disc - 0.02),
        0.5 + Math.sin(angle + side) * (disc - 0.02)
      );
      context.closePath();
    }
    context.strokeStyle = EDGE;
    context.lineWidth = EDGE_WIDTH;
    context.stroke();
    context.fillStyle = dark;
    context.fill();
    solid(
      context,
      () => context.arc(0.5, 0.5, disc, 0, Math.PI * 2),
      light,
      dark
    );
  };

// A green cross, for the Heal order: green, as the red cross on white is an emblem kept for medical services.
const cross = (context: Context): void => {
  const near = 0.37,
    far = 0.63,
    from = 0.16,
    to = 0.84;

  solid(
    context,
    () => {
      context.moveTo(near, from);
      context.lineTo(far, from);
      context.lineTo(far, near);
      context.lineTo(to, near);
      context.lineTo(to, far);
      context.lineTo(far, far);
      context.lineTo(far, to);
      context.lineTo(near, to);
      context.lineTo(near, far);
      context.lineTo(from, far);
      context.lineTo(from, near);
      context.lineTo(near, near);
    },
    '#8fe6a2',
    '#1f8a3c'
  );
};

const drawings: { [name: string]: (context: Context) => void } = {
  Food: sheaf,
  Production: shield,
  Trade: arrows,
  Gold: coin,
  Research: flask,
  Luxuries: gem,
  Pollution: smoke,
  Unhappiness: frown,
  Corruption: brokenCoin,
  Sun0: sun(0),
  Sun25: sun(1),
  Sun50: sun(2),
  Sun75: sun(3),
  // Named apart from any yield a plugin might bring (`drawsYield` asks by name).
  OrderHeal: cross,
};

/** The names of what's drawn here. */
export const drawnIconNames = (): string[] => Object.keys(drawings);

/** Whether `name` is drawn here. */
export const drawsIcon = (name: string): boolean =>
  Object.prototype.hasOwnProperty.call(drawings, name);

/** Draws `name` in the box `size` px across whose top left is at (`x`, `y`): nothing for one not drawn here. */
export const drawIcon = (
  context: Context,
  name: string,
  x: number,
  y: number,
  size: number
): void => {
  if (!drawsIcon(name)) {
    return;
  }

  context.save();
  context.translate(x, y);
  context.scale(size, size);
  drawings[name]!(context);
  context.restore();
};
