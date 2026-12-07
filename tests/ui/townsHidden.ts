// The towns hidden and shown again on the 3D map (`t`, `Land#showTowns`), without a GPU: every chunk laid as in the
//  same world with no city in it and shown again as laid afresh, over and over, through roads, towns grown, destroyed,
//  founded and kept; the land changed far from any town; a city in woods, and a city's lot on hills, keeping clear of
//  where a unit stands in front of where its buildings are. Moved out of the overlay suite, whose checks these were, so
//  each runs in its own time.

import { Tile } from '@civ-clone/ui-protocol/types';
import overlayFor from '@civ-clone/ui-map-3d/overlay/overlayFor';
import {
  OverlayMesh,
  OverlayPlace,
  layOverlay,
  soup,
} from '@civ-clone/ui-map-3d/overlay/overlayMesh';
import { Stage } from '@civ-clone/ui-map-3d/stage';
import { IN_FRONT_OF_CITY } from '@civ-clone/ui-map-3d/markers/drawMarker';
import { TopologyId } from '@civ-clone/ui-protocol/topology';
import Land from '@civ-clone/ui-map-3d/Land';
import { ChunkMesh } from '@civ-clone/ui-map-3d/terrain/chunks';
import World from '@civ-clone/ui-map/components/World';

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

// What a square shows.
const named = (...names: string[]) => names.map((_) => ({ _ })),
  square = (
    improvements: string[] = [],
    {
      // Where nothing grows, but where something's said to.
      terrain = 'River',
      features: on = [],
      hut = false,
    }: { terrain?: string; features?: string[]; hut?: boolean } = {}
  ) =>
    ({
      improvements: named(...improvements),
      terrain: { _: terrain, features: named(...on) },
      goodyHut: hut ? { _: 'GoodyHut' } : null,
    } as unknown as Pick<Tile, 'improvements' | 'terrain' | 'goodyHut'>);

// Its shapes, on land that rises gently to the east, a square at (17, 3) in a chunk whose corner is at (16, 0).
const heightAt = (u: number): number => 0.1 + 0.02 * Math.sin(u),
  place = (
    x: number,
    y: number,
    {
      toward,
      height,
    }: {
      toward?: OverlayPlace['toward'];
      height?: (u: number, v: number) => number;
    } = {}
  ): OverlayPlace => ({
    centre: [x + 0.5, y + 0.5],
    toward:
      toward ??
      (([dx, dy]) => [x + dx + 0.5, y + dy + 0.5] as [number, number]),
    radius: 0.5,
    inner: 0.5,
    heightAt: height ?? ((u) => heightAt(u)),
    seed: x * 7919 + y,
    latitude: 0.5,
    // On the square grid, a world 32 across that doesn't wrap over the poles.
    outline: [
      [x, y],
      [x + 1, y],
      [x + 1, y + 1],
      [x, y + 1],
    ],
    owns: (u, v) => Math.floor(u) === x && Math.floor(v) === y,
    around: [
      [0, -1],
      [1, -1],
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
    ],
    period: { u: 32, v: null },
  });

// A world of the land, its squares from `tileOf`, and a stage that keeps what it's given.
const landOf = (
  topologyId: TopologyId,
  width: number,
  height: number,
  tileOf: (
    x: number,
    y: number
  ) => {
    terrain?: string;
    improvements?: string[];
    city?: boolean;
  }
) => {
  const tiles = Array.from({ length: width * height }, (_, at) => {
      const x = at % width,
        y = Math.floor(at / width),
        { terrain = 'River', improvements = [], city = false } = tileOf(x, y);

      return {
        x,
        y,
        isWater: false,
        isLand: true,
        goodyHut: null,
        city: city ? {} : null,
        units: [],
        improvements: improvements.map((_) => ({ _ })),
        terrain: { _: terrain, __: [terrain], features: [] },
      };
    }),
    land = new Land(
      new World({
        _: 'World',
        __: ['World', 'DataObject'],
        id: 'world',
        width,
        height,
        topologyId,
        tiles: tiles as never,
      })
    ),
    chunks = new Map<string, ChunkMesh>(),
    laid = new Map<string, OverlayMesh | null>(),
    order: string[] = [],
    stage = {
      setChunk: (i: number, j: number, mesh: ChunkMesh) =>
        void chunks.set(`${i},${j}`, mesh),
      setOverlay: (i: number, j: number, mesh: OverlayMesh | null) => {
        laid.set(`${i},${j}`, mesh);
        order.push(`${i},${j}`);
      },
    } as unknown as Stage;

  return { tiles, land, chunks, laid, order, stage };
};

// A mesh as it's laid, to compare: nothing and an empty mesh alike.
const meshKey = (mesh: OverlayMesh | null | undefined): string =>
  mesh === undefined
    ? 'unset'
    : mesh === null || mesh.positions.length === 0
    ? 'none'
    : [mesh.u, mesh.v, mesh.positions, mesh.normals, mesh.colours]
        .map((part) =>
          typeof part === 'number'
            ? String(part)
            : Buffer.from(
                part.buffer,
                part.byteOffset,
                part.byteLength
              ).toString('base64')
        )
        .join(' ');

// The chunks where `laid` isn't as `expected` has them.
const differing = (
  laid: Map<string, OverlayMesh | null>,
  expected: Map<string, OverlayMesh | null>
): string[] =>
  [...expected.keys()].filter(
    (key) => meshKey(laid.get(key)) !== meshKey(expected.get(key))
  );

// The towns hidden (`t`, `Land#showTowns`): every chunk is laid as in the same world with no city in it, and shown
//  again, as a land laid afresh lays it. For a city of 12 on a chunk's edge, whose houses reach the next chunk; for a
//  city kept for a battle whose world's city is gone; and with `t` pressed while the city's chunk is half made, past
//  its square or short of it. On every grid.
{
  const width = 24,
    height = 8,
    faults: string[] = [];

  (['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
    (topologyId) => {
      (['edge', 'kept', 'past', 'short'] as const).forEach((scenario) => {
        const { tiles, land, laid, stage } = landOf(
            topologyId,
            width,
            height,
            (x, y) => ({
              terrain: (x * 7 + y * 3) % 9 === 0 ? 'Forest' : 'Grassland',
              improvements:
                (x + 2 * y) % 3 === 0
                  ? ['Road']
                  : (x * y) % 4 === 1
                  ? ['Irrigation']
                  : [],
            })
          ),
          world = new World({
            _: 'World',
            __: ['World', 'DataObject'],
            id: 'world',
            width,
            height,
            topologyId,
            tiles: tiles as never,
          }),
          topology = world.topology(),
          kept = new Map<string, Tile['city']>(),
          keep = (x: number, y: number): Tile['city'] | undefined =>
            kept.get(`${x},${y}`),
          // Laid afresh, over the same tiles, the towns `shown` or not; or, with `bare`, in the same world with no city
          //  in it.
          fresh = (shown: boolean, bare = false) => {
            const other = new Land(
                new World({
                  _: 'World',
                  __: ['World', 'DataObject'],
                  id: 'world',
                  width,
                  height,
                  topologyId,
                  tiles: (bare
                    ? tiles.map((tile) => ({ ...tile, city: null }))
                    : tiles) as never,
                })
              ),
              laidAfresh = new Map<string, OverlayMesh | null>();

            if (!bare) {
              other.keepCities(keep);
            }

            other.showTowns(shown, 0, 0);
            other.queueAll(0, 0);
            other.build(
              {
                setChunk: () => undefined,
                setOverlay: (i: number, j: number, mesh: OverlayMesh | null) =>
                  void laidAfresh.set(`${i},${j}`, mesh),
              } as unknown as Stage,
              null
            );

            return laidAfresh;
          },
          check = (
            label: string,
            expected: Map<string, OverlayMesh | null>
          ) => {
            land.build(stage, null);

            const wrong = differing(laid, expected);

            if (wrong.length > 0) {
              faults.push(
                `${topologyId} ${scenario}: ${label}: chunks ${wrong.join(' ')}`
              );
            }
          },
          // A square with a neighbour in another chunk, away from the world's edges, a few squares into its chunk's.
          at = tiles.find(({ x, y }) => {
            const key = land.overlayKeyOf(x, y),
              inChunk = tiles.filter(
                (tile) => land.overlayKeyOf(tile.x, tile.y) === key
              ),
              index = inChunk.findIndex((tile) => tile.x === x && tile.y === y);

            return (
              y > 2 &&
              y < height - 3 &&
              x > 2 &&
              x < width - 3 &&
              index >= 4 &&
              index < inChunk.length - 4 &&
              topology.directions().some((direction) => {
                const next = topology.neighbour(x, y, direction);

                return next !== null && land.overlayKeyOf(...next) !== key;
              })
            );
          })!,
          city = { id: 'City-Edge', name: 'Edge', growth: { size: 12 } };

        land.keepCities(keep);
        land.queueAll(0, 0);
        land.build(stage, null);

        // On ground where nothing grows, so hidden, its own square is laid as with no city, the way in front clear or
        //  not (checked below): arctic, as a river on its own has a pond, whose reeds keep clear of the way in front.
        Object.assign(at, {
          city,
          terrain: { _: 'Arctic', __: ['Arctic'], features: [] },
          improvements: [{ _: 'Road' }],
        });
        land.changed([[at.x, at.y]], 0, 0);

        if (scenario === 'kept') {
          // Kept as it was before a battle, the world's city gone.
          kept.set(`${at.x},${at.y}`, city as unknown as Tile['city']);
          at.city = null;
          land.changed([[at.x, at.y]], 0, 0);
        }

        const shown = fresh(true);

        check('shown', shown);

        if (scenario === 'past' || scenario === 'short') {
          // Its chunk made again, and `t` pressed when it's made past the city's square, or short of it.
          const key = land.overlayKeyOf(at.x, at.y),
            inChunk = tiles.filter(
              (tile) => land.overlayKeyOf(tile.x, tile.y) === key
            ),
            index = inChunk.indexOf(at),
            far = scenario === 'past' ? inChunk.at(-1)! : inChunk[0]!;

          far.improvements = far.improvements.length > 0 ? [] : [{ _: 'Road' }];
          land.changed([[far.x, far.y]], 0, 0);

          for (
            let step = 0;
            step < (scenario === 'past' ? index + 2 : 1);
            step++
          ) {
            land.build(stage, 0);
          }

          if (land.overlaysPending() === 0) {
            faults.push(`${topologyId} ${scenario}: not half made`);
          }
        }

        land.showTowns(false, 0, 0);
        check('hidden', fresh(false));
        check('hidden, as with no city', fresh(false, true));

        land.showTowns(true, 0, 0);
        check(
          'shown again',
          scenario === 'past' || scenario === 'short' ? fresh(true) : shown
        );
      });
    }
  );

  expect(
    'the towns hidden: every chunk as in the same world with no city, and shown again as laid afresh, for a city on a chunk’s edge, one kept for a battle, and `t` pressed half way through its chunk, on every grid',
    faults.slice(0, 5),
    []
  );
}

// The rubble of a city destroyed (`Tile#rubble`), hidden with the towns (`t`): every chunk as in the same world with no
//  rubble in it, and shown again as it was. On every grid.
{
  const width = 24,
    height = 8,
    faults: string[] = [];

  (['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
    (topologyId) => {
      const tileOf = () => ({ terrain: 'Grassland' }),
        { tiles, land, laid, stage } = landOf(
          topologyId,
          width,
          height,
          tileOf
        ),
        at = tiles.find(({ x, y }) => x === 9 && y === 4)!,
        afresh = (shown: boolean, ruined: boolean) => {
          const other = new Land(
              new World({
                _: 'World',
                __: ['World', 'DataObject'],
                id: 'world',
                width,
                height,
                topologyId,
                tiles: tiles.map((tile) =>
                  tile === at && !ruined ? { ...tile, rubble: null } : tile
                ) as never,
              })
            ),
            laidAfresh = new Map<string, OverlayMesh | null>();

          other.showTowns(shown, 0, 0);
          other.queueAll(0, 0);
          other.build(
            {
              setChunk: () => undefined,
              setOverlay: (i: number, j: number, mesh: OverlayMesh | null) =>
                void laidAfresh.set(`${i},${j}`, mesh),
            } as unknown as Stage,
            null
          );

          return laidAfresh;
        };

      Object.assign(at, {
        rubble: { player: null, broken: 0.2 },
        improvements: [{ _: 'Road' }],
      });
      land.queueAll(0, 0);
      land.build(stage, null);

      const shown = afresh(true, true),
        bare = afresh(true, false);

      if (differing(shown, bare).length === 0) {
        faults.push(`${topologyId}: no rubble drawn`);
      }

      if (differing(laid, shown).length > 0) {
        faults.push(`${topologyId}: shown, not as laid afresh`);
      }

      land.showTowns(false, 0, 0);
      land.build(stage, null);

      if (differing(laid, bare).length > 0) {
        faults.push(`${topologyId}: hidden, not as with none`);
      }

      land.showTowns(true, 0, 0);
      land.build(stage, null);

      if (differing(laid, shown).length > 0) {
        faults.push(`${topologyId}: shown again, not as it was`);
      }
    }
  );

  expect(
    'rubble hidden with the towns: every chunk as with none, and shown again as it was, on every grid',
    faults,
    []
  );
}

// The towns hidden and shown again, over and over (`t`): each chunk's mesh as it was made with the towns that way is
//  taken again, the same mesh, where nothing on it has changed; and every chunk, at every press, is as a land laid
//  afresh lays it. Between presses, with the towns hidden or shown: a road built beside a town, a town grown,
//  destroyed and founded again, one kept for a battle and let go, and the land changed in a town's chunk and in the
//  one beside it, short of its squares' neighbours. On every grid.
{
  const width = 24,
    height = 8,
    faults: string[] = [];

  (['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
    (topologyId) => {
      const { tiles, land, laid, order, stage } = landOf(
          topologyId,
          width,
          height,
          (x, y) => ({
            terrain: (x * 7 + y * 3) % 9 === 0 ? 'Forest' : 'Grassland',
            improvements:
              (x + 2 * y) % 3 === 0
                ? ['Road']
                : (x * y) % 4 === 1
                ? ['Irrigation']
                : [],
          })
        ),
        topology = new World({
          _: 'World',
          __: ['World', 'DataObject'],
          id: 'world',
          width,
          height,
          topologyId,
          tiles: tiles as never,
        }).topology(),
        tileAt = (x: number, y: number) => tiles[y * width + x]!,
        neighbours = (x: number, y: number) =>
          topology
            .directions()
            .map((direction) => topology.neighbour(x, y, direction))
            .filter((at): at is [number, number] => at !== null),
        kept = new Map<string, Tile['city']>(),
        keep = (x: number, y: number): Tile['city'] | undefined =>
          kept.get(`${x},${y}`),
        // Laid afresh, over the same tiles and the same cities kept, the towns `shown` or not.
        fresh = (shown: boolean) => {
          const other = new Land(
              new World({
                _: 'World',
                __: ['World', 'DataObject'],
                id: 'world',
                width,
                height,
                topologyId,
                tiles: tiles as never,
              })
            ),
            laidAfresh = new Map<string, OverlayMesh | null>();

          other.keepCities(keep);
          other.showTowns(shown, 0, 0);
          other.queueAll(0, 0);
          other.build(
            {
              setChunk: () => undefined,
              setOverlay: (i: number, j: number, mesh: OverlayMesh | null) =>
                void laidAfresh.set(`${i},${j}`, mesh),
            } as unknown as Stage,
            null
          );

          return laidAfresh;
        },
        a = tileAt(5, 3),
        b = tileAt(16, 4),
        cityA = { id: 'City-A', name: 'A', growth: { size: 8 } },
        cityB = { id: 'City-B', name: 'B', growth: { size: 4 } },
        townChunk = land.overlayKeyOf(a.x, a.y),
        // Every chunk's mesh as it was laid when each step was checked.
        seen = new Map<string, Map<string, OverlayMesh | null>>();
      let shown = true;

      const step = (label: string, change: () => void = () => undefined) => {
          change();
          land.build(stage, null);

          const wrong = differing(laid, fresh(shown));

          if (wrong.length > 0) {
            faults.push(`${topologyId}: ${label}: chunks ${wrong.join(' ')}`);
          }

          seen.set(label, new Map(laid));
        },
        press = (label: string) =>
          step(label, () => {
            shown = !shown;
            land.showTowns(shown, 0, 0);
          }),
        // As `press`, but built a frame at a time with no time to spare: each frame hands the stage one chunk at most,
        //  whether it's made or taken.
        pressSlowly = (label: string) =>
          step(label, () => {
            shown = !shown;
            land.showTowns(shown, 0, 0);

            let frames = 0,
              most = 0;

            while (land.overlaysPending() > 0 && frames < 10000) {
              const before = order.length;

              land.build(stage, 0);
              most = Math.max(most, order.length - before);
              frames++;
            }

            if (most !== 1) {
              faults.push(
                `${topologyId}: ${label}: ${most} chunks at most in a frame`
              );
            }
          }),
        changed = (...squares: { x: number; y: number }[]) =>
          land.changed(
            squares.map(({ x, y }) => [x, y]),
            0,
            0
          ),
        // Whether each chunk's mesh is the very one laid at `earlier`, taken again rather than made.
        taken = (label: string, earlier: string) => {
          const now = seen.get(label)!,
            then = seen.get(earlier)!,
            made = [...now.keys()].filter(
              (key) => now.get(key) !== then.get(key)
            );

          if (made.length > 0) {
            faults.push(
              `${topologyId}: ${label}: chunks ${made.join(
                ' '
              )} made again, not taken as at ${earlier}`
            );
          }
        };

      land.keepCities(keep);
      Object.assign(a, { city: cityA, improvements: [{ _: 'Road' }] });
      Object.assign(b, { city: cityB, improvements: [{ _: 'Road' }] });
      land.queueAll(0, 0);

      step('laid');
      press('hidden');
      press('shown');
      taken('shown', 'laid');
      press('hidden again');
      taken('hidden again', 'hidden');
      pressSlowly('shown slowly');
      taken('shown slowly', 'laid');
      pressSlowly('hidden slowly');
      taken('hidden slowly', 'hidden');

      // A field in A's chunk, too far from A for what's laid on A's square or round it to change, with the towns
      //  hidden: shown again, the chunk's made again with it.
      const nearA = new Set(
          neighbours(a.x, a.y)
            .flatMap(([x, y]) => [
              [x, y] as [number, number],
              ...neighbours(x, y),
            ])
            .flatMap(([x, y]) => [
              [x, y] as [number, number],
              ...neighbours(x, y),
            ])
            .map((at) => at.join())
        ),
        field = tiles.find(
          (tile) =>
            land.overlayKeyOf(tile.x, tile.y) === townChunk &&
            !nearA.has(`${tile.x},${tile.y}`) &&
            tile.improvements.length === 0
        );

      if (field === undefined) {
        faults.push(`${topologyId}: no square in A's chunk away from A`);
      } else {
        step('a field away from A', () => {
          field.improvements = [{ _: 'Irrigation' }];
          changed(field);
        });
      }

      press('shown, with the field');

      press('hidden, for the road');

      // A road built beside A, with the towns hidden: the chunk it's on is made again both ways.
      const beside = neighbours(a.x, a.y)
        .map(([x, y]) => tileAt(x, y))
        .find((tile) => tile.improvements.length === 0)!;

      step('a road beside A', () => {
        beside.improvements = [{ _: 'Road' }];
        changed(beside);
      });
      // A frame at a time: the road's chunk laid again, and the other town's taken, one a frame.
      pressSlowly('shown, with the road');
      press('hidden, with the road');
      taken('hidden, with the road', 'a road beside A');

      step('B grown', () => {
        b.city = { ...cityB, growth: { size: 9 } };
        changed(b);
      });
      press('shown, B grown');
      press('hidden, B grown');
      step('B destroyed', () => {
        b.city = null;
        changed(b);
      });
      press('shown, B destroyed');
      step('B founded again', () => {
        b.city = cityB;
        changed(b);
      });
      press('hidden, B founded again');

      // A kept as it was before a battle, the world's city gone, and let go.
      step('A kept', () => {
        kept.set(`${a.x},${a.y}`, cityA as unknown as Tile['city']);
        a.city = null;
        changed(a);
      });
      press('shown, A kept');
      step('A let go', () => {
        kept.delete(`${a.x},${a.y}`);
        changed(a);
      });
      press('hidden, A let go');
      step('A back', () => {
        a.city = cityA;
        changed(a);
      });
      press('shown, A back');

      // The land changed: in the chunk beside A's, and in A's, on a square none of whose neighbours is one of A's
      //  chunk's, then on one of its own.
      const ownSquares = tiles.filter(
          ({ x, y }) => land.overlayKeyOf(x, y) === townChunk
        ),
        touches = new Set(
          ownSquares.flatMap(({ x, y }) =>
            [[x, y] as [number, number], ...neighbours(x, y)].map((at) =>
              at.join()
            )
          )
        ),
        [au, av] = land.layout.centre(a.x, a.y),
        away = tiles
          .filter(({ x, y }) => !touches.has(`${x},${y}`) && x < b.x - 2)
          .sort((one, other) => {
            const [ou, ov] = land.layout.centre(one.x, one.y),
              [tu, tv] = land.layout.centre(other.x, other.y);

            return Math.hypot(ou - au, ov - av) - Math.hypot(tu - au, tv - av);
          })[0]!,
        own = ownSquares.find(
          (tile) =>
            tile !== a &&
            !neighbours(a.x, a.y).some(([x, y]) => tileAt(x, y) === tile)
        )!;

      step('land changed beside', () => {
        away.terrain = { _: 'Mountains', __: ['Mountains'], features: [] };
        changed(away);
      });
      press('hidden, land changed beside');
      press('shown, land changed beside');
      step('land changed in its chunk', () => {
        own.terrain = { _: 'Hills', __: ['Hills'], features: [] };
        changed(own);
      });
      press('hidden, land changed in its chunk');
      press('shown, land changed in its chunk');

      if (land.overlayKeyOf(away.x, away.y) === townChunk) {
        faults.push(`${topologyId}: the land changed beside is in A's chunk`);
      }
    }
  );

  expect(
    'the towns hidden and shown again, over and over: each chunk’s mesh taken again where nothing on it has changed, and every chunk as laid afresh, through roads, towns grown, destroyed, founded and kept, and the land changed, between presses, on every grid',
    faults.slice(0, 5),
    []
  );
}

// The land changed far from any town (a square seen for the first time, say): the towns' chunks keep what was laid on
//  them both ways, and `t` takes them again; the chunks near the change are laid afresh. On every grid.
{
  // Wide enough for several chunks either way round between the town and the change, on every grid.
  const width = 128,
    height = 4,
    faults: string[] = [];

  (['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
    (topologyId) => {
      const { tiles, land, laid, stage } = landOf(
          topologyId,
          width,
          height,
          (x, y) => ({
            terrain: (x * 7 + y * 3) % 9 === 0 ? 'Forest' : 'Grassland',
            improvements: (x + 2 * y) % 3 === 0 ? ['Road'] : [],
          })
        ),
        fresh = (shown: boolean) => {
          const other = new Land(
              new World({
                _: 'World',
                __: ['World', 'DataObject'],
                id: 'world',
                width,
                height,
                topologyId,
                tiles: tiles as never,
              })
            ),
            laidAfresh = new Map<string, OverlayMesh | null>();

          other.showTowns(shown, 0, 0);
          other.queueAll(0, 0);
          other.build(
            {
              setChunk: () => undefined,
              setOverlay: (i: number, j: number, mesh: OverlayMesh | null) =>
                void laidAfresh.set(`${i},${j}`, mesh),
            } as unknown as Stage,
            null
          );

          return laidAfresh;
        },
        town = tiles[1 * width + 4]!,
        // Half the world away, where it's furthest from the town both ways round.
        far = tiles[2 * width + 4 + width / 2]!,
        townChunk = land.overlayKeyOf(town.x, town.y);

      Object.assign(town, {
        city: { id: 'City-T', name: 'T', growth: { size: 8 } },
        improvements: [{ _: 'Road' }],
      });
      land.queueAll(0, 0);
      land.build(stage, null);
      land.showTowns(false, 0, 0);
      land.build(stage, null);

      const hidden = laid.get(townChunk);

      land.showTowns(true, 0, 0);
      land.build(stage, null);
      far.terrain = { _: 'Mountains', __: ['Mountains'], features: [] };
      land.changed([[far.x, far.y]], 0, 0);
      land.build(stage, null);

      const shownWrong = differing(laid, fresh(true));

      land.showTowns(false, 0, 0);
      land.build(stage, null);

      const hiddenWrong = differing(laid, fresh(false));

      if (
        land.overlayKeyOf(far.x, far.y) === townChunk ||
        shownWrong.length > 0 ||
        hiddenWrong.length > 0 ||
        laid.get(townChunk) !== hidden
      ) {
        faults.push(
          `${topologyId}: shown ${shownWrong.join(
            ' '
          )}, hidden ${hiddenWrong.join(' ')}, the town's chunk ${
            laid.get(townChunk) === hidden ? 'taken' : 'made again'
          }`
        );
      }
    }
  );

  expect(
    'the land changed far from any town: the town’s chunk taken again by `t` as it was laid, and every chunk as laid afresh, on every grid',
    faults,
    []
  );
}

// The towns hidden (`t`), on a city in woods: its square's trees keep clear of where a unit stands in front of where
//  its buildings are, as of the square's middle, and still grow on the rest of it. Nothing tall within a unit's stand
//  of that spot, for cities on every grid in forest, jungle and swamp: the world's, or one kept for a battle where the
//  world has none. Kept as none where the world has one, the spot's no city's, and some have trees there.
{
  const faults: string[] = [];
  let wooded = 0,
    crowded = 0;

  (['square', 'staggered-iso', 'hex-odd-r'] as TopologyId[]).forEach(
    (topologyId) =>
      ['Forest', 'Jungle', 'Swamp'].forEach((terrain) => {
        for (let n = 0; n < 4; n++) {
          const width = 12,
            height = 8,
            [cx, cy] = [3 + n * 2, 3 + (n % 2)],
            { tiles, land } = landOf(topologyId, width, height, () => ({
              terrain,
            })),
            town = tiles[cy * width + cx]!,
            [u, v] = land.layout.centre(cx, cy),
            // How many points stand taller than a small plant within `reach` of (`pu`, `pv`), as the square's chunk is
            //  laid afresh.
            tallNear = (pu: number, pv: number, reach: number): number => {
              const mesh = land.overlayOf(
                ...(land.overlayKeyOf(cx, cy).split(',').map(Number) as [
                  number,
                  number
                ])
              );
              let tall = 0;

              for (let at = 0; mesh && at < mesh.positions.length; at += 3) {
                const mu = mesh.positions[at]! + mesh.u,
                  mv = mesh.positions[at + 2]! + mesh.v;

                if (
                  Math.hypot(mu - pu, mv - pv) < reach &&
                  mesh.positions[at + 1]! - land.surfaceAt(mu, mv) > 0.04
                ) {
                  tall++;
                }
              }

              return tall;
            };

          Object.assign(town, {
            city: { id: `City-${n}`, name: `Wood ${n}`, growth: { size: 3 } },
            improvements: [{ _: 'Road' }],
          });
          land.showTowns(false, 0, 0);

          const city = town.city,
            inFront = tallNear(u, v + IN_FRONT_OF_CITY, 0.1),
            onSquare = tallNear(u, v, 0.45),
            // Kept for a battle (`keepCities`) as `kept` on the town's square, the world's as `world`.
            keptAs = (
              kept: Tile['city'] | undefined,
              world: Tile['city']
            ): number => {
              town.city = world;
              land.keepCities((x, y) =>
                x === cx && y === cy ? kept : undefined
              );

              return tallNear(u, v + IN_FRONT_OF_CITY, 0.1);
            },
            keptOnly = keptAs(city as Tile['city'], null);

          crowded += keptAs(null, city as Tile['city']) > 0 ? 1 : 0;
          wooded += onSquare > 0 ? 1 : 0;

          if (inFront > 0) {
            faults.push(`${topologyId} ${terrain} ${n}: ${inFront} in front`);
          }

          if (keptOnly > 0) {
            faults.push(
              `${topologyId} ${terrain} ${n}: ${keptOnly} in front, kept`
            );
          }
        }
      })
  );

  expect(
    'the towns hidden, a city in woods, the world’s or kept for a battle: nothing tall where a unit stands in front of its buildings, and the woods still on every square; kept as none, trees there on some',
    [faults.slice(0, 5), wooded, crowded > 0],
    [[], 36, true]
  );
}

// The towns hidden, a city's lot with a mine, specials and a hut on hills: each, and what grows there, is claimed clear
//  of where its unit stands in front of where its buildings are, as of its middle, on many squares, each turned its own
//  way.
{
  const crowding: string[] = [];

  for (let n = 0; n < 40; n++) {
    const at = place(n, 2),
      { taken } = layOverlay(
        {
          ...overlayFor(
            square(['Mine'], {
              terrain: 'Hills',
              features: ['Coal', 'Wine'],
              hut: true,
            }),
            []
          )!,
          front: true,
        },
        at,
        soup()
      ),
      front: [number, number] = [at.centre[0], at.centre[1] + IN_FRONT_OF_CITY],
      stand = taken.find(
        ([tu, tv]) => Math.hypot(tu - front[0], tv - front[1]) < 1e-9
      );

    if (stand === undefined || taken.length < 5) {
      crowding.push(`${n}: ${taken.length} claimed, the stand's ${stand}`);
    }

    taken
      .filter((claim) => claim !== stand)
      .forEach(([tu, tv, room]) => {
        if (
          stand !== undefined &&
          Math.hypot(tu - front[0], tv - front[1]) < stand[2] + room - 1e-9
        ) {
          crowding.push(`${n}: a claim at ${tu.toFixed(3)},${tv.toFixed(3)}`);
        }
      });
  }

  expect(
    'the towns hidden, a city’s lot with a mine, specials and a hut: each claimed clear of where its unit stands in front',
    crowding.slice(0, 5),
    []
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL townsHidden: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS townsHidden (${checks} checks)\n`);
