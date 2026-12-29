import { Store } from '@civ-clone/ui-platform/Store';
import {
  SeatChanges,
  isSeatChanges,
  savedSeats,
} from '@civ-clone/ui-protocol/lib/savedSeats';
import {
  RawSave,
  SaveRepairRequest,
  isSaveRepairRequest,
  needsAsking,
  repairFile,
  repairsNeeded,
  saveShapeError,
} from '@civ-clone/ui-protocol/lib/saveRepairs';
import { SaveDetails } from '@civ-clone/ui-protocol/Transport';
import { allowLeaving } from '@civ-clone/ui-component-window/leaveGuard';
import {
  isSupportedTopology,
  tilesetToImport,
} from '@civ-clone/ui-map/lib/supportedTopologies';
import {
  MapArt,
  retryHostedTilesets,
} from '@civ-clone/ui-assets/lib/installPacks';
import { installedTilesets } from '@civ-clone/ui-assets/lib/tilesets';
import { t } from 'i18next';

/**
 * Saving and loading, from the player's side.
 *
 * A save is kept in the browser (`browserSaves.ts`, #653), and leaves it as a
 * file when the player downloads it from Load Game: a file is the player's,
 * it outlives a cleared cache, and it can be moved between machines.
 *
 * Loading reloads the page, and the save is handed over in browser storage on
 * the way through. That is not a detail of the storage; it is how the engine
 * gets a clean start. Plugins register their rules when they are imported, and
 * those rules close over the singleton registries the running game is already
 * using, so a game cannot be loaded over the top of one that is in progress. A
 * reload gives a new worker, with nothing in it.
 */
// The marker in `sessionStorage`, and the start of each hand-over's own key in IndexedDB (#1155).
const PENDING = 'civ-clone:pending-save',
  // When an older build's record, kept under `PENDING` itself, was first seen, to clear it by age like any other.
  PENDING_SEEN = 'civ-clone:pending-save-seen',
  // How old a record is before it's taken to be left by a tab closed before it was loaded, in ms: a day.
  PENDING_MAX_AGE = 24 * 60 * 60 * 1000,
  // The seats reassigned before the load (#608), small enough for `sessionStorage` beside the marker.
  PENDING_SEATS = 'civ-clone:pending-save-seats',
  // A save made by an older version that the player asked to be fixed, and the name its fixed copy is kept under.
  PENDING_REPAIR = 'civ-clone:pending-save-repair',
  // What any save's fixed copy would be kept as, should the worker find it needs fixing after all.
  PENDING_FIX_AS = 'civ-clone:pending-save-fix-as';

/**
 * A save handed over for loading: the file, the seats reassigned on the way, and, for a save made by an older version
 *  that the player asked to be fixed, the name its fixed copy is kept under (`saveRepairs.ts`).
 */
export type PendingLoad = {
  data: string;
  seats: SeatChanges;
  repair?: SaveRepairRequest;
  // For one loaded as it is, the name and details its fixed copy would be kept under, should the worker refuse it as
  //  made by an older version and the player ask for it to be fixed then: as the page would have kept it.
  fixAs?: SaveRepairRequest;
};

/**
 * How a save made by an older version is offered for fixing: settles `true` to fix it, `false` to leave it. Given, as
 *  `AskSeats` is, so that this file stays free of the page's windows.
 */
export type AskRepair = () => Promise<boolean>;

/** The name a fixed copy of the save `name` is kept under, beside it. */
export const repairedName = (name: string): string =>
  t('SavedGame.repair.name', { name });

/**
 * What a save is, read with the repairs it needs made on the page's copy (`saveRepairs.ts`): the page reads its grid,
 *  its set and its seats before the worker loads it, and the worker makes the same repairs, and the rest, as it does.
 *  Throws where one can't be made.
 */
export const asRepaired = <T>(save: T): T => {
  repairFile(save as RawSave, repairsNeeded(save as RawSave));

  return save;
};

/**
 * How the seats of a save are offered for reassigning before it loads (#608): the resume window on the page. Settles
 * with the seats changed, or `null` for a load called off. Given, rather than imported, so that this file stays free
 * of the page's windows.
 */
export type AskSeats = (
  save: Parameters<typeof savedSeats>[0]
) => Promise<SeatChanges | null>;

const keepSeats: AskSeats = async () => ({});

/**
 * The hand-over: a marker in `sessionStorage`, the save itself in IndexedDB.
 *
 * Both used to be `sessionStorage`, which browsers cap at around 5M characters
 * per origin. The file on disk is gzipped and small — 108KB, 244KB — but what
 * is handed over is the JSON inside it: 1.6MB on turn 1, 7.7MB on turn 130,
 * 11.5MB on a turn-110 game with more of a world in it. So loading worked for
 * a save made in the first few turns and threw `QuotaExceededError` for every
 * real one, after which the page did not reload and nothing was said (#5).
 * IndexedDB has no such cap, and takes the string whether or not the browser
 * can compress.
 *
 * The marker stays behind because the two are scoped differently:
 * `sessionStorage` belongs to the tab, IndexedDB to the origin. It is what
 * keeps a save waiting mid-reload from being picked up by a different tab, or
 * by this origin's next visit if the reload never happens.
 *
 * Each hand-over has a record of its own, and the marker names it, so two tabs
 * loading at once never read or delete each other's save (#1155). A record
 * left by a tab closed before it loaded is cleared by its age, at the next
 * hand-over. A build from before this marked `waiting` and kept the save under
 * `PENDING` itself: a page reloaded from one still finds it there.
 */
type PendingSave = {
  'pending-save': {
    key: string;
    value: string;
  };
};

let store: Store<PendingSave> | null = null;

const pendingSaveStore = (): Store<PendingSave> => {
  if (store === null) {
    store = new Store<PendingSave>('civ-clone-saved-game', 'pending-save');
  }

  return store;
};

// The key of the record this tab's marker names, or null with no save waiting. Throws where storage is blocked.
const pendingKey = (): string | null => {
  const marker = sessionStorage.getItem(PENDING);

  if (marker === null) {
    return null;
  }

  return marker.startsWith(`${PENDING}:`) ? marker : PENDING;
};

// A new hand-over's key: when it was made, for its age, and enough besides that no two tabs' are the same.
const newKey = (): string =>
  `${PENDING}:${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

// Deletes the records left by tabs closed before they loaded them. Best-effort: a hand-over goes ahead without it.
const clearOldSaves = async (): Promise<void> => {
  try {
    const records = pendingSaveStore(),
      keys = (await records.keys()).map(String),
      now = Date.now(),
      old = (made: number): boolean => now - made > PENDING_MAX_AGE;

    for (const key of keys) {
      if (
        key.startsWith(`${PENDING}:`) &&
        old(parseInt(key.slice(PENDING.length + 1), 10))
      ) {
        await records.delete(key);
      }
    }

    // An older build's says nothing of its age, so it's counted from when it's first seen here.
    const seen = Number((await records.get(PENDING_SEEN)) ?? NaN);

    if (!keys.includes(PENDING)) {
      await records.delete(PENDING_SEEN);
    } else if (Number.isNaN(seen)) {
      await records.set(String(now), PENDING_SEEN);
    } else if (old(seen)) {
      await records.delete(PENDING);
      await records.delete(PENDING_SEEN);
    }
  } catch {
    // What's left is tried again at the next hand-over.
  }
};

/**
 * Forgets the save waiting to be loaded (`readPendingSave`), once its load has been sent, so the next reload doesn't
 *  load it again. This tab's own record only: another tab's is its own to load. Best-effort, and also called from paths
 *  that are already reporting a failure.
 */
export const discardPendingSave = async (): Promise<void> => {
  try {
    const key = pendingKey();

    sessionStorage.removeItem(PENDING);
    sessionStorage.removeItem(PENDING_SEATS);
    sessionStorage.removeItem(PENDING_REPAIR);
    sessionStorage.removeItem(PENDING_FIX_AS);

    if (key !== null) {
      await pendingSaveStore().delete(key);
    }
  } catch {
    // Nothing useful to do about a failure to clean up after a failure.
  }
};

const GZIP_MAGIC = [0x1f, 0x8b];

/**
 * Saves are gzipped where the browser can.
 *
 * A turn-1 save is about 1.6MB of JSON, and it is JSON of the most compressible
 * kind: every entity repeats the same field names, and most of the file is
 * references like `{"$ref":"Tile-1f4"}`. Gzip takes better than 90% of it off.
 *
 * `CompressionStream` is in every current browser, but a save that cannot be
 * written is worse than a large one — so without it the file is written as
 * plain JSON, and either is read back.
 */
const canCompress = (): boolean => typeof CompressionStream !== 'undefined';

const compressed = async (data: string): Promise<Blob> =>
  new Response(
    new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'))
  ).blob();

const decompressed = async (data: ArrayBuffer): Promise<string> =>
  new Response(
    new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))
  ).text();

/**
 * A name a file system will take, and a person will recognise.
 *
 * Nothing is escaped on the way in: i18next escapes interpolated values for
 * HTML by default, so a localised date arrived as `16&#x2F;09&#x2F;2026` and
 * came out of here as `16x2F09x2F2026` once the punctuation was stripped. The
 * default name is built from plain parts instead — see `GameMenu` — and this
 * only removes what a file name cannot hold.
 */
export const fileName = (name: string, extension: string): string =>
  `${
    name
      .replace(/[\\/:*?"<>|]/g, '')
      .replace(/\s+/g, ' ')
      .trim() || 'civ-clone'
  }.civ-clone.${extension}`;

/** A save as a file holds it: gzipped where the browser can compress, plain JSON where it can't. */
export const saveFile = async (data: string): Promise<Blob> =>
  canCompress()
    ? compressed(data)
    : new Blob([data], { type: 'application/json' });

const isGzipped = async (file: Blob): Promise<boolean> => {
  const header = new Uint8Array(await file.slice(0, 2).arrayBuffer());

  return GZIP_MAGIC.every((byte, index) => header[index] === byte);
};

/** Hands a save to the player as a file: one kept in the browser (#653), or one made for the download. */
export const downloadFile = async (name: string, file: Blob): Promise<void> => {
  const url = URL.createObjectURL(file),
    anchor = document.createElement('a');

  // Not `s()`: this needs an object URL on `href`, and it is never in the
  // document — it is clicked and dropped.
  anchor.href = url;
  anchor.download = fileName(
    name,
    (await isGzipped(file)) ? 'json.gz' : 'json'
  );
  anchor.click();

  // After the click, so the download has the URL it was given.
  setTimeout((): void => URL.revokeObjectURL(url), 10000);
};

/** Gzipped or not, as written by any build: a file the player chose, or an autosave (#653). */
const readSave = async (file: Blob): Promise<string> => {
  const buffer = await file.arrayBuffer();

  if (!(await isGzipped(file))) {
    return new TextDecoder().decode(buffer);
  }

  if (typeof DecompressionStream === 'undefined') {
    throw new TypeError(t('SavedGame.no-decompression'));
  }

  return decompressed(buffer);
};

/**
 * Which grid a save's world is on (#89), from the save itself: the `World`'s saved `_topologyId`. None for a file with
 *  no world, or one made before the grid was recorded, which is fixed to say square (`saveRepairs.ts`).
 */
export const savedTopologyId = (save: {
  entities: { type?: string; state?: { [field: string]: unknown } }[];
}): string | null => {
  const topologyId = save.entities.find(({ type }) => type === 'World')?.state
    ?._topologyId;

  return typeof topologyId === 'string' ? topologyId : null;
};

/** The name of the grid `topologyId`, for telling the player about it. */
export const gridName = (topologyId: string): string =>
  t(`Grid.${topologyId}`, { defaultValue: topologyId });

/**
 * Why a world on `topologyId`'s grid can't be drawn here, for telling the player: the art its map needs hasn't been
 *  imported (its art pack's, #97), or the grid can't be drawn at all.
 */
export const unsupportedGridMessage = (
  topologyId: string,
  // The art that ships for the grid and couldn't be loaded, with why (`retryHostedTilesets`).
  failed: MapArt['failed'] = []
): string => {
  // One that ships and has only now failed is installed still, and no reason not to import another.
  const tileset = tilesetToImport(
      topologyId,
      installedTilesets().filter(
        ({ id }) => !failed.some(({ tileset }) => tileset.id === id)
      )
    ),
    [first] = failed;

  if (first !== undefined) {
    return t(
      tileset === null
        ? 'SavedGame.art-not-loaded'
        : 'SavedGame.art-not-loaded-or-import',
      {
        grid: gridName(topologyId),
        art: first.tileset.name,
        reason: first.reason,
        ...(tileset === null ? {} : { tileset: tileset.name }),
      }
    );
  }

  return tileset === null
    ? t('SavedGame.needs-grid', { grid: gridName(topologyId) })
    : t('SavedGame.needs-import', {
        grid: gridName(topologyId),
        tileset: tileset.name,
      });
};

/**
 * Reads a save the player chose, or an autosave (#653), shows its seats for reassigning (#608), and loads it: on this
 * page where that can be (`provideSaveLoader`), or by reloading into it.
 * Closing the seats window instead loads nothing.
 *
 * A save made by an older version isn't loaded as it is (`saveRepairs.ts`): `askRepair` offers to fix it, which loads
 *  it fixed, with its seats as they were, and keeps the fixed copy as a new save (named from `name`, or the file's own,
 *  and with `details`, what it's of, for Continue), leaving this one as it was.
 */
export const loadSaveFromFile = async (
  file: Blob,
  askSeats: AskSeats = keepSeats,
  {
    askRepair,
    name,
    details,
  }: { askRepair: AskRepair; name?: string; details?: SaveDetails }
): Promise<void> => {
  let data: string, parsed: any;

  try {
    data = await readSave(file);

    parsed = JSON.parse(data);

    if (typeof parsed?.format !== 'number' || !Array.isArray(parsed.entities)) {
      throw new TypeError(t('SavedGame.not-a-save'));
    }

    // One in a format this version doesn't read, or without the parts every save has, is said to be, rather than
    //  offered for fixing: no repair would change it.
    const notASave = saveShapeError(parsed);

    if (notASave !== null) {
      throw new TypeError(
        notASave.problem === 'format'
          ? t('SavedGame.unsupported-format', {
              format: String(notASave.format),
              reads: notASave.reads,
            })
          : t('SavedGame.not-a-save')
      );
    }
  } catch (error) {
    // Before the reload, while there is still a page to say it on.
    window.alert(
      t('SavedGame.could-not-read', { error: (error as Error).message })
    );

    throw error;
  }

  // What its fixed copy is kept as, should it need fixing: named from `name`, or the file's own, with `details`.
  const fixAs: SaveRepairRequest = {
      name: repairedName(
        name ??
          (typeof parsed.meta?.name === 'string'
            ? parsed.meta.name
            : 'civ-clone')
      ),
      ...(details === undefined ? {} : { details }),
    },
    // Before anything else is read from it: what's read could be what needs fixing.
    repair: SaveRepairRequest | null =
      needsAsking(repairsNeeded(parsed)).length === 0 ? null : fixAs;

  if (repair !== null && !(await askRepair())) {
    return;
  }

  // Those it's been asked to have made, or those made without asking (`quiet`), on the page's copy, as the worker will.
  try {
    asRepaired(parsed);
  } catch (error) {
    window.alert(
      t('SavedGame.repair.could-not-fix', {
        error: (error as Error).message,
      })
    );

    throw error;
  }

  // A world on a grid that can't be drawn here would load into a map of nonsense: say so, and stay on the menu. One
  //  whose art just hasn't been imported says which to import.
  const topologyId = savedTopologyId(parsed);

  if (topologyId === null) {
    const message = t('SavedGame.could-not-read', {
      error: t('SavedGame.not-a-save'),
    });

    window.alert(message);

    throw new Error(message);
  }

  // Art that ships but couldn't be loaded as the page started, offline say, is tried again first (#1193).
  const failed = isSupportedTopology(topologyId)
    ? []
    : await retryHostedTilesets(topologyId);

  if (!isSupportedTopology(topologyId)) {
    const message = unsupportedGridMessage(topologyId, failed);

    window.alert(message);

    throw new Error(message);
  }

  // A save being fixed keeps its seats as they were, the person's included: they can be reassigned when the fixed copy
  //  is loaded.
  if (repair !== null) {
    await loadSave({ data, seats: {}, repair });

    return;
  }

  let seats: SeatChanges | null;

  try {
    seats = await askSeats(parsed);
  } catch (error) {
    // A file whose seats can't be read, or a worker that won't say what AI clients there are: said, as a file that
    //  can't be read is, rather than loading nothing in silence.
    window.alert(
      t('SavedGame.could-not-read', { error: (error as Error).message })
    );

    throw error;
  }

  if (seats === null) {
    return;
  }

  await loadSave({ data, seats, fixAs });
};

/**
 * Loads `load`: on this page, where it can be (#673), where nothing is handed over and nothing reloads, or by handing
 *  it over to the page a reload brings. Rejects, once it has said so, when it can't be handed over, or where the page
 *  is already leaving its game.
 */
export const loadSave = async (load: PendingLoad): Promise<void> => {
  if (loadHere !== null) {
    await loadHere(load);

    return;
  }

  await handOverLoad(load);
};

/** Hands `load` over to the page a reload brings, all of it: its seats, and whether it's to be fixed. */
export const handOverLoad = (load: PendingLoad): Promise<void> =>
  handOverSave(load.data, load.seats, undefined, load.repair, load.fixAs);

/** Loads a save on the page as it is: whatever game is open is taken down, and the save's put in its place. */
export type SaveLoader = (load: PendingLoad) => void | Promise<void>;

let loadHere: SaveLoader | null = null;

/**
 * Loads a chosen save with `loader` from now on, on this page (#673): or, given null, by handing it over to the page a
 *  reload brings (`handOverSave`), as a page that can't start its worker again still does.
 */
export const provideSaveLoader = (loader: SaveLoader | null): void => {
  loadHere = loader;
};

/**
 * Hands `data`, a save, to the page the reload brings, with `seats` reassigned (none, to keep them as they are), and
 *  reloads into it: Load Game's, and a game in progress carried over to a new page (#1118). Rejects, once it has said
 *  so (`failure`, the key of what it says), when it can't be handed over, and the page stays as it is.
 */
export const handOverSave = async (
  data: string,
  seats: SeatChanges = {},
  failure: string = 'SavedGame.could-not-hand-over',
  // For a save made by an older version that's to be fixed as it loads.
  repair?: SaveRepairRequest,
  // For one loaded as it is, what its fixed copy would be kept as (`PendingLoad`).
  fixAs?: SaveRepairRequest
): Promise<void> => {
  const key = newKey();

  try {
    // First, so the room they took is there for this one.
    await clearOldSaves();

    // One this tab was still waiting to load, which this takes the place of.
    const before = pendingKey();

    await pendingSaveStore().set(data, key);

    sessionStorage.setItem(PENDING, key);
    sessionStorage.setItem(PENDING_SEATS, JSON.stringify(seats));

    [
      [PENDING_REPAIR, repair],
      [PENDING_FIX_AS, fixAs],
    ].forEach(([slot, value]): void => {
      if (value === undefined) {
        sessionStorage.removeItem(slot as string);
      } else {
        sessionStorage.setItem(slot as string, JSON.stringify(value));
      }
    });

    if (before !== null) {
      await pendingSaveStore()
        .delete(before)
        .catch((): void => {});
    }
  } catch (error) {
    // The reload *is* the load: with nothing handed over there would be
    // nothing on the other side of it, so say so and stay where we are rather
    // than blink and carry on with the game that is already running.
    await discardPendingSave();
    // And the new one, where the marker never came to name it.
    await pendingSaveStore()
      .delete(key)
      .catch((): void => {});

    window.alert(t(failure, { error: (error as Error).message }));

    throw error;
  }

  allowLeaving();

  window.location.reload();
};

/**
 * The save waiting to be loaded, with its seats. Left waiting until its load is sent (`discardPendingSave`), so that a
 *  load that stops before then (its map's art couldn't be loaded, #1114) is tried again by reloading. One that can't be
 *  read is forgotten.
 */
export const readPendingSave = async (): Promise<PendingLoad | null> => {
  // The marker first, and only then the store: it is what says the save
  // waiting on this origin is this tab's, and it means a page load that is not
  // a hand-over never opens the database at all.
  let key: string | null;

  try {
    key = pendingKey();

    if (key === null) {
      // Seats left from a load that never happened are nobody's: gone, so they never go with a later save.
      sessionStorage.removeItem(PENDING_SEATS);
      sessionStorage.removeItem(PENDING_REPAIR);
      sessionStorage.removeItem(PENDING_FIX_AS);

      return null;
    }
  } catch {
    // A browser that blocks storage throws on reading it. Nothing was handed over without it, so there is no save to
    //  take, and the game starts as it would with none (#850).
    return null;
  }

  try {
    const data = (await pendingSaveStore().get(key)) ?? null,
      seats = parseSeats(sessionStorage.getItem(PENDING_SEATS)),
      repair = parseRepair(sessionStorage.getItem(PENDING_REPAIR)),
      fixAs = parseRepair(sessionStorage.getItem(PENDING_FIX_AS));

    if (data === null) {
      await discardPendingSave();
    }

    return data === null
      ? null
      : {
          data,
          seats,
          ...(repair === null ? {} : { repair }),
          ...(fixAs === null ? {} : { fixAs }),
        };
  } catch (error) {
    await discardPendingSave();

    window.alert(
      t('SavedGame.could-not-read', { error: (error as Error).message })
    );

    return null;
  }
};

/** The save waiting to be loaded, with its seats, taken rather than read (`readPendingSave`, then forgotten). */
export const takePendingSave = async (): Promise<PendingLoad | null> => {
  const pending = await readPendingSave();

  if (pending !== null) {
    await discardPendingSave();
  }

  return pending;
};

// The seats handed over, or none: anything else in the slot is not ours to read.
const parseSeats = (stored: string | null): SeatChanges => {
  try {
    const parsed = stored === null ? null : JSON.parse(stored);

    return isSeatChanges(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

// The repair handed over, or none.
const parseRepair = (stored: string | null): SaveRepairRequest | null => {
  try {
    const parsed = stored === null ? null : JSON.parse(stored);

    return isSaveRepairRequest(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

/** A file picker, for a menu item to hang off. */
export const chooseSaveFile = (
  askSeats: AskSeats,
  askRepair: AskRepair
): void => {
  const input = document.createElement('input');

  input.type = 'file';
  input.accept = '.json,.gz,application/json,application/gzip';
  input.addEventListener('change', (): void => {
    const [file] = input.files ?? [];

    if (file) {
      // The player has already been told by the time this rejects; it is
      // rethrown for callers that want it, and there is no caller here.
      loadSaveFromFile(file, askSeats, { askRepair }).catch((): void => {});
    }
  });

  input.click();
};
