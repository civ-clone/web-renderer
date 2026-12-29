// A set of models loaded whole (`packages/map-3d/models/loadModels.ts`), from a manifest and glTF binaries made here and
//  served by a `fetch` of the suite's own: a rigged copy's clips, shots and strikes, as its manifest names them,
//  handed on, and the facts a battle's paced by made from them (#1381).

import { LoadedRig, loadModels } from '@civ-clone/ui-map-3d/models/loadModels';
import { rigFacts } from '@civ-clone/ui-map-3d/markers/clips';
import { serve, tinyGlb, tinyManifest } from './lib/tinyModels';

const failures: string[] = [];
let checks = 0,
  finished = false;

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

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL loadModels: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const run = async (): Promise<void> => {
  serve({
    'sets/tiny.json': tinyManifest(
      {
        archer: {
          file: 'archer.glb',
          rigged: {
            file: 'archer.rigged.glb',
            clips: { fight: 'loose', die: 'fall' },
            shots: { fight: [{ at: 0.25, joint: 'arm', kind: 'arrow' }] },
            strikes: { die: 0.5 },
          },
        },
      },
      { unit: { Archer: 'archer' } }
    ),
    'sets/archer.glb': tinyGlb(),
    'sets/archer.rigged.glb': tinyGlb({ loose: 1, fall: 1.5 }),
  });

  const rigs = new Map<string, LoadedRig>(),
    faults: string[] = [];

  await loadModels(
    'sets/tiny.json',
    () => undefined,
    (id, error) => faults.push(`${id}: ${(error as Error).message}`),
    (id, rig) => rigs.set(id, rig)
  );

  const rig = rigs.get('archer'),
    shot = { at: 0.25, joint: 'arm', kind: 'arrow' };

  expect(
    'a rigged copy is handed on with the clip each role plays, the shots each lets fly and when each’s blow lands',
    [
      faults,
      [...(rig?.clips ?? [])].map(([role, clip]) => [
        role,
        clip.name,
        clip.duration,
      ]),
      [...(rig?.shots ?? [])],
      [...(rig?.strikes ?? [])],
      rig?.scale,
    ],
    [
      [],
      [
        ['fight', 'loose', 1],
        ['die', 'fall', 1.5],
      ],
      [
        ['fight', [shot]],
        ['die', []],
      ],
      [['die', 0.5]],
      0.1,
    ]
  );

  const facts = rig === undefined ? undefined : rigFacts(rig, 3);

  expect(
    'and what a battle’s paced by gives each role its shots and its blow',
    [
      facts?.figures,
      facts?.clips.fight?.shots,
      facts?.clips.fight?.strike,
      facts?.clips.die?.strike,
    ],
    [3, [shot], undefined, 0.5]
  );

  // A model that draws only a game's plugin's city building (`names.building`): fetched, and handed to `built` with
  //  the buildings it draws, and to nothing else.
  serve({
    'sets/built.json': tinyManifest(
      {
        archer: { file: 'archer.glb' },
        tower: { file: 'tower.glb' },
        gone: { file: 'gone.glb' },
      },
      {
        unit: { Archer: 'archer' },
        building: {
          BeaconTower: 'tower',
          AncestralShrine: 'tower',
          Lost: 'gone',
        },
      }
    ),
    'sets/archer.glb': tinyGlb(),
    'sets/tower.glb': tinyGlb(),
  });

  const told: [string, string, readonly string[], number][] = [],
    unbuilt: string[] = [],
    tell =
      (as: string) =>
      (id: string, model: { parts: unknown[] }, names: readonly string[]) =>
        told.push([as, id, names, model.parts.length]);

  await loadModels(
    'sets/built.json',
    tell('loaded'),
    (id) => unbuilt.push(id),
    () => undefined,
    tell('grown'),
    tell('specialised'),
    tell('wondered'),
    tell('ponded'),
    tell('improved'),
    tell('naturalised'),
    tell('built')
  );

  expect(
    'a model drawing a plugin’s city buildings is fetched and handed on as theirs, with its parts; one that can’t be had is said, and the rest go on',
    [
      told.map(([as, id, names, parts]) => [as, id, names, parts > 0]).sort(),
      unbuilt,
    ],
    [
      [
        ['built', 'tower', ['BeaconTower', 'AncestralShrine'], true],
        ['loaded', 'archer', ['Archer'], true],
      ],
      ['gone'],
    ]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL loadModels: ${
        failures.length
      } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS loadModels (${checks} checks)\n`);
};

run().catch((error) => {
  process.stderr.write(`FAIL loadModels: ${error?.stack ?? error}\n`);
  process.exit(1);
});
