// The Civilopedia of a Civilization III game: with the civ3 plugin set loaded as the worker loads it, every building and
//  Wonder says more than its culture, and every effect it or a unit has is in words.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
// The worker client a civ3 game runs in.
import '@civ-clone/ui-worker-client/Game';
import civ3 from '../../packages/tileset-civ3/civ3.json';
import civilopediaData from '@civ-clone/ui-worker-client/lib/civilopedia';
import missingWording from './lib/effectWording';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';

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

// A suite that stops before its checks would otherwise pass in silence (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL civ3-civilopedia: stopped before its checks\n');
    process.exitCode = 1;
  }
});

const check = (): void => {
  const entries = civilopediaData(),
    capacityOf = (key: string): number | null =>
      entries.find((entry) => entry.key === key)?.stats?.capacity ?? null;

  expect(
    'every effect, its scope and each class it names is in words',
    missingWording(entries, [
      // Culture a turn, and the word for it, which every page loads.
      '../node_modules/@civ-clone/ui-culture/translations/en',
      'page-civ3/translations/effects',
      'page-civ3/translations/en',
    ]),
    {
      effects: [],
      scopes: [],
      classes: [],
      squares: [],
      placeholders: [],
      dropped: [],
    }
  );
  expect(
    'every building and Wonder says more than its culture',
    entries
      .filter(({ kind }) => kind === 'improvement' || kind === 'wonder')
      .filter(({ effects }) =>
        effects.every(({ type }) => type === 'city_yield' || type === 'upkeep')
      )
      .map(({ key }) => key),
    []
  );
  expect(
    'the art has a picture of every building and Wonder',
    entries
      .filter(({ kind }) => kind === 'improvement' || kind === 'wonder')
      .map(
        ({ key, kind }) =>
          `${
            kind === 'wonder' ? 'wonders' : 'city-improvements'
          }/${key.toLowerCase()}`
      )
      .filter((name) => !(name in civ3.names.ui)),
    []
  );
  expect(
    'a transport says how many units it carries, and nobody else does',
    ['Galley', 'Transport', 'Carrier', 'Spearman', 'Destroyer'].map(capacityOf),
    [2, 6, 4, null, null]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL civ3-civilopedia (${
        failures.length
      } of ${checks})\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ3-civilopedia (${checks} checks)\n`);
};

pluginsFrom(pluginSets)
  .sets.find(({ id }) => id === 'civ3')!
  .load()
  .then(check)
  .catch((error: any): void => {
    process.stderr.write(`FAIL civ3-civilopedia: ${error?.stack ?? error}\n`);
    process.exit(1);
  });
