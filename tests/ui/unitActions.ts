// The active unit's actions as buttons (#348): one for each of its own-tile actions, a click asking for what the key
// would (the controller sends it, `tests/ui/activeUnit.ts`), a picture for each as the issue lays out, and the terrain a Clear or Plant action leaves coming from the
// action class rather than the renderer.

// Must stay first: it gives the component a `document`.
import './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import {
  IconLayer,
  unitActionIconLayers,
} from '@civ-clone/ui-assets/lib/unitActionIcon';
import { Tile, Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import ClearForest from '@civ-clone/base-unit-action-clear-forest/ClearForest';
import ClearJungle from '@civ-clone/base-unit-action-clear-jungle/ClearJungle';
import ClearSwamp from '@civ-clone/base-unit-action-clear-swamp/ClearSwamp';
import Move from '@civ-clone/base-unit-action-move/Move';
import PlantForest from '@civ-clone/base-unit-action-plant-forest/PlantForest';
import UnitActions from '@civ-clone/ui-interface-classic/components/UnitActions';
import { setSprites } from '@civ-clone/ui-assets/lib/getPreloadedImage';
import actionResult from '@civ-clone/ui-worker-client/AdditionalData/actionResult';
import distantActions from '@civ-clone/ui-client/lib/distantActions';
import {
  directionKeys,
  keyToActions,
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
setSprites(new Map());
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
