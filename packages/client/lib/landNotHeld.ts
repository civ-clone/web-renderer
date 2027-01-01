import { City, Player } from '@civ-clone/ui-protocol/types';
import { CityMapUnusable } from './cityMapTiles';
import { civilizationPlural } from './names';
import { t } from 'i18next';

const isOwn = (holder: Player | null | undefined, city: City): boolean =>
  holder?.id === city.player.id;

/**
 * The tiles of `city`'s own it can't work in a game where a city works only land its civilization holds, each with why:
 *  that another civilization's borders hold it, by name, or that no borders do. It reads who holds each tile
 *  (`PlayerTile.holder`), so it suits any game that sends that, as a city map extent's `unusable`.
 */
export const landNotHeld = (city: City): CityMapUnusable[] =>
  city.tiles
    .filter(({ holder, id }) => id !== city.tile.id && !isOwn(holder, city))
    .map(({ holder, x, y }) => ({
      x,
      y,
      reason: holder
        ? t('City.tile.held-by', {
            nation: civilizationPlural(holder.civilization._),
            interpolation: { escapeValue: false },
          })
        : t('City.tile.outside-borders'),
    }));

export default landNotHeld;
