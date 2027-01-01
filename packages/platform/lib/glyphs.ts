// The interface's glyphs (#741): one monochrome set for its chrome, drawn in `currentColor` so a theme colours them
//  with its tokens. Game objects (units, yields, improvements) come from the tileset's sprites instead.
//
// Most shapes are Feather's (https://feathericons.com, MIT, © 2013-2023 Cole Bemis), on its 24-unit grid with a
//  2-unit round stroke, as the interface drew them before.

// Feather's pause-circle, for a build a rule holds, waiting (#970): in place of a number of turns where only a mark fits.
//  The map's banners draw it on a canvas (`drawHoldGlyph`), from this same shape.
const holdShape = {
  circle: { cx: 12, cy: 12, r: 10 },
  bars: [
    [10, 15, 10, 9],
    [14, 15, 14, 9],
  ],
} as const;

const glyphs = {
  close:
    '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  maximise:
    '<path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>',
  minimise:
    '<path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/>',
  menu: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
  globe:
    '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  'end-turn':
    '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
  'arrow-right':
    '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
  'chevron-down': '<polyline points="6 9 12 15 18 9"/>',
  'chevron-up': '<polyline points="18 15 12 9 6 15"/>',
  // A filled triangle, for a section that opens and closes, the size the text's ▾ was.
  disclosure: '<path d="M5 8h14l-7 9z" fill="currentColor" stroke="none"/>',
  // The active unit's figures (#743): a sword, Feather's shield, chevrons and eye, and a veteran's chevrons.
  'stat-attack':
    '<line x1="19" y1="5" x2="8" y2="16"/><polyline points="15 5 19 5 19 9"/><line x1="5" y1="13" x2="11" y2="19"/><line x1="8" y1="16" x2="4" y2="20"/>',
  'stat-defence': '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  'stat-moves':
    '<polyline points="13 17 18 12 13 7"/><polyline points="6 17 11 12 6 7"/>',
  'stat-visibility':
    '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  // What a transport can carry: Feather's package.
  'stat-capacity':
    '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
  // Civ2's hit points, firepower and fuel (M2b): Feather's heart, zap and droplet.
  'stat-hit-points':
    '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
  'stat-firepower':
    '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  'stat-fuel': '<path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>',
  // Feather's flag, by a city in civil disorder in a report (#744).
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>',
  // Feather's lock and unlock, for a trade rate held where it is while the others move (#1058).
  lock: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  unlock:
    '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
  // Feather's map pin, by a square's coordinates.
  location:
    '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  hold: `<circle cx="${holdShape.circle.cx}" cy="${holdShape.circle.cy}" r="${
    holdShape.circle.r
  }"/>${holdShape.bars
    .map(
      ([x1, y1, x2, y2]) =>
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`
    )
    .join('')}`,
  // Feather's sliders, for a computer seat's personality (#2361), and its rotate-ccw, for a dial left alone again.
  dials:
    '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  undo: '<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>',
  // Feather's edit-2 pencil, for naming a unit (#2301).
  rename: '<path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>',
  veteran:
    '<polyline points="17 11 12 6 7 11"/><polyline points="17 18 12 13 7 18"/>',
};

export type GlyphName = keyof typeof glyphs;

export const glyphNames = Object.keys(glyphs) as GlyphName[];

const sheetId = 'glyphs';

/** The glyph called `name`, as markup: decorative, so the control it sits in needs its own label. */
export const glyph = (name: GlyphName): string =>
  `<svg class="glyph glyph-${name}" aria-hidden="true" focusable="false"><use href="#g-${name}"></use></svg>`;

/** Adds the symbols every `glyph()` refers to, once, at the start of `body`. */
export const installGlyphs = (doc: Document = document): void => {
  if (doc.getElementById(sheetId)) {
    return;
  }

  const holder = doc.createElement('div');

  holder.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" id="${sheetId}" class="glyph-sheet" aria-hidden="true">${glyphNames
    .map(
      (name) =>
        `<symbol id="g-${name}" viewBox="0 0 24 24">${glyphs[name]}</symbol>`
    )
    .join('')}</svg>`;

  doc.body.prepend(holder.firstElementChild!);
};

/**
 * The hold glyph drawn on a canvas, fitted to the square `size` at `x`, `y`, in `colour`, as the stylesheet draws a
 *  glyph (a 2-unit round stroke on the 24-unit grid): for the map's banners (#970), which are drawn, not laid out.
 */
export const drawHoldGlyph = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  colour: string
): void => {
  const { circle, bars } = holdShape;

  context.save();
  context.translate(x, y);
  context.scale(size / 24, size / 24);
  context.strokeStyle = colour;
  context.lineWidth = 2;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  context.arc(circle.cx, circle.cy, circle.r, 0, Math.PI * 2);
  bars.forEach(([x1, y1, x2, y2]) => {
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
  });
  context.stroke();
  context.restore();
};

export default glyph;
