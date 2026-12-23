// The active unit's actions as buttons (#348): one for each of its own-tile actions, a click asking for what the key
// would (the controller sends it, `tests/ui/activeUnit.ts`), a picture for each as the issue lays out, and the terrain a Clear or Plant action leaves coming from the
// action class rather than the renderer.

// Must stay first: it gives the component a `document`.
import './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import {
  IconLayer,
  drawPixelMark,
  drawUnitActionIcon,
  iconPictureSize,
  orderMarks,
  unitActionIconLayers,
  unitActionIcons,
} from '@civ-clone/ui-assets/lib/unitActionIcon';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { Tile, Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import ClearForest from '@civ-clone/base-unit-action-clear-forest/ClearForest';
import ClearJungle from '@civ-clone/base-unit-action-clear-jungle/ClearJungle';
import ClearSwamp from '@civ-clone/base-unit-action-clear-swamp/ClearSwamp';
import Move from '@civ-clone/base-unit-action-move/Move';
import PlantForest from '@civ-clone/base-unit-action-plant-forest/PlantForest';
import UnitActions from '@civ-clone/ui-interface-classic/components/UnitActions';
import {
  loadedSprites,
  setSprites,
} from '@civ-clone/ui-assets/lib/getPreloadedImage';
import {
  provideInterfaceArt,
  useDrawnSprites,
} from '@civ-clone/ui-assets/lib/interfaceArt';
import {
  installTilesets,
  installedTilesets,
} from '@civ-clone/ui-assets/lib/tilesets';
import actionResult from '@civ-clone/ui-worker-client/AdditionalData/actionResult';
import distantActions from '@civ-clone/ui-client/lib/distantActions';
import {
  directionKeys,
  keyToActions,
  unitActionKeys,
} from '@civ-clone/ui-client/lib/unitActionKeys';
import currentTileset from '@civ-clone/ui-assets/lib/tilesets';
import topologyFor, {
  topologyName,
} from '@civ-clone/ui-client/lib/topologyFor';

const failures: string[] = [];
let checks = 0;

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

const tile = { id: 'Tile-1', x: 1, y: 1 } as unknown as Tile,
  action = (_: string, result?: string): UnitAction =>
    ({ _, __: [], id: `${_}-1`, from: tile, to: tile, result } as UnitAction),
  unitOf = (_: string, actions: UnitAction[], busy?: string): Unit =>
    ({
      _,
      __: [],
      id: `${_}-1`,
      actions,
      actionsForNeighbours: {},
      busy: busy ? { _: busy } : null,
      improvements: [],
      player: { civilization: { _: 'Roman' } },
      tile,
    } as unknown as Unit),
  names = (layers: IconLayer[]) =>
    layers.map((layer) => (layer.type === 'image' ? layer.path : layer.type)),
  layersFor = (
    name: string,
    unit = unitOf('Settlers', []),
    onTile: Tile | null = null,
    result?: string
  ) => unitActionIconLayers(action(name, result), unit, onTile, 'S');

// The pictures.
expect(
  'Fortify shows the unit fortified, and marked',
  layersFor('Fortify').map(
    (layer) => layer.type === 'unit' && [layer.fortified, layer.status]
  ),
  [[true, 'S']]
);
expect(
  'SetHomeCity is a marked city, so it is not mistaken for NoOrders or FoundCity',
  [layersFor('SetHomeCity'), layersFor('NoOrders'), layersFor('FoundCity')].map(
    (layers) => layers.map((layer) => [layer.type, (layer as any).text ?? null])
  ),
  [[['city', 'S']], [['unit', null]], [['city', null]]]
);
expect('FoundCity shows an empty city', layersFor('FoundCity'), [
  { type: 'city', text: null, colours: null, civilization: 'Roman' },
]);
expect(
  'JoinCity shows the city one larger',
  layersFor('JoinCity', unitOf('Settlers', []), {
    city: { growth: { size: 4 } },
    units: [],
  } as unknown as Tile),
  [{ type: 'city', text: '5', colours: null, civilization: 'Roman' }]
);
expect(
  'ClearJungle shows the terrain the engine said it leaves',
  names(layersFor('ClearJungle', unitOf('Workers', []), null, 'Grassland')),
  ['terrain/land', 'terrain/grassland']
);
expect(
  'a Clear action with no result from the engine falls back to the unit',
  names(layersFor('ClearSwamp')),
  ['unit']
);
expect(
  'PlantForest shows what the engine said',
  names(layersFor('PlantForest', unitOf('Workers', []), null, 'Forest')),
  ['terrain/land', 'terrain/forest']
);
expect(
  'BuildMine shows a mine on a neutral square',
  names(layersFor('BuildMine')),
  ['terrain/land', 'terrain/grassland', 'improvements/mine']
);
expect(
  'BuildIrrigation draws the irrigation beneath the terrain',
  names(layersFor('BuildIrrigation')),
  ['terrain/land', 'improvements/irrigation', 'terrain/grassland']
);

const civ1 = currentTileset();

expect(
  'BuildIrrigation draws the irrigation over the terrain when the tileset says so, as the map does',
  names(
    unitActionIconLayers(
      action('BuildIrrigation'),
      unitOf('Settlers', []),
      null,
      'S',
      {
        ...civ1,
        families: {
          ...civ1.families,
          irrigation: { ...civ1.families.irrigation, overTerrain: true },
        },
      }
    )
  ),
  ['terrain/land', 'terrain/grassland', 'improvements/irrigation']
);
expect('BuildRoad shows a road', names(layersFor('BuildRoad')).slice(2), [
  'improvements/road_w',
  'improvements/road_e',
]);
expect(
  'BuildRailroad shows a railroad',
  names(layersFor('BuildRailroad')).slice(2),
  ['improvements/railroad_w', 'improvements/railroad_e']
);
expect(
  'EstablishTradeRoute shows trade',
  names(layersFor('EstablishTradeRoute')),
  ['city/trade']
);
expect(
  'Unload shows the units aboard as a stack',
  names(
    layersFor('Unload', unitOf('Trireme', []), {
      city: null,
      units: [
        unitOf('Trireme', []),
        unitOf('Legion', [], 'Stowed'),
        unitOf('Settlers', [], 'Stowed'),
      ],
    } as unknown as Tile)
  ),
  ['unit', 'unit']
);
expect(
  'anything else is the unit with the status over it',
  layersFor('Sleep').map((layer) => layer.type === 'unit' && layer.status),
  ['S']
);

// Heal (base-unit-action-heal): the unit, with no mark of its own, and a cross drawn in code over it.
expect(
  'HealUnit shows the unit with a cross over it',
  layersFor('HealUnit').map((layer) =>
    layer.type === 'unit'
      ? [layer.type, layer.status]
      : layer.type === 'mark'
      ? [layer.type, layer.mark]
      : layer.type
  ),
  [
    ['unit', ''],
    ['mark', 'heal'],
  ]
);

// Its cross, drawn pixel by pixel on the picture's own grid: a 16 px picture's smaller, a 32 px one's larger, each in
//  the picture's bottom right-hand corner, a pixel in from its edges.
{
  const crossAt = (pictureSize: number) => {
    const filled: number[][] = [],
      context = {
        set fillStyle(_: string) {},
        fillRect: (x: number, y: number, width: number) =>
          filled.push([x, y, width]),
      } as unknown as CanvasRenderingContext2D;

    drawPixelMark(context, 'heal', pictureSize);

    return [
      filled.length,
      Math.min(...filled.map(([x]) => x)),
      Math.max(...filled.map(([x, , width]) => x! + width!)),
      Math.max(...filled.map(([, y, width]) => y! + width!)),
    ];
  };

  expect(
    'the cross: 21 pixels on 16, 85 on 32, each a pixel in from the bottom right',
    [crossAt(16), crossAt(32), crossAt(64)],
    [
      [21, 10, 15, 15],
      [85, 20, 31, 31],
      [85, 40, 62, 62],
    ]
  );
}

// The whole picture, through `drawUnitActionIcon` (#2068): the cross's pixels over the unit, 21 on a 16 px picture and
//  85 on a 32 px one; or, while the screens draw their icons as the 3D map does, its drawing, once, over the picture's
//  bottom right half, smoothed, and none of its pixels.
{
  // Civ1's art, whose pictures are 16 px, and the pixel art, whose are 32: the interface's set and a hosted one, each
  //  installed unless said not to be. Left installed for the rest of the suite (nothing puts the module back to none),
  //  where, with no art preferred, Civ1's, listed first, is still the interface's.
  installTilesets({});

  const paint = (art: string, drawn: boolean) => {
    const calls: unknown[][] = [],
      context = new Proxy({} as { [key: string]: unknown }, {
        get: (target, key: string) =>
          key in target
            ? target[key]
            : (...args: unknown[]) => void calls.push([key, ...args]),
        set: (target, key: string, value) => {
          target[key] = value;

          if (key === 'imageSmoothingEnabled') {
            calls.push(['smoothing', value]);
          }

          return true;
        },
      }),
      canvas = {
        clientWidth: 0,
        width: 0,
        height: 0,
        getContext: () => context,
      } as unknown as HTMLCanvasElement,
      picture = { width: 256, height: 256 } as unknown as CanvasImageSource;

    const spritesBefore = loadedSprites();

    provideInterfaceArt(() => [art]);
    useDrawnSprites(
      drawn ? new Map([['order/heal', 'drawn:order/heal']]) : null
    );
    setSprites(drawn ? new Map([['drawn:order/heal', picture]]) : new Map());

    try {
      drawUnitActionIcon(canvas, [{ type: 'mark', mark: 'heal' }]);
    } finally {
      provideInterfaceArt(() => []);
      useDrawnSprites(null);
      setSprites(spritesBefore);
    }

    const pictureSize = iconPictureSize(
      installedTilesets().find(({ id }) => id === art)
    );

    return [
      pictureSize,
      calls.filter(([call]) => call === 'fillRect').length,
      calls
        .filter(([call]) => call === 'drawImage')
        .map(([, image, ...at]) => [image === picture, ...at]),
      calls.some(
        ([call], index) =>
          call === 'drawImage' &&
          (calls[index - 1]?.[0] !== 'smoothing' ||
            calls[index - 1]?.[1] !== true)
      ),
    ];
  };

  expect(
    'the cross on a 16 px picture and a 32 px one by its pixels, and as the 3D map draws it, once over the bottom right',
    [
      paint('civ1', false),
      paint('civ1-pixelart', false),
      paint('civ1-pixelart', true),
    ],
    [
      [16, 21, [], false],
      [32, 85, [], false],
      [32, 0, [[true, 16, 16, 16, 16]], false],
    ]
  );
}

// A UI package's own mark (`orderMarks`, a Promote chevron say): registered, its pixels are drawn as the cross's are,
//  and on an order's picture through its layer; gone with its scope; one not registered draws nothing; one without
//  its pixels, or misnamed, is refused.
{
  const fills = (mark: string, pictureSize: number) => {
      const filled: unknown[] = [],
        context = {
          fillStyle: '',
          fillRect: (x: number, y: number) =>
            filled.push([context.fillStyle, x, y]),
        } as unknown as CanvasRenderingContext2D;

      drawPixelMark(context, mark, pictureSize);

      return filled;
    },
    scope = new GameScope();

  scope.register(orderMarks, 'promote', {
    colours: { Y: '#ffd000' },
    small: ['Y.', '.Y'],
    large: ['YY'],
  });
  scope.register(unitActionIcons, 'PromoteUnit', ({ unit }) => [
    { type: 'unit', unit, fortified: false, status: '' },
    { type: 'mark', mark: 'promote' },
  ]);

  const registered = [
      fills('promote', 16),
      fills('promote', 32),
      layersFor('PromoteUnit').map((layer) => layer.type),
    ],
    refusals = [
      () =>
        orderMarks.register('no pixels', {
          colours: {},
          small: [],
          large: [],
        } as any),
      () =>
        orderMarks.register('fixtureNoPixels', {
          colours: {},
          small: [],
          large: ['K'],
        }),
      () =>
        orderMarks.register('fixtureTooLarge', {
          colours: { K: '#000' },
          small: ['KKKKKKKKK'],
          large: ['K'],
        }),
      () =>
        orderMarks.register('fixtureEmptyRow', {
          colours: { K: '#000' },
          small: ['K', ''],
          large: ['K'],
        }),
      () =>
        orderMarks.register('fixtureBadColours', {
          colours: { KK: '#000' },
          small: ['K'],
          large: ['K'],
        }),
      () =>
        orderMarks.register('fixtureBadDrawing', {
          colours: { K: '#000' },
          small: ['K'],
          large: ['K'],
          drawn: { version: 'v 1', draw: () => {} },
        }),
    ].map((register) => {
      try {
        register();

        return null;
      } catch (error) {
        return (error as Error).message;
      }
    });

  scope.dispose();

  expect(
    'a registered mark is drawn by its pixels, and on its order’s picture; gone with its scope, it draws nothing; a broken one is refused',
    [
      registered,
      fills('promote', 16),
      layersFor('PromoteUnit').map((layer) => layer.type),
      refusals,
    ],
    [
      [
        [
          ['#ffd000', 13, 13],
          ['#ffd000', 14, 14],
        ],
        [
          ['#ffd000', 29, 30],
          ['#ffd000', 30, 30],
        ],
        ['unit', 'mark'],
      ],
      [],
      ['unit'],
      [
        "no pixels isn't a word an order mark can be named.",
        'fixtureNoPixels must have its small pixels, at most 8 by 8, and its large, at most 16 by 16, a row a string.',
        'fixtureTooLarge must have its small pixels, at most 8 by 8, and its large, at most 16 by 16, a row a string.',
        'fixtureEmptyRow must have its small pixels, at most 8 by 8, and its large, at most 16 by 16, a row a string.',
        "fixtureBadColours's colours must be a colour for each pixel's character.",
        "fixtureBadDrawing's drawing must have a draw function and a version of letters, digits, dots, dashes or underscores.",
      ],
    ]
  );
}

// A mark registered after its order's button is drawn draws the button again, and one asked for that isn't registered
//  is said once.
{
  const scope = new GameScope(),
    warned: unknown[] = [],
    warn = console.warn,
    drawnWith: string[][] = [],
    promoting = unitOf('Musketman', [action('PromoteUnit')]),
    card = new UnitActions(
      document.createElement('div'),
      () => {},
      (_canvas, layers) =>
        drawnWith.push(
          layers.map((layer) =>
            layer.type === 'mark' ? `mark:${layer.mark}` : layer.type
          )
        )
    );

  console.warn = (...args: unknown[]) => void warned.push(args[0]);

  try {
    scope.register(unitActionIcons, 'PromoteUnit', ({ unit }) => [
      { type: 'unit', unit, fortified: false, status: '' },
      { type: 'mark', mark: 'rank' },
    ]);
    card.build(promoting, null);
    drawPixelMark(
      { fillRect: () => {} } as unknown as CanvasRenderingContext2D,
      'rank',
      16
    );
    drawPixelMark(
      { fillRect: () => {} } as unknown as CanvasRenderingContext2D,
      'rank',
      16
    );
    card.build(promoting, null);

    const before = drawnWith.length;

    scope.register(orderMarks, 'rank', {
      colours: { Y: '#ffd000' },
      small: ['Y'],
      large: ['Y'],
    });
    card.build(promoting, null);

    expect(
      'a mark registered after its button is drawn draws it again; one not registered is said once',
      [before, drawnWith.length, warned],
      [1, 2, ['No order mark is registered as rank.']]
    );
  } finally {
    console.warn = warn;
    scope.dispose();
  }
}

// Road to and Railroad to show the improvement they build, as Build road and Build railroad do (#195).
expect(
  'Road to and Railroad to show their improvement',
  [layersFor('RoadTo'), layersFor('RailroadTo')].map(names),
  [layersFor('BuildRoad'), layersFor('BuildRailroad')].map(names)
);

// A distant square offers Go to, and the route orders the engine says the unit may be given (#195).
const far = { id: 'Tile-2', x: 5, y: 5 } as unknown as Tile;

expect(
  'a distant square offers Go to alone when the engine names no route orders',
  distantActions(unitOf('Warrior', []), far).map(({ _ }) => _),
  ['GoTo']
);
expect(
  'and the route orders it names',
  distantActions(
    { ...unitOf('Settlers', []), routeOrders: ['RoadTo', 'RailroadTo'] },
    far
  ).map(({ _, to }) => [_, to.id]),
  [
    ['GoTo', 'Tile-2'],
    ['RoadTo', 'Tile-2'],
    ['RailroadTo', 'Tile-2'],
  ]
);

// The keys: every action the issue names that has a key still has one.
expect(
  'the keys cover the standing orders',
  ['Explore', 'Automate', 'Sleep', 'Fortify', 'NoOrders'].every((name) =>
    Object.values(keyToActions()).some((actions) => actions.includes(name))
  ),
  true
);
expect('H heals, as Civilization IV and V have it', keyToActions()['H'], [
  'HealUnit',
]);
{
  // A Religion game's order under H (ui-religion's) comes after it: built-in keys are tried first.
  const unregister = unitActionKeys.register('BuildHolySite', { key: 'H' });

  try {
    expect("and before a plugin's order under H", keyToActions()['H'], [
      'HealUnit',
      'BuildHolySite',
    ]);
  } finally {
    unregister();
  }
}

// The component.
const sent: any[] = [],
  container = document.createElement('div'),
  buttons = new UnitActions(
    container,
    (unitId: string, unitAction: string) => sent.push([unitId, unitAction]),
    () => {}
  ),
  settlers = unitOf('Settlers', [
    action('FoundCity'),
    action('BuildRoad'),
    action('Fortify'),
    action('SetHomeCity'),
  ]);

buttons.build(settlers, null);

expect(
  'a button for each action',
  Array.from(container.querySelectorAll('button')).map((button) =>
    button.className.replace(/\bbtn-\S+ |unit-action /g, '')
  ),
  ['FoundCity', 'BuildRoad', 'Fortify', 'SetHomeCity']
);
expect(
  'the tooltip has the hotkey, h for Set home city (#662)',
  Array.from(container.querySelectorAll('button')).map(
    (button) => /\((.)\)$/.exec(button.title)?.[1]
  ),
  ['b', 'r', 'f', 'h']
);

(container.querySelectorAll('button')[1] as HTMLElement).click();

expect('a click asks for its action, for its unit', sent, [
  ['Settlers-1', 'BuildRoad'],
]);

const before = container.firstElementChild;

buttons.build(settlers, null);

expect(
  'nothing changing leaves the buttons alone',
  container.firstElementChild,
  before
);

// Their pictures are drawn from the sprites: drawn again once a game's plugins' art loads (#1926).
setSprites(loadedSprites());
buttons.build(settlers, null);

expect(
  'new sprites draw the buttons again',
  container.firstElementChild !== before &&
    container.firstElementChild !== null,
  true
);

const moved = unitOf('Settlers', [
  { ...action('FoundCity'), to: { id: 'Tile-2' } as Tile },
  { ...action('BuildRoad'), to: { id: 'Tile-2' } as Tile },
  { ...action('Fortify'), to: { id: 'Tile-2' } as Tile },
]);

sent.length = 0;
buttons.build(moved, null);
(container.querySelectorAll('button')[1] as HTMLElement).click();

// The controller sends the action the unit has now, aimed at its new tile.
expect(
  'a unit that moved has its buttons drawn again',
  `${container.firstElementChild !== before} ${JSON.stringify(sent)}`,
  `true ${JSON.stringify([['Settlers-1', 'BuildRoad']])}`
);

buttons.build(null, null);

expect('no active unit, no buttons', container.children.length, 0);

buttons.build(unitOf('Settlers', []), null);

expect(
  'a unit whose actions have not arrived has no buttons',
  container.children.length,
  0
);

// The keys that move a unit, from the world's topology (#88).
const square = topologyFor({ width: 10, height: 8 });

expect(
  'on a square grid the arrows and Home, PageUp, End and PageDown move a unit each of the eight ways',
  directionKeys(square),
  {
    ArrowUp: 'n',
    PageUp: 'ne',
    ArrowRight: 'e',
    PageDown: 'se',
    ArrowDown: 's',
    End: 'sw',
    ArrowLeft: 'w',
    Home: 'nw',
  }
);
expect(
  'a square grid has a key for each of its directions, and no other',
  Object.values(directionKeys(square)).sort(),
  [...square.directions()].sort()
);
expect(
  'a grid without a direction has no key for it, so the key does nothing',
  directionKeys(
    Object.assign(Object.create(square), {
      directions: () => ['n', 'e', 's', 'w'],
    })
  ),
  { ArrowUp: 'n', ArrowRight: 'e', ArrowDown: 's', ArrowLeft: 'w' }
);

const iso = topologyFor({ topologyId: 'staggered-iso', width: 10, height: 8 });

expect(
  'an isometric grid is named for the key tables',
  topologyName(iso),
  'staggered-iso'
);
expect(
  'on an isometric grid the keys are the same screen-relative ones: 8 moves n (a corner) and 9 moves ne (an edge)',
  directionKeys(iso),
  directionKeys(square)
);
expect(
  'an isometric grid has a key for each of its directions, and no other',
  Object.values(directionKeys(iso)).sort(),
  [...iso.directions()].sort()
);
expect(
  'ArrowUp moves a corner (two rows up) and PageUp an edge (one row up) on an isometric grid',
  [
    iso.neighbour(4, 4, directionKeys(iso).ArrowUp!),
    iso.neighbour(4, 4, directionKeys(iso).PageUp!),
    iso.edgeDirections().includes(directionKeys(iso).ArrowUp!),
    iso.edgeDirections().includes(directionKeys(iso).PageUp!),
  ],
  [[4, 2], [4, 3], false, true]
);
expect(
  'on an odd row of an isometric grid PageUp and PageDown move along the staggered edges',
  [
    iso.neighbour(4, 3, directionKeys(iso).PageUp!),
    iso.neighbour(4, 3, directionKeys(iso).PageDown!),
  ],
  [
    [5, 2],
    [5, 4],
  ]
);

// Pointy-topped hexes have six neighbours and none straight up or down (#94).
const hex = topologyFor({ topologyId: 'hex-odd-r', width: 10, height: 8 });

expect(
  'a hexagonal grid is named for the key tables',
  topologyName(hex),
  'hex-odd-r'
);
expect(
  'on a hexagonal grid Home, PageUp, the left and right arrows, End and PageDown (numpad 7 9 4 6 1 3) move a unit each of the six ways',
  directionKeys(hex),
  {
    PageUp: 'ne',
    ArrowRight: 'e',
    PageDown: 'se',
    End: 'sw',
    ArrowLeft: 'w',
    Home: 'nw',
  }
);
expect(
  'on a hexagonal grid the up and down arrows (numpad 8 and 2) move nothing',
  ['ArrowUp', 'ArrowDown'].filter((key) => key in directionKeys(hex)),
  []
);
expect(
  'a hexagonal grid has a key for each of its directions, and no other',
  Object.values(directionKeys(hex)).sort(),
  [...hex.directions()].sort()
);
expect(
  'on an even and an odd row of a hexagonal grid, PageUp and End move up right and down left',
  [
    hex.neighbour(4, 4, directionKeys(hex).PageUp!),
    hex.neighbour(4, 4, directionKeys(hex).End!),
    hex.neighbour(4, 3, directionKeys(hex).PageUp!),
    hex.neighbour(4, 3, directionKeys(hex).End!),
  ],
  [
    [4, 3],
    [3, 5],
    [5, 2],
    [4, 4],
  ]
);

// The engine side.
expect(
  'the engine says what each action leaves behind',
  [ClearForest, ClearJungle, ClearSwamp, PlantForest].map((Action) =>
    actionResult().data({ constructor: Action })
  ),
  ['Plains', 'Grassland', 'Grassland', 'Forest']
);
expect(
  'an action that changes no terrain says nothing',
  actionResult().data({ constructor: Move }),
  null
);

if (failures.length) {
  process.stderr.write(
    `FAIL unitActions\n${failures
      .map((failure) => `  ${failure}`)
      .join('\n')}\n`
  );
  process.exit(1);
}

console.log(`PASS unitActions (${checks} checks)`);
