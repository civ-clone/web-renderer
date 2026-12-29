// The sheet a landmark's name's letters are drawn from on the 3D map (`landmarkNames.ts`, #2124): each letter once,
//  in the 2D map's own hand and colours (`landmarkFont`, `landmarkColours`), a water's slanted, pale over a dark
//  edge, in a row of pieces as `sheetCells` and `sheetUvs` have them. Drawn again only when a name has a letter it
//  hasn't.

import {
  CanvasTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
} from 'three';
import {
  LANDMARK_EDGE,
  landmarkColours,
  landmarkFont,
} from '@civ-clone/ui-client/lib/landmarkLabels';
import { NAMES, letterOf, sheetCells } from './landmarkNames';

/** How many of the picture's pixels a letter's piece is, across and down: enough to be read from close by. */
export const SHEET_PIECE = 128;

/**
 * The sheet for `glyphs`, in their order, as three.js takes it, as sharp at a slant as `sharp` allows (the most the
 *  machine draws); or nothing, where the page can't draw one (a test's).
 */
export const nameSheet = (
  glyphs: readonly string[],
  sharp = 1
): CanvasTexture | null => {
  const [across, down] = sheetCells(glyphs.length),
    canvas = document.createElement('canvas');

  canvas.width = across * SHEET_PIECE;
  canvas.height = down * SHEET_PIECE;

  const context = canvas.getContext('2d');

  if (context === null) {
    return null;
  }

  const size = SHEET_PIECE / NAMES.piece;

  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineJoin = 'round';
  context.lineWidth = size * LANDMARK_EDGE;

  glyphs.forEach((glyph, cell) => {
    const { letter, water } = letterOf(glyph),
      { fill, edge } = landmarkColours(water),
      x = ((cell % across) + 0.5) * SHEET_PIECE,
      y = (Math.floor(cell / across) + 0.5) * SHEET_PIECE;

    context.font = landmarkFont(size, water);
    context.strokeStyle = edge;
    context.fillStyle = fill;
    context.strokeText(letter, x, y);
    context.fillText(letter, x, y);
  });

  const sheet = new CanvasTexture(canvas);

  sheet.colorSpace = SRGBColorSpace;
  sheet.magFilter = LinearFilter;
  sheet.minFilter = LinearMipmapLinearFilter;
  sheet.generateMipmaps = true;
  // Read along the ground, far more of it across the screen than down: as sharp that way as the machine draws.
  sheet.anisotropy = Math.max(1, Math.min(8, sharp));

  return sheet;
};

export default nameSheet;
