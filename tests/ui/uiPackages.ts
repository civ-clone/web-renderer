// A UI package from outside `packages/` (#1823): its page part changes nothing as it's imported; started through a
//  game's scope in a game that has its package, its report is there, under its own text, and opens; in a game without
//  it, nothing is; and it all goes when the game is left, so the next game starts it again cleanly. One that fails is
//  said, and the others are started.

// Must stay first: the components read `document` as they load.
import './lib/dom';

import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import {
  ReportContext,
  openReport,
  reportOpeners,
} from '@civ-clone/ui-reports/components/reports';
import {
  setUiPageParts,
  startUiPackages,
} from '@civ-clone/ui-game/lib/uiPackages';
import reportEntries, {
  reportForKey,
} from '@civ-clone/ui-client/lib/reportEntries';
import i18next from 'i18next';
import { createRequire } from 'module';
import { join } from 'path';
import { mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { execFileSync } from 'child_process';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
// Its page part, as the generated list imports it; its text comes once i18next is set up, as the page loads it.
import fixturePage, { opened } from '../engine/fixtures/uiPackage/page';

// What there is before any game: importing a page part adds nothing.
const before = JSON.stringify(reportEntries.entries());

const NAME = '@civ-clone/ui-test-plugin';

const failures: string[] = [];
let checks = 0;

const check = (description: string, passed: boolean): void => {
  checks++;

  if (!passed) {
    failures.push(description);
  }
};

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('../engine/fixtures/uiPackage/translations/en');

  check(
    "importing a UI package's page part changes nothing",
    JSON.stringify(reportEntries.entries()) === before &&
      !reportOpeners.has('fixtureFaith')
  );

  const errors: string[] = [],
    { error } = console;

  console.error = (...args: unknown[]) => errors.push(args.join(' '));

  try {
    setUiPageParts({
      [NAME]: fixturePage,
      '@civ-clone/ui-broken-plugin': () => {
        throw new Error('broken');
      },
    });

    // A game without the package.
    const without = new GameScope();

    startUiPackages(['@civ-clone/some-worker-only-plugin'], without);

    check(
      'a game without the package has nothing of it',
      !reportEntries.has('fixtureFaith') && reportForKey('F10') === null
    );

    without.dispose();

    // A game with it, the broken one first.
    for (const round of [1, 2]) {
      const scope = new GameScope();

      startUiPackages(['@civ-clone/ui-broken-plugin', NAME], scope);

      const entry = reportEntries.get('fixtureFaith'),
        context = { round } as unknown as ReportContext;

      check(
        `a game with it has its report, under its own text, and opens it (game ${round})`,
        entry !== undefined &&
          i18next.t(entry.label) === 'Faith' &&
          reportForKey('F10') === 'fixtureFaith' &&
          (openReport('fixtureFaith', context),
          opened[opened.length - 1] === context)
      );

      scope.dispose();

      check(
        `leaving the game takes it all out (game ${round})`,
        JSON.stringify(reportEntries.entries()) === before &&
          !reportOpeners.has('fixtureFaith') &&
          reportForKey('F10') === null
      );
    }

    check(
      'one that fails is said, and the others are started',
      errors.filter((line) => line.includes('ui-broken-plugin')).length === 2
    );

    check(
      "what isn't a list of names starts nothing",
      (() => {
        const scope = new GameScope();

        startUiPackages({ [NAME]: true }, scope);

        const started = reportEntries.has('fixtureFaith');

        scope.dispose();

        return !started;
      })()
    );
  } finally {
    console.error = error;
  }
  // What the build writes for them (#1823): two packages whose stylesheets have the same name, one with no page part.
  const scratch = mkdtempSync(join(tmpdir(), 'ui-packages-')),
    second = join(scratch, 'second');

  mkdirSync(second);
  writeFileSync(
    join(second, 'package.json'),
    JSON.stringify({
      name: '@civ-clone/ui-second-test-plugin',
      'civ-clone': {
        when: ['@civ-clone/core-city'],
        ui: { styles: './styles.scss' },
      },
    })
  );
  writeFileSync(
    join(second, 'styles.scss'),
    '.second-ui-package { order: 2; }'
  );

  const { uiPackageFiles, uiPackagesIn, workerLoaders } = createRequire(
      join(process.cwd(), 'package.json')
    )('./tools/lib/uiPackages'),
    { packages } = uiPackagesIn(
      [join(process.cwd(), 'tests/engine/fixtures/uiPackage'), second],
      () => true
    ),
    files = uiPackageFiles(packages, scratch);

  writeFileSync(join(scratch, '_plugins.scss'), files.styles);

  // Compiled by sass's own command, which won't load beside the suite's stand-in page.
  const css = execFileSync(
    process.execPath,
    [
      join(process.cwd(), 'node_modules/sass/sass.js'),
      '--no-source-map',
      '--stdin',
      '--load-path',
      scratch,
    ],
    { input: "@use 'plugins';", encoding: 'utf8' }
  );

  check(
    "the stylesheet the build writes takes in each package's, both called styles.scss",
    css.includes('.fixture-ui-package') && css.includes('.second-ui-package')
  );
  check(
    'and the page list names only the package with a page part, imported without a .ts TypeScript would refuse',
    files.pageParts.includes(JSON.stringify(NAME)) &&
      !files.pageParts.includes('ui-second-test-plugin') &&
      (files.pageParts.match(/^import page\d+ from/gm) ?? []).length === 1 &&
      !/^import page\d+ from '[^']*\.tsx?';$/m.test(files.pageParts)
  );
  // A worker part written in TypeScript, as the fixture's is: its `import()` in `pluginSets.ts` failed the build's
  //  type check with its `.ts` (#1824).
  check(
    'a worker part is loaded by a path without a .ts, and only for the package that has one',
    JSON.stringify(workerLoaders(packages)) ===
      JSON.stringify([
        [
          `${NAME}#worker`,
          join(process.cwd(), 'tests/engine/fixtures/uiPackage/worker'),
        ],
      ])
  );

  // Built into the page beside its own code, the package's imports are the page's own modules, not copies: a copy of a
  //  registry would be one the page never reads. As an installed package's are, through the root's node_modules.
  const { build } = createRequire(join(process.cwd(), 'package.json'))(
      'esbuild'
    ),
    { metafile } = await build({
      stdin: {
        contents: [
          "import '@civ-clone/ui-platform/lib/registry';",
          "import '@civ-clone/ui-reports/components/reports';",
          "import './tests/engine/fixtures/uiPackage/page';",
        ].join('\n'),
        resolveDir: process.cwd(),
        loader: 'ts',
      },
      bundle: true,
      write: false,
      metafile: true,
      logLevel: 'silent',
      tsconfig: 'tsconfig.json',
      platform: 'browser',
      outdir: 'unused',
      external: ['*.woff2', '*.png'],
    }),
    inputs = Object.keys(metafile.inputs);

  check(
    "the package's imports are the page's own modules, one copy of each",
    inputs.filter((path) => /platform\/lib\/registry\.ts$/.test(path))
      .length === 1 &&
      inputs.filter((path) => /reports\/components\/reports\.ts$/.test(path))
        .length === 1
  );
};

run()
  .then(() => {
    if (failures.length > 0) {
      process.stderr.write(
        `FAIL uiPackages (${failures.length} of ${checks} checks)\n` +
          failures.map((failure) => `  - ${failure}\n`).join('')
      );
      process.exit(1);
    }

    process.stdout.write(`PASS uiPackages (${checks} checks)\n`);
  })
  .catch((error) => {
    process.stderr.write(`FAIL uiPackages: ${error?.stack ?? error}\n`);
    process.exit(1);
  });
