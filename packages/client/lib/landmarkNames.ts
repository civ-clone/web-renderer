import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';

/** Whether the landmarks' names are written on the map (#2124), the 2D map and the 3D one alike. */
export const LANDMARK_NAMES_OPTION = 'landmarkNames';

/** Whether the player has them shown: they are, until hidden. */
export const landmarkNamesShown = (): boolean =>
  options.get(LANDMARK_NAMES_OPTION, true) !== false;

/** Shows or hides them (`n`): the option itself changed, so Options shows it and it's kept. */
export const toggleLandmarkNames = (): void =>
  options.set(LANDMARK_NAMES_OPTION, !landmarkNamesShown());

/** Calls `changed` whenever the player's choice changes. Returns what stops it. */
export const onLandmarkNamesChanged = (changed: () => void): (() => void) =>
  options.onChange((key): void => {
    if (key === LANDMARK_NAMES_OPTION) {
      changed();
    }
  });
