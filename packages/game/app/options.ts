import { defaultInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import {
  bundledTilesets,
  defaultZoom,
  mapTilesetOption,
  zoomOption,
  zoomOptionFromMapScale,
} from '@civ-clone/ui-assets/lib/tilesets';
import { MAP_OPTION } from '@civ-clone/ui-client/lib/map3dOptions';
import { hasWebGL2 } from '@civ-clone/ui-client/lib/map3dChoice';
import { optionDefaults } from '@civ-clone/ui-client/lib/gameOptions';
import severalPeopleAsked from '@civ-clone/ui-client/lib/severalPeople';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';

/**
 * Starts whoever has chosen no map on the 3D one where the link they opened asks for it (`&map=3d`), as whoever made a
 *  game on a server can have theirs do (#165): what a player has chosen stands, and this isn't kept as their choice. Not
 *  in a browser that can't draw it.
 */
const startOnMapAsked = (search: string, drawable: () => boolean): void => {
  if (
    severalPeopleAsked(search) &&
    new URLSearchParams(search).get('map') === '3d' &&
    drawable()
  ) {
    options.defaults({ [MAP_OPTION]: '3d' });
  }
};

// Any the player has changed come back from browser storage (#343).
export const setOptionDefaults = (
  search: string = globalThis.location?.search ?? '',
  drawable: () => boolean = hasWebGL2
): void => {
  // The map scale a player chose is their zoom now (#1063): `mapScale` Civ1's, `mapScale.<id>` another set's.
  options.rename(zoomOptionFromMapScale);

  options.defaults({
    // What the player chooses in Options.
    ...optionDefaults(),
    autoEndOfTurnExceptions: ['CivilDisorder'],
    // The tips of the game's help this game has shown (`GameTips`), cleared as a new game starts.
    helpSeen: [],
    // Each set's own zoom (#97, #1063): Civ1's `zoom.civ1`, Civ2's `zoom.civ2`, the pixel art's `zoom.civ1-pixelart`,
    //  so a zoom chosen for any of them comes back.
    ...Object.fromEntries(
      bundledTilesets().map((tileset) => [
        zoomOption(tileset),
        defaultZoom(tileset),
      ])
    ),
    // The art the player chose for each grid's maps (#1063), a set's id, or nothing until they choose: then the map is
    //  drawn with the set imported for its grid, or the one that ships with civ.one (`mapTileset`).
    ...Object.fromEntries(
      [...new Set(bundledTilesets().map(({ grid }) => grid))].map((grid) => [
        mapTilesetOption(grid),
        '',
      ])
    ),
    // The keys of the sidebar sections the player has collapsed (#697), and of those that start collapsed which they
    //  have opened (#700, #701): see `collapsedSections`.
    sidebarCollapsed: [],
    sidebarExpanded: [],
    // Which interface (#735): see `interfaces()`.
    interface: defaultInterface(),
    // Which theme the interface is drawn in (#735), or nothing for the one it comes with (#824): see `uiThemes()`.
    uiTheme: '',
    // The 3D map's camera's distance, as the player last chose it, or 0 for the camera's own (docs/3d-renderer.md §11).
    //  See `MAP3D_DISTANCE_OPTION`.
    map3dDistance: 0,
    // Whether the 3D map has timed itself, to draw less where it's slow. See `MAP3D_QUALITY_MEASURED_OPTION`.
    map3dQualityMeasured: false,
  });

  startOnMapAsked(search, drawable);
};

export default setOptionDefaults;
