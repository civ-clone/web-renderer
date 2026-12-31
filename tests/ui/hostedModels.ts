// A set of models that ships with civ.one (docs/3d-renderer.md §10, `tools/lib/hostedSets.js`): its models copied
//  beside the page under names with its manifest's hash in them, each as the manifest's SHA-256 says it is, and its
//  manifest naming them so, which the 3D map reads and loads as it does any set's; the set's files from before removed,
//  and nothing else; a model missing, not beside its manifest, or not the file it says, failing the build. The sets the
//  renderer declares, 0 A.D.'s ancient units and the two sets of realistic ones, are built as the suite's runner builds
//  them, and the page asks for them on the 3D map, unless it asked for another. The deploy keeps the last build's sets
//  for one more deploy, models and all (`setsAskedFor`).

import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import {
  CLIP_ROLES,
  ClipRole,
  RiggedModel,
  readModelManifest,
  drawnByTwo,
} from '@civ-clone/ui-map-3d/models/modelSet';
import { clipsOf, selfContained } from '@civ-clone/ui-map-3d/models/loadModels';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { unitTable } from '@civ-clone/ui-models-builtin/units';
import hostedModelSets, {
  ancientUnits,
  creditedUnits,
  realisticUnits,
} from '@civ-clone/ui-models-hosted';

const { buildHostedModels, buildModelSet, declaredModelSets, setsAskedFor } =
  require('../../tools/lib/hostedSets') as {
    buildHostedModels: (root: string) => object;
    buildModelSet: (
      manifest: string,
      output: string
    ) => { manifest: string; name: string; licence: object; credits: object[] };
    declaredModelSets: (
      root?: string
    ) => { directory: string; manifest: string }[];
    setsAskedFor: (site: string, warn?: (warning: string) => void) => string[];
  };

const failures: string[] = [];
let checks = 0,
  finished = false;

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL hostedModels: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

// The renderer's root: the suite runs there, bundled elsewhere.
const root = process.cwd();

const sha256 = (bytes: Buffer | string): string =>
    createHash('sha256').update(bytes).digest('hex'),
  shipped = require.resolve('@civ-clone/models-0ad/manifest.json', {
    paths: [root],
  }),
  shippedText = readFileSync(shipped),
  source = JSON.parse(shippedText.toString()) as {
    id: string;
    models: { [name: string]: { file: string; sha256: string } };
    names: {
      unit: { [type: string]: string };
      building?: { [building: string]: string };
    };
  },
  hash = sha256(shippedText).slice(0, 12),
  output = mkdtempSync(join(tmpdir(), 'hosted-models-'));

// Beside it, the realistic units: those made for civ.one (CC0), then those adapted from their authors' (CC BY).
const realistic = (
  ['models-realistic-cc0', 'models-realistic-by'] as const
).map((name) => {
  const path = require.resolve(`@civ-clone/${name}/manifest.json`, {
      paths: [root],
    }),
    text = readFileSync(path);

  return {
    name,
    path,
    text,
    source: JSON.parse(text.toString()) as typeof source & {
      credits: object[];
    },
  };
});

// The renderer's own sets, declared by the package that ships them, 0 A.D.'s first.
expect(
  'the renderer declares 0 A.D.’s ancient units, then the realistic units made for civ.one, then those adapted from their authors’, from the package that ships them',
  declaredModelSets(root).map(({ directory, manifest }) => [
    directory.split(/[\\/]/).slice(-2).join('/'),
    manifest === shipped
      ? 'ancient'
      : realistic.find(({ path }) => path === manifest)?.name ?? manifest,
  ]),
  [
    ['packages/models-hosted', 'ancient'],
    ['packages/models-hosted', 'models-realistic-cc0'],
    ['packages/models-hosted', 'models-realistic-by'],
  ]
);

// Beside it, from before: the set's own, built from another manifest, and files that are no one's to remove.
writeFileSync(join(output, `${source.id}.000000000000.json`), '{}');
writeFileSync(join(output, `${source.id}.000000000000.hoplite.glb`), '');
writeFileSync(join(output, `${source.id}-other.000000000000.json`), '{}');
writeFileSync(join(output, 'civ1-pixelart.000000000000.png'), '');
writeFileSync(join(output, `${source.id}.notes.txt`), '');

const built = buildModelSet(shipped, output),
  base = `${source.id}.${hash}`,
  manifest = JSON.parse(
    readFileSync(join(output, `${base}.json`), 'utf8')
  ) as typeof source,
  read = readModelManifest(manifest);

expect(
  'built: its manifest under its id and its hash, naming each model as it’s copied beside it, and read as a set of models',
  [
    built.manifest,
    built.name,
    Object.entries(manifest.models).map(([name, { file }]) => [name, file]),
    typeof read === 'string' ? read : 'read',
    manifest.names,
  ],
  [
    `dist/sets/${base}.json`,
    '0 A.D.: ancient units, plants, Wonders and buildings',
    Object.keys(source.models).map((name) => [name, `${base}.${name}.glb`]),
    'read',
    source.names,
  ]
);

// The Three Kingdoms scenario's units and buildings are drawn from this set, so a repin that dropped one would leave
//  it on its built-in look without another check noticing (#2476).
const names = manifest.names as {
  unit?: Record<string, string>;
  building?: Record<string, string>;
};

expect(
  "it draws the Three Kingdoms' five units and two buildings",
  [
    ...['Migrants', 'Halberdier', 'Crossbowman', 'Lancer', 'TowerShip'].map(
      (unit) => [unit, names.unit?.[unit] ?? null]
    ),
    ...['BeaconTower', 'AncestralShrine'].map((building) => [
      building,
      names.building?.[building] ?? null,
    ]),
  ],
  [
    ['Migrants', 'migrants'],
    ['Halberdier', 'halberdier'],
    ['Crossbowman', 'crossbowman'],
    ['Lancer', 'lancer'],
    ['TowerShip', 'tower-ship'],
    ['BeaconTower', 'beacon-tower'],
    ['AncestralShrine', 'ancestral-shrine'],
  ]
);

const conquest = [
  ['Huscarl', 'huscarl'],
  ['Fyrdman', 'fyrdman'],
  ['NormanKnight', 'norman-knight'],
  ['NormanFoot', 'norman-foot'],
  ['NormanArcher', 'norman-archer'],
  ['NormanShip', 'norman-ship'],
  ['NorseWarrior', 'norse-warrior'],
  ['BridgeAxeman', 'bridge-axeman'],
  ['KingHarold', 'king-harold'],
  ['DukeWilliam', 'duke-william'],
  ['KingHardrada', 'king-hardrada'],
  ['EarlTostig', 'earl-tostig'],
  ['EarlEdwin', 'earl-edwin'],
  ['EarlMorcar', 'earl-morcar'],
];

expect(
  "and all fourteen of the Norman Conquest's units",
  conquest.map(([unit]) => [unit, names.unit?.[unit!] ?? null]),
  conquest
);

expect(
  'each model copied as it is, as its SHA-256 says, a glTF binary whole in itself',
  Object.entries(source.models).map(([name, model]) => {
    const copied = readFileSync(join(output, `${base}.${name}.glb`));

    return [
      name,
      sha256(copied) === model.sha256,
      copied.equals(readFileSync(join(dirname(shipped), model.file))),
      selfContained(
        copied.buffer.slice(
          copied.byteOffset,
          copied.byteOffset + copied.byteLength
        ) as ArrayBuffer
      ),
    ];
  }),
  Object.keys(source.models).map((name) => [name, true, true, true])
);

expect(
  'the set’s files from before removed, and nothing else',
  readdirSync(output)
    .filter((file) => !file.startsWith(`${base}.`))
    .sort(),
  [
    `${source.id}-other.000000000000.json`,
    `${source.id}.notes.txt`,
    'civ1-pixelart.000000000000.png',
  ]
);

// Built again from the same manifest: the same names, nothing removed.
const again = buildModelSet(shipped, output);

expect(
  'built again, it’s where it was',
  [
    again.manifest === built.manifest,
    readdirSync(output).filter((file) => file.startsWith(`${base}.`)).length,
  ],
  [true, Object.keys(source.models).length + 1]
);

// A set whose models aren't as its manifest says: the build fails, saying why.
{
  const set = mkdtempSync(join(tmpdir(), 'hosted-models-bad-')),
    model = Buffer.from('glTF model'),
    failure = (change: (json: any) => void): string => {
      const json: any = {
        id: 'test-set',
        name: 'A test set',
        models: {
          soldier: { file: 'models/soldier.glb', sha256: sha256(model) },
        },
        names: { unit: { Warrior: 'soldier' } },
      };

      change(json);
      writeFileSync(join(set, 'manifest.json'), JSON.stringify(json));

      try {
        buildModelSet(
          join(set, 'manifest.json'),
          mkdtempSync(join(tmpdir(), 'hosted-models-out-'))
        );

        return 'built';
      } catch (error) {
        return (error as Error).message;
      }
    };

  mkdirSync(join(set, 'models'));
  writeFileSync(join(set, 'models', 'soldier.glb'), model);
  writeFileSync(join(set, 'elsewhere.glb'), model);
  // A link beside the manifest to a file outside the set.
  const outside = mkdtempSync(join(tmpdir(), 'hosted-models-outside-'));

  writeFileSync(join(outside, 'soldier.glb'), model);
  symlinkSync(join(outside, 'soldier.glb'), join(set, 'models', 'linked.glb'));

  expect(
    'a model missing, not beside its manifest (a link to elsewhere among them), not the file it says, or without a SHA-256 to say so, or a set with no id to name its files by, fails the build, saying why',
    [
      failure(() => undefined),
      failure((json) => (json.models.soldier.file = 'models/missing.glb')),
      failure((json) => (json.models.soldier.file = '../elsewhere.glb')),
      failure((json) => (json.models.soldier.file = '/etc/hosts')),
      failure((json) => (json.models.soldier.sha256 = sha256('other'))),
      failure((json) => delete json.models.soldier.sha256),
      failure((json) => (json.models.soldier.file = 'models')),
      failure((json) => (json.models.soldier.file = 'models/linked.glb')),
      failure((json) => (json.models['Soldier!'] = json.models.soldier)),
      failure((json) => (json.id = '../test')),
      failure((json) => delete json.id),
    ],
    [
      'built',
      'test-set: model soldier has no models/missing.glb',
      "test-set: model soldier isn't beside its manifest",
      "test-set: model soldier isn't beside its manifest",
      "test-set: models/soldier.glb isn't the file its manifest says",
      'test-set: model soldier has no SHA-256',
      'test-set: model soldier has no models',
      "test-set: model soldier isn't beside its manifest",
      "test-set: model Soldier! isn't beside its manifest",
      `${join(set, 'manifest.json')}: no id to name its files by`,
      `${join(set, 'manifest.json')}: no id to name its files by`,
    ]
  );
}

// A model's rigged copy (plan 2.2): copied beside the page with the model, as its SHA-256 says it is, the manifest
//  naming it so, and the copy from before removed with the model's; one missing, not beside its manifest, or not the
//  file it says, failing the build, saying why.
{
  const set = mkdtempSync(join(tmpdir(), 'hosted-models-rigged-')),
    out = mkdtempSync(join(tmpdir(), 'hosted-models-rigged-out-')),
    model = Buffer.from('glTF model'),
    rig = Buffer.from('glTF rigged model'),
    manifestOf = (change: (json: any) => void = () => {}): any => {
      const json: any = {
        id: 'test-set',
        name: 'A test set',
        models: {
          soldier: {
            file: 'models/soldier.glb',
            sha256: sha256(model),
            rigged: {
              file: 'models/rigged/soldier.glb',
              sha256: sha256(rig),
              clips: { move: 'walk' },
            },
          },
        },
        names: { unit: { Warrior: 'soldier' } },
      };

      change(json);
      writeFileSync(join(set, 'manifest.json'), JSON.stringify(json));

      return json;
    },
    failure = (change: (json: any) => void): string => {
      manifestOf(change);

      try {
        buildModelSet(
          join(set, 'manifest.json'),
          mkdtempSync(join(tmpdir(), 'hosted-models-rigged-bad-'))
        );

        return 'built';
      } catch (error) {
        return (error as Error).message;
      }
    };

  mkdirSync(join(set, 'models', 'rigged'), { recursive: true });
  writeFileSync(join(set, 'models', 'soldier.glb'), model);
  writeFileSync(join(set, 'models', 'rigged', 'soldier.glb'), rig);
  writeFileSync(join(set, 'elsewhere.glb'), rig);
  // From before: the set's rigged copy under another hash, and a file of someone else's.
  writeFileSync(join(out, 'test-set.000000000000.soldier.rigged.glb'), '');
  writeFileSync(join(out, 'test-set.000000000000.soldier.rigged.txt'), '');

  manifestOf();

  const built = buildModelSet(join(set, 'manifest.json'), out),
    shipped = JSON.parse(
      readFileSync(join(out, built.manifest.split('/').pop()!), 'utf8')
    ),
    base = built.manifest.split('/').pop()!.slice(0, -'.json'.length);

  expect(
    'a model’s rigged copy is copied beside the page with it, named for the set, its hash and the model, the manifest naming it so, and the copy from before removed',
    [
      shipped.models.soldier.rigged.file,
      shipped.models.soldier.rigged.clips,
      readFileSync(join(out, `${base}.soldier.rigged.glb`)).equals(rig),
      readdirSync(out).sort(),
    ],
    [
      `${base}.soldier.rigged.glb`,
      { move: 'walk' },
      true,
      [
        `${base}.json`,
        `${base}.soldier.glb`,
        `${base}.soldier.rigged.glb`,
        'test-set.000000000000.soldier.rigged.txt',
      ].sort(),
    ]
  );

  expect(
    'a rigged copy missing, not beside its manifest, not the file it says, or without a SHA-256 to say so, fails the build, saying why',
    [
      failure(
        (json) => (json.models.soldier.rigged.file = 'models/rigged/gone.glb')
      ),
      failure((json) => (json.models.soldier.rigged.file = '../elsewhere.glb')),
      failure((json) => (json.models.soldier.rigged.sha256 = sha256('other'))),
      failure((json) => delete json.models.soldier.rigged.sha256),
    ],
    [
      "test-set: model soldier's rigged copy has no models/rigged/gone.glb",
      "test-set: model soldier's rigged copy isn't beside its manifest",
      "test-set: models/rigged/soldier.glb isn't the file its manifest says",
      "test-set: model soldier's rigged copy has no SHA-256",
    ]
  );
}

// The Partisans' rigged copy, in the realistic units made for civ.one, ships with them.
{
  const [cc0] = realistic,
    built = buildModelSet(
      cc0!.path,
      mkdtempSync(join(tmpdir(), 'hosted-models-partisan-'))
    ),
    entry = cc0!.source.models.partisan as unknown as {
      rigged?: { file: string; clips: object };
    };

  expect(
    'the realistic units made for civ.one ship the Partisans’ rigged copy, with its walk',
    [
      typeof entry.rigged?.file,
      Object.keys(entry.rigged?.clips ?? {}).includes('move'),
      built.manifest.endsWith('.json'),
    ],
    ['string', true, true]
  );
}

// Two packages declaring sets under one id, which would remove each other's files, or one declaring a set that isn't
//  installed: the build fails, saying why.
{
  const root = mkdtempSync(join(tmpdir(), 'hosted-models-root-')),
    declare = (name: string, manifest: string): void => {
      mkdirSync(join(root, 'packages', name), { recursive: true });
      writeFileSync(
        join(root, 'packages', name, 'package.json'),
        JSON.stringify({ 'civ-clone': { hostedModels: [{ manifest }] } })
      );
    },
    built = (): string => {
      try {
        buildHostedModels(root);

        return 'built';
      } catch (error) {
        return (error as Error).message;
      }
    };

  declare('first', shipped);
  declare('second', shipped);

  const twice = built();

  declare('second', '@civ-clone/not-installed/manifest.json');

  expect(
    'two sets under one id, or one that isn’t installed, fail the build, saying why',
    [twice, built()],
    [
      `two hosted sets of models are ${source.id}`,
      "second declares @civ-clone/not-installed/manifest.json, which isn't installed: run pnpm install",
    ]
  );
}

// Each realistic set built the same way: its manifest read as a set of models, and each model copied as it is, as its
//  SHA-256 says, a glTF binary whole in itself.
realistic.forEach(({ name: setName, path, text, source: laterSource }) => {
  const laterOutput = mkdtempSync(join(tmpdir(), 'hosted-models-later-')),
    laterBuilt = buildModelSet(path, laterOutput),
    laterBase = `${laterSource.id}.${sha256(text).slice(0, 12)}`,
    laterManifest = JSON.parse(
      readFileSync(join(laterOutput, `${laterBase}.json`), 'utf8')
    ) as typeof laterSource,
    laterRead = readModelManifest(laterManifest);

  expect(
    `${setName} built: its manifest under its id and hash, read as a set of models, each model copied as it is, whole in itself`,
    [
      laterBuilt.manifest,
      typeof laterRead === 'string' ? laterRead : 'read',
      Object.entries(laterSource.models).map(([name, model]) => {
        const copied = readFileSync(
          join(laterOutput, `${laterBase}.${name}.glb`)
        );

        return [
          name,
          laterManifest.models[name]?.file === `${laterBase}.${name}.glb`,
          sha256(copied) === model.sha256,
          selfContained(
            copied.buffer.slice(
              copied.byteOffset,
              copied.byteOffset + copied.byteLength
            ) as ArrayBuffer
          ),
        ];
      }),
    ],
    [
      `dist/sets/${laterBase}.json`,
      'read',
      Object.keys(laterSource.models).map((name) => [name, true, true, true]),
    ]
  );
});

// What the page has of the set: where its manifest is, beside the page, as built for the suite, and what the library
//  shows of it.
expect(
  'the page has where the set’s manifest is, as it’s built beside it, and its licence with the credit it asks for',
  [
    ancientUnits.manifest,
    existsSync(join(root, ancientUnits.manifest)),
    ancientUnits.licence.name,
    ancientUnits.licence.attribution?.includes('Wildfire Games'),
    ancientUnits.credits.map(({ author }) => author),
  ],
  [`dist/sets/${base}.json`, true, 'CC BY-SA 3.0', true, ['Wildfire Games']]
);

expect(
  'and of the realistic units’, after 0 A.D.’s: where each manifest is, as it’s built beside it, and its licence with the credit it gives, which links its list of credits',
  [
    hostedModelSets.map(({ id }) => id),
    [realisticUnits, creditedUnits].map(({ manifest, licence }) => [
      manifest,
      existsSync(join(root, manifest)),
      licence.name,
      licence.attribution?.includes(
        `https://github.com/civ-clone/${
          manifest.includes('realistic-cc0')
            ? 'models-realistic-cc0'
            : 'models-realistic-by'
        }/blob/main/CREDITS.md`
      ),
    ]),
  ],
  [
    ['0ad-ancient', 'realistic-cc0', 'realistic-by'],
    realistic.map(({ text, source: { id } }, index) => [
      `dist/sets/${id}.${sha256(text).slice(0, 12)}.json`,
      true,
      ['CC0 1.0', 'CC BY 4.0'][index],
      true,
    ]),
  ]
);

// Every work each is made from, as the library lists them: each credit its manifest gives, its author's among them.
expect(
  'each realistic set has every credit its manifest gives, for the library to list',
  [realisticUnits, creditedUnits].map(({ credits }) => credits),
  realistic.map(({ source: { credits } }) => credits)
);

// What the deploy keeps of the last build for one more deploy (#1114, #1324): the sheets and manifests its frontend.js
//  names, and the models each set of models' manifest names, which only the manifest does.
const site = mkdtempSync(join(tmpdir(), 'hosted-models-site-')),
  siteSets = join(site, 'dist', 'sets');

mkdirSync(siteSets, { recursive: true });

const published = buildModelSet(shipped, siteSets),
  publishedBase = published.manifest.slice(0, -'.json'.length);

expect('nothing is kept for a site with no build', setsAskedFor(site), []);

// A manifest naming models it mustn't (elsewhere, or not glTF binaries), one that isn't JSON, a sheet's index (not a
//  set of models), and a manifest that's gone, beside the set as built.
writeFileSync(
  join(siteSets, 'odd.000000000000.json'),
  JSON.stringify({
    kind: 'models',
    models: {
      up: { file: '../up.glb' },
      below: { file: 'below/it.glb' },
      notes: { file: 'notes.txt' },
      none: {},
      empty: null,
      number: { file: 3 },
      fine: {
        file: 'odd.000000000000.fine.glb',
        rigged: { file: 'odd.000000000000.fine.rigged.glb' },
      },
      outRigged: {
        file: 'odd.000000000000.kept.glb',
        rigged: { file: '../up.rigged.glb' },
      },
      after: { file: 'odd.000000000000.fine.glb.txt' },
    },
  })
);
writeFileSync(join(siteSets, 'odd.000000000000.fine.glb'), '');
writeFileSync(join(siteSets, 'odd.000000000000.fine.rigged.glb'), '');
writeFileSync(join(siteSets, 'odd.000000000000.kept.glb'), '');
writeFileSync(join(siteSets, 'broken.000000000000.json'), '{ not JSON');
writeFileSync(join(siteSets, 'sheet.000000000000.png'), '');
writeFileSync(
  join(siteSets, 'sheet.000000000000.json'),
  JSON.stringify({ id: 'sheet', models: { x: { file: 'sheet.x.glb' } } })
);
writeFileSync(
  join(site, 'dist', 'frontend.js'),
  [
    published.manifest,
    'dist/sets/sheet.000000000000.png',
    'dist/sets/sheet.000000000000.json',
    'dist/sets/odd.000000000000.json',
    'dist/sets/broken.000000000000.json',
    'dist/sets/gone.000000000000.json',
    published.manifest,
  ]
    .map((file, index) => `const file${index} = "${file}";`)
    .join('\n')
);

const keptFiles = [
  published.manifest,
  ...Object.keys(source.models).map((name) => `${publishedBase}.${name}.glb`),
  'dist/sets/sheet.000000000000.png',
  'dist/sets/sheet.000000000000.json',
  'dist/sets/odd.000000000000.json',
  'dist/sets/odd.000000000000.fine.glb',
  'dist/sets/odd.000000000000.fine.rigged.glb',
  'dist/sets/odd.000000000000.kept.glb',
  'dist/sets/broken.000000000000.json',
  'dist/sets/gone.000000000000.json',
].sort();

const keptWarnings: string[] = [];

expect(
  'kept: what frontend.js names, once each, and the glTF binaries each set of models names beside it, and no others',
  setsAskedFor(site, (warning) => keptWarnings.push(warning)),
  keptFiles
);

expect(
  'kept: a manifest that can’t be read is warned of, and one that’s gone isn’t (the deploy warns of it)',
  keptWarnings,
  [
    "dist/sets/broken.000000000000.json can't be read, so the models it names aren't kept",
  ]
);

expect(
  'kept: each is a file in the site, but for a manifest that’s gone',
  keptFiles.filter((file) => !existsSync(join(site, file))),
  ['dist/sets/gone.000000000000.json']
);

// As the deploy asks: one to a line, from its tool.
expect(
  'the deploy’s tool prints what’s kept, one to a line',
  execFileSync(
    process.execPath,
    [join(root, 'tools', 'sets-asked-for.js'), site],
    {
      encoding: 'utf8',
      stdio: 'pipe',
    }
  ),
  keptFiles.map((file) => `${file}\n`).join('')
);

expect(
  'the deploy’s tool fails, saying how it’s used, when it isn’t told where the site is',
  (() => {
    try {
      execFileSync(
        process.execPath,
        [join(root, 'tools', 'sets-asked-for.js')],
        {
          encoding: 'utf8',
          stdio: 'pipe',
        }
      );

      return 'ran';
    } catch (error) {
      const { status, stderr } = error as { status: number; stderr: string };

      return [status, stderr.trim()];
    }
  })(),
  [2, 'usage: sets-asked-for.js <site>']
);

// Each unit type drawn by one set: none is drawn by two (`drawnByTwo`, which the overlay's suite checks finds one that
//  is).
expect(
  'no unit type is drawn by two sets',
  drawnByTwo([source, ...realistic.map(({ source }) => source)], 'unit'),
  []
);

// Nor a game's plugin's city building (`names.building`).
expect(
  'no city building is drawn by two sets',
  drawnByTwo([source, ...realistic.map(({ source }) => source)], 'building'),
  []
);

// And between them, every unit type the 3D map knows (Civ1's and Civ2's) is drawn by one.
expect(
  'every unit type the 3D map knows is drawn by one of the sets that ship',
  Object.keys(unitTable).filter(
    (type) =>
      ![source, ...realistic.map(({ source }) => source)].some(({ names }) =>
        Object.prototype.hasOwnProperty.call(names.unit, type)
      )
  ),
  []
);

// A glTF binary with its textures taken out, which node has nothing to read them with: its nodes, skins, meshes and
//  clips as they are.
const untextured = (data: Buffer): ArrayBuffer => {
  const length = data.readUInt32LE(12),
    json = JSON.parse(data.subarray(20, 20 + length).toString()),
    rest = data.subarray(20 + length),
    strip = (value: { [key: string]: unknown }): void =>
      Object.entries(value).forEach(([key, each]) => {
        if (key.endsWith('Texture')) {
          delete value[key];
        } else if (typeof each === 'object' && each !== null) {
          strip(each as { [key: string]: unknown });
        }
      });

  delete json.images;
  delete json.textures;
  delete json.samplers;
  (json.materials ?? []).forEach(strip);

  const text = Buffer.from(JSON.stringify(json)),
    chunk = Buffer.concat([
      text,
      Buffer.alloc((4 - (text.length % 4)) % 4, ' '),
    ]),
    head = Buffer.from(data.subarray(0, 20));

  head.writeUInt32LE(20 + chunk.length + rest.length, 8);
  head.writeUInt32LE(chunk.length, 12);

  const whole = Buffer.concat([head, chunk, rest]);

  return whole.buffer.slice(
    whole.byteOffset,
    whole.byteOffset + whole.byteLength
  ) as ArrayBuffer;
};

// The library credits as many Meshy community models as the set's made for civ.one lists (#1450).
{
  const meshy = realisticUnits.credits.filter(({ url }) =>
    url.startsWith('https://www.meshy.ai/')
  ).length;

  expect(
    'the realistic units made for civ.one say how many Meshy community models they use, as many as they credit',
    [
      meshy > 0,
      realisticUnits.licence.attribution?.match(
        /(\w+) Meshy community models?/
      )?.[1],
    ],
    [true, ['one', 'two', 'three', 'four', 'five', 'six', 'seven'][meshy - 1]]
  );
}

// Every rigged copy that ships, as it's built beside the page: whole in itself, and played as `loadModels` reads it
//  (#1450); the file its manifest's SHA-256 says, with every clip and blow it names kept, and played (#1387).
const riggedChecks = async (): Promise<void> => {
  for (const { name: setName, path, text, source: set } of realistic) {
    const output = mkdtempSync(join(tmpdir(), 'hosted-models-rigs-')),
      base = `${set.id}.${sha256(text).slice(0, 12)}`;

    buildModelSet(path, output);

    const read = readModelManifest(
      JSON.parse(readFileSync(join(output, `${base}.json`), 'utf8'))
    );

    if (typeof read === 'string') {
      throw new Error(read);
    }

    type Named = {
      sha256: string;
      clips: { [role: string]: string };
      strikes?: { [role: string]: number };
    };

    const faults: string[] = [],
      isPlayed = (role: string): boolean =>
        (CLIP_ROLES as readonly string[]).includes(role),
      namedOf = (name: string): Named | undefined =>
        (set.models[name] as { rigged?: Named }).rigged,
      names = Object.keys(set.models).filter(
        (name) => namedOf(name) !== undefined
      );

    for (const name of names) {
      const copy = readFileSync(join(output, `${base}.${name}.rigged.glb`)),
        rigged = read.models[name]?.rigged as RiggedModel | undefined;

      try {
        if (
          !selfContained(
            copy.buffer.slice(
              copy.byteOffset,
              copy.byteOffset + copy.byteLength
            ) as ArrayBuffer
          )
        ) {
          throw new Error('not whole in itself');
        }

        if (sha256(copy) !== namedOf(name)!.sha256) {
          throw new Error('not the file its manifest says');
        }

        if (rigged === undefined) {
          throw new Error('dropped as the manifest’s read');
        }

        // Each clip and blow the manifest names, but for a role the map doesn't play, which is left out as it's read.
        const { clips, strikes } = clipsOf(
          await new GLTFLoader().parseAsync(untextured(copy), ''),
          rigged
        );

        const lost = [
          ...Object.keys(namedOf(name)!.clips).filter(
            (role) => isPlayed(role) && !clips.has(role as ClipRole)
          ),
          ...Object.keys(namedOf(name)!.strikes ?? {}).filter(
            (role) => isPlayed(role) && !strikes.has(role as ClipRole)
          ),
        ];

        if (lost.length > 0) {
          throw new Error(`nothing played for ${lost.join(', ')}`);
        }
      } catch (error) {
        faults.push(`${name}: ${(error as Error).message}`);
      }
    }

    expect(
      `${setName}: every rigged copy it ships is whole in itself, the file its manifest says, with every clip and blow it names`,
      [names.length > 0, faults],
      [true, []]
    );
    rmSync(output, { recursive: true });
  }
};

riggedChecks()
  .then((): void => {
    finished = true;

    if (failures.length > 0) {
      process.stderr.write(
        `FAIL hostedModels: ${
          failures.length
        } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS hostedModels (${checks} checks)\n`);
  })
  .catch((error) => {
    process.stderr.write(`FAIL hostedModels: ${error?.stack ?? error}\n`);
    process.exit(1);
  });
