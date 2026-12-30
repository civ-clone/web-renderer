// The names of the map's landmarks on the 3D map (#2124): a river's, a range's, a plain's or a sea's name written
//  along it on the ground, as a map's annotation is, not standing over it. (Not the landmarks of a city, its
//  buildings, which `overlay/landmarks.ts` and `landmarkLooks` are about.) Where the line goes and where each letter
//  sits are the 2D map's own sums (`@civ-clone/ui-client/lib/landmarkLabels`), over the middles of the tiles seen as
//  the ground's layout has them, so both maps put a name in the same place. Each letter is a piece of the ground,
//  turned the way the line runs under it and laid on the land as a border's band is (`lay`), cut along the land's
//  cells, so it lies on a slope as the land does, and on the sea's surface over the sea. Over rough ground (a range of
//  mountains) letters laid so are stretched down every slope and can't be read, so there the name is raised: laid
//  flat, at one height over the range, still along its line (`NAMES.rough`, `reliefUnder`). Pure: the view says which
//  landmarks, and the stage draws their letters from a sheet of them (`NameSheet`).

import {
  LANDMARK_AREA_SIZES,
  LANDMARK_COURSE_SIZES,
  LabelBox,
  PlacedName,
  isCourseKind,
  isWaterKind,
  lettersOf,
  nameLetters,
  nearTo,
  nameAlong,
  tileSpanOf,
  tilesKey,
  unwrapTiles,
} from '@civ-clone/ui-client/lib/landmarkLabels';
import { GroundLayout } from './layouts';
import type { NamedLandmark } from '@civ-clone/ui-map/MapView3DFactory';
import { Ground, RibbonMesh, lay } from './terrain/ribbons';
import { HIGHLIGHT } from './highlight';

/**
 * How far over the land a name lies, as high as a border's band, which it's drawn over (`NAME_ORDER`); how much of
 *  its piece of the ground a letter's height takes, the rest left for its edge, a wide letter and a slanted one; how
 *  far round a city a name keeps clear, across and down, in tiles, where it can; and the rest as each says.
 */
export const NAMES = {
  // How tall a name's letters are, as a part of the sizes the shared layout offers (`LANDMARK_AREA_SIZES`,
  //  `LANDMARK_COURSE_SIZES`, each a part of a tile): small beside a tile, as an atlas's are.
  size: 0.62,
  // How far a name is spread along its landmark at the most, as so many times its letters' own widths: the gaps
  //  between small letters opened wide, so the name still reaches along what it names.
  spread: 4,
  lift: HIGHLIGHT.lift,
  piece: 1.6,
  city: [1.2, 1.2],
  // How far from the middle of a tile seen of its landmark a letter may be, in tiles: on the tile, or just off its
  //  corner.
  onTile: 0.75,
  // How far a name's letters run against the camera's left to right, as a part of all of it, before it's laid
  //  again the other way along (`readsBackwards`).
  backwards: 0.2,
  // Letters fewer of the screen's pixels tall than this can't be read: the name isn't drawn from so far off, as
  //  the 2D map leaves it out below the same.
  smallest: 9,
  // How much the land rises and falls under a name, as a part of a tile's span, before the name is raised off it
  //  (`reliefUnder`): a range of mountains is rougher than this, hills and a plain's own rolling aren't.
  rough: 0.45,
  // How far round each letter the land's height is read for that, as a part of its piece's half width.
  around: 1.25,
  // How high a raised name is, between the lowest land under it (0) and the highest (1): about where the range's
  //  ridges are, so it lies among the peaks, the tallest standing through it, and not over them all, where from a
  //  low camera it floats beside the range it names.
  ridge: 0.6,
  // How much further a raised name keeps clear of cities and other names, as a part of how high over the lowest
  //  land under it it is: from the side it's seen that far from where it is on the ground.
  clear: 1,
} as const;

/**
 * A letter laid on the land: which letter of the sheet (`glyphOf`), its points, three numbers each, its triangles,
 *  and where each point is in the letter's own piece, two numbers each, across (the way it's read) and down, from 0
 *  to 1.
 */
export type LaidLetter = {
  glyph: string;
  positions: number[];
  indices: number[];
  locals: number[];
};

/**
 * How high the land under a name is (`reliefUnder`): at its lowest and its highest, never under the sea's surface. And
 *  the highest under the middle one of its letters, counted by how high the land under each is (`most`): half its
 *  letters are over land as high, so a name with a letter or two by a mountain's flank isn't taken to be over rough
 *  land for them.
 */
export type NameRelief = { lowest: number; highest: number; most: number };

/**
 * A name laid on the land: what it was laid for (`nameKey`), where its letters were placed, and each one laid. How
 *  high the land under it is, unless it's a water's, which is never raised. And, for a name raised off rough ground,
 *  how high it's laid, all of it (`raised`), and how much further other names and cities are kept from it (`clear`).
 */
export type LaidName = {
  key: string;
  placed: PlacedName;
  letters: LaidLetter[];
  relief: NameRelief | null;
  raised: number | null;
  clear: number;
  /** How much further from the cities and the other names it was placed than a name lying on the land is. */
  apart: number;
};

/**
 * Every name's letters as one, as the stage takes them: their points, three numbers each; their triangles; where each
 *  point is in its letter's piece, two each; and which of `glyphs` its letter is, one each. The names lying on the
 *  land come first, and `raisedFrom` is where in `indices` those raised off it start: the stage draws them another
 *  way, as what stands on the map is never hidden by them.
 */
export type NameMesh = {
  positions: Float32Array;
  indices: Uint32Array;
  locals: Float32Array;
  cells: Float32Array;
  glyphs: string[];
  raisedFrom: number;
};

/** What a letter is called on the sheet: itself, or for a water's name, which is slanted, itself after a `~`. */
export const glyphOf = (letter: string, water: boolean): string =>
  `${water ? '~' : ''}${letter}`;

/** A glyph's letter, and whether it's a water's (`glyphOf`). */
export const letterOf = (glyph: string): { letter: string; water: boolean } =>
  glyph.length > 1 && glyph.startsWith('~')
    ? { letter: glyph.slice(1), water: true }
    : { letter: glyph, water: false };

/**
 * What a landmark's name is laid for: laid again only when this differs. Its sort, its name and which of its tiles
 *  are seen (`tilesKey`): not how many alone, as another player's may be as many, elsewhere.
 */
export const nameKey = ({ kind, name, tiles }: NamedLandmark): string =>
  `${kind}\n${name}\n${tilesKey(tiles)}`;

/**
 * How far apart the middles of two tiles side by side are, as `layout` lays them (`tileSpanOf`, as the 2D map has
 *  it): a letter is sized by it, and two tiles within half as far again are beside each other.
 */
export const tileSpan = (layout: Pick<GroundLayout, 'centre'>): number =>
  tileSpanOf((x, y) => {
    const [u, v] = layout.centre(x, y);

    return { x: u, y: v };
  });

/** What a name is laid among, and for whom (`nameOn`). */
export type NameSetting = {
  /** The tiles cities stand on: a name keeps clear of them where it can, whether or not they are its landmark's. */
  cities?: readonly { x: number; y: number }[];
  /** The letters of the names laid already (`lettersOf`), which it keeps clear of too. */
  others?: readonly LabelBox[];
  /**
   * The bearing the camera looks towards (`Orbit#yaw`): the name is written to be read from left to right as the
   *  camera sees the ground. North, unless said.
   */
  yaw?: number;
  /**
   * How high the land under it was when it was last laid (`LaidName.relief`), while that land hasn't changed: used
   *  rather than read again, so a name laid again only to be read the other way along, or to keep clear of a new
   *  city, stays raised or on the ground as it was, as high as it was.
   */
  relief?: NameRelief | null;
  /**
   * Whether a city has come or gone beside it since: a raised name pushed along by it is as high as the land is where it
   *  now is, not where it was, while that's rough enough to raise it off too.
   */
  moved?: boolean;
  /** How much further clear it was placed then (`LaidName.apart`), with `relief`: it's placed as far clear again. */
  apart?: number;
};

/**
 * How high the land is under letters placed at `places`, each read `reach` round its middle, on the land's own
 *  points or as close: the lowest and the highest of it, the sea's surface where it's under the sea.
 */
export const reliefUnder = (
  ground: Ground,
  places: readonly { x: number; y: number }[],
  reach: number
): NameRelief => {
  const step = Math.min(ground.spacingU, ground.spacingV),
    steps = Math.max(1, Math.ceil(reach / step));
  let lowest = Infinity,
    highest = -Infinity;
  const tops = places.map(({ x, y }) => {
    let top = -Infinity;

    for (let a = -steps; a <= steps; a++) {
      for (let b = -steps; b <= steps; b++) {
        const height = Math.max(
          0,
          ground.at(x + (a / steps) * reach, y + (b / steps) * reach)
        );

        lowest = Math.min(lowest, height);
        highest = Math.max(highest, height);
        top = Math.max(top, height);
      }
    }

    return top;
  });

  if (places.length === 0) {
    return { lowest: 0, highest: 0, most: 0 };
  }

  tops.sort((a, b) => a - b);

  // The lower of the two in the middle, of an even number of letters.
  return { lowest, highest, most: tops[(tops.length - 1) >> 1]! };
};

/**
 * How high a name over land of `relief` is raised to, where tiles are `span` apart: `NAMES.ridge` of the way from
 *  the lowest land under it to the highest. Or `null`, where the land isn't rough enough to raise it off: where the
 *  land under half its letters doesn't stand `NAMES.rough` over the lowest under it.
 */
export const raisedTo = (
  { lowest, highest, most }: NameRelief,
  span: number
): number | null =>
  most - lowest > NAMES.rough * span
    ? lowest + (highest - lowest) * NAMES.ridge
    : null;

// `box`, `by` bigger on every side.
const grown = ({ x, y, width, height }: LabelBox, by: number): LabelBox => ({
  x: x - by,
  y: y - by,
  width: width + by * 2,
  height: height + by * 2,
});

/**
 * What another name keeps clear of for `laid` (`NameSetting.others`): its letters (`lettersOf`), and for a raised
 *  name as far round each as it's kept clear (`LaidName.clear`).
 */
export const keptClearOf = ({
  placed,
  clear,
}: Pick<LaidName, 'placed' | 'clear'>): LabelBox[] =>
  lettersOf(placed).map((box) => grown(box, clear));

/**
 * Whether a name laid on the ground reads upside down from a camera looking towards `yaw`: its letters run from
 *  the camera's right to its left, by more than a little (a name straight up the screen is left as it is, so one
 *  near that isn't laid again and again as the camera settles either side of it).
 */
export const readsBackwards = (
  { letters }: Pick<PlacedName, 'letters'>,
  yaw: number
): boolean => {
  const along = letters.reduce((sum, { angle }) => sum + Math.cos(angle), 0),
    down = letters.reduce((sum, { angle }) => sum + Math.sin(angle), 0);

  return (
    along * Math.cos(yaw) + down * Math.sin(yaw) <
    -NAMES.backwards * Math.hypot(along, down)
  );
};

/**
 * How many of the screen's pixels tall a name's letters are, about, `size` tall on the ground, from a camera
 *  `distance` from what it looks at, on a canvas `height` pixels tall, with a field of view `fieldOfView` (radians)
 *  from its top to its foot.
 */
export const lettersTall = (
  size: number,
  distance: number,
  height: number,
  fieldOfView: number
): number => (size * height) / (2 * distance * Math.tan(fieldOfView / 2));

/**
 * `landmark`'s name laid along the tiles seen of it, on `ground` as `layout` lays the tiles: placed as the 2D map
 *  places it (`spineOf`, `placeName`), each letter then a piece of the ground `NAMES.piece` times its height across
 *  and down, about where it's placed, turned as the line runs there and laid `NAMES.lift` over the land, and never
 *  under the sea's surface. A world that goes round has a name across its seam in one piece, past the edge.
 *  `widthOf` says how wide a letter is, for one a unit tall. Kept clear of the cities and the other names where it
 *  can be, and written to be read from the camera's left to its right (`NameSetting`). Every letter is on a tile
 *  seen of the landmark, or all but.
 *  Nothing where the tiles seen can't hold the name yet.
 */
export const nameOn = (
  layout: Pick<GroundLayout, 'centre'>,
  ground: Ground,
  world: { width: number; height: number; wrapsX: boolean; wrapsY: boolean },
  landmark: NamedLandmark,
  widthOf: (letter: string, water: boolean) => number,
  {
    cities = [],
    others = [],
    yaw = 0,
    relief: known,
    apart: knownApart,
    moved = false,
  }: NameSetting = {}
): LaidName | null => {
  const { kind, name, tiles } = landmark,
    letters = nameLetters(name);

  if (letters.length === 0 || tiles.length === 0) {
    return null;
  }

  const water = isWaterKind(kind),
    course = isCourseKind(kind),
    span = tileSpan(layout),
    middleOf = ({ x, y }: { x: number; y: number }) => {
      const [u, v] = layout.centre(x, y);

      return { x: u, y: v };
    },
    // Round each city, and round where it is a world further on, as a name across the seam is laid past the edge.
    avoid = cities.flatMap(({ x, y }): LabelBox[] =>
      [0, world.wrapsX ? world.width : null].flatMap((across) =>
        [0, world.wrapsY ? world.height : null].flatMap((down) => {
          if (across === null || down === null) {
            return [];
          }

          const { x: u, y: v } = middleOf({ x: x + across, y: y + down }),
            [wide, tall] = NAMES.city;

          return [
            {
              x: u - (wide * span) / 2,
              y: v - (tall * span) / 2,
              width: wide * span,
              height: tall * span,
            },
          ];
        })
      )
    ),
    middles = unwrapTiles(tiles, world).map(middleOf),
    // Placed keeping `clear` further from the cities and the other names than it does lying on the land.
    place = (clear: number): PlacedName | null =>
      nameAlong(
        middles,
        { reach: span * 1.5, course },
        {
          letters,
          widths: letters.map((letter) => widthOf(letter, water)),
          sizes: (course ? LANDMARK_COURSE_SIZES : LANDMARK_AREA_SIZES).map(
            (part) => part * NAMES.size * span
          ),
          spread: NAMES.spread,
          avoid: [...avoid, ...others].map((box) => grown(box, clear)),
          ...(course ? {} : { aside: span * 1.25 }),
          // Every letter on a tile seen of it, or all but.
          on: nearTo(middles, span * NAMES.onTile),
          // Across the screen is a quarter turn clockwise of the way the camera looks, which north is up the
          //  ground's `v`: so at `yaw` from the ground's `u`.
          heading: yaw,
        }
      ),
    // A name across the seam is laid past the edge, where no copy of the world is drawn unless the camera is near
    //  it: each letter out there is brought back a world, onto the ground of the copy it is over.
    [startU, startV] = layout.centre(0, 0),
    periodU = world.wrapsX ? layout.centre(world.width, 0)[0] - startU : null,
    periodV = world.wrapsY ? layout.centre(0, world.height)[1] - startV : null,
    home = (at: number, period: number | null): number =>
      period !== null && period > 0 && at >= period ? at - period : at,
    // How high the land is under a name placed so, each letter's piece and a little round it.
    under = ({ letters: places, size }: PlacedName): NameRelief =>
      reliefUnder(
        ground,
        places
          .filter(({ letter }) => letter.trim() !== '')
          .map(({ x, y }) => ({ x: home(x, periodU), y: home(y, periodV) })),
        ((size * NAMES.piece) / 2) * NAMES.around
      ),
    // How much further a name over land of `relief` keeps clear, raised: none, lying on it.
    clearOver = (relief: NameRelief | null): number => {
      const height = relief === null ? null : raisedTo(relief, span);

      return height === null ? 0 : (height - relief!.lowest) * NAMES.clear;
    };

  // A water's name is never raised. Another's is, over rough land: as the land under it was when it was last laid,
  //  where that's said, so it's placed once, as far clear as a raised name is; or else as the land is under where it
  //  would lie, and then placed again further clear, where it can be, and the land read under where that puts it.
  let placed: PlacedName | null,
    relief: NameRelief | null = null,
    apart = 0;

  if (water) {
    placed = place(0);
  } else if (known !== null && known !== undefined) {
    relief = known;
    apart = knownApart ?? clearOver(relief);
    placed = place(apart);

    if (moved && placed !== null && raisedTo(known, span) !== null) {
      const over = under(placed);

      if (raisedTo(over, span) !== null) {
        relief = over;
      }
    }
  } else {
    placed = place(0);

    if (placed !== null) {
      relief = under(placed);

      const clear = clearOver(relief);

      if (clear > 0) {
        const clearer = place(clear),
          over = clearer === null ? null : under(clearer);

        // Only where it's still over rough land there: a name isn't moved off its range to be laid flat on a plain.
        if (over !== null && raisedTo(over, span) !== null) {
          placed = clearer;
          relief = over;
          apart = clear;
        }
      }
    }
  }

  if (placed === null) {
    return null;
  }

  const half = (placed.size * NAMES.piece) / 2,
    raised = relief === null ? null : raisedTo(relief, span);

  return {
    key: nameKey(landmark),
    placed,
    relief,
    raised,
    clear: clearOver(relief),
    apart,
    letters: placed.letters
      .filter(({ letter }) => letter.trim() !== '')
      .map(({ letter, x: laidX, y: laidY, angle }): LaidLetter => {
        const x = home(laidX, periodU),
          y = home(laidY, periodV),
          along = [Math.cos(angle), Math.sin(angle)] as const,
          down = [-along[1], along[0]] as const,
          corner = (a: number, d: number): [number, number] => [
            x + (along[0] * a + down[0] * d) * half,
            y + (along[1] * a + down[1] * d) * half,
          ],
          // Its corners clockwise as seen from above, as a tile's outline goes.
          corners = [
            corner(-1, -1),
            corner(1, -1),
            corner(1, 1),
            corner(-1, 1),
          ];

        // Raised: its piece flat, at the name's one height, as far over it as a name lies over the land.
        if (raised !== null) {
          return {
            glyph: glyphOf(letter, water),
            positions: corners.flatMap(([u, v]) => [u, raised + NAMES.lift, v]),
            indices: [0, 2, 1, 0, 3, 2],
            locals: [0, 0, 1, 0, 1, 1, 0, 1],
          };
        }

        const into: RibbonMesh = {
          positions: [],
          indices: [],
          foam: [],
          deep: [],
          toSea: [],
          land: [],
          flow: [],
        };

        lay(into, [corners], ground, {
          lift: NAMES.lift,
          sea: NAMES.lift,
          shade: () => 1,
        });

        const locals: number[] = [];

        for (let at = 0; at < into.positions.length; at += 3) {
          const du = into.positions[at]! - x,
            dv = into.positions[at + 2]! - y;

          locals.push(
            (du * along[0] + dv * along[1]) / (half * 2) + 0.5,
            (du * down[0] + dv * down[1]) / (half * 2) + 0.5
          );
        }

        return {
          glyph: glyphOf(letter, water),
          positions: into.positions,
          indices: into.indices,
          locals,
        };
      }),
  };
};

/** `names` as one, for the stage: every letter's points and triangles, and each letter of the sheet named once. */
export const nameMesh = (names: Iterable<LaidName>): NameMesh => {
  const all = [...names],
    lying = all.filter(({ raised }) => raised === null),
    letters = [
      ...lying,
      ...all.filter(({ raised }) => raised !== null),
    ].flatMap(({ letters }) => letters),
    points = letters.reduce(
      (sum, { positions }) => sum + positions.length / 3,
      0
    ),
    glyphs = [...new Set(letters.map(({ glyph }) => glyph))].sort(),
    cellOf = new Map(glyphs.map((glyph, cell) => [glyph, cell])),
    mesh: NameMesh = {
      positions: new Float32Array(points * 3),
      indices: new Uint32Array(
        letters.reduce((sum, { indices }) => sum + indices.length, 0)
      ),
      locals: new Float32Array(points * 2),
      cells: new Float32Array(points),
      glyphs,
      raisedFrom: lying.reduce(
        (sum, { letters }) =>
          sum +
          letters.reduce((count, { indices }) => count + indices.length, 0),
        0
      ),
    };
  let point = 0,
    index = 0;

  letters.forEach(({ glyph, positions, indices, locals }) => {
    mesh.positions.set(positions, point * 3);
    mesh.locals.set(locals, point * 2);
    mesh.cells.fill(cellOf.get(glyph)!, point, point + positions.length / 3);
    indices.forEach((each) => {
      mesh.indices[index++] = each + point;
    });
    point += positions.length / 3;
  });

  return mesh;
};

/** How many letters across and down a sheet of `count` is: as near square as holds them, one at the least. */
export const sheetCells = (count: number): [across: number, down: number] => {
  const across = Math.max(1, Math.ceil(Math.sqrt(count)));

  return [across, Math.max(1, Math.ceil(count / across))];
};

/**
 * Where each of `mesh`'s points is on its letters' sheet, two numbers each, across and up, from 0 to 1, as three.js
 *  reads a picture (from its foot): the sheet's letters in rows, `across` to a row and `down` rows, in `glyphs`'
 *  order from its top left.
 */
export const sheetUvs = (
  { locals, cells }: Pick<NameMesh, 'locals' | 'cells'>,
  [across, down]: readonly [number, number]
): Float32Array => {
  const uvs = new Float32Array(locals.length);

  cells.forEach((cell, point) => {
    const column = cell % across,
      row = Math.floor(cell / across);

    uvs[point * 2] = (column + locals[point * 2]!) / across;
    uvs[point * 2 + 1] = 1 - (row + locals[point * 2 + 1]!) / down;
  });

  return uvs;
};

export default nameOn;
