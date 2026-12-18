import { DataPatch, GameData, Tile } from '@civ-clone/ui-protocol/types';
import { ObjectMap, PlainObject } from '@civ-clone/core-data-object/DataObject';
import DataChanges, { instance as sharedChanges } from '../lib/DataChanges';
import IncrementalReconstituter from '../lib/IncrementalReconstituter';
import PruneSchedule from '../lib/PruneSchedule';
import applyDataPatches from '../lib/applyDataPatches';
import { unitMarkFields } from '../lib/unitMarks';
import pruneObjectMap from '../lib/pruneObjectMap';
import { FrameScheduler, animationFrames } from './FrameScheduler';

// The game's data on the page (#344): the object map the worker's patches are
//  applied to, the data rebuilt from it, and when it is rebuilt. Moved out of
//  `Renderer`'s `gameData` handler; `GameUpdates` decides what an update means
//  for the rest of the game, in its `onUpdated` listener.
//
// During the player's own turn every update is synchronous, in the same call
//  stack as the patch: the input handlers read the active unit straight after,
//  and deferring the rebuild (tried 2026-07-02) left it stale for a frame and
//  broke consecutive moves of multi-move units. While waiting for the turn
//  there is no input to keep up with, so however many patches the other
//  civilizations' moves send, the data is rebuilt at most once a frame (#61).

/** Schedules the deferred rebuild while waiting: `requestAnimationFrame` on the page, a fake in the tests. */
export type { FrameScheduler };

/** Where the map's tiles go: the map's `world` and its queue of tiles to draw (`MapRenderer`). */
export type GameStateTiles = {
  /** Each `PlayerTile` a patch carries, and the tile of each unit and city it changes the look of, once they are in the map. */
  queueTile(tile: Tile): void;
  /** After each rebuild, with whether the world's tiles were refilled. */
  setTiles(tiles: Tile[], changed: boolean): void;
};

export type GameStateOptions = {
  changes?: DataChanges;
  frames?: FrameScheduler;
  /** The tests' own, to see what it still tracks after a prune. */
  reconstituter?: IncrementalReconstituter;
  tiles: GameStateTiles;
};

// What the map draws of a unit, as the map holds it (refs and all): its type,
//  its owner, its square, what it is busy with and whether it is fortified,
//  and the fields a game's plugins mark it from (`unitMarkFields`).
//  `null` for anything that is not a unit.
const drawnUnit = (value: PlainObject | undefined): string | null =>
  value?.__?.includes('Unit')
    ? JSON.stringify([
        value._,
        value.player,
        value.tile,
        value.busy,
        value.improvements,
        ...unitMarkFields().map((field) => value[field] ?? null),
      ])
    : null;

// What the map draws of a city, as the map holds it, given its growth: its
//  owner, whose colours it is drawn in and whose list its name is looked up in,
//  its name, its square, its size, whether the engine has declared it in
//  disorder and whether it's walled (#688). Your own city's size is in its
//  growth, a separate object; a rival's, the stand-in you are sent, holds it
//  inline. Your own city's buildings, which the 3D map draws its landmarks from
//  (its palace, temple, marketplace, factory, library, colosseum and cathedral, `overlay/landmarks.ts`):
//  references to them, so one built or lost changes them; a rival's stand-in
//  has none. `null` for anything that is not a city. A city that changes hands
//  to or from you changes id (your city or a rival's stand-in), so that, and a
//  city destroyed, still rely on the worker sending the tile with it.
// What a rival's city, the stand-in you are sent, is sent as of its own; anything else on it is a field a game's
//  plugin shows on another player's city (#1819), such as its religion, which a layer of the plugin's may draw.
const standInsOwn = new Set([
  '_',
  '__',
  'id',
  'civilDisorderDeclared',
  'growth',
  'name',
  'originalPlayer',
  'player',
  'style',
  'tile',
  'walled',
]);

// A rival's city's plugin fields, by name, or none for your own city: a plugin's field on your own city is sent with
//  it, and the banners' rule below queues our city's square whenever it's sent.
const pluginFields = (
  value: PlainObject,
  growth: PlainObject | undefined
): [string, unknown][] =>
  growth !== undefined
    ? []
    : Object.keys(value)
        .filter((key) => !standInsOwn.has(key))
        .sort()
        .map((key) => [key, value[key]]);

const drawnCity = (
  value: PlainObject | undefined,
  growth: PlainObject | undefined
): string | null =>
  value?.__?.includes('City')
    ? JSON.stringify([
        value.player,
        value.name,
        value.tile,
        value.civilDisorderDeclared,
        (growth ?? value.growth)?.size,
        // The new interface's banners say whether it's celebrating (#747).
        value.celebrateLeader,
        // Its style, under rules with eras (Civ2, M2c), a rival's as last seen.
        value.style,
        // Its walls, under rules that say (#688).
        value.walled,
        // Your own city's buildings, for its landmarks: the banners' rule queues our city's square whenever it's sent
        //  anyway, but this says what the map draws from it.
        value.improvements,
        // A rival's city's plugin fields, for a plugin's layer that draws them (#1819): its religion, say.
        pluginFields(value, growth),
      ])
    : null;

export class GameState {
  #changes: DataChanges;
  // Rebuilds only what the patches since the last update reached (#322):
  //  every id they added, replaced or edited in place goes here until
  //  `update` takes it, so patches coalesced while waiting for the turn are
  //  all accounted for.
  #changedIds = new Set<string>();
  #currentObjectCount: number;
  // How many objects the map holds, kept as patches add them and prunes take them out:
  //  counting the keys of a late game's map on every update cost ~12 ms
  //  (#480).
  #objectCount: number;
  #currentTurn: number;
  #data: GameData;
  #frames: FrameScheduler;
  // The map as it arrived: the transport does not rebuild it, so that it is
  //  rebuilt once, here (#333). Patched and pruned in place, until `replace`
  //  hands over another.
  #objectMap: ObjectMap;
  #pruneSchedule: PruneSchedule;
  #reconstituter: IncrementalReconstituter;
  #stateFrame: number | null = null;
  #tiles: GameStateTiles;
  #updated: Array<() => void> = [];
  // From the worker accepting `EndTurn` until it hands the next turn over.
  //  Nothing sent in between is listened for, and the data still describes
  //  the turn just ended, so there is nothing to select or act on (#61, #130).
  #waitingForTurn = false;

  /** Rebuilds everything from `objectMap` straight away; `update` is not run until asked for. */
  constructor(
    objectMap: ObjectMap,
    {
      changes = sharedChanges,
      frames = animationFrames,
      reconstituter = new IncrementalReconstituter(),
      tiles,
    }: GameStateOptions
  ) {
    this.#changes = changes;
    this.#frames = frames;
    this.#objectMap = objectMap;
    this.#reconstituter = reconstituter;
    this.#tiles = tiles;

    this.#data = this.#reconstituter.rebuild(objectMap, null) as GameData;

    this.#objectCount = Object.keys(objectMap.objects).length;
    this.#pruneSchedule = new PruneSchedule(this.#objectCount);

    this.#currentTurn = Number(this.#data?.turn?.value ?? 0);
    this.#currentObjectCount = this.#objectCount;
  }

  /** The data as last rebuilt. The same object between full rebuilds: it is refilled in place. */
  data(): GameData {
    return this.#data;
  }

  /** The turn and object count the last update saw, for the debug panel. */
  currentTurn(): number {
    return this.#currentTurn;
  }

  currentObjectCount(): number {
    return this.#currentObjectCount;
  }

  waiting(): boolean {
    return this.#waitingForTurn;
  }

  /** `false` when the next turn is handed over: the rebuild deferred while waiting is dropped, for `update` to do. */
  setWaiting(waiting: boolean): void {
    this.#waitingForTurn = waiting;

    if (!waiting) {
      this.#cancelUpdate();
    }
  }

  /**
   * Run at the end of every update, after the rebuild, the prune and the world's tiles, each listener in the order it
   *  was added, so more than one UI can follow the game (#2176). Returns what stops it. One whose work must happen in a
   *  set order keeps that order inside a single listener. One that throws stops the update there, as the one listener
   *  always did: the listeners after it don't run, so one UI's must not throw. Each registration is its own, so the
   *  same function added twice runs twice, and each stop takes out only the one it came with.
   */
  onUpdated(listener: () => void): () => void {
    const entry = (): void => listener();

    this.#updated.push(entry);

    return (): void => {
      const index = this.#updated.indexOf(entry);

      if (index !== -1) {
        this.#updated.splice(index, 1);
      }
    };
  }

  /** A `gameDataPatch`: applied to the map, then rebuilt now, or next frame while waiting for the turn. */
  applyPatches(patches: DataPatch[]): void {
    // The squares of the units and cities whose look a patch changed, where
    //  they are and where they were. A unit can come on its own, as one that
    //  finishes fortifying does at the start of the turn, with no tile to say
    //  its square needs drawing again (#487), and so can a city (#578). Looked
    //  up once the patches are in, as the tile can come after the unit.
    const tileIds = new Set<string>(),
      queueTiles = (...tiles: (PlainObject | undefined)[]): void =>
        tiles.forEach((tile) => {
          if (tile?.['#ref']) {
            tileIds.add(tile['#ref']);
          }
        }),
      // The cities and growths the patches replaced, each as the map held it
      //  before the first of them. A city's size is in its growth, which can
      //  come before the city, after it, or alone, so cities are compared once
      //  the patches are in.
      before = new Map<string, PlainObject | undefined>(),
      cityIds = new Set<string>(),
      growthIds = new Set<string>(),
      // Every id the patches touched, whole or in place.
      touched = new Set<string>();

    applyDataPatches(this.#objectMap, patches, {
      changed: (id) => {
        this.#changedIds.add(id);
        touched.add(id);
      },
      set: (id, value, previous) => {
        if (previous === undefined) {
          this.#objectCount++;
        }

        const ids = value.__?.includes('City')
          ? cityIds
          : value.__?.includes('CityGrowth')
          ? growthIds
          : null;

        if (ids !== null) {
          ids.add(id);

          if (!before.has(id)) {
            before.set(id, previous);
          }

          return;
        }

        const drawn = drawnUnit(value);

        if (drawn === null || drawn === drawnUnit(previous)) {
          return;
        }

        queueTiles(value.tile, previous?.tile);
      },
      // Since we only use the queued tiles for x and y this should be fine...
      tile: (tile) => this.#tiles.queueTile(tile as Tile),
    });

    const objects = this.#objectMap.objects,
      growthId = (city: PlainObject | undefined): string | undefined =>
        city?.growth?.['#ref'],
      growthNow = (city: PlainObject | undefined): PlainObject | undefined => {
        const id = growthId(city);

        return id === undefined ? undefined : objects[id];
      },
      growthBefore = (
        city: PlainObject | undefined
      ): PlainObject | undefined => {
        const id = growthId(city);

        return id !== undefined && before.has(id)
          ? before.get(id)
          : growthNow(city);
      };

    // A growth sent without its city: the city is found among your own, as
    //  only theirs have a growth of their own.
    cityIds.forEach((cityId) => {
      const id = growthId(objects[cityId]);

      if (id !== undefined) {
        growthIds.delete(id);
      }
    });

    if (growthIds.size > 0) {
      (this.#data.player?.cities ?? []).forEach((city) => {
        if (growthIds.has(city?.growth?.id)) {
          cityIds.add(city.id);
        }
      });
    }

    cityIds.forEach((id) => {
      const city = objects[id],
        previous = before.has(id) ? before.get(id) : city,
        drawn = drawnCity(city, growthNow(city));

      // What its squares yield it, under rules where that differs from their own yields (Civ2, M2c): a change (a
      //  Harbour, a celebration) redraws the squares it works, whose icons show it. Under rules without, both are
      //  undefined, and nothing more is drawn.
      if (
        city?.squareYields !== previous?.squareYields &&
        JSON.stringify(city?.squareYields) !==
          JSON.stringify(previous?.squareYields)
      ) {
        queueTiles(
          city?.tile,
          ...(city?.tilesWorked ?? []),
          ...(previous?.tilesWorked ?? [])
        );
      }

      if (
        drawn === null ||
        drawn === drawnCity(previous, growthBefore(previous))
      ) {
        return;
      }

      // Drawn, so the city is there.
      queueTiles(city!.tile, previous?.tile);
    });

    // What the new interface's banner shows of your own city (#747): what it's building and how far along, and how it's
    //  growing, each an object of its own that can change, whole or in place, without the city; and the yields those
    //  come from, which are made anew whenever the city is sent, so the city itself.
    (touched.size === 0 ? [] : this.#data.player?.cities ?? []).forEach(
      (city) => {
        const { build, growth } = city ?? {},
          shown = [
            city,
            build,
            build?.progress,
            build?.cost,
            build?.building,
            growth?.progress,
            growth?.cost,
          ];

        if (shown.some((object) => object?.id && touched.has(object.id))) {
          queueTiles(this.#objectMap.objects[city.id]?.tile);
        }
      }
    );

    tileIds.forEach((id) => {
      const tile = this.#objectMap.objects[id];

      if (typeof tile?.x === 'number' && typeof tile?.y === 'number') {
        this.#tiles.queueTile(tile as Tile);
      }
    });

    if (this.#waitingForTurn) {
      this.#scheduleUpdate();

      return;
    }

    this.update();
  }

  /**
   * A `gameData` after the first: a map that did not come from patches, whose changes are not known. It becomes the
   * map later patches apply to and later updates rebuild from; rebuilding from it once while patching the old one
   * undid it at the next patch. The prunes start again from it, as they did from the first map: its size is the new
   * baseline (measured against the old map's, a bigger one was pruned straight away for having grown), and the turn
   * last pruned is forgotten too, so on a 5th turn already pruned a map over 5,000 objects is pruned once more.
   */
  replace(objectMap: ObjectMap): void {
    this.#objectMap = objectMap;
    this.#objectCount = Object.keys(objectMap.objects).length;
    this.#pruneSchedule = new PruneSchedule(this.#objectCount);

    this.#update(objectMap, true);
  }

  /** Rebuilds what the patches since the last update changed, then runs the `onUpdated` listeners. */
  update(): void {
    this.#update(this.#objectMap);
  }

  dispose(): void {
    this.#cancelUpdate();
  }

  #cancelUpdate(): void {
    if (this.#stateFrame !== null) {
      this.#frames.cancel(this.#stateFrame);

      this.#stateFrame = null;
    }
  }

  #scheduleUpdate(): void {
    if (this.#stateFrame !== null) {
      return;
    }

    this.#stateFrame = this.#frames.request(() => {
      this.#stateFrame = null;

      this.update();
    });
  }

  // `rebuildAll` is for a map that did not come from patches.
  #update(objectMap: ObjectMap, rebuildAll = false): void {
    const changed = rebuildAll ? null : this.#changedIds;

    this.#changedIds = new Set();

    // TODO: look into if it's possible to have data reconstituted in a worker thread
    this.#data = this.#reconstituter.rebuild(objectMap, changed) as GameData;

    // Accumulated until the next render's `notify`: several rebuilds can come
    //  between two renders, and `filledIds` is the last one's alone. It adds
    //  the owners of refs that have just arrived.
    this.#changes.collect(
      changed === null ? null : [...changed, ...this.#reconstituter.filledIds()]
    );

    const turnValue = Number(this.#data?.turn?.value ?? 0),
      objectCount = this.#objectCount;

    this.#currentTurn = turnValue;
    this.#currentObjectCount = objectCount;

    if (this.#pruneSchedule.due(turnValue, objectCount)) {
      const removedIds = pruneObjectMap(objectMap);

      this.#objectCount -= removedIds.length;
      this.#reconstituter.forget(removedIds);
      this.#pruneSchedule.pruned(turnValue, this.#objectCount);
    }

    // Refilled when a patch re-sent the world, as it does for a tile newly
    //  seen. The tiles keep their objects otherwise, so the lookup stays as it
    //  is. Read before anything else can rebuild: `refilled` is the last
    //  rebuild's alone.
    this.#tiles.setTiles(
      this.#data.player.world.tiles,
      this.#reconstituter.refilled(this.#data.player.world.id)
    );

    // A copy: a listener may stop itself, or another, as it runs.
    [...this.#updated].forEach((listener) => listener());
  }
}

export default GameState;
