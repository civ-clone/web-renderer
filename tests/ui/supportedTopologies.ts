// The map grid a new game is on (#89). Only the grids that can be drawn are offered: the installed tilesets' that have
// a projection (#92). While that is only Civ1's square the question answers itself and is never shown, so New Game
// opens on the world sizes as it always has; the grid still goes to the engine as `topologyId`, and Earth, on square or
// hex (#1555), has only square to be on, so never asks. Each grid has its own sizes: square's are New Game's own,
// isometric's are half as wide and twice as tall, hex's are as tabled, and both of those have even heights. The game
// setup refuses a size the grid cannot be. The UI builds a world's topology from the grid it says it is on, square when
// it does not say.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import { document } from './lib/dom';
import './lib/grids';
import './lib/interfaces';
import './lib/classicInterface';
import './lib/artPacks';

import World from '@civ-clone/ui-client/lib/World';
import isNeighbour from '@civ-clone/ui-client/lib/isNeighbour';
import topologyFor, {
  TopologyId,
  topologyName,
} from '@civ-clone/ui-client/lib/topologyFor';
import worldSizes, {
  customSizeProblem,
  defaultWorldSize,
  earthWorldSizes,
  earthWorldSizesFor,
  worldSizesFor,
} from '@civ-clone/ui-client/lib/worldSizes';
import supportedTopologies, {
  drawnTopologies,
  isSupportedTopology,
  tilesetToImport,
} from '@civ-clone/ui-map/lib/supportedTopologies';
import GameSetupWindow from '@civ-clone/ui-interface-classic/components/GameSetupWindow';
import GameSetupForm from '@civ-clone/ui-interface-modern/components/GameSetupForm';
import { GameSetupPreset } from '@civ-clone/ui-client/lib/gameSetup';
import HexOddRTopology from '@civ-clone/core-world/HexOddRTopology';
import {
  askEarth,
  askMapGrid,
  askNewGame,
  newGameCityStates,
} from '@civ-clone/ui-menus/components/newGame';
import Request from '@civ-clone/core-data-client/Request';
import SquareTopology from '@civ-clone/core-world/SquareTopology';
import StaggeredIsoTopology from '@civ-clone/core-world/StaggeredIsoTopology';
import Transport from '@civ-clone/ui-client/Transport';
import civ1Json from '@civ-clone/ui-tileset-civ1/civ1.json';
import { PackMetadata } from '@civ-clone/ui-assets/lib/packs';
import i18next from 'i18next';
import { drawableGrids } from '@civ-clone/ui-map/lib/projectionFor';
import {
  installTilesets,
  installedTilesets,
  mapTileset,
  registerTileset,
} from '@civ-clone/ui-assets/lib/tilesets';
import validateDescriptor from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';

const failures: string[] = [];
let checks = 0,
  finished = false;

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

// A suite that stops before its checks would otherwise pass in silence (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL supportedTopologies: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

// linkedom's `<select>` `value` is read-only, where a browser's selects the option: the windows set it.
const selectPrototype = (globalThis as any).HTMLSelectElement.prototype,
  selectValue = Object.getOwnPropertyDescriptor(selectPrototype, 'value')!;

Object.defineProperty(selectPrototype, 'value', {
  configurable: true,
  get(this: HTMLSelectElement) {
    return selectValue.get!.call(this);
  },
  set(this: HTMLSelectElement, value: string) {
    Array.from(this.querySelectorAll('option')).forEach((option) =>
      option.toggleAttribute('selected', option.getAttribute('value') === value)
    );
  },
});

const threw = (fn: () => unknown): boolean => {
  try {
    fn();

    return false;
  } catch {
    return true;
  }
};

// What the windows ask the worker, and what they send it.
const requests: [string, unknown][] = [],
  sent: [string, unknown][] = [],
  transport = {
    request: (request: Request): Promise<unknown> => {
      const [args] = request.args();

      requests.push([request.channel(), args]);

      // No difficulty levels, so that question answers itself; no options set before.
      return Promise.resolve(request.channel() === 'difficulties' ? [] : {});
    },
    send: (channel: string, data: unknown): void => {
      sent.push([channel, data]);
    },
  } as unknown as Transport;

const settle = async (): Promise<void> => {
  for (let index = 0; index < 10; index++) {
    await Promise.resolve();
  }
};

const text = (element: Element | null): string =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim(),
  openDialogs = () => Array.from(document.querySelectorAll('dialog[open]')),
  latest = () => {
    const dialogs = openDialogs();

    return dialogs[dialogs.length - 1] as HTMLElement;
  },
  shown = () => ({
    title: text(latest()?.querySelector('header') ?? null).replace(
      /Close$/,
      ''
    ),
    options: Array.from(latest()?.querySelectorAll('option') ?? []).map(text),
  }),
  choose = (value: string) => {
    const select = latest().querySelector('select') as HTMLSelectElement;

    // linkedom's `value` is read-only: it follows the selected option.
    Array.from(select.querySelectorAll('option')).forEach((option) =>
      option.toggleAttribute('selected', option.getAttribute('value') === value)
    );
    select.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' })
    );
  },
  closeAll = () =>
    openDialogs().forEach((dialog) => dialog.removeAttribute('open'));

(async () => {
  await i18next.init({ lng: 'en', defaultNS: 'default', ns: ['default'] });
  await import('./lib/strings');

  // The grids there are: the ones the installed tilesets are drawn for.
  const civ1 = validateDescriptor(civ1Json),
    // A hex tileset, as one installed with #94 would say.
    hexStub = validateDescriptor({
      ...JSON.parse(JSON.stringify(civ1Json)),
      id: 'hex-stub',
      name: 'A hex tileset',
      grid: 'hex-odd-r',
    });

  expect(
    "only Civ1's tileset is installed, and it is drawn on square",
    installedTilesets().map(({ id, grid }) => [id, grid]),
    [['civ1', 'square']]
  );
  expect(
    'only square is offered for now: isometric can be drawn, but no isometric tileset is installed (#97)',
    supportedTopologies(),
    ['square']
  );
  expect(
    "the grids are the installed tilesets' own, that there is a projection for",
    [
      drawableGrids(),
      supportedTopologies(installedTilesets(), drawableGrids()),
    ],
    [['square', 'staggered-iso', 'hex-odd-r'], ['square']]
  );
  expect(
    'an isometric tileset, once one is installed, is offered after square, as there is an isometric projection (#97)',
    supportedTopologies([
      civ1,
      validateDescriptor({
        ...JSON.parse(JSON.stringify(civ1Json)),
        id: 'iso-stub',
        name: 'An isometric tileset',
        grid: 'staggered-iso',
      }),
    ]),
    ['square', 'staggered-iso']
  );
  expect(
    'a hex tileset, once one is installed, is offered after square, as there is a hex projection (#94)',
    [supportedTopologies([civ1, hexStub]), supportedTopologies([hexStub])],
    [['square', 'hex-odd-r'], ['hex-odd-r']]
  );
  expect(
    'a hex tileset is not offered while there is no hex projection',
    [
      supportedTopologies([civ1, hexStub], ['square', 'staggered-iso']),
      supportedTopologies([hexStub], ['square', 'staggered-iso']),
    ],
    [['square'], []]
  );

  // With only square's and hex's projections.
  const withHex: TopologyId[] = ['square', 'hex-odd-r'];

  expect(
    'a hex tileset adds hex, after square, whichever was installed first',
    [
      supportedTopologies([civ1, hexStub], withHex),
      supportedTopologies([hexStub, civ1], withHex),
    ],
    [
      ['square', 'hex-odd-r'],
      ['square', 'hex-odd-r'],
    ]
  );
  expect(
    'a grid two tilesets are drawn for is offered once, and none gives none',
    [
      supportedTopologies([civ1, civ1], withHex),
      supportedTopologies([], withHex),
    ],
    [['square'], []]
  );
  expect(
    'a hex tileset alone offers only hex',
    supportedTopologies([hexStub], withHex),
    ['hex-odd-r']
  );
  expect(
    'a projection with no tileset drawn for its grid offers nothing',
    supportedTopologies([civ1], ['staggered-iso', 'hex-odd-r']),
    []
  );
  expect(
    'a world that does not say is square, and square is supported',
    [isSupportedTopology(undefined), isSupportedTopology('square')],
    [true, true]
  );
  expect(
    'isometric, hex and an unknown grid are not',
    ['staggered-iso', 'hex-odd-r', 'triangles'].map(isSupportedTopology),
    [false, false, false]
  );

  // The topology a world's grid gives.
  const unsaid = topologyFor({ width: 10, height: 8 }),
    square = topologyFor({ topologyId: 'square', width: 10, height: 8 }),
    hex = topologyFor({ topologyId: 'hex-odd-r', width: 10, height: 8 }),
    iso = topologyFor({ topologyId: 'staggered-iso', width: 10, height: 8 });

  expect(
    'a world that does not say which grid gets a square topology',
    [unsaid instanceof SquareTopology, topologyName(unsaid)],
    [true, 'square']
  );
  expect(
    "a square world's topology is square",
    [square instanceof SquareTopology, square.directions().length],
    [true, 8]
  );
  expect(
    "a 'hex-odd-r' world builds a hex topology, wrapping both ways",
    [
      (hex as unknown) instanceof HexOddRTopology,
      hex.directions().length,
      hex.wrapsX(),
      hex.wrapsY(),
      topologyName(hex),
    ],
    [true, 6, true, true, 'hex-odd-r']
  );
  expect(
    "a 'staggered-iso' world builds an isometric topology, wrapping both ways",
    [
      (iso as unknown) instanceof StaggeredIsoTopology,
      iso.wrapsX(),
      iso.wrapsY(),
    ],
    [true, true, true]
  );
  expect(
    'an odd height is refused on hex and isometric grids, not on square',
    [
      threw(() =>
        topologyFor({ topologyId: 'hex-odd-r', width: 10, height: 7 })
      ),
      threw(() =>
        topologyFor({ topologyId: 'staggered-iso', width: 10, height: 7 })
      ),
      threw(() => topologyFor({ topologyId: 'square', width: 10, height: 7 })),
    ],
    [true, true, false]
  );
  expect(
    'an unknown grid is refused',
    threw(() => topologyFor({ topologyId: 'triangles', width: 10, height: 8 })),
    true
  );

  // A world with edges (#2354): it says which ways it goes round, and the page's topology and world are the engine's.
  (['square', 'staggered-iso', 'hex-odd-r'] as const).forEach((topologyId) => {
    const edged = (wrapsX: boolean, wrapsY: boolean) =>
        topologyFor({ topologyId, width: 10, height: 8, wrapsX, wrapsY }),
      // The first way west, and the first way north, each grid has.
      west = edged(true, true)
        .directions()
        .find((direction) => direction === 'w')!,
      north = edged(true, true)
        .directions()
        .find((direction) => direction.startsWith('n'))!;

    expect(
      `${topologyId}: a world with edges says which, and one that says nothing goes round both ways`,
      [
        [true, true],
        [false, true],
        [true, false],
        [false, false],
      ].map(([x, y]) => {
        const topology = edged(x!, y!);

        return [topology.wrapsX(), topology.wrapsY()];
      }),
      [
        [true, true],
        [false, true],
        [true, false],
        [false, false],
      ]
    );
    expect(
      `${topologyId}: there is no tile past an edge, and the far side's past a seam`,
      [
        edged(false, true).neighbour(0, 2, west),
        edged(true, true).neighbour(0, 2, west),
        edged(true, false).neighbour(3, 0, north),
        // A row or two up from the top, round the pole: which depends on the grid.
        (edged(true, true).neighbour(3, 0, north)?.[1] ?? 0) >= 6,
      ],
      [null, [9, 2], null, true]
    );
    expect(
      `${topologyId}: a world with edges north and south can be an odd number of rows`,
      threw(() =>
        topologyFor({ topologyId, width: 10, height: 7, wrapsY: false })
      ),
      false
    );

    const tiles = new Array(80).fill(0).map((value, index) => ({
        id: `Tile-${index}`,
        x: index % 10,
        y: Math.floor(index / 10),
      })),
      worldOf = (wraps: { wrapsX?: boolean; wrapsY?: boolean }) =>
        new World({ width: 10, height: 8, tiles, topologyId, ...wraps } as any),
      round = worldOf({}),
      flat = worldOf({ wrapsX: false, wrapsY: false });

    expect(
      `${topologyId}: the page's world goes round where the world's data says, and both ways where it says nothing`,
      [round.wrapsX(), round.wrapsY(), flat.wrapsX(), flat.wrapsY()],
      [true, true, false, false]
    );
    expect(
      `${topologyId}: past an edge is a place not known, never the tile on the far side`,
      [
        round.get(-1, 2).id,
        round.get(3, 8).id,
        flat.get(-1, 2).terrain._,
        flat.get(10, 2).terrain._,
        flat.get(3, -1).terrain._,
        flat.get(3, 8).terrain._,
        flat.get(9, 7).id,
        flat.getNeighbour(flat.get(0, 2), west).terrain._,
        round.getNeighbour(round.get(0, 2), west).id,
      ],
      [
        'Tile-29',
        'Tile-3',
        'Unknown',
        'Unknown',
        'Unknown',
        'Unknown',
        'Tile-79',
        'Unknown',
        'Tile-29',
      ]
    );
    expect(
      `${topologyId}: tiles either side of an edge are not beside each other, as those either side of a seam are`,
      [
        isNeighbour(
          { width: 10, height: 8, topologyId },
          { x: 0, y: 2 },
          { x: 9, y: 2 }
        ),
        isNeighbour(
          { width: 10, height: 8, topologyId, wrapsX: false },
          { x: 0, y: 2 },
          { x: 9, y: 2 }
        ),
      ],
      [true, false]
    );
  });

  // Each grid's sizes.
  expect(
    "square's sizes are New Game's own, unchanged",
    worldSizesFor('square').map(({ key, width, height }) => [
      key,
      width,
      height,
    ]),
    [
      ['tiny', 40, 25],
      ['small', 64, 40],
      ['normal', 80, 50],
      ['large', 104, 65],
      ['huge', 128, 80],
    ]
  );
  expect(
    "square's sizes are the very list New Game has always offered",
    worldSizesFor('square') === worldSizes,
    true
  );
  expect(
    'isometric sizes are half as wide and twice as tall as square',
    worldSizesFor('staggered-iso').map(({ key, width, height }) => [
      key,
      width,
      height,
    ]),
    [
      ['tiny', 20, 50],
      ['small', 32, 80],
      ['normal', 40, 100],
      ['large', 52, 130],
      ['huge', 64, 160],
    ]
  );
  expect(
    'hex sizes',
    worldSizesFor('hex-odd-r').map(({ key, width, height }) => [
      key,
      width,
      height,
    ]),
    [
      ['tiny', 38, 26],
      ['small', 61, 42],
      ['normal', 74, 54],
      ['large', 97, 70],
      ['huge', 119, 86],
    ]
  );

  (['staggered-iso', 'hex-odd-r'] as const).forEach((topologyId) => {
    worldSizesFor(topologyId).forEach((size, index) => {
      const squareSize = worldSizes[index],
        tiles = size.width * size.height,
        squareTiles = squareSize.width * squareSize.height;

      expect(
        `${topologyId} ${size.key}: an even height, within 2% of square's tiles, the same civilizations, and a world the grid can be`,
        [
          size.height % 2,
          Math.abs(tiles - squareTiles) / squareTiles <= 0.02,
          [size.key, size.minPlayers, size.maxPlayers, size.players],
          threw(() => topologyFor({ topologyId, ...size })),
        ],
        [
          0,
          true,
          [
            squareSize.key,
            squareSize.minPlayers,
            squareSize.maxPlayers,
            squareSize.players,
          ],
          false,
        ]
      );
    });
  });

  // Customize World's sizes.
  expect(
    "Customize World's default 80 × 60 is fine on every grid",
    (['square', 'staggered-iso', 'hex-odd-r'] as const).map((topologyId) =>
      customSizeProblem(topologyId, '80', '60')
    ),
    [null, null, null]
  );
  expect(
    'an odd height is fine on square',
    customSizeProblem('square', '40', '25'),
    null
  );
  expect(
    'an odd height is refused on hex and isometric grids, beside the height',
    [
      customSizeProblem('hex-odd-r', '40', '25'),
      customSizeProblem('staggered-iso', '40', '25'),
    ],
    [
      { field: 'height', message: 'CustomizeWorld.even-height' },
      { field: 'height', message: 'CustomizeWorld.even-height' },
    ]
  );
  expect(
    'an empty, zero, negative or fractional size is refused on square, beside the box',
    [
      customSizeProblem('square', '', '50'),
      customSizeProblem('square', '80', '0'),
      customSizeProblem('square', '-80', '50'),
      customSizeProblem('square', '80', '2.5'),
    ],
    [
      { field: 'width', message: 'CustomizeWorld.whole-number' },
      { field: 'height', message: 'CustomizeWorld.whole-number' },
      { field: 'width', message: 'CustomizeWorld.whole-number' },
      { field: 'height', message: 'CustomizeWorld.whole-number' },
    ]
  );

  // The question itself: hidden with one grid.
  const chosen: string[] = [];

  askMapGrid((grid) => chosen.push(grid));

  expect('with one grid, nothing is shown', openDialogs().length, 0);

  await settle();

  expect('and square is chosen for the player', chosen, ['square']);

  // With a hex tileset installed as well, and a projection for it, it is asked, square to start with.
  askMapGrid(
    (grid) => chosen.push(grid),
    supportedTopologies([civ1, hexStub], withHex)
  );

  await settle();

  expect('with two grids, the question is shown', shown(), {
    title: 'Which map grid?',
    options: ['Square', 'Hex'],
  });
  expect(
    'square to start with',
    (latest().querySelector('select') as HTMLSelectElement).value,
    'square'
  );

  choose('hex-odd-r');

  await settle();

  expect('and the player chooses', chosen, ['square', 'hex-odd-r']);

  closeAll();

  // New Game (#1247): with one game, no setup and rules with no levels there's nothing to ask, and it starts on the
  //  square grid at the Normal size, with its 7 civilizations.
  askNewGame(transport, () => {});

  await settle();
  await settle();

  expect('New Game asks nothing', openDialogs().length, 0);
  expect(
    'New Game sends the square grid with the size and players',
    requests.find(([channel]) => channel === 'setOptions'),
    [
      'setOptions',
      {
        topologyId: 'square',
        width: 80,
        height: 50,
        difficulty: '',
        players: 7,
        // As many city states, for rules that have any (#2299).
        cityStates: 7,
        // Every rule set as it starts (#158).
        ruleSets: [],
      },
    ]
  );
  expect('then starts', sent, [['start', null]]);
  expect(
    'as many city states as it last had, none included, as far as the size has room, or its own number (#2299)',
    [{}, { cityStates: 0 }, { cityStates: 9 }, { cityStates: 24 }].map((last) =>
      newGameCityStates(defaultWorldSize, last)
    ),
    [7, 0, 9, 14]
  );

  closeAll();
  requests.length = 0;
  sent.length = 0;

  // Earth: with only square to draw, square, never asked.
  askEarth(transport, () => {});

  await settle();

  expect('Earth opens on its sizes', shown().options, [
    'Normal (80 × 50)',
    'Large (104 × 65)',
    'Huge (128 × 80)',
  ]);
  expect(
    "Earth's square sizes are New Game's own",
    earthWorldSizes.every((size) => worldSizes.includes(size)),
    true
  );

  choose('normal');

  await settle();

  choose('7');

  await settle();

  expect(
    'Earth sends the square grid',
    requests.find(([channel]) => channel === 'setOptions'),
    [
      'setOptions',
      {
        earth: true,
        topologyId: 'square',
        width: 80,
        height: 50,
        difficulty: '',
        // As many city states as civilizations, for rules that have any (#2299).
        cityStates: 7,
        players: 7,
        // Every rule set as it starts (#158).
        ruleSets: [],
      },
    ]
  );

  closeAll();
  requests.length = 0;
  sent.length = 0;

  // Game setup, opened on Advanced as Customize world does: no grid question, and the grid sent with the rest. (The
  //  grid select is shown only for more than one grid, which the bundled tests cannot stub in: `gameSetupWindow`
  //  covers the square-only case too, and `askMapGrid` the question itself, above.)
  const validity: string[] = [];

  Object.assign((globalThis as any).HTMLInputElement.prototype, {
    setCustomValidity(this: HTMLInputElement, message: string) {
      if (message !== '') {
        validity.push(`${this.getAttribute('name')}: ${message}`);
      }
    },
    reportValidity: () => false,
  });

  const setupTransport = {
      request: (request: Request): Promise<unknown> => {
        const [args] = request.args();

        requests.push([request.channel(), args]);

        switch (request.channel()) {
          case 'civilizations':
            return Promise.resolve([
              { name: 'Babylonian', leaders: ['Hammurabi'] },
              { name: 'Roman', leaders: ['JuliusCaesar'] },
              { name: 'Zulu', leaders: ['Shaka'] },
            ]);
          case 'aiClients':
            return Promise.resolve(['SimpleAIClient']);
          case 'difficulties':
            return Promise.resolve([{ name: 'Prince', level: 2 }]);
          // Civ1's rules only, so there's no other game to choose with Civ2's art imported (#668).
          case 'pluginSets':
            return Promise.resolve({
              sets: [{ id: 'civ1-enhanced', tileset: null }],
              default: 'civ1-enhanced',
              chosen: null,
            });
          default:
            return Promise.resolve({});
        }
      },
      send: (channel: string, data: unknown): void => {
        sent.push([channel, data]);
      },
    } as unknown as Transport,
    setup = await GameSetupWindow.ask(setupTransport, () => {}, {
      advanced: true,
    }),
    form = setup.element(),
    input = (name: string) =>
      form.querySelector(`input[name="${name}"]`) as HTMLInputElement,
    start = () =>
      (form.querySelector('button.start') as HTMLElement).dispatchEvent(
        new Event('click', { bubbles: true })
      );

  expect(
    'Game setup opens on the form',
    text(form.querySelector('header')).replace(/Close$/, ''),
    'Game setup'
  );
  expect(
    'with no grid select, as there is one grid',
    form.querySelector('select[name=topologyId]'),
    null
  );
  expect('and no map grid question', openDialogs().length, 1);

  // linkedom's `value` follows the attribute.
  input('height').setAttribute('value', '0');
  input('height').dispatchEvent(new Event('input', { bubbles: true }));
  start();

  await settle();

  expect('a height of 0 is refused beside the box', validity, [
    'height: A whole number, 1 or more.',
  ]);
  expect(
    'and nothing is sent',
    requests.filter(([channel]) => channel === 'setOptions'),
    []
  );

  input('height').setAttribute('value', '25');
  input('height').dispatchEvent(new Event('input', { bubbles: true }));
  start();

  await settle();

  const setOptions = requests.find(([channel]) => channel === 'setOptions');

  expect(
    'Game setup sends the square grid with the size',
    (({ topologyId, width, height }: any) => ({ topologyId, width, height }))(
      setOptions?.[1]
    ),
    { topologyId: 'square', width: 80, height: 25 }
  );
  expect('then starts', sent, [['start', null]]);

  setup.close();
  closeAll();

  // With Civ2's art imported (#97): its pack is installed, so the isometric grid is offered, drawn with it.
  const flagColours = {
      flag: [
        { primary: [250, 1, 2], secondary: [160, 3, 4] },
        { primary: [0, 0, 250], secondary: [0, 0, 160] },
      ],
    } as PackMetadata['colours'],
    civ2Metadata: PackMetadata = { anchors: {}, colours: flagColours };

  expect(
    "Civ2's pack incomplete, or without the record of its sprites' anchors, isn't installed: Civ1's and the pixel art's are, so square, isometric and hex",
    [
      installTilesets({
        civ2: { complete: false, metadata: civ2Metadata },
      }).map(({ id }) => id),
      supportedTopologies(),
      installTilesets({ civ2: { complete: true, metadata: null } }).map(
        ({ id }) => id
      ),
      supportedTopologies(),
    ],
    [
      ['civ1', 'civ1-pixelart', 'hex-pixelart', 'iso-pixelart'],
      ['square', 'staggered-iso', 'hex-odd-r'],
      ['civ1', 'civ1-pixelart', 'hex-pixelart', 'iso-pixelart'],
      ['square', 'staggered-iso', 'hex-odd-r'],
    ]
  );
  expect(
    'the hexagonal pixel art installed as it ships: hex is offered to new games (#1122), a save on hex loads, and hex is drawn with it',
    [
      isSupportedTopology('hex-odd-r'),
      drawnTopologies(),
      supportedTopologies(),
      mapTileset('hex-odd-r').id,
    ],
    [
      true,
      ['square', 'staggered-iso', 'hex-odd-r'],
      ['square', 'staggered-iso', 'hex-odd-r'],
      'hex-pixelart',
    ]
  );
  expect(
    "the isometric pixel art installed as it ships: isometric is offered to new games without Civ2's art, a save on it loads, and it's drawn with the pixel art",
    [
      isSupportedTopology('staggered-iso'),
      supportedTopologies().includes('staggered-iso'),
      mapTileset('staggered-iso').id,
    ],
    [true, true, 'iso-pixelart']
  );
  expect(
    "without Civ2's art, no world needs anything imported, as the pixel art draws every grid; without the isometric pixel art too, an isometric world is the one that needs Civ2's art imported",
    [
      tilesetToImport('staggered-iso'),
      tilesetToImport('square'),
      tilesetToImport('hex-odd-r'),
      tilesetToImport(
        'staggered-iso',
        installedTilesets().filter(({ id }) => id !== 'iso-pixelart')
      )?.id,
    ],
    [null, null, null, 'civ2']
  );

  installTilesets({ civ2: { complete: true, metadata: civ2Metadata } });

  expect(
    "Civ2's pack complete: installed after Civ1's, and the isometric grid supported",
    [
      installedTilesets().map(({ id, grid }) => [id, grid]),
      supportedTopologies(),
      isSupportedTopology('staggered-iso'),
      tilesetToImport('staggered-iso'),
    ],
    [
      [
        ['civ1', 'square'],
        ['civ2', 'staggered-iso'],
        ['civ1-pixelart', 'square'],
        ['hex-pixelart', 'hex-odd-r'],
        ['iso-pixelart', 'staggered-iso'],
      ],
      ['square', 'staggered-iso', 'hex-odd-r'],
      true,
      null,
    ]
  );
  expect(
    "the map follows the world's grid: Civ1's on a square world, Civ2's on an isometric one",
    [mapTileset('square').id, mapTileset('staggered-iso').id],
    ['civ1', 'civ2']
  );
  expect(
    "Civ2's flag is recoloured by the import's own red flag's colours, primary then secondary",
    (mapTileset('staggered-iso').cities.colouring as { keys: string[] }).keys,
    ['#fa0102', '#a00304']
  );

  askMapGrid((grid) => chosen.push(grid));

  await settle();

  expect(
    "New Game asks for the grid, now there's isometric too, and hex",
    shown(),
    {
      title: 'Which map grid?',
      options: ['Square', 'Isometric', 'Hex'],
    }
  );

  choose('staggered-iso');

  await settle();

  expect('and isometric can be chosen', chosen.slice(-1), ['staggered-iso']);

  closeAll();

  const isoSetup = await GameSetupWindow.ask(setupTransport, () => {}, {
      advanced: true,
    }),
    gridSelect = isoSetup
      .element()
      .querySelector('select[name=topologyId]') as HTMLSelectElement | null;

  expect(
    "Game setup has the grid select, square, isometric and hex, once there's isometric",
    gridSelect === null
      ? null
      : Array.from(gridSelect.querySelectorAll('option'), (option) => [
          option.getAttribute('value'),
          option.textContent,
        ]),
    [
      ['square', 'Square'],
      ['staggered-iso', 'Isometric'],
      ['hex-odd-r', 'Hex'],
    ]
  );

  isoSetup.close();
  closeAll();

  // The square pixel art's sheet failed and Civ1's isn't imported (#1161): a game is on a grid that can be drawn.
  const without = (...missing: string[]): void => {
      installTilesets(
        Object.fromEntries(
          ['civ1', 'civ2', ...missing].map((id) => [
            id,
            { complete: false, metadata: null },
          ])
        )
      );
    },
    startedOn = async (
      Setup: typeof GameSetupWindow | typeof GameSetupForm,
      preset: GameSetupPreset
    ): Promise<unknown[]> => {
      requests.length = 0;

      const opened = await Setup.ask(setupTransport, () => {}, preset);

      (opened.element().querySelector('button.start') as HTMLElement).click();
      await settle();
      await settle();
      opened.close();
      closeAll();

      const options = requests.find(
        ([channel]) => channel === 'setOptions'
      )?.[1] as { [key: string]: unknown } | undefined;

      return ['topologyId', 'width', 'height', 'earth'].map(
        (key) => options?.[key] ?? null
      );
    },
    hexNormal = worldSizesFor('hex-odd-r').find(({ key }) => key === 'normal')!,
    hexEarth = earthWorldSizesFor('hex-odd-r').find(
      ({ key }) => key === 'normal'
    )!;

  without('civ1-pixelart', 'iso-pixelart');

  for (const [name, Setup] of [
    ['classic', GameSetupWindow],
    ['new', GameSetupForm],
  ] as const) {
    expect(
      `with art for hex alone, the ${name} interface's setup starts on hex, at hex's sizes, Earth too`,
      [await startedOn(Setup, {}), await startedOn(Setup, { earth: true })],
      [
        ['hex-odd-r', hexNormal.width, hexNormal.height, false],
        ['hex-odd-r', hexEarth.width, hexEarth.height, true],
      ]
    );
  }

  without('civ1-pixelart', 'hex-pixelart');

  expect(
    'with isometric art alone, the setup starts on isometric, and has no Earth to start on',
    (await startedOn(GameSetupWindow, { earth: true })).filter(
      (_, index) => index === 0 || index === 3
    ),
    ['staggered-iso', false]
  );

  requests.length = 0;
  askEarth(setupTransport, () => {});
  await settle();
  await settle();

  expect(
    'and Earth from the menu asks nothing for a map that can’t be drawn, and says why',
    [
      requests.some(([channel]) => channel === 'difficulties'),
      text(latest()).includes('the art for Earth’s map couldn’t be loaded'),
    ],
    [false, true]
  );

  closeAll();

  // A bundled pack that keeps no record of its sprites is installed on its sprites alone.
  registerTileset({
    ...validateDescriptor(civ1Json),
    id: 'no-record',
    grid: 'hex-odd-r',
  });

  expect(
    'a complete pack that keeps no record of its sprites is installed without one',
    installTilesets({ 'no-record': { complete: true, metadata: null } }).map(
      ({ id }) => id
    ),
    ['civ1', 'civ1-pixelart', 'hex-pixelart', 'iso-pixelart', 'no-record']
  );

  installTilesets({});

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL supportedTopologies (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS supportedTopologies (${checks} checks)\n`);
  process.exit(0);
})().catch((error) => {
  process.stderr.write(`FAIL supportedTopologies: ${error.stack ?? error}\n`);
  process.exit(1);
});
