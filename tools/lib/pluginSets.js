// The plugin sets a game can be played with (#668): each a list of plugins it names, `civ-clone.sets` in the root
//  `package.json`, and everything they depend on. Worked out here, when the plugin list is written, and nowhere in the
//  browser.
//
//   sets: { [id]: { plugins: string[], extends?: string, rules?: string, hidden?: boolean, offered?: boolean,
//    tileset?: string | string[], map?: '2d' | '3d', original?: string, addOns?: string[], defaultAddOns?: string[],
//    scenario?: { seats: { civilization: string, leader?: string, choosable: boolean }[], topologyId?: string,
//     listed?: boolean } } }
//   plugins: [{ name, dependencies: string[], conflicts: string[], importsOnly?: string[], addOn?: { id: string },
//    when?: string[], set?: { id: string, …what a set has } }], every plugin installed
//   dependenciesOf: (name) => string[] | null, any other installed package's, or null for one that isn't installed
//   conflicts: { [name]: string[] }, conflicts declared for plugins beside their own (`civ-clone.conflicts` in the root
//    `package.json`): for plugins that don't declare them themselves yet, such as Civ2's against their Civ1 twins
//
// A set's plugins are those it names, the ones the set it `extends` names, and every installed plugin any of them
//  depends on (`dependencies` and `peerDependencies`), however indirectly: through a library too (a package with no
//  entry point, such as `library-civilization`, which brings in the civilizations), but never through a package left
//  out by `excludes`. They load in package name order (#474): rules at the same
//  priority run in the order they were registered, so the order is part of how the game plays.
//
// A package's `civ-clone.importsOnly` lists dependencies it only imports modules from, and doesn't need loaded as
//  plugins: the walk doesn't follow them from that package. That keeps a plugin shared between sets, such as an AI
//  that imports one rule set's units to reason about them, from bringing that rule set into every set it's in. Only
//  that one step is skipped: a package listed there is still in a set that names it, or reaches it some other way.
//
// Anything wrong is a problem, and the plugin list isn't written: a set naming a plugin that isn't installed, two
//  plugins in one set where one says it conflicts with the other (`civ-clone.conflicts` in its `package.json`, or the
//  root's for it), a set that extends one that isn't there or extends itself, a set with no worker rules, and a plugin
//  installed that no set loads, which would otherwise be left out of every game without a word.
//
// An **add-on** (#1817) is a plugin a game can be played with on top of its set, when the player ticks it: one whose
//  own `package.json` says `civ-clone.addOn: { id }`. Its plugins are itself and what it depends on, by the same walk;
//  what a game with it loads is those the set doesn't already have. It is offered for each set it doesn't conflict
//  with and that doesn't have it already (a set that does has it built in, with nothing to tick). A plugin with
//  `civ-clone.when: [names]` is one a game has without being asked, whenever it has every package named: glue between
//  an add-on and a set, or between two add-ons. Which of those a game has depends on what is ticked, so that is worked
//  out where the game is (`packages/worker-client/Plugins.ts`), from what is recorded here: what each waits for, and
//  what each set and add-on brings, libraries included. Neither kind is "installed, but no set loads it", nor is glue for
//  an add-on and a set that `conflicts` keeps it from: it waits until they aren't kept apart.
//
// A set's **core add-ons** (`civ-clone.sets.<id>.addOns`, with those of the set it extends) are add-ons its rules are
//  played with: a new game of the set has them ticked, and they can't be cleared, so a save records them as it does
//  any add-on and loads as any other. Each must be an add-on offered for the set, and none may conflict with another.
//  A set that has an add-on's package among its plugins has it built in instead, with nothing recorded.
//
// A set's **default add-ons** (`civ-clone.sets.<id>.defaultAddOns`, with those of the set it extends, #2298) are add-ons
//  a new game of the set has ticked unless the player clears them: one the set's rules are usually played with, but
//  needn't be. A save records them as it does any add-on, ticked or not. Each must be an add-on offered for the set,
//  none a core add-on of it too, and none may conflict with another or with a core add-on.
//
// A plugin can **declare a set** (#2352) in its own `package.json`, `civ-clone.set: { id, … }`, with what a set in the
//  root's `civ-clone.sets` has: a set that lives in a repository of its own, such as a scenario's, built on another
//  set's packages. It is taken with the root's sets, after them, and is a set like any other: it may extend one of
//  theirs or another plugin's, and be extended. The package that declares it is one of its plugins, named there or
//  depended on, so a set is never there without its own package; leaving that package out (`civ-clone.excludes`) leaves
//  its set out too. One id declared twice, by two plugins or by a plugin and the root, is a problem.
//
// A set's id, the root's or a plugin's, is lower-case letters, digits and hyphens, starting with a letter: the sets are
//  kept by id in their order, which an id that reads as a number would jump, and one such as `__proto__` wouldn't be
//  kept at all.
//
// A set New Game **doesn't offer** (`offered: false`, #2352) is played only when it is asked for by its id, as a
//  scenario is from the menu it is chosen in. That isn't `hidden`, which is "not offered yet, unless its art is
//  imported": this one is never listed, whatever art there is. Its own setting, as `hidden` is. It is a set like any
//  other to the worker, in saves and for add-ons. Neither set a game gets without asking may be one, nor may a set
//  New Game offers have one as its original rules. It can't be `hidden` as well, which says it will be offered.
//
// A set that is a **scenario** (`scenario`, #2353) says what the page needs of it before a game exists, to offer it in
//  the Scenarios menu and to start it: its seats, in the order the game seats them, each a civilization and its
//  leader by class name, and whether a person may play it; and the grid its map is on, when that isn't square. One that
//  is only played as a chapter of a campaign (`tools/lib/campaigns.js`) says `listed: false`, and isn't in that menu. The
//  page sends exactly those seats, one of them a person's. It is the set's own setting, as `offered` is, and a
//  scenario is a set New Game doesn't offer (`offered: false`). A set whose plugin doesn't say it yet may have it
//  said for it by the host, in `scenarios` (the root's `civ-clone.scenarios`, by set id): only for a set a plugin
//  declares, and never beside the plugin's own, so that it goes once the plugin says it.

// Plugins are ordered and looked up by package name (#474), which today is always the package's folder name too: an
//  aliased install whose name differs from its folder would sort differently from main's directory order.
const byName = (a, b) => {
  const [x, y] = [a, b].map((name) => name.replace(/^@[^/]+\//, ''));

  return x < y ? -1 : x > y ? 1 : 0;
};

// The art packs a set names (`tileset`), in the order it prefers them: a list of tileset ids, or the one it names
//  alone. Null for anything else, an empty name or list included; an empty list for a set that names none.
const tilesetsOf = ({ tileset }) => {
  if (tileset === undefined) {
    return [];
  }

  const ids = typeof tileset === 'string' ? [tileset] : tileset;

  return Array.isArray(ids) &&
    ids.length > 0 &&
    ids.every((id) => typeof id === 'string' && id !== '')
    ? ids
    : null;
};

// The dependencies a set's walk follows from a package: all of them, but those it only imports.
const followedDependencies = ({ dependencies = [], importsOnly = [] }) =>
  dependencies.filter((name) => !importsOnly.includes(name));

// What a set's id may be: the sets are kept by id, in order, in a plain object.
const SET_ID = /^[a-z][a-z0-9-]*$/,
  SET_ID_RULE =
    "which isn't lower-case letters, digits and hyphens, starting with a letter";

// What is wrong with a set's `scenario` (#2353), said as the rest of "… has `scenario` <it>, …": null for one that is
//  what a scenario is. The page's `isScenarioDescription` (`packages/protocol/lib/scenario.ts`) holds the same rules.
const scenarioProblem = (scenario) => {
  if (
    scenario === null ||
    typeof scenario !== 'object' ||
    Array.isArray(scenario)
  ) {
    return 'which isn\'t `{ "seats": [ … ] }`';
  }

  const { seats, topologyId, listed } = scenario;

  if (!Array.isArray(seats) || seats.length === 0) {
    return 'which has no `seats`';
  }

  if (
    seats.some(
      (seat) =>
        seat === null ||
        typeof seat !== 'object' ||
        typeof seat.civilization !== 'string' ||
        seat.civilization === '' ||
        ('leader' in seat &&
          (typeof seat.leader !== 'string' || seat.leader === '')) ||
        typeof seat.choosable !== 'boolean'
    )
  ) {
    return 'whose seats aren\'t each `{ "civilization": "…", "leader": "…", "choosable": true or false }`, by class name';
  }

  if (
    new Set(seats.map(({ civilization }) => civilization)).size !== seats.length
  ) {
    return 'which seats one civilization twice';
  }

  if (
    topologyId !== undefined &&
    (typeof topologyId !== 'string' || topologyId === '')
  ) {
    return "whose `topologyId` isn't a grid's id";
  }

  if (listed !== undefined && typeof listed !== 'boolean') {
    return "whose `listed` isn't true or false";
  }

  return null;
};

// A scenario as the build records it: what the page reads, and nothing else a declaration happens to hold.
const scenarioOf = ({ seats, topologyId, listed }) => ({
  seats: seats.map(({ civilization, leader, choosable }) => ({
    civilization,
    ...(leader === undefined ? {} : { leader }),
    choosable,
  })),
  ...(topologyId === undefined ? {} : { topologyId }),
  // Said only where it is left out of the Scenarios menu.
  ...(listed === false ? { listed } : {}),
});

const resolvePluginSets = (
  rootSets,
  plugins,
  dependenciesOf = () => null,
  conflicts = {},
  // What the host says of a plugin's set that is a scenario, until its plugin says it (#2353), by set id.
  scenarios = {}
) => {
  const installed = new Map(plugins.map((plugin) => [plugin.name, plugin])),
    problems = [],
    // The root's sets, then those the plugins declare (#2352), and the package that declares each of those. Only
    //  those with an id a set may have: any other is a problem, and no set.
    //  Looked up by id with nothing inherited, so that a set extending `constructor` extends one there isn't.
    sets = Object.assign(
      Object.create(null),
      Object.fromEntries(
        Object.entries(rootSets).filter(([id]) => SET_ID.test(id))
      )
    ),
    declaredBy = new Map(),
    resolved = [],
    loaded = new Set(),
    // Each set's plugins, and every package its walk reached, plugins and libraries alike.
    reached = new Map();

  Object.keys(rootSets)
    .filter((id) => !SET_ID.test(id))
    .forEach((id) =>
      problems.push(`set ${JSON.stringify(id)} has an id ${SET_ID_RULE}`)
    );

  plugins
    .filter(({ set }) => set !== undefined)
    .forEach(({ name, set }) => {
      if (
        set === null ||
        typeof set !== 'object' ||
        Array.isArray(set) ||
        typeof set.id !== 'string' ||
        set.id === ''
      ) {
        problems.push(
          `${name} has \`civ-clone.set\` ${JSON.stringify(
            set
          )}, which isn't \`{ "id": "…", … }\``
        );

        return;
      }

      const { id, ...entry } = set;

      if (!SET_ID.test(id)) {
        problems.push(
          `${name} declares the set ${JSON.stringify(id)}, ${SET_ID_RULE}`
        );

        return;
      }

      if (id in sets && !declaredBy.has(id)) {
        problems.push(
          `${name} declares the set ${id}, which \`civ-clone.sets\` has already`
        );

        return;
      }

      if (declaredBy.has(id)) {
        problems.push(
          `${name} and ${declaredBy.get(id)} both declare the set ${id}`
        );

        return;
      }

      sets[id] = entry;
      declaredBy.set(id, name);
    });

  // What the host says of a plugin's scenario for it (#2353): taken as the set's own, where the plugin says none.
  Object.entries(scenarios ?? {}).forEach(([id, scenario]) => {
    if (!declaredBy.has(id)) {
      problems.push(
        `\`civ-clone.scenarios\` names ${JSON.stringify(
          id
        )}, which isn't a set a plugin declares: the root's own sets say \`scenario\` themselves`
      );

      return;
    }

    if ('scenario' in sets[id]) {
      problems.push(
        `\`civ-clone.scenarios\` names ${id}, and ${declaredBy.get(
          id
        )} says \`scenario\` itself now: take it out of \`civ-clone.scenarios\``
      );

      return;
    }

    sets[id] = { ...sets[id], scenario };
  });

  // Every installed plugin `roots` name or depend on, however indirectly, and every package passed through on the way.
  const walk = (roots) => {
    const members = new Set(),
      visited = new Set(),
      queue = [...roots];

    while (queue.length > 0) {
      const name = queue.shift();

      if (visited.has(name)) {
        continue;
      }

      visited.add(name);

      if (installed.has(name)) {
        members.add(name);
        queue.push(...followedDependencies(installed.get(name)));

        continue;
      }

      queue.push(...(dependenciesOf(name) ?? []));
    }

    return { members, visited };
  };

  // The conflicts either of two groups of plugins declares with the other, as [name, other] pairs.
  const conflictsBetween = (some, others) =>
    [
      [some, others],
      [others, some],
    ].flatMap(([from, against]) =>
      [...from].flatMap((name) =>
        installed
          .get(name)
          .conflicts.concat(conflicts[name] ?? [])
          .filter((other) => against.has(other))
          .map((other) => [name, other])
      )
    );

  // What a set names, with what the sets it extends name, and its rules: its own, or the nearest it extends.
  const named = (id, seen = []) => {
    const set = sets[id];

    if (!set) {
      problems.push(
        `set ${seen[seen.length - 1]} extends ${id}, which there isn't`
      );

      return {
        roots: [],
        rules: undefined,
        map: undefined,
        core: [],
        defaults: [],
      };
    }

    if (seen.includes(id)) {
      problems.push(`set ${id} extends itself`);

      return {
        roots: [],
        rules: undefined,
        map: undefined,
        core: [],
        defaults: [],
      };
    }

    const parent =
      set.extends === undefined
        ? {
            roots: [],
            rules: undefined,
            map: undefined,
            core: [],
            defaults: [],
          }
        : named(set.extends, [...seen, id]);

    ['addOns', 'defaultAddOns'].forEach((key) => {
      if (
        key in set &&
        (!Array.isArray(set[key]) ||
          set[key].some((addOn) => typeof addOn !== 'string' || addOn === ''))
      ) {
        problems.push(
          `set ${id} has \`${key}\` ${JSON.stringify(
            set[key]
          )}, which isn't a list of add-on ids`
        );
      }
    });

    const idsIn = (list) =>
      Array.isArray(list)
        ? list.filter((addOn) => typeof addOn === 'string' && addOn !== '')
        : [];

    return {
      roots: [...parent.roots, ...(set.plugins ?? [])],
      rules: set.rules ?? parent.rules,
      map: set.map ?? parent.map,
      core: [...parent.core, ...idsIn(set.addOns)],
      defaults: [...parent.defaults, ...idsIn(set.defaultAddOns)],
    };
  };

  Object.keys(sets).forEach((id) => {
    const { roots, rules, map, core, defaults } = named(id),
      { members, visited } = walk(roots);

    roots
      .filter((name) => !installed.has(name))
      .forEach((name) =>
        problems.push(
          `set ${id} names ${name}, which isn't an installed plugin`
        )
      );

    reached.set(id, { members, visited });

    members.forEach((name) =>
      installed
        .get(name)
        .conflicts.concat(conflicts[name] ?? [])
        .filter((other) => members.has(other))
        .forEach((other) =>
          problems.push(`set ${id} has ${name}, which conflicts with ${other}`)
        )
    );

    // A set a plugin declares is that plugin's: without its package, it would be the set it extends by another name.
    if (declaredBy.has(id) && !members.has(declaredBy.get(id))) {
      problems.push(
        `${declaredBy.get(
          id
        )} declares the set ${id}, and isn't one of its plugins: name it in the set's \`plugins\``
      );
    }

    if (typeof rules !== 'string') {
      problems.push(`set ${id} has no worker rules (\`rules\`)`);
    }

    // Which map its games start on where the player has chosen none: its own, or that of the set it extends.
    if ('map' in sets[id] && !['2d', '3d'].includes(sets[id].map)) {
      problems.push(
        `set ${id} has \`map\` ${JSON.stringify(
          sets[id].map
        )}, which isn't "2d" or "3d"`
      );
    }

    // Anything but true or false would otherwise read as "offered".
    ['hidden', 'offered'].forEach((key) => {
      if (key in sets[id] && typeof sets[id][key] !== 'boolean') {
        problems.push(
          `set ${id} has \`${key}\` ${JSON.stringify(
            sets[id][key]
          )}, which isn't true or false`
        );
      }
    });

    // Hidden is "not offered yet", and this one never is.
    if (sets[id].hidden === true && sets[id].offered === false) {
      problems.push(
        `set ${id} is \`hidden\` and has \`offered: false\`: it's one or the other, as a hidden set is offered once its art is imported`
      );
    }

    // A scenario (#2353) is started from the Scenarios menu, with its own seats, and never from New Game.
    if ('scenario' in sets[id]) {
      const problem = scenarioProblem(sets[id].scenario);

      if (problem !== null) {
        problems.push(
          `set ${id} has \`scenario\` ${JSON.stringify(
            sets[id].scenario
          )}, ${problem}`
        );
      } else if (!sets[id].scenario.seats.some(({ choosable }) => choosable)) {
        problems.push(
          `set ${id} is a scenario with no seat a person may play (\`choosable\`)`
        );
      }

      if (sets[id].offered !== false) {
        problems.push(
          `set ${id} is a scenario (\`scenario\`), and New Game would offer it: a scenario has \`offered: false\``
        );
      }
    }

    // The art packs a set's games are drawn with, by tileset id, the first there is (Civ2's, then civ.one's own): a
    //  page offers the set only once one of them is installed. A name, a list of them, or nothing.
    if ('tileset' in sets[id] && tilesetsOf(sets[id]) === null) {
      problems.push(
        `set ${id} has \`tileset\` ${JSON.stringify(
          sets[id].tileset
        )}, which isn't a tileset's id or a list of them`
      );
    }

    // A set built on one drawn with an art pack of its own is drawn with art too, and says which: one that didn't
    //  would be offered to a player without that art.
    if (!('tileset' in sets[id])) {
      const seen = new Set([id]);

      for (
        let ancestor = sets[id].extends;
        typeof ancestor === 'string' &&
        sets[ancestor] !== undefined &&
        !seen.has(ancestor);
        ancestor = sets[ancestor].extends
      ) {
        seen.add(ancestor);

        if ((tilesetsOf(sets[ancestor]) ?? []).length > 0) {
          problems.push(
            `set ${id} extends ${ancestor}, which is drawn with the ${tilesetsOf(
              sets[ancestor]
            ).join(' or ')} art, but names no \`tileset\` of its own`
          );

          break;
        }
      }
    }

    // The set that plays the same game as the original plays it (#1248), when this one is that game with its fixes:
    //  the setup offers the two as one game, its Original and Enhanced rules. A set that is there, and not this one.
    if (
      'original' in sets[id] &&
      (typeof sets[id].original !== 'string' ||
        sets[id].original === id ||
        sets[sets[id].original] === undefined)
    ) {
      problems.push(
        `set ${id} has \`original\` ${JSON.stringify(
          sets[id].original
        )}, which isn't another set's id`
      );
    } else if (
      'original' in sets[id] &&
      sets[id].offered !== false &&
      sets[sets[id].original].offered === false
    ) {
      // The setup offers a game's original rules beneath it, and never these.
      problems.push(
        `set ${id} has \`original\` ${JSON.stringify(
          sets[id].original
        )}, which New Game doesn't offer (\`offered: false\`)`
      );
    }

    members.forEach((name) => loaded.add(name));
    // A hidden set is one a game can be played with that the page doesn't offer yet, unless the player has imported
    //  one of the art packs it names (`tileset`). Both its own settings, not the one it extends', so a set built on a
    //  hidden one is offered unless it says otherwise. One New Game doesn't offer (`offered: false`, #2352) is never
    //  listed there, whatever art there is, and that is its own setting too.
    resolved.push({
      id,
      plugins: [...members].sort(byName),
      rules,
      hidden: sets[id].hidden === true,
      offered: sets[id].offered !== false,
      tilesets: tilesetsOf(sets[id]) ?? [],
      map: ['2d', '3d'].includes(map) ? map : null,
      original:
        typeof sets[id].original === 'string' ? sets[id].original : null,
      // The libraries its walk passed through, which a `when` may name as it may a plugin.
      has: [...visited].filter((name) => !members.has(name)).sort(byName),
      // Its core add-ons, by id: checked once the add-ons are known.
      coreAddOns: [...new Set(core)].sort(),
      // And those it is played with unless they're cleared (#2298): checked with them.
      defaultAddOns: [...new Set(defaults)].sort(),
      // What it is as a scenario (#2353), its own setting: null for a set that isn't one, or says it wrongly.
      scenario:
        'scenario' in sets[id] && scenarioProblem(sets[id].scenario) === null
          ? scenarioOf(sets[id].scenario)
          : null,
    });
  });

  // The add-ons (#1817): what each brings, the sets it can be ticked on, and the add-ons it can't be ticked with.
  const addOnPlugins = plugins.filter(({ addOn }) => addOn !== undefined),
    addOns = [];

  addOnPlugins.forEach(({ name, addOn, when }) => {
    if (
      addOn === null ||
      typeof addOn !== 'object' ||
      typeof addOn.id !== 'string' ||
      addOn.id === ''
    ) {
      problems.push(
        `${name} has \`civ-clone.addOn\` ${JSON.stringify(
          addOn
        )}, which isn't \`{ "id": "…" }\``
      );

      return;
    }

    if (when !== undefined) {
      problems.push(
        `${name} is an add-on and has a \`when\`: an add-on is ticked, and a \`when\` plugin never is`
      );
    }

    const twin = addOns.find(({ id }) => id === addOn.id);

    if (twin !== undefined) {
      problems.push(
        `${name} and ${twin.package} are both the add-on ${addOn.id}`
      );

      return;
    }

    const { members, visited } = walk([name]);

    members.forEach((member) => loaded.add(member));

    addOns.push({
      id: addOn.id,
      package: name,
      plugins: [...members].sort(byName),
      has: [...visited].filter((member) => !members.has(member)).sort(byName),
      // Not for a set that has it already, where it is built in, nor one any of its plugins conflicts with.
      sets: resolved
        .filter(({ id }) => {
          const set = reached.get(id).members,
            brought = new Set(
              [...members].filter((member) => !set.has(member))
            );

          return (
            !set.has(name) &&
            conflictsBetween(brought, new Set([...set, ...brought])).length ===
              0
          );
        })
        .map(({ id }) => id),
      conflictsWith: [],
    });
  });

  addOns.forEach((addOn) => {
    if (addOn.sets.length === 0) {
      problems.push(
        `the add-on ${addOn.id} (${addOn.package}) can't be added to any set: each has it already, or has a plugin it conflicts with`
      );
    }

    addOn.conflictsWith = addOns
      .filter(
        (other) =>
          other !== addOn &&
          conflictsBetween(new Set(addOn.plugins), new Set(other.plugins))
            .length > 0
      )
      .map(({ id }) => id)
      .sort();
  });

  // The plugins a game has without being asked (#1817), each with what it waits for and what it brings.
  const also = [];

  plugins
    .filter(({ addOn, when }) => when !== undefined && addOn === undefined)
    .forEach(({ name, when }) => {
      if (
        !Array.isArray(when) ||
        when.length === 0 ||
        when.some((other) => typeof other !== 'string' || other === '')
      ) {
        problems.push(
          `${name} has \`civ-clone.when\` ${JSON.stringify(
            when
          )}, which isn't a list of package names`
        );

        return;
      }

      when
        .filter(
          (other) => !installed.has(other) && dependenciesOf(other) === null
        )
        .forEach((other) =>
          problems.push(
            `${name} waits for ${other} (\`civ-clone.when\`), which isn't installed`
          )
        );

      const { members, visited } = walk([name]),
        waitedFor = walk(when);

      // It comes into a game that has what it waits for, and brings nothing else: a plugin it depends on and doesn't
      //  wait for would be pulled into a game of other rules with it.
      [...members]
        .filter((member) => member !== name && !waitedFor.members.has(member))
        .sort(byName)
        .forEach((member) =>
          problems.push(
            `${name} depends on ${member}, which it doesn't wait for: name it in \`civ-clone.when\`, so that only a game that has it has ${name}`
          )
        );

      // Every plugin it can't be in a game with, whichever of the two says so: checked below for each set, alone and
      //  with its add-ons, and again where the game is put together.
      const against = plugins
        .map((plugin) => plugin.name)
        .filter(
          (other) =>
            other !== name &&
            conflictsBetween(new Set([name]), new Set([other])).length > 0
        )
        .sort(byName);

      also.push({
        name,
        when: [...when],
        conflicts: against,
        has: [...visited].filter((member) => !members.has(member)).sort(byName),
      });
    });

  also.sort((a, b) => byName(a.name, b.name));
  addOns.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  // An add-on that depends on another's package would bring it without the game saying it has that add-on.
  addOns.forEach((addOn) =>
    addOns
      .filter(
        (other) => other !== addOn && addOn.plugins.includes(other.package)
      )
      .forEach((other) =>
        problems.push(
          `the add-on ${addOn.id} depends on ${other.package}, the add-on ${other.id}: an add-on can't bring another with it`
        )
      )
  );

  // The plugins that come with a game that has `members` (and passes through `passed`), in the order they come: each
  //  that has all it waits for, and again while what one brought lets another in, as the worker works it out
  //  (`compose` in `packages/worker-client/Plugins.ts`). With them, each pair of one of them and a plugin of the game
  //  it conflicts with.
  const comingWith = (members, passed) => {
    const present = new Set(members),
      has = new Set([...members, ...passed]),
      came = [];

    for (;;) {
      const ready = also.filter(
        ({ name, when }) =>
          !present.has(name) && when.every((other) => has.has(other))
      );

      if (ready.length === 0) {
        break;
      }

      ready.forEach((plugin) => {
        came.push(plugin.name);
        present.add(plugin.name);
        has.add(plugin.name);
        plugin.has.forEach((other) => has.add(other));
      });
    }

    return {
      came,
      // Two that came and conflict with each other are one clash, said of the first.
      clashes: came
        .flatMap((name) =>
          also
            .find((plugin) => plugin.name === name)
            .conflicts.filter((other) => present.has(other))
            .map((other) => [name, other])
        )
        .filter(
          ([name, other], index, all) =>
            !all.slice(0, index).some(([a, b]) => a === other && b === name)
        ),
    };
  };

  // Every game the build can make: each set alone, and with each group of its add-ons that can be ticked together.
  //  A set that can't be played as it stands, or with one of its add-ons, is a problem. Two add-ons that can't be
  //  played together on some set can't be ticked together, on any. Three or more that can each be ticked with each
  //  other and not all at once can't be said that way, so that is a problem too.
  const arrives = new Set(),
    // Whichever of the two came first: in a game with more, they may come the other way round.
    known = (clashes, [name, other]) =>
      clashes.some(
        ([a, b]) => (a === name && b === other) || (a === other && b === name)
      ),
    said = (clashes, what, before = []) =>
      clashes
        .filter((clash) => !known(before, clash))
        .forEach(([name, other]) =>
          problems.push(
            `${what} has all ${name} waits for, and ${other}, which it conflicts with`
          )
        ),
    games = resolved.map(({ id }) => {
      const { members: set, visited: passed } = reached.get(id);

      return {
        id,
        offered: addOns.filter(({ sets }) => sets.includes(id)),
        // The game of the set with `ticked`, and the clashes in it that a game with fewer of them doesn't have.
        play: (...ticked) =>
          comingWith(
            new Set([...set, ...ticked.flatMap(({ plugins }) => plugins)]),
            new Set([
              ...passed,
              ...ticked.flatMap(({ plugins, has }) => [...plugins, ...has]),
            ])
          ),
      };
    }),
    // Each group of `size` of `from`, in their order.
    groups = (from, size) =>
      size === 0
        ? [[]]
        : from.flatMap((first, index) =>
            groups(from.slice(index + 1), size - 1).map((rest) => [
              first,
              ...rest,
            ])
          ),
    together = (ticked) =>
      ticked.every((addOn) =>
        ticked.every((other) => !addOn.conflictsWith.includes(other.id))
      ),
    // What came with a game the build can make. One whose clash is a problem said above still counts, so that the
    //  one problem is said; add-ons that can't be ticked together make no game, and what waited for them never comes.
    played = ({ came }) => came.forEach((name) => arrives.add(name));

  // A set alone, and with each one of its add-ons.
  games.forEach(({ id, offered, play }) => {
    const alone = play();

    played(alone);
    said(alone.clashes, `set ${id}`);

    offered.forEach((addOn) => {
      const game = play(addOn);

      played(game);
      said(
        game.clashes,
        `set ${id} with the add-on ${addOn.id}`,
        alone.clashes
      );
    });
  });

  // Which of them have plugins that conflict, whatever else a game has: the rest of `conflictsWith`, found next, is
  //  only so while the plugin that comes between them is installed, so a save made before it was isn't held to it.
  addOns.forEach((addOn) => {
    addOn.directConflicts = [...addOn.conflictsWith];
  });

  // Two of them, on every set, before any game of more: which can be ticked together is the same on every set.
  games.forEach(({ offered, play }) =>
    groups(offered, 2)
      .filter(together)
      .forEach(([addOn, other]) => {
        const fewer = [play(), play(addOn), play(other)];

        if (
          play(addOn, other).clashes.some(
            (clash) => !fewer.some(({ clashes }) => known(clashes, clash))
          )
        ) {
          addOn.conflictsWith = [...addOn.conflictsWith, other.id].sort();
          other.conflictsWith = [...other.conflictsWith, addOn.id].sort();
        }
      })
  );

  games.forEach(({ id, offered, play }) => {
    for (let size = 2; size <= offered.length; size++) {
      groups(offered, size)
        .filter(together)
        .forEach((ticked) => {
          const game = play(...ticked);

          played(game);

          if (size > 2) {
            said(
              game.clashes,
              `set ${id} with the add-ons ${ticked
                .map((addOn) => addOn.id)
                .join(', ')}`,
              groups(ticked, size - 1).flatMap(
                (fewer) => play(...fewer).clashes
              )
            );
          }
        });
    }
  });

  // One that comes with no game the build can make is never loaded, as a plugin in no set isn't. But for one that fits an
  //  add-on to a set that `conflicts` keeps it from, on purpose: it waits for the day it doesn't, so that whoever writes
  //  it can release it before then. Two of the sets' own plugins kept apart are twins, and one that names both is wrong.
  const keptApart = (when) =>
    addOns.some(({ package: own }) =>
      when.some(
        (name) =>
          when.includes(own) &&
          ((conflicts[own] ?? []).includes(name) ||
            (conflicts[name] ?? []).includes(own))
      )
    );

  also.forEach(({ name, when }) => {
    if (
      !arrives.has(name) &&
      !loaded.has(name) &&
      !keptApart(when) &&
      // Said already, where what it waits for isn't installed at all.
      !problems.some((problem) => problem.startsWith(`${name} waits for `))
    ) {
      problems.push(
        `nothing ever has all ${name} waits for (\`civ-clone.when\`): no set has them, alone or with its add-ons`
      );
    }

    loaded.add(name);
  });

  // A conflict declared for a name that isn't an installed plugin guards nothing, so a misspelt one is said.
  Object.entries(conflicts).forEach(([name, others]) =>
    [name, ...others]
      .filter((other) => !installed.has(other))
      .forEach((other) =>
        problems.push(
          `\`civ-clone.conflicts\` names ${other}, which isn't an installed plugin`
        )
      )
  );

  plugins
    .filter(({ name }) => !loaded.has(name))
    .forEach(({ name }) =>
      problems.push(
        `${name} is installed, but no set loads it: add it to a set, or to \`excludes\``
      )
    );

  // Each set's core add-ons: add-ons there are, offered for it, and that can be ticked together. Checked last, against
  //  every conflict found above, including those that come through a plugin with a `when`.
  resolved.forEach(({ id, coreAddOns }) => {
    coreAddOns.forEach((core) => {
      const addOn = addOns.find((candidate) => candidate.id === core);

      if (addOn === undefined) {
        problems.push(
          `set ${id} has the core add-on ${core}, which isn't an add-on`
        );
      } else if (!addOn.sets.includes(id)) {
        problems.push(
          `set ${id} has the core add-on ${core}, which can't be added to it: it has it already, or has a plugin it conflicts with`
        );
      }

      coreAddOns
        .filter(
          (other) =>
            other > core && (addOn?.conflictsWith ?? []).includes(other)
        )
        .forEach((other) =>
          problems.push(
            `set ${id} has the core add-ons ${core} and ${other}, which can't be played together`
          )
        );
    });
  });

  // Each set's default add-ons (#2298): as its core add-ons are, and none of them a core add-on too, nor one that can't
  //  be ticked with one.
  resolved.forEach(({ id, coreAddOns, defaultAddOns }) => {
    defaultAddOns.forEach((addOnId) => {
      const addOn = addOns.find((candidate) => candidate.id === addOnId);

      if (addOn === undefined) {
        problems.push(
          `set ${id} has the default add-on ${addOnId}, which isn't an add-on`
        );
      } else if (!addOn.sets.includes(id)) {
        problems.push(
          `set ${id} has the default add-on ${addOnId}, which can't be added to it: it has it already, or has a plugin it conflicts with`
        );
      }

      if (coreAddOns.includes(addOnId)) {
        problems.push(
          `set ${id} has ${addOnId} as a core add-on and a default one: it's one or the other`
        );
      }

      [...coreAddOns, ...defaultAddOns.filter((other) => other > addOnId)]
        .filter(
          (other) =>
            other !== addOnId &&
            ((addOn?.conflictsWith ?? []).includes(other) ||
              (
                addOns.find((candidate) => candidate.id === other)
                  ?.conflictsWith ?? []
              ).includes(addOnId))
        )
        .forEach((other) =>
          problems.push(
            `set ${id} has the add-ons ${addOnId} and ${other} ticked for a new game, which can't be played together`
          )
        );
    });
  });

  return { sets: resolved, addOns, also, problems };
};

// What's wrong with the sets a game gets without asking (`civ-clone.defaultSet` and `setForSavesWithoutOne`), given the
//  resolved sets: each must be a set, not a hidden one, which the page doesn't offer, nor one New Game never offers
//  (#2352), and not one that needs art the player may not have imported.
const defaultSetProblems = (config, sets) =>
  [
    ['defaultSet', 'the set a new game is played with'],
    [
      'setForSavesWithoutOne',
      'the set a save made before there were sets is fixed to',
    ],
  ].flatMap(([key, what]) => {
    const set = sets.find(({ id }) => id === config[key]);

    if (set === undefined) {
      return [
        `\`civ-clone.${key}\`, ${what}, is ${JSON.stringify(
          config[key]
        )}, which isn't a set`,
      ];
    }

    if (set.hidden) {
      return [
        `\`civ-clone.${key}\`, ${what}, is ${JSON.stringify(
          config[key]
        )}, which is hidden`,
      ];
    }

    if (set.offered === false) {
      return [
        `\`civ-clone.${key}\`, ${what}, is ${JSON.stringify(
          config[key]
        )}, which New Game doesn't offer`,
      ];
    }

    // A game without the player's art would have nothing to draw it with.
    return (set.tilesets ?? []).length > 0
      ? [
          `\`civ-clone.${key}\`, ${what}, is ${JSON.stringify(
            config[key]
          )}, which needs the ${set.tilesets.join(' or ')} art`,
        ]
      : [];
  });

module.exports = {
  SET_ID,
  SET_ID_RULE,
  byName,
  defaultSetProblems,
  followedDependencies,
  resolvePluginSets,
};
