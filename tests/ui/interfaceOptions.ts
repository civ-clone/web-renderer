// Interface and Theme in Options (#735). A theme's colours apply as it's chosen. A theme drawing with other interface
//  art (#1063), and an interface, load a new page from the main menu. During a game an interface waits, with a hint, as
//  reloading would lose the game; a theme with other art carries the game over to a new page (#1118), and waits with
//  the hint only where it can't be now. Both
//  show what's in use, and choosing drops the visit's `?interface=` or `?theme=`, which would otherwise outrank the
//  choice at the next load, including through the leave guard. Options is modal before a game, so it can't reload one.

// Must stay first: modules read `document` as they load.
import { document } from './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import { provideGameHandOver } from '@civ-clone/ui-client/lib/gameHandOver';
import {
  applyUiTheme,
  currentUiTheme,
  registerTheme,
  uiThemeFrom,
} from '@civ-clone/ui-widgets/lib/theme';
import {
  installTilesets,
  registerTileset,
} from '@civ-clone/ui-assets/lib/tilesets';
import validateDescriptor from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import civ1Json from '@civ-clone/ui-tileset-civ1/civ1.json';
import {
  applyInterface,
  chosenInterface,
  interfaceMode,
  interfaces,
  registerInterface,
} from '@civ-clone/ui-platform/lib/interfaceMode';
import {
  interfaceRows,
  themeRows,
} from '@civ-clone/ui-menus/components/GameOptions';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import forgetVisitParam, {
  withoutForgottenParams,
} from '@civ-clone/ui-platform/lib/forgetVisitParam';
import GameOptions, {
  assetsRow,
} from '@civ-clone/ui-menus/components/GameOptions';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import {
  allowLeaving,
  guardLeaving,
} from '@civ-clone/ui-component-window/leaveGuard';
import i18next from 'i18next';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';
import setOptionDefaults from '@civ-clone/ui-game/app/options';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}
    expected: ${JSON.stringify(expected)}
    actual:   ${JSON.stringify(actual)}`
    );
  }
};

// The page's address, for what `forgetVisitParam` does to it.
const page = {
    location: { href: 'https://civ.one/?interface=new&theme=slate&debug=1' },
    history: {
      state: { leaveGuard: true },
      replaceState: (state: unknown, _title: string, url: URL) => {
        page.location.href = url.toString();
        page.states.push(state);
      },
    },
    states: [] as unknown[],
  },
  visit = (search: string) => {
    page.location.href = `https://civ.one/${search}`;
  },
  choose = (select: HTMLSelectElement, value: string) => {
    select
      .querySelectorAll('option')
      .forEach((option) =>
        option.toggleAttribute('selected', option.value === value)
      );
    select.dispatchEvent(new (globalThis as any).Event('change'));
  },
  root = (document as unknown as Document).documentElement;

Object.assign(globalThis, {
  window: Object.assign(globalThis.window ?? {}, page),
});

(async () => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  addFormatters(i18next);
  await import('./lib/strings');
  setOptionDefaults();

  // Stored options only come back for the keys given a default, so these must have one.
  expect(
    'both have a default: no theme is the one the interface comes with (#824)',
    [options.get('interface'), options.get('uiTheme')],
    ['modern', '']
  );

  // Which theme a page load uses.
  expect(
    'the option by default',
    uiThemeFrom(null, 'civ1-classic'),
    'civ1-classic'
  );
  expect(
    'the visit over the option',
    uiThemeFrom('slate', 'civ1-classic'),
    'slate'
  );
  expect(
    'a bad visit falls to the option',
    uiThemeFrom('x', 'civ1-classic'),
    'civ1-classic'
  );
  expect('and with neither, slate', uiThemeFrom('x', 7), 'slate');

  // The Theme row.
  {
    applyUiTheme('slate', root);

    let reloads = 0;

    const [row, hint] = themeRows(false, () => reloads++),
      select = row.querySelector('select') as HTMLSelectElement;

    expect('it shows the theme in use', select.value, 'slate');
    expect(
      'and offers both, by name',
      [...select.querySelectorAll('option')].map((item) => item.textContent),
      ['Slate and brass', 'Civ1 classic']
    );

    visit('?theme=slate&debug=1');
    choose(select, 'civ1-classic');

    expect('choosing applies at once', currentUiTheme(root), 'civ1-classic');
    expect(
      "with no reload or hint, as both draw with Civ1's art (#1063)",
      [reloads, hint!.hidden],
      [0, true]
    );
    expect('and is kept', options.get('uiTheme'), 'civ1-classic');
    expect(
      'and the visit no longer outranks it, leaving the rest',
      page.location.href,
      'https://civ.one/?debug=1'
    );
    expect(
      'the history entry keeps its state',
      page.states.at(-1),
      page.history.state
    );
  }

  // A theme drawing with other interface art loads a new page (#1063), as its icons are drawn already, after setting
  //  it and forgetting the visit's.
  {
    registerTileset(
      validateDescriptor({
        ...JSON.parse(JSON.stringify(civ1Json)),
        id: 'other-art',
        storage: { prefix: './assets/other-art/', ext: '.png' },
      })
    );
    installTilesets({ 'other-art': { complete: true, metadata: null } });
    registerTheme({
      id: 'other-art-theme',
      name: 'Other art',
      art: ['other-art', 'civ1'],
    });
    applyUiTheme('slate', root);

    let reloads = 0,
      // What the page had been told when it reloaded.
      atReload: unknown[] = [];

    const [row] = themeRows(false, () => {
        reloads++;
        atReload = [
          currentUiTheme(root),
          options.get('uiTheme'),
          page.location.href,
        ];
      }),
      select = row.querySelector('select') as HTMLSelectElement;

    visit('?theme=slate');
    choose(select, 'other-art-theme');

    expect('choosing a theme with other art reloads, once', reloads, 1);
    expect(
      'once the theme is applied, kept and the visit forgotten',
      atReload,
      ['other-art-theme', 'other-art-theme', 'https://civ.one/']
    );
  }

  // During a game, a theme with other art applies its colours, and its art waits for the next load, saying so.
  {
    applyUiTheme('slate', root);

    let reloads = 0;

    const [row, hint] = themeRows(true, () => reloads++),
      select = row.querySelector('select') as HTMLSelectElement;

    expect('in a game the hint starts hidden', hint.hidden, true);

    visit('?theme=slate');
    choose(select, 'other-art-theme');

    expect(
      'choosing a theme with other art applies its colours, and is kept',
      [currentUiTheme(root), options.get('uiTheme'), page.location.href],
      ['other-art-theme', 'other-art-theme', 'https://civ.one/']
    );
    expect('without a reload, which would lose the game', reloads, 0);
    expect('and the hint says the art waits', hint.hidden, false);

    choose(select, 'civ1-classic');

    expect(
      "choosing one with the page's art hides it again",
      [currentUiTheme(root), hint.hidden, reloads],
      ['civ1-classic', true, 0]
    );

    applyUiTheme('other-art-theme', root);

    expect(
      'and Options opened again after choosing other art says so at once',
      themeRows(true)[1]!.hidden,
      false
    );
  }

  // During a game that can be carried over to a new page (#1118), a theme with other art hands it over, saved and
  //  loaded again, rather than waiting for the next load; where it can't be now (waiting for the turn), it waits.
  {
    applyUiTheme('slate', root);

    let reloads = 0,
      handOvers = 0,
      canHandOver = true;

    provideGameHandOver((): boolean => {
      handOvers++;

      return canHandOver;
    });

    const [row, hint] = themeRows(true, () => reloads++),
      select = row.querySelector('select') as HTMLSelectElement;

    choose(select, 'other-art-theme');

    expect(
      'a theme with other art hands the game over, with no hint and no reload of its own',
      [currentUiTheme(root), handOvers, hint.hidden, reloads],
      ['other-art-theme', 1, true, 0]
    );

    choose(select, 'civ1-classic');

    expect("one with the page's art hands nothing over", handOvers, 1);

    canHandOver = false;
    choose(select, 'other-art-theme');

    expect(
      "where it can't be handed over now, the art waits, saying so",
      [handOvers, hint.hidden, reloads],
      [2, false, 0]
    );

    provideGameHandOver(null);
    applyUiTheme('slate', root);
  }

  // Interface from the main menu: a new page at once.
  {
    applyInterface('modern', 'classic', root);
    visit('?interface=new');

    let reloads = 0;

    const [row, hint] = interfaceRows(false, () => reloads++),
      select = row.querySelector('select') as HTMLSelectElement;

    expect('a visit shows what is in use', select.value, 'modern');
    expect('with no hint', hint.hidden, true);

    choose(select, 'classic');

    expect(
      'choosing keeps it, drops the visit and loads',
      [options.get('interface'), page.location.href, reloads],
      ['classic', 'https://civ.one/', 1]
    );
  }

  // Interface during a game: the page stays, and says when it changes.
  {
    applyInterface(null, 'classic', root);
    visit('');

    let reloads = 0;

    const [row, hint] = interfaceRows(true, () => reloads++),
      select = row.querySelector('select') as HTMLSelectElement;

    choose(select, 'modern');

    expect(
      'choosing keeps it and leaves the game alone',
      [options.get('interface'), reloads, interfaceMode()],
      ['modern', 0, 'classic']
    );
    expect('saying when it changes', hint.hidden, false);
    expect('the next load uses it', chosenInterface(), 'modern');

    const [againRow, againHint] = interfaceRows(true, () => reloads++);

    expect(
      'Options opened again shows the choice and the hint',
      [
        (againRow.querySelector('select') as HTMLSelectElement).value,
        againHint.hidden,
      ],
      ['modern', false]
    );

    choose(select, 'classic');

    expect('going back takes the hint away', hint.hidden, true);
  }

  // A manifest may come from outside: what it says stays text.
  {
    const hostile = '"><img src=x onerror=alert(1)>';

    registerInterface({
      ...interfaces()[0],
      id: hostile,
      name: `<b>${hostile}</b>`,
    });

    const [row] = interfaceRows(true),
      select = row.querySelector('select') as HTMLSelectElement,
      option = [
        ...select.querySelectorAll('option'),
      ].pop() as HTMLOptionElement;

    expect(
      'a manifest cannot add markup to Options',
      [row.querySelectorAll('img, b').length, option.value, option.textContent],
      [0, hostile, `<b>${hostile}</b>`]
    );
  }

  // With nothing to forget, the address is left alone.
  {
    const before = page.states.length;

    visit('?debug=1');
    forgetVisitParam('theme');

    expect('no change to history', page.states.length, before);
  }

  // Back during a game lands on the entry beneath, which still holds the setting: the guard's new entry must not.
  {
    const pushed: string[] = [];

    expect(
      'a forgotten setting is left off other addresses, leaving the rest',
      withoutForgottenParams('https://civ.one/?theme=slate&debug=1'),
      'https://civ.one/?debug=1'
    );

    Object.assign(globalThis, {
      location: { href: 'https://civ.one/?interface=new&debug=1' },
      history: {
        pushState: (_state: unknown, _title: string, url: string) =>
          pushed.push(url),
      },
    });

    guardLeaving(() => ({ on: () => {} }));
    allowLeaving();

    expect('the guard entry leaves it off', pushed, [
      'https://civ.one/?debug=1',
    ]);
  }

  // Options is modal before a game, so what it opens has to be too, or it would open behind it.
  {
    const row = assetsRow();

    (row.querySelector('button') as HTMLButtonElement).click();

    const opened = [
      ...(document as unknown as Document).querySelectorAll('.library'),
    ]
      .pop()
      ?.closest('dialog');

    expect(
      'Art and sound opens over Options',
      opened?.classList.contains('modal'),
      true
    );

    opened?.remove();
  }

  // In a game Options isn't modal, so its button could be pressed again: the library open is brought forward instead.
  {
    const row = assetsRow(true),
      press = (): void =>
        (row.querySelector('button') as HTMLButtonElement).click();

    press();
    press();

    const libraries = [
      ...(document as unknown as Document).querySelectorAll('.library'),
    ];

    expect(
      'in a game, pressed twice, it opens one library, not modal, named for choosing',
      [
        libraries.length,
        libraries[0]?.closest('dialog')?.classList.contains('modal'),
        row.querySelector('button')?.textContent,
      ],
      [1, false, 'Choose…']
    );

    libraries.forEach((library) => library.closest('dialog')?.remove());
  }

  // Brought forward, it stays where it was scrolled to (#2172): by `moveBefore` where the browser has it, and else put
  //  back, as taking it out of the page scrolls it to the top, which the DOM here is made to do.
  {
    const row = assetsRow(true),
      press = (): void =>
        (row.querySelector('button') as HTMLButtonElement).click();

    press();

    const dialog = (document as unknown as Document)
        .querySelector('.library')!
        .closest('dialog') as HTMLDialogElement,
      parent = dialog.parentElement as HTMLElement & {
        moveBefore?: (node: Node, child: Node | null) => void;
      },
      body = dialog.querySelector('.body') as HTMLElement,
      append = parent.append.bind(parent),
      moved: unknown[] = [];

    parent.append = (...nodes: (Node | string)[]): void => {
      append(...nodes);
      body.scrollTop = 0;
    };

    // Options opened since, over it.
    append(document.createElement('dialog'));
    body.scrollTop = 120;
    press();

    const restored = [body.scrollTop, parent.lastElementChild === dialog];

    parent.moveBefore = (node: Node, child: Node | null): void =>
      void moved.push(node === dialog, child);
    press();

    expect(
      'brought forward, the library stays where it was scrolled to: moved without leaving the page where the browser can',
      [restored, moved, body.scrollTop],
      [[120, true], [true, null], 120]
    );

    delete parent.moveBefore;
    parent.append = append;

    // One left open from a game isn't the one Options before a game asks for.
    (assetsRow().querySelector('button') as HTMLButtonElement).click();

    const open = [
      ...(document as unknown as Document).querySelectorAll('.library'),
    ].map((library) => library.closest('dialog')!.classList.contains('modal'));

    expect(
      'a library opened in a game isn’t reused before one: it’s closed, and a modal one opened',
      open,
      [true]
    );

    document
      .querySelectorAll('dialog')
      .forEach((left: Element) => left.remove());
  }

  // The Assets row says whether Civilization II's map art is complete, once any is imported (#97), as its import
  //  does.
  {
    const store = assetStore as any,
      saved = {
        importedCount: store.importedCount,
        hasAllAssets: store.hasAllAssets,
        missingAssets: store.missingAssets,
        readMetadata: store.readMetadata,
      },
      statusOf = async (civ2Missing: string[] | null): Promise<string> => {
        store.importedCount = async (pack?: { id: string }) =>
          pack?.id === 'civ2' ? (civ2Missing === null ? 0 : 5) : 289;
        store.hasAllAssets = async () => true;
        store.missingAssets = async (pack?: { id: string }) =>
          pack?.id === 'civ2'
            ? (civ2Missing ?? []).map((name) => `./assets/civ2/${name}.png`)
            : [];
        store.readMetadata = async () =>
          civ2Missing === null
            ? null
            : {
                // No anchors yet: UNITS.GIF and CITIES.GIF give them.
                anchors: {},
                colours: { flag: [], 'flag-2': [] },
              };

        const row = assetsRow();

        await new Promise((resolve) => setTimeout(resolve, 10));

        return row.querySelector('.status')?.textContent ?? '';
      };

    expect(
      "the Assets row: Civ1's alone says nothing of Civ2's; with some of Civ2's, the sheets still to import",
      [await statusOf(null), await statusOf(['terrain/coast/n-011'])],
      [
        'Civilization assets imported · 289 sprites',
        'Civilization assets imported · 289 sprites · Civilization II’s map art is not complete yet: add TERRAIN2.GIF, UNITS.GIF, and CITIES.GIF to draw the isometric map with it.',
      ]
    );

    Object.assign(store, saved);
  }

  // Interface reloads from the main menu, so Options there must close before a game can start.
  {
    const beforeGame = new GameOptions(null),
      inGame = new GameOptions({
        scale: () => 2,
        zoom: () => 2,
        lockVerticalEdges: () => false,
      } as unknown as MapPortal);

    expect(
      'Options is modal only before a game',
      [
        beforeGame.element().classList.contains('modal'),
        inGame.element().classList.contains('modal'),
      ],
      [true, false]
    );

    beforeGame.close();
    inGame.close();
  }

  if (failures.length) {
    process.stderr.write(
      `FAIL interfaceOptions\n${failures
        .map((failure) => `  ${failure}`)
        .join('\n')}\n`
    );
    process.exit(1);
  }

  console.log(`PASS interfaceOptions (${checks} checks)`);
})();
