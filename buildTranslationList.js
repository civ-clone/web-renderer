const fsModule = require('fs'),
  globModule = require('glob'),
  path = require('path');

// The engine packages' text, kept here until each package brings its own, and the frontend packages' own (#825).
const paths = [
  path.join(__dirname, 'translations', '*', '*.ts'),
  path.join(__dirname, 'packages', '*', 'translations', '*.ts'),
];

// Each UI package's own text (#1823), from the directory its `civ-clone.ui.translations` names: after the page's, so
//  that a package's own namespace is all it adds to.
const uiTranslationPaths = (glob = globModule, fs = fsModule) => {
  const { uiPackagesIn } = require('./tools/lib/uiPackages'),
    config = require('./package.json')['civ-clone'] ?? {},
    excluded = new Set(config.excludes ?? []);

  return uiPackagesIn(
    [
      ...new Set(
        (config.paths ?? ['node_modules/@civ-clone/*']).flatMap(
          (pattern) =>
            glob.sync(pattern, { cwd: __dirname, absolute: true }) || []
        )
      ),
    ]
      .filter((pathName) => !excluded.has(path.basename(pathName)))
      .sort(),
    (name) =>
      fs.existsSync(path.join(__dirname, 'node_modules', name, 'package.json')),
    fs
  ).packages.flatMap(({ translations }) =>
    translations === null ? [] : [path.join(translations, '*.ts')]
  );
};

// Sorted, so the import order does not depend on how the filesystem lists a
//  directory (#474): a later file's key would replace an earlier one's.
const sorted = (paths, glob) =>
  paths
    .flatMap((pathName) => glob.sync(pathName) || [])
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

const getTranslations = (glob = globModule, fs = fsModule) => [
  ...sorted(paths, glob),
  ...sorted(uiTranslationPaths(glob, fs), glob),
];

// Written only when it would change, and then put in place whole, as `buildPluginList.js` writes its own: the ui
//  suites read this while others may be asking for it again (#879).
const target = __dirname + '/src/js/translations.ts',
  contents = getTranslations()
    .map((fullPath) => `import '${fullPath}';`)
    .join('\n');

if (
  !fsModule.existsSync(target) ||
  fsModule.readFileSync(target, 'utf8') !== contents
) {
  const partial = `${target}.${process.pid}.tmp`;

  fsModule.writeFileSync(partial, contents);
  fsModule.renameSync(partial, target);
}
