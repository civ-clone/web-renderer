// Does a save survive the reload it is loaded through, and is the player told
// when it cannot?
//
// Loading a save reloads the page — that is how the engine gets a worker with
// no rules registered in it — and the save is handed over on the way. It was
// handed over in `sessionStorage`, which browsers cap at around 5M characters,
// and the thing handed over is the *uncompressed* JSON: 1.6MB on turn 1, and
// 7.7MB to 11.5MB by turn 110 or so. So `setItem` threw `QuotaExceededError`
// outside the `try`, the page did not reload, and nothing was said (#5).
//
// The size limit lives in the `sessionStorage` stand-in below, so "too big"
// here means what it means in a browser.

import './lib/grids';
import './lib/artPacks';
import {
  installTilesets,
  setSheetFailed,
} from '@civ-clone/ui-assets/lib/tilesets';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { failStore, resetStore, storedRecords } from './lib/FakeStore';
import {
  fileName,
  PendingLoad,
  loadSaveFromFile as loadSaveAsking,
  discardPendingSave,
  handOverLoad,
  provideSaveLoader,
  readPendingSave,
  savedTopologyId,
  takePendingSave,
  asRepaired,
} from '@civ-clone/ui-menus/lib/savedGame';
import {
  SaveRepair,
  repairsNeeded,
  saveRepairs,
} from '@civ-clone/ui-protocol/lib/saveRepairs';
import i18next, { t } from 'i18next';
import {
  keepRaisedFor,
  offerToFix,
  repairedSave,
  reopening,
} from '@civ-clone/ui-game/lib/savedLoads';
import {
  storeCarriedRaised,
  takeCarriedRaised,
} from '@civ-clone/ui-client/lib/raisedActions';
import { join } from 'path';
import { readFileSync } from 'fs';

// `loadSaveFromFile`, as a menu calls it, offering a save that needs fixing for it (`askRepair`): left, unless a check
//  says otherwise.
const loadSaveFromFile = (
  file: Blob,
  askSeats?: Parameters<typeof loadSaveAsking>[1],
  options: Partial<Parameters<typeof loadSaveAsking>[2]> = {}
): Promise<void> =>
  loadSaveAsking(file, askSeats, { askRepair: async () => false, ...options });

// Everything `savedGame.ts` reaches for outside itself, it reaches for when it
// is called rather than when it is imported, so these can be set up here.
const SESSION_STORAGE_LIMIT = 5 * 1024 * 1024;

const session = new Map<string, string>();

let alerts: string[] = [];
let reloads = 0;

(globalThis as any).sessionStorage = {
  getItem: (key: string): string | null => session.get(key) ?? null,
  setItem: (key: string, value: string): void => {
    const total = [...session.entries()]
      .filter(([name]) => name !== key)
      .reduce((size, [name, held]) => size + name.length + held.length, 0);

    if (total + key.length + value.length > SESSION_STORAGE_LIMIT) {
      const error = new Error(
        `Failed to execute 'setItem' on 'Storage': Setting the value of '${key}' exceeded the quota.`
      );

      error.name = 'QuotaExceededError';

      throw error;
    }

    session.set(key, value);
  },
  removeItem: (key: string): void => {
    session.delete(key);
  },
};

(globalThis as any).window = {
  alert: (message: string): void => {
    alerts.push(message);
  },
  location: {
    reload: (): void => {
      reloads += 1;
    },
  },
};

const failures: string[] = [];
const checks: string[] = [];

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks.push(description);

  if (actual !== expected) {
    failures.push(
      `${description}\n    expected: ${expected}\n    actual:   ${actual}`
    );
  }
};

/**
 * What a save this version made has that one made by an older version lacks (`saveRepairs.ts`), around `file`'s own:
 *  without them, a save isn't loaded as it is.
 */
const madeNow = (file: { entities: unknown[]; [field: string]: unknown }) => ({
  // What every save has, or it isn't one (`saveShapeError`).
  engine: { plugins: {} },
  meta: {},
  ...file,
  pluginSet: 'civ1-enhanced',
  cityNames: { taken: [], counter: 1 },
  entities: [
    ...file.entities,
    {
      id: 'GameDifficulty-1',
      type: 'GameDifficulty',
      keys: ['id', 'difficulty'],
      state: { _difficulty: { $class: 'Prince' } },
    },
  ],
  registries: { difficulty: ['GameDifficulty-1'] },
});

/**
 * A save of roughly the shape `loadSaveFromFile` insists on, at a given size.
 *
 * Repetitive on purpose: a real save is mostly repeated field names and
 * `{"$ref":"Tile-1f4"}`, which is why it gzips to a fortieth of itself.
 */
const save = (characters: number): string => {
  const entity = (index: number): unknown => ({
      $id: `Tile-${index.toString(16)}`,
      $class: 'Tile',
      terrain: { $ref: 'Terrain-1' },
      improvements: [],
    }),
    perEntity = JSON.stringify(entity(0)).length + 1,
    entities = [];

  for (let index = 0; index * perEntity < characters; index++) {
    entities.push(entity(index));
  }

  return JSON.stringify(
    madeNow({
      format: 2,
      entities: [
        ...entities,
        {
          id: 'World-1',
          type: 'World',
          state: { _topologyId: 'square', _generatorId: null, _seed: null },
        },
      ],
    })
  );
};

const gzipped = async (data: string): Promise<Uint8Array<ArrayBuffer>> =>
  new Uint8Array(
    await new Response(
      new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'))
    ).arrayBuffer()
  );

const reset = () => {
  session.clear();
  resetStore();
  alerts = [];
  reloads = 0;
};

(async () => {
  await i18next.init({ lng: 'en', defaultNS: 'default', ns: ['default'] });
  await import('./lib/strings');

  expect(
    'a file name keeps what a file system will take',
    fileName('The Aztec, turn 130, 1000BC', 'json.gz'),
    'The Aztec, turn 130, 1000BC.civ-clone.json.gz'
  );

  // The bug: gzipped this is a couple of hundred KB, and it is the 8MB inside
  // it that has to cross the reload.
  reset();

  const large = save(8 * 1024 * 1024);

  // The premise, so this cannot quietly stop testing what it is named for.
  let refused = '';

  try {
    sessionStorage.setItem('civ-clone:pending-save', large);
  } catch (error) {
    refused = (error as Error).name;
  }

  expect(
    'a turn-130 save is too big for sessionStorage',
    refused,
    'QuotaExceededError'
  );

  session.clear();

  await loadSaveFromFile(
    new File([await gzipped(large)], 'large.civ-clone.json.gz')
  );

  expect(
    'a save larger than the sessionStorage limit is handed over (#5)',
    storedRecords().get(session.get('civ-clone:pending-save')!),
    large
  );
  expect('and the page reloads into it', reloads, 1);
  expect('with nothing said to the player', alerts.length, 0);
  expect(
    'and only a marker left in sessionStorage',
    (session.get('civ-clone:pending-save') ?? '').length < 64,
    true
  );

  expect(
    'the save comes back after the reload, with no seat changed, and what a fixed copy of it would be kept as',
    JSON.stringify(await takePendingSave()),
    JSON.stringify({
      data: large,
      seats: {},
      fixAs: { name: 'civ-clone (fixed)' },
    })
  );
  expect(
    'once, and only once — one reload, one go',
    await takePendingSave(),
    null
  );

  // `sessionStorage` is per-tab; the store it now sits in is per-origin.
  reset();

  await loadSaveFromFile(new File([await gzipped(large)], 'large.json.gz'));
  session.clear();

  expect(
    'a save with no marker is not another tab’s to take',
    await takePendingSave(),
    null
  );

  // Two tabs loading at once (#1155): each has a `sessionStorage` of its own, swapped in here as each acts, over the
  //  one store they share.
  reset();

  const tabs: [string, string][][] = [[], []],
    inTab = async <T>(tab: number, act: () => Promise<T>): Promise<T> => {
      session.clear();
      tabs[tab]!.forEach(([key, value]) => session.set(key, value));

      const result = await act();

      tabs[tab] = [...session];

      return result;
    },
    handOver = (tab: number, data: string): Promise<void> =>
      inTab(tab, () => handOverLoad({ data, seats: {} })),
    read = (tab: number): Promise<string | null> =>
      inTab(tab, async () => (await readPendingSave())?.data ?? null);

  await handOver(0, 'first tab’s');
  await handOver(1, 'second tab’s');

  const firstReads = await read(0);

  await inTab(0, discardPendingSave);

  expect(
    'two tabs loading at once each read their own save, and the one finished first leaves the other’s',
    JSON.stringify([firstReads, await read(1), storedRecords().size]),
    JSON.stringify(['first tab’s', 'second tab’s', 1])
  );

  // The first's art failed, and it's reloaded after the second handed its own over.
  reset();
  tabs[0] = [];
  tabs[1] = [];

  await handOver(0, 'first tab’s');
  await read(0);
  await handOver(1, 'second tab’s');

  expect(
    'a tab reloading to try again reads its own save, not the one handed over since',
    await read(0),
    'first tab’s'
  );

  // A tab handing over again before it has loaded leaves only the newer record.
  await handOver(0, 'first tab’s again');

  expect(
    'a tab handing over again replaces its own record only',
    JSON.stringify([await read(0), await read(1), storedRecords().size]),
    JSON.stringify(['first tab’s again', 'second tab’s', 2])
  );

  // Left by tabs closed before they loaded: cleared by age at a later hand-over, an older build's counted from when
  //  it's first seen. And that build's marker still finds its save.
  const { now } = Date,
    day = 24 * 60 * 60 * 1000;
  let later = 0;

  Date.now = (): number => now() + later;

  try {
    reset();
    tabs[0] = [];
    tabs[1] = [['civ-clone:pending-save', 'waiting']];
    storedRecords().set('civ-clone:pending-save', 'an older build’s');

    expect(
      'a save handed over by an older build, marked only as waiting, is still read',
      await read(1),
      'an older build’s'
    );

    tabs[1] = [];
    await handOver(1, 'left by a closed tab');
    later = day / 2;
    tabs[1] = [];
    await handOver(1, 'a later one');

    expect(
      'records less than a day old are left for their tabs',
      [...storedRecords().values()].filter(
        (value) => !/^\d+$/.test(value as string)
      ).length,
      3
    );

    later = day * 1.25;
    tabs[1] = [];
    await handOver(1, 'the latest');

    expect(
      'and those more than a day old are cleared, an older build’s from when it was first seen',
      JSON.stringify([...storedRecords().values()].sort()),
      JSON.stringify(['a later one', 'the latest'])
    );
  } finally {
    Date.now = now;
  }

  // Discarding an older build's takes its record only.
  reset();
  tabs[0] = [['civ-clone:pending-save', 'waiting']];
  tabs[1] = [];
  storedRecords().set('civ-clone:pending-save', 'an older build’s');
  await handOver(1, 'second tab’s');
  await inTab(0, discardPendingSave);

  expect(
    'discarding an older build’s save leaves another tab’s',
    JSON.stringify([
      storedRecords().has('civ-clone:pending-save'),
      await read(1),
    ]),
    JSON.stringify([false, 'second tab’s'])
  );

  // Read, not taken, until its load is sent (#1114): a load that stops before then, as its map's art couldn't be
  //  loaded, is tried again by reloading.
  reset();

  const retried = save(1024);

  await loadSaveFromFile(new File([retried], 'retried.civ-clone.json'));

  expect(
    'a save read for loading is still there to read after a reload, until it is discarded',
    JSON.stringify([
      (await readPendingSave())?.data,
      (await readPendingSave())?.data,
      await discardPendingSave().then(readPendingSave),
    ]),
    JSON.stringify([retried, retried, null])
  );

  // On a page that can load a save where it is (#673), it is given the save and its seats: nothing is handed over, and
  //  nothing reloads.
  reset();

  const here: PendingLoad[] = [];

  provideSaveLoader((load): void => {
    here.push(load);
  });

  await loadSaveFromFile(new File([retried], 'here.civ-clone.json'));

  provideSaveLoader(null);

  expect(
    'a page that can load a save where it is is given it, with nothing handed over and no reload',
    JSON.stringify([
      here,
      reloads,
      storedRecords().size,
      session.size,
      alerts.length,
    ]),
    JSON.stringify([
      [{ data: retried, seats: {}, fixAs: { name: 'civ-clone (fixed)' } }],
      0,
      0,
      0,
      0,
    ])
  );

  await loadSaveFromFile(new File([retried], 'again.civ-clone.json'));

  expect(
    'and one that no longer can hands it over and reloads, as before',
    JSON.stringify([here.length, reloads]),
    JSON.stringify([1, 1])
  );

  // A plain-JSON save, as a browser with no `CompressionStream` writes.
  reset();

  const small = save(1024);

  await loadSaveFromFile(new File([small], 'small.civ-clone.json'));

  expect(
    'an uncompressed save reads too',
    (await takePendingSave())?.data,
    small
  );

  // An autosave (#653) is the gzipped file kept as a Blob, with no file name, and loads as a file does.
  reset();

  await loadSaveFromFile(new Blob([await gzipped(small)]));

  expect(
    'an autosave, a Blob rather than a File, loads as a file does',
    (await takePendingSave())?.data,
    small
  );

  // The seats reassigned before the load go over with it (#608), and a load called off at the seats loads nothing.
  reset();

  await loadSaveFromFile(
    new File([small], 'small.civ-clone.json'),
    async () => ({
      'Player-2': { kind: 'human', name: 'Pat' },
    })
  );

  expect(
    'the seats reassigned come back with the save',
    JSON.stringify((await takePendingSave())?.seats),
    JSON.stringify({ 'Player-2': { kind: 'human', name: 'Pat' } })
  );

  reset();

  await loadSaveFromFile(
    new File([small], 'small.civ-clone.json'),
    async () => null
  );

  expect(
    'a load called off at the seats hands nothing over',
    storedRecords().size,
    0
  );
  expect('and does not reload', reloads, 0);
  expect('and says nothing', alerts.length, 0);

  // Asking for the seats failing (the worker not saying what AI clients there are) is said, as a file that can't be
  //  read is, and nothing loads.
  reset();

  let askFailed: Error | null = null;

  await loadSaveFromFile(
    new File([small], 'small.civ-clone.json'),
    async () => {
      throw new Error('no answer');
    }
  ).catch((error: Error) => (askFailed = error));

  expect(
    'a failure asking for the seats is reported',
    alerts[0],
    t('SavedGame.could-not-read', { error: 'no answer' })
  );
  expect('and rejects', askFailed !== null, true);
  expect('and nothing is handed over', storedRecords().size, 0);

  // Seats left in the slot from a load that never happened, or not ours, count for nothing.
  reset();

  await loadSaveFromFile(new File([small], 'small.civ-clone.json'));
  sessionStorage.setItem('civ-clone:pending-save-seats', 'not json');

  expect(
    'seats that cannot be read come back as none',
    JSON.stringify((await takePendingSave())?.seats),
    '{}'
  );

  reset();
  sessionStorage.setItem(
    'civ-clone:pending-save-seats',
    JSON.stringify({ 'Player-1': { kind: 'human' } })
  );

  expect(
    'seats with no save waiting are nothing to take',
    await takePendingSave(),
    null
  );
  expect(
    'and are gone with it',
    sessionStorage.getItem('civ-clone:pending-save-seats'),
    null
  );

  // Storage refused: the page must not reload, because there would be nothing
  // on the other side of it.
  reset();
  failStore(new Error('the quota has been exceeded'));

  let thrown: Error | null = null;

  await loadSaveFromFile(new File([small], 'small.civ-clone.json')).catch(
    (error: Error) => (thrown = error)
  );

  expect('a hand-over that fails tells the player', alerts.length, 1);
  expect(
    'saying the game has not been loaded',
    alerts[0],
    t('SavedGame.could-not-hand-over', { error: 'the quota has been exceeded' })
  );
  expect('and does not reload', reloads, 0);
  expect('and rejects, rather than failing silently', thrown !== null, true);

  failStore(null);

  expect('leaving no marker behind', session.size, 0);
  expect('and nothing in the store', storedRecords().size, 0);

  // A file that is not a save never reaches the hand-over.
  reset();

  await loadSaveFromFile(
    new File([JSON.stringify({ hello: 'world' })], 'notes.json')
  ).catch(() => {});

  expect(
    'a file that is not a save is reported',
    alerts[0],
    t('SavedGame.could-not-read', { error: t('SavedGame.not-a-save') })
  );
  expect('and nothing is handed over', storedRecords().size, 0);
  expect('and the page stays where it is', reloads, 0);

  // A save on a grid that can't be drawn here is refused before the reload, and the player stays on the menu (#89).
  // The grid is the `World`'s saved `_topologyId`; a save made before it was recorded has none, and is fixed as square.
  const onGrid = (topologyId?: string): string =>
    JSON.stringify(
      madeNow({
        format: 2,
        entities: [
          { id: 'Player-1', type: 'Player', keys: [], state: {} },
          {
            id: 'World-1',
            type: 'World',
            keys: ['id', 'height', 'tiles', 'width'],
            state: {
              _height: 2,
              _tiles: [],
              ...(topologyId === undefined ? {} : { _topologyId: topologyId }),
              _generatorId: null,
              _seed: null,
              _width: 2,
            },
          },
        ],
      })
    );

  expect(
    'the grid comes from the World',
    [undefined, 'square', 'hex-odd-r']
      .map((topologyId) => savedTopologyId(JSON.parse(onGrid(topologyId))))
      .join(),
    ',square,hex-odd-r'
  );
  expect(
    'and a save made before it was recorded is fixed as square',
    savedTopologyId(asRepaired(JSON.parse(onGrid()))),
    'square'
  );

  // A save made now needs no fixing; one made by an older version, without its grid recorded, does (`saveRepairs.ts`).
  expect(
    'a save made now needs no fixing, and one from before its grid was recorded does',
    JSON.stringify(
      ['square', undefined].map((topologyId) =>
        repairsNeeded(JSON.parse(onGrid(topologyId)))
      )
    ),
    JSON.stringify([[], ['world-topology']])
  );

  // Asked, and the player leaves it: nothing is loaded, or said.
  reset();

  let asked = 0;

  await loadSaveFromFile(
    new File([onGrid()], 'old.civ-clone.json'),
    undefined,
    {
      askRepair: async () => {
        asked += 1;

        return false;
      },
    }
  );

  expect(
    'offered for fixing and left, nothing is loaded or said',
    JSON.stringify([asked, alerts.length, storedRecords().size, reloads]),
    JSON.stringify([1, 0, 0, 0])
  );

  // Asked, and the player tries to fix it: it is handed over as it is, to be fixed as it loads, with its seats as they
  //  were, and the name its fixed copy is kept under. Its seats aren't asked about.
  reset();

  let seatsAsked = 0;

  await loadSaveFromFile(
    new File([onGrid()], 'old.civ-clone.json'),
    async () => {
      seatsAsked += 1;

      return {};
    },
    {
      askRepair: async () => true,
      name: 'The Aztec, turn 130',
      details: { civilization: 'Aztec', turn: 130, year: -1000 },
    }
  );

  const fixing = await takePendingSave();

  expect(
    'tried, it is handed over as it is, to be fixed, under its name marked fixed',
    JSON.stringify([
      seatsAsked,
      reloads,
      fixing?.data === onGrid(),
      fixing?.seats,
      fixing?.repair,
    ]),
    JSON.stringify([
      0,
      1,
      true,
      {},
      {
        name: 'The Aztec, turn 130 (fixed)',
        details: { civilization: 'Aztec', turn: 130, year: -1000 },
      },
    ])
  );

  // On this page, as any other: the same, without a reload.
  reset();

  let fixedHere: PendingLoad | null = null;

  provideSaveLoader((load): void => {
    fixedHere = load;
  });

  await loadSaveFromFile(
    new File([onGrid()], 'old.civ-clone.json'),
    undefined,
    {
      askRepair: async () => true,
    }
  );

  provideSaveLoader(null);

  expect(
    'on this page, it is loaded to be fixed there, named civ-clone when the file names itself nothing',
    JSON.stringify([reloads, (fixedHere as PendingLoad | null)?.repair]),
    JSON.stringify([0, { name: 'civ-clone (fixed)' }])
  );

  // A page that has to be replaced hands the save over to the next whole, its fix too.
  reset();

  await handOverLoad({
    data: onGrid(),
    seats: {},
    repair: { name: 'old (fixed)', details: { civilization: 'Aztec' } },
  } as PendingLoad);

  const handedOverFixing = await takePendingSave();

  expect(
    'a save handed over to be fixed is still to be fixed on the page after, under the same name',
    JSON.stringify([reloads, handedOverFixing?.repair]),
    JSON.stringify([
      1,
      { name: 'old (fixed)', details: { civilization: 'Aztec' } },
    ])
  );

  // A save loaded as it is takes along what its fixed copy would be kept as, should the worker refuse it after all.
  reset();

  await handOverLoad({
    data: onGrid('square'),
    seats: {},
    fixAs: { name: 'Mine (fixed)', details: { civilization: 'Aztec' } },
  } as PendingLoad);

  expect(
    'a save handed over as it is still knows what its fixed copy would be kept as',
    JSON.stringify((await takePendingSave())?.fixAs),
    JSON.stringify({ name: 'Mine (fixed)', details: { civilization: 'Aztec' } })
  );

  // One that only needs repairs made without asking (`quiet`), such as its city names (#120), loads as any other.
  reset();

  const withoutCityNames = JSON.parse(onGrid('square'));

  delete withoutCityNames.cityNames;

  let askedOfQuiet = 0;

  await loadSaveFromFile(
    new File([JSON.stringify(withoutCityNames)], 'quiet.civ-clone.json'),
    undefined,
    {
      askRepair: async () => {
        askedOfQuiet += 1;

        return true;
      },
    }
  );

  const quietly = await takePendingSave();

  expect(
    'a save needing only repairs made without asking is not offered for fixing, and loads as it is',
    JSON.stringify([askedOfQuiet, reloads, quietly?.repair, quietly?.data]),
    JSON.stringify([0, 1, undefined, JSON.stringify(withoutCityNames)])
  );

  // One in a format this version doesn't read is said to be, and not offered for fixing, though it needs it too.
  reset();

  let askedOfFormat1 = 0;

  await loadSaveFromFile(
    new File(
      [JSON.stringify({ ...JSON.parse(onGrid()), format: 1 })],
      'format1.civ-clone.json'
    ),
    undefined,
    {
      askRepair: async () => {
        askedOfFormat1 += 1;

        return true;
      },
    }
  ).catch(() => {});

  expect(
    'a save in another format is said to be, not offered for fixing, and not handed over',
    JSON.stringify([
      askedOfFormat1,
      alerts.join() ===
        t('SavedGame.could-not-read', {
          error: t('SavedGame.unsupported-format', { format: '1', reads: 2 }),
        }),
      storedRecords().size,
    ]),
    JSON.stringify([0, true, 0])
  );

  // One whose repair can't be made, as it holds something no version wrote, is said to be one that couldn't be fixed.
  reset();

  const broken = JSON.parse(onGrid());

  broken.entities.push({ id: 'CityBuild-1', type: 'CityBuild', state: 'x' });
  broken.registries.cityBuilds = ['CityBuild-1'];

  let brokenThrown: Error | null = null;

  await loadSaveFromFile(
    new File([JSON.stringify(broken)], 'broken.civ-clone.json'),
    undefined,
    { askRepair: async () => true }
  ).catch((error: Error) => (brokenThrown = error));

  expect(
    'an old save whose repair throws is said to be one that couldn’t be fixed, with why, and is not handed over',
    JSON.stringify([
      alerts.length,
      (alerts[0] ?? '').startsWith(
        t('SavedGame.repair.could-not-fix', { error: '' })
      ),
      brokenThrown !== null,
      storedRecords().size,
    ]),
    JSON.stringify([1, true, true, 0])
  );

  reset();

  thrown = null;

  // The pixel art's hexagonal and isometric sheets couldn't be loaded, so no set is installed for hex or isometric:
  //  hex's ships with civ.one, so there's nothing to import, and the grid is said to be one that can't be drawn (#1063);
  //  isometric's can be drawn with Civilization II's too, which is named.
  installTilesets({
    'hex-pixelart': { complete: false, metadata: null },
    'iso-pixelart': { complete: false, metadata: null },
  });

  await loadSaveFromFile(
    new File([onGrid('hex-odd-r')], 'hex.civ-clone.json')
  ).catch((error: Error) => (thrown = error));

  expect(
    'a save on a grid that cannot be drawn is refused, naming the grid, and no art that ships to import',
    alerts.join(),
    t('SavedGame.needs-grid', { grid: 'Hex' })
  );
  expect('and nothing is handed over', storedRecords().size, 0);
  expect('and no marker is left', session.size, 0);
  expect('and the page stays on the menu', reloads, 0);
  expect('and it rejects', thrown !== null, true);

  reset();

  await loadSaveFromFile(
    new File([onGrid('triangles')], 'triangles.civ-clone.json')
  ).catch(() => {});

  expect(
    'a grid nobody has heard of is named as it is',
    alerts.join(),
    t('SavedGame.needs-grid', { grid: 'triangles' })
  );
  expect('and is not handed over either', storedRecords().size, 0);

  reset();

  await loadSaveFromFile(
    new File([onGrid('staggered-iso')], 'iso.civ-clone.json')
  ).catch(() => {});

  expect(
    "an isometric save with neither the isometric pixel art nor Civ2's art is refused, saying to import Civ2's (#97)",
    alerts.join(),
    'That save’s map is Isometric, drawn with art from Civilization II, which hasn’t been imported, so it has not been loaded. Import it in Options, under Art and sound, then load the save again.'
  );

  // The sheets that ship failed as the page started (#1193): tried again before the save is refused, on the menu, and
  //  said, with what else would do.
  {
    const { loadHostedPack } = assetStore,
      loadWith = async (topologyId: string): Promise<string> => {
        reset();
        await loadSaveFromFile(
          new File([onGrid(topologyId)], 'art.civ-clone.json')
        ).catch(() => {});

        return alerts.join();
      };

    ['hex-pixelart', 'iso-pixelart'].forEach((id) =>
      setSheetFailed(id, 'Failed to fetch')
    );
    assetStore.loadHostedPack = async (): Promise<void> => {
      throw new Error('Failed to fetch');
    };

    expect(
      'a save whose art couldn’t be loaded is refused saying so, where there’s nothing to import',
      await loadWith('hex-odd-r'),
      'That save’s map is Hex, drawn with Pixel art (hexagonal), which couldn’t be loaded (Failed to fetch), so the save has not been loaded. Check that you’re online, then load it again.'
    );
    expect(
      'and what to import instead, where something can be',
      await loadWith('staggered-iso'),
      'That save’s map is Isometric, drawn with Pixel art (isometric), which couldn’t be loaded (Failed to fetch), so the save has not been loaded. Check that you’re online, then load it again, or import Civilization II in Options, under Art and sound.'
    );
    expect('and neither is handed over', storedRecords().size, 0);

    assetStore.loadHostedPack = async (): Promise<void> => {};

    expect(
      'once its art can be loaded again, nothing is said',
      await loadWith('hex-odd-r'),
      ''
    );
    expect('and it loads', storedRecords().size, 1);

    assetStore.loadHostedPack = loadHostedPack;
    setSheetFailed('iso-pixelart', null);
    reset();
  }
  expect('and is not handed over', storedRecords().size, 0);

  // The sets installed as the page installs them: the pixel art's hexagonal and isometric ones with them, as they ship
  //  (#1063), so a save on hex or isometric loads.
  installTilesets({});

  for (const topologyId of ['square', 'hex-odd-r', 'staggered-iso']) {
    reset();

    await loadSaveFromFile(
      new File([onGrid(topologyId)], 'square.civ-clone.json')
    );

    expect(
      `a save on ${topologyId} grid loads`,
      JSON.stringify([
        alerts.length,
        reloads,
        (await takePendingSave())?.data ?? null,
      ]),
      JSON.stringify([0, 1, onGrid(topologyId)])
    );
  }

  // A browser that blocks storage throws on touching it: there is no save to take, and the game starts (#850).
  reset();

  const working = (globalThis as any).sessionStorage,
    blocked = (): never => {
      const error = new Error('The operation is insecure.');

      error.name = 'SecurityError';

      throw error;
    };

  (globalThis as any).sessionStorage = {
    getItem: blocked,
    setItem: blocked,
    removeItem: blocked,
  };

  let blockedThrown: string | null = null,
    blockedTaken: unknown = 'not asked';

  try {
    blockedTaken = await takePendingSave();
  } catch (error) {
    blockedThrown = (error as Error).name;
  }

  expect(
    'with storage blocked there is no save to take, and nothing is thrown or said',
    JSON.stringify([blockedThrown, blockedTaken, alerts.length]),
    JSON.stringify([null, null, 0])
  );

  (globalThis as any).sessionStorage = working;

  // How the page goes on from what it has open (#673, #2052): here, unless a new page is needed, which reads a save
  //  still waiting in storage, or is handed one chosen on this page.
  {
    const chosen = { data: '{}', seats: {} } as PendingLoad;

    expect(
      'the page goes on here, or reloads for the menu or a waiting save, or hands a chosen one over',
      JSON.stringify([
        reopening(null, false, false),
        reopening(chosen, true, false),
        reopening(chosen, false, false),
        reopening(null, false, true),
        reopening(chosen, true, true),
        reopening(chosen, false, true),
      ]),
      JSON.stringify(['here', 'here', 'here', 'reload', 'reload', 'hand-over'])
    );
  }

  // What was raised in a game handed over is kept for that save alone (#2343): not for the menu it's given up for, nor
  //  for another save loaded from there, whose player may well have the same id.
  {
    const chosen: PendingLoad = { data: '{}', seats: {} },
      keptFor = (load: PendingLoad | null, handedOver: boolean): boolean => {
        storeCarriedRaised({ turn: 1, kept: [], player: 'Player-1' });
        keepRaisedFor(load, handedOver);

        return takeCarriedRaised() !== null;
      };

    expect(
      'what was raised is kept for the save handed over with it, and for no other game',
      JSON.stringify([
        keptFor(chosen, true),
        keptFor(chosen, false),
        keptFor(null, true),
        keptFor(null, false),
      ]),
      JSON.stringify([true, false, false, false])
    );
    // The page's own start can't be run here.
    expect(
      'and the page says so of whatever it opens',
      /async #open\([^{]*\{[^}]*keepRaisedFor\(pendingLoad, handedOver\);/.test(
        readFileSync(join('packages', 'game', 'bootstrap.ts'), 'utf8')
      ),
      true
    );
  }

  // The worker's offer to fix a save loaded as it is (#2052): left, back to the menu; taken, loaded again to be fixed,
  //  kept as the page said (`fixAs`) or, where it said nothing, by the file's own name; one that can't be loaded again,
  //  back to the menu.
  {
    const offered = async (
      load: PendingLoad,
      answer: boolean,
      loads: boolean = true
    ): Promise<unknown[]> => {
      const happened: unknown[] = [];

      await offerToFix(load, {
        ask: async (): Promise<boolean> => answer,
        load: async (again: PendingLoad): Promise<void> => {
          happened.push(['load', again]);

          if (!loads) {
            throw new Error('refused');
          }
        },
        toMenu: (): void => void happened.push('menu'),
      });

      return happened;
    };

    const named = {
        data: JSON.stringify({ meta: { name: 'Rome 1200' } }),
        seats: {},
      },
      kept = { ...named, fixAs: { name: 'Kept as' } };

    expect(
      'left, the menu; taken, loaded to be fixed, as the page said or by its name; not loaded, the menu',
      JSON.stringify([
        await offered(kept, false),
        await offered(kept, true),
        await offered(named, true),
        await offered(kept, true, false),
      ]),
      JSON.stringify([
        ['menu'],
        [['load', { data: kept.data, seats: {}, repair: { name: 'Kept as' } }]],
        [
          [
            'load',
            {
              data: named.data,
              seats: {},
              repair: {
                name: t('SavedGame.repair.name', { name: 'Rome 1200' }),
              },
            },
          ],
        ],
        [
          ['load', { data: kept.data, seats: {}, repair: { name: 'Kept as' } }],
          'menu',
        ],
      ])
    );
  }

  // A save handed over that can't be fixed is said to be, forgotten, and left for the menu, rather than a start that
  //  stopped whose "try again" makes the same repair again (#2052); one that can is the page's copy, repaired.
  {
    const handled = async (
      handedOver: boolean,
      fails: boolean,
      stillOpen: boolean = true,
      data: string = JSON.stringify({ format: 2 })
    ): Promise<unknown[]> => {
      const happened: unknown[] = [],
        error = console.error;

      console.error = (): void => {};

      try {
        const save = await repairedSave({ data, seats: {} }, handedOver, {
          alert: (message): void => void happened.push(['alert', message]),
          discard: async (): Promise<void> => void happened.push('discard'),
          toMenu: (): void => void happened.push('menu'),
          stillOpen: (): boolean => stillOpen,
          repair: <T>(file: T): T => {
            if (fails) {
              throw new Error('no world');
            }

            return { ...file, repaired: true };
          },
        });

        return [save, ...happened];
      } finally {
        console.error = error;
      }
    };

    const couldNot = t('SavedGame.repair.could-not-fix', {
      error: 'no world',
    });

    expect(
      'fixed, the copy; not, said, forgotten where it waited, and the menu while the page is still on it',
      JSON.stringify([
        await handled(true, false),
        await handled(true, true),
        await handled(false, true),
        await handled(true, true, false),
        (await handled(true, false, true, '{')).map((step) =>
          Array.isArray(step) ? step[0] : step
        ),
      ]),
      JSON.stringify([
        [{ format: 2, repaired: true }],
        [null, ['alert', couldNot], 'discard', 'menu'],
        [null, ['alert', couldNot], 'menu'],
        [null, ['alert', couldNot], 'discard'],
        // One that no longer reads at all, too.
        [null, 'alert', 'discard', 'menu'],
      ])
    );
  }

  // A repair made without asking (`quiet`) is so only for a while (`saveRepairs.ts`): once its `quietUntil` has passed,
  //  every save it was for has had six weeks to be saved again and heal, so it goes.
  const today = new Date().toISOString().slice(0, 10);

  (saveRepairs as readonly SaveRepair[]).forEach((repair): void => {
    if (repair.quiet === true) {
      expect(
        `the quiet repair '${repair.id}' is past its quietUntil (${repair.quietUntil}): delete it from saveRepairs.ts, or drop \`quiet\` so it goes through the dialog`,
        today <= repair.quietUntil,
        true
      );
    }
  });

  if (failures.length) {
    console.error(`FAIL savedGame\n  ${failures.join('\n  ')}`);

    process.exit(1);
  }

  console.log(`PASS savedGame (${checks.length} checks)`);
})();
