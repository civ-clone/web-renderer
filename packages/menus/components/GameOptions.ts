import {
  GameOptionId,
  PageOptionId,
  gameOptions,
  optionScreen,
  optionValue,
} from '@civ-clone/ui-client/lib/gameOptions';
import optionRows, { StopOnClose, choiceRow, flagRow } from '../lib/optionRows';
import {
  applyColourScheme,
  currentUiTheme,
  uiThemes,
} from '@civ-clone/ui-widgets/lib/theme';
import chooseUiTheme, {
  THEME_CHOICE,
  themeChangesArt,
} from '../lib/chooseUiTheme';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import LibraryWindow from './LibraryWindow';
import optionTabs, { forgetOptionTab } from '../lib/optionTabs';
import Window from '@civ-clone/ui-component-window/Window';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { packImports } from '@civ-clone/ui-assets/lib/packImports';
import { button } from '@civ-clone/ui-component-button/button';
import {
  ZOOM_STEP,
  defaultZoom,
  interfaceTileset,
  mapTileset,
  zoomFor,
  zoomOption,
  zoomRange,
} from '@civ-clone/ui-assets/lib/tilesets';
import { h } from '@civ-clone/ui-widgets/lib/html';
import {
  interfaces,
  InterfaceMode,
  chooseInterface,
  chosenInterface,
  interfaceMode,
} from '@civ-clone/ui-platform/lib/interfaceMode';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';
import { hasWebGL2, map3dHere } from '@civ-clone/ui-client/lib/map3dChoice';
import { handOverGame } from '@civ-clone/ui-client/lib/gameHandOver';
import { s } from '@dom111/element';
import { soundChanged } from '@civ-clone/ui-assets/lib/soundGain';
import forgetVisitParam from '@civ-clone/ui-platform/lib/forgetVisitParam';
import { t } from 'i18next';

// The library this row last opened, brought to the front rather than opened twice: Options isn't modal in a game.
let library: LibraryWindow | null = null;

// Moves `element` to be the last of its siblings, keeping where it's scrolled to (#2172). `moveBefore` keeps all of its
//  state; a browser without it takes the element out of the page and back, which scrolls it to the top.
const bringForward = (element: HTMLElement): void => {
  const parent = element.parentElement as
    | (HTMLElement & {
        moveBefore?: (node: Node, child: Node | null) => void;
      })
    | null;

  if (parent === null) {
    return;
  }

  if (typeof parent.moveBefore === 'function') {
    parent.moveBefore(element, null);

    return;
  }

  const body = element.querySelector('.body'),
    scrolled = body?.scrollTop ?? 0;

  parent.append(element);

  if (body !== null) {
    body.scrollTop = scrolled;
  }
};

/**
 * The Assets row: "Civilization assets imported · 289 sprites" or "Civilization assets not imported" (an upgrade on
 *  civ.one's own art since #1063), what each other set says of its import, such as whether its map art is complete
 *  once any is imported (#97), and the library of art and sound (#1063).
 */
export const assetsRow = (inGame: boolean = false): HTMLElement => {
  const status = s(
      `<span class="status">${t('GameOptions.assets-checking')}</span>`
    ),
    row = s(
      `<div class="assets"></div>`,
      s(`<span>${t('GameOptions.assets')}</span>`),
      status,
      h(
        button(
          t(inGame ? 'GameOptions.library-in-game' : 'GameOptions.library')
        ),
        {
          // Over Options, which is modal before a game: a window that isn't would open behind it. During one, it opens
          //  as Options does (#1118).
          click: () => {
            if (library !== null && library.element().isConnected) {
              const element = library.element();

              // Only one opened as this one would be: in a game it's not modal and imports nothing (#2172).
              if (element.classList.contains('modal') !== inGame) {
                // Last among its siblings, so drawn over Options, which can have opened since, then given the focus. A
                //  modal one is already on top, and moving it would take it out of the top layer.
                if (!element.classList.contains('modal')) {
                  bringForward(element);
                }

                element.focus();

                return;
              }

              library.close();
            }

            library = new LibraryWindow({ modal: !inGame }, { inGame });
          },
        }
      )
    );

  // Civilization's art, the pack registered as the interface's, whatever the theme draws with.
  const civ1 = interfaceTileset();

  void assetStore
    .importedCount(civ1)
    .then(async (count): Promise<void> => {
      const imported = (await assetStore.hasAllAssets(civ1))
          ? t('GameOptions.assets-imported', {
              count,
              tileset: civ1.name,
            })
          : t('GameOptions.assets-missing', { tileset: civ1.name }),
        // What each set has to say of its import (#97), as its import window says it as it opens: nothing from a set
        //  whose status can't be read.
        packs = await Promise.all(
          packImports().map(
            async (pack): Promise<string[]> =>
              (await pack.status?.().catch((): null => null))?.lines ?? []
          )
        );

      status.textContent = [imported, ...packs.flat()].join(' · ');
    })
    // The store can't be read: there's nothing to say about it, rather than "Checking…" for good.
    .catch((): void => {
      status.textContent = '';
    });

  return row;
};

/**
 * Sound and Sound volume (#126): Civilization's music, which needs an imported ASOUND.CVL. Without one they're disabled,
 *  with a hint saying what to import. A change is heard at once.
 */
export const soundRows = (stopOnClose: StopOnClose): HTMLElement[] => {
  const { max, min, step } = gameOptions.soundVolume,
    soundRow = flagRow('sound', stopOnClose, soundChanged),
    on = soundRow.querySelector<HTMLInputElement>('input')!,
    volume = s<HTMLInputElement>(
      `<input type="range" min="${min}" max="${max}" step="${step}" disabled value="${optionValue(
        'soundVolume'
      )}">`
    ),
    hint = s<HTMLParagraphElement>(
      `<p class="hint" hidden>${t('GameOptions.sound-unavailable', {
        file: 'ASOUND.CVL',
      })}</p>`
    ),
    // How far along the track the thumb is, 0 to 1, for the theme to fill it to (#739).
    fill = (): void =>
      volume.style.setProperty(
        '--fill',
        String((Number(volume.value) - min) / (max - min))
      );

  on.disabled = true;
  fill();

  void assetStore
    .hasSoundDriver()
    .catch((): boolean => false)
    .then((available): void => {
      on.disabled = !available;
      volume.disabled = !available;
      hint.hidden = available;
    });

  return [
    soundRow,
    s(
      `<label>${t('GameOptions.sound-volume')}</label>`,
      h(volume, {
        input: () => {
          fill();
          options.set('soundVolume', Number(volume.value));
          soundChanged();
        },
      })
    ),
    hint,
  ];
};

/**
 * The map's zoom (#1063): a slider in tenths from the smallest of the game's set's scales to its largest, each set's
 *  kept apart (`zoomOption`), and what it's at. Other art chosen for the map while it's open (#1118) brings its own
 *  range and zoom, until `stopOnClose`'s stop is called.
 */
export const zoomRow = (
  portal: MapPortal | null | undefined,
  stopOnClose: StopOnClose
): HTMLElement[] => {
  let tileset = mapTileset();

  const slider = s<HTMLInputElement>(
      `<input type="range" step="${ZOOM_STEP}">`
    ),
    // Hidden from a screen reader, which hears the slider's own `aria-valuetext`: inside the label, it would be part of
    //  the slider's name.
    shown = s<HTMLOutputElement>('<output aria-hidden="true"></output>'),
    // How far along the track the thumb is, 0 to 1, for the theme to fill it to (#739), and the zoom it's at.
    show = (zoom: number): void => {
      const { min, max } = zoomRange(tileset);

      slider.style.setProperty(
        '--fill',
        String(max > min ? (zoom - min) / (max - min) : 1)
      );
      shown.textContent = t('GameOptions.zoom-value', {
        zoom: zoom.toFixed(1),
      });
      // Read out as "1.4×" rather than "1.4".
      slider.setAttribute('aria-valuetext', shown.textContent);
    },
    // The set's range, and the zoom it's at.
    follow = (): void => {
      const { min, max } = zoomRange(tileset),
        current = zoomFor(
          tileset,
          options.get(
            zoomOption(tileset),
            portal?.zoom() ?? defaultZoom(tileset)
          )
        );

      // As attributes, the range's own, and the value as the slider's too, which one dragged no longer takes from its
      //  attribute.
      slider.setAttribute('min', String(min));
      slider.setAttribute('max', String(max));
      slider.setAttribute('value', String(current));
      slider.value = String(current);

      show(current);
    };

  follow();

  stopOnClose(
    options.onChange((key): void => {
      if (key.startsWith('tileset.') && mapTileset().id !== tileset.id) {
        tileset = mapTileset();

        follow();
      }
    })
  );

  return [
    s(
      `<label>${t('GameOptions.zoom')}</label>`,
      h(slider, {
        input: () => show(zoomFor(tileset, Number(slider.value))),
        // Once it's let go, or each step on the keyboard: redrawn at every step of a drag, a large map would lag.
        change: () => {
          const zoom = zoomFor(tileset, Number(slider.value));

          show(zoom);
          options.set(zoomOption(tileset), zoom);
          portal?.setZoom(zoom);
        },
      }),
      shown
    ),
  ];
};

/**
 * Map: 2D or 3D (docs/3d-renderer-plan.md M7), kept as it's chosen. What's drawn keeps its picture, so the other map
 *  takes a new page: from the main menu it loads at once, and during a game the game is handed over to one (#1118), or
 *  where it can't be now (waiting for the turn, or a game being watched), the map waits for the next load, with a hint
 *  saying so, as the theme's art does. A browser that can't draw the 3D map isn't offered it, unless it's chosen
 *  already (the browser's changed since), so it can be chosen back.
 */
export const mapRows = (
  inGame: boolean,
  {
    reload = () => window.location.reload(),
    handOver = handOverGame,
    here = map3dHere,
    webgl2 = hasWebGL2,
  }: {
    reload?: () => void;
    handOver?: () => boolean;
    // Whether this page draws on the 3D map.
    here?: () => boolean;
    webgl2?: () => boolean;
  } = {}
): HTMLElement[] => {
  const current = optionValue('map');

  if (current === '2d' && !webgl2()) {
    return [];
  }

  const waits = (choice: string): boolean =>
      inGame && (choice === '3d') !== here(),
    hint = s<HTMLParagraphElement>(
      `<p class="hint"${waits(current) ? '' : ' hidden'}>${t(
        'GameOptions.map-next-load'
      )}</p>`
    );

  return [
    choiceRow('map', (choice) => {
      if (!inGame) {
        reload();

        return;
      }

      // Back to the map this page draws on: nothing to hand over.
      hint.hidden = !waits(choice) || handOver();
    }),
    hint,
  ];
};

/**
 * Interface (#735). Everything is put together for one interface as the page loads, so a change needs a new page: it
 *  loads at once from the main menu, and during a game the choice waits for the next load, with a hint saying so, as
 *  reloading would lose the game. Choosing also drops the visit's `?interface=`, which would otherwise outrank it.
 */
export const interfaceRows = (
  inGame: boolean,
  reload: () => void = () => window.location.reload()
): HTMLElement[] => {
  const current = chosenInterface(),
    // A manifest may come from outside, so what it says is never treated as markup.
    select = s<HTMLSelectElement>(
      '<select></select>',
      ...interfaces().map(({ id, name }) => {
        const option = s<HTMLOptionElement>('<option></option>');

        option.value = id;
        option.textContent = t(name);
        option.toggleAttribute('selected', id === current);

        return option;
      })
    ),
    hint = s<HTMLParagraphElement>(
      `<p class="hint"${current === interfaceMode() ? ' hidden' : ''}>${t(
        'GameOptions.interface-next-load'
      )}</p>`
    );

  return [
    s(
      `<label>${t('GameOptions.interface')}</label>`,
      h(select, {
        change: () => {
          const choice = select.value as InterfaceMode;

          options.set('interface', choice);
          chooseInterface(choice);
          forgetVisitParam('interface');

          if (!inGame) {
            reload();

            return;
          }

          hint.hidden = choice === interfaceMode();
        },
      })
    ),
    hint,
  ];
};

export { themeChangesArt };

// For tests: Options opens on its first tab again.
export { forgetOptionTab };

/**
 * Theme (#735), applied as it's chosen (`chooseUiTheme`), as the library's Use does. A theme drawing with other
 *  interface art than the page's needs a new page (#1063): from the main menu it loads at once, as after an import,
 *  and during a game its colours apply at once and its art waits for the next load, with a hint saying so, as
 *  reloading would lose the game (as `interfaceRows`).
 */
export const themeRows = (
  inGame: boolean,
  reload: () => void = () => window.location.reload()
): HTMLElement[] => {
  const current = currentUiTheme(),
    // The interfaces that bring them register them (#861), so what one says is never treated as markup either.
    select = s<HTMLSelectElement>(
      `<select class="${THEME_CHOICE}"></select>`,
      ...uiThemes().map(({ id, name }) => {
        const option = s<HTMLOptionElement>('<option></option>');

        option.value = id;
        option.textContent = t(name);
        option.toggleAttribute('selected', id === current);

        return option;
      })
    ),
    hint = s<HTMLParagraphElement>(
      `<p class="hint"${themeChangesArt(current) ? '' : ' hidden'}>${t(
        'GameOptions.theme-art-next-load'
      )}</p>`
    );

  return [
    s(
      `<label>${t('GameOptions.theme')}</label>`,
      h(select, {
        change: () => {
          hint.hidden = !chooseUiTheme(select.value, { inGame, reload });
        },
      })
    ),
    hint,
  ];
};

export class GameOptions extends Window {
  // The map's options take effect as they are changed, so the window is given the portal to apply them to. From the
  //  main menu there's no game yet (#749): the map's options are kept for the next one.
  constructor(portal: MapPortal | null) {
    // What stops listening once the window has closed: the zoom following the map's art (#1118), say.
    const stops: Array<() => void> = [],
      stopOnClose: StopOnClose = (stop) => void stops.push(stop),
      inGame = portal !== null,
      // What the page says of its own, or does as well as keeping the option.
      ownRows: {
        [id in GameOptionId | PageOptionId]?: () => HTMLElement[];
      } = {
        map: () => mapRows(inGame),
        zoom: () => zoomRow(portal, stopOnClose),
        lockVerticalEdges: () => [
          flagRow('lockVerticalEdges', stopOnClose, (on) =>
            portal?.setLockVerticalEdges(on)
          ),
        ],
        interface: () => interfaceRows(inGame),
        uiTheme: () => themeRows(inGame),
        colourScheme: () => [choiceRow('colourScheme', applyColourScheme)],
        // Both together, as neither does anything without the sound driver.
        sound: () => soundRows(stopOnClose),
        soundVolume: () => [],
        // Whether the tileset's sprites are imported, and the library, which only Options opens, under either
        //  interface (#749, #1063, #1118). During a game it imports nothing, as an import goes back to the main menu.
        library: () => [
          s(
            `<p class="hint">${t(
              inGame
                ? 'GameOptions.art-and-sound-hint-in-game'
                : 'GameOptions.art-and-sound-hint'
            )}</p>`
          ),
          assetsRow(inGame),
        ],
      };

    super(
      t('GameOptions.title'),
      s(
        `<div></div>`,
        ...optionTabs(
          t('GameOptions.title'),
          optionScreen.map(({ id: tab, options: shown }) => ({
            id: tab,
            label: t(`GameOptions.tab.${tab}`),
            rows: shown.flatMap(
              (id) =>
                ownRows[id]?.() ?? optionRows(id as GameOptionId, stopOnClose)
            ),
          }))
        )
      ),
      // From the main menu it must be closed before a game can start: its Interface reloads the page, and an import
      //  draws the menu again, which they only do with no game to lose.
      { modal: !inGame }
    );

    this.addClass('game-options');

    this.on('close', (): void => stops.forEach((stop) => stop()));
  }
}

export default GameOptions;
