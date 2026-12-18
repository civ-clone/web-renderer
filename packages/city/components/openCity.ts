import { City } from '@civ-clone/ui-protocol/types';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import { Opened, closesWithGame } from '@civ-clone/ui-platform/lib/opened';
import Transport from '@civ-clone/ui-client/Transport';
import { defineSlot } from '@civ-clone/ui-platform/lib/interfaceMode';

/**
 * The interface's `cityScreen` slot (#824): opens a city, drawn the interface's own way. What a city's screen does is
 *  `CityScreenModel`'s (`client/game`), for any of them. One that's a window can give `cityWindow` its layout (`City.ts`).
 */
export type CityScreen = (
  city: City,
  portal: MapPortal,
  transport: Transport,
  // For a city that can't be changed, as a Diplomat's investigation sends one (#58).
  options: { readOnly: boolean }
) => Opened;

export const cityScreen = defineSlot<CityScreen>('cityScreen');

/** Every way a city's screen opens comes here (#735). */
export const openCity = (
  city: City,
  portal: MapPortal,
  transport: Transport,
  { readOnly = false }: { readOnly?: boolean } = {}
): Opened =>
  closesWithGame(cityScreen.current()(city, portal, transport, { readOnly }));

export default openCity;
