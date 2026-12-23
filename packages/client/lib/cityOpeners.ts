// How a city opens from the map, a report or a notice: a player's own city opens its screen from the data the page
//  holds, and another's opens what a game's plugin has for it (`cityWindows`), if any does; a watcher (#607, #613) asks
//  the worker for the city in full, as a Diplomat's investigation is sent, and opens it read-only. Every way in goes
//  through the map's `openCity` (`GameMap`), so one choice covers them all.

import { City as CityData, Player } from '@civ-clone/ui-protocol/types';
import { cityWindowFor } from './cityWindows';
import openCity from './openCity';
import ObserveCity from '@civ-clone/ui-protocol/Requests/ObserveCity';
import { ObserverState } from '@civ-clone/ui-protocol/observer';
import GameMap, { CityOpener } from './GameMap';
import Transport from '../Transport';
import { unlessRequestFailed } from './unlessRequestFailed';

export type { CityOpener };

// The player's own cities, from the data the page holds, and those a plugin opens something for, as told of `player`.
export const playerCityOpener = (
  player: () => Player | null = () => null
): CityOpener => {
  const isOwn = (city: CityData, portal: GameMap): boolean =>
      city.player.id === portal.playerId(),
    windowOf = (city: CityData, portal: GameMap): (() => void) | null => {
      const viewer = player();

      return viewer === null
        ? null
        : cityWindowFor(city, {
            player: viewer,
            transport: portal.transport(),
          });
    };

  return {
    opens: (city, portal) =>
      isOwn(city, portal) || windowOf(city, portal) !== null,
    open: (city, portal) => {
      if (isOwn(city, portal)) {
        openCity(city, portal, portal.transport());

        return;
      }

      try {
        windowOf(city, portal)?.();
      } catch (error) {
        console.error("A city's window couldn't be opened:", error);
      }
    },
  };
};

// Any city of a civilisation watched, or any city at all when the whole map is. The worker answers `null` for a square
//  with nothing to open by the time it looks (a city razed, or captured out of the civilisations watched, since the
//  page last heard), and nothing opens; a failure of the request itself is shown as any is.
export const observerCityOpener = (
  transport: Transport,
  observer: () => ObserverState | null
): CityOpener => ({
  opens: (city) => {
    const view = observer()?.view;

    return (
      view !== undefined &&
      (view.kind === 'world' || view.playerIds.includes(city.player.id))
    );
  },
  open: (city, portal) =>
    void transport
      .request(new ObserveCity(city.tile.x, city.tile.y))
      .then((full) => {
        if (full !== null) {
          openCity(full, portal, transport, { readOnly: true });
        }
      })
      // Not answered: the player has been told, and no city opens (#580).
      .catch(unlessRequestFailed),
});
