import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';

/** Whether every mark on a tile (`tileMarks`) has its badge on the map, or only those the map draws no picture of. */
export const TILE_ICONS_OPTION = 'tileIcons';

/** Whether the player has every mark's badge shown. */
export const tileIconsShown = (): boolean =>
  options.get(TILE_ICONS_OPTION, false) === true;

/** Shows or hides them (`v`): the option itself changed, so Options shows it and it's kept. */
export const toggleTileIcons = (): void =>
  options.set(TILE_ICONS_OPTION, !tileIconsShown());

/** Calls `changed` whenever the player's choice changes. Returns what stops it. */
export const onTileIconsChanged = (changed: () => void): (() => void) =>
  options.onChange((key): void => {
    if (key === TILE_ICONS_OPTION) {
      changed();
    }
  });
