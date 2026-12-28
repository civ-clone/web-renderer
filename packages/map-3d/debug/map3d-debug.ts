// The 3D map's debug page (docs/3d-renderer-plan.md 1.1b): `dist/map3d-debug.html`, an entry of its own,
//  `dist/map3d-debug.js`. It draws a made-up world (`generateWorld.ts`) on any grid with the real 3D map, from
//  `dist/map3d.js` as a game loads it, with no game: no worker, no 2D art.
//
// What it draws comes from its address, which the form on the page sets: `grid` (`square`, `staggered-iso` or
//  `hex-odd-r`), `width`, `height`, `seed`, `seen` (how much has been seen, 0 to 1), and `x` and `y`, the square the map
//  is centred on; `gallery=1` lays out every unit type about it, `specials=1` every special, `improvements=1`
//  fortresses, airbases, mines and farms, and `naturalWonders=1` each shape a game's plugin's natural wonder is drawn
//  as, with a unit on each; `models=` loads sets of models by their manifests' addresses, comma separated, as a game's
//  are; `lines=1` draws the grid's lines, and `yields=1` what each square yields (made up, by its terrain and where it
//  is). The arrow keys move the map two squares' width at a time, as the screen shows it; `[` and `]` turn it, `\`
//  turns it back to north, `z` and `x` zoom in and out, and `y` and `g` show and hide the yields and the grid's
//  lines, as in a game.

import { MAP3D_GLOBAL, Map3DScript } from '@civ-clone/ui-map/MapView3DFactory';
import { PlayerTile, Tile } from '@civ-clone/ui-protocol/types';
import Transport from '@civ-clone/ui-client/Transport';
import World from '@civ-clone/ui-client/lib/World';
import generateWorld from './generateWorld';
import namedLandmarks from './namedLandmarks';
import pageOptions from './pageOptions';
import populate, {
  DEBUG_NATURAL_WONDERS,
  gallery,
  improvementsGallery,
  naturalWondersGallery,
  specialsGallery,
  specialsRows,
} from './populate';

// The tiles, with the made-up cities and units on them, or every unit type or every special laid out about (`x`, `y`).
const populated = (
  tiles: PlayerTile[],
  {
    seed,
    gallery: laidOut,
    specials: allSpecials,
    improvements: allImprovements,
    naturalWonders,
    topologyId,
    x,
    y,
  }: ReturnType<typeof pageOptions>
): PlayerTile[] => {
  if (allSpecials) {
    specialsGallery(tiles, x, y, specialsRows(topologyId));
  } else if (naturalWonders) {
    naturalWondersGallery(tiles, x, y, specialsRows(topologyId));
  } else if (allImprovements) {
    improvementsGallery(tiles, x, y, topologyId);
  } else if (laidOut) {
    gallery(tiles, x, y);
  } else {
    populate(tiles, seed);
  }

  return tiles;
};

// What a square of each terrain yields here, food, production and trade, made up: something like the games', with
//  every fourth square a richer one and a few far richer, so numbers of one digit and two are seen.
const yieldsOf: { [terrain: string]: [number, number, number] } = {
  Ocean: [1, 0, 2],
  Grassland: [2, 0, 0],
  Plains: [1, 1, 0],
  Forest: [1, 2, 0],
  Hills: [1, 0, 0],
  Mountains: [0, 1, 0],
  Desert: [0, 1, 0],
  Tundra: [1, 0, 0],
  Swamp: [1, 0, 0],
  Jungle: [1, 0, 0],
  River: [2, 0, 1],
};

const madeUpYields = (x: number, y: number, terrain: string) => {
  // A square never seen yields nothing the map's told of, as in a game.
  if (terrain === 'Unknown') {
    return [];
  }

  const rich = (x * 7 + y * 13) % 4 === 0,
    richest = (x * 5 + y * 3) % 23 === 0;

  return (yieldsOf[terrain] ?? [0, 0, 0]).flatMap((value, kind) => {
    const name = ['Food', 'Production', 'Trade'][kind]!,
      made =
        value + (rich ? 1 + ((x + kind) % 2) : 0) + (richest ? 9 - kind : 0);

    return made === 0
      ? []
      : [
          {
            _: name,
            __: [name, 'Yield', 'DataObject'],
            id: `${name}-${x}--${y}`,
            value: made,
            values: [],
          },
        ];
  });
};

// A square as the client gets it: only what the 3D map reads is filled in.
const tileAt = (x: number, y: number, terrain: string): PlayerTile => {
  const water = terrain === 'Ocean',
    tile: Tile = {
      _: 'Tile',
      __: ['Tile', 'DataObject'],
      id: `Tile-${x}--${y}`,
      city: null,
      goodyHut: null,
      improvements: [],
      isCoast: false,
      isLand: !water && terrain !== 'Unknown',
      isWater: water,
      terrain: {
        _: terrain,
        __: [terrain, 'Terrain', 'DataObject'],
        id: `${terrain}-${x}--${y}`,
        features: [],
      },
      units: [],
      workedBy: null,
      x,
      y,
      yields: madeUpYields(x, y, terrain) as Tile['yields'],
    };

  return { ...tile, tile } as PlayerTile;
};

// What the address keeps, changed at most every quarter of a second: Safari refuses many changes in a short time.
const waiting: { [name: string]: string } = {};
let keeping: number | null = null;

const keep = (values: { [name: string]: string }): void => {
  Object.assign(waiting, values);

  keeping ??= window.setTimeout(() => {
    const query = new URLSearchParams(location.search);

    keeping = null;
    Object.entries(waiting).forEach(([name, value]) => query.set(name, value));
    history.replaceState(null, '', `?${query}`);
  }, 250);
};

const start = (script: Map3DScript): void => {
  const options = pageOptions(location.search),
    { terrain, layout } = generateWorld(options),
    map = document.getElementById('map'),
    canvas = map?.querySelector('canvas');

  if (!map || !canvas) {
    throw new Error('The debug page has no #map canvas.');
  }

  // Told when `g` changes whether the grid's lines are drawn.
  let linesChanged: (() => void) | null = null;
  // The world's landmarks, their names shown until `n` hides them.
  let namesChanged: (() => void) | null = null,
    namesShown = options.landmarks;

  const landmarks = options.landmarks
    ? namedLandmarks(terrain, options.edges)
    : [];

  const world = new World({
      _: 'World',
      __: ['World', 'DataObject'],
      id: 'debug-world',
      width: options.width,
      height: options.height,
      topologyId: options.topologyId,
      ...(options.edges ? { wrapsX: false, wrapsY: false } : {}),
      tiles: populated(
        terrain.flatMap((row, y) => row.map((name, x) => tileAt(x, y, name))),
        options
      ),
    }),
    view = script.createMapView3D({
      activateUnit: () => {},
      // The page's natural wonders' looks (`naturalWonders=1`), as a game's plugin would give them.
      naturalWonderLooks: (type) =>
        Object.prototype.hasOwnProperty.call(DEBUG_NATURAL_WONDERS, type)
          ? DEBUG_NATURAL_WONDERS[type]!.look
          : undefined,
      art: {
        id: () => 'debug',
        scale: () => 1,
        zoom: () => 1,
      },
      // Kept in the page's own address, as the centre is.
      cameraDistance: {
        get: () => options.distance,
        set: (distance) => keep({ distance: distance.toFixed(2) }),
      },
      cityOpener: { opens: () => false, open: () => {} },
      // The sets of models the address names (`models=`, a manifest's address, more than one comma separated), as a
      //  game's are.
      models: options.models.map((url) => ({ url })),
      coveredBy: [],
      debug: true,
      // The grid's lines, where the address asks for them (`lines=1`, as `grid` is the page's grid), or `g` does,
      //  which is kept there.
      grid: {
        get: () => options.lines,
        toggle: () => {
          options.lines = !options.lines;
          keep({ lines: options.lines ? '1' : '0' });
          linesChanged?.();
        },
        onChange: (changed) => {
          linesChanged = changed;

          return () => {
            linesChanged = null;
          };
        },
      },
      landmarkNames: {
        get: () => (namesShown ? landmarks : []),
        onChange: (changed) => {
          namesChanged = changed;

          return () => {
            namesChanged = null;
          };
        },
      },
      lockVerticalEdges: true,
      mapCanvas: canvas,
      minimapCanvas: document.querySelector<HTMLCanvasElement>('#minimap'),
      playerId: 'debug',
      // No game: a click centres the map on its square, or the city's whose banner it's on, as a click on a square with
      //  nothing to open does.
      squares: {
        click: (portal, tile, bannerCity) => {
          const { x, y } = bannerCity?.tile ?? tile ?? {};

          if (x !== undefined && y !== undefined) {
            portal.setCenter(x, y);
          }
        },
        prompt: () => ({ close: () => {} }),
        menu: () => {},
        menuOnRightClick: () => false,
        menuOpen: () => false,
        tooltip: () => false,
        endTooltip: () => {},
      },
      // Nothing on the page talks to a game.
      transport: {} as Transport,
      // No locale here: the capitals of what a unit's busy with, as the 2D map falls back on.
      unitStatus: (unit) =>
        unit.busy ? unit.busy._.replace(/[a-z]+/g, '') : null,
      world,
    }),
    centre = { x: options.x, y: options.y },
    // Which way each arrow moves the map on the screen: up, then right, a quarter turn at a time.
    moves: { [key: string]: number } = {
      ArrowUp: 0,
      ArrowRight: 1,
      ArrowDown: 2,
      ArrowLeft: 3,
    },
    keys: { [key: string]: () => void } = {
      '[': () => view.turnBy(-1),
      ']': () => view.turnBy(1),
      '\\': () => view.faceNorth(),
      z: () => view.zoomBy(1),
      x: () => view.zoomBy(-1),
      y: () => view.toggleYields(),
      g: () => view.toggleGrid(),
      n: () => {
        namesShown = !namesShown;
        namesChanged?.();
      },
    },
    // The camera's bearing, from the 3D view itself: the debug page knows it's that.
    yaw = (): number =>
      (view as unknown as { orbit?(): { yaw: number } }).orbit?.().yaw ?? 0,
    // The address follows the centre, so a reload or a copied link shows the same place.
    remember = (): void => keep({ x: String(centre.x), y: String(centre.y) });

  view.centre(world.get(centre.x, centre.y));

  if (options.yields) {
    view.toggleYields();
  }

  // However the camera's moved since (dragged, glided, zoomed about the pointer, sent by the minimap): once it's still,
  //  the address follows, and the arrows move on from there. Looked at four times a second; never mid-move, so an
  //  arrow's move isn't taken back to the tile it's leaving, however slowly frames come. A 3D map built before it could
  //  say it's moving (`dist/map3d.js` is built apart from this page) is still once it's where it was the last look.
  let looked = { ...centre };

  const moving = (now: { x: number; y: number }): boolean =>
    (view as unknown as { moving?(): boolean }).moving?.() ??
    (now.x !== looked.x || now.y !== looked.y);

  window.setInterval(() => {
    const now = view.portal.center(),
      still = !moving(now);

    looked = now;

    if (still && (now.x !== centre.x || now.y !== centre.y)) {
      centre.x = now.x;
      centre.y = now.y;
      remember();
    }
  }, 250);

  document.addEventListener('keydown', (event) => {
    const move = moves[event.key],
      key = keys[event.key];

    if (
      (move === undefined && key === undefined) ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      (event.target instanceof HTMLElement &&
        event.target.closest('form') !== null)
    ) {
      return;
    }

    event.preventDefault();

    if (key !== undefined) {
      if (!event.repeat) {
        key();
      }

      return;
    }

    // Two squares' width that way on the screen, as the camera's turned, to the square there.
    const bearing = yaw() + ((move ?? 0) * Math.PI) / 2,
      [u, v] = layout.centre(centre.x, centre.y),
      [x, y] = layout.tileAt(
        u + Math.sin(bearing) * 2,
        v - Math.cos(bearing) * 2
      );

    centre.x = ((x % options.width) + options.width) % options.width;
    centre.y = ((y % options.height) + options.height) % options.height;
    view.centre(world.get(centre.x, centre.y));
    remember();
  });

  // The form shows what's drawn.
  const form = document.querySelector('form');

  if (form) {
    Object.entries({
      grid: options.topologyId,
      width: String(options.width),
      height: String(options.height),
      seed: String(options.seed),
      seen: String(options.seen),
    }).forEach(([name, value]) => {
      const field = form.elements.namedItem(name);

      if (
        field instanceof HTMLInputElement ||
        field instanceof HTMLSelectElement
      ) {
        field.value = value;
      }
    });
  }
};

const script = (globalThis as unknown as { [MAP3D_GLOBAL]?: Map3DScript })[
  MAP3D_GLOBAL
];

if (typeof document !== 'undefined') {
  if (script === undefined) {
    document.body.append('dist/map3d.js did not load: run the build first.');
  } else {
    // Said on the page, as there's no game to fall back to 2D: no WebGL2, say.
    try {
      start(script);
    } catch (error) {
      const said = document.createElement('p');

      said.textContent = `The 3D map couldn't start: ${String(error)}`;
      document.body.append(said);
      console.error(error);
    }
  }
}
