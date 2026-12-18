import { AUTOSAVE_CHOICES } from '@civ-clone/ui-client/lib/browserSaves';
import {
  COLOUR_SCHEMES,
  applyColourScheme,
  currentUiTheme,
  uiThemes,
} from '@civ-clone/ui-widgets/lib/theme';
import chooseUiTheme, {
  THEME_CHOICE,
  themeChangesArt,
} from '../lib/chooseUiTheme';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import { UNIT_MARKER_CHOICES } from '@civ-clone/ui-map/components/Map/UnitMarker';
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
  hasFeature,
  interfaces,
  InterfaceMode,
  chooseInterface,
  chosenInterface,
  interfaceMode,
} from '@civ-clone/ui-platform/lib/interfaceMode';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';
import {
  MAP3D_GRID_OPTION,
  COLOURS,
  coloursFor,
  MAP3D_COLOURS_OPTION,
  MAP3D_QUALITY_OPTION,
  QUALITIES,
  qualityFor,
  MAP3D_RIVALS_WALK_OPTION,
  MAP3D_UNIT_SIZE_OPTION,
  MAP3D_WALKS_OPTION,
  UNIT_SIZES,
  WALK_SPEEDS,
  MAP_CHOICES,
  MAP_OPTION,
  mapFor,
  unitSizeFor,
  walkSpeedFor,
} from '@civ-clone/ui-client/lib/map3dOptions';
import {
  hasWebGL2,
  map3dHere,
  map3dOptionsApply,
} from '@civ-clone/ui-client/lib/map3dChoice';
import {
  TILE_ICONS_OPTION,
  onTileIconsChanged,
  tileIconsShown,
} from '@civ-clone/ui-client/lib/tileIcons';
import { hasTileMarks } from '@civ-clone/ui-client/lib/tileMarks';
import { handOverGame } from '@civ-clone/ui-client/lib/gameHandOver';
import { s } from '@dom111/element';
import { soundChanged } from '@civ-clone/ui-assets/lib/soundGain';
import forgetVisitParam from '@civ-clone/ui-platform/lib/forgetVisitParam';
import { t } from 'i18next';

// The library this row last opened, brought to the front rather than opened twice: Options isn't modal in a game.
let library: LibraryWindow | null = null;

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

              // Last among its siblings, so drawn over Options, which can have opened since, then given the focus. A
              //  modal one is already on top, and moving it would take it out of the top layer.
              if (!element.classList.contains('modal')) {
                element.parentElement?.append(element);
              }

              element.focus();

              return;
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
export const soundRows = (): HTMLElement[] => {
  const on = s<HTMLInputElement>(
      `<input type="checkbox" disabled${
        options.get('sound', true) ? ' checked' : ''
      }>`
    ),
    volume = s<HTMLInputElement>(
      `<input type="range" min="0" max="100" step="5" disabled value="${options.get(
        'soundVolume',
        70
      )}">`
    ),
    hint = s<HTMLParagraphElement>(
      `<p class="hint" hidden>${t('GameOptions.sound-unavailable', {
        file: 'ASOUND.CVL',
      })}</p>`
    ),
    // How far along the track the thumb is, 0 to 1, for the theme to fill it to (#739).
    fill = (): void =>
      volume.style.setProperty('--fill', String(Number(volume.value) / 100));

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
    s(
      `<label>${t('GameOptions.sound')}</label>`,
      h(on, {
        change: () => {
          options.set('sound', on.checked);
          soundChanged();
        },
      })
    ),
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
  stopOnClose: (stop: () => void) => void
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
 * How big the 3D map draws its units, on the 3D map only (docs/3d-renderer.md §6.2): a
 *  slider from half as big as the map draws them to half as big again, and the size it's at. The map draws them again
 *  once it's let go.
 */
export const unitSizeRow = (
  map3d: boolean = map3dOptionsApply()
): HTMLElement[] => {
  if (!map3d) {
    return [];
  }

  const slider = s<HTMLInputElement>(
      `<input type="range" min="${UNIT_SIZES.min}" max="${UNIT_SIZES.max}" step="${UNIT_SIZES.step}">`
    ),
    // Hidden from a screen reader, which hears the slider's own `aria-valuetext`, as the zoom's is.
    shown = s<HTMLOutputElement>('<output aria-hidden="true"></output>'),
    show = (size: number): void => {
      slider.style.setProperty(
        '--fill',
        String((size - UNIT_SIZES.min) / (UNIT_SIZES.max - UNIT_SIZES.min))
      );
      shown.textContent = t('GameOptions.unit-size-value', {
        size: String(size),
      });
      slider.setAttribute('aria-valuetext', shown.textContent);
    },
    current = unitSizeFor(options.get(MAP3D_UNIT_SIZE_OPTION, 1));

  slider.setAttribute('value', String(current));
  slider.value = String(current);
  show(current);

  return [
    s(
      `<label>${t('GameOptions.unit-size')}</label>`,
      h(slider, {
        input: () => show(unitSizeFor(Number(slider.value))),
        change: () => {
          const size = unitSizeFor(Number(slider.value));

          show(size);
          options.set(MAP3D_UNIT_SIZE_OPTION, size);
        },
      }),
      shown
    ),
  ];
};

/**
 * How the 3D map's units move from square to square, and whether other players' are shown moving, on the 3D map only
 *  (docs/3d-renderer.md §8.2). The map reads them at each move.
 */
export const walkRows = (
  map3d: boolean = map3dOptionsApply()
): HTMLElement[] => {
  if (!map3d) {
    return [];
  }

  const current = walkSpeedFor(options.get(MAP3D_WALKS_OPTION, 'normal')),
    select = s<HTMLSelectElement>(
      `<select>${WALK_SPEEDS.map(
        (speed) =>
          `<option value="${speed}"${speed === current ? ' selected' : ''}>${t(
            `GameOptions.walks-choice.${speed}`
          )}</option>`
      ).join('')}</select>`
    ),
    rivals = s<HTMLInputElement>(
      `<input type="checkbox"${
        options.get(MAP3D_RIVALS_WALK_OPTION, true) ? ' checked' : ''
      }>`
    );

  return [
    s(
      `<label>${t('GameOptions.walks')}</label>`,
      h(select, {
        change: () =>
          options.set(MAP3D_WALKS_OPTION, walkSpeedFor(select.value)),
      })
    ),
    s(
      `<label>${t('GameOptions.rivals-walk')}</label>`,
      h(rivals, {
        change: () => options.set(MAP3D_RIVALS_WALK_OPTION, rivals.checked),
      })
    ),
  ];
};

/**
 * How much the 3D map draws, on the 3D map only (docs/3d-renderer.md §9.4): everything, as it comes, or less, for a
 *  machine that can't keep up. The map draws so as it's changed.
 */
export const qualityRows = (
  map3d: boolean = map3dOptionsApply()
): HTMLElement[] => {
  if (!map3d) {
    return [];
  }

  const current = qualityFor(options.get(MAP3D_QUALITY_OPTION, 'high')),
    select = s<HTMLSelectElement>(
      `<select>${QUALITIES.map(
        (quality) =>
          `<option value="${quality}"${
            quality === current ? ' selected' : ''
          }>${t(`GameOptions.quality-choice.${quality}`)}</option>`
      ).join('')}</select>`
    );

  return [
    s(
      `<label>${t('GameOptions.quality')}</label>`,
      h(select, {
        change: () =>
          options.set(MAP3D_QUALITY_OPTION, qualityFor(select.value)),
      })
    ),
  ];
};

/**
 * How the 3D map's colours are drawn, on the 3D map only (docs/3d-renderer.md §9.3): about as its art was made, as it
 *  comes, with a film's contrast, or softer. The map draws so as it's changed.
 */
export const coloursRows = (
  map3d: boolean = map3dOptionsApply()
): HTMLElement[] => {
  if (!map3d) {
    return [];
  }

  const current = coloursFor(options.get(MAP3D_COLOURS_OPTION, 'neutral')),
    select = s<HTMLSelectElement>(
      `<select>${COLOURS.map(
        (colours) =>
          `<option value="${colours}"${
            colours === current ? ' selected' : ''
          }>${t(`GameOptions.colours-choice.${colours}`)}</option>`
      ).join('')}</select>`
    );

  return [
    s(
      `<label>${t('GameOptions.colours')}</label>`,
      h(select, {
        change: () =>
          options.set(MAP3D_COLOURS_OPTION, coloursFor(select.value)),
      })
    ),
  ];
};

/**
 * Whether the 3D map draws its grid's lines, on the 3D map only (docs/3d-renderer.md §4.6): the map shows or hides
 *  them as it's changed. Its tick follows the option where it's changed elsewhere, as `g` on the map does with Options
 *  still open, until `stopOnClose`'s stop is called.
 */
export const gridRows = (
  map3d: boolean = map3dOptionsApply(),
  stopOnClose: (stop: () => void) => void = () => {}
): HTMLElement[] => {
  if (!map3d) {
    return [];
  }

  const shown = s<HTMLInputElement>(
    `<input type="checkbox"${
      options.get(MAP3D_GRID_OPTION, false) === true ? ' checked' : ''
    }>`
  );

  stopOnClose(
    options.onChange((key): void => {
      if (key === MAP3D_GRID_OPTION) {
        shown.checked = options.get(MAP3D_GRID_OPTION, false) === true;
      }
    })
  );

  return [
    s(
      `<label>${t('GameOptions.grid-lines')}</label>`,
      h(shown, {
        change: () => options.set(MAP3D_GRID_OPTION, shown.checked),
      })
    ),
  ];
};

/**
 * Whether every mark a game's plugins put on a tile has its icon on the map, in a game that has any. Its tick follows
 *  `v` on the map, as the grid's does `g`, until `stopOnClose`'s stop is called.
 */
export const tileIconRows = (
  stopOnClose: (stop: () => void) => void = () => {}
): HTMLElement[] => {
  if (!hasTileMarks()) {
    return [];
  }

  const shown = s<HTMLInputElement>(
    `<input type="checkbox"${tileIconsShown() ? ' checked' : ''}>`
  );

  stopOnClose(
    onTileIconsChanged((): void => {
      shown.checked = tileIconsShown();
    })
  );

  return [
    s(
      `<label>${t('GameOptions.tile-icons')}</label>`,
      h(shown, {
        change: () => options.set(TILE_ICONS_OPTION, shown.checked),
      })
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
  const current = mapFor(options.get(MAP_OPTION, '2d'));

  if (current === '2d' && !webgl2()) {
    return [];
  }

  const waits = (choice: string): boolean =>
      inGame && (choice === '3d') !== here(),
    select = s<HTMLSelectElement>(
      `<select>${MAP_CHOICES.map(
        (choice) =>
          `<option value="${choice}"${
            choice === current ? ' selected' : ''
          }>${t(`GameOptions.map-choice.${choice}`)}</option>`
      ).join('')}</select>`
    ),
    hint = s<HTMLParagraphElement>(
      `<p class="hint"${waits(current) ? '' : ' hidden'}>${t(
        'GameOptions.map-next-load'
      )}</p>`
    );

  return [
    s(
      `<label>${t('GameOptions.map')}</label>`,
      h(select, {
        change: () => {
          const choice = mapFor(select.value);

          options.set(MAP_OPTION, choice);

          if (!inGame) {
            reload();

            return;
          }

          // Back to the map this page draws on: nothing to hand over.
          hint.hidden = !waits(choice) || handOver();
        },
      })
    ),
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
    // What stops listening once the window has closed: the zoom following the map's art (#1118).
    const stops: Array<() => void> = [];

    super(
      t('GameOptions.title'),
      s(
        `<div></div>`,
        ...optionTabs(t('GameOptions.title'), [
          {
            id: 'game',
            label: t('GameOptions.tab.game'),
            rows: [
              s(
                `<label>${t('GameOptions.auto-end-turn')}</label>`,
                (() => {
                  const input = s<HTMLInputElement>(
                    `<input type="checkbox"${
                      options.get('autoEndOfTurn') ? ' checked' : ''
                    }>`
                  );

                  return h(input, {
                    change: () => options.set('autoEndOfTurn', input.checked),
                  });
                })()
              ),
              s(
                `<label>${t('GameOptions.show-help')}</label>`,
                (() => {
                  const input = s<HTMLInputElement>(
                    `<input type="checkbox"${
                      options.get('showHelp', true) ? ' checked' : ''
                    }>`
                  );

                  return h(input, {
                    change: () => options.set('showHelp', input.checked),
                  });
                })()
              ),
              s(
                `<label>${t('GameOptions.autosave')}</label>`,
                (() => {
                  // How often the game is kept in the browser (#653).
                  const current = options.get('autosave', '5'),
                    select = s<HTMLSelectElement>(
                      `<select>${AUTOSAVE_CHOICES.map(
                        (choice) =>
                          `<option value="${choice}"${
                            choice === current ? ' selected' : ''
                          }>${t(
                            `GameOptions.autosave-choice.${choice}`
                          )}</option>`
                      ).join('')}</select>`
                    );

                  return h(select, {
                    change: () => options.set('autosave', select.value),
                  });
                })()
              ),
            ],
          },
          {
            id: 'map',
            label: t('GameOptions.tab.map'),
            rows: [
              ...mapRows(portal !== null),
              ...zoomRow(portal, (stop): void => {
                stops.push(stop);
              }),
              s(
                `<label>${t('GameOptions.unit-edge-margin')}</label>`,
                (() => {
                  const input = s<HTMLInputElement>(
                    `<input type="number" min="0" max="10" step="1" value="${options.get(
                      'unitEdgeMargin',
                      0
                    )}">`
                  );

                  return h(input, {
                    change: () => {
                      const value = parseInt(input.value, 10);

                      options.set(
                        'unitEdgeMargin',
                        Number.isNaN(value)
                          ? 0
                          : Math.min(10, Math.max(0, value))
                      );
                    },
                  });
                })()
              ),
              s(
                `<label>${t('GameOptions.lock-vertical-edges')}</label>`,
                (() => {
                  const input = s<HTMLInputElement>(
                    `<input type="checkbox"${
                      options.get(
                        'lockVerticalEdges',
                        portal?.lockVerticalEdges() ?? false
                      )
                        ? ' checked'
                        : ''
                    }>`
                  );

                  return h(input, {
                    change: () => {
                      options.set('lockVerticalEdges', input.checked);
                      portal?.setLockVerticalEdges(input.checked);
                    },
                  });
                })()
              ),
              s(
                `<label>${t('GameOptions.unit-marker')}</label>`,
                (() => {
                  // How the unit awaiting orders is marked (#753), the theme's way unless one is chosen. The map
                  //  reads it at its next blink.
                  const current = options.get('unitMarker', 'theme'),
                    select = s<HTMLSelectElement>(
                      `<select>${UNIT_MARKER_CHOICES.map(
                        (choice) =>
                          `<option value="${choice}"${
                            choice === current ? ' selected' : ''
                          }>${t(
                            `GameOptions.unit-marker-choice.${choice}`
                          )}</option>`
                      ).join('')}</select>`
                    );

                  return h(select, {
                    change: () => options.set('unitMarker', select.value),
                  });
                })()
              ),
              ...tileIconRows((stop): void => {
                stops.push(stop);
              }),
              // Only where the interface has the tooltip (#748).
              ...(hasFeature('squareTooltips')
                ? [
                    s(
                      `<label>${t('GameOptions.square-tooltips')}</label>`,
                      (() => {
                        const input = s<HTMLInputElement>(
                          `<input type="checkbox"${
                            options.get('squareTooltips', true)
                              ? ' checked'
                              : ''
                          }>`
                        );

                        return h(input, {
                          change: () =>
                            options.set('squareTooltips', input.checked),
                        });
                      })()
                    ),
                  ]
                : []),
            ],
          },
          {
            // On the 3D map only: none of its rows are there otherwise, and nor is the tab.
            id: 'map3d',
            label: t('GameOptions.tab.map3d'),
            rows: [
              ...unitSizeRow(),
              ...walkRows(),
              ...qualityRows(),
              ...coloursRows(),
              ...gridRows(undefined, (stop): void => {
                stops.push(stop);
              }),
            ],
          },
          {
            id: 'interface',
            label: t('GameOptions.tab.interface'),
            rows: [
              ...interfaceRows(portal !== null),
              ...themeRows(portal !== null),
              s(
                `<label>${t('GameOptions.colour-scheme')}</label>`,
                (() => {
                  // The interface's colours (#706), applied as they are chosen.
                  const current = options.get('colourScheme', 'system'),
                    select = s<HTMLSelectElement>(
                      `<select>${COLOUR_SCHEMES.map(
                        (choice) =>
                          `<option value="${choice}"${
                            choice === current ? ' selected' : ''
                          }>${t(
                            `GameOptions.colour-scheme-choice.${choice}`
                          )}</option>`
                      ).join('')}</select>`
                    );

                  return h(select, {
                    change: () => {
                      options.set('colourScheme', select.value);
                      applyColourScheme(select.value);
                    },
                  });
                })()
              ),
            ],
          },
          {
            id: 'sound',
            label: t('GameOptions.tab.sound'),
            rows: soundRows(),
          },
          // Whether the tileset's sprites are imported, and the library, which only Options opens, under either
          //  interface (#749, #1063, #1118). During a game it imports nothing, as an import goes back to the main menu.
          {
            id: 'art-and-sound',
            label: t('GameOptions.tab.art-and-sound'),
            rows: [
              s(
                `<p class="hint">${t(
                  portal === null
                    ? 'GameOptions.art-and-sound-hint'
                    : 'GameOptions.art-and-sound-hint-in-game'
                )}</p>`
              ),
              assetsRow(portal !== null),
            ],
          },
        ])
      ),
      // From the main menu it must be closed before a game can start: its Interface reloads the page, and an import
      //  draws the menu again, which they only do with no game to lose.
      { modal: portal === null }
    );

    this.addClass('game-options');

    this.on('close', (): void => stops.forEach((stop) => stop()));
  }
}

export default GameOptions;
