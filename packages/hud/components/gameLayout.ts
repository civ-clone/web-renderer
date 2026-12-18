import { GameScreen } from './gameScreen';
import SidebarSection from '@civ-clone/ui-widgets/components/SidebarSection';
import { s } from '@dom111/element';
import { t } from 'i18next';

/**
 * The layout the interfaces share (#697): a bar across the top, the map beneath it, and over the map the sidebar's
 *  sections, the player's actions and the active unit's. What's over the map comes after it in the document, which is
 *  what paints it on top. The cities (#700) and power (#701, #708) start collapsed, until the player opens them.
 */
export const gameLayout: GameScreen = (host) => {
  const gameInfo = s('<div id="gameDetails"></div>'),
    playerInfo = s('<div id="playerDetails"></div>'),
    secondaryActionArea = s('<div id="other-actions"></div>'),
    gameMenu = s('<div id="game-menu"></div>'),
    mapPortal = s<HTMLCanvasElement>('<canvas></canvas>'),
    mapWrapper = s('<div id="map"></div>', mapPortal),
    minimapCanvas = s<HTMLCanvasElement>(
      '<canvas id="minimap" width="190"></canvas>'
    ),
    unitInfo = s('<div id="unitInfo"></div>'),
    citiesList = s('<div id="citiesList"></div>'),
    powerList = s('<div id="powerList"></div>'),
    actionArea = s('<div id="actions"></div>'),
    unitActionArea = s('<div id="unit-actions"></div>'),
    closed = { collapsedByDefault: true },
    sections = [
      new SidebarSection('world', t('Sidebar.world'), [minimapCanvas]),
      new SidebarSection('unit', t('Sidebar.unit'), [unitInfo]),
      new SidebarSection(
        'cities',
        t('Sidebar.cities'),
        [citiesList],
        undefined,
        closed
      ),
      new SidebarSection(
        'power',
        t('Sidebar.power'),
        [powerList],
        undefined,
        closed
      ),
    ].map((section) => section.element());

  host.replaceChildren(
    s(
      '<div id="top-bar"></div>',
      gameInfo,
      playerInfo,
      secondaryActionArea,
      gameMenu
    ),
    mapWrapper,
    s('<div id="sidebar"></div>', ...sections),
    actionArea,
    unitActionArea
  );

  return {
    actionArea,
    secondaryActionArea,
    unitInfo,
    unitActionArea,
    gameMenu,
    gameInfo,
    playerInfo,
    mapWrapper,
    mapPortal,
    minimapCanvas,
    coversMap: sections,
    citiesList,
    powerList,
  };
};

export default gameLayout;
