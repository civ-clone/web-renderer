// The map's upkeep, out of `Renderer.ts` (#344): a tile a patch changed is drawn only once the world has it
//  (`releaseTiles`), whether by the next render or the blink tick, each compositing the map and redrawing the minimap;
//  the yields start hidden and `t`/`y` toggle the layers and composite the map; `c` centres; the minimap marker reads
//  the active unit live; a tick with no blink and no tile draws nothing, nor does a resize that changes no size; and
//  `dispose` stops the tick and the resize handler. The canvas also follows its parent when that changes size alone,
//  as when the top bar above it fills in (#697).

// Must stay first: it gives the map a `document`.
import './lib/dom';
import './lib/interfaces';
import './lib/classicInterface';
import './lib/grids';
import './lib/artPacks';

import { Tile, Unit, World as WorldData } from '@civ-clone/ui-protocol/types';
import CityBanners from '@civ-clone/ui-interface-modern/components/CityBanners';
import MapView2D from '@civ-clone/ui-game/MapView2D';
import { Map as MapLayer } from '@civ-clone/ui-map/components/Map';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import mapLayers from '@civ-clone/ui-map/lib/mapLayers';
import Units from '@civ-clone/ui-map/components/Map/Units';
import TileMarks from '@civ-clone/ui-map/components/Map/TileMarks';
import {
  GAME_LANDMARKS,
  LandmarkModel,
  landmarkModels,
} from '@civ-clone/ui-client/lib/landmarks';
import {
  landmarkNamesShown,
  toggleLandmarkNames,
} from '@civ-clone/ui-client/lib/landmarkNames';
import LandmarkNames from '@civ-clone/ui-map/components/Map/LandmarkNames';
import { tileMarks } from '@civ-clone/ui-client/lib/tileMarks';
import {
  tileIconsShown,
  toggleTileIcons,
} from '@civ-clone/ui-client/lib/tileIcons';
import Cities from '@civ-clone/ui-map/components/Map/Cities';
import { playerCityOpener } from '@civ-clone/ui-client/lib/cityOpeners';
import Transport from '@civ-clone/ui-client/Transport';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import {
  chooseMapTileset,
  hostedSheet,
  installTilesets,
  registerTileset,
} from '@civ-clone/ui-assets/lib/tilesets';
import { pixelArtTileset } from '@civ-clone/ui-tileset-pixelart';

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
    process.stderr.write('FAIL mapView: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

// linkedom's canvas has no context: one that records the minimap's marker and ignores the rest.
const minimapFills: number[][] = [],
  context = (canvas: HTMLCanvasElement): CanvasRenderingContext2D =>
    new Proxy({} as { [key: string]: any }, {
      get: (target, name: string) =>
        name in target
          ? target[name]
          : name === 'measureText'
          ? (text: string) => ({ width: String(text).length * 10 })
          : name === 'getImageData'
          ? () => ({ data: new Uint8ClampedArray(4) })
          : name === 'fillRect' && canvas.id === 'minimap'
          ? (...args: number[]) => minimapFills.push(args)
          : () => {},
      set: (target, name: string, value) => {
        target[name] = value;

        return true;
      },
    }) as unknown as CanvasRenderingContext2D;

(globalThis as any).HTMLCanvasElement.prototype.getContext = function (
  this: HTMLCanvasElement
) {
  return context(this);
};

// The blink tick, run by hand.
const ticks: Array<() => void> = [],
  cleared: number[] = [];

Object.assign(window, {
  setInterval: (handler: () => void) => ticks.push(handler),
  clearInterval: (reference: number) => cleared.push(reference),
});

const tick = () => ticks.forEach((handler) => handler());

const width = 8,
  height = 8,
  tiles: Tile[] = [];

for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    tiles.push({
      id: `Tile-${x}-${y}`,
      x,
      y,
      city: null,
      goodyHut: null,
      improvements: [],
      isCoast: false,
      isLand: true,
      isWater: false,
      terrain: { _: 'Unknown', features: [] },
      units: [],
      workedBy: null,
      yields: [],
    } as unknown as Tile);
  }
}

document.body.insertAdjacentHTML(
  'beforeend',
  '<div id="map"><canvas></canvas></div><canvas id="minimap"></canvas>'
);

// The DOM here has no `ResizeObserver`: this one records what it watches, so the test can say when it changed size.
const observed: Array<{ callback: () => void; targets: Element[] }> = [];

(globalThis as any).ResizeObserver = class {
  #entry: { callback: () => void; targets: Element[] };

  constructor(callback: () => void) {
    this.#entry = { callback, targets: [] };
    observed.push(this.#entry);
  }

  observe(target: Element): void {
    this.#entry.targets.push(target);
  }

  disconnect(): void {
    this.#entry.targets = [];
  }
};

const mapPortal = document.querySelector('#map canvas') as HTMLCanvasElement,
  minimapCanvas = document.getElementById('minimap') as HTMLCanvasElement,
  activated: string[] = [];

// A section floating over the map, in the sidebar that scrolls it (#697). The DOM here has no layout, so each says
//  where it is: nowhere, until the test places it.
type Box = { left: number; top: number; right: number; bottom: number };

const boxes = new Map<Element, Box>(),
  place = (element: Element, box: Box | null): void => {
    if (box === null) {
      boxes.delete(element);

      return;
    }

    boxes.set(element, box);
  },
  sidebar = document.createElement('div'),
  section = document.createElement('section');

sidebar.append(section);
document.body.append(sidebar);

[mapPortal, sidebar, section].forEach((element) => {
  (element as any).getBoundingClientRect = () => {
    const { left, top, right, bottom } = boxes.get(element) ?? {
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
    };

    return {
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
    };
  };
});

// What's listening on the map's canvas, which is the page's own and outlives a view (#1202).
const listening: Set<EventListenerOrEventListenerObject> = new Set(),
  addListener = mapPortal.addEventListener,
  removeListener = mapPortal.removeEventListener;
let listened = 0;

mapPortal.addEventListener = function (
  this: HTMLCanvasElement,
  ...args: Parameters<typeof addListener>
): void {
  listened++;
  listening.add(args[1]);
  addListener.apply(this, args);
} as typeof addListener;
mapPortal.removeEventListener = function (
  this: HTMLCanvasElement,
  ...args: Parameters<typeof removeListener>
): void {
  listening.delete(args[1]);
  removeListener.apply(this, args);
} as typeof removeListener;

let activeUnit: Unit | null = null,
  activeUnitReads = 0,
  // The player's choice of how the unit awaiting orders is marked (#753): the theme's, until a test chooses.
  unitMarker = 'theme';

const mapView = new MapView2D({
  activateUnit: (unit, order) =>
    activated.push(order === undefined ? unit.id : `${unit.id} ${order}`),
  cityOpener: playerCityOpener(),
  coveredBy: [section],
  activeUnit: () => {
    activeUnitReads++;

    return activeUnit;
  },
  mapPortal,
  minimapCanvas,
  options: {
    get: (key: string, defaultValue?: any) =>
      key === 'unitMarker' ? unitMarker : defaultValue,
  },
  playerId: 'Player-1',
  transport: {
    send: () => {},
    receive: () => () => {},
  } as unknown as Transport,
  world: { id: 'PlayerWorld-1', width, height, tiles } as unknown as WorldData,
});

const { portal } = mapView,
  built: string[][] = [],
  build = portal.build.bind(portal);

portal.build = (updated: Tile[]): void => {
  built.push(updated.map(({ x, y }) => `${x},${y}`));

  build(updated);
};

const builtTiles = () => built.flat();

// How often the map is composited and the minimap redrawn, since the last `counted()`.
const counts = { renders: 0, minimapUpdates: 0 },
  render = portal.render.bind(portal),
  updateMinimap = mapView.minimap.update.bind(mapView.minimap);

portal.render = (): void => {
  counts.renders++;

  render();
};
mapView.minimap.update = (): void => {
  counts.minimapUpdates++;

  updateMinimap();
};

const counted = (): [number, number] => {
  const taken: [number, number] = [counts.renders, counts.minimapUpdates];

  counts.renders = 0;
  counts.minimapUpdates = 0;

  return taken;
};

// The queue.

mapView.queueTile(tiles[9]);
mapView.queueTile(tiles[9]);
mapView.queueTile(tiles[10]);

expect('a queued tile waits for the world', mapView.tilesPending(), 0);

mapView.flush();

expect('a render before the release builds nothing', builtTiles(), []);

tick();

expect('nor does the tick', builtTiles(), []);

mapView.releaseTiles();

expect(
  'once released, each square once however often it was queued',
  mapView.tilesPending(),
  2
);

counted();
mapView.flush();

expect('the next render builds them', builtTiles(), ['1,1', '2,1']);
expect(
  'and composites the map and redraws the minimap, once each',
  counted(),
  [1, 1]
);
expect('and takes them', mapView.tilesPending(), 0);

built.length = 0;
mapView.flush();

expect('a render with nothing released builds nothing', builtTiles(), []);

mapView.queueTile(tiles[20]);
tick();

expect('the tick leaves a tile that is not released', builtTiles(), []);

counted();
mapView.releaseTiles();
tick();

expect('the tick builds a released tile', builtTiles(), ['4,2']);
expect('and draws it, with the minimap', counted(), [1, 1]);
expect('and takes it', mapView.tilesPending(), 0);

expect('the queue is empty after the release', mapView.takeTiles(), []);

// The layers.

expect('the yields start hidden', mapView.yieldsLayer.isVisible(), false);

// Hidden, a changed tile isn't drawn on their layer; shown, what was missed is, once (#1236).
{
  const layer = mapView.yieldsLayer,
    renderLayer = layer.render,
    drawTile = (layer as any).drawTile;
  let renders = 0,
    tiles = 0;

  layer.render = function (...args) {
    renders++;

    return renderLayer.apply(this, args);
  };
  (layer as any).drawTile = function (...args: any[]) {
    tiles++;

    return drawTile.apply(this, args);
  };

  layer.update([mapView.world.get(4, 2)]);

  expect(
    'a change while they are hidden draws nothing',
    [renders, tiles],
    [0, 0]
  );

  // Nor does a scroll, or a new size.
  const before = [layer.canvas().width, layer.canvas().height];

  layer.setViewport(16, 0, before[0]!, before[1]!);
  layer.setViewport(16, 0, before[0]! + 16, before[1]!);

  expect('nor does a scroll or a new size', tiles, 0);

  layer.setViewport(0, 0, before[0]!, before[1]!);
  renders = 0;

  mapView.toggleYields();

  expect('showing them draws what was missed', [renders, tiles > 0], [1, true]);

  mapView.toggleYields();
  mapView.toggleYields();

  expect('and shown again with nothing missed, draws nothing', renders, 1);

  tiles = 0;
  layer.update([mapView.world.get(4, 2)]);

  expect('a change while they are shown is drawn at once', tiles > 0, true);

  mapView.toggleYields();
  delete (layer as any).render;
  delete (layer as any).drawTile;
}

counted();
mapView.toggleYields();

expect(
  'y shows the yields, and composites the map',
  [mapView.yieldsLayer.isVisible(), counted()[0]],
  [true, 1]
);

mapView.toggleYields();

expect('y hides them again', mapView.yieldsLayer.isVisible(), false);

counted();
mapView.toggleUnits();

expect('t composites the map', counted()[0], 1);

expect(
  't hides the units, cities and city names',
  [
    mapView.unitsLayer.isVisible(),
    mapView.citiesLayer.isVisible(),
    mapView.cityNamesLayer.isVisible(),
  ],
  [false, false, false]
);

mapView.toggleUnits();

expect(
  't shows them again',
  [
    mapView.unitsLayer.isVisible(),
    mapView.citiesLayer.isVisible(),
    mapView.cityNamesLayer.isVisible(),
  ],
  [true, true, true]
);

expect(
  'the layers are the portal’s',
  [
    mapView.activeUnitLayer,
    mapView.citiesLayer,
    mapView.cityNamesLayer,
    mapView.overviewLayer,
    mapView.unitsLayer,
    mapView.yieldsLayer,
  ].every((layer) => portal.getLayers(layer.constructor as any)[0] === layer),
  true
);

expect('the world is the portal’s', portal.world() === mapView.world, true);

// Centring, and the minimap following.

const readsBeforeCentre = activeUnitReads;

mapView.centre(tiles[27]);

expect('c centres the map on the tile', portal.center(), { x: 3, y: 3 });
expect(
  'and the minimap is redrawn, reading the active unit',
  activeUnitReads > readsBeforeCentre,
  true
);

// The marker is read live: a unit made active after the map was built is the one marked.
activeUnit = { id: 'Unit-1', tile: tiles[45] } as unknown as Unit;
mapView.activeUnitLayer.setVisible(true);
minimapFills.length = 0;
mapView.minimap.update();

const size = mapView.overviewLayer.canvas().width / width;

expect(
  'the minimap marks the unit active now',
  minimapFills.some(([x, y]) => x === 5 * size && y === 5 * size),
  true
);

mapView.activeUnitLayer.setVisible(false);
minimapFills.length = 0;
mapView.minimap.update();

expect(
  'and not in the blink’s off phase',
  minimapFills.some(([x, y]) => x === 5 * size && y === 5 * size),
  false
);

// The portal's events.

const readsBeforeFocus = activeUnitReads;

portal.setCenter(1, 1);

expect(
  'a change of focus redraws the minimap',
  activeUnitReads > readsBeforeFocus,
  true
);

portal.emit('activate-unit', { id: 'Unit-2' } as unknown as Unit);
portal.emit('activate-unit', { id: 'Unit-3' } as unknown as Unit, 'Fortify');

expect(
  "a unit picked on the map is handed on, with a notice's order for it",
  activated,
  ['Unit-2', 'Unit-3 Fortify']
);

// What the game asks of the map (`MapRenderer`, docs/3d-renderer.md §2.1), done to the portal and the layers as the game
//  did itself before. Each call is recorded in place of what it does, which `tests/ui/activeUnit.ts` and the suites of
//  the portal check.
{
  const asked: string[] = [],
    record = <T extends object>(target: T, name: string, method: keyof T) => {
      const original = target[method];

      (target as any)[method] = (...args: unknown[]) => {
        asked.push(
          `${name}.${String(method)}(${args
            .map((arg) =>
              arg === undefined
                ? 'undefined'
                : typeof arg === 'function'
                ? 'fn'
                : Array.isArray(arg)
                ? `${arg.length} tiles`
                : arg !== null && typeof arg === 'object' && 'id' in arg
                ? (arg as { id: string }).id
                : JSON.stringify(arg)
            )
            .join(', ')})`
        );

        return method === 'picking' ? true : undefined;
      };

      return () => ((target as any)[method] = original);
    },
    restore = [
      record(portal, 'portal', 'setActiveUnit'),
      record(portal, 'portal', 'setWaiting'),
      record(portal, 'portal', 'pickTile'),
      record(portal, 'portal', 'picking'),
      record(portal, 'portal', 'endPicking'),
      record(portal, 'portal', 'zoomBy'),
      record(mapView.unitsLayer, 'units', 'setActiveUnit'),
      record(mapView.unitsLayer, 'units', 'update'),
      record(mapView.unitsLayer, 'units', 'setVisible'),
      record(mapView.activeUnitLayer, 'active', 'setActiveUnit'),
      record(mapView.activeUnitLayer, 'active', 'render'),
      record(mapView.activeUnitLayer, 'active', 'setVisible'),
    ],
    unit = { id: 'Unit-3' } as unknown as Unit;

  counted();

  mapView.setActiveUnit(unit, { x: 2, y: 2 });

  expect(
    'the unit made active is the portal’s, the units layer’s and the active unit’s layer’s, in that order',
    asked.splice(0),
    [
      'portal.setActiveUnit(Unit-3)',
      'units.setActiveUnit(Unit-3, {"x":2,"y":2})',
      'active.setActiveUnit(Unit-3, {"x":2,"y":2})',
    ]
  );

  mapView.setActiveUnit(null);

  expect('and none', asked.splice(0), [
    'portal.setActiveUnit(null)',
    'units.setActiveUnit(null, undefined)',
    'active.setActiveUnit(null, undefined)',
  ]);

  mapView.showActiveUnit([tiles[1], tiles[2]]);

  expect(
    'showing it redraws the squares it changed on the units layer, then the unit, and shows both layers',
    asked.splice(0),
    [
      'units.update(2 tiles)',
      'units.setVisible(true)',
      'active.render()',
      'active.setVisible(true)',
    ]
  );

  expect('neither draws the map', counted(), [0, 0]);

  mapView.setWaiting(true);
  mapView.pickTile(
    () => true,
    () => {},
    'Where?'
  );

  const picking = mapView.picking();

  mapView.endPicking();
  mapView.zoomBy(-2);

  expect(
    'waiting, choosing a square and zooming are the portal’s',
    [asked.splice(0), picking],
    [
      [
        'portal.setWaiting(true)',
        'portal.pickTile(fn, fn, "Where?")',
        'portal.picking()',
        'portal.endPicking()',
        'portal.zoomBy(-2)',
      ],
      true,
    ]
  );

  restore.forEach((undo) => undo());

  // The stress runner's view modes (`?debug=1`): each flips its layers, draws the map and the minimap, and leaves `t`'s
  //  own state alone.
  const [yieldsMode, unitsMode] = mapView.debugViewModes(),
    shown = () => [
      mapView.yieldsLayer.isVisible(),
      mapView.unitsLayer.isVisible(),
      mapView.citiesLayer.isVisible(),
      mapView.cityNamesLayer.isVisible(),
    ],
    before = shown();

  yieldsMode();

  expect('the first flips the yields', shown(), [
    !before[0],
    ...before.slice(1),
  ]);
  expect('and draws the map and the minimap', counted(), [1, 1]);

  yieldsMode();
  unitsMode();

  expect('the second flips the units, cities and city names', shown(), [
    before[0],
    ...before.slice(1).map((visible) => !visible),
  ]);
  expect('each drawing the map and the minimap', counted(), [2, 2]);

  unitsMode();

  expect('and back', shown(), before);

  unitsMode();

  // `t` still has the units shown: pressed now, it hides them (as they are), where it would show them had the view
  //  mode hidden them for it.
  mapView.toggleUnits();

  expect(
    'and leaves `t` as it was: pressed after it, `t` hides them',
    mapView.unitsLayer.isVisible(),
    false
  );

  mapView.toggleUnits();

  expect('and shows them again', shown(), before);

  counted();
}

// A unit trying a step the rules may refuse (#968): out towards its tile, held there until it's answered, and back if it's
//  refused, frame by frame.

{
  const frames: Map<number, () => void> = new Map(),
    globals = globalThis as any,
    stubbed = ['requestAnimationFrame', 'cancelAnimationFrame'].map(
      (name): [string, unknown] => [name, globals[name]]
    ),
    now = performance.now;
  let clock = 1000,
    lastFrame = 0;

  globals.requestAnimationFrame = (frame: () => void): number => {
    frames.set(++lastFrame, frame);

    return lastFrame;
  };
  globals.cancelAnimationFrame = (id: number) => frames.delete(id);
  performance.now = () => clock;

  const layers = [mapView.unitsLayer, mapView.activeUnitLayer],
    originals = layers.map((layer) => layer.setAttempt),
    trying = { id: 'Unit-9', tile: { x: 7, y: 2 } } as unknown as Unit,
    reaches: (number | null)[] = [],
    updated: string[] = [],
    update = mapView.unitsLayer.update,
    render = mapView.activeUnitLayer.render,
    // `ms` on, what the active unit's layer is told, and whether there's more to come.
    after = (ms: number): [(number | null)[], boolean] => {
      clock += ms;

      const due = [...frames.values()];

      frames.clear();
      due.forEach((frame) => frame());

      return [
        reaches
          .splice(0)
          .map((reach) => reach && Math.round(reach * 1000) / 1000),
        frames.size > 0,
      ];
    };

  mapView.activeUnitLayer.setAttempt = (attempt) =>
    reaches.push(attempt?.reach ?? null);
  mapView.unitsLayer.setAttempt = () => {};
  mapView.activeUnitLayer.render = () => {};
  mapView.unitsLayer.update = (tiles: Tile[]) =>
    updated.push(...tiles.map(({ id }) => id));

  mapView.attemptMove(trying, { x: 0, y: 2 });

  expect(
    'a step tried: from its own tile, drawn again without it on the units layer',
    [after(0), updated.splice(0)],
    [[[0, 0], true], ['Tile-7-2']]
  );
  expect('half way there', after(45), [[0.125], true]);
  expect('there', after(45), [[0.25], false]);
  expect('and held until the answer, with nothing drawn', after(500), [
    [],
    false,
  ]);

  mapView.activeUnitLayer.setActiveUnit(activeUnit);
  mapView.activeUnitLayer.setVisible(true);
  tick();

  expect(
    'nor blinked out meanwhile',
    mapView.activeUnitLayer.isVisible(),
    true
  );

  mapView.attemptAnswered(false);

  expect('refused: half way back', after(80), [[0.25, 0.125], true]);
  expect(
    'and back on its tile, drawn there again',
    [after(80), updated.splice(0)],
    [[[null], false], ['Tile-7-2']]
  );

  mapView.attemptMove(trying, { x: 0, y: 2 });
  mapView.attemptAnswered(false);
  reaches.splice(0);

  expect(
    'refused at once, it still gets all the way out first',
    [after(90), after(160)],
    [
      [[0.25], true],
      [[null], false],
    ]
  );

  mapView.attemptMove(trying, { x: 0, y: 2 });
  reaches.splice(0);
  mapView.attemptAnswered(true);

  expect('made: over at once', after(10), [[null], false]);

  const matchMedia = window.matchMedia;

  (window as any).matchMedia = () => ({ matches: true });
  mapView.attemptMove(trying, { x: 0, y: 2 });

  expect('none, for a player who asks for less motion', after(10), [[], false]);

  window.matchMedia = matchMedia;
  performance.now = now;
  stubbed.forEach(([name, original]) => (globals[name] = original));
  layers.forEach((layer, i) => (layer.setAttempt = originals[i]!));
  mapView.unitsLayer.update = update;
  mapView.activeUnitLayer.render = render;
  updated.splice(0);
  counted();
}

// The blink.

mapView.activeUnitLayer.setActiveUnit(activeUnit);
mapView.activeUnitLayer.setVisible(true);
counted();
tick();

expect(
  'the tick blinks the active unit',
  mapView.activeUnitLayer.isVisible(),
  false
);
expect('and draws the blink, on the map and the minimap', counted(), [1, 1]);

tick();

expect('and back', mapView.activeUnitLayer.isVisible(), true);

mapView.activeUnitLayer.setActiveUnit(null);
counted();
tick();

expect(
  'with no active unit the tick leaves the layer alone',
  mapView.activeUnitLayer.isVisible(),
  true
);
expect('and, with no tile to draw, draws nothing', counted(), [0, 0]);

// How the unit is marked (#753). The test's page has no theme, so the theme's way is the blink (`unitMarkerMode`), with
//  no ring. A ring alone: the unit is drawn throughout, nothing is drawn again for it, and the ring is round its square.
const rings = (): Array<[string, string, string, string]> =>
  mapView.marker().element().hidden
    ? []
    : Array.from(mapView.marker().element().children).map((ring) => {
        const { left, top, width, height } = (ring as HTMLElement).style;

        return [left, top, width, height];
      });

// Where the layer last drew the unit, as it says once it has (`tests/ui/activeUnit.ts` checks it does): drawing a
//  unit here would need its sprites.
let drawnAt = [{ x: 64, y: 96, width: 32, height: 32 }];

mapView.activeUnitLayer.squares = () => drawnAt;
mapView.activeUnitLayer.setActiveUnit(activeUnit);
mapView.activeUnitLayer.setVisible(true);
portal.render();

expect('the theme’s way, here the blink, draws no ring', rings(), []);

const squares = mapView.activeUnitLayer.squares();

expect('the unit’s square, once in view', squares.length, 1);

unitMarker = 'ring';
counted();
tick();

expect(
  'a ring alone: the unit stays drawn, and the map isn’t drawn again (the minimap is, once, for the ring)',
  [mapView.activeUnitLayer.isVisible(), counted()],
  [true, [0, 1]]
);
expect(
  'and the ring is round its square',
  rings(),
  squares.map(({ x, y, width, height }) => [
    `${x}px`,
    `${y}px`,
    `${width}px`,
    `${height}px`,
  ])
);

tick();

expect(
  'nor at the next',
  [mapView.activeUnitLayer.isVisible(), counted()],
  [true, [0, 0]]
);

// Chosen while the blink had it hidden: drawn again at once, and kept.
unitMarker = 'blink';
tick();

expect(
  'back to the blink: it blinks, with no ring',
  [mapView.activeUnitLayer.isVisible(), rings()],
  [false, []]
);

unitMarker = 'ring';
counted();
tick();

expect(
  'a ring chosen with the unit blinked out draws it again, the minimap following the ring',
  [mapView.activeUnitLayer.isVisible(), counted(), rings().length],
  [true, [1, 2], 1]
);

// The map panned under the same unit: the ring moves, but the minimap's marker doesn't, and the portal's own
//  `focus-changed` redraws the minimap for the pan.
drawnAt = [{ x: 96, y: 96, width: 32, height: 32 }];
counted();
portal.render();

expect(
  'the ring following a pan doesn’t redraw the minimap',
  [counted(), rings()[0]],
  [
    [1, 0],
    ['96px', '96px', '32px', '32px'],
  ]
);

// Another unit made active, with no blink to redraw the minimap: the ring moving does.
activeUnit = { id: 'Unit-2', tile: tiles[12] } as unknown as Unit;
drawnAt = [{ x: 128, y: 32, width: 32, height: 32 }];
counted();
portal.render();

expect(
  'the ring moving to another unit redraws the minimap',
  [counted(), rings()[0]],
  [
    [1, 1],
    ['128px', '32px', '32px', '32px'],
  ]
);

counted();
portal.render();

expect('and not again, the ring where it was', counted(), [1, 0]);

unitMarker = 'both';
tick();

expect(
  'both: it blinks, ringed',
  [mapView.activeUnitLayer.isVisible(), rings().length],
  [false, 1]
);

tick();

expect(
  'and back, still ringed',
  [mapView.activeUnitLayer.isVisible(), rings().length],
  [true, 1]
);

// Whether the minimap, drawn now, marks the unit awaiting orders' square.
const minimapMarks = (): boolean => {
  const { x, y } = activeUnit!.tile,
    size = mapView.overviewLayer.canvas().width / width;

  minimapFills.length = 0;
  mapView.minimap.update();

  return minimapFills.some(
    ([left, top]) => left === x * size && top === y * size
  );
};

// `t` hides the unit awaiting orders and its ring with the other units, in every way of marking it, so the square under
//  it can be seen (#804); and brings them back.
for (const marker of ['ring', 'both', 'blink'] as const) {
  unitMarker = marker;
  tick();
  mapView.toggleUnits();

  expect(
    `${marker}: t hides the unit awaiting orders and its ring`,
    [mapView.activeUnitLayer.isVisible(), rings()],
    [false, []]
  );
  expect(
    `${marker}: but the minimap, an overview, still marks it`,
    minimapMarks(),
    true
  );

  counted();
  tick();
  tick();

  expect(
    `${marker}: and it stays hidden, with nothing drawn for it`,
    [mapView.activeUnitLayer.isVisible(), rings(), counted()[0]],
    [false, [], 0]
  );
  expect(`${marker}: and the minimap's marker steady`, minimapMarks(), true);

  mapView.toggleUnits();

  expect(
    `${marker}: t again shows it, ringed unless it blinks`,
    [mapView.activeUnitLayer.isVisible(), rings().length],
    [true, marker === 'blink' ? 0 : 1]
  );
}

// Hidden, then the units brought back by the unit awaiting orders moving (`ActiveUnitController#render` shows them):
//  the cities, their names and the ring follow at the next tick.
unitMarker = 'ring';
tick();
mapView.toggleUnits();
mapView.unitsLayer.setVisible(true);
mapView.activeUnitLayer.setVisible(true);
tick();

expect(
  'units shown again by a move bring back the cities, their names and the ring',
  [
    mapView.citiesLayer.isVisible(),
    mapView.cityNamesLayer.isVisible(),
    rings().length,
  ],
  [true, true, 1]
);

mapView.toggleUnits();

expect(
  'and t hides them all again',
  [
    mapView.unitsLayer.isVisible(),
    mapView.citiesLayer.isVisible(),
    mapView.activeUnitLayer.isVisible(),
    rings(),
  ],
  [false, false, false, []]
);

mapView.toggleUnits();

mapView.activeUnitLayer.setActiveUnit(null);
drawnAt = [];
portal.render();

expect('no unit awaiting orders, no ring', rings(), []);

unitMarker = 'theme';
mapView.activeUnitLayer.setVisible(true);

// Dragged a few pixels, within the tile it's centred on: no focus changes, but the minimap's box moves with the map,
//  so the render redraws the minimap, once, and a render that moves nothing doesn't.
{
  const centred = { ...portal.center() };

  counted();
  portal.scrollBy(3, 2);
  portal.render();

  const dragged = counted();

  portal.render();

  expect(
    'a drag within a tile redraws the minimap once, and a render after it with nothing moved does not',
    [portal.center(), dragged[1], counted()[1]],
    [centred, 1, 0]
  );
}

// Resizing, and the teardown.

const parent = mapPortal.parentElement as HTMLElement;

let parentHeight = 200;

Object.defineProperty(parent, 'offsetWidth', { value: 320 });
Object.defineProperty(parent, 'offsetHeight', { get: () => parentHeight });

counted();
window.dispatchEvent(new Event('resize'));

expect(
  'a resize sizes the map to its parent',
  [mapPortal.width, mapPortal.height],
  [320, 200]
);
expect('and draws it again, with the minimap', counted(), [1, 1]);

// Setting a canvas's size clears it, even to the size it already is.
let canvasCleared = 0;

Object.defineProperty(mapPortal, 'width', {
  configurable: true,
  get: () => 320,
  set: () => canvasCleared++,
});

window.dispatchEvent(new Event('resize'));

expect(
  'a resize that changes nothing leaves the canvas alone, and draws nothing',
  [canvasCleared, counted()],
  [0, [0, 0]]
);

delete (mapPortal as any).width;

// The top bar above the map filling in, or wrapping, makes the map shorter with no window resize (#697).
expect(
  "the map's parent is watched for its own size",
  observed.flatMap(({ targets }) => targets).includes(parent),
  true
);

parentHeight = 160;
observed.forEach(({ callback, targets }) => targets.length && callback());

expect(
  'so the canvas follows it when it changes alone',
  [mapPortal.width, mapPortal.height],
  [320, 160]
);

// The sidebar's sections float over the map (#697): a tile under one is in view but hidden, so the active unit is
//  brought out from under it as from an edge.
{
  const { portal } = mapView,
    size = portal.tileSize().width,
    // Six tiles square, smaller than the eight-tile world, so each tile is shown once.
    side = size * 6;

  mapPortal.width = side;
  mapPortal.height = side;
  portal.setCenter(4, 4);

  const under = portal.tileAt(Math.floor(side / 4), Math.floor(side / 2))!,
    clear = portal.tileAt(Math.floor((side * 3) / 4), Math.floor(side / 2))!;

  expect(
    'with nothing over the map, a tile in view is visible',
    [portal.isVisible(under.x, under.y), portal.isVisible(clear.x, clear.y)],
    [true, true]
  );

  portal.setCovered([{ x: 0, y: 0, width: side / 2, height: side }]);

  expect(
    'under a section, it is not',
    [portal.isVisible(under.x, under.y), portal.isVisible(clear.x, clear.y)],
    [false, true]
  );

  portal.setCovered([{ x: 0, y: 0, width: size, height: side }]);

  expect(
    'and within the edge margin of one, it is not either',
    [portal.isVisible(under.x, under.y), portal.isVisible(under.x, under.y, 1)],
    [true, false]
  );

  // Covering only the tile's edge, 2px of it, still covers it: the tile's box is what's compared.
  let leftEdge = Math.floor(side / 4);

  while (leftEdge > 0) {
    const tile = portal.tileAt(leftEdge - 1, Math.floor(side / 2));

    if (tile?.x !== under.x || tile?.y !== under.y) {
      break;
    }

    leftEdge--;
  }

  portal.setCovered([
    { x: leftEdge - size + 2, y: 0, width: size, height: side },
  ]);

  expect(
    'a section over just the edge of a tile covers it',
    portal.isVisible(under.x, under.y),
    false
  );

  portal.setCovered([{ x: 0, y: 0, width: side, height: side }]);

  expect(
    'a section over the middle of the map hides nothing, as recentring could not help',
    portal.isVisible(under.x, under.y),
    true
  );

  // Measured from where the section is on the page, against the map's canvas there.
  place(mapPortal, {
    left: 100,
    top: 50,
    right: 100 + side,
    bottom: 50 + side,
  });
  place(sidebar, { left: 0, top: 0, right: 1000, bottom: 1000 });
  place(section, {
    left: 100,
    top: 50,
    right: 100 + side / 2,
    bottom: 50 + side,
  });
  mapView.measureCovered();

  expect(
    'a section measured over the left of the map covers the tile there',
    [portal.isVisible(under.x, under.y), portal.isVisible(clear.x, clear.y)],
    [false, true]
  );

  place(sidebar, { left: 0, top: 0, right: 100, bottom: 1000 });
  mapView.measureCovered();

  expect(
    'a section scrolled out of its sidebar covers nothing',
    portal.isVisible(under.x, under.y),
    true
  );

  place(sidebar, { left: 0, top: 0, right: 1000, bottom: 1000 });
  place(section, null);
  mapView.measureCovered();

  expect('nor does a hidden one', portal.isVisible(under.x, under.y), true);

  place(mapPortal, null);
  place(sidebar, null);

  // The whole world in view, and more: another copy of the tile is in sight.
  mapPortal.width = size * 20;
  mapPortal.height = size * 20;
  portal.setCovered([{ x: 0, y: 0, width: size * 10, height: size * 20 }]);

  expect(
    'a view bigger than the world shows the tile again, so a section hides nothing',
    portal.isVisible(under.x, under.y),
    true
  );

  portal.setCovered([]);
}

// Left with a unit trying a step (#968): no frame draws it.
{
  const globals = globalThis as any,
    { requestAnimationFrame, cancelAnimationFrame } = globals,
    frames: Set<number> = new Set();

  globals.requestAnimationFrame = (): number => {
    frames.add(1);

    return 1;
  };
  globals.cancelAnimationFrame = (id: number) => frames.delete(id);

  mapView.attemptMove(
    { id: 'Unit-9', tile: { x: 7, y: 2 } } as unknown as Unit,
    { x: 0, y: 2 }
  );

  const asked = frames.size;

  mapView.dispose();

  expect('dispose leaves no unit on its way', [asked, frames.size], [1, 0]);

  Object.assign(globals, { requestAnimationFrame, cancelAnimationFrame });
}

expect(
  'dispose stops watching it',
  observed.flatMap(({ targets }) => targets),
  []
);

expect('dispose stops the tick', cleared.length, 1);

expect(
  'and its portal stops hearing the canvas',
  [listened > 0, listening.size],
  [true, 0]
);

mapPortal.width = 10;
window.dispatchEvent(new Event('resize'));

expect('and the resize handler', mapPortal.width, 10);

// The interface decides how the cities are named on the map: the classic labels, or the new interface's banners
//  (#747), which the classic theme draws as the labels.
applyInterface('modern', null);

const withBanners = new MapView2D({
  activateUnit: () => {},
  cityOpener: playerCityOpener(),
  activeUnit: () => null,
  mapPortal,
  minimapCanvas,
  options: { get: (key: string, defaultValue?: any) => defaultValue },
  playerId: 'Player-1',
  transport: {
    send: () => {},
    receive: () => () => {},
  } as unknown as Transport,
  world: { id: 'PlayerWorld-1', width, height, tiles } as unknown as WorldData,
});

expect(
  'the classic interface names cities with labels, the new one with banners',
  [
    mapView.cityNamesLayer instanceof CityBanners,
    withBanners.cityNamesLayer instanceof CityBanners,
  ],
  [false, true]
);

// The yields (y) hide the banners, wide enough to cover a row of them, without undoing t: with the yields gone they're
//  back only if the units are.
const shown = (): boolean[] => [
  withBanners.yieldsLayer.isVisible(),
  withBanners.unitsLayer.isVisible(),
  withBanners.cityNamesLayer.isVisible(),
];

withBanners.toggleYields();

expect('y hides the banners with the yields shown', shown(), [
  true,
  true,
  false,
]);

withBanners.toggleUnits();
withBanners.toggleYields();

expect('with the units hidden, y off leaves the banners hidden', shown(), [
  false,
  false,
  false,
]);

withBanners.toggleUnits();

expect('t brings them back with the units', shown(), [false, true, true]);

mapView.toggleYields();

expect(
  "the classic interface's labels stay with the yields shown, as before",
  mapView.cityNamesLayer.isVisible(),
  true
);

mapView.toggleYields();

// The tiles' icons shown or hidden (`v`, or Options): the marks on every tile drawn again on their layer, and the map
//  drawn; nothing heard once the map's gone.
const iconsRedrawn: { x: number; y: number }[][] = [],
  marksLayer = withBanners.portal.getLayer(TileMarks)!,
  // Seen, as a tile never seen has no marks.
  seen = withBanners.world.tiles()[width + 1]!,
  terrainBefore = seen.terrain,
  unmarkAll = tileMarks.register('test-icons', {
    order: 1,
    mark: ({ x, y }) =>
      x === seen.x && y === seen.y ? { id: 'test', draw: () => {} } : null,
  });

seen.terrain = { _: 'Grassland', features: [] } as unknown as Tile['terrain'];

marksLayer.update = (tiles) =>
  void iconsRedrawn.push(tiles.map(({ x, y }) => ({ x, y })));
toggleTileIcons();

// Every tile, and not only those with a mark now: a mark there only while the icons are shown has to go as they're hidden.
const everyTile = withBanners.world.tiles().map(({ x, y }) => ({ x, y })),
  iconsShown = [
    tileIconsShown(),
    iconsRedrawn
      .splice(0)
      .map((tiles) => JSON.stringify(tiles) === JSON.stringify(everyTile)),
  ];

// The landmarks' names (`n`, or Options): their layer is among the map's, shown until the player hides them; written
//  again as the landmarks change; and nothing heard once the map's gone.
const namesLayer = withBanners.portal.getLayer(LandmarkNames)!,
  namesRefreshed: number[] = [],
  landmarks = new LandmarkModel(),
  refreshNames = namesLayer.refresh.bind(namesLayer),
  // In a game with no landmarks the layer is no part of what the map puts on the screen.
  namesWithNone = namesLayer.isVisible();

namesLayer.refresh = () => {
  namesRefreshed.push(landmarks.version);
  refreshNames();
};
landmarks.update([
  {
    id: 'fixture-han',
    kind: 'river',
    tiles: [1, 2, 3, 4, 5, 6].map((x) => ({ x, y: 1 })),
  },
]);

const leaveLandmarks = landmarkModels.register(GAME_LANDMARKS, landmarks),
  namesAtFirst = [
    landmarkNamesShown(),
    namesLayer.isVisible(),
    namesRefreshed.splice(0),
  ];

toggleLandmarkNames();

const namesHidden = [landmarkNamesShown(), namesLayer.isVisible()];

toggleLandmarkNames();

const namesShownAgain = [
  landmarkNamesShown(),
  namesLayer.isVisible(),
  // Laid out again as they're hidden, which lets go of what was, and as they're shown.
  namesRefreshed.splice(0).length,
];

withBanners.dispose();
toggleLandmarkNames();

const namesAfter = [namesLayer.isVisible(), namesRefreshed.splice(0)];

toggleLandmarkNames();
leaveLandmarks();
expect(
  'the landmarks’ names are a layer of the map’s, not shown in a game with none, written again as the landmarks change, hidden and shown as the player chooses, and told nothing once the map is gone',
  [
    namesWithNone,
    namesAtFirst,
    namesHidden,
    namesShownAgain,
    namesAfter,
    namesRefreshed,
  ],
  [false, [true, true, [1]], [false, false], [true, true, 2], [true, []], []]
);
toggleTileIcons();
unmarkAll();
seen.terrain = terrainBefore;

expect(
  'every tile’s marks are drawn again as the icons are shown, and nothing once the map is gone',
  [iconsShown, tileIconsShown(), iconsRedrawn],
  [[true, [true]], false, []]
);
applyInterface('classic', null);

// The order the units and cities are drawn in (#97): Civ1's box cities over their units, as always; a pack whose
//  cities are taller than their tile (Civ2's) with its units over them, so a unit in a city stands in front of it.
{
  const isoView = new MapView2D({
      activateUnit: () => {},
      cityOpener: playerCityOpener(),
      activeUnit: () => null,
      mapPortal,
      minimapCanvas,
      options: { get: (key: string, defaultValue?: any) => defaultValue },
      playerId: 'Player-1',
      transport: {
        send: () => {},
        receive: () => () => {},
      } as unknown as Transport,
      world: {
        id: 'PlayerWorld-2',
        width: 4,
        height: 4,
        tiles: [],
        topologyId: 'staggered-iso',
      } as unknown as WorldData,
    }),
    order = (view: MapView2D): string[] =>
      view.portal
        .getLayers(MapLayer)
        // The units' own layer, not the active unit's, which is drawn over everything.
        .map((layer): unknown => layer.constructor)
        .filter((kind) => kind === Units || kind === Cities)
        .map((kind) => (kind === Units ? 'Units' : 'Cities'));

  expect(
    "units under Civ1's cities, and over Civ2's on the isometric grid",
    [order(mapView), order(isoView)],
    [
      ['Units', 'Cities'],
      ['Cities', 'Units'],
    ]
  );

  isoView.dispose();
}

// The map's art chosen again during a game (#1118): the view is drawn with it from the same portal, its tiles the new
//  set's size and its zoom the new set's own, the overview left as it is; and art whose cities and units stack the
//  other way is drawn so too, but needs a new page to stack them as it does.
{
  installTilesets({});
  chooseMapTileset('square', '');

  const zooms: { [key: string]: number } = { 'zoom.civ1-pixelart': 1.5 },
    artView = new MapView2D({
      activateUnit: () => {},
      cityOpener: playerCityOpener(),
      activeUnit: () => null,
      mapPortal,
      minimapCanvas,
      options: {
        get: (key: string, defaultValue?: any) => zooms[key] ?? defaultValue,
      },
      playerId: 'Player-1',
      transport: {
        send: () => {},
        receive: () => () => {},
      } as unknown as Transport,
      world: {
        id: 'PlayerWorld-3',
        width,
        height,
        tiles,
      } as unknown as WorldData,
    }),
    { portal } = artView,
    units = portal.getLayer(Units)!,
    overview = artView.overviewLayer.tileSize(),
    shown = (): unknown[] => [
      portal.nativeTileSize(),
      portal.zoom(),
      units.tileSize(),
    ];

  expect("drawn with Civ1's art to start with", shown(), [
    { width: 16, height: 16 },
    2,
    { width: 32, height: 32 },
  ]);
  expect(
    'nothing to redraw while the art stays',
    artView.redrawArt(),
    'unchanged'
  );

  chooseMapTileset('square', 'civ1-pixelart');

  expect(
    'the pixel art chosen redraws the map',
    artView.redrawArt(),
    'redrawn'
  );
  expect(
    'with its tiles, at its own zoom (drawn at the next whole scale)',
    shown(),
    [{ width: 32, height: 32 }, 1.5, { width: 64, height: 64 }]
  );
  expect(
    'the overview stays its own size',
    artView.overviewLayer.tileSize(),
    overview
  );
  expect('once', artView.redrawArt(), 'unchanged');

  chooseMapTileset('square', 'civ1');

  expect(
    'and back again',
    [artView.redrawArt(), ...shown()],
    ['redrawn', { width: 16, height: 16 }, 2, { width: 32, height: 32 }]
  );

  // A set on the same grid whose units stand over its cities.
  registerTileset(
    {
      ...pixelArtTileset,
      id: 'stacked-art',
      cities: { ...pixelArtTileset.cities, mode: 'styles' },
    },
    { hosted: hostedSheet(pixelArtTileset)! }
  );
  installTilesets({});
  chooseMapTileset('square', 'stacked-art');

  expect(
    'art stacked the other way is drawn at its own size and zoom, and needs a new page to stack it as it does',
    [artView.redrawArt(), ...shown()],
    ['reload', { width: 32, height: 32 }, 1, { width: 32, height: 32 }]
  );

  chooseMapTileset('square', '');
  artView.dispose();
}

// A game's plugin's layers (#166): each made with the map and stacked just above the layer it names, in order; one
//  that can't be made said and left out; all gone from a map made once the game is left.
{
  class FixtureFaith extends MapLayer {}
  class FixtureFirst extends MapLayer {}
  class FixtureOverCities extends MapLayer {}
  class FixtureCitiesBelow extends Cities {}
  class FixtureBroken extends MapLayer {
    constructor(...args: ConstructorParameters<typeof MapLayer>) {
      super(...args);

      throw new Error('broken');
    }
  }

  const scope = new GameScope(),
    view = () =>
      new MapView2D({
        activateUnit: () => {},
        cityOpener: playerCityOpener(),
        activeUnit: () => null,
        mapPortal,
        minimapCanvas,
        options: { get: (key: string, defaultValue?: any) => defaultValue },
        playerId: 'Player-1',
        transport: {
          send: () => {},
          receive: () => () => {},
        } as unknown as Transport,
        world: {
          id: 'PlayerWorld-3',
          width,
          height,
          tiles,
        } as unknown as WorldData,
      }),
    stack = (view: MapView2D): string[] =>
      view.portal
        .getLayers(MapLayer)
        .map((layer) => layer.constructor.name)
        .filter(
          (name) =>
            name.startsWith('Fixture') ||
            ['Fog', 'Yields', 'Units', 'Cities'].includes(name)
        );

  const before = stack(view());

  scope.register(mapLayers, 'fixtureFaith', {
    above: 'yields',
    layer: FixtureFaith,
    order: 2,
  });
  scope.register(mapLayers, 'fixtureFirst', {
    above: 'yields',
    layer: FixtureFirst,
    order: 1,
  });
  scope.register(mapLayers, 'fixtureOverCities', {
    above: 'cities',
    layer: FixtureOverCities,
    order: 1,
  });
  scope.register(mapLayers, 'fixtureCitiesBelow', {
    above: 'landscape',
    layer: FixtureCitiesBelow,
    order: 1,
  });
  scope.register(mapLayers, 'fixtureBroken', {
    above: 'fog',
    layer: FixtureBroken,
    order: 1,
  });

  const { error } = console,
    errors: string[] = [];

  console.error = (...args: unknown[]) => errors.push(args.join(' '));

  let withPlugins: string[];

  try {
    withPlugins = stack(view());
  } finally {
    console.error = error;
  }

  expect(
    "a plugin's layers go just above the layer they name, in order",
    withPlugins,
    [
      'FixtureCitiesBelow',
      'Fog',
      'Yields',
      'FixtureFirst',
      'FixtureFaith',
      'Units',
      'Cities',
      'FixtureOverCities',
    ]
  );
  {
    const made = view();

    expect(
      "a plugin's layer made from the cities' isn't taken for the map's own, though stacked under it",
      made.citiesLayer.constructor,
      Cities
    );
  }

  expect(
    "a layer that can't be made is said, and left out",
    errors.some((line) => line.includes('FixtureBroken')),
    true
  );

  let refused = 0;

  for (const bad of [
    { above: 'sky', layer: FixtureFaith, order: 1 },
    { above: 'fog', layer: class {}, order: 1 },
    { above: 'fog', layer: FixtureFaith, order: NaN },
  ]) {
    try {
      scope.register(
        mapLayers,
        `fixtureBad${refused}`,
        bad as unknown as Parameters<typeof mapLayers.register>[1]
      );
    } catch {
      refused++;
    }
  }

  expect(
    'a layer in no place, not a map, or with no order is refused',
    refused,
    3
  );

  scope.dispose();

  expect(
    "a map made once the game is left has none of the plugin's layers",
    stack(view()),
    before
  );
}

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL mapView (${failures.length} of ${checks} checks)\n  ${failures.join(
      '\n  '
    )}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS mapView (${checks} checks)\n`);
