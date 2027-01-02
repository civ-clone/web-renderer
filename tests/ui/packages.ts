// The frontend's packages (#825): each is a workspace package under `packages/`, and what it may use is what its own
//  `package.json` depends on. A file reaches another package only by name, never by a relative path out of its own,
//  and only one it depends on; every dependency it declares is one it uses, and no two packages depend on each other,
//  however far round. Each interface is a package of its own: nothing depends on one, it depends on nothing that puts
//  the page together (`game`), and only civ.one's own list of them (`src/js/interfaces.ts`) imports them.

import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
} from 'fs';
import { join, relative } from 'path';
import {
  packageOf,
  importsOf,
  sourcesUnder,
  specifiersOf,
} from './lib/imports';
import ts from 'typescript';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}
    expected: ${JSON.stringify(expected, null, 2)}
    actual:   ${JSON.stringify(actual, null, 2)}`
    );
  }
};

type Manifest = {
  name: string;
  description?: string;
  private?: boolean;
  dependencies?: { [name: string]: string };
  peerDependencies?: { [name: string]: string };
  exports?: { [subpath: string]: string };
};

const root = process.cwd(),
  packagesRoot = join(root, 'packages'),
  scope = '@civ-clone/ui-',
  names = readdirSync(packagesRoot)
    .filter((name) => existsSync(join(packagesRoot, name, 'package.json')))
    .sort(),
  manifests: { [name: string]: Manifest } = Object.fromEntries(
    names.map((name) => [
      name,
      JSON.parse(
        readFileSync(join(packagesRoot, name, 'package.json'), 'utf8')
      ) as Manifest,
    ])
  ),
  // A UI package an add-on brings from its own repository (`@civ-clone/ui-culture`) is named as ours are, and is as much
  //  from outside as an engine package.
  isOurs = (specifier: string): boolean =>
    specifier.startsWith(scope) &&
    names.includes(specifier.slice(scope.length).split('/')[0]),
  isInterface = (name: string) => name.startsWith('interface-'),
  dependsOn = (name: string): string[] =>
    Object.keys(manifests[name].dependencies ?? {})
      .filter((dependency) => dependency.startsWith(scope))
      .map((dependency) => dependency.slice(scope.length))
      .sort();

expect(
  'every folder in packages/ is a package',
  readdirSync(packagesRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'node_modules')
    .map(({ name }) => name)
    .filter((name) => !names.includes(name)),
  []
);

// What another map has to take from this one (#2185): its data and its geometry, never the 2D map's layers or canvas.
//  Followed through every package's files, so none of them can bring a layer along.
const mapRoot = join(packagesRoot, 'map'),
  layersTakenBy = (starts: string[]): string[] => {
    const seen = new Set(starts),
      queue = [...starts],
      found: string[] = [];

    for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
      for (const imported of importsOf(file)) {
        if (imported.startsWith(join(mapRoot, 'components') + '/')) {
          found.push(`${relative(root, file)} -> ${relative(root, imported)}`);
        } else if (
          imported.startsWith(packagesRoot + '/') &&
          imported.endsWith('.ts') &&
          !seen.has(imported)
        ) {
          seen.add(imported);
          queue.push(imported);
        }
      }
    }

    return found;
  };

expect(
  "what a map renderer answers to, and the 3D map, take nothing from the 2D map's components",
  layersTakenBy([
    ...['MapPortal.ts', 'MapRenderer.ts', 'MapView3DFactory.ts'].map((file) =>
      join(mapRoot, file)
    ),
    ...sourcesUnder(join(packagesRoot, 'map-3d')),
  ]),
  []
);

expect(
  "what any city screen can use, the yields' bars and the tiles' buttons, takes nothing from the 2D map's components",
  layersTakenBy(
    ['cityYieldRows.ts', 'cityTileButtons.ts'].map((file) =>
      join(packagesRoot, 'city', 'components', 'lib', file)
    )
  ),
  []
);

// A list to choose from is data (#2184): each interface draws it, so whoever opens one never brings a window along.
//  The types it refers to are read too, as the page's usual ones (`Node`, `HTMLElement`) need no import.
const choiceWindowRoot = join(packagesRoot, 'component-choice-window'),
  drawnBy = (source: string): string[] => {
    const found = specifiersOf(source).filter(
        (imported) =>
          imported.startsWith(`${scope}component-`) ||
          imported.startsWith('.') ||
          imported === '@dom111/element'
      ),
      visit = (node: ts.Node): void => {
        if (
          ts.isTypeReferenceNode(node) &&
          /^(Node|Element|DocumentFragment|Event|(HTML|SVG)\w*Element)$/.test(
            node.typeName.getText()
          )
        ) {
          found.push(node.typeName.getText());
        }

        ts.forEachChild(node, visit);
      };

    visit(
      ts.createSourceFile('source.ts', source, ts.ScriptTarget.Latest, true)
    );

    return found;
  };

// So is most of what a plugin registers (#2238). `ui-client` can't import anything that draws, so only the page's own types
//  are left to look for in its modules.
expect(
  "a list to choose from, and what a plugin puts on a plate, a city's map, an order and the Civilopedia's index, name no node",
  [
    'carriedOrder',
    'choiceList',
    'cityMapTiles',
    'cityPlateBadges',
    'civilopediaKinds',
    'unitActionPrompts',
  ].flatMap((name) =>
    drawnBy(
      readFileSync(join(packagesRoot, 'client', 'lib', `${name}.ts`), 'utf8')
    ).filter((found) => !found.startsWith('.'))
  ),
  []
);

expect(
  'the check finds a node in a type, and an import of something that draws',
  drawnBy(
    [
      "import { listLines } from './lib/listLines';",
      'type Options = { intro?: string | Node | null; draw: () => HTMLElement };',
    ].join('\n')
  ),
  ['./lib/listLines', 'Node', 'HTMLElement']
);

expect(
  'only the modern interface and the searchable list of cities, which is its own window, draw with the choice window',
  names.filter((name) =>
    sourcesUnder(join(packagesRoot, name)).some((file) =>
      importsOf(file).some((imported) =>
        imported.startsWith(choiceWindowRoot + '/')
      )
    )
  ),
  ['city', 'interface-modern']
);

expect(
  "the check follows imports: from the modern interface's index, through its banners, to one of the 2D map's layers",
  layersTakenBy([join(packagesRoot, 'interface-modern', 'index.ts')]).includes(
    'packages/interface-modern/components/CityBanners.ts -> packages/map/components/Map/CityNames.ts'
  ),
  true
);

expect(
  'every package is named for its folder, private, says what it holds, and depends on its siblings as they are here',
  names.flatMap((name) => {
    const { name: named, description, private: isPrivate } = manifests[name],
      problems: string[] = [];

    if (named !== `${scope}${name}`) {
      problems.push(`${name}: named ${named}`);
    }

    if (isPrivate !== true) {
      problems.push(`${name}: not private`);
    }

    if (!description) {
      problems.push(`${name}: no description`);
    }

    Object.entries(manifests[name].dependencies ?? {}).forEach(
      ([dependency, range]) => {
        if (!dependency.startsWith(scope)) {
          problems.push(
            `${name}: ${dependency} (an engine or npm package is one of its peerDependencies, which the root package.json installs, so the engine checkouts \`civ sync\` links are the ones it gets)`
          );
        } else if (range !== 'workspace:*') {
          problems.push(`${name}: ${dependency}@${range}`);
        } else if (!names.includes(dependency.slice(scope.length))) {
          problems.push(`${name}: ${dependency} is not one of the packages`);
        }
      }
    );

    return problems;
  }),
  []
);

expect(
  'the scan reads imports however they are written, and only those',
  specifiersOf(
    [
      "// import A from './a';",
      'const s = "import \'./b\'";',
      "import C from './c';",
      "export { d } from './d';",
      "import './e';",
      "const f = import ('./f');",
      "const g = require ('./g');",
      "import type { H } from './h';",
      "import I from '@civ-clone/ui-client/i';",
    ].join('\n')
  ),
  ['./c', './d', './e', './f', './g', './h', '@civ-clone/ui-client/i']
);

// Every engine package the UI packages import is in the root `package.json`, which installs them all (#862): one that
//  isn't resolves only through another package's install and the hoisting, and goes the day that one stops needing it.
const rootManifest = JSON.parse(
    readFileSync(join(root, 'package.json'), 'utf8')
  ) as Manifest & { devDependencies?: { [name: string]: string } },
  rootDependencies = {
    ...rootManifest.dependencies,
    ...rootManifest.devDependencies,
  };

expect(
  'every engine package the UI packages import is a dependency in the root package.json',
  Array.from(
    new Set(
      names.flatMap((name) =>
        sourcesUnder(join(packagesRoot, name)).flatMap((path) =>
          specifiersOf(readFileSync(path, 'utf8'))
            .filter(
              (specifier) =>
                specifier.startsWith('@civ-clone/') && !isOurs(specifier)
            )
            .map((specifier) => specifier.split('/').slice(0, 2).join('/'))
        )
      )
    )
  )
    .filter((dependency) => !(dependency in rootDependencies))
    .sort(),
  []
);

// What a package imports from outside the frontend, engine or npm, by package name.
const outsidePackagesOf = (name: string): string[] =>
  Array.from(
    new Set(
      sourcesUnder(join(packagesRoot, name)).flatMap((path) =>
        specifiersOf(readFileSync(path, 'utf8'))
          .filter(
            (specifier) => !specifier.startsWith('.') && !isOurs(specifier)
          )
          .map((specifier) =>
            specifier
              .split('/')
              .slice(0, specifier.startsWith('@') ? 2 : 1)
              .join('/')
          )
      )
    )
  ).sort();

// Each package says what it needs from outside (#862): every engine and npm package its files import is one of its
//  peerDependencies, at the range the root package.json installs, and it names no other. The root's install is the one
//  they get: `autoInstallPeers: false` (pnpm-workspace.yaml) keeps a second copy out of packages/*/node_modules, where
//  it would hide what `civ sync` links into the root's.
// A package the root takes from GitHub (`github:civ-clone/<name>`) has no range to repeat, and pnpm refuses anything
//  else as a peer's value (`ERR_PNPM_INVALID_PEER_DEPENDENCY_SPECIFICATION`, at the first install that has to resolve
//  something), so its peer is `*`: whichever one the root installs.
const peerRange = (dependency: string): string | undefined => {
  const installed = rootDependencies[dependency];

  return installed !== undefined && /^[a-z+]+:/.test(installed)
    ? '*'
    : installed;
};

expect(
  'every package’s peerDependencies are what it imports from outside, at the root’s ranges',
  names.flatMap((name) => {
    const imported = outsidePackagesOf(name),
      declared = manifests[name].peerDependencies ?? {};

    return [
      ...imported
        .filter((dependency) => !(dependency in declared))
        .map((dependency) => `${name}: imports ${dependency}, not a peer`),
      ...Object.keys(declared)
        .filter((dependency) => !imported.includes(dependency))
        .map(
          (dependency) => `${name}: ${dependency} is a peer it never imports`
        ),
      ...Object.entries(declared)
        .filter(([dependency, range]) => peerRange(dependency) !== range)
        .map(
          ([dependency, range]) =>
            `${name}: ${dependency}@${range}, the root has ${
              rootDependencies[dependency]
            } (so ${peerRange(dependency)} here)`
        ),
    ];
  }),
  []
);

// And what it offers (#862): its `exports` are the modules other packages and civ.one's own code import from it, each
//  one there, and no other. The builds find the packages by path (below), so nothing else holds a package to them: a
//  module newly imported from another package is added here on purpose. The suites may reach into any package.
// The generated plugin lists (`src/js/plugins.ts` and `src/js/pluginSets.ts`, git-ignored) are left out, whether or not
//  they have been written yet: what they import from the frontend is each plugin set's worker rules, which
//  `package.json`'s `civ-clone.sets` names (#668).
const generated = ['src/js/plugins.ts', 'src/js/pluginSets.ts'],
  rulesPackages = Object.values(
    (
      rootManifest as Manifest & {
        'civ-clone'?: { sets?: { [id: string]: { rules?: string } } };
      }
    )['civ-clone']?.sets ?? {}
  ).map(({ rules }) => rules),
  importedFrom = (name: string): string[] =>
    Array.from(
      new Set([
        ...(rulesPackages.includes(`${scope}${name}`) ? ['.'] : []),
        ...[
          ...names
            .filter((other) => other !== name)
            .flatMap((other) => sourcesUnder(join(packagesRoot, other))),
          ...sourcesUnder(join(root, 'src')).filter(
            (path) => !generated.some((file) => path === join(root, file))
          ),
          // The test UI package (#1823), which uses what a plugin from outside builds on: the published surface.
          ...sourcesUnder(join(root, 'tests/engine/fixtures/uiPackage')),
        ].flatMap((path) =>
          specifiersOf(readFileSync(path, 'utf8'))
            .filter(
              (specifier) =>
                specifier === `${scope}${name}` ||
                specifier.startsWith(`${scope}${name}/`)
            )
            .map((specifier) =>
              specifier === `${scope}${name}`
                ? '.'
                : `./${specifier.slice(scope.length + name.length + 1)}`
            )
        ),
      ])
    ).sort();

// The file a subpath names, as the builds' `paths` find it: `x.ts`, then `x.d.ts`, then `x/index.ts`.
const resolvedIn = (name: string, subpath: string): string | null =>
  ['.ts', '.d.ts', '/index.ts']
    .map((extension) =>
      subpath === '.'
        ? `./index${extension === '/index.ts' ? '.ts' : extension}`
        : `${subpath}${extension}`
    )
    .find((candidate) => existsSync(join(packagesRoot, name, candidate))) ??
  null;

expect(
  'every package’s exports are what is imported from it, each to the file it names',
  names.flatMap((name) => {
    const imported = importedFrom(name),
      exported = manifests[name].exports ?? {};

    return [
      ...imported
        .filter((subpath) => !(subpath in exported))
        .map((subpath) => `${name}: ${subpath} is imported, not exported`),
      ...Object.keys(exported)
        .filter((subpath) => !imported.includes(subpath))
        .map((subpath) => `${name}: ${subpath} is exported, never imported`),
      ...Object.entries(exported)
        .filter(([subpath, target]) => resolvedIn(name, subpath) !== target)
        .map(
          ([subpath, target]) =>
            `${name}: ${subpath} is ${target}, not ${resolvedIn(name, subpath)}`
        ),
    ];
  }),
  []
);

const edges = names.flatMap((name) =>
  sourcesUnder(join(packagesRoot, name)).flatMap((path) =>
    importsOf(path).map((target) => ({
      from: name,
      path,
      target,
      to: packageOf(target),
    }))
  )
);

expect(
  'the scan finds the imports, by path and by name',
  [
    edges.length > 1000,
    edges.some(
      ({ path, target }) =>
        relative(packagesRoot, path) === 'city/components/City.ts' &&
        relative(packagesRoot, target) === 'client/lib/showUnit.ts'
    ),
    edges.some(({ from, to }) => from === 'menus' && to === 'client'),
  ],
  [true, true, true]
);

// What the packages still reach outside themselves for, by path (#825): the list only shrinks: the generated list of
//  translations. The build's version and its files' URLs are the entry's to tell them (#866).
const reachesOut: { [path: string]: string[] } = {
  'src/js/translations.ts': ['game'],
};

const reaching = edges.filter(
    ({ from, target }) =>
      packageOf(target) === null &&
      target.startsWith(root + '/') &&
      !target.includes('/node_modules/') &&
      !target.startsWith(join(packagesRoot, from) + '/')
  ),
  reachedFor = (path: string): string | null =>
    Object.keys(reachesOut).find((allowed) =>
      allowed.endsWith('/') ? path.startsWith(allowed) : path === allowed
    ) ?? null;

expect(
  'no file reaches out of its package by a relative path, but for what is still to be made a package',
  reaching
    .filter(({ from, target }) => {
      const allowed = reachedFor(relative(root, target));

      return allowed === null || !reachesOut[allowed].includes(from);
    })
    .map(
      ({ path, target }) =>
        `${relative(root, path)} -> ${relative(root, target)}`
    ),
  []
);
expect(
  'and everything on that list is still reached, by each package it names',
  Object.entries(reachesOut).flatMap(([allowed, from]) =>
    from
      .filter(
        (name) =>
          !reaching.some(
            (edge) =>
              edge.from === name &&
              reachedFor(relative(root, edge.target)) === allowed
          )
      )
      .map((name) => `${name} -> ${allowed}`)
  ),
  []
);

expect(
  'a file reaches another package by its name, never by a path',
  edges
    .filter(
      ({ from, path, target, to }) =>
        to !== null &&
        to !== from &&
        specifiersOf(readFileSync(path, 'utf8')).some(
          (spec) =>
            spec.startsWith('.') &&
            join(path, '..', spec).startsWith(join(packagesRoot, to) + '/')
        )
    )
    .map(
      ({ path, target }) =>
        `${relative(root, path)} -> ${relative(root, target)}`
    ),
  []
);

expect(
  'every package it uses is one it depends on',
  [
    ...new Set(
      edges
        .filter(
          ({ from, to }) =>
            to !== null && to !== from && !dependsOn(from).includes(to)
        )
        .map(({ from, to }) => `${from} -> ${to}`)
    ),
  ].sort(),
  []
);

expect(
  'no package names itself: inside one, its files use relative paths',
  edges
    .filter(
      ({ from, path, to }) =>
        to === from &&
        specifiersOf(readFileSync(path, 'utf8')).some(
          (spec) =>
            spec === `${scope}${from}` || spec.startsWith(`${scope}${from}/`)
        )
    )
    .map(({ path }) => relative(root, path))
    .filter((path, index, all) => all.indexOf(path) === index),
  []
);

expect(
  'every package it depends on is one it uses',
  names.flatMap((name) =>
    dependsOn(name)
      .filter(
        (dependency) =>
          !edges.some(({ from, to }) => from === name && to === dependency)
      )
      .map((dependency) => `${name} -> ${dependency}`)
  ),
  []
);

const cycles: string[] = [],
  visit = (name: string, trail: string[]) => {
    if (trail.includes(name)) {
      cycles.push([...trail.slice(trail.indexOf(name)), name].join(' -> '));

      return;
    }

    dependsOn(name).forEach((dependency) =>
      visit(dependency, [...trail, name])
    );
  };

names.forEach((name) => visit(name, []));

expect(
  'no two packages depend on each other, however far round',
  [...new Set(cycles)].sort(),
  []
);

expect(
  'nothing depends on an interface, and no interface on the game that puts them together',
  names.flatMap((name) =>
    dependsOn(name)
      .filter(
        (dependency) =>
          isInterface(dependency) ||
          (isInterface(name) && dependency === 'game')
      )
      .map((dependency) => `${name} -> ${dependency}`)
  ),
  []
);

const outside = [
  ...sourcesUnder(join(root, 'src')),
  ...sourcesUnder(join(root, 'tests')),
].filter((path) => path !== join(root, 'tests/ui/packages.ts'));

// The worker (`worker-client`, which `backend.ts` starts) and the page share only the protocol, what one sends the
//  other (#825), over `@civ-clone/worker-transport`. The worker never runs the page's code, nor the page the
//  worker's.
const backend = join(root, 'src/js/backend.ts'),
  // civ.one's choice of rules, which the entry hands the worker client: its plugin sets (#668, `src/js/pluginSets`
  //  until `buildPluginList.js` has written it, as it's git-ignored). Never `src/js/plugins`, which would run every
  //  plugin in the default set whichever set a game is played with.
  backendMayUse = [
    'worker-client',
    'protocol',
    'src/js/pluginSets.ts',
    'src/js/pluginSets',
  ];

expect(
  'the worker client depends on the protocol, and on nothing of the page',
  [
    dependsOn('worker-client').includes('protocol'),
    dependsOn('worker-client').filter((name) => name !== 'protocol'),
  ],
  [true, []]
);
expect(
  'and no package depends on the worker client but a rule set’s worker rules (`rules-*`, #865)',
  names
    .filter((name) => !name.startsWith('rules-'))
    .filter((name) => dependsOn(name).includes('worker-client')),
  []
);
expect(
  'which depend on nothing else but the protocol, and only the plugin list imports them',
  [
    names
      .filter((name) => name.startsWith('rules-'))
      .flatMap((name) => dependsOn(name))
      .filter((name) => !['worker-client', 'protocol'].includes(name)),
    outside
      .filter((path) =>
        importsOf(path).some((target) =>
          (packageOf(target) ?? '').startsWith('rules-')
        )
      )
      .map((path) => relative(root, path))
      // The engine suites play Civ1, as civ.one does.
      .filter((path) => !path.startsWith('tests/engine/'))
      .filter((path) => !generated.includes(path)),
  ],
  [[], []]
);
expect(
  'the worker client imports none of Civ1’s packages: it asks its rule set’s worker rules (#865)',
  sourcesUnder(join(packagesRoot, 'worker-client'))
    .filter((path) =>
      specifiersOf(readFileSync(path, 'utf8')).some((specifier) =>
        specifier.startsWith('@civ-clone/civ1-')
      )
    )
    .map((path) => relative(root, path)),
  []
);
// The art packs are their packages (#97): what draws and what imports, the asset store and the menus, ask the packs
//  registered (`registerTileset`, `registerPackImport`) and import none of them, nor any game's extractor.
expect(
  'the assets and the menus import no art pack, and no extractor: each pack’s package brings its own (#97)',
  ['assets', 'menus'].flatMap((name) =>
    sourcesUnder(join(packagesRoot, name))
      .filter((path) =>
        specifiersOf(readFileSync(path, 'utf8')).some(
          (specifier) =>
            specifier.startsWith(`${scope}tileset-`) ||
            /^@civ-clone\/civ\d+-asset-extractor(\/|$)/.test(specifier) ||
            /\/civ\d+(Import|\.json)$/.test(specifier)
        )
      )
      .map((path) => relative(root, path))
  ),
  []
);
expect(
  'the worker starts from `backend.ts`, which uses only the worker client, the protocol and civ.one’s plugin sets',
  [
    importsOf(backend).some((target) => packageOf(target) === 'worker-client'),
    importsOf(backend)
      .map((target) => packageOf(target) ?? relative(root, target))
      .filter((to) => !backendMayUse.includes(to))
      .filter((to) => !to.startsWith('node_modules/')),
  ],
  [true, []]
);
// But for a server (#165), which is no page: a game's process, which is its `backend.ts`, and the room that talks to it.
expect(
  'and nothing else in civ.one’s own code imports the worker client',
  sourcesUnder(join(root, 'src'))
    .filter(
      (path) =>
        ![
          backend,
          join(root, 'src/js/server/game.ts'),
          join(root, 'src/js/server/Room.ts'),
          join(root, 'src/js/server/askGame.ts'),
        ].includes(path)
    )
    .filter((path) =>
      importsOf(path).some((target) => packageOf(target) === 'worker-client')
    )
    .map((path) => relative(root, path)),
  []
);
expect(
  'and the protocol depends on no other package',
  dependsOn('protocol'),
  []
);

expect(
  'in civ.one’s own code, only its list of interfaces imports one (a suite may test an interface’s pieces)',
  outside
    .filter((path) => path.startsWith(join(root, 'src') + '/'))
    .filter((path) =>
      importsOf(path).some((target) => {
        const to = packageOf(target);

        return to !== null && isInterface(to);
      })
    )
    .map((path) => relative(root, path)),
  ['src/js/interfaces.ts']
);

expect(
  'and that list imports nothing else',
  importsOf(join(root, 'src/js/interfaces.ts'))
    .map((target) => packageOf(target))
    .filter((to) => to === null || !isInterface(to)),
  []
);

// What only one interface uses is that interface's own (#825): a window or a map layer that civ.one's shared code never
//  reaches, and the other interfaces don't either, belongs in the interface's package. The building blocks (`client`,
//  `assets`, `widgets`) stay shared however many use them, as any interface can build on them. A piece a second
//  interface wants moves back to a shared package.
const reachedFrom = (starts: string[], enter: (path: string) => boolean) => {
    const seen = new Set<string>(),
      stack = [...starts];

    while (stack.length > 0) {
      const path = stack.pop()!;

      if (seen.has(path) || !enter(path) || !existsSync(path)) {
        continue;
      }

      seen.add(path);
      stack.push(...importsOf(path).filter((target) => target.endsWith('.ts')));
    }

    return seen;
  },
  interfaces = names.filter(isInterface),
  // Everything civ.one's own entries reach, but through an interface: the page's, the worker's and their generated lists.
  sharedReach = reachedFrom(
    sourcesUnder(join(root, 'src/js')).filter(
      (path) => path !== join(root, 'src/js/interfaces.ts')
    ),
    (path) => {
      const name = packageOf(path);

      return name === null || !isInterface(name);
    }
  ),
  interfaceReach = Object.fromEntries(
    interfaces.map((name) => [
      name,
      reachedFrom([join(packagesRoot, name, 'index.ts')], () => true),
    ])
  );

expect(
  'the scan reaches the shared code and each interface',
  [
    sharedReach.size > 100,
    ...interfaces.map((name) => interfaceReach[name].size > 10),
  ],
  [true, ...interfaces.map(() => true)]
);
expect(
  'a window or map piece only one interface uses is in that interface’s package',
  [
    'city',
    'hud',
    'menus',
    'reports',
    'map',
    'map-square',
    'map-isometric',
    'map-hex',
  ].flatMap((name) =>
    sourcesUnder(join(packagesRoot, name))
      .filter((path) => !sharedReach.has(path))
      .filter(
        (path) =>
          interfaces.filter((name) => interfaceReach[name].has(path)).length ===
          1
      )
      .map((path) => relative(root, path))
  ),
  []
);

// Each package brings its own text (`translations/en.ts`, and `en-GB.ts` where British English differs), which the
//  page loads with the rest (`buildTranslationList.js`), and which suites load through `tests/ui/lib/strings*.ts`.
const stringsListed = (helper: string) =>
  specifiersOf(readFileSync(join(root, helper), 'utf8')).sort();

expect(
  'the suites’ strings helpers load every package’s text, and nothing else',
  [
    stringsListed('tests/ui/lib/strings.ts'),
    stringsListed('tests/ui/lib/strings-en-GB.ts'),
  ],
  ['en', 'en-GB'].map((language) =>
    names
      .filter((name) =>
        existsSync(join(packagesRoot, name, 'translations', `${language}.ts`))
      )
      .map((name) => `${scope}${name}/translations/${language}`)
      .sort()
  )
);
expect(
  'and a package’s en-GB has an en beside it',
  names.filter(
    (name) =>
      existsSync(join(packagesRoot, name, 'translations', 'en-GB.ts')) &&
      !existsSync(join(packagesRoot, name, 'translations', 'en.ts'))
  ),
  []
);

// A string that names another (`$t(Key)`) can only count on one its own package brings, or one a package it depends on
//  does: a package swapped out takes its strings with it.
const dependsOnAll = (name: string): Set<string> => {
    const all = new Set<string>([name]),
      stack = [name];

    while (stack.length > 0) {
      dependsOn(stack.pop()!).forEach((dependency) => {
        if (!all.has(dependency)) {
          all.add(dependency);
          stack.push(dependency);
        }
      });
    }

    return all;
  },
  stringFiles = names.flatMap((name) =>
    ['en', 'en-GB']
      .map((language) =>
        join(packagesRoot, name, 'translations', `${language}.ts`)
      )
      .filter((path) => existsSync(path))
      .map((path) => ({ name, text: readFileSync(path, 'utf8') }))
  ),
  stringOwner = new Map<string, string>();

stringFiles.forEach(({ name, text }) =>
  [...text.matchAll(/^ {2}'?([A-Za-z0-9_.-]+)'?:/gm)].forEach(([, key]) =>
    stringOwner.set(key, name)
  )
);

// The keys a nested `$t(…)` names: itself, its plural and context forms (`_one`, `_other`, …), or for an interpolated
//  one (`TradeRoute.goods.{{goods}}`) every key with its literal prefix.
//  The words for what a game's own rules bring (`page-civ3`) are named by such a prefix alone, as an add-on's are, and
//  only where that game is played, so they're left out of those.
const isOneGames = (key: string): boolean =>
    stringOwner.get(key)!.startsWith('page-'),
  namedBy = (reference: string): string[] => {
    const at = reference.indexOf('{{'),
      prefix = at === -1 ? null : reference.slice(0, at);

    return [...stringOwner.keys()].filter((key) =>
      prefix === null
        ? key === reference || key.startsWith(`${reference}_`)
        : prefix !== '' && key.startsWith(prefix) && !isOneGames(key)
    );
  },
  nested = stringFiles.flatMap(({ name, text }) =>
    [...text.matchAll(/\$t\(([^,)]+)[,)]/g)]
      .flatMap(([, reference]) => namedBy(reference.trim()))
      .map((key) => ({ name, key, owner: stringOwner.get(key)! }))
  );

expect(
  'a string names only strings its own package or one it depends on brings',
  [
    stringOwner.size > 900 && nested.length > 50,
    nested
      .filter(({ name, owner }) => !dependsOnAll(name).has(owner))
      .map(({ name, key, owner }) => `${name}: ${key} (in ${owner})`),
  ],
  [true, []]
);

// What the packages that draw nothing say, a new interface says too, without the packages that draw (#2248): so every
//  key they name, whole (`'Generic.yes'`) or in part (`Diplomat.incite.${treaty}`), comes with them.
const keysNamedIn = (source: string): string[] => {
    const found: string[] = [],
      visit = (node: ts.Node): void => {
        if (ts.isStringLiteralLike(node) && node.text.includes('.')) {
          found.push(...namedBy(node.text));
        } else if (
          ts.isTemplateExpression(node) &&
          /^[A-Z][\w-]*\./.test(node.head.text)
        ) {
          const matching = new RegExp(
            `^${[
              node.head.text,
              ...node.templateSpans.map(({ literal }) => literal.text),
            ]
              .map((part) => part.replace(/[^\w-]/g, '\\$&'))
              .join('[\\w.-]+')}(_\\w+)?$`
          );

          found.push(
            ...[...stringOwner.keys()].filter(
              (key) => matching.test(key) && !isOneGames(key)
            )
          );
        }

        ts.forEachChild(node, visit);
      };

    visit(
      ts.createSourceFile('source.ts', source, ts.ScriptTarget.Latest, true)
    );

    return found;
  },
  silent = ['client', 'platform', 'protocol'],
  namedBySilent = silent.flatMap((name) =>
    sourcesUnder(join(packagesRoot, name))
      .filter((path) => !path.includes('/translations/'))
      .flatMap((path) =>
        keysNamedIn(readFileSync(path, 'utf8')).map((key) => ({ name, key }))
      )
  );

expect(
  'a package that draws nothing names only strings that it, or one it depends on, brings',
  [
    new Set(namedBySilent.map(({ key }) => key)).size > 250,
    [
      ...new Set(
        namedBySilent
          .filter(
            ({ name, key }) => !dependsOnAll(name).has(stringOwner.get(key)!)
          )
          .map(
            ({ name, key }) => `${name}: ${key} (in ${stringOwner.get(key)})`
          )
      ),
    ],
  ],
  [true, []]
);

expect(
  'the check finds a key named whole, with its plural forms, and in part',
  keysNamedIn(
    "t('Generic.yes'); t(`GameOver.${how}.title`); t('Progress.turns', { count });"
  ).sort(),
  [
    'GameOver.conquest.title',
    'GameOver.date.title',
    'GameOver.destroyed.title',
    'GameOver.ended.title',
    'GameOver.retired.title',
    'GameOver.spaceship.title',
    'Generic.yes',
    'Progress.turns_one',
    'Progress.turns_other',
    'Progress.turns_zero',
  ]
);

// Each package brings its own styles too (`styles/_*.scss`), which civ.one's stylesheet, `src/css/app.scss`, puts
//  together in cascade order: every partial a package has is in it, once.
const imported = [
    ...readFileSync(join(root, 'src/css/app.scss'), 'utf8').matchAll(
      /^@import '\.\.\/\.\.\/packages\/([^/]+)\/styles\/([^']+)';$/gm
    ),
  ].map(([, name, partial]) => `${name}/${partial}`),
  partials = names.flatMap((name) =>
    existsSync(join(packagesRoot, name, 'styles'))
      ? readdirSync(join(packagesRoot, name, 'styles'))
          .filter((file) => /^_.+\.scss$/.test(file))
          .map((file) => `${name}/${file.slice(1, -5)}`)
      : []
  );

const definesMixins = (partial: string): boolean => {
    const [name, file] = partial.split('/');

    return /^@mixin /m.test(
      readFileSync(join(packagesRoot, name, 'styles', `_${file}.scss`), 'utf8')
    );
  },
  usedByPartials = new Set([
    ...partials.flatMap((partial) => {
      const [name, file] = partial.split('/');

      return [
        ...readFileSync(
          join(packagesRoot, name, 'styles', `_${file}.scss`),
          'utf8'
        ).matchAll(/^@use '(?:\.\.\/\.\.\/([^/]+)\/styles\/)?([^'/]+)'/gm),
      ].map(([, other, used]) => `${other ?? name}/${used}`);
    }),
    // The stylesheet's own: the themes' tokens, which the interfaces that bring them keep (#861).
    ...[
      ...readFileSync(join(root, 'src/css/app.scss'), 'utf8').matchAll(
        /^@use '\.\.\/\.\.\/packages\/([^/]+)\/styles\/([^']+)';$/gm
      ),
    ].map(([, name, used]) => `${name}/${used}`),
  ]);

expect(
  'civ.one’s stylesheet imports every package’s partials, each once, and no other',
  [
    imported.length > 40,
    // A partial of mixins that others `@use`, or the stylesheet does, is in through them.
    partials.filter(
      (partial) =>
        !imported.includes(partial) &&
        !(usedByPartials.has(partial) && definesMixins(partial))
    ),
    imported.filter(
      (partial, index) =>
        !partials.includes(partial) || imported.indexOf(partial) !== index
    ),
  ],
  [true, [], []]
);

// esbuild used to compile each file with the nearest tsconfig.json, and none at all for a file it reached through
//  node_modules, which is where the workspace links the packages. Every build is now given the root tsconfig.json by
//  name, for every file (`tools/lib/engineSources.js`), but `tsc` and an editor still read the nearest. So each
//  tsconfig.json a build or a suite starts from maps the packages to their folders, and the packages' own extends the
//  one they were built with under src/js, which lowers their class fields as before.
const tsconfig = (path: string) =>
  JSON.parse(readFileSync(join(root, path), 'utf8')) as {
    extends?: string;
    compilerOptions?: { baseUrl?: string; paths?: { [key: string]: string[] } };
  };

expect(
  'every tsconfig.json a build or a suite starts from finds the packages by path, not through node_modules',
  ['tsconfig.json', 'src/js/tsconfig.json', 'packages/tsconfig.json'].map(
    (path) => {
      const { compilerOptions: { baseUrl = '.', paths = {} } = {} } =
        tsconfig(path);

      return [
        path,
        (paths['@civ-clone/ui-*'] ?? []).map((target) =>
          relative(root, join(root, path, '..', baseUrl, target))
        ),
      ];
    }
  ),
  [
    ['tsconfig.json', ['packages/*']],
    ['src/js/tsconfig.json', ['packages/*']],
    ['packages/tsconfig.json', ['packages/*']],
  ]
);
expect(
  'and the packages are compiled as src/js is',
  tsconfig('packages/tsconfig.json').extends,
  '../src/js/tsconfig.json'
);

expect(
  'and no tsconfig.json nearer a suite or a package file takes its place',
  [
    'tests/tsconfig.json',
    'tests/ui/tsconfig.json',
    'tests/engine/tsconfig.json',
    ...names.map((name) => `packages/${name}/tsconfig.json`),
  ].filter((path) => existsSync(join(root, path))),
  []
);

expect(
  'the frontend is all in packages',
  existsSync(join(root, 'src/js/UI')),
  false
);

// A package's JavaScript, for a UI package from outside that ships no TypeScript.
const scriptsUnder = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);

    if (name === 'node_modules') {
      return [];
    }

    return statSync(path).isDirectory()
      ? scriptsUnder(path)
      : /\.[cm]?js$/.test(path)
      ? [path]
      : [];
  });

// A UI package from outside this repository (#1823), and the test one beside the suites: it reaches the frontend only
//  through what a package here exports, its published surface, and only as a peer, so that the page has one copy of
//  each module (a second registry would be one the page never reads). Installed ones are found as the build finds them.
const { uiPackagesIn } = require('../../tools/lib/uiPackages'),
  outsideUiPackages: string[] = [
    join(root, 'tests/engine/fixtures/uiPackage'),
    ...(existsSync(join(root, 'node_modules/@civ-clone'))
      ? readdirSync(join(root, 'node_modules/@civ-clone'))
          .map((name) => join(root, 'node_modules/@civ-clone', name))
          // Not this repository's own packages, which are linked in from packages/.
          .filter(
            (directory) =>
              !realpathSync(directory).startsWith(join(root, 'packages') + '/')
          )
      : []),
  ].filter(
    (directory) => uiPackagesIn([directory], () => true).packages.length > 0
  );

expect(
  'the test UI package outside packages/ is found',
  outsideUiPackages.includes(join(root, 'tests/engine/fixtures/uiPackage')),
  true
);

expect(
  'a UI package from outside imports only what a package here exports, each one it names as a peer, never a dependency',
  outsideUiPackages.flatMap((directory) => {
    const manifest = JSON.parse(
        readFileSync(join(directory, 'package.json'), 'utf8')
      ) as Manifest & { peerDependencies?: { [name: string]: string } },
      label = manifest.name;

    return [...sourcesUnder(directory), ...scriptsUnder(directory)].flatMap(
      (path) =>
        specifiersOf(readFileSync(path, 'utf8'))
          .filter((spec) => spec.startsWith(scope))
          .flatMap((spec) => {
            const [, name, ...rest] = spec.split('/'),
              folder = name!.slice('ui-'.length),
              dependency = `@civ-clone/${name}`,
              subpath = rest.length === 0 ? '.' : `./${rest.join('/')}`,
              exported = Object.keys(manifests[folder]?.exports ?? {}),
              problems: string[] = [];

            if (!names.includes(folder) || !exported.includes(subpath)) {
              problems.push(
                `${label} imports ${spec}, which no package here exports`
              );
            }

            if (!(dependency in (manifest.peerDependencies ?? {}))) {
              problems.push(
                `${label} imports ${dependency} without a peer on it`
              );
            }

            if (dependency in (manifest.dependencies ?? {})) {
              problems.push(
                `${label} depends on ${dependency}: a copy of its own, which the page never reads`
              );
            }

            return problems;
          })
    );
  }),
  []
);

// Two copies of an engine package are two sets of classes, so one copy's rules never answer for the other's.
const lockfile = readFileSync(join(root, 'pnpm-lock.yaml'), 'utf8'),
  installed = [
    ...lockfile
      .slice(lockfile.indexOf('\npackages:'), lockfile.indexOf('\nsnapshots:'))
      .matchAll(/^  '(@civ-clone\/[^@']+)@/gm),
  ].map(([, name]) => name!);

expect(
  'one copy of each engine package is installed',
  [
    installed.length > 0,
    installed.filter((name, i) => installed.indexOf(name) !== i),
  ],
  [true, []]
);

// Several packages in one repository are one archive, and which folder of it each is has to be said, or an empty store
//  unpacks the whole repository as every one of them: pnpm leaves it out when it writes them, and nobody whose store
//  has the right ones already sees it.
const fromFolders = [
  ...lockfile.matchAll(
    /^ {2}'(@[^@]+)@[^\n]*#path:([^'(]+)':\n {4}resolution: \{([^\n]*)\}$/gm
  ),
];

expect(
  'the lockfile says which folder of its repository each package that is one of several is',
  [
    fromFolders.length > 0,
    fromFolders
      .filter(([, , path, says]) => !says.includes(`path: ${path},`))
      .map(([, name]) => name),
  ],
  [true, []]
);

if (failures.length > 0) {
  console.error(
    `FAIL packages (${failures.length} of ${checks})\n\n${failures.join(
      '\n\n'
    )}`
  );
  process.exit(1);
}

console.log(`PASS packages (${checks} checks)`);
