const fsModule = require('fs');
const globModule = require('glob');
const path = require('path');

// Each package's plugin entry point, sorted by package directory name: found under `root`, where `config` (the root
//  `package.json`'s `civ-clone`) says to look (`paths`), but for the packages it leaves out (`excludes`).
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
//
// A package that declares a set (`civ-clone.set`, #2352) is one of that set's plugins, so one that can't be, a library
//  or a UI package, is a problem: its set would otherwise be left out without a word. One the root leaves out
//  (`excludes`) is never read, and its set goes with it.
const pluginEntrypoints = ({
  config = {},
  root,
  glob = globModule,
  fs = fsModule,
  warn = console.warn,
}) => {
  const excludes = config.excludes ?? [],
    paths = config.paths ?? ['node_modules/@civ-clone/*'],
    entrypoints = [],
    problems = [];

  paths.forEach((pattern) => {
    (glob.sync(pattern, { cwd: root, absolute: true }) || []).forEach(
      (pathName) => {
        if (excludes.includes(path.basename(pathName))) {
          return;
        }

        // The frontend's own packages, `@civ-clone/ui-*` (#825), are this repository's, never plugins.
        const frontend = path.basename(pathName).startsWith('ui-');

        let packageDetails;

        try {
          packageDetails = JSON.parse(
            fs.readFileSync(path.resolve(pathName, 'package.json'), 'utf8')
          );
        } catch (e) {
          if (!frontend) {
            warn(`skipped ${pathName}: ${e.message}`);
          }

          return;
        }

        const declaresSet = 'set' in (packageDetails['civ-clone'] ?? {});

        // A UI package (#1819), whatever its directory is called: what it brings is read by `tools/lib/uiPackages.js`,
        //  and it is never an engine plugin, in no set, manifest or save.
        if (frontend || 'ui' in (packageDetails['civ-clone'] ?? {})) {
          if (declaresSet) {
            problems.push(
              `${packageDetails.name} declares a set (\`civ-clone.set\`), and is a UI package, which is never a plugin: the package that declares a set is one of its plugins`
            );
          }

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
              importsOnly:
                (packageDetails['civ-clone'] ?? {}).importsOnly ?? [],
              // An add-on a game can be played with on top of its set, and a plugin a game has whenever it has the
              //  packages named (#1817). Left out where the package says neither.
              ...('addOn' in (packageDetails['civ-clone'] ?? {})
                ? { addOn: packageDetails['civ-clone'].addOn }
                : {}),
              ...('when' in (packageDetails['civ-clone'] ?? {})
                ? { when: packageDetails['civ-clone'].when }
                : {}),
              // A set it declares itself (#2352), taken with the root's `civ-clone.sets`.
              ...(declaresSet ? { set: packageDetails['civ-clone'].set } : {}),
            }),
          // Not a plugin, so the set it declares has no package of its own.
          withoutEntry = () => {
            if (declaresSet) {
              problems.push(
                `${packageDetails.name} declares a set (\`civ-clone.set\`), and has no entry point, so it isn't a plugin: the package that declares a set is one of its plugins`
              );
            }
          };

        if (typeof packageDetails.main === 'string') {
          const main = path.resolve(pathName, packageDetails.main);

          if (!fs.existsSync(main)) {
            warn(
              `skipped ${packageDetails.name}: its main, ${packageDetails.main}, does not exist`
            );
            withoutEntry();

            return;
          }

          record(main);

          return;
        }

        const index = path.resolve(pathName, 'index.js');

        if (fs.existsSync(index)) {
          record(index);

          return;
        }

        withoutEntry();
      }
    );
  });

  return {
    entrypoints: entrypoints.sort((a, b) =>
      a.directory < b.directory ? -1 : a.directory > b.directory ? 1 : 0
    ),
    problems,
  };
};

module.exports = { pluginEntrypoints };
