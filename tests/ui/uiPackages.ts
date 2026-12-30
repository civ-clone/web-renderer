// A UI package from outside `packages/` (#1823): its page part changes nothing as it's imported; started through a
//  game's scope in a game that has its package, its report is there, under its own text, and opens; in a game without
//  it, nothing is; and it all goes when the game is left, so the next game starts it again cleanly. One that fails is
//  said, and the others are started.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import {
  ReportContext,
  openReport,
  reportOpeners,
  registerReport,
} from '@civ-clone/ui-client/lib/reports';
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
import fixturePage, { done, opened } from '../engine/fixtures/uiPackage/page';
import {
  forgetUnitActionAnswers,
  unitActionPrompts,
} from '@civ-clone/ui-client/lib/unitActionPrompts';
import { createAction } from '@civ-clone/ui-hud/components/Actions';
import { interactionWords } from '@civ-clone/ui-client/lib/interactionWords';
import {
  cityWindowFor,
  cityWindows,
} from '@civ-clone/ui-client/lib/cityWindows';
import { linksFrom, noticeLinks } from '@civ-clone/ui-client/lib/noticeLinks';
import { noticeStories, storyOf } from '@civ-clone/ui-client/lib/noticeStories';
import { storyStyle, storyStyles } from '@civ-clone/ui-client/lib/stories';
import { talksChoices } from '@civ-clone/ui-client/lib/talksChoices';
import { closeOpened } from '@civ-clone/ui-platform/lib/opened';
import { citySections } from '@civ-clone/ui-client/lib/citySections';
import { playerStats } from '@civ-clone/ui-client/lib/playerStats';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import { playerActions } from '@civ-clone/ui-client/lib/playerActions';
import {
  pluginSquareRows,
  squareTooltipRows,
} from '@civ-clone/ui-client/lib/squareTooltipRows';
import civilopediaKinds, {
  kindName,
  kindsInOrder,
} from '@civ-clone/ui-client/lib/civilopediaKinds';
import cityPlateBadges from '@civ-clone/ui-client/lib/cityPlateBadges';
import { drawPlateBadge } from '@civ-clone/ui-map/lib/drawPlateBadge';
import { openChoice } from '@civ-clone/ui-client/lib/choiceList';
import { indexHtml } from '@civ-clone/ui-reports/components/Civilopedia';
import watchPlayer from '@civ-clone/ui-client/lib/watchPlayer';
import { openCarriedOrder } from '@civ-clone/ui-client/lib/carriedOrder';
import * as oldPaths from '../engine/fixtures/uiPackage/oldPaths';
import {
  cityMapExtents,
  cityMapExtra,
  cityTileActions,
  cityTileActionsFor,
} from '@civ-clone/ui-client/lib/cityMapTiles';
import {
  City as CityData,
  Player,
  PlayerTile,
  Tile,
} from '@civ-clone/ui-protocol/types';

// A city, and a tile beyond its own, for the city map's entries (#1976).
const fixtureCity = { tiles: [] } as unknown as CityData,
  fixtureTile = { x: 0, y: 0 } as PlayerTile;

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
  // The Civilopedia's own headings.
  await import('@civ-clone/ui-reports/translations/en');
  // The fixture package's kind's heading, under the key the Civilopedia looks a section's up by.
  i18next.addResources('en', 'default', {
    'Civilopedia.section.fixtureRelic': 'Relics',
  });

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
      check(
        `a game with it has its square tooltip rows (game ${round})`,
        JSON.stringify(pluginSquareRows({ x: 0, y: 0 } as Tile, null)) ===
          JSON.stringify([['Held by', 'Fixture']])
      );
      check(
        `a game with it has its Civilopedia kind, after the units, naming its entries (game ${round})`,
        kindsInOrder().indexOf('fixtureRelic') ===
          kindsInOrder().indexOf('unit') + 1 &&
          kindName('fixtureRelic', 'Grail') === 'Relic: Grail'
      );

      // The index itself, drawn (#2084): its section where the kind registers, under its own heading.
      const index = document.createElement('div');

      index.innerHTML = indexHtml({
        entries: new Map(
          (
            [
              ['Plains', 'terrain'],
              ['Grail', 'fixtureRelic'],
              ['Warrior', 'unit'],
            ] as const
          ).map(([key, kind]) => [
            key,
            {
              key,
              name: key,
              kind,
              requires: [],
              leadsTo: [],
              cost: null,
              stats: null,
              effects: [],
            },
          ])
        ),
        requirements: new Map(),
      });

      check(
        `a game with it lists its Civilopedia kind under its own heading, between the units and what follows them (game ${round})`,
        JSON.stringify(
          Array.from(index.querySelectorAll('.index-section'), (section) => [
            section.querySelector('h4')!.textContent,
            section.querySelector('li')!.textContent,
          ])
        ) ===
          JSON.stringify([
            ['Units', 'Warrior'],
            ['Relics', 'Relic: Grail'],
            ['Terrain Types', 'Plains'],
          ])
      );
      check(
        `a game with it has its city map tiles and tile actions (game ${round})`,
        JSON.stringify(cityMapExtra(fixtureCity)) ===
          JSON.stringify([{ x: 0, y: 0 }]) &&
          cityTileActionsFor(fixtureTile, fixtureCity, {
            transport: null as never,
          }).map(({ label }) => label)[0] === 'Buy'
      );

      const asked: unknown[] = [];

      createAction(
        {
          _: 'FixtureHaloOwed',
          id: 'FixtureHaloOwed-1',
          value: { _: 'Warrior', id: 'Warrior-1', tile: { x: 1, y: 2 } },
        } as any,
        {} as any,
        {
          request: (request: any) => {
            asked.push([request.channel(), ...request.args()]);

            return new Promise(() => {});
          },
        } as any
      )?.activate();
      check(
        `a game with it has its player action, which has the turn wait, and asks for the order it carries (game ${round})`,
        playerActions.get('FixtureHaloOwed')?.holdsAutoEndTurn === true &&
          JSON.stringify(asked) ===
            JSON.stringify([
              [
                'carriedOrders',
                { unit: 'Warrior-1', order: 'FixtureTakeHalo' },
              ],
            ])
      );

      // What it gives as data (#2184): its action has an orb, its picture and name drawn for it, and does what it does;
      //  and its report opens in a window of the interface's, in either, and goes with the game.
      const orb = createAction(
        {
          _: 'FixtureBlessing',
          id: 'FixtureBlessing-1',
          value: { id: 'Warrior-1' },
        } as any,
        {} as any,
        {} as any
      );

      orb?.activate();
      check(
        `a game with it has its action that's data, drawn and done (game ${round})`,
        orb?.element().querySelector('button .yield-icon') !== null &&
          orb?.element().querySelector('button')?.getAttribute('aria-label') ===
            'A blessing' &&
          done.splice(0).join() === 'blessed Warrior-1'
      );

      for (const look of ['classic', 'modern']) {
        applyInterface(look, null);
        openReport('fixtureShrines', {
          player: { cities: [{}, {}] },
        } as unknown as ReportContext);

        const report = document.querySelector('dialog.lines-report');

        check(
          `a game with it has its report that's data, under its own name (${look}, game ${round})`,
          report?.textContent?.includes('Shrines: 2') === true &&
            report.querySelector('h3, h2, header')?.textContent?.trim() ===
              'Shrines & <b>altars</b>'
        );

        const table = report?.querySelector('table'),
          tableRows = () =>
            Array.from(table?.querySelectorAll('tbody tr') ?? []).map((row) =>
              Array.from(row.children).map((cell) => cell.textContent)
            ),
          opens = tableRows();

        table
          ?.querySelectorAll<HTMLElement>('thead th')[2]
          ?.querySelector('button')
          ?.click();
        check(
          `its table says what it's of, in its own order until it's sorted, most first, with the player's own marked (${look}, game ${round})`,
          JSON.stringify([
            table?.getAttribute('aria-label'),
            opens,
            tableRows(),
            table?.querySelectorAll('tbody [aria-current]').length,
            table?.querySelectorAll('.ui-report-table-list .yield-icon').length,
            table?.querySelector('.entry-link')?.textContent,
          ]) ===
            JSON.stringify([
              'The world’s shrines',
              [
                ['Holy <i>Well</i>', 'Grail,  Bell', '900'],
                ['Barrow', '', ''],
                ['Cairn', '', '12,345.5'],
              ],
              [
                ['Cairn', '', '12,345.5'],
                ['Holy <i>Well</i>', 'Grail,  Bell', '900'],
                ['Barrow', '', ''],
              ],
              1,
              1,
              'Grail',
            ])
        );
        table
          ?.querySelectorAll<HTMLElement>('thead th')[2]
          ?.querySelector('button')
          ?.click();
        check(
          `and the other way, with nothing before any amount (${look}, game ${round})`,
          JSON.stringify(tableRows().map(([name]) => name)) ===
            JSON.stringify(['Barrow', 'Holy <i>Well</i>', 'Cairn'])
        );
        report
          ?.querySelector<HTMLButtonElement>('.shown-lines > button')
          ?.click();

        const asked = document.querySelector('dialog.confirmationWindow');

        closeOpened();
        check(
          `and it goes as the game is left, with what it asked (${look}, game ${round})`,
          asked?.textContent?.includes('Close every shrine?') === true &&
            document.querySelector('dialog.lines-report') === null &&
            document.querySelector('dialog.confirmationWindow') === null
        );
      }

      // Its choice in the talks (#2133): what it says, its window, and what that asks the worker part.
      const pilgrimage = {
        _: 'FixturePilgrimage',
        __: ['FixturePilgrimage', 'Proposal', 'Interaction'],
      } as any;

      talksChoices.get('FixturePilgrimage')?.open({
        choice: { id: 'choice-1', value: pilgrimage },
        choices: [],
        negotiation: null,
        us: null,
        transport: {
          request: async (request: any) =>
            `${request.channel()} ${JSON.stringify(request.args()[0])}`,
        } as any,
        answer: () => {},
      });
      await Promise.resolve();
      check(
        `a game with it has its choice in the talks, and asks its worker part (game ${round})`,
        interactionWords.get('FixturePilgrimage')?.(pilgrimage, true) ===
          'Let us pray.' &&
          done.splice(0).join() ===
            'visited pluginRequest {"name":"fixture:shrine","data":"choice-1"}'
      );

      const [link] = linksFrom(
        { bubble: true, key: 'Fixture.shrine', data: {} },
        { player: {} as Player, transport: null as never }
      );

      link?.does?.();
      check(
        `a game with it has its button on its notice, and on no other (game ${round})`,
        link?.label === 'See the shrine' &&
          done.splice(0).join() === 'seen' &&
          linksFrom(
            { bubble: true, key: 'City.captured', data: {} },
            { player: {} as Player, transport: null as never }
          ).length === 0
      );

      const [entered, passedBy] = ['Shrine', 'Rome'].map((name) =>
        cityWindowFor({ name } as CityData, {
          player: {} as Player,
          transport: null as never,
        })
      );

      entered?.();
      check(
        `a game with it has what it opens for a city, and nothing for another (game ${round})`,
        done.splice(0).join() === 'entered' && passedBy === null
      );

      const told = storyOf(
        { key: 'Fixture.shrine' } as never,
        {} as never
      )?.topic;

      check(
        `a notice of its own is told as a story, in the style it brings (game ${round})`,
        told === 'shrine/founded' && storyStyle(told)?.seal?.text === 'S'
      );

      scope.dispose();
      // As the page does as a game is left: never answered, it doesn't keep the next game's from being asked.
      forgetUnitActionAnswers();

      check(
        `leaving the game takes it all out (game ${round})`,
        JSON.stringify(reportEntries.entries()) === before &&
          !reportOpeners.has('fixtureFaith') &&
          !playerActions.has('FixtureHaloOwed') &&
          !playerActions.has('FixtureBlessing') &&
          !playerStats.has('fixtureZeal') &&
          !citySections.has('fixtureShrine') &&
          !noticeLinks.has('fixtureShrine') &&
          !noticeStories.has('fixtureShrine') &&
          !storyStyles.has('fixtureShrine') &&
          !cityWindows.has('fixtureShrine') &&
          !talksChoices.has('FixturePilgrimage') &&
          !interactionWords.has('FixturePilgrimage') &&
          reportForKey('F10') === null &&
          pluginSquareRows({ x: 0, y: 0 } as Tile, null).length === 0 &&
          !kindsInOrder().includes('fixtureRelic') &&
          cityMapExtra(fixtureCity).length === 0 &&
          cityTileActionsFor(fixtureTile, fixtureCity, {
            transport: null as never,
          }).length === 0
      );
    }

    check(
      'what a plugin registers is found where it used to be, as the same one',
      [
        [oldPaths.carriedOrder.openCarriedOrder, openCarriedOrder],
        [oldPaths.choiceList.openChoice, openChoice],
        [oldPaths.cityMapTiles.cityMapExtents, cityMapExtents],
        [oldPaths.cityMapTiles.cityTileActions, cityTileActions],
        [oldPaths.cityPlateBadges.cityPlateBadges, cityPlateBadges],
        [oldPaths.cityPlateBadges.drawPlateBadge, drawPlateBadge],
        [oldPaths.civilopediaKinds.default, civilopediaKinds],
        [oldPaths.reports.registerReport, registerReport],
        [oldPaths.squareTooltipRows.squareTooltipRows, squareTooltipRows],
        [oldPaths.unitActionPrompts.unitActionPrompts, unitActionPrompts],
        [oldPaths.watchPlayer.default, watchPlayer],
      ].every(([old, now]) => old === now && now !== undefined)
    );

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
  const fixture = join(process.cwd(), 'tests/engine/fixtures/uiPackage');

  check(
    'and the page list names only the package with a page part, imported by the very file it names',
    files.pageParts.includes(JSON.stringify(NAME)) &&
      !files.pageParts.includes('ui-second-test-plugin') &&
      (files.pageParts.match(/^import page\d+ from/gm) ?? []).length === 1 &&
      files.pageParts.includes(
        `import page0 from '${join(fixture, 'page.ts')}';`
      )
  );
  check(
    'a worker part is loaded by the very file it names, and only for the package that has one',
    JSON.stringify(workerLoaders(packages)) ===
      JSON.stringify([[`${NAME}#worker`, join(fixture, 'worker.ts')]])
  );

  // What the build writes for them type-checks as the build's own check does: a `.ts` path in an `import()` once failed
  //  it (#1824).
  const typed = join(scratch, 'typed');

  mkdirSync(typed);
  writeFileSync(join(typed, 'uiPackages.ts'), files.pageParts);
  writeFileSync(
    join(typed, 'loaders.ts'),
    `export const loaders = {${workerLoaders(packages)
      .map(
        ([key, file]: [string, string]) =>
          `\n  ${JSON.stringify(key)}: () => import('${file}'),`
      )
      .join('')}\n};\n`
  );
  writeFileSync(
    join(typed, 'tsconfig.json'),
    JSON.stringify({
      extends: join(process.cwd(), 'tsconfig.json'),
      include: [],
      // With the channels' declarations, which the whole project's check has from among its files.
      files: [
        join(typed, 'uiPackages.ts'),
        join(typed, 'loaders.ts'),
        join(process.cwd(), 'packages/protocol/Transport.ts'),
      ],
    })
  );

  // Its errors, if it has any, said with the failure.
  const typeErrors = ((): string | null => {
    try {
      execFileSync(
        process.execPath,
        [
          join(process.cwd(), 'node_modules/typescript/bin/tsc'),
          '-p',
          join(typed, 'tsconfig.json'),
        ],
        { encoding: 'utf8' }
      );

      return null;
    } catch (error: any) {
      return `${error.stdout ?? ''}${error.stderr ?? ''}`.trim();
    }
  })();

  check(
    `which the build’s type check takes${
      typeErrors === null ? '' : `: ${typeErrors}`
    }`,
    typeErrors === null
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
          "import '@civ-clone/ui-client/lib/reports';",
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

  // A published package ships its compiled `page.js` beside `page.ts`: the page part bundled is the file it names.
  // Installed, as esbuild takes a `.js` before a `.ts` only inside `node_modules`.
  const both = join(
    scratch,
    'node_modules',
    '@civ-clone',
    'ui-compiled-test-plugin'
  );

  mkdirSync(both, { recursive: true });
  writeFileSync(
    join(both, 'package.json'),
    JSON.stringify({
      name: '@civ-clone/ui-compiled-test-plugin',
      'civ-clone': {
        when: ['@civ-clone/core-city'],
        ui: { page: './page.ts' },
      },
    })
  );
  writeFileSync(
    join(both, 'page.ts'),
    "export default (): string => 'the-typescript-page-part';\n"
  );
  writeFileSync(
    join(both, 'page.js'),
    "exports.default = () => 'the-compiled-page-part';\n"
  );
  writeFileSync(
    join(both, 'uiPackages.ts'),
    uiPackageFiles(uiPackagesIn([both], () => true).packages, scratch).pageParts
  );

  const { outputFiles } = await build({
      entryPoints: [join(both, 'uiPackages.ts')],
      bundle: true,
      write: false,
      logLevel: 'silent',
      platform: 'browser',
      external: ['@civ-clone/*'],
    }),
    bundled = outputFiles[0]!.text;

  check(
    'a page part with its compiled copy beside it is bundled from the file it names',
    bundled.includes('the-typescript-page-part') &&
      !bundled.includes('the-compiled-page-part')
  );

  check(
    "the package's imports are the page's own modules, one copy of each",
    inputs.filter((path) => /platform\/lib\/registry\.ts$/.test(path))
      .length === 1 &&
      inputs.filter((path) => /client\/lib\/reports\.ts$/.test(path)).length ===
        1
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
