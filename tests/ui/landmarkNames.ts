// A landmark's name written along it on the 2D map (#2124): the sums both maps share, which find the line through
//  the tiles a player has seen of a landmark (a river's course, an area's longer axis through its middle) and place
//  a name's letters along it; and the 2D map's layer, which lays each name out once and writes it wherever the
//  window on the world has it, on the square, isometric and hexagonal grids, only along what the player's own data
//  holds, and not at all where that is too small to hold the name.

// Must stay first: it gives the layers a `document` and a canvas to draw with.
import { Call, fakeCanvas } from './lib/fakeCanvas';
import './lib/grids';
import './lib/artPacks';

import {
  GAME_LANDMARKS,
  LandmarkModel,
  hasLandmarks,
  landmarkModels,
  onLandmarksChanged,
} from '@civ-clone/ui-client/lib/landmarks';
import {
  LabelPoint,
  isCourseKind,
  isWaterKind,
  lineLength,
  nameLetters,
  placeName,
  pointAlong,
  spineOf,
  unwrapTiles,
} from '@civ-clone/ui-client/lib/landmarkLabels';
import {
  landmarkNamesShown,
  onLandmarkNamesChanged,
  toggleLandmarkNames,
} from '@civ-clone/ui-client/lib/landmarkNames';
import LandmarkNames from '@civ-clone/ui-map/components/Map/LandmarkNames';
import { PlayerLandmark, Tile } from '@civ-clone/ui-protocol/types';
import World from '@civ-clone/ui-client/lib/World';
import { gameOptions } from '@civ-clone/ui-client/lib/gameOptions';
import i18next from 'i18next';
import { mapTileset } from '@civ-clone/ui-assets/lib/tilesets';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';

const failures: string[] = [],
  errors: string[] = [];
let checks = 0,
  finished = false;

// A suite that never reaches its checks must not pass by exiting 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL landmarkNames: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

console.error = (...args: unknown[]) =>
  errors.push(
    args.map((arg) => String((arg as Error)?.stack ?? arg)).join(' ')
  );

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

const round = (value: number, places = 2): number =>
    Math.round(value * 10 ** places) / 10 ** places,
  rounded = (points: readonly LabelPoint[]) =>
    points.map(({ x, y }) => [round(x), round(y)]),
  // Tiles ten apart, as a grid of squares has them: two are beside each other within fifteen.
  REACH = 15,
  grid = (tiles: [number, number][]): LabelPoint[] =>
    tiles.map(([x, y]) => ({ x: x * 10, y: y * 10 })),
  rowOf = (y: number, from: number, to: number): [number, number][] =>
    Array.from({ length: to - from + 1 }, (_, index) => [from + index, y]),
  block = (
    left: number,
    top: number,
    width: number,
    height: number
  ): [number, number][] =>
    Array.from({ length: height }, (_, row) =>
      rowOf(top + row, left, left + width - 1)
    ).flat();

type Grid = 'square' | 'staggered-iso' | 'hex-odd-r';

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });

  // A landmark across the seam of a world that goes round.
  const seam = [
    { x: 78, y: 3 },
    { x: 79, y: 3 },
    { x: 0, y: 3 },
    { x: 1, y: 4 },
  ];

  expect(
    'a landmark across the seam of a world that goes round is put in one piece, past the edge; one that isn’t is left where it is; and so is one on a world with an edge there',
    [
      unwrapTiles(seam, { width: 80, height: 50, wrapsX: true, wrapsY: true }),
      unwrapTiles(
        [
          { x: 30, y: 49 },
          { x: 31, y: 0 },
        ],
        { width: 80, height: 50, wrapsX: true, wrapsY: true }
      ),
      unwrapTiles(
        [
          { x: 30, y: 3 },
          { x: 40, y: 3 },
        ],
        { width: 80, height: 50, wrapsX: true, wrapsY: true }
      ),
      unwrapTiles(seam, {
        width: 80,
        height: 50,
        wrapsX: false,
        wrapsY: false,
      }),
      unwrapTiles([], { width: 80, height: 50, wrapsX: true, wrapsY: true }),
    ],
    [
      [
        { x: 78, y: 3 },
        { x: 79, y: 3 },
        { x: 80, y: 3 },
        { x: 81, y: 4 },
      ],
      [
        { x: 30, y: 49 },
        { x: 31, y: 50 },
      ],
      [
        { x: 30, y: 3 },
        { x: 40, y: 3 },
      ],
      seam,
      [],
    ]
  );

  // The line a name is written along.
  const straight = spineOf(grid(rowOf(2, 0, 9)), { reach: REACH });

  expect(
    'a row of tiles is a straight line through their middles, from half a tile before the first to half a tile past the last, left to right whichever way the tiles were given',
    [
      rounded([straight[0]!, straight[straight.length - 1]!]),
      straight.every(({ y }) => y === 20),
      round(lineLength(straight)),
      rounded(spineOf(grid(rowOf(2, 0, 9)).reverse(), { reach: REACH })),
    ],
    [
      [
        [-5, 20],
        [95, 20],
      ],
      true,
      100,
      rounded(straight),
    ]
  );

  const bend = spineOf(
      grid([
        ...rowOf(0, 0, 6),
        ...rowOf(1, 6, 6),
        ...rowOf(2, 6, 6),
        ...rowOf(3, 6, 6),
        ...rowOf(4, 6, 6),
      ]),
      { reach: REACH }
    ),
    // A river that runs east, turns back on itself and runs west again, two rows below.
    loop = grid([...rowOf(0, 0, 8), [9, 1], [9, 2], ...rowOf(3, 0, 8)]),
    looped = spineOf(loop, { reach: REACH, course: true });

  expect(
    'a course is followed round its bends, from one end to the other: one that turns a corner starts along and ends down, and one that doubles back is followed all the way round rather than cut across',
    [
      rounded([bend[0]!]),
      round(bend[bend.length - 1]!.x) > 55,
      round(bend[bend.length - 1]!.y) > 40,
      lineLength(bend) > 95,
      lineLength(looped) > 185,
      // Its far end is the turn: no part of the line is in the gap between the two reaches.
      Math.max(...looped.map(({ x }) => x)) > 80,
    ],
    [[[-5, 0]], true, true, true, true, true]
  );

  const wide = spineOf(grid(block(0, 0, 8, 4)), { reach: REACH }),
    tall = spineOf(grid(block(0, 0, 4, 8)), { reach: REACH }),
    slanted = spineOf(
      grid(
        Array.from({ length: 8 }, (_, step) => block(step, step, 3, 3)).flat()
      ),
      { reach: REACH }
    );

  expect(
    'an area is crossed the way it is longest, through its middle: a wide one from left to right, a tall one from top to bottom, and one lying on a slant along the slant',
    [
      wide.every(({ y }) => Math.abs(y - 15) < 0.01),
      rounded([wide[0]!, wide[wide.length - 1]!]),
      tall.every(({ x }) => Math.abs(x - 15) < 0.01),
      tall[0]!.y < tall[tall.length - 1]!.y,
      slanted[0]!.x < 15 && slanted[0]!.y < 15,
      slanted[slanted.length - 1]!.x > 75 &&
        slanted[slanted.length - 1]!.y > 75,
    ],
    [
      true,
      [
        [-5, 15],
        [75, 15],
      ],
      true,
      true,
      true,
      true,
    ]
  );

  expect(
    'seen in two patches, the name goes along the larger, and never across what lies unseen between them; one tile has a line half a tile either side of it; no tiles have none',
    [
      rounded(
        spineOf(grid([...rowOf(0, 0, 2), ...rowOf(0, 6, 12)]), {
          reach: REACH,
        })
      ).filter(([x]) => x! < 55),
      rounded(spineOf(grid([[4, 4]]), { reach: REACH })),
      spineOf([], { reach: REACH }),
    ],
    [
      [],
      [
        [35, 40],
        [45, 40],
      ],
      [],
    ]
  );

  expect(
    'a place along a line is found by how far along it is, and held to its ends',
    [
      pointAlong(straight, 0),
      pointAlong(straight, 50),
      pointAlong(straight, 1000),
      pointAlong(straight, -4),
    ].map(({ x, y }) => [round(x), round(y)]),
    [
      [-5, 20],
      [45, 20],
      [95, 20],
      [-5, 20],
    ]
  );

  // A name along it.
  const letters = nameLetters('  Han  river '),
    widths = letters.map(() => 0.6),
    han = placeName({
      spine: straight,
      letters,
      widths,
      sizes: [12, 8, 5],
    })!;

  expect(
    'a name is written in capitals, a letter at a time',
    [letters.join(''), nameLetters('').length],
    ['HAN RIVER', 0]
  );
  expect(
    'its letters go along the line at the largest size that fits, evenly spaced and spread out about the line’s middle, each turned the way the line runs',
    [
      han.size,
      han.letters.map(({ letter }) => letter).join(''),
      han.letters.every(({ y, angle }) => y === 20 && angle === 0),
      // The same from one letter's middle to the next, as each is as wide.
      [
        ...new Set(
          han.letters
            .slice(1)
            .map(({ x }, index) => round(x - han.letters[index]!.x))
        ),
      ].length,
      round((han.letters[0]!.x + han.letters[8]!.x) / 2),
      // Spread over nine tenths of the line, less half a letter at each end.
      round(han.letters[8]!.x - han.letters[0]!.x),
    ],
    [12, 'HAN RIVER', true, 1, 45, round(90 - 0.6 * 12)]
  );
  expect(
    'on a long line it is spread to two and a half times its own length and no further; on a short one it is written smaller; and on one too short for its smallest it isn’t written at all',
    [
      (() => {
        const long = placeName({
          spine: [
            { x: 0, y: 0 },
            { x: 1000, y: 0 },
          ],
          letters,
          widths,
          sizes: [12],
        })!;

        return [
          round(long.letters[8]!.x - long.letters[0]!.x),
          round((long.letters[0]!.x + long.letters[8]!.x) / 2),
        ];
      })(),
      placeName({
        spine: straight.map(({ x, y }) => ({ x: x / 2, y })),
        letters,
        widths,
        sizes: [12, 8, 5],
      })?.size,
      placeName({
        spine: straight.map(({ x, y }) => ({ x: x / 4, y })),
        letters,
        widths,
        sizes: [12, 8, 5],
      }),
      placeName({ spine: [], letters, widths, sizes: [12] }),
      placeName({ spine: straight, letters: [], widths: [], sizes: [12] }),
    ],
    [[round(0.6 * 12 * 9 * 2.5 - 0.6 * 12), 500], 8, null, null, null]
  );

  const turned = placeName({
    spine: bend,
    letters,
    widths,
    sizes: [8],
    fill: 1,
    spread: 10,
  })!;

  expect(
    'round a bend the letters turn with the line: the first lies along it and the last runs down it',
    [
      round(turned.letters[0]!.angle, 1),
      round(turned.letters[8]!.angle, 1),
      turned.letters[4]!.angle > 0 && turned.letters[4]!.angle < Math.PI / 2,
    ],
    [0, round(Math.PI / 2, 1), true]
  );

  const long = [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
    ],
    clear = placeName({ spine: long, letters, widths, sizes: [10] })!,
    kept = placeName({
      spine: long,
      letters,
      widths,
      sizes: [10],
      avoid: [{ x: 180, y: -10, width: 80, height: 20 }],
    })!,
    hemmed = placeName({
      spine: long,
      letters,
      widths,
      sizes: [10],
      avoid: [{ x: -50, y: -10, width: 500, height: 20 }],
    })!,
    over = (x: number) => x >= 175 && x <= 265;

  expect(
    'where a city’s name is in the way and there is room along the line, the name is moved to keep more of its letters clear of it; where there is none to be had it stays in the middle',
    [
      clear.letters.filter(({ x }) => over(x)).length > 3,
      kept.letters.filter(({ x }) => over(x)).length <
        clear.letters.filter(({ x }) => over(x)).length,
      kept.letters[0]!.x >= 0 && kept.letters[8]!.x <= 400,
      rounded(hemmed.letters),
    ],
    [true, true, true, rounded(clear.letters)]
  );
  const aside = placeName({
      spine: long,
      letters,
      widths,
      sizes: [10],
      avoid: [{ x: -50, y: -10, width: 500, height: 20 }],
      aside: 30,
    })!,
    // Along, round a corner, and a long way down: the middle of it is the corner.
    cornered = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 120, y: 20 },
      { x: 120, y: 300 },
    ],
    straighter = placeName({
      spine: cornered,
      letters: nameLetters('Han'),
      widths: [0.6, 0.6, 0.6],
      sizes: [10],
    })!;

  expect(
    'an area’s name may go to one side of its middle to keep clear, all of it by as much; and a short name on a line with a bend in it goes on a straight stretch rather than round the bend',
    [
      rounded(aside.letters),
      new Set(straighter.letters.map(({ angle }) => round(angle))).size,
    ],
    [rounded(clear.letters.map(({ x, y }) => ({ x, y: y - 30 }))), 1]
  );
  expect(
    'twice as close a zoom is the same name twice the size, in the same places on the land',
    rounded(
      placeName({
        spine: spineOf(
          grid(rowOf(2, 0, 9)).map(({ x, y }) => ({ x: x * 2, y: y * 2 })),
          { reach: REACH * 2 }
        ),
        letters,
        widths,
        sizes: [24, 16, 10],
      })!.letters
    ),
    rounded(han.letters.map(({ x, y }) => ({ x: x * 2, y: y * 2 })))
  );
  expect(
    'a river’s, a sea’s and a lake’s names are water’s, a river’s follows its course whatever its shape, and a sort nobody knows is told by its shape',
    [
      [
        'river',
        'sea',
        'lake',
        'gulf',
        'plain',
        'mountain-range',
        'my-wall',
      ].map(isWaterKind),
      ['river', 'plain', 'my-wall'].map((kind) => isCourseKind(kind) ?? null),
    ],
    [
      [true, true, true, true, false, false, false],
      [true, null, null],
    ]
  );

  // The 2D map's layer.
  const worldOf = (grid: Grid, width: number, height: number, wraps = true) =>
      new World({
        width,
        height,
        tiles: Array.from({ length: width * height }, (_, index) => ({
          id: `Tile-${index}`,
          x: index % width,
          y: Math.floor(index / width),
          city: null,
          improvements: [],
          terrain: { _: 'Grassland', features: [] },
          units: [],
          yields: [],
        })) as unknown as Tile[],
        topologyId: grid,
        ...(wraps ? {} : { wrapsX: false, wrapsY: false }),
      } as any),
    landmark = (
      id: string,
      kind: string,
      tiles: [number, number][],
      name: string
    ): PlayerLandmark => ({
      id,
      kind,
      name,
      tiles: tiles.map(([x, y]) => ({ x, y })),
    }),
    model = new LandmarkModel(),
    layerOn = (world: World, scale = 2, width = 640, height = 384) => {
      const { calls, canvas } = fakeCanvas(width, height);

      // Letters six tenths as wide as they are tall, whatever the hand.
      (canvas.getContext('2d') as any).measureText = (text: string) => ({
        width: text.length * 60,
      });

      const layer = new LandmarkNames(
        world,
        scale,
        mapTileset(world.topologyId()).tile,
        canvas
      );

      return {
        layer,
        calls,
        // What was written since last asked: each letter filled, with where its middle was put.
        written: (): [string, number, number][] => {
          const taken = calls.splice(0),
            written: [string, number, number][] = [];

          taken.forEach(([name, ...args]: Call, index) => {
            if (name === 'fillText') {
              const place = taken
                .slice(0, index)
                .reverse()
                .find(([call]) => call === 'translate')!;

              written.push([args[0], round(place[1], 1), round(place[2], 1)]);
            }
          });

          return written;
        },
      };
    },
    text = (written: [string, number, number][]): string =>
      written.map(([letter]) => letter).join('');

  {
    const world = worldOf('square', 40, 30, false),
      { layer, written, calls } = layerOn(world);

    layer.setViewport(0, 0, 640, 384);
    expect(
      'in a game with no landmarks the layer writes nothing',
      [written(), layer.names(), hasLandmarks()],
      [[], [], false]
    );

    const heard: number[] = [],
      stop = onLandmarksChanged(() => void heard.push(model.version)),
      unregister = landmarkModels.register(GAME_LANDMARKS, model);

    model.update([
      landmark('fixture-han', 'river', rowOf(4, 2, 14), 'Han'),
      landmark('fixture-plain', 'plain', block(3, 6, 12, 4), 'Central Plain'),
      // Too little of it seen to hold its name.
      landmark(
        'fixture-qinling',
        'mountain-range',
        rowOf(1, 30, 31),
        'Qinling Mountains'
      ),
    ]);
    layer.refresh();

    const first = written(),
      river = first.filter((_, index) => index < 3),
      plain = first.slice(3);

    expect(
      'with landmarks, each whose seen tiles can hold its name has it written along them, in capitals, a letter at a time: the river’s along its row, the plain’s across its middle; and the one seen too little of isn’t written',
      [
        hasLandmarks(),
        heard.length > 0,
        text(first),
        // Tiles are 32 px at this zoom: row 4's middle is 144 px down.
        river.every(([, , y]) => y === 144),
        river.every(([, x]) => x > 2 * 32 && x < 15 * 32),
        river.map(([, x]) => x).join() ===
          [...river.map(([, x]) => x)].sort((a, b) => a - b).join(),
        // Rows 6 to 9: the middle is 256 px down.
        plain.every(([, , y]) => Math.abs(y - 256) < 0.5),
        plain.every(([, x]) => x > 3 * 32 && x < 15 * 32),
        layer.names().length,
      ],
      [true, true, 'HANCENTRALPLAIN', true, true, true, true, true, 2]
    );

    layer.update([world.get(5, 5), world.get(20, 20)]);
    expect(
      'a tile changing writes nothing again: the names are laid out once and kept',
      [written(), calls.length],
      [[], 0]
    );

    // The window on the world moved a tile along: what was drawn is moved, and only the strip uncovered drawn.
    layer.setViewport(32, 0, 640, 384);

    const scrolled = calls.splice(0);

    expect(
      'as the map scrolls, what is drawn is moved across and only the strip uncovered is drawn, clipped to it',
      [
        scrolled.some(([name]) => name === 'drawImage'),
        scrolled.filter(([name]) => name === 'clip').length,
        scrolled
          .filter(([name]) => name === 'clearRect')
          .map(([, x, y, width, height]) => [x, y, width, height]),
      ],
      [true, 1, [[608, 0, 32, 384]]]
    );

    layer.setViewport(0, 0, 640, 384);
    written();

    // More of the river seen: the name is laid out again along all of it.
    model.update([
      landmark('fixture-han', 'river', rowOf(4, 2, 18), 'Han'),
      landmark('fixture-plain', 'plain', block(3, 6, 12, 4), 'Central Plain'),
    ]);
    layer.refresh();

    const further = written().slice(0, 3);

    expect(
      'as more of a landmark is seen its name is laid out again along all of what is seen',
      [text(further), further[2]![1] > river[2]![1]],
      ['HAN', true]
    );

    // A city founded where the plain's name is: the name is laid out again to keep clear of it.
    const before = rounded(layer.names()[1]!.letters);

    Object.assign(world.get(9, 8), { city: { id: 'City-1', name: 'Luoyang' } });
    layer.update([world.get(9, 8)]);

    const after = rounded(layer.names()[1]!.letters);

    expect(
      'a city founded where a name is has the name laid out again, to keep clear of the city’s own where it can',
      [written().length > 0, JSON.stringify(after) !== JSON.stringify(before)],
      [true, true]
    );
    Object.assign(world.get(9, 8), { city: null });
    layer.update([world.get(9, 8)]);
    written();

    // Zoomed out, tiles are 8 px: no letter that small can be read.
    layer.setScale(0.5);
    layer.setViewport(0, 0, 640, 384);

    const far = written();

    layer.setScale(1);
    layer.setViewport(0, 0, 640, 384);

    const nearer = written();

    expect(
      'the names are sized with the zoom: zoomed far out, where their letters couldn’t be read, none is written; nearer, a plain’s is, half the size and half as far down, and a river’s, whose letters are smaller, still isn’t',
      [
        far,
        text(nearer),
        // Rows 6 to 9 at 16 px a tile: the middle is 128 px down.
        nearer.every(([, , y]) => Math.abs(y - 128) < 0.5),
        layer.names().map(({ size }) => size >= 9 && size < 16),
      ],
      [[], 'CENTRALPLAIN', true, [true]]
    );

    unregister();
    layer.refresh();
    expect(
      'and with the game gone nothing is written',
      [written(), hasLandmarks()],
      [[], false]
    );
    stop();
  }

  // Each grid the 2D map draws.
  (['square', 'staggered-iso', 'hex-odd-r'] as Grid[]).forEach((grid) => {
    const world = worldOf(grid, 40, 30, false),
      { layer, written } = layerOn(world, 2, 2000, 1200),
      unregister = landmarkModels.register(GAME_LANDMARKS, model);

    model.update(
      [
        landmark('fixture-han', 'river', rowOf(6, 3, 16), 'Han'),
        landmark(
          'fixture-plain',
          'plain',
          block(4, 10, 14, 6),
          'Central Plain'
        ),
      ],
      grid
    );
    layer.setViewport(0, 0, 2000, 1200);
    layer.render();

    const [han, plain] = layer.names(),
      shown = written();

    expect(
      `${grid}: a river’s name is written along its row and a plain’s across it, within what is seen of each`,
      [
        text(shown),
        han!.letters.map(({ letter }) => letter).join(''),
        // Along a row: hardly any higher at one end than the other.
        Math.abs(han!.letters[0]!.y - han!.letters[2]!.y) < han!.size,
        han!.letters[0]!.x < han!.letters[2]!.x,
        plain!.letters[0]!.x < plain!.letters[12]!.x,
        plain!.size >= han!.size,
      ],
      ['HANCENTRALPLAIN', 'HAN', true, true, true, true]
    );
    unregister();
  });

  // A world that goes round: a landmark across its seam is written in one piece, and again a world along.
  {
    const world = worldOf('square', 20, 12),
      { layer, written } = layerOn(world, 2, 1280, 384),
      unregister = landmarkModels.register(GAME_LANDMARKS, model);

    model.update(
      [
        landmark(
          'fixture-seam',
          'river',
          [...rowOf(4, 16, 19), ...rowOf(4, 0, 3)],
          'Wei'
        ),
      ],
      'round'
    );
    layer.setViewport(0, 0, 1280, 384);
    layer.render();

    const shown = written(),
      [first] = layer.names();

    expect(
      'on a world that goes round, a landmark across the seam has its name in one piece across it, written in each copy of the world the window shows',
      [
        text(shown),
        // The middle letter is on the seam: 640 px along, and again a world (640 px) further on.
        shown
          .filter(([letter]) => letter === 'E')
          .map(([, x]) => x)
          .sort((a, b) => a - b),
        round(first!.letters[1]!.x),
      ],
      ['WEIWEIWEI', [0, 640, 1280], 640]
    );
    unregister();
  }

  // The player's choice.
  {
    const heard: boolean[] = [],
      stop = onLandmarkNamesChanged(
        () => void heard.push(landmarkNamesShown())
      ),
      atFirst = landmarkNamesShown(),
      unregister = landmarkModels.register(GAME_LANDMARKS, model);

    model.update([landmark('fixture-han', 'river', rowOf(4, 2, 14), 'Han')]);

    const offered = gameOptions.landmarkNames.offered();

    unregister();
    toggleLandmarkNames();

    const hidden = landmarkNamesShown();

    toggleLandmarkNames();
    stop();
    toggleLandmarkNames();
    toggleLandmarkNames();
    expect(
      'the names are shown until the player hides them, the choice is kept as an option, offered only in a game whose map has landmarks, and what follows it is told of each change until it stops',
      [
        atFirst,
        gameOptions.landmarkNames.initial,
        offered,
        gameOptions.landmarkNames.offered(),
        hidden,
        landmarkNamesShown(),
        heard,
      ],
      [true, true, true, false, false, true, [false, true]]
    );
  }

  finished = true;

  if (errors.length > 0) {
    failures.push(`errors were logged:\n    ${errors.join('\n    ')}`);
  }

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL landmarkNames: ${
        failures.length
      } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
    );
    process.exitCode = 1;

    return;
  }

  process.stdout.write(`PASS landmarkNames (${checks} checks)\n`);
};

run().catch((error) => {
  process.stderr.write(`FAIL landmarkNames: ${error?.stack ?? error}\n`);
  process.exitCode = 1;
});
