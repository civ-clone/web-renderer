// When the game's data is rebuilt (#344): `GameState`, as `GameSession` drives
// it, with its frame scheduler faked so the test says when a frame comes.
// Checks that during the player's turn each patch flush rebuilds at once; that
// while waiting for the turn the flushes coalesce to one rebuild per frame;
// that handing the turn over (`setWaiting(false)` then `update()`, as
// `turnStarted` does) drops the deferred rebuild and rebuilds once; that each
// update runs in the order the input handlers rely on (rebuild, tiles, then
// `onUpdated`) and tells the world whether its tiles were refilled; that a
// `PlayerTile` a patch carries is queued, and the square of a unit (#487) or a
// city (#578) whose look it changes (a field a plugin's unit mark reads too);
// that what changed reaches `DataChanges`, the owners of refs that have just
// arrived included, once per update; that a second `gameData` is the map later
// patches apply to, its size the prunes' new baseline; that the map is pruned
// on schedule and the pruned ids forgotten; and that the object count is kept
// as patches go, without counting the whole map (#480).

import GameState, {
  FrameScheduler,
  GameStateTiles,
} from '@civ-clone/ui-client/game/GameState';
import DataChanges from '@civ-clone/ui-client/lib/DataChanges';
import unitMarks from '@civ-clone/ui-client/lib/unitMarks';
import IncrementalReconstituter from '@civ-clone/ui-client/lib/IncrementalReconstituter';
import { ObjectMap, PlainObject } from '@civ-clone/core-data-object/DataObject';
import { DataPatch, Tile } from '@civ-clone/ui-protocol/types';

const failures: string[] = [];
let checks = 0,
  finished = false;

const check = (description: string, passed: boolean): void => {
  checks++;

  if (!passed) {
    failures.push(description);
  }
};

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL game-state: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

const ref = (id: string) => ({ '#ref': id });

const unit = (id: string, moves = 1): PlainObject => ({
  _: 'Unit',
  id,
  moves,
});

const playerTile = (id: string, x: number): PlainObject => ({
  _: 'PlayerTile',
  id,
  x,
  y: 0,
});

// A player with a world of two tiles and two units, on `turn`. `junk` ids
// nothing refers to make the map big enough to prune.
const makeMap = (turn = 1, junk = 0): ObjectMap => {
  const objects: ObjectMap['objects'] = {
    'Player-1': {
      _: 'Player',
      id: 'Player-1',
      actions: [],
      units: [ref('Unit-1'), ref('Unit-2')],
      world: ref('World-1'),
    },
    'World-1': {
      _: 'PlayerWorld',
      id: 'World-1',
      tiles: [ref('Tile-1'), ref('Tile-2')],
    },
    'Tile-1': playerTile('Tile-1', 0),
    'Tile-2': playerTile('Tile-2', 1),
    'Unit-1': unit('Unit-1'),
    'Unit-2': unit('Unit-2'),
    'Turn-1': { _: 'Turn', id: 'Turn-1', value: turn },
  };

  for (let i = 0; i < junk; i++) {
    objects[`Junk-${i}`] = { _: 'Junk', id: `Junk-${i}` };
  }

  return {
    hierarchy: { player: ref('Player-1'), turn: ref('Turn-1') },
    objects,
  };
};

const update = (
  id: string,
  hierarchy: PlainObject,
  objects: PlainObject = {}
): DataPatch => ({
  [id]: { type: 'update', value: { hierarchy, objects } },
});

const moves = (id: string, value: number): DataPatch =>
  update(id, unit(id, value));

// Frames run only when the test says so.
class TestFrames implements FrameScheduler {
  #next = 1;
  #pending = new Map<number, () => void>();
  requested = 0;
  cancelled = 0;

  request(callback: () => void): number {
    const handle = this.#next++;

    this.#pending.set(handle, callback);
    this.requested++;

    return handle;
  }

  cancel(handle: number): void {
    if (this.#pending.delete(handle)) {
      this.cancelled++;
    }
  }

  pending(): number {
    return this.#pending.size;
  }

  run(): void {
    const callbacks = [...this.#pending.values()];

    this.#pending.clear();

    callbacks.forEach((callback) => callback());
  }
}

// What the world and the map are told, in order, with what `onUpdated` sees.
type Setup = {
  changes: DataChanges;
  events: string[];
  frames: TestFrames;
  objectMap: ObjectMap;
  queued: Tile[];
  reconstituter: IncrementalReconstituter;
  state: GameState;
  tilesChanged: boolean[];
  updates: () => number;
};

const setup = (objectMap = makeMap()): Setup => {
  const changes = new DataChanges(),
    events: string[] = [],
    frames = new TestFrames(),
    queued: Tile[] = [],
    reconstituter = new IncrementalReconstituter(),
    tilesChanged: boolean[] = [],
    tiles: GameStateTiles = {
      queueTile: (tile) => queued.push(tile),
      setTiles: (tiles, changed) => {
        events.push(`setTiles:${tiles.length}`);
        tilesChanged.push(changed);
      },
    };

  let updates = 0;

  const state = new GameState(objectMap, {
    changes,
    frames,
    reconstituter,
    tiles,
  });

  state.onUpdated(() => {
    updates++;
    events.push('updated');
  });

  return {
    changes,
    events,
    frames,
    objectMap,
    queued,
    reconstituter,
    state,
    tilesChanged,
    updates: () => updates,
  };
};

const unitMoves = (state: GameState, id: string): number | undefined =>
  (state.data().player.units as PlainObject[]).find((unit) => unit.id === id)
    ?.moves;

// The first rebuild, and the first update.
{
  const { events, state, tilesChanged, updates } = setup();

  check(
    'the data is built on construction',
    state.data().player.id === 'Player-1'
  );
  check(
    'nothing is updated on construction',
    updates() === 0 && events.length === 0
  );

  state.update();

  check('update runs onUpdated once', updates() === 1);
  check(
    'the world is told its tiles, then onUpdated runs',
    events.join(',') === 'setTiles:2,updated'
  );
  check(
    'the tiles are not refilled when nothing changed',
    tilesChanged[0] === false
  );
  check('the turn is read', state.currentTurn() === 1);
  check(
    'the object count is read',
    state.currentObjectCount() === Object.keys(makeMap().objects).length
  );
}

// During the player's turn: each flush rebuilds at once.
{
  const { frames, state, updates } = setup();

  state.update();

  state.applyPatches([moves('Unit-1', 0)]);

  check('a flush rebuilds at once', updates() === 2);
  check('the rebuild has the patch', unitMoves(state, 'Unit-1') === 0);

  state.applyPatches([moves('Unit-2', 0)]);

  check('the next flush rebuilds at once too', updates() === 3);
  check('and has its patch', unitMoves(state, 'Unit-2') === 0);
  check('no frame is asked for', frames.requested === 0);
}

// While waiting: flushes coalesce to one rebuild per frame.
{
  const { frames, state, updates } = setup();

  state.update();

  // `turnEnded`.
  state.setWaiting(true);
  state.update();

  check('waiting', state.waiting());
  check('turnEnded updates at once', updates() === 2);

  state.applyPatches([moves('Unit-1', 0)]);
  state.applyPatches([moves('Unit-2', 0)]);
  state.applyPatches([moves('Unit-1', 2)]);

  check('no rebuild before the frame', updates() === 2);
  check('the data is as it was', unitMoves(state, 'Unit-1') === 1);
  check('one frame for three flushes', frames.requested === 1);

  frames.run();

  check('one rebuild in the frame', updates() === 3);
  check(
    'the rebuild has every flush',
    unitMoves(state, 'Unit-1') === 2 && unitMoves(state, 'Unit-2') === 0
  );

  state.applyPatches([moves('Unit-2', 3)]);

  check('the next flush asks for the next frame', frames.requested === 2);

  frames.run();

  check(
    'and rebuilds in it',
    updates() === 4 && unitMoves(state, 'Unit-2') === 3
  );
}

// `turnStarted` drops the deferred rebuild and rebuilds at once.
{
  const { frames, state, updates } = setup();

  state.update();
  state.setWaiting(true);
  state.update();

  state.applyPatches([moves('Unit-1', 0)]);

  check('a rebuild is deferred', frames.pending() === 1);

  // `turnStarted`.
  state.setWaiting(false);

  check('not waiting', !state.waiting());
  check(
    'the deferred rebuild is dropped',
    frames.pending() === 0 && frames.cancelled === 1
  );

  state.update();

  check('turnStarted rebuilds once', updates() === 3);
  check('with the patches that were waiting', unitMoves(state, 'Unit-1') === 0);

  frames.run();

  check('and not again next frame', updates() === 3);
}

// `dispose` drops a deferred rebuild.
{
  const { frames, state, updates } = setup();

  state.setWaiting(true);
  state.applyPatches([moves('Unit-1', 0)]);
  state.dispose();
  frames.run();

  check(
    'dispose drops the deferred rebuild',
    frames.pending() === 0 && updates() === 0
  );
}

// The world's tiles and the tiles a patch carries.
{
  const { queued, state, tilesChanged } = setup();

  state.update();
  state.applyPatches([moves('Unit-1', 0)]);

  check(
    'a patch that leaves the world alone does not refill its tiles',
    tilesChanged[1] === false
  );

  // As a tile newly seen arrives: the world re-sent, with the tile.
  state.applyPatches([
    update(
      'World-1',
      {
        _: 'PlayerWorld',
        id: 'World-1',
        tiles: [ref('Tile-1'), ref('Tile-2'), ref('Tile-3')],
      },
      { 'Tile-3': playerTile('Tile-3', 2) }
    ),
  ]);

  check('a re-sent world refills its tiles', tilesChanged[2] === true);
  check(
    'the new tile is in the data',
    state.data().player.world.tiles.length === 3
  );
  check(
    "the patch's PlayerTile is queued",
    queued.length === 1 && queued[0].id === 'Tile-3'
  );
}

// The square of a unit a patch changes the look of is queued, though no tile
// comes with it (#487).
{
  // A unit the map draws, as the worker sends it: its tile and the rest as refs.
  const warrior = (
    id: string,
    {
      tile = 'Tile-1',
      busy = null as PlainObject | null,
      improvements = [] as PlainObject[],
      moves = 1,
    } = {}
  ): PlainObject => ({
    _: 'Warrior',
    __: ['Warrior', 'Fortifiable', 'Land', 'Unit', 'Buildable', 'DataObject'],
    id,
    busy,
    improvements,
    moves,
    player: ref('Player-1'),
    tile: ref(tile),
  });

  // As the worker sends an object: a ref to itself, with the object in the
  // side-table.
  const sent = (
    id: string,
    hierarchy: PlainObject,
    objects: PlainObject = {}
  ): DataPatch => update(id, ref(id), { [id]: hierarchy, ...objects });

  const objectMap = makeMap();

  objectMap.objects['Unit-1'] = warrior('Unit-1', {
    busy: { _: 'Fortifying' },
  });
  objectMap.objects['Unit-2'] = warrior('Unit-2');

  const { queued, state } = setup(objectMap),
    queuedIds = (): string =>
      queued
        .splice(0)
        .map((tile) => tile.id)
        .join(',');

  state.update();

  // Its moves are new each turn; the map draws none of it.
  state.applyPatches([
    sent('Unit-1', warrior('Unit-1', { busy: { _: 'Fortifying' }, moves: 0 })),
  ]);

  check('a unit that looks the same queues nothing', queuedIds() === '');

  // The start of the turn: the player re-sent, the unit fortified in its
  // side-table, the map as refs.
  state.applyPatches([
    sent('Player-1', objectMap.objects['Player-1'] as PlainObject, {
      'Unit-1': warrior('Unit-1', {
        busy: { _: 'Fortified' },
        improvements: [ref('Fortified-1')],
      }),
      'Fortified-1': { _: 'Fortified', id: 'Fortified-1' },
      'Unit-2': warrior('Unit-2', { moves: 0 }),
    }),
  ]);

  check(
    'a unit that has fortified queues its square',
    queuedIds() === 'Tile-1'
  );

  // On its own, as a unit woken by an enemy is sent.
  state.applyPatches([sent('Unit-1', warrior('Unit-1'))]);

  check('a unit on its own queues its square', queuedIds() === 'Tile-1');

  // A field a game's plugin marks the unit from (`unitMarks`), changed alone: unwatched until a mark reads it.
  const experienced = (owed: number): PlainObject => ({
    ...warrior('Unit-1'),
    experience: { xp: 5, next: 10, owed },
  });

  state.applyPatches([sent('Unit-1', experienced(1))]);

  check(
    'a field no mark reads, changed alone, queues nothing',
    queuedIds() === ''
  );

  const unregister = unitMarks.register('test-owed', {
    order: 1,
    mark: () => null,
    reads: ['experience'],
  });

  try {
    state.applyPatches([sent('Unit-1', experienced(0))]);

    check(
      'a field a mark reads, changed alone, queues its square',
      queuedIds() === 'Tile-1'
    );
  } finally {
    unregister();
  }

  state.applyPatches([sent('Unit-1', warrior('Unit-1'))]);
  queuedIds();

  // A unit moved queues where it was as well as where it is.
  state.applyPatches([sent('Unit-2', warrior('Unit-2', { tile: 'Tile-2' }))]);

  check('a unit moved queues both squares', queuedIds() === 'Tile-2,Tile-1');

  // A new unit, as one a city builds arrives at the start of the turn.
  const count = state.currentObjectCount();

  state.applyPatches([
    sent(
      'Player-1',
      {
        ...(objectMap.objects['Player-1'] as PlainObject),
        units: [ref('Unit-1'), ref('Unit-2'), ref('Unit-3')],
      },
      { 'Unit-3': warrior('Unit-3', { tile: 'Tile-2' }) }
    ),
  ]);

  check('a new unit queues its square', queuedIds() === 'Tile-2');
  check(
    'the new unit is in the data',
    (state.data().player.units as PlainObject[]).length === 3
  );

  // A new object sent as a ref to itself, then itself in the side-table, is
  // one object (#480).
  state.applyPatches([sent('Unit-4', warrior('Unit-4', { tile: 'Tile-2' }))]);

  check(
    'an object sent as a ref to itself is counted once',
    state.currentObjectCount() === count + 2
  );
  check('and queues its square', queuedIds() === 'Tile-2');

  // What isn't a unit queues nothing of its own.
  state.applyPatches([
    sent('Turn-1', {
      _: 'Turn',
      id: 'Turn-1',
      value: 2,
      tile: ref('Tile-1'),
    }),
  ]);

  check('what is not a unit queues nothing', queuedIds() === '');
}

// The square of a city a patch changes the look of is queued, though no tile
// comes with it (#578): its size, its owner, its name, or civil disorder. The
// worker sends the tile with each of these today; the map relies on that only
// for a city changing hands to or from the player, which changes its id.
{
  // Your own city, as the worker sends it: its size in its growth, which goes
  // in the side-table with it, and its square and owner as refs.
  const city = (
    id: string,
    {
      build = undefined as PlainObject | undefined,
      civilDisorderDeclared = false,
      name = 'Rome',
      player = 'Player-1',
      yields = [] as PlainObject[],
    } = {}
  ): PlainObject => ({
    _: 'City',
    __: ['City', 'DataObject'],
    id,
    ...(build ? { build } : {}),
    civilDisorderDeclared,
    growth: ref(`${id}-growth`),
    name,
    player: ref(player),
    tile: ref('Tile-1'),
    yields,
  });

  const growth = (id: string, size: number): PlainObject => ({
    _: 'CityGrowth',
    __: ['CityGrowth', 'DataObject'],
    id: `${id}-growth`,
    size,
  });

  // A rival's city, the stand-in the player is sent: its size inline.
  const rivalCity = (
    id: string,
    { size = 3, player = 'Player-2' } = {}
  ): PlainObject => ({
    _: 'City',
    __: ['City', 'DataObject'],
    id,
    civilDisorderDeclared: false,
    growth: { size },
    name: 'Babylon',
    player: ref(player),
    tile: ref('Tile-2'),
  });

  const sent = (
    id: string,
    hierarchy: PlainObject,
    objects: PlainObject = {}
  ): DataPatch => update(id, ref(id), { [id]: hierarchy, ...objects });

  const objectMap = makeMap();

  Object.assign(objectMap.objects, {
    'City-1': city('City-1'),
    'City-1-growth': growth('City-1', 1),
    'City-2': rivalCity('City-2'),
    'Player-2': { _: 'Player', id: 'Player-2' },
  });
  (objectMap.objects['Player-1'] as PlainObject).cities = [ref('City-1')];

  const { queued, state } = setup(objectMap),
    queuedIds = (): string =>
      queued
        .splice(0)
        .map((tile) => tile.id)
        .join(',');

  state.update();

  // Sent again with its yields, which the engine makes anew each time: the map's own layers look the same, but the new
  //  interface's banner (#747) reads its turns from them.
  state.applyPatches([
    sent('City-1', city('City-1', { yields: [ref('Food-1')] }), {
      'City-1-growth': growth('City-1', 1),
      'Food-1': { _: 'Food', id: 'Food-1', value: 2 },
    }),
  ]);

  check(
    'your city sent again queues its square, for its banner',
    queuedIds() === 'Tile-1'
  );

  state.applyPatches([sent('City-2', rivalCity('City-2'))]);

  check(
    "a rival's city that looks the same queues nothing",
    queuedIds() === ''
  );

  // M2c: a rival's city in a later era's style (Civ2) is drawn again.
  state.applyPatches([
    sent('City-2', {
      ...rivalCity('City-2'),
      style: { era: 'industrial', people: 'industrial', larger: false },
    }),
  ]);

  check(
    "a rival's city whose style changes queues its square",
    queuedIds() === 'Tile-2'
  );

  state.applyPatches([sent('City-2', rivalCity('City-2'))]);
  queuedIds();

  // #688: a rival's city that builds walls, or loses them, is drawn again.
  state.applyPatches([
    sent('City-2', { ...rivalCity('City-2'), walled: true }),
  ]);

  check(
    "a rival's city walled now queues its square",
    queuedIds() === 'Tile-2'
  );

  state.applyPatches([sent('City-2', rivalCity('City-2'))]);

  check(
    "a rival's city that's lost its walls queues its square",
    queuedIds() === 'Tile-2'
  );

  // #1819: a plugin's field on a rival's city, such as its religion, that a plugin's map layer draws.
  state.applyPatches([
    sent('City-2', { ...rivalCity('City-2'), religion: { follows: 'Islam' } }),
  ]);

  check(
    "a rival's city with a plugin's field changed queues its square",
    queuedIds() === 'Tile-2'
  );

  state.applyPatches([
    sent('City-2', { ...rivalCity('City-2'), religion: { follows: 'Islam' } }),
  ]);

  check(
    "a rival's city sent again unchanged, plugin's field and all, queues nothing",
    queuedIds() === ''
  );

  state.applyPatches([sent('City-2', rivalCity('City-2'))]);
  queuedIds();

  // #1975: the land a city claims (`territory`), which the maps draw borders round: a rival's or your own changed
  //  queues the city's square, from which the maps read it again.
  state.applyPatches([
    sent('City-2', { ...rivalCity('City-2'), territory: [{ x: 1, y: 0 }] }),
  ]);

  const rivalClaimed = queuedIds();

  state.applyPatches([
    sent('City-1', { ...city('City-1'), territory: [{ x: 0, y: 0 }] }),
  ]);

  check(
    "a rival's city's or your own city's land claimed queues its square",
    rivalClaimed === 'Tile-2' && queuedIds() === 'Tile-1'
  );

  state.applyPatches([sent('City-2', rivalCity('City-2'))]);
  state.applyPatches([sent('City-1', city('City-1'))]);
  queuedIds();

  // M2c: what your city's squares yield it (Civ2's `squareYields`) changes, a Harbour say: the squares it works are
  //  drawn again, as their yield icons show it; sent again the same, only its own square, for its banner.
  const yielding = (food: number): PlainObject => ({
    ...city('City-1'),
    tilesWorked: [ref('Tile-2')],
    squareYields: [{ x: 1, y: 0, yields: [{ _: 'Food', value: food }] }],
  });

  state.applyPatches([sent('City-1', yielding(1))]);
  queuedIds();
  state.applyPatches([sent('City-1', yielding(2))]);

  check(
    "your city's figures for its squares changed queues the squares it works",
    queuedIds().split(',').sort().join(',') === 'Tile-1,Tile-2'
  );

  state.applyPatches([sent('City-1', yielding(2))]);

  check(
    'the same figures again queue only its own square',
    queuedIds() === 'Tile-1'
  );

  // Its worker made a specialist and its figures changed (a Harbour sold, say): the square it worked is drawn again
  //  too, as its icons showed what the city no longer gets.
  state.applyPatches([
    sent('City-1', {
      ...yielding(3),
      tilesWorked: [],
    }),
  ]);

  check(
    'the squares it worked before are queued with the ones it works now',
    queuedIds().split(',').sort().join(',') === 'Tile-1,Tile-2'
  );

  state.applyPatches([sent('City-1', city('City-1'))]);
  queuedIds();

  // What the new interface's banner shows of your own city (#747): what it builds and how far along,
  //  each sent on its own, without the city.
  const cityBuild = (building: string | null): PlainObject => ({
    _: 'CityBuild',
    __: ['CityBuild', 'DataObject'],
    id: 'City-1-build',
    building: building === null ? null : { item: { _: building } },
    progress: ref('City-1-progress'),
  });

  state.applyPatches([
    sent(
      'City-1',
      city('City-1', { build: ref('City-1-build'), yields: [ref('Food-1')] }),
      {
        'City-1-growth': growth('City-1', 1),
        'City-1-build': cityBuild(null),
        'City-1-progress': {
          _: 'BuildProgress',
          id: 'City-1-progress',
          value: 0,
        },
      }
    ),
  ]);
  state.update();
  queuedIds();

  state.applyPatches([sent('City-1-build', cityBuild('Warriors'))]);

  check(
    "a city's production chosen, on its own, queues its square",
    queuedIds() === 'Tile-1'
  );

  state.applyPatches([
    sent('City-1-progress', {
      _: 'BuildProgress',
      id: 'City-1-progress',
      value: 4,
    }),
  ]);

  check(
    "a city's progress on its own queues its square",
    queuedIds() === 'Tile-1'
  );

  state.applyPatches([sent('Unit-9', { _: 'Food', id: 'Unit-9', value: 3 })]);

  check("what isn't your city's queues nothing", queuedIds() === '');

  // It grows: the city in full, its growth in the side-table.
  state.applyPatches([
    sent('City-1', city('City-1'), { 'City-1-growth': growth('City-1', 2) }),
  ]);

  check('a city that grows queues its square', queuedIds() === 'Tile-1');

  // Its growth ahead of it in the side-table.
  state.applyPatches([
    update('City-1', ref('City-1'), {
      'City-1-growth': growth('City-1', 1),
      'City-1': city('City-1'),
    }),
  ]);

  check(
    'a city that shrinks queues its square, its growth sent first',
    queuedIds() === 'Tile-1'
  );

  // Its growth on its own.
  state.applyPatches([sent('City-1-growth', growth('City-1', 2))]);

  check(
    "a city's growth on its own queues the city's square",
    queuedIds() === 'Tile-1'
  );
  check(
    'and the size is in the data',
    (state.data().player.cities as PlainObject[])[0].growth.size === 2
  );

  state.applyPatches([
    sent('City-1', city('City-1', { civilDisorderDeclared: true })),
  ]);

  check('a city in disorder queues its square', queuedIds() === 'Tile-1');

  // Each change below keeps the disorder, so each check pins its own field.
  state.applyPatches([
    sent(
      'City-1',
      city('City-1', { civilDisorderDeclared: true, name: 'Roma' })
    ),
  ]);

  check('a city renamed queues its square', queuedIds() === 'Tile-1');

  // Captured: its owner, and so its colours, change, and with them the list
  // its name is looked up in.
  state.applyPatches([
    sent(
      'City-1',
      city('City-1', {
        civilDisorderDeclared: true,
        name: 'Roma',
        player: 'Player-2',
      })
    ),
  ]);

  check('a city captured queues its square', queuedIds() === 'Tile-1');

  // A rival's city grows, then is captured by the player.
  state.applyPatches([sent('City-2', rivalCity('City-2', { size: 4 }))]);

  check(
    "a rival's city that grows queues its square",
    queuedIds() === 'Tile-2'
  );

  state.applyPatches([
    sent('City-2', rivalCity('City-2', { size: 4, player: 'Player-1' })),
  ]);

  check("a rival's city captured queues its square", queuedIds() === 'Tile-2');

  // A new city, as one founded arrives.
  state.applyPatches([
    sent(
      'Player-1',
      {
        ...(objectMap.objects['Player-1'] as PlainObject),
        cities: [ref('City-1'), ref('City-3')],
      },
      {
        'City-3': { ...city('City-3'), tile: ref('Tile-2') },
        'City-3-growth': growth('City-3', 1),
      }
    ),
  ]);

  check('a new city queues its square', queuedIds() === 'Tile-2');
}

// What changed reaches `DataChanges`.
{
  const { changes, state } = setup();
  const woken: string[] = [];

  changes.watch(
    () => ['Unit-1'],
    () => woken.push('Unit-1')
  );
  changes.watch(
    () => ['Unit-2'],
    () => woken.push('Unit-2')
  );

  state.update();
  changes.notify(state.data());

  check('nothing wakes for an update with no changes', woken.length === 0);

  state.applyPatches([moves('Unit-1', 0)]);
  changes.notify(state.data());

  check('a changed id wakes its watcher alone', woken.join(',') === 'Unit-1');

  // What one update collected is not collected again by the next.
  woken.length = 0;
  state.update();
  changes.notify(state.data());

  check(
    'the next update, with nothing changed, wakes nobody',
    woken.length === 0
  );

  woken.length = 0;

  state.setWaiting(true);
  state.applyPatches([moves('Unit-1', 2)]);
  state.applyPatches([moves('Unit-2', 2)]);
  changes.notify(state.data());

  check('nothing before the deferred rebuild', woken.length === 0);

  state.setWaiting(false);
  state.update();
  changes.notify(state.data());

  check(
    'the coalesced rebuild wakes both',
    woken.join(',') === 'Unit-1,Unit-2'
  );

  woken.length = 0;

  state.replace(makeMap(2));
  changes.notify(state.data());

  check(
    'a replaced map wakes every watcher',
    woken.join(',') === 'Unit-1,Unit-2'
  );
}

// The owner of a ref that has just arrived wakes too: the patch names only
//  the id that arrived, and the rebuild's `filledIds` adds the owner.
{
  const objectMap = makeMap();

  (objectMap.objects['Player-1'] as PlainObject).units = [
    ref('Unit-1'),
    ref('Unit-2'),
    ref('Unit-3'),
  ];

  // The ref missing until it arrives is logged by the rebuild; here it is expected.
  const consoleError = console.error;

  console.error = () => {};

  const { changes, state } = setup(objectMap),
    woken: string[] = [];

  console.error = consoleError;

  changes.watch(
    () => ['Player-1'],
    () => woken.push('Player-1')
  );

  state.update();
  changes.notify(state.data());
  state.applyPatches([update('Unit-3', unit('Unit-3'))]);
  changes.notify(state.data());

  check(
    'a ref arriving wakes the watcher of the object that holds it',
    woken.join(',') === 'Player-1' &&
      (state.data().player.units as PlainObject[]).length === 3
  );
}

// A second `gameData`: later patches apply to the map it brought.
{
  const { frames, objectMap, state, updates } = setup();

  state.update();

  const replacement = makeMap(2);

  (replacement.objects['Unit-1'] as PlainObject).moves = 7;

  state.replace(replacement);

  check('replace updates once', updates() === 2);
  check(
    "the data is the new map's",
    state.currentTurn() === 2 && unitMoves(state, 'Unit-1') === 7
  );

  state.applyPatches([moves('Unit-2', 0)]);

  check('a patch after it rebuilds at once', updates() === 3);
  check(
    'the patch applies to the new map',
    (replacement.objects['Unit-2'] as PlainObject).moves === 0
  );
  check(
    'and not to the old one',
    (objectMap.objects['Unit-2'] as PlainObject).moves === 1
  );
  check(
    'the new map is not undone by the patch',
    state.currentTurn() === 2 && unitMoves(state, 'Unit-1') === 7
  );
  check('the patch is in the data', unitMoves(state, 'Unit-2') === 0);

  // And so does one deferred while waiting.
  state.setWaiting(true);
  state.applyPatches([moves('Unit-1', 3)]);
  frames.run();

  check(
    'a deferred rebuild after it keeps the new map',
    state.currentTurn() === 2 &&
      unitMoves(state, 'Unit-1') === 3 &&
      unitMoves(state, 'Unit-2') === 0
  );
}

// The prune: every 5th turn over 5,000 objects, and the pruned ids forgotten.
{
  const objectMap = makeMap(4, 5000),
    { reconstituter, state } = setup(objectMap),
    size = Object.keys(objectMap.objects).length;

  state.update();

  check('not pruned on turn 4', Object.keys(objectMap.objects).length === size);
  check('Unit-2 is tracked', reconstituter.trackedIds().has('Unit-2'));

  // Turn 5, and the player loses Unit-2.
  state.applyPatches([
    update('Turn-1', { _: 'Turn', id: 'Turn-1', value: 5 }),
    update('Player-1', {
      _: 'Player',
      id: 'Player-1',
      actions: [],
      units: [ref('Unit-1')],
      world: ref('World-1'),
    }),
  ]);

  check('pruned on turn 5', !('Junk-0' in objectMap.objects));
  check('the lost unit is pruned', !('Unit-2' in objectMap.objects));
  check('what is reachable is kept', 'Unit-1' in objectMap.objects);
  check(
    'the pruned unit is forgotten',
    !reconstituter.trackedIds().has('Unit-2')
  );
  check('the turn is counted', state.currentTurn() === 5);
  check(
    'the count is the one the prune was decided on',
    state.currentObjectCount() === size
  );
  check(
    'the data still holds the player',
    (state.data().player.units as PlainObject[]).length === 1
  );
}

// The object count is kept as patches add objects and prunes take them out,
// not counted on every update (#480): a late game's map holds ~120k.
{
  const objectMap = makeMap();
  let enumerations = 0;

  objectMap.objects = new Proxy(objectMap.objects, {
    ownKeys: (target) => {
      enumerations++;

      return Reflect.ownKeys(target);
    },
  });

  const { state } = setup(objectMap),
    size = Object.keys(makeMap().objects).length;

  state.update();
  enumerations = 0;

  state.applyPatches([
    moves('Unit-1', 0),
    update('Unit-3', unit('Unit-3')),
    // The player loses Unit-2.
    update('Player-1', {
      _: 'Player',
      id: 'Player-1',
      actions: [],
      units: [ref('Unit-1')],
      world: ref('World-1'),
    }),
  ]);

  check('a patch does not enumerate the map', enumerations === 0);
  check(
    'a new object is counted, and one no longer referred to is still held',
    state.currentObjectCount() === size + 1
  );

  state.applyPatches([
    update(
      'Player-1',
      {
        _: 'Player',
        id: 'Player-1',
        actions: [],
        units: [ref('Unit-1'), ref('Unit-4'), ref('Unit-5')],
        world: ref('World-1'),
      },
      {
        'Unit-4': unit('Unit-4'),
        'Unit-5': unit('Unit-5'),
        'Unit-1': unit('Unit-1'),
      }
    ),
  ]);

  check(
    "a side-table's new objects are counted",
    state.currentObjectCount() === size + 3
  );
  check('nor does the next patch', enumerations === 0);

  state.replace(makeMap());

  check('a replaced map is counted', state.currentObjectCount() === size);
}

// A second `gameData` is measured from afresh: a much bigger map than the
// first is not pruned for having grown, as the first is not.
{
  const { state } = setup(makeMap(1)),
    replacement = makeMap(1, 6000);

  state.update();
  state.replace(replacement);

  check(
    'a replaced map is not pruned for being bigger than the one it replaced',
    'Junk-0' in replacement.objects
  );

  // It still grows from there: half as big again, and it is pruned.
  state.applyPatches([
    update(
      'Player-1',
      { ...(replacement.objects['Player-1'] as PlainObject) },
      Object.fromEntries(
        [...Array(3100).keys()].map((i) => [
          `Extra-${i}`,
          { _: 'Junk', id: `Extra-${i}` },
        ])
      )
    ),
  ]);

  check(
    'it is pruned once it grows by half from there',
    !('Junk-0' in replacement.objects)
  );
}

// After a prune, the next update counts what the prune left.
{
  const objectMap = makeMap(4, 5000),
    { state } = setup(objectMap);

  state.update();
  state.applyPatches([update('Turn-1', { _: 'Turn', id: 'Turn-1', value: 5 })]);
  state.applyPatches([moves('Unit-1', 0)]);

  check(
    'the count after a prune is what is left',
    state.currentObjectCount() === Object.keys(objectMap.objects).length
  );
}

// D9: a player's age, which the map draws their cities in, and how much of it and the ages before it they know, read
//  from the city's square as the map is handed it (`city.player.era`, `eraShares`). Ours goes as an update of that key
//  alone, with our city's square in the same batch, as the worker sends them; a rival's on its stand-in, inline with
//  its city's square.
{
  const objectMap = makeMap(),
    city = (id: string, player: string, tile: string): PlainObject => ({
      _: 'City',
      __: ['City', 'DataObject'],
      id,
      civilDisorderDeclared: false,
      growth: { size: 1 },
      name: id,
      player: ref(player),
      tile: ref(tile),
    }),
    square = (id: string, x: number, cityId: string): PlainObject => ({
      ...playerTile(id, x),
      city: ref(cityId),
    }),
    rival = (era: string): PlainObject => ({
      _: 'Player',
      __: ['Player', 'DataObject'],
      id: 'Player-2',
      era,
    });

  Object.assign(objectMap.objects, {
    'City-1': city('City-1', 'Player-1', 'Tile-1'),
    'City-2': city('City-2', 'Player-2', 'Tile-2'),
    'Player-2': rival('ancient'),
    'Tile-1': square('Tile-1', 0, 'City-1'),
    'Tile-2': square('Tile-2', 1, 'City-2'),
  });
  Object.assign(objectMap.objects['Player-1'] as PlainObject, {
    cities: [ref('City-1')],
    era: 'ancient',
  });

  const { queued, state } = setup(objectMap),
    // Each square queued, and the era of the city on it as the map reads it once the update's done: from the world's
    //  tiles, as it redraws a square queued from those (`MapView3D#takeTiles`).
    eras = (): string => {
      state.update();

      return queued
        .splice(0)
        .map(({ id }) => {
          const tile = (state.data().player.world.tiles as PlainObject[]).find(
            (worldTile) => worldTile.id === id
          );

          return `${id} ${tile?.city?.player?.era} ${JSON.stringify(
            tile?.city?.player?.eraShares ?? null
          )}`;
        })
        .join(', ');
    };

  state.update();
  queued.splice(0);

  state.applyPatches([
    {
      'Player-1': {
        type: 'update',
        index: 'era',
        value: { hierarchy: 'classical', objects: {} },
      },
    },
    update('Tile-1', ref('Tile-1'), {
      'Tile-1': square('Tile-1', 0, 'City-1'),
    }),
  ]);
  check(
    "our age sent as that key alone, with our city's square: the map reads the city in it",
    eras() === 'Tile-1 classical null'
  );

  // How much of its age and those before it ours knows (`eraShares`), sent as that key alone with our city's square,
  //  as an advance further through our age sends it: the map reads the city with it.
  state.applyPatches([
    {
      'Player-1': {
        type: 'update',
        index: 'eraShares',
        value: { hierarchy: { ancient: 1, classical: 0.3 }, objects: {} },
      },
    },
    update('Tile-1', ref('Tile-1'), {
      'Tile-1': square('Tile-1', 0, 'City-1'),
    }),
  ]);
  check(
    "how much of the ages we know sent as that key alone, with our city's square: the map reads the city with it",
    eras() === 'Tile-1 classical {"ancient":1,"classical":0.3}'
  );

  state.applyPatches([
    update('Tile-2', ref('Tile-2'), {
      'Tile-2': square('Tile-2', 1, 'City-2'),
      'City-2': city('City-2', 'Player-2', 'Tile-2'),
      'Player-2': rival('medieval'),
    }),
  ]);
  check(
    "a rival's age on its stand-in, inline with its city's square: the map reads the city in it",
    eras() === 'Tile-2 medieval null'
  );
}

// A landmark (`overlay/landmarks.ts`): our city's buildings, which the 3D map draws its palace, temple, marketplace and
//  factory from, read from its square as the map is handed it. The worker sends our city in full at the hand-over, as
//  it does once its build is complete, and when a capital's lost or won (`playerKey`'s cities); its square is queued
//  with it, built or lost, for the map to lay it again. Two rules queue it, either enough: `drawnCity`, which
//  compares its buildings, and the banners', which queue our city's square whenever it's sent; this pins what they
//  come to, not which.
{
  const objectMap = makeMap(),
    city = (buildings: string[]): PlainObject => ({
      _: 'City',
      __: ['City', 'DataObject'],
      id: 'City-1',
      civilDisorderDeclared: false,
      growth: { size: 1 },
      improvements: buildings.map((name) => ref(`${name}-1`)),
      name: 'City-1',
      player: ref('Player-1'),
      tile: ref('Tile-1'),
    }),
    buildings = (names: string[]): PlainObject =>
      Object.fromEntries(
        names.map((name) => [
          `${name}-1`,
          {
            _: name,
            __: [name, 'CityImprovement', 'DataObject'],
            id: `${name}-1`,
          },
        ])
      );

  Object.assign(objectMap.objects, {
    'City-1': city([]),
    'Tile-1': { ...playerTile('Tile-1', 0), city: ref('City-1') },
  });
  Object.assign(objectMap.objects['Player-1'] as PlainObject, {
    cities: [ref('City-1')],
  });

  const { queued, state } = setup(objectMap),
    // Each square queued, and the buildings of the city on it as the map reads them once the update's done.
    built = (): string => {
      state.update();

      return queued
        .splice(0)
        .map(({ id }) => {
          const tile = (state.data().player.world.tiles as PlainObject[]).find(
            (worldTile) => worldTile.id === id
          );

          return `${id} ${(tile?.city?.improvements ?? [])
            .map(({ _ }: PlainObject) => _)
            .join('+')}`;
        })
        .join(', ');
    };

  state.update();
  queued.splice(0);

  state.applyPatches([
    update(
      'City-1',
      city(['Aqueduct', 'Palace']),
      buildings(['Aqueduct', 'Palace'])
    ),
  ]);
  check(
    'our city sent with a Palace: its square queued, the map reading its buildings in it',
    built() === 'Tile-1 Aqueduct+Palace'
  );

  state.applyPatches([
    update('City-1', city(['Aqueduct']), buildings(['Aqueduct'])),
  ]);
  check(
    'and sent without it, as when the capital moves: its square queued again',
    built() === 'Tile-1 Aqueduct'
  );

  state.applyPatches([
    update(
      'City-1',
      city(['Aqueduct', 'Temple']),
      buildings(['Aqueduct', 'Temple'])
    ),
  ]);
  check(
    'and sent with a Temple built: its square queued again, the map reading it',
    built() === 'Tile-1 Aqueduct+Temple'
  );
}

// More than one listener (#2176): each runs, in the order added, and each can stop, even while they run.
{
  const { state } = setup(),
    heard: string[] = [];

  const stopSecond = state.onUpdated(() => heard.push('second'));
  let stopThird: () => void = () => {};

  state.onUpdated(() => {
    heard.push('stopper');
    stopThird();
  });
  stopThird = state.onUpdated(() => heard.push('third'));

  state.update();

  check(
    'every listener runs, in the order added, and one stopped as they run still runs this once',
    heard.join() === 'second,stopper,third'
  );

  heard.length = 0;
  stopSecond();
  state.update();

  check(
    'a listener stopped runs no more, and the rest do',
    heard.join() === 'stopper'
  );

  heard.length = 0;
  stopSecond();
  state.update();

  check('stopping twice takes out nothing more', heard.join() === 'stopper');
}

// The same function added twice runs twice, and each stop takes out only its own.
{
  const { state } = setup();
  let runs = 0;

  const listener = (): void => {
      runs++;
    },
    stopFirst = state.onUpdated(listener);

  state.onUpdated(listener);
  state.update();

  check('the same function added twice runs twice', runs === 2);

  stopFirst();
  stopFirst();
  runs = 0;
  state.update();

  check('each stop takes out only its own registration', runs === 1);
}

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL game-state (${failures.length} of ${checks} checks)\n  ${failures
      .slice(0, 20)
      .join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS game-state (${checks} checks)\n`);
