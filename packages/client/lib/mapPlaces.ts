// Showing somewhere on the game's map, for a window that has no map of its own: the game says how (`showPlacesWith`), with
//  what covers the map closed first, and takes it back as it's left.

/** A tile, by where it is. */
export type MapPlace = { x: number; y: number };

export type ShowMapPlace = (x: number, y: number) => void;

let show: ShowMapPlace | null = null;

/** Has places shown with `showPlace`, until what this gives back is called. */
export const showPlacesWith = (showPlace: ShowMapPlace): (() => void) => {
  show = showPlace;

  return (): void => {
    // Another game's, by now, is left alone.
    if (show === showPlace) {
      show = null;
    }
  };
};

/** Whether there's a map to show a place on. */
export const canShowPlaces = (): boolean => show !== null;

/** Shows `place` on the game's map, where there is one. */
export const showPlace = ({ x, y }: MapPlace): void => show?.(x, y);
