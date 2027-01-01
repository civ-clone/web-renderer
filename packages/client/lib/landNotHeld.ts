import { City, PlayerTile } from '@civ-clone/ui-protocol/types';
import { CityMapUnusable } from './cityMapTiles';
import { civilizationPlural } from './names';
import { t } from 'i18next';

// Why a tile's holder keeps the city off it. One whose borders they are is named once the player has met them, where
//  the game says so (`holderMet`), as the map's tooltip does.
const reasonFor = ({
  holder,
  holderMet,
}: PlayerTile & { holderMet?: boolean }): string =>
  !holder
    ? t('City.tile.outside-borders')
    : holderMet === false
    ? t('City.tile.held-by-unmet')
    : t('City.tile.held-by', {
        nation: civilizationPlural(holder.civilization._),
        interpolation: { escapeValue: false },
      });

/**
 * The tiles of `city`'s own it can't work in a game where a city works only land its civilization holds, each with why:
 *  that another civilization's borders hold it, or that no borders do. It reads who holds each tile
 *  (`PlayerTile.holder`), so it suits any game that sends that, as a city map extent's `unusable`. A tile that hasn't
 *  been seen comes with no `holder` at all, and is left out.
 */
export const landNotHeld = (city: City): CityMapUnusable[] =>
  city.tiles
    .filter(
      ({ holder, id }) =>
        id !== city.tile.id &&
        holder !== undefined &&
        holder?.id !== city.player.id
    )
    .map((tile) => ({ x: tile.x, y: tile.y, reason: reasonFor(tile) }));

export default landNotHeld;
