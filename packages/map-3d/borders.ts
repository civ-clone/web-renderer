// Borders on the 3D map (#1975): where one player's land meets another's or no one's, a glowing band in the player's
//  colour inside each square that player holds, along the sides where it does, laid on the land as the square under
//  the pointer's is (`highlight.ts`). Who holds a square is the game's to say (`City.territory`, `Territories`, as the
//  2D map's `Borders` reads it); a game without territory has no owners, and nothing's laid. Pure: the view says which
//  squares, and the stage draws them.

import { Color } from 'three';
import type { Direction, Topology } from '@civ-clone/ui-client/lib/topologyFor';
import { GroundLayout } from './layouts';
import { Ground } from './terrain/ribbons';
import { HIGHLIGHT, HighlightMesh, bandOf } from './highlight';
import { mergedBands } from './workedSquares';
import { Territories, sideFacing } from '@civ-clone/ui-map/lib/territory';
import { coloursOf } from './markers/markerFor';

/**
 * How wide a border's band is, in from the square's side; how far over the land it lies, as high as the pointer's
 *  (`HIGHLIGHT.lift`), over what's laid flat on the land; how solid it is at the side, from 0 to 1; and how far its
 *  colour's lifted toward white there, so it glows, its own colour further in.
 */
export const BORDER = {
  width: 0.08,
  lift: HIGHLIGHT.lift,
  edge: 0.85,
  glow: 0.4,
} as const;

/** A square's band, as `bandOf` lays it, and its player's colour, in three.js's working colour space. */
export type BorderBand = HighlightMesh & {
  colour: readonly [number, number, number];
};

/** Every band as one, as three.js takes it: its points, three numbers each; its triangles; each point's colour, four. */
export type BorderMesh = {
  positions: Float32Array;
  indices: Uint32Array;
  colours: Float32Array;
};

/**
 * The sides of the square at (`x`, `y`)'s outline (each from that corner of `layout.outline` to the next) that face
 *  the squares across them `ways`, as `layout` lays the squares out: the side facing each one's middle.
 */
export const sidesFacing = (
  layout: Pick<GroundLayout, 'centre' | 'outline'>,
  topology: Pick<Topology, 'offset'>,
  x: number,
  y: number,
  ways: readonly Direction[]
): number[] => {
  const corners = layout.outline(x, y),
    centre = layout.centre(x, y);

  return ways.map((way) => {
    const [dx, dy] = topology.offset(way, x, y);

    return sideFacing(corners, centre, layout.centre(x + dx, y + dy));
  });
};

// A colour three.js understands (`#rrggbb`), in its working colour space, as the other lights' tones are.
const colourOf = (style: string): [number, number, number] => {
  const { r, g, b } = new Color(style);

  return [r, g, b];
};

/**
 * The band of the square at (`x`, `y`), along the sides where its player's land meets another's or no one's, in that
 *  player's colour; or none, for a square no one holds, or held all round by the same player.
 */
export const borderOf = (
  layout: GroundLayout,
  ground: Ground,
  topology: Pick<Topology, 'offset'>,
  territories: Pick<Territories, 'borders' | 'ownerOf'>,
  x: number,
  y: number
): BorderBand | null => {
  const ways = territories.borders(x, y),
    owner = territories.ownerOf(x, y);

  if (ways.length === 0 || owner === null) {
    return null;
  }

  return {
    ...bandOf(
      layout,
      ground,
      x,
      y,
      sidesFacing(layout, topology, x, y, ways),
      BORDER
    ),
    colour: colourOf(coloursOf(owner)[0]),
  };
};

/**
 * `bands` as one (`mergedBands`), each point in its band's colour, lifted toward white as far as `BORDER.glow` says at
 *  the side and less further in, and as solid as the band is bright there.
 */
export const mergedBorders = (bands: readonly BorderBand[]): BorderMesh => {
  const { positions, indices, brightness } = mergedBands(bands),
    colours = new Float32Array(brightness.length * 4);
  let point = 0;

  bands.forEach(({ brightness: own, colour: [r, g, b] }) => {
    own.forEach((bright) => {
      const lifted = (BORDER.glow * bright) / BORDER.edge;

      colours[point * 4] = r + (1 - r) * lifted;
      colours[point * 4 + 1] = g + (1 - g) * lifted;
      colours[point * 4 + 2] = b + (1 - b) * lifted;
      colours[point * 4 + 3] = bright;
      point++;
    });
  });

  return { positions, indices, colours };
};

export default borderOf;
