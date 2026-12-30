// A landmark's name written along it on the 3D map's ground (#2124), as far as it can be checked without WebGL: where
//  the name goes is the 2D map's own sums over the ground's layout, on each grid; each letter is a piece of the
//  ground about where it's placed, turned as the line runs, lying on the land (a slope's as the land lies, the sea's
//  surface over the sea); a name over rough land raised off it, flat, at one height, and kept so as it's laid again;
//  the names as one for the stage, each letter of the sheet named once; where each letter is on the sheet; and the
//  debug page's landmarks.

import {
  NAMES,
  LaidName,
  glyphOf,
  keptClearOf,
  letterOf,
  nameKey,
  nameMesh,
  nameOn,
  lettersTall,
  raisedTo,
  readsBackwards,
  reliefUnder,
  sheetCells,
  sheetUvs,
  tileSpan,
} from '@civ-clone/ui-map-3d/landmarkNames';
import {
  LANDMARK_AREA_SIZES,
  LANDMARK_COURSE_SIZES,
  lettersOf,
  tilesKey,
} from '@civ-clone/ui-client/lib/landmarkLabels';
import namedLandmarks, {
  NAMED_OF_EACH,
} from '@civ-clone/ui-map-3d/debug/namedLandmarks';
import type { Ground } from '@civ-clone/ui-map-3d/terrain/ribbons';
import type { NamedLandmark } from '@civ-clone/ui-map/MapView3DFactory';
import groundLayoutFor from '@civ-clone/ui-map-3d/layouts';

const failures: string[] = [];
let checks = 0,
  finished = false;

// A suite that never reaches its checks must not pass by exiting 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL landmarkNames3d: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

const round = (value: number, places = 3): number =>
    Math.round(value * 10 ** places) / 10 ** places,
  grids = ['square', 'staggered-iso', 'hex-odd-r'] as const,
  layoutOf = (topologyId: (typeof grids)[number], width = 40, height = 30) =>
    groundLayoutFor({ width, height, topologyId, wrapsY: false }),
  flat = (height = 0.2): Ground => ({
    at: () => height,
    spacingU: 0.25,
    spacingV: 0.25,
  }),
  world = { width: 40, height: 30, wrapsX: true, wrapsY: false },
  row = (y: number, from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, index) => ({
      x: from + index,
      y,
    })),
  block = (left: number, top: number, width: number, height: number) =>
    Array.from({ length: height }, (_, at) =>
      row(top + at, left, left + width - 1)
    ).flat(),
  // Every letter six tenths as wide as it's tall.
  widthOf = (): number => 0.6,
  han: NamedLandmark = {
    id: 'han',
    kind: 'river',
    name: 'Han',
    tiles: row(6, 3, 12),
  },
  plain: NamedLandmark = {
    id: 'plain',
    kind: 'plain',
    name: 'Central Plain',
    tiles: block(4, 10, 14, 6),
  },
  // A laid letter's points: across, up, down.
  pointsOf = ({ positions }: { positions: number[] }): number[][] =>
    Array.from({ length: positions.length / 3 }, (_, point) =>
      positions.slice(point * 3, point * 3 + 3)
    );

// What a letter is called on the sheet, and what a name is laid for.
expect(
  'a letter of the sheet is itself, a water’s, which is slanted, itself after a mark, and each says which it is; and a name is laid for its sort, its name and which of its tiles are seen, so not for as many others',
  [
    glyphOf('A', false),
    glyphOf('A', true),
    letterOf('A'),
    letterOf('~A'),
    // A name with the mark in it is the mark itself.
    letterOf('~'),
    nameKey(han) === `river\nHan\n${tilesKey(han.tiles)}`,
    nameKey({ ...han, tiles: row(6, 3, 13) }) === nameKey(han),
    // As many tiles, elsewhere, as another player may have seen: not the same.
    nameKey({ ...han, tiles: row(7, 3, 12) }) === nameKey(han),
    nameKey({ ...han, tiles: row(6, 3, 12) }) === nameKey(han),
  ],
  [
    'A',
    '~A',
    { letter: 'A', water: false },
    { letter: 'A', water: true },
    { letter: '~', water: false },
    true,
    false,
    false,
    true,
  ]
);

grids.forEach((grid) => {
  const layout = layoutOf(grid),
    span = tileSpan(layout),
    river = nameOn(layout, flat(), world, han, widthOf)!,
    area = nameOn(layout, flat(), world, plain, widthOf)!,
    [first, , last] = river.placed.letters,
    middles = han.tiles.map(({ x, y }) => layout.centre(x, y));

  expect(
    `${grid}: tiles side by side are a span apart, the nearest of those round one`,
    [
      round(span),
      round(
        Math.min(
          ...[
            [1, 0],
            [0, 1],
            [1, 1],
            [-1, 1],
          ].map(([dx, dy]) =>
            Math.hypot(
              layout.centre(5 + dx!, 5 + dy!)[0] - layout.centre(5, 5)[0],
              layout.centre(5 + dx!, 5 + dy!)[1] - layout.centre(5, 5)[1]
            )
          )
        )
      ),
    ].every((each, _, all) => each === all[0] && each > 0),
    true
  );
  expect(
    `${grid}: a river’s name goes along the tiles seen of it, from left to right, no larger than a course’s is, and a plain’s across its middle, as large as an area’s may be`,
    [
      river.key === nameKey(han),
      river.placed.letters.map(({ letter }) => letter).join(''),
      first!.x < last!.x,
      first!.x > Math.min(...middles.map(([u]) => u)) - span &&
        last!.x < Math.max(...middles.map(([u]) => u)) + span,
      river.placed.letters.every(
        ({ y }) =>
          y > Math.min(...middles.map(([, v]) => v)) - span &&
          y < Math.max(...middles.map(([, v]) => v)) + span
      ),
      round(river.placed.size / span) <=
        round(LANDMARK_COURSE_SIZES[0]! * NAMES.size),
      round(area.placed.size / span),
      area.letters.map(({ glyph }) => glyph).join(''),
      area.placed.letters[0]!.x < area.placed.letters[12]!.x,
    ],
    [
      true,
      'HAN',
      true,
      true,
      true,
      true,
      round(LANDMARK_AREA_SIZES[0]! * NAMES.size),
      // No piece for the space between its words.
      'CENTRALPLAIN',
      true,
    ]
  );
});

// Read from where the camera looks, and only where it can be read.
{
  const layout = layoutOf('square'),
    from = (yaw: number) =>
      nameOn(layout, flat(), world, han, widthOf, { yaw })!,
    north = from(0),
    south = from(Math.PI),
    // A quarter turn: the camera looks east, so its right is south, and a river running east runs up the screen.
    east = from(Math.PI / 2),
    us = (name: LaidName): number[] =>
      name.placed.letters.map(({ x }) => round(x)),
    // A plain a tile deep, and a city beside it, on no tile of it, by where its name would go.
    strip = { ...plain, tiles: row(10, 4, 17) },
    alone = nameOn(layout, flat(), world, strip, widthOf)!,
    [cityX, cityY] = layout.tileAt(
      alone.placed.letters[2]!.x,
      alone.placed.letters[2]!.y
    ),
    beside = nameOn(layout, flat(), world, strip, widthOf, {
      cities: [{ x: cityX, y: cityY + 1 }],
    })!,
    onIt = nameOn(layout, flat(), world, strip, widthOf, {
      cities: [{ x: cityX, y: cityY }],
    })!,
    // A sea seen all round an island.
    ring = block(10, 10, 9, 9).filter(
      ({ x, y }) => x < 12 || x > 16 || y < 12 || y > 16
    ),
    sea = nameOn(
      layout,
      flat(-0.5),
      world,
      { id: 'sea', kind: 'sea', name: 'Inland Sea', tiles: ring },
      widthOf
    ),
    onRing = (x: number, y: number): boolean =>
      ring.some((tile) => {
        const [u, v] = layout.centre(tile.x, tile.y);

        return Math.hypot(x - u, y - v) <= 0.75;
      });

  expect(
    'a name is laid to be read from the camera’s left to its right: from the north as on the page, and with the camera turned right round, the other way along, each letter turned with it; one is laid again once it reads backwards from where the camera looks, and not while it only runs up the screen',
    [
      us(north).join() === [...us(north)].sort((a, b) => a - b).join(),
      us(south).join() === [...us(north)].reverse().join(),
      north.placed.letters.map(({ angle }) => round(Math.cos(angle))),
      south.placed.letters.map(({ angle }) => round(Math.cos(angle))),
      [
        readsBackwards(north.placed, 0),
        readsBackwards(north.placed, Math.PI),
        readsBackwards(south.placed, Math.PI),
        readsBackwards(south.placed, 0),
        readsBackwards(north.placed, Math.PI / 2),
        readsBackwards(north.placed, Math.PI * 0.75),
        readsBackwards(east.placed, Math.PI / 2),
      ],
    ],
    [
      true,
      true,
      [1, 1, 1],
      [-1, -1, -1],
      [false, true, false, true, false, true, false],
    ]
  );
  expect(
    'a name keeps clear of a city where its letters would be over it, and is left as it is by one a tile clear of them; and every letter is on a tile seen of the landmark, so a sea seen all round an island has its name along one side, not over the island',
    [
      cityY,
      // Small letters along the strip's middle are clear of a city a tile away, and not of one on the strip.
      us(beside).join() === us(alone).join(),
      us(onIt).join() !== us(alone).join(),
      sea === null
        ? null
        : sea.placed.letters.every(({ x, y }) => onRing(x, y)),
    ],
    [10, true, true, true]
  );
  expect(
    'letters are so many of the screen’s pixels tall: fewer the further off the camera is, and too few to read far out',
    [
      round(lettersTall(0.5, 10, 800, Math.PI / 2)),
      round(lettersTall(0.5, 40, 800, Math.PI / 2)),
      lettersTall(0.5, 40, 800, Math.PI / 2) < NAMES.smallest,
      lettersTall(0.5, 10, 800, Math.PI / 2) >= NAMES.smallest,
    ],
    [20, 5, true, true]
  );
}

// A letter's piece of the ground.
{
  const layout = layoutOf('square'),
    river = nameOn(layout, flat(0.2), world, han, widthOf)!,
    [letter] = river.letters,
    [placed] = river.placed.letters,
    points = pointsOf(letter!),
    half = (river.placed.size * NAMES.piece) / 2,
    us = points.map(([u]) => u!),
    vs = points.map(([, , v]) => v!),
    localsOf = (u: number, v: number): number[] => {
      const point = points.findIndex(
        ([pu, , pv]) => Math.abs(pu! - u) < 1e-6 && Math.abs(pv! - v) < 1e-6
      );

      return letter!.locals
        .slice(point * 2, point * 2 + 2)
        .map((each) => round(each));
    };

  expect(
    'a letter is a piece of the ground about where it’s placed, as large as its height and the room round it, lying its lift over the land, cut along the land’s cells; and each of its points knows where it is in the piece, across the way it’s read and down',
    [
      letter!.glyph,
      [Math.min(...us), Math.max(...us)].map((u) => round(u - placed!.x)),
      [Math.min(...vs), Math.max(...vs)].map((v) => round(v - placed!.y)),
      points.every(([, height]) => round(height!) === round(0.2 + NAMES.lift)),
      // More than its four corners: a point wherever a cell's line crosses it.
      points.length > 4,
      letter!.indices.length % 3,
      Math.max(...letter!.indices) < points.length,
      localsOf(placed!.x - half, placed!.y - half),
      localsOf(placed!.x + half, placed!.y - half),
      localsOf(placed!.x + half, placed!.y + half),
      localsOf(placed!.x - half, placed!.y + half),
    ],
    [
      '~H',
      [round(-half), round(half)],
      [round(-half), round(half)],
      true,
      true,
      0,
      true,
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]
  );

  // A slope rising to the east, and the sea.
  const slope: Ground = { ...flat(), at: (u) => u * 0.1 },
    sloped = nameOn(layout, slope, world, han, widthOf)!,
    sea = nameOn(layout, flat(-0.5), world, { ...han, kind: 'sea' }, widthOf)!;

  expect(
    'on a slope each point lies its lift over the land there, so the letter lies as the land does; and over the sea it lies on the water, never under it',
    [
      sloped.letters.every((laid) =>
        pointsOf(laid).every(
          ([u, height]) => round(height!) === round(u! * 0.1 + NAMES.lift)
        )
      ),
      sea.letters.every((laid) =>
        pointsOf(laid).every(([, height]) => height === NAMES.lift)
      ),
      sea.letters.map(({ glyph }) => glyph),
    ],
    [true, true, ['~H', '~A', '~N']]
  );

  // Down a column: each letter turned with the line, read from the top.
  const down = nameOn(
      layout,
      flat(),
      world,
      {
        id: 'wei',
        kind: 'river',
        name: 'Wei',
        tiles: Array.from({ length: 10 }, (_, at) => ({ x: 8, y: 4 + at })),
      },
      widthOf
    )!,
    [turned] = down.letters,
    [turnedAt] = down.placed.letters,
    turnedHalf = (down.placed.size * NAMES.piece) / 2,
    turnedPoints = pointsOf(turned!),
    // The piece's corner at the letter's top left, as it's read: to the east and north of its middle, turned a
    //  quarter.
    corner = turnedPoints.findIndex(
      ([u, , v]) =>
        Math.abs(u! - (turnedAt!.x + turnedHalf)) < 1e-6 &&
        Math.abs(v! - (turnedAt!.y - turnedHalf)) < 1e-6
    );

  expect(
    'a name down a column is read from the top, each letter’s piece turned with the line',
    [
      down.placed.letters.map(({ letter }) => letter).join(''),
      down.placed.letters[0]!.y < down.placed.letters[2]!.y,
      round(turnedAt!.angle),
      turned!.locals
        .slice(corner * 2, corner * 2 + 2)
        .map((each) => round(each)),
    ],
    ['WEI', true, round(Math.PI / 2), [0, 0]]
  );

  // Too little seen; a world that goes round; a city; another name.
  const seam = nameOn(
      layout,
      flat(),
      world,
      { ...han, tiles: [...row(6, 36, 39), ...row(6, 0, 4)] },
      widthOf
    )!,
    edged = nameOn(
      layout,
      flat(),
      { ...world, wrapsX: false },
      { ...han, tiles: [...row(6, 36, 39), ...row(6, 0, 4)] },
      widthOf
    )!,
    clear = nameOn(layout, flat(), world, plain, widthOf)!,
    cities = clear.placed.letters.slice(4, 8).map(({ x, y }) => {
      const [tileX, tileY] = layout.tileAt(x, y);

      return { x: tileX, y: tileY };
    }),
    kept = nameOn(layout, flat(), world, plain, widthOf, { cities })!,
    over = (name: LaidName, boxes: { x: number; y: number }[]): number =>
      name.placed.letters.filter(({ x, y }) =>
        boxes.some((tile) => {
          const [u, v] = layout.centre(tile.x, tile.y);

          // Within the tile, or on its edge.
          return Math.abs(x - u) < 0.55 && Math.abs(y - v) < 0.55;
        })
      ).length,
    apart = nameOn(layout, flat(), world, plain, widthOf, {
      others: lettersOf(clear.placed),
    })!;

  expect(
    'nothing is laid where the tiles seen can’t hold the name yet; a name across the seam of a world that goes round is in one piece, past its edge, and on a world with an edge there it’s on the larger part alone; a name keeps clear of a city’s tile where it can, and of the letters of the names laid already',
    [
      nameOn(
        layout,
        flat(),
        world,
        { ...plain, tiles: row(10, 4, 5) },
        widthOf
      ),
      nameOn(layout, flat(), world, { ...han, name: ' ' }, widthOf),
      nameOn(layout, flat(), world, { ...han, tiles: [] }, widthOf),
      // About the seam, 40 across.
      seam.placed.letters.map(({ x }) => x > 36 && x < 45),
      seam.placed.letters[1]!.x > 39.5 && seam.placed.letters[1]!.x < 41.5,
      edged.placed.letters.every(({ x }) => x > -1 && x < 6),
      over(clear, cities) > 0,
      over(kept, cities) < over(clear, cities),
      apart.placed.letters.some(
        ({ x, y }, at) =>
          Math.abs(x - clear.placed.letters[at]!.x) > 0.1 ||
          Math.abs(y - clear.placed.letters[at]!.y) > 0.1
      ),
    ],
    [null, null, null, [true, true, true], true, true, true, true, true]
  );

  // Only the copies of the world near the camera are drawn, each with the names over its own ground.
  const seamMiddles = seam.letters.map((letter) => {
    const us = pointsOf(letter).map(([u]) => u!);

    return us.reduce((sum, u) => sum + u, 0) / us.length;
  });

  expect(
    'and its letters past the edge are drawn a world back, over the ground of the copy they are in, so they are there however far the camera is from the seam',
    [
      seam.placed.letters.some(({ x }) => x >= 40),
      seam.placed.letters.map(
        ({ x }, at) => Math.abs(seamMiddles[at]! - (x >= 40 ? x - 40 : x)) < 0.1
      ),
    ],
    [true, [true, true, true]]
  );

  // The names as one.
  const mesh = nameMesh([river, clear]),
    riverPoints = river.letters.reduce(
      (sum, { positions }) => sum + positions.length / 3,
      0
    ),
    allPoints =
      riverPoints +
      clear.letters.reduce(
        (sum, { positions }) => sum + positions.length / 3,
        0
      );

  expect(
    'the names as one: every letter’s points and triangles, one after another, each point knowing its place in its letter’s piece and which letter of the sheet it is, and each letter of the sheet named once, in order',
    [
      mesh.glyphs,
      mesh.positions.length / 3,
      mesh.locals.length / 2,
      mesh.cells.length,
      mesh.indices.length,
      Math.max(...mesh.indices) < allPoints,
      // The second letter's triangles are of its own points, after the first's.
      Math.min(
        ...mesh.indices.slice(
          river.letters[0]!.indices.length,
          river.letters[0]!.indices.length + river.letters[1]!.indices.length
        )
      ),
      // The river's first letter is an H of a water's; the plain's first, a C.
      mesh.glyphs[mesh.cells[0]!],
      mesh.glyphs[mesh.cells[riverPoints]!],
      Array.from(mesh.positions.slice(0, 3)).map((each) => round(each)),
      nameMesh([]).indices.length,
    ],
    [
      ['A', 'C', 'E', 'I', 'L', 'N', 'P', 'R', 'T', '~A', '~H', '~N'],
      allPoints,
      allPoints,
      allPoints,
      [...river.letters, ...clear.letters].reduce(
        (sum, { indices }) => sum + indices.length,
        0
      ),
      true,
      river.letters[0]!.positions.length / 3,
      '~H',
      'C',
      river.letters[0]!.positions.slice(0, 3).map((each) => round(each)),
      0,
    ]
  );

  // The sheet.
  expect(
    'the sheet is as near square as holds its letters, in rows from its top left, and a point’s place on it is its letter’s piece’s and its own place in that, read from the sheet’s foot as a picture is',
    [
      [0, 1, 2, 4, 5, 9, 10, 12].map((count) => sheetCells(count)),
      Array.from(
        sheetUvs(
          {
            // The first letter's top left and foot right; the sixth's middle, on a sheet four across and three down.
            locals: new Float32Array([0, 0, 1, 1, 0.5, 0.5]),
            cells: new Float32Array([0, 0, 5]),
          },
          [4, 3]
        )
      ).map((each) => round(each)),
    ],
    [
      [
        [1, 1],
        [1, 1],
        [2, 1],
        [2, 2],
        [3, 2],
        [3, 3],
        [4, 3],
        [4, 3],
      ],
      [0, 1, 0.25, round(2 / 3), 0.375, 0.5],
    ]
  );
}

// A name over rough land, a range of mountains: raised off it, flat.
{
  const layout = layoutOf('square'),
    // Peaks and valleys from 0 to 1 high, a tile or so apart; and land that rolls a quarter of a tile.
    peaks = (tall: number): Ground => ({
      at: (u, v) => tall * (0.5 + 0.5 * Math.sin(u * 4) * Math.sin(v * 4)),
      spacingU: 0.125,
      spacingV: 0.125,
    }),
    range: NamedLandmark = {
      id: 'range',
      kind: 'range',
      name: 'Grey Mountains',
      tiles: block(4, 10, 14, 3),
    },
    lake: NamedLandmark = { ...range, id: 'lake', kind: 'lake' },
    raised = nameOn(layout, peaks(1), world, range, widthOf)!,
    lying = nameOn(layout, peaks(0.25), world, range, widthOf)!,
    onWater = nameOn(layout, peaks(1), world, lake, widthOf)!,
    half = (raised.placed.size * NAMES.piece) / 2,
    heights = raised.letters.flatMap((letter) =>
      pointsOf(letter).map(([, height]) => round(height!, 6))
    ),
    relief = reliefUnder(
      peaks(1),
      raised.placed.letters.filter(({ letter }) => letter.trim() !== ''),
      half * NAMES.around
    );

  expect(
    'how high the land is under a name is its lowest and its highest round each letter, never under the sea’s surface; and it’s rough enough to raise a name off where they’re further apart than a part of a tile',
    [
      reliefUnder(
        { at: (u) => u - 1, spacingU: 0.5, spacingV: 0.5 },
        [
          { x: 0, y: 0 },
          { x: 3, y: 0 },
        ],
        0.5
      ),
      reliefUnder(flat(0.2), [], 0.5),
      // Three letters, one of them by a peak: half of them are over land no higher than the middle one's.
      reliefUnder(
        { at: (u) => (u > 5 ? 2 : 0.1), spacingU: 0.5, spacingV: 0.5 },
        [
          { x: 0, y: 0 },
          { x: 2, y: 0 },
          { x: 6, y: 0 },
        ],
        0.5
      ),
      raisedTo({ lowest: 0, highest: NAMES.rough, most: NAMES.rough }, 1),
      round(raisedTo({ lowest: 0.1, highest: 1.1, most: 1.1 }, 1)!),
      // On a grid whose tiles are twice as far apart, twice as rough.
      raisedTo(
        { lowest: 0, highest: NAMES.rough * 2, most: NAMES.rough * 2 },
        2
      ),
      // A letter or two by a peak, the others over land that's level: not raised for them.
      raisedTo({ lowest: 0.1, highest: 2, most: 0.1 }, 1),
      // As high as among the range's highest, though half its letters are over lower land.
      round(raisedTo({ lowest: 0, highest: 1, most: 0.6 }, 1)!),
    ],
    [
      { lowest: 0, highest: 2.5, most: 0 },
      { lowest: 0, highest: 0, most: 0 },
      { lowest: 0.1, highest: 2, most: 0.1 },
      null,
      round(0.1 + NAMES.ridge),
      null,
      null,
      round(NAMES.ridge),
    ]
  );
  expect(
    'a range’s name over its peaks is raised: every letter a flat piece, four points and two triangles, at the one height, among the ridges and under the highest peak, where the 2D map’s sums place it; over land that only rolls it lies on the land as ever, and a water’s name is never raised',
    [
      raised.raised !== null &&
        round(raised.raised) === round(raisedTo(relief, 1)!),
      [round(raised.relief!.lowest), round(raised.relief!.highest)],
      [...new Set(heights)],
      raised.raised! < relief.highest && raised.raised! > relief.lowest,
      raised.letters.every(
        ({ positions, indices, locals }) =>
          positions.length === 12 && indices.length === 6 && locals.length === 8
      ),
      raised.letters.map(({ glyph }) => glyph).join(''),
      // Each piece about where its letter is placed, as large as a letter's on the land.
      raised.letters.every((letter, index) => {
        const placed = raised.placed.letters.filter(
            ({ letter: each }) => each.trim() !== ''
          )[index]!,
          points = pointsOf(letter);

        return (
          Math.abs(points.reduce((sum, [u]) => sum + u!, 0) / 4 - placed.x) <
            1e-9 &&
          Math.abs(
            points.reduce((sum, [, , v]) => sum + v!, 0) / 4 - placed.y
          ) < 1e-9 &&
          points.every(
            ([u, , v]) =>
              Math.abs(
                Math.hypot(u! - placed.x, v! - placed.y) - half * Math.SQRT2
              ) < 1e-9
          )
        );
      }),
      raised.letters[0]!.locals,
      [lying.raised, lying.clear, lying.relief !== null],
      lying.letters.some(({ positions }) => positions.length > 12),
      [onWater.raised, onWater.clear, onWater.relief],
      onWater.letters.some(({ positions }) => positions.length > 12),
    ],
    [
      true,
      [round(relief.lowest), round(relief.highest)],
      [round(raisedTo(relief, 1)! + NAMES.lift, 6)],
      true,
      true,
      'GREYMOUNTAINS',
      true,
      [0, 0, 1, 0, 1, 1, 0, 1],
      [null, 0, true],
      true,
      [null, 0, null],
      true,
    ]
  );

  // Laid again, the land under it as it was: for a camera turned round, or a city founded by it.
  const turned = nameOn(layout, peaks(1), world, range, widthOf, {
      yaw: Math.PI,
      relief: raised.relief,
    })!,
    // What it found is what's used, not the land read again: over land since flattened, it would lie on it.
    kept = nameOn(layout, flat(0.2), world, range, widthOf, {
      relief: raised.relief,
    })!,
    keptLying = nameOn(layout, peaks(1), world, range, widthOf, {
      relief: lying.relief,
    })!,
    city = { x: 11, y: 11 },
    byCity = nameOn(layout, peaks(1), world, range, widthOf, {
      cities: [city],
      relief: raised.relief,
    })!,
    // Laid first by the city, and then again as it was: where it was, placed as far clear as it was placed then.
    firstByCity = nameOn(layout, peaks(1), world, range, widthOf, {
      cities: [city],
    })!,
    againByCity = nameOn(layout, peaks(1), world, range, widthOf, {
      cities: [city],
      relief: firstByCity.relief,
      apart: firstByCity.apart,
    })!,
    // Placed no further clear the first time (as where further clear isn't over rough land): nor is it laid again.
    notApart = nameOn(layout, peaks(1), world, range, widthOf, {
      cities: [city],
      relief: raised.relief,
      apart: 0,
    })!,
    // Pushed along by a city, over land that's higher that way: as high as the land is where it's gone, not where it was.
    slopes: Ground = {
      ...peaks(1),
      at: (u, v) => peaks(1).at(u, v) * (1 + v / 10),
    },
    beforeCity = nameOn(layout, slopes, world, range, widthOf)!,
    pushed = (moved: boolean): LaidName =>
      nameOn(layout, slopes, world, range, widthOf, {
        cities: [city],
        relief: beforeCity.relief,
        apart: beforeCity.apart,
        moved,
      })!,
    lyingByCity = nameOn(layout, peaks(0.25), world, range, widthOf, {
      cities: [city],
    })!,
    [cityU, cityV] = layout.centre(city.x, city.y),
    nearest = ({ placed }: LaidName): number =>
      round(
        Math.min(
          ...placed.letters
            .filter(({ letter }) => letter.trim() !== '')
            .map(({ x, y }) =>
              Math.max(Math.abs(x - cityU), Math.abs(y - cityV))
            )
        )
      );

  expect(
    'laid again as the camera turns, a raised name reads the other way along and stays as high as it was, by what it found under it before, which is used rather than read again; and one that lay on the land still lies on it',
    [
      readsBackwards(raised.placed, Math.PI),
      readsBackwards(turned.placed, Math.PI),
      turned.raised === raised.raised,
      JSON.stringify(turned.relief) === JSON.stringify(raised.relief),
      kept.raised === raised.raised,
      kept.letters.every(({ positions }) => positions.length === 12),
      keptLying.raised,
      JSON.stringify(againByCity.placed) === JSON.stringify(firstByCity.placed),
      againByCity.raised === firstByCity.raised,
      againByCity.apart === firstByCity.apart,
      [notApart.apart, notApart.raised === raised.raised],
      JSON.stringify(notApart.placed) === JSON.stringify(lyingByCity.placed),
    ],
    [
      true,
      false,
      true,
      true,
      true,
      true,
      null,
      true,
      true,
      true,
      [0, true],
      true,
    ]
  );
  expect(
    'and pushed along by a city founded beside it, it is as high as the land is where it now lies',
    [
      JSON.stringify(pushed(true).placed) !== JSON.stringify(beforeCity.placed),
      pushed(false).raised === beforeCity.raised,
      pushed(true).raised !== beforeCity.raised,
      pushed(true).relief!.highest ===
        reliefUnder(
          slopes,
          pushed(true).placed.letters.filter(
            ({ letter }) => letter.trim() !== ''
          ),
          ((pushed(true).placed.size * NAMES.piece) / 2) * NAMES.around
        ).highest,
      pushed(true).apart === beforeCity.apart,
    ],
    [true, true, true, true, true]
  );

  expect(
    'a raised name keeps further clear of a city and of other names than one on the land, by as much as it’s over the lowest land under it; and another name keeps as far clear of it',
    [
      round(raised.clear) ===
        round((raised.raised! - raised.relief!.lowest) * NAMES.clear),
      raised.clear > 0,
      nearest(byCity) > nearest(lyingByCity),
      nearest(byCity) >= round((NAMES.city[0] / 2) * 1 + byCity.clear),
      keptClearOf(raised).map(({ x, y, width, height }) =>
        [x, y, width, height].map((each) => round(each))
      ),
      JSON.stringify(keptClearOf(lying)) ===
        JSON.stringify(lettersOf(lying.placed)),
    ],
    [
      true,
      true,
      true,
      true,
      lettersOf(raised.placed).map(({ x, y, width, height }) =>
        [
          x - raised.clear,
          y - raised.clear,
          width + raised.clear * 2,
          height + raised.clear * 2,
        ].map((each) => round(each))
      ),
      true,
    ]
  );

  // As one, for the stage: those lying on the land first, then those raised.
  const river = nameOn(layout, flat(0.2), world, han, widthOf)!,
    count = ({ letters }: LaidName): number =>
      letters.reduce((sum, { indices }) => sum + indices.length, 0),
    both = nameMesh([raised, river]);

  expect(
    'as one, the names lying on the land come first and those raised after, whatever order they’re given in, and where the raised ones start is said; with none raised, that’s the end',
    [
      both.raisedFrom === count(river),
      both.indices.length === count(river) + count(raised),
      // The raised name's points are the last: all at its height.
      Array.from(both.positions.slice(-raised.letters.length * 12))
        .filter((_, index) => index % 3 === 1)
        .every(
          (height) => round(height, 5) === round(raised.raised! + NAMES.lift, 5)
        ),
      nameMesh([river]).raisedFrom === count(river),
      nameMesh([raised]).raisedFrom,
      nameMesh([]).raisedFrom,
    ],
    [true, true, true, true, 0, 0]
  );
}

// The debug page's landmarks.
{
  const terrain = [
      'OOOOOOOOOOOO',
      'MMMMMGGGGGGM',
      'GGGGGGRGGGGG',
      'GGFFFGRGGUUG',
      'GGFFFGRGGUUG',
      'GGFFGGRGGGGG',
      'OOOOOOOOOOOO',
    ].map((line) =>
      Array.from(
        line,
        (letter) =>
          ({
            O: 'Ocean',
            M: 'Mountains',
            G: 'Grassland',
            R: 'River',
            F: 'Forest',
            U: 'Unknown',
          }[letter]!)
      )
    ),
    round = namedLandmarks(terrain),
    edged = namedLandmarks(terrain, true),
    sizes = (landmarks: NamedLandmark[]) =>
      landmarks.map(({ kind, name, tiles }) => [kind, name, tiles.length]);

  expect(
    'the debug page names the larger runs of a terrain, the largest of each sort first, across the seam of a world that goes round and not across an edge, none of what’s unseen, and the same each time',
    [
      sizes(round),
      sizes(edged),
      JSON.stringify(namedLandmarks(terrain)) === JSON.stringify(round),
      round.every(({ tiles }) =>
        tiles.every(({ x, y }) => terrain[y]![x] !== 'Unknown')
      ),
      NAMED_OF_EACH > 0,
    ],
    [
      [
        // Round the seam: five and one are six.
        ['mountain-range', 'Grey Mountains', 6],
        ['river', 'Long River', 4],
        ['forest', 'Old Forest', 8],
        ['sea', 'Inner Sea', 12],
        ['sea', 'Quiet Water', 12],
      ],
      [
        ['mountain-range', 'Grey Mountains', 5],
        ['river', 'Long River', 4],
        ['forest', 'Old Forest', 8],
        ['sea', 'Inner Sea', 12],
        ['sea', 'Quiet Water', 12],
      ],
      true,
      true,
      true,
    ]
  );
}

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL landmarkNames3d: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exitCode = 1;
} else {
  process.stdout.write(`PASS landmarkNames3d (${checks} checks)\n`);
}
