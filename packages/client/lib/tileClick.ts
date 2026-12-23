import { City, Tile, Unit } from '@civ-clone/ui-protocol/types';

/** Something a click on the map can do. */
export type ClickAnswer =
  // Opens the city's window, leaving the map where it is (#2327). An interface may not be able to open it: a rival's city
  //  doesn't, unless you're watching, or a plugin has something for it to open (`cityWindows`).
  | { kind: 'open-city'; city: City }
  // Offers the player's units there to choose from.
  | { kind: 'choose-unit'; units: Unit[] }
  // Moves the map to have the tile in the middle.
  | { kind: 'centre'; x: number; y: number };

/**
 * What a click does on `tile` (nothing, past a locked pole), or on `bannerCity`'s banner, which hangs past its tile over
 *  its neighbours (#747): the answers in order, for the interface to carry out the first it can (#2183). A city that
 *  opens opens, leaving the map where it is; else the player's own units on the tile are offered to choose from; else the
 *  map centres on the tile.
 *
 * A click on a banner is for its city, unless the tile under it has a city, or units of the player's, which a click opens
 *  or selects wherever they are.
 */
export const clickAnswers = (
  tile: Tile | null,
  bannerCity: City | null,
  playerId: string | null
): ClickAnswer[] => {
  const units = (tile?.units ?? []).filter(
    ({ player }) => player.id === playerId
  );

  if (bannerCity !== null && !tile?.city && units.length === 0) {
    const { x, y } = bannerCity.tile;

    // A banner can hang past a locked pole.
    return [
      { kind: 'open-city', city: bannerCity },
      { kind: 'centre', x, y },
    ];
  }

  if (tile === null) {
    return [];
  }

  return [
    ...(tile.city ? [{ kind: 'open-city', city: tile.city } as const] : []),
    ...(units.length > 0 ? [{ kind: 'choose-unit', units } as const] : []),
    { kind: 'centre', x: tile.x, y: tile.y },
  ];
};

export default clickAnswers;
