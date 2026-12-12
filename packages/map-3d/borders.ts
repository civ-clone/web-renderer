// Borders on the 3D map (#1975): every square a player holds tinted in their colour, and where their land meets
//  another's or no one's, a glowing band in the colour inside each square that player holds, along the sides where it
//  does, its corners rounded, laid on the land as the square under
//  the pointer's is (`highlight.ts`). Who holds a square is the game's to say (`City.territory`, `Territories`, as the
//  2D map's `Borders` reads it); a game without territory has no owners, and nothing's laid. Pure: the view says which
//  squares, and the stage draws them.

import { Color } from 'three';
import type { Direction, Topology } from '@civ-clone/ui-client/lib/topologyFor';
import { GroundLayout } from './layouts';
import { Ground, RibbonMesh, lay } from './terrain/ribbons';
import { HIGHLIGHT, HighlightMesh, bandOf } from './highlight';
import { mergedBands } from './workedSquares';
import {
  CORNER_RADIUS,
  TERRITORY_FADE,
  TERRITORY_FILL_OPACITY,
  fadeAt,
  Territories,
  cornerFacing,
  sideFacing,
} from '@civ-clone/ui-map/lib/territory';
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

/**
 * What's laid on a square a player holds: its tint (`fill`), as solid as `TERRITORY_FILL_OPACITY` at every point; over
 *  it, by its border, its colour as solid as the line under its band and fading to the tint further in (`fade`); and its
 *  band (`bandOf`); those two none where it's held all round by the same player; and its player's colour, in three.js's working
 *  colour space.
 */
export type BorderBand = {
  fill: HighlightMesh;
  fade: HighlightMesh | null;
  band: HighlightMesh | null;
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
 * The square at (`x`, `y`) tinted, flat over the land (under its band, at the band's lift), as solid all over as
 *  `TERRITORY_FILL_OPACITY` says.
 */
export const tintOf = (
  layout: Pick<GroundLayout, 'centre' | 'outline'>,
  ground: Ground,
  x: number,
  y: number
): HighlightMesh => {
  const corners = layout.outline(x, y),
    centre = layout.centre(x, y),
    into: RibbonMesh = {
      positions: [],
      indices: [],
      foam: [],
      deep: [],
      toSea: [],
      land: [],
      flow: [],
    };

  lay(
    into,
    corners.map((corner, at) => [
      centre,
      corner,
      corners[(at + 1) % corners.length]!,
    ]),
    ground,
    {
      lift: BORDER.lift,
      sea: BORDER.lift,
      shade: () => TERRITORY_FILL_OPACITY,
    }
  );

  return {
    positions: new Float32Array(into.positions),
    indices: new Uint32Array(into.indices),
    brightness: new Float32Array(into.foam),
  };
};

/**
 * What's laid on the square at (`x`, `y`), in its player's colour: its tint, and its band, along the sides where its
 *  player's land meets another's or no one's, rounded where two meet, and round each corner where its border turns
 *  inward; or nothing, for a square no one holds.
 */
export const borderOf = (
  layout: GroundLayout,
  ground: Ground,
  topology: Pick<Topology, 'offset'>,
  territories: Pick<Territories, 'borders' | 'corners' | 'ownerOf'>,
  x: number,
  y: number
): BorderBand | null => {
  const owner = territories.ownerOf(x, y);

  if (owner === null) {
    return null;
  }

  const outline = layout.outline(x, y),
    centre = layout.centre(x, y),
    sides = sidesFacing(layout, topology, x, y, territories.borders(x, y)),
    caps = territories
      .corners(x, y)
      .map((way) => {
        const [dx, dy] = topology.offset(way, x, y);

        return cornerFacing(outline, centre, layout.centre(x + dx, y + dy));
      })
      .filter(
        (corner) =>
          !sides.includes(corner) &&
          !sides.includes((corner + outline.length - 1) % outline.length)
      );

  const bordered = sides.length > 0 || caps.length > 0,
    radius = BORDER.width * CORNER_RADIUS,
    deepest = BORDER.width * (1 + TERRITORY_FADE);

  return {
    fill: tintOf(layout, ground, x, y),
    // Over the tint, so the two are as solid together as `fadeAt` says: wholly under the band, then evenly less.
    fade: bordered
      ? bandOf(
          layout,
          ground,
          x,
          y,
          sides,
          { ...BORDER, width: deepest },
          {
            radius,
            caps,
            depths: [
              0,
              BORDER.width,
              BORDER.width * (1 + TERRITORY_FADE / 2),
              deepest,
            ],
            shade: (depth) =>
              1 -
              (1 -
                fadeAt(
                  (depth - BORDER.width) / (BORDER.width * TERRITORY_FADE)
                )) /
                (1 - TERRITORY_FILL_OPACITY),
          }
        )
      : null,
    band: bordered
      ? bandOf(layout, ground, x, y, sides, BORDER, { radius, caps })
      : null,
    colour: colourOf(coloursOf(owner)[0]),
  };
};

/**
 * `squares` as one (`mergedBands`): every tint, then every fade over them, then every band over those, each point in its square's colour; a band's
 *  lifted toward white as far as `BORDER.glow` says at the side and less further in, and as solid as it's bright there;
 *  a tint as solid as it says.
 */
export const mergedBorders = (squares: readonly BorderBand[]): BorderMesh => {
  const layers = [
      ...squares.map(({ fill, colour }) => ({
        mesh: fill,
        colour,
        glows: false,
      })),
      ...squares.flatMap(({ fade, colour }) =>
        fade === null ? [] : [{ mesh: fade, colour, glows: false }]
      ),
      ...squares.flatMap(({ band, colour }) =>
        band === null ? [] : [{ mesh: band, colour, glows: true }]
      ),
    ],
    { positions, indices, brightness } = mergedBands(
      layers.map(({ mesh }) => mesh)
    ),
    colours = new Float32Array(brightness.length * 4);
  let point = 0;

  layers.forEach(({ mesh, colour: [r, g, b], glows }) => {
    mesh.brightness.forEach((bright) => {
      const lifted = glows ? (BORDER.glow * bright) / BORDER.edge : 0;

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
