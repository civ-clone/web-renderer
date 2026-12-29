// What a save made by an older version needs before it can be played here, read from the file alone, so that the page
//  can tell before it loads one and the worker can mend one it's asked to. Nothing here touches the engine.
//
// A save is loaded as it is, or not at all: one that needs any of these is refused, and the player can ask for it to
//  be fixed (`Try to fix this save`), which loads a copy with them made, and keeps that copy as a save of its own.
//  Saved again, the game has every one of them made, so a fixed copy never needs fixing again.
//
// A repair is `quiet`, made as any save loads without asking, only if it is minor and heals on the next save (the file
//  saved after it no longer matches its `needs`), and only for a while: its `quietUntil`, at most about six weeks after
//  it was `added`. A suite fails once that has passed (`tests/ui/savedGame.ts`): the repair is then deleted, or loses
//  `quiet` and goes through the dialog with the rest. Everything else goes through the dialog.

import { FORMAT } from '@civ-clone/core-save-game/SaveGame';
import { HUMAN_CLIENT } from './savedSeats';
import type { SaveDetails } from '../Transport';

type Reference = { $ref: string };

type Entity = {
  id: string;
  type?: string;
  keys?: string[];
  state?: { [field: string]: unknown };
};

/** A save as its file has it, before anything is made of it: every part optional, as a file can be hand-written. */
export type RawSave = {
  format?: unknown;
  engine?: { plugins?: { [name: string]: string } };
  meta?: { name?: unknown; createdAt?: unknown };
  idCounters?: { [type: string]: number };
  entities?: Entity[];
  registries?: { [slot: string]: string[] };
  clients?: { playerId?: unknown; kind?: unknown; module?: unknown }[];
  cityNames?: unknown;
  pluginSet?: unknown;
  addOns?: unknown;
  also?: unknown;
};

/** What the worker knows of itself that a repair needs: the set every plugin was in before there were sets (#668). */
export type SaveRepairContext = {
  setForSavesWithoutOne?: string;
};

type RepairBase = {
  // How it's known, to the worker and in tests.
  id: string;
  // Where the change it makes up for came from, and when.
  issue: string;
  added: string;
  // Whether the save needs it: false for anything a file doesn't hold the way it expects, which `hydrate` says more
  //  about.
  needs: (file: RawSave) => boolean;
} & (
  | { quiet?: never; quietUntil?: never }
  | {
      // Made as any save loads, without asking: a save that needs only these isn't refused, and nothing is kept. Until
      //  `quietUntil`, at most about six weeks after `added`, when it's deleted or goes through the dialog (above).
      quiet: true;
      quietUntil: string;
    }
);

/** Made on the file before it's hydrated. */
export type FileRepair = RepairBase & {
  stage: 'file';
  repair: (file: RawSave, context: SaveRepairContext) => void;
};

/** Made on the game once the file's been hydrated into it: by the worker, which has the engine (`saveRepair.ts`). */
export type GameRepair = RepairBase & { stage: 'game' };

export type SaveRepair = FileRepair | GameRepair;

const entitiesOf = (file: RawSave): Entity[] =>
    Array.isArray(file.entities)
      ? file.entities.filter(
          (entity): entity is Entity =>
            typeof entity === 'object' &&
            entity !== null &&
            typeof entity.id === 'string'
        )
      : [],
  stateOf = (entity: Entity | undefined): { [field: string]: unknown } =>
    typeof entity?.state === 'object' && entity.state !== null
      ? entity.state
      : {},
  refOf = (value: unknown): string | null =>
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Reference).$ref === 'string'
      ? (value as Reference).$ref
      : null,
  // The entities a registry slot lists, in its order.
  registered = (file: RawSave, slot: string): Entity[] => {
    const ids = file.registries?.[slot],
      byId = new Map(entitiesOf(file).map((entity) => [entity.id, entity]));

    return (Array.isArray(ids) ? ids : [])
      .map((id) => byId.get(id))
      .filter((entity): entity is Entity => entity !== undefined);
  },
  // `version` before `than`, both as `major.minor.patch`: false for anything else, which says nothing either way.
  versionBefore = (version: unknown, than: string): boolean => {
    const parse = (value: string): number[] | null => {
        const match = value.match(/^(\d+)\.(\d+)\.(\d+)/);

        return match ? match.slice(1, 4).map(Number) : null;
      },
      a = typeof version === 'string' ? parse(version) : null,
      b = parse(than);

    if (a === null || b === null) {
      return false;
    }

    const index = a.findIndex((part, i) => part !== b[i]);

    return index !== -1 && a[index]! < b[index]!;
  };

/**
 * Fields a class has had since `added`, which a save made before has none of, by the registry slot its entities are
 *  listed in, with the value each starts with: put in, so that the game saved again holds them, as `hydrate` restores
 *  fields rather than starting them.
 */
const missingFields = (
  slot: string,
  fields: { [field: string]: () => unknown }
): Pick<FileRepair, 'needs' | 'repair'> => ({
  needs: (file) =>
    registered(file, slot).some((entity) =>
      Object.keys(fields).some((field) => !(field in stateOf(entity)))
    ),
  repair: (file) =>
    registered(file, slot).forEach((entity) => {
      entity.state ??= {};

      Object.entries(fields).forEach(([field, initial]) => {
        if (!(field in entity.state!)) {
          entity.state![field] = initial();
        }
      });
    }),
});

/**
 * Keys an entity sends a client, which a save made before one was added lacks (as listed by the class, today): added,
 *  as the class's `onHydrated` adds them, so the file has them too.
 */
const missingKeys = (
  slot: string,
  keys: string[]
): Pick<FileRepair, 'needs' | 'repair'> => ({
  needs: (file) =>
    registered(file, slot).some((entity) =>
      keys.some((key) => !(entity.keys ?? []).includes(key))
    ),
  repair: (file) =>
    registered(file, slot).forEach((entity) => {
      const have = Array.isArray(entity.keys) ? entity.keys : [];

      entity.keys = [...have, ...keys.filter((key) => !have.includes(key))];
    }),
});

// Plugins replaced by another under a new name, and the classes renamed with them: a save made before records the old
//  ones. Diplomats meet a leader, not a king (#304, #915).
// The package the twelve civilizations Civ1 lacks came from, before the Civilizations add-on (#2298).
const WORLD_CIVILIZATIONS = '@civ-clone/civ1-world-civilizations';
// The rules of a game with city states, which Civ1's sets have only from the City states add-on (#2299).
const CITY_STATE_RULES = '@civ-clone/base-city-state';
// Civ2's cities load those rules' package in every game, to ask who is a city state (#1133), so there it says nothing.
const CIV2_CITIES = '@civ-clone/civ2-city';

const renamedPlugins: { [plugin: string]: string } = {
    '@civ-clone/base-unit-action-meet-with-king':
      '@civ-clone/base-unit-action-meet-with-leader',
  },
  renamedClasses: { [type: string]: string } = {
    MeetWithKing: 'MeetWithLeader',
  };

// Whether a saved entity is a diplomatic interaction as `core-diplomacy` before 0.1.6 wrote one: its rule registry
//  written out with it, beside its players.
const heldCollaborators = (entity: Entity): boolean => {
  const state = stateOf(entity);

  return '_ruleRegistry' in state && '_players' in state;
};

// The players a `Contact` is between, in a stable order, as one string.
const pairOf = (entity: Entity): string =>
  ((stateOf(entity)._players as { $set?: unknown[] } | undefined)?.$set ?? [])
    .map(refOf)
    .filter((id): id is string => id !== null)
    .sort()
    .join(' ');

// The ids of every `Contact` after the first between the same two players.
const repeatedContacts = (file: RawSave): Set<string> => {
  const seen = new Set<string>(),
    repeated = new Set<string>();

  entitiesOf(file)
    .filter(({ type }) => type === 'Contact')
    .forEach((entity) => {
      const pair = pairOf(entity) || entity.id;

      if (seen.has(pair)) {
        repeated.add(entity.id);

        return;
      }

      seen.add(pair);
    });

  return repeated;
};

/**
 * Every repair there is, oldest first, which is the order they're made in.
 */
export const saveRepairs = [
  // A tile still worked by a destroyed city: shown as worked by it, and unworkable by the city now there (#4).
  {
    id: 'released-tiles',
    issue: '#4',
    added: '2026-09-21',
    stage: 'game',
    needs: (file) => {
      const cities = new Map(
        entitiesOf(file).map((entity) => [entity.id, entity])
      );

      return registered(file, 'workedTiles').some(
        (workedTile) =>
          stateOf(cities.get(refOf(stateOf(workedTile)._city) ?? ''))
            ._destroyed === true
      );
    },
  },
  // Every diplomatic interaction written with the game's rules and turn (`core-diplomacy` before 0.1.6), and the
  //  `Turn` itself, which nothing loads: both are supplied by the game that loads it, so nothing is lost.
  {
    id: 'interaction-collaborators',
    issue: 'core-diplomacy 0.1.6',
    added: '2026-09-24',
    stage: 'file',
    needs: (file) =>
      entitiesOf(file).some(
        (entity) => entity.type === 'Turn' || heldCollaborators(entity)
      ),
    repair: (file) => {
      entitiesOf(file)
        .filter(heldCollaborators)
        .forEach((entity) => {
          delete entity.state!._ruleRegistry;
          delete entity.state!._turn;
        });

      file.entities = entitiesOf(file).filter(({ type }) => type !== 'Turn');
    },
  },
  // The names cities have been given (#120): without them, a name already used could be handed out again. Taken from
  //  the cities the file has, each against the civilization that founded it, as `hydrate` would otherwise take them.
  {
    id: 'city-names',
    issue: '#120',
    added: '2026-09-28',
    stage: 'file',
    // `hydrate` still works the names out itself for a save without them (`reclaimCityNames`), by the same rule: made
    //  without asking, and kept here for when it doesn't.
    quiet: true,
    quietUntil: '2027-01-25',
    needs: (file) =>
      typeof file.cityNames !== 'object' || file.cityNames === null,
    repair: (file) => {
      const byId = new Map(
          entitiesOf(file).map((entity) => [entity.id, entity])
        ),
        civilizationOf = (player: unknown): string | null =>
          byId.get(
            refOf(stateOf(byId.get(refOf(player) ?? ''))._civilization) ?? ''
          )?.type ?? null,
        cities = registered(file, 'cities').map(stateOf);

      file.cityNames = {
        taken: cities
          .filter(({ _name }) => typeof _name === 'string')
          .map(({ _name, _originalPlayer, _player }) => ({
            name: _name as string,
            civilization: civilizationOf(_originalPlayer ?? _player),
          })),
        counter: cities.reduce((highest, { _name }) => {
          const [, number] =
            (typeof _name === 'string' ? _name : '').match(/^City #(\d+)$/) ??
            [];

          return number ? Math.max(highest, Number(number) + 1) : highest;
        }, 1),
      };
    },
  },
  // A game played before there were difficulty levels (#173): the player is asked for one, or, with nobody playing, it
  //  is the easiest.
  {
    id: 'difficulty',
    issue: '#173',
    added: '2026-10-10',
    stage: 'game',
    needs: (file) =>
      !registered(file, 'difficulty').some(
        (entity) => stateOf(entity)._difficulty
      ),
  },
  // Whether a city builds on its own (`core-city-build` 93bdb23).
  {
    id: 'city-build-auto',
    issue: 'core-city-build 93bdb23',
    added: '2026-10-10',
    stage: 'file',
    ...missingFields('cityBuilds', { _auto: () => false }),
  },
  // A `Contact` for every move two players' units made side by side (`civ1-diplomacy` before 0.1.3): tens of thousands
  //  in a late save, which slowed every computer turn to minutes (#377). One for each pair says they've met, which is
  //  all a `Contact` is for; the first in the file is kept, and the rest go from the registries too.
  {
    id: 'repeated-contacts',
    issue: '#377',
    added: '2026-10-21',
    stage: 'file',
    needs: (file) => repeatedContacts(file).size > 0,
    repair: (file) => {
      const dropped = repeatedContacts(file);

      if (dropped.size === 0) {
        return;
      }

      file.entities = entitiesOf(file).filter(({ id }) => !dropped.has(id));

      Object.entries(file.registries ?? {}).forEach(([slot, ids]) => {
        if (Array.isArray(ids)) {
          file.registries![slot] = ids.filter((id) => !dropped.has(id));
        }
      });
    },
  },
  // The world's grid (#89): a world from before it was recorded was square.
  {
    id: 'world-topology',
    issue: '#89',
    added: '2026-10-21',
    stage: 'file',
    needs: (file) =>
      entitiesOf(file).some(
        (entity) =>
          entity.type === 'World' && !('_topologyId' in stateOf(entity))
      ),
    repair: (file) =>
      entitiesOf(file)
        .filter(({ type }) => type === 'World')
        .forEach((entity) => {
          entity.state ??= {};
          entity.state._topologyId ??= 'square';
        }),
  },
  // A save from when `kind` wasn't written: the person's client is the one class that ever served one (#608).
  {
    id: 'human-seat',
    issue: '#608',
    added: '2026-10-23',
    stage: 'file',
    needs: (file) =>
      (Array.isArray(file.clients) ? file.clients : []).some(
        (client) => client?.module === HUMAN_CLIENT && client.kind !== 'human'
      ),
    repair: (file) =>
      (Array.isArray(file.clients) ? file.clients : []).forEach((client) => {
        if (client?.module === HUMAN_CLIENT) {
          client.kind = 'human';
        }
      }),
  },
  // Why a city or a player's research has nothing on the go (`core-city-build` 8885540, `core-science` ae01379).
  {
    id: 'city-build-cleared',
    issue: 'core-city-build 8885540',
    added: '2026-10-29',
    stage: 'file',
    ...missingFields('cityBuilds', { _cleared: () => null }),
  },
  {
    id: 'research-cleared',
    issue: 'core-science ae01379',
    added: '2026-10-30',
    stage: 'file',
    ...missingFields('playerResearch', { _cleared: () => null }),
  },
  // A city's build queue (#774).
  {
    id: 'city-build-queue',
    issue: '#774',
    added: '2026-11-02',
    stage: 'file',
    ...missingFields('cityBuilds', {
      _queue: () => [],
      _queueDropped: () => [],
    }),
  },
  {
    id: 'city-build-keys',
    issue: '#774',
    added: '2026-11-02',
    stage: 'file',
    ...missingKeys('cityBuilds', [
      'id',
      'auto',
      'available',
      'building',
      'city',
      'cleared',
      'cost',
      'held',
      'locked',
      'progress',
      'queue',
      'queueDropped',
      'remaining',
    ]),
  },
  {
    id: 'research-keys',
    issue: '#870',
    added: '2026-11-09',
    stage: 'file',
    ...missingKeys('playerResearch', [
      'id',
      'available',
      'cleared',
      'complete',
      'cost',
      'offered',
      'progress',
      'researching',
    ]),
  },
  // Meet with King, renamed Meet with Leader (#304, #915): `hydrate` refuses a save that names a plugin not loaded.
  //  Its id counter goes on from the higher of the two.
  {
    id: 'renamed-plugins',
    issue: '#915',
    added: '2026-11-10',
    stage: 'file',
    needs: (file) =>
      Object.keys(renamedPlugins).some(
        (from) => from in (file.engine?.plugins ?? {})
      ) ||
      Object.keys(renamedClasses).some(
        (from) => from in (file.idCounters ?? {})
      ),
    repair: (file) => {
      const plugins = file.engine?.plugins ?? {},
        idCounters = file.idCounters ?? {};

      Object.entries(renamedPlugins).forEach(([from, to]) => {
        if (!(from in plugins)) {
          return;
        }

        if (!(to in plugins)) {
          plugins[to] = plugins[from]!;
        }

        delete plugins[from];
      });

      Object.entries(renamedClasses).forEach(([from, to]) => {
        if (!(from in idCounters)) {
          return;
        }

        idCounters[to] = Math.max(idCounters[to] ?? 0, idCounters[from]!);

        delete idCounters[from];
      });
    },
  },
  // The set of plugins a game is played with (#668): one made before there were sets is played with the set every
  //  plugin was in then, `civ-clone.setForSavesWithoutOne`. Left as it is where that isn't known (the page's own look
  //  at a file, which only the worker fixes).
  {
    id: 'plugin-set',
    issue: '#668',
    added: '2026-11-12',
    stage: 'file',
    needs: (file) => typeof file.pluginSet !== 'string',
    repair: (file, { setForSavesWithoutOne }) => {
      if (setForSavesWithoutOne !== undefined) {
        file.pluginSet = setForSavesWithoutOne;
      }
    },
  },
  // The twelve civilizations `civ1-world-civilizations` brought, now the Civilizations add-on's (#2298): a game that had
  //  them goes on with the add-on ticked, and its glue for Civ1's rules, in place of the package, which isn't installed.
  //  Saved again, the file records the add-on and no longer names the package.
  {
    id: 'world-civilizations',
    issue: '#2298',
    added: '2026-12-21',
    stage: 'file',
    quiet: true,
    quietUntil: '2027-01-31',
    needs: (file) =>
      WORLD_CIVILIZATIONS in (file.engine?.plugins ?? {}) &&
      [file.addOns ?? [], file.also ?? []].every(Array.isArray),
    repair: (file) => {
      const plugins = file.engine!.plugins!,
        addOns = (file.addOns as unknown[] | undefined) ?? [],
        also = (file.also as unknown[] | undefined) ?? [];

      delete plugins[WORLD_CIVILIZATIONS];

      file.addOns = addOns.includes('civilizations')
        ? addOns
        : [...addOns, 'civilizations'];
      file.also = also.includes('@civ-clone/civilizations-civ1')
        ? also
        : [...also, '@civ-clone/civilizations-civ1'];
    },
  },
  // City states came with the Civilizations add-on before they had one of their own (#2299), on beta alone: a game from
  //  then records their rules, and goes on with the add-on that has them now ticked, and its glue for Civ1's rules, the
  //  only ones that had them then.
  {
    id: 'city-states-add-on',
    issue: '#2299',
    added: '2026-12-23',
    stage: 'file',
    quiet: true,
    quietUntil: '2027-01-31',
    needs: (file) =>
      CITY_STATE_RULES in (file.engine?.plugins ?? {}) &&
      !(CIV2_CITIES in (file.engine?.plugins ?? {})) &&
      Array.isArray(file.addOns) &&
      file.addOns.includes('civilizations') &&
      !file.addOns.includes('city-states') &&
      (file.also === undefined || Array.isArray(file.also)),
    repair: (file) => {
      const also = (file.also as unknown[] | undefined) ?? [];

      file.addOns = [...(file.addOns as unknown[]), 'city-states'];
      file.also = also.includes('@civ-clone/city-states-civ1')
        ? also
        : [...also, '@civ-clone/city-states-civ1'];
    },
  },
  // The advances a player started with (`core-science` 6137b7e).
  {
    id: 'research-starting',
    issue: 'core-science 6137b7e',
    added: '2026-11-17',
    stage: 'file',
    ...missingFields('playerResearch', { _starting: () => [] }),
  },
  // The generator and seed a world was made with (#175): a world from before was made by no generator in particular,
  //  with no seed asked for.
  {
    id: 'world-generator',
    issue: '#175',
    added: '2026-11-25',
    stage: 'file',
    needs: (file) =>
      entitiesOf(file).some(
        (entity) =>
          entity.type === 'World' &&
          !('_generatorId' in stateOf(entity) && '_seed' in stateOf(entity))
      ),
    repair: (file) =>
      entitiesOf(file)
        .filter(({ type }) => type === 'World')
        .forEach((entity) => {
          entity.state ??= {};

          if (!('_generatorId' in entity.state)) {
            entity.state._generatorId = null;
          }

          if (!('_seed' in entity.state)) {
            entity.state._seed = null;
          }
        }),
  },
  // Whether a city's build is locked to its player's choice (`core-city-build` #15).
  {
    id: 'city-build-locked',
    issue: 'core-city-build #15',
    added: '2026-12-09',
    stage: 'file',
    ...missingFields('cityBuilds', { _lockedFor: () => null }),
  },
  // A `Sighting` of each civilization a player has seen a city of, kept under Civ1's rules since `civ1-diplomacy`
  //  0.1.23 (#955; 0.1.22 had the rule, but didn't register it): the rules' own `repairSightings` gives a game from
  //  before them its sightings.
  {
    id: 'civ1-sightings',
    issue: '#955',
    added: '2026-12-14',
    stage: 'game',
    // Minor, and saved again, the file names the `civ1-diplomacy` this version has.
    quiet: true,
    quietUntil: '2027-01-25',
    needs: (file) =>
      versionBefore(
        file.engine?.plugins?.['@civ-clone/civ1-diplomacy'],
        '0.1.23'
      ),
  },
  // Under Civ2's, a `TemporaryEmbassy` with every other player for the owner of Marco Polo's Embassy or the United
  //  Nations, only while it owns it, since `civ2-wonder` 0.1.11 (#2050), in place of the `Sighting`s 0.1.10 kept of each
  //  (#2042), which outlived the Wonder: the rules' own `repairTemporaryEmbassies` drops those and gives the embassies.
  {
    id: 'civ2-temporary-embassies',
    issue: '#2050',
    added: '2026-12-14',
    stage: 'game',
    // Minor, and saved again, the file names the `civ2-wonder` this version has.
    quiet: true,
    quietUntil: '2027-01-25',
    needs: (file) =>
      versionBefore(file.engine?.plugins?.['@civ-clone/civ2-wonder'], '0.1.11'),
  },
] as const satisfies readonly SaveRepair[];

export type SaveRepairId = (typeof saveRepairs)[number]['id'];

/** The repairs made on the game once it's hydrated, each of which the worker has an implementation of. */
export type GameRepairId = Extract<
  (typeof saveRepairs)[number],
  { stage: 'game' }
>['id'];

/** Why a file isn't a save this version can load: not one at all, or one in a format it doesn't read. */
export type SaveShapeProblem =
  | { problem: 'not-a-save' }
  | { problem: 'format'; format: unknown; reads: number };

/**
 * Why `file` isn't a save this version can load, whether or not it's fixed: one in another format, or without the parts
 *  every save has (`entities`, `engine.plugins` and `meta`). Null for one that is, which may still need fixing. Looked at
 *  before any repair is, as no repair would change it. The page says it in the player's language; `describeShapeProblem`
 *  is the worker's.
 */
export const saveShapeError = (file: unknown): SaveShapeProblem | null => {
  if (typeof file !== 'object' || file === null || Array.isArray(file)) {
    return { problem: 'not-a-save' };
  }

  const { format, entities, engine, meta } = file as RawSave;

  if (format !== FORMAT) {
    return { problem: 'format', format, reads: FORMAT };
  }

  return Array.isArray(entities) &&
    typeof engine?.plugins === 'object' &&
    engine.plugins !== null &&
    typeof meta === 'object' &&
    meta !== null
    ? null
    : { problem: 'not-a-save' };
};

/** `problem`, in English, for the worker's `loadFailed`. */
export const describeShapeProblem = (problem: SaveShapeProblem): string =>
  problem.problem === 'format'
    ? `Unsupported save format ${String(problem.format)}; this version reads ${
        problem.reads
      }.`
    : 'This file isn’t a saved game.';

/** Of `ids`, those a save isn't loaded with unless the player asks for it to be fixed: every one not `quiet`. */
export const needsAsking = (ids: readonly string[]): SaveRepairId[] =>
  saveRepairs
    .filter(
      (repair: SaveRepair) => ids.includes(repair.id) && repair.quiet !== true
    )
    .map(({ id }) => id);

/** The repairs `file` needs, in the order they're made: none for a save made by this version. */
export const repairsNeeded = (file: RawSave): SaveRepairId[] => {
  if (typeof file !== 'object' || file === null) {
    return [];
  }

  return saveRepairs
    .filter((repair) => {
      try {
        return repair.needs(file);
      } catch {
        // A file this can't make sense of is `hydrate`'s to refuse, saying why.
        return false;
      }
    })
    .map(({ id }) => id);
};

/**
 * Makes the repairs `ids` names that are made on the file, in their order, on `file` itself. Those made on the game are
 *  the worker's (`repairGame`).
 */
export const repairFile = (
  file: RawSave,
  ids: readonly string[],
  context: SaveRepairContext = {}
): void =>
  saveRepairs.forEach((repair) => {
    if (repair.stage === 'file' && ids.includes(repair.id)) {
      repair.repair(file, context);
    }
  });

/** The ids of the repairs made on the game, of `ids`, in their order. */
export const gameRepairs = (ids: readonly string[]): GameRepairId[] =>
  saveRepairs
    .filter(
      (repair): repair is Extract<typeof repair, { stage: 'game' }> =>
        repair.stage === 'game' && ids.includes(repair.id)
    )
    .map(({ id }) => id);

/** What the page asks of a save it's loading to fix: its name for the copy kept, and what the copy is of. */
export type SaveRepairRequest = {
  name: string;
  details?: SaveDetails;
};

export const isSaveRepairRequest = (
  value: unknown
): value is SaveRepairRequest =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as SaveRepairRequest).name === 'string';
