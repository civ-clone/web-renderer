// The UI packages installed (#1819): a package with `civ-clone.ui` in its `package.json` brings the frontend parts of
//  a plugin, and is part of any game that has every package its `civ-clone.when` names. Only its worker part is read
//  here, which the worker imports after the set's worker rules; the page's parts come with #1823. A UI package is no
//  engine plugin: it is in no set, no manifest and no save.

const fsModule = require('fs');
const path = require('path');

/**
 * Each UI package among `directories` (package directories, as the plugin glob finds them) that has a worker part,
 *  sorted by name, and what stops one being used: a worker part that isn't there, a `when` that names nothing, or
 *  names a package `installed` says isn't installed.
 */
const uiPackagesIn = (directories, installed, fs = fsModule) => {
  const packages = [],
    problems = [];

  directories.forEach((directory) => {
    let details;

    try {
      details = JSON.parse(
        fs.readFileSync(path.join(directory, 'package.json'), 'utf8')
      );
    } catch (e) {
      return;
    }

    const config = details['civ-clone'] ?? {},
      worker = (config.ui ?? {}).worker;

    if (typeof worker !== 'string') {
      return;
    }

    const when = config.when ?? [],
      entrypoint = path.resolve(directory, worker);

    if (typeof details.name !== 'string' || details.name === '') {
      problems.push(`${directory} has a worker part but no name`);

      return;
    }

    if (
      !Array.isArray(when) ||
      when.length === 0 ||
      when.some((name) => typeof name !== 'string')
    ) {
      problems.push(
        `${details.name} has a worker part but no \`civ-clone.when\`: it would be in no game`
      );

      return;
    }

    const missing = when.filter((name) => !installed(name));

    missing.forEach((name) =>
      problems.push(`${details.name} waits for ${name}, which isn't installed`)
    );

    if (missing.length > 0) {
      return;
    }

    if (!fs.existsSync(entrypoint)) {
      problems.push(`${details.name}'s worker part, ${worker}, does not exist`);

      return;
    }

    packages.push({ name: details.name, when: [...when], entrypoint });
  });

  return {
    packages: packages.sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0
    ),
    problems,
  };
};

/** The loader key of a UI package's worker part, beside its engine packages' in `pluginSets.ts`. */
const workerKey = (name) => `${name}#worker`;

module.exports = { uiPackagesIn, workerKey };
