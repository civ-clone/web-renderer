const fsModule = require('fs');
const globModule = require('glob');
const path = require('path');
const {
  byName,
  defaultSetProblems,
  followedDependencies,
  resolvePluginSets,
} = require('./tools/lib/pluginSets');
const {
  uiPackageFiles,
  uiPackagesIn,
  workerKey,
  workerLoaders,
} = require('./tools/lib/uiPackages');

// Each package's plugin entry point, sorted by package directory name.
//
// The order matters: rules at the same priority run in the order they were
// registered, and a plugin registers its rules when it is imported, so the
// import order is part of how the game plays. `glob` returns whatever order
// the filesystem lists a directory in — reverse-alphabetical on APFS, hash
// order on ext4 — so without the sort a game played on another machine, or on
// CI, plays differently from the same seed here (#474).
//
// A package with no entry point at all is a library, not a plugin, and is left
// out quietly. One that declares a `main` that is not there, or whose
// `package.json` cannot be read, is left out with a warning.
// The packages that declare a set (`civ-clone.set`, #2352) and have no entry point: none is a plugin, so its set would
//  be left out without a word.
const setsWithoutPlugin = [];

const getScriptEntrypoints = (glob = globModule, fs = fsModule) => {
  const config = require('./package.json')['civ-clone'] ?? {},
    excludes = config.excludes ?? [],
    paths = config.paths ?? ['node_modules/@civ-clone/*'],
    entrypoints = [];

  paths.forEach((pattern) => {
    (glob.sync(pattern, { cwd: __dirname, absolute: true }) || []).forEach(
      (pathName) => {
        // The frontend's own packages, `@civ-clone/ui-*` (#825), are this repository's, never plugins.
        if (
          excludes.includes(path.basename(pathName)) ||
          path.basename(pathName).startsWith('ui-')
        ) {
          return;
        }

        let packageDetails;

        try {
          packageDetails = JSON.parse(
            fs.readFileSync(path.resolve(pathName, 'package.json'), 'utf8')
          );
        } catch (e) {
          console.warn(`skipped ${pathName}: ${e.message}`);

          return;
        }

        // A UI package (#1819), whatever its directory is called: what it brings is read by `tools/lib/uiPackages.js`,
        //  and it is never an engine plugin, in no set, manifest or save.
        if ('ui' in (packageDetails['civ-clone'] ?? {})) {
          return;
        }

        const record = (entrypoint) =>
          entrypoints.push({
            directory: path.basename(pathName),
            entrypoint,
            name: packageDetails.name,
            version: packageDetails.version,
            // What it needs loaded with it, and what it can't be loaded with (#668): only the plugins among them
            //  count, which `resolvePluginSets` sorts out.
            dependencies: Object.keys({
              ...(packageDetails.dependencies ?? {}),
              ...(packageDetails.peerDependencies ?? {}),
            }),
            conflicts: (packageDetails['civ-clone'] ?? {}).conflicts ?? [],
            // Those of them it only imports modules from, which a set doesn't load for it.
            importsOnly: (packageDetails['civ-clone'] ?? {}).importsOnly ?? [],
            // An add-on a game can be played with on top of its set, and a plugin a game has whenever it has the
            //  packages named (#1817). Left out where the package says neither.
            ...('addOn' in (packageDetails['civ-clone'] ?? {})
              ? { addOn: packageDetails['civ-clone'].addOn }
              : {}),
            ...('when' in (packageDetails['civ-clone'] ?? {})
              ? { when: packageDetails['civ-clone'].when }
              : {}),
            // A set it declares itself (#2352), taken with the root's `civ-clone.sets`: left out with the package.
            ...('set' in (packageDetails['civ-clone'] ?? {})
              ? { set: packageDetails['civ-clone'].set }
              : {}),
          });

        if (typeof packageDetails.main === 'string') {
          const main = path.resolve(pathName, packageDetails.main);

          if (!fs.existsSync(main)) {
            console.warn(
              `skipped ${packageDetails.name}: its main, ${packageDetails.main}, does not exist`
            );

            if ('set' in (packageDetails['civ-clone'] ?? {})) {
              setsWithoutPlugin.push(packageDetails.name);
            }

            return;
          }

          record(main);

          return;
        }

        const index = path.resolve(pathName, 'index.js');

        if (fs.existsSync(index)) {
          record(index);
        } else if ('set' in (packageDetails['civ-clone'] ?? {})) {
          setsWithoutPlugin.push(packageDetails.name);
        }
      }
    );
  });

  return entrypoints.sort((a, b) =>
    a.directory < b.directory ? -1 : a.directory > b.directory ? 1 : 0
  );
};

const entrypoints = getScriptEntrypoints();

if (entrypoints.length === 0) {
  console.error(
    'buildPluginList: no plugins found under ' +
      path.join(__dirname, 'node_modules', '@civ-clone') +
      ' — is node_modules installed?'
  );

  process.exit(1);
}

// The sets a game can be played with (#668), `civ-clone.sets` and those the plugins declare themselves (#2352): each
//  the plugins it names and everything they depend on, and the worker rules it is played with (#865), what the worker
//  client needs that only those rules have.
// Engine packages a set reaches whose `package.json` can't be read from the root `node_modules`.
const unreadable = new Set();

const config = require('./package.json')['civ-clone'] ?? {},
  excluded = new Set(config.excludes ?? []),
  // A library's dependencies, followed to the plugins beyond it, but not those it only imports; never an excluded
  //  package's.
  dependenciesOf = (name) => {
    const directory = name.replace(/^@civ-clone\//, '');

    if (!name.startsWith('@civ-clone/') || excluded.has(directory)) {
      return null;
    }

    try {
      const details = JSON.parse(
        fsModule.readFileSync(
          path.join(
            __dirname,
            'node_modules',
            '@civ-clone',
            directory,
            'package.json'
          ),
          'utf8'
        )
      );

      return followedDependencies({
        dependencies: Object.keys({
          ...(details.dependencies ?? {}),
          ...(details.peerDependencies ?? {}),
        }),
        importsOnly: (details['civ-clone'] ?? {}).importsOnly ?? [],
      });
    } catch (e) {
      // An engine package a set reaches but that isn't installed at the root (pnpm hoists every `@civ-clone/*` there)
      //  would otherwise end the walk without a word, leaving whatever it brings in out of that set.
      unreadable.add(name);

      return null;
    }
  },
  { sets, addOns, also, problems } = resolvePluginSets(
    config.sets ?? {},
    entrypoints,
    dependenciesOf,
    config.conflicts ?? {}
  );

// The UI packages installed with a worker part (#1819), each part of any game that has what it waits for. Found where
//  the plugins are, the frontend's own `ui-` packages among them, which have none.
const { packages: uiPackages, problems: uiProblems } = uiPackagesIn(
  [
    ...new Set(
      (config.paths ?? ['node_modules/@civ-clone/*']).flatMap(
        (pattern) =>
          globModule.sync(pattern, { cwd: __dirname, absolute: true }) || []
      )
    ),
  ]
    .filter((pathName) => !excluded.has(path.basename(pathName)))
    .sort(),
  (name) =>
    fsModule.existsSync(
      path.join(__dirname, 'node_modules', name, 'package.json')
    )
);

problems.push(...uiProblems);

// The libraries a game reaches are only asked about by a plugin or UI package that waits for one (`when`), so only
//  those are written: all of them would be a quarter of the file.
const waitedFor = new Set([...also, ...uiPackages].flatMap(({ when }) => when)),
  askedOf = (has) => has.filter((name) => waitedFor.has(name));

unreadable.forEach((name) =>
  problems.push(
    `${name} is reached through a set's dependencies, but isn't installed in node_modules/@civ-clone, so whatever it brings in would be left out`
  )
);

problems.push(...defaultSetProblems(config, sets));

setsWithoutPlugin.forEach((name) =>
  problems.push(
    `${name} declares a set (\`civ-clone.set\`), and has no entry point, so it isn't a plugin: the package that declares a set is one of its plugins`
  )
);

if (problems.length > 0) {
  console.error(
    `buildPluginList: the plugin sets in package.json's \`civ-clone\` can't be used:\n${problems
      .map((problem) => `  - ${problem}`)
      .join('\n')}`
  );

  process.exit(1);
}

const byPackage = new Map(entrypoints.map((entry) => [entry.name, entry])),
  // Each plugin package and its version, as a save records them and a load checks them against: `core-save-game`
  //  refuses to write a save without it — an empty manifest means "cannot check compatibility", not "nothing loaded" —
  //  and `hydrate` compares it with the manifest in the file, refusing a save that needs a plugin this set does not
  //  have and reporting drift where versions differ. Sorted by name, as it always has been.
  manifestOf = (names) =>
    names
      .map((name) => byPackage.get(name))
      .filter(({ name, version }) => name && version)
      .sort((a, b) => a.name.localeCompare(b.name))
      .reduce(
        (names, { name, version }) => ({ ...names, [name]: version }),
        {}
      ),
  defaultSet = sets.find(({ id }) => id === config.defaultSet);

// Written only when it would change, and then put in place whole: the engine suites each ask for it before they run,
//  several at a time under `npm test` (#879), and one must never read a list another is halfway through writing.
const write = (target, contents) => {
  if (
    !fsModule.existsSync(target) ||
    fsModule.readFileSync(target, 'utf8') !== contents
  ) {
    const partial = `${target}.${process.pid}.tmp`;

    fsModule.writeFileSync(partial, contents);
    fsModule.renameSync(partial, target);
  }
};

// What a game of the default set has beyond its plugins without being asked (#1817): its core and default add-ons'
//  plugins (#2298), then each `when` plugin that has all it waits for, in name order, and again while what one brought
//  lets another in, as the worker works it out (`compose` in `packages/worker-client/Plugins.ts`). The engine suites
//  import these too, to play the game civ.one plays.
const { came: defaultAlso, present: defaultPresent } = (() => {
  const included = new Set(defaultSet.plugins),
    present = new Set([...defaultSet.plugins, ...(defaultSet.has ?? [])]),
    came = [];

  [...new Set([...defaultSet.coreAddOns, ...defaultSet.defaultAddOns])]
    .sort()
    .map((id) => addOns.find((addOn) => addOn.id === id))
    .filter((addOn) => addOn !== undefined)
    .forEach((addOn) => {
      addOn.plugins.forEach((name) => {
        if (!included.has(name)) {
          included.add(name);
          present.add(name);
          came.push(name);
        }
      });
      addOn.has.forEach((other) => present.add(other));
    });

  for (;;) {
    const ready = also.filter(
      ({ name, when }) =>
        !included.has(name) && when.every((other) => present.has(other))
    );

    if (ready.length === 0) {
      return { came, present };
    }

    ready.forEach((plugin) => {
      if (!included.has(plugin.name)) {
        included.add(plugin.name);
        present.add(plugin.name);
        plugin.has.forEach((other) => present.add(other));
        came.push(plugin.name);
      }
    });
  }
})();

// The default set, imported: what the engine suites and the arena play, as civ.one did before a game could choose
//  (#668). Importing it runs every plugin in it, so the worker's entry never does.
write(
  __dirname + '/src/js/plugins.ts',
  [...defaultSet.plugins, ...defaultAlso]
    .map((name) => `import '${byPackage.get(name).entrypoint}';`)
    .join('\n') +
    `\nimport '${defaultSet.rules}';` +
    // And, after them, the worker part of each UI package the default set's games have (#1819).
    uiPackages
      .filter(
        ({ when, entrypoint }) =>
          entrypoint !== null && when.every((name) => defaultPresent.has(name))
      )
      .map(({ entrypoint }) => `\nimport '${entrypoint}';`)
      .join('') +
    `\n\nexport const plugins: { [name: string]: string } = ${JSON.stringify(
      manifestOf([...defaultSet.plugins, ...defaultAlso]),
      null,
      2
    )};\n`
);

// The add-ons there are, by id, for the page (#1817): it can't ask the worker which there are without asking it which
//  games there are, which is only asked once there is something to choose. None installed, none listed.
//  The sets New Game doesn't offer (#2352) are listed beside them for the same reason: a worker that has played one has
//  to be asked what it has before an ordinary game is started on it.
write(
  __dirname + '/src/js/addOns.ts',
  `// Written by \`buildPluginList.js\` (#1817): the add-ons civ.one has, which the frontend tells the menus.\nexport const installedAddOns: string[] = ${JSON.stringify(
    addOns.map(({ id }) => id)
  )};\n\n// And the sets New Game doesn't offer (#2352), by id.\nexport const unofferedSets: string[] = ${JSON.stringify(
    sets.filter(({ offered }) => !offered).map(({ id }) => id)
  )};\n`
);

// Every set, for the worker to load one of (#668). Nothing here runs a plugin: each is behind a loader of its own, so
//  one no set chosen loads stays in the bundle unrun.
write(
  __dirname + '/src/js/pluginSets.ts',
  `// Written by \`buildPluginList.js\` (#668): civ.one's plugin sets, which \`backend.ts\` hands the worker client. Typed
//  where it is used, as \`PluginSetData\`, so that this imports nothing.
const loaders: { [name: string]: () => Promise<unknown> } = {
${[
  ...[
    ...new Set([
      ...[...sets, ...addOns].flatMap(({ plugins }) => plugins),
      ...also.map(({ name }) => name),
    ]),
  ]
    .sort(byName)
    .map((name) => [name, byPackage.get(name).entrypoint]),
  ...[...new Set(sets.map(({ rules }) => rules))].map((rules) => [
    rules,
    rules,
  ]),
  ...workerLoaders(uiPackages),
]
  .map(
    ([name, entrypoint]) =>
      `  ${JSON.stringify(name)}: () => import('${entrypoint}'),`
  )
  .join('\n')}
};

const sets: {
  id: string;
  plugins: string[];
  rules: string;
  hidden: boolean;
  offered: boolean;
  tilesets: string[];
  original: string | null;
  has: string[];
  coreAddOns: string[];
  defaultAddOns: string[];
  manifest: { [name: string]: string };
}[] = ${JSON.stringify(
    sets.map(
      ({
        id,
        plugins,
        rules,
        hidden,
        offered,
        tilesets,
        original,
        has,
        coreAddOns,
        defaultAddOns,
      }) => ({
        id,
        plugins,
        rules,
        hidden,
        offered,
        tilesets,
        original,
        has: askedOf(has),
        coreAddOns,
        defaultAddOns,
        manifest: manifestOf(plugins),
      })
    ),
    null,
    2
  )};

// The add-ons a game can be played with on top of its set (#1817), and the plugins a game has whenever it has the
//  packages each waits for. Each with the versions of what it brings, for the game's manifest.
const addOns: {
  id: string;
  package: string;
  plugins: string[];
  has: string[];
  sets: string[];
  conflictsWith: string[];
  directConflicts: string[];
  manifest: { [name: string]: string };
}[] = ${JSON.stringify(
    addOns.map((addOn) => ({
      ...addOn,
      has: askedOf(addOn.has),
      manifest: manifestOf(addOn.plugins),
    })),
    null,
    2
  )};

const also: {
  name: string;
  when: string[];
  conflicts: string[];
  has: string[];
  version: string;
}[] = ${JSON.stringify(
    also.map((plugin) => ({
      ...plugin,
      has: askedOf(plugin.has),
      version: manifestOf([plugin.name])[plugin.name],
    })),
    null,
    2
  )};

// The UI packages (#1819, #1823), by name: each is part of any game that has every package it waits for, and its
//  worker part, where it has one, is loaded after the set's worker rules from its loader under \`<name>#worker\`.
const ui: { name: string; when: string[]; worker?: string }[] = ${JSON.stringify(
    uiPackages.map(({ name, when, entrypoint }) => ({
      name,
      when,
      ...(entrypoint === null ? {} : { worker: workerKey(name) }),
    })),
    null,
    2
  )};

export const pluginSets = {
  loaders,
  sets,
  addOns,
  also,
  ui,
  default: ${JSON.stringify(config.defaultSet)},
  withoutOne: ${JSON.stringify(config.setForSavesWithoutOne)},
};

export default pluginSets;
`
);

// The UI packages' page parts (#1823), for the page: each is handed to the game (`setUiPageParts`), which starts it in
//  a game that has its package. Importing a page part runs nothing of the game's. Their text is loaded with the page's
//  own, once i18next is set up (`buildTranslationList.js`); their styles are taken into the page's stylesheet.
{
  const { pageParts, styles } = uiPackageFiles(
    uiPackages,
    path.join(__dirname, 'src', 'css')
  );

  write(__dirname + '/src/js/uiPackages.ts', pageParts);
  write(__dirname + '/src/css/_plugins.scss', styles);
}
