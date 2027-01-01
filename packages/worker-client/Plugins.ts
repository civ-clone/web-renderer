import {
  ScenarioDescription,
  isScenarioDescription,
} from '@civ-clone/ui-protocol/lib/scenario';

// The rules a game is played with (#825): the page's worker entry says which, so the worker client knows no ruleset of
//  its own. civ.one's are its plugin sets (#668), which `buildPluginList.js` writes to `src/js/pluginSets.ts`, and
//  another build or a test can hand in its own.

/** Each plugin package and its version, as a save records them and a load checks them against. */
export type PluginManifest = { [name: string]: string };

/** One set of plugins a game can be played with (#668): `civ1`, `civ1-enhanced`… */
export type PluginSet = {
  id: string;
  /** The set's plugins and their versions, which a game played with it saves, and a load checks against. */
  manifest: PluginManifest;
  /**
   * A set a game can be played with, and a save can name, that the page doesn't offer unless one of the art packs it
   *  names (`tilesets`) is installed.
   */
  hidden: boolean;
  /**
   * Whether New Game offers it (#2352). One that isn't is never listed there, whatever art the page has, which isn't
   *  what `hidden` says: a game is played with it only when it is asked for by its id, as a scenario is from the menu
   *  it is chosen in. It is a set like any other besides: chosen, saved and loaded as one, with its own add-ons.
   */
  offered: boolean;
  /**
   * The art packs its games are drawn with, by tileset id, in the order it prefers them: the first the page has is
   *  the one it's drawn with, on that pack's grid. Civ2's are its own art, which the player imports from their own
   *  copy, then civ.one's isometric pixel art. The page offers the set only once one of them is installed. Empty for a
   *  set drawn with whatever the player picks.
   */
  tilesets: string[];
  /**
   * The map its games start on where the player has chosen none (`civ-clone.sets.<id>.map`): null for the page's usual.
   */
  map: '2d' | '3d' | null;
  /**
   * The set that plays the same game as the original plays it, when this one is that game with its fixes (#1248): the
   *  setup offers the two as one game, with Original and Enhanced rules. Null for a set that is a game of its own.
   */
  original: string | null;
  /**
   * The add-ons its rules are played with (`civ-clone.sets.<id>.addOns`), by id: a new game of the set has them ticked,
   *  and they can't be cleared. A save records them as it records any add-on.
   */
  coreAddOns: string[];
  /**
   * The add-ons a new game of the set has ticked unless the player clears them (`civ-clone.sets.<id>.defaultAddOns`,
   *  #2298), by id. A save records them as it records any add-on, so a load has them only if its game did.
   */
  defaultAddOns: string[];
  /**
   * What it is as a scenario (`civ-clone.set.scenario`, #2353): its seats, which a game of it is started with, and
   *  the grid its map is on. Null for a set that isn't one.
   */
  scenario: ScenarioDescription | null;
  /** Imports the set's plugins, which registers their rules: resolves once they are all in. Once is enough. */
  load: () => Promise<unknown>;
};

/**
 * An add-on (#1817): plugins a game can be played with on top of its set, when the player ticks it. Unticked, none of
 *  them is imported, so nothing of them is registered.
 */
export type AddOn = {
  id: string;
  /** The sets it can be ticked on: not one that has it already, nor one it conflicts with. */
  sets: string[];
  /** The add-ons it can't be ticked with. */
  conflictsWith: string[];
};

/**
 * What a game is played with (#1817): a set, the add-ons ticked on top of it, and the plugins that come with those
 *  without being asked for (`also`: each waits for packages the game has). One worker plays one of them.
 */
export type Composition = {
  set: PluginSet;
  /** The add-ons' ids, in their order. */
  addOns: string[];
  /** The plugins the game has because of what else it has, in the order they load: a save records them. */
  also: string[];
  /** Every plugin of the game and its version: the set's, the add-ons' and the rest. */
  manifest: PluginManifest;
  /** The UI packages the game has (#1823), in name order: the page starts their page parts. */
  ui: string[];
  /**
   * Imports them all, the set's first and in its own order, then its worker rules, then the worker part of each UI
   *  package the game has (#1819). Once is enough.
   */
  load: () => Promise<unknown>;
};

export type Plugins = {
  sets: PluginSet[];
  /** The add-ons there are, for whichever set (#1817). None from rules handed in without any. */
  addOns?: AddOn[];
  /**
   * The game played with `set` and `addOns` (#1817). With `also` left out, the plugins that come with them are worked
   *  out from what each waits for, as for a new game; given, they are exactly those, as for a save, which goes on
   *  being played with what it was played with whatever is installed since. With `addOns` left out as well, a new game
   *  has the set's default add-ons (#2298). Throws for a set or add-on there isn't,
   *  an add-on that can't be ticked on that set or with another, and a plugin that isn't installed.
   */
  compose?: (set: string, addOns?: string[], also?: string[]) => Composition;
  /** The set a new game is played with, unless another is chosen. */
  default: string;
  /**
   * The set a save that names none loads with: every save made before there were sets, when every plugin installed
   *  was loaded. A setting of its own, so that a new default doesn't change how an old game plays.
   */
  withoutOne: string;
};

/** The sets as `buildPluginList.js` writes them: what each loads, in order, and a loader for each plugin. */
export type PluginSetData = {
  /**
   * The UI packages (#1819, #1823), in name order: each is part of any game that has every package it waits for
   *  (`when`), and its worker part, where it has one (`worker`, a loader's name), is loaded after the set's worker
   *  rules. The page is told which a game has (`Composition.ui`), and starts their page parts itself.
   */
  ui?: { name: string; when: string[]; worker?: string }[];
  loaders: { [name: string]: () => Promise<unknown> };
  sets: {
    id: string;
    /** In the order they load, by package name (#474). */
    plugins: string[];
    /** The set's worker rules (#865), loaded after its plugins, as they register AdditionalData for their classes. */
    rules: string;
    /** Not offered by the page (`civ-clone.sets.<id>.hidden`); offered when left out. */
    hidden?: boolean;
    /** Never listed by New Game (`civ-clone.sets.<id>.offered`, #2352) when false; listed when left out. */
    offered?: boolean;
    /** The art packs its games are drawn with, in the order it prefers them (`civ-clone.sets.<id>.tileset`). */
    tilesets?: string[];
    /** The map its games start on where the player has chosen none (`civ-clone.sets.<id>.map`). */
    map?: '2d' | '3d' | null;
    /** The set it is the enhanced rules of (`civ-clone.sets.<id>.original`), when it is. */
    original?: string | null;
    /** The libraries its plugins reach, which have no plugin entry of their own: a `when` may name one. */
    has?: string[];
    /** The add-ons its rules are played with (`civ-clone.sets.<id>.addOns`), by id. */
    coreAddOns?: string[];
    /** Those a new game of it has ticked unless they're cleared (`civ-clone.sets.<id>.defaultAddOns`), by id. */
    defaultAddOns?: string[];
    /** What it is as a scenario (`civ-clone.set.scenario`, #2353), when it is one. */
    scenario?: ScenarioDescription | null;
    manifest: PluginManifest;
  }[];
  /** Each add-on (#1817): its package, everything that brings (in order), and the versions of those. */
  addOns?: {
    id: string;
    package: string;
    plugins: string[];
    has: string[];
    sets: string[];
    conflictsWith: string[];
    /**
     * Those of `conflictsWith` whose own plugins conflict. The rest only can't be ticked together because of a plugin
     *  that would come with the two, which a save made before that plugin was installed doesn't have.
     */
    directConflicts?: string[];
    manifest: PluginManifest;
  }[];
  /**
   * Each plugin a game has whenever it has the packages named in `when` (#1817): it brings itself alone, as it waits
   *  for every plugin it depends on. `conflicts` are the plugins it can't be in a game with.
   */
  also?: {
    name: string;
    when: string[];
    conflicts: string[];
    has: string[];
    version: string;
  }[];
  default: string;
  withoutOne: string;
};

/**
 * The sets, each loading its plugins one at a time in their order, then its worker rules: a plugin registers its rules
 *  as it is imported, and rules at the same priority run in the order they were registered, so the order is part of
 *  how the game plays. Only what is loaded runs: a plugin in no set chosen is never imported.
 */
export const pluginsFrom = (data: PluginSetData): Plugins => {
  // One plugin after another, in order: a plugin registers its rules as it is imported.
  const importAll = (id: string, names: string[]): Promise<unknown> =>
      names.reduce(
        (previous: Promise<unknown>, name: string) =>
          previous.then(() => {
            const loader = data.loaders[name];

            if (loader === undefined) {
              throw new Error(`The ${id} plugins have no loader for ${name}.`);
            }

            return loader();
          }),
        Promise.resolve()
      ),
    // The worker parts of the UI packages a game that has `present` has (#1819), in name order.
    uiIn = (present: Set<string>) =>
      (data.ui ?? []).filter(({ when }) =>
        when.every((name) => present.has(name))
      ),
    uiWorkers = (present: Set<string>): string[] =>
      uiIn(present).flatMap(({ worker }) =>
        typeof worker === 'string' ? [worker] : []
      ),
    sets = data.sets.map(
      ({
        id,
        plugins,
        rules,
        hidden,
        offered,
        tilesets,
        map,
        original,
        manifest,
        has,
        coreAddOns,
        defaultAddOns,
        scenario,
      }): PluginSet => {
        let loading: Promise<unknown> | null = null;

        return {
          id,
          manifest,
          hidden: hidden === true,
          offered: offered !== false,
          tilesets: Array.isArray(tilesets) ? [...tilesets] : [],
          map: map ?? null,
          original: typeof original === 'string' ? original : null,
          coreAddOns: Array.isArray(coreAddOns) ? [...coreAddOns] : [],
          defaultAddOns: Array.isArray(defaultAddOns) ? [...defaultAddOns] : [],
          // Only what a scenario is: anything else handed in is no scenario, rather than one the page can't start.
          scenario: isScenarioDescription(scenario)
            ? {
                seats: scenario.seats.map((seat) => ({ ...seat })),
                ...(scenario.topologyId === undefined
                  ? {}
                  : { topologyId: scenario.topologyId }),
                ...(scenario.listed === undefined
                  ? {}
                  : { listed: scenario.listed }),
              }
            : null,
          load: (): Promise<unknown> => {
            if (loading === null) {
              loading = importAll(id, [
                ...plugins,
                rules,
                ...uiWorkers(new Set([...plugins, ...(has ?? [])])),
              ]);
            }

            return loading;
          },
        };
      }
    ),
    addOns = data.addOns ?? [],
    waiting = data.also ?? [],
    // One composition for each set and its add-ons, so that loading it again is the same loading.
    composed = new Map<string, Composition>();

  const compose = (
    setId: string,
    chosen?: string[],
    recorded?: string[]
  ): Composition => {
    const set = sets.find(({ id }) => id === setId),
      details = data.sets.find(({ id }) => id === setId);

    if (set === undefined || details === undefined) {
      throw new Error(`There are no ${JSON.stringify(setId)} rules here.`);
    }

    // A new game of the set has its core add-ons, whatever else is ticked, and with nothing chosen its default ones
    //  (#2298): a choice, even of none, is what the player ticked. A save has what it records.
    // A save's add-on that its set has had built in since is in the game anyway, as a plugin that came with it is.
    const ids = [
        ...new Set([
          ...(chosen ??
            (recorded === undefined ? details.defaultAddOns ?? [] : [])),
          ...(recorded === undefined ? details.coreAddOns ?? [] : []),
        ]),
      ]
        .filter(
          (id) =>
            recorded === undefined ||
            !addOns.some(
              (addOn) =>
                addOn.id === id && details.plugins.includes(addOn.package)
            )
        )
        .sort(),
      ticked = ids.map((id) => {
        const addOn = addOns.find((candidate) => candidate.id === id);

        if (addOn === undefined) {
          throw new Error(`There is no ${JSON.stringify(id)} add-on here.`);
        }

        if (!addOn.sets.includes(setId)) {
          throw new Error(
            `The ${id} add-on can't be added to the ${setId} rules.`
          );
        }

        return addOn;
      });

    ticked.forEach((addOn) =>
      ticked
        .filter(({ id }) =>
          // A save's game has the plugins it records, and what conflicts among those is found below.
          (recorded === undefined
            ? addOn.conflictsWith
            : addOn.directConflicts ?? addOn.conflictsWith
          ).includes(id)
        )
        .forEach(({ id }) => {
          throw new Error(
            `The ${addOn.id} and ${id} add-ons can't be played together.`
          );
        })
    );

    // What the game loads beyond its set, in order, and every package it then has, libraries included.
    const extras: string[] = [],
      included = new Set<string>(details.plugins),
      present = new Set<string>([...details.plugins, ...(details.has ?? [])]),
      manifest: PluginManifest = { ...set.manifest },
      bring = (from: {
        plugins: string[];
        has: string[];
        manifest: PluginManifest;
      }): void => {
        from.plugins.forEach((name) => {
          if (!included.has(name)) {
            included.add(name);
            extras.push(name);

            const version = from.manifest[name];

            if (version !== undefined) {
              manifest[name] = version;
            }
          }

          present.add(name);
        });

        from.has.forEach((name) => present.add(name));
      },
      also: string[] = [],
      comeWith = ({
        name,
        has,
        version,
      }: {
        name: string;
        has: string[];
        version: string;
      }): void =>
        bring({ plugins: [name], has, manifest: { [name]: version } });

    ticked.forEach(bring);

    if (recorded !== undefined) {
      // A save's: exactly what it was played with, in that order, whatever each waits for now.
      //  One named twice is one, and one the set or an add-on has by now is in the game anyway.
      [...new Set(recorded)].forEach((name) => {
        if (included.has(name)) {
          return;
        }

        const plugin = waiting.find((candidate) => candidate.name === name);

        if (plugin === undefined) {
          throw new Error(`The plugin ${name} isn't installed here.`);
        }

        also.push(name);
        comeWith(plugin);
      });
    } else {
      // A new game's: each plugin that has all it waits for, in name order, and again while what one brought lets
      //  another in. One the set or an add-on has already is in the game anyway.
      for (;;) {
        const ready = waiting.filter(
          ({ name, when }) =>
            !included.has(name) && when.every((other) => present.has(other))
        );

        if (ready.length === 0) {
          break;
        }

        ready.forEach((plugin) => {
          if (!included.has(plugin.name)) {
            also.push(plugin.name);
            comeWith(plugin);
          }
        });
      }
    }

    // One that came with the rest and can't be played with something else the game has: the build says so for a set
    //  and for each add-on on it, and this is the same for add-ons together and for what a save records.
    also.forEach((name) =>
      (waiting.find((candidate) => candidate.name === name)?.conflicts ?? [])
        .filter((other) => included.has(other))
        .forEach((other) => {
          throw new Error(
            `The plugins ${name} and ${other} can't be played together.`
          );
        })
    );

    const key = JSON.stringify([setId, ids, also]),
      known = composed.get(key);

    if (known !== undefined) {
      return known;
    }

    let loading: Promise<unknown> | null = null;

    const composition: Composition = {
      set,
      addOns: ids,
      also,
      ui: uiIn(present).map(({ name }) => name),
      // The set's own where there is nothing more, as it always was; with more, in an order that is the same in
      //  every browser, whatever its language.
      manifest:
        extras.length === 0
          ? set.manifest
          : Object.fromEntries(
              Object.entries(manifest).sort(([a], [b]) =>
                a < b ? -1 : a > b ? 1 : 0
              )
            ),
      // With nothing beyond the set, the set's own loading, so the two are one.
      load: (): Promise<unknown> => {
        if (extras.length === 0) {
          return set.load();
        }

        if (loading === null) {
          loading = importAll(setId, [
            ...details.plugins,
            ...extras,
            details.rules,
            ...uiWorkers(present),
          ]);
        }

        return loading;
      },
    };

    composed.set(key, composition);

    return composition;
  };

  return {
    sets,
    addOns: addOns.map(({ id, sets, conflictsWith }) => ({
      id,
      sets: [...sets],
      conflictsWith: [...conflictsWith],
    })),
    compose,
    default: data.default,
    withoutOne: data.withoutOne,
  };
};

/**
 * The game played with `set` alone, or with what `plugins` composes (#1817): rules handed in without a `compose` of
 *  their own have no add-ons, and a game with them is its set.
 */
export const composition = (
  plugins: Plugins,
  set: PluginSet,
  // Left out, a new game's are its set's core and default add-ons (#2298).
  addOns?: string[],
  also?: string[]
): Composition => {
  if (plugins.compose !== undefined) {
    return plugins.compose(set.id, addOns, also);
  }

  if ((addOns ?? []).length > 0 || (also ?? []).length > 0) {
    throw new Error(
      `There is no ${JSON.stringify(
        addOns?.[0] ?? also?.[0]
      )} add-on here: the ${set.id} rules have none.`
    );
  }

  return {
    set,
    addOns: [],
    also: [],
    manifest: set.manifest,
    // Rules handed in alone bring no UI packages.
    ui: [],
    load: set.load,
  };
};

/** Whether two games are played with the same plugins: the same set, add-ons and what came with them. */
export const sameComposition = (a: Composition, b: Composition): boolean =>
  a.set === b.set &&
  JSON.stringify([a.addOns, a.also]) === JSON.stringify([b.addOns, b.also]);

/**
 * The art `set` is drawn with on a page with the art packs `tilesets` (by id): the first of its own that the page has,
 *  or null for a set drawn with whatever the player picks, or one with none of its art there.
 */
export const drawnWith = (
  { tilesets: own }: Pick<PluginSet, 'tilesets'>,
  tilesets: string[] = []
): string | null => own.find((id) => tilesets.includes(id)) ?? null;

/**
 * Whether the page may offer `set` for a new game, given the art packs it has installed (`tilesets`, by id): a set
 *  drawn with art packs of its own once one of them is there, and any other unless it's hidden. One New Game doesn't
 *  offer (`offered`, #2352) goes by the same rule, and is told to the page saying so (`offered: false`), for what
 *  starts it and for a save of it: with no art of its own it is always told, as it can't be hidden too; with art of
 *  its own, only to a page that says it has some of it. So whatever lists such sets (a Scenarios menu) asks with every
 *  art pack that can be imported, as a save's load does (`followSavedRuleSet`), to learn of those whose art isn't here.
 */
export const isOffered = (
  set: Pick<PluginSet, 'hidden' | 'tilesets'>,
  tilesets: string[] = []
): boolean =>
  set.tilesets.length === 0 ? !set.hidden : drawnWith(set, tilesets) !== null;

/**
 * The sets the page may offer for a new game, in their order: with no art packs named, every one that isn't hidden and
 *  needs no art of its own. Civ2's is offered to a page that has Civ2's art or any of civ.one's pixel art (#1249).
 */
export const offeredSets = (
  plugins: Plugins,
  tilesets: string[] = []
): PluginSet[] => plugins.sets.filter((set) => isOffered(set, tilesets));
