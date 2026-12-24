import GameOptions from '@civ-clone/ui-menus/components/GameOptions';
import GameOverWindow from '@civ-clone/ui-reports/components/GameOverWindow';
import HowToPlay from '@civ-clone/ui-menus/components/HowToPlay';
import { chooseSave } from '@civ-clone/ui-menus/components/LoadGameWindow';
import findCityWindow from '@civ-clone/ui-city/components/FindCity';
import menuWindows from '@civ-clone/ui-client/lib/menuWindows';
import { gameWindows } from '@civ-clone/ui-client/lib/gameWindows';
import SpaceshipWindow from '@civ-clone/ui-hud/components/SpaceshipWindow';
import tradeRatesWindow from '@civ-clone/ui-hud/components/TradeRatesWindow';
import messageWindows from '@civ-clone/ui-hud/components/messageWindows';
import { messages } from '@civ-clone/ui-client/lib/messages';
import Actions from '@civ-clone/ui-hud/components/Actions';
import { CityStatus } from './components/CityStatus';
import CityBuildSelectionWindow from './components/CityBuildSelectionWindow';
import CityNames from '@civ-clone/ui-map/components/Map/CityNames';
import CivilizationScoreReport from '@civ-clone/ui-reports/components/CivilizationScoreReport';
import HappinessReport from './components/HappinessReport';
import IntelligenceReport from './components/IntelligenceReport';
import MainMenu from './components/MainMenu';
import MilitaryReport from './components/MilitaryReport';
import SelectionWindow from '@civ-clone/ui-component-selection-window/SelectionWindow';
import TopCitiesReport from './components/TopCitiesReport';
import TradeReport from './components/TradeReport';
import UnitActions from './components/UnitActions';
import UnitDetails from './components/UnitDetails';
import UnitSelectionWindow from './components/UnitSelectionWindow';
import WondersReport from './components/WondersReport';
import { ListRow, choiceList } from '@civ-clone/ui-client/lib/choiceList';
import { listIntro } from '@civ-clone/ui-hud/components/lib/listLines';
import { choices } from '@civ-clone/ui-client/lib/choices';
import gameLayout from '@civ-clone/ui-hud/components/gameLayout';
import gameScreen from '@civ-clone/ui-hud/components/gameScreen';
import cityLabels from '@civ-clone/ui-map/components/Map/cityLabels';
import classicCityLayout from './components/classicCityLayout';
import { cityScreen } from '@civ-clone/ui-client/lib/openCity';
import { cityWindow } from '@civ-clone/ui-city/components/City';
import talksWindows from './components/talksWindows';
import manifest from './manifest.json';
import mapMenus from '@civ-clone/ui-client/lib/mapMenus';
import popupMenus, { popupGameMenu } from './components/popupMenus';
import {
  InterfaceManifest,
  registerInterface,
} from '@civ-clone/ui-platform/lib/interfaceMode';
import { registerTheme } from '@civ-clone/ui-widgets/lib/theme';
import Civilopedia from '@civ-clone/ui-reports/components/Civilopedia';
import ScienceReport from '@civ-clone/ui-reports/components/ScienceReport';
import LinesReport from '@civ-clone/ui-reports/components/LinesReport';
import { reports } from '@civ-clone/ui-client/lib/reports';
import { s } from '@dom111/element';
import talks from '@civ-clone/ui-client/lib/talks';
import titleScreen from '@civ-clone/ui-menus/components/titleScreen';
import windowChrome from '@civ-clone/ui-component-window/windowChrome';
import plainChrome from './components/plainChrome';

// The classic interface (#735, #825), after Civ1's own: its manifest, and the pieces it fills its slots with.

titleScreen.provide('mainMenu', MainMenu);

gameScreen.provide(
  'classic',
  gameLayout({
    // The orbs: a button for each of the player's actions, End Turn among them.
    turnControls: (actionArea, { portal, transport }) => {
      const orbs = new Actions(actionArea, portal, transport);

      return {
        build: ({ primary, player }) => orbs.build(primary, player),
        nextTurn: () => null,
        firstAction: () =>
          actionArea.querySelector('div.action:first-child button'),
      };
    },
    // The unit's details in the sidebar, and its actions in a strip at the map's bottom left.
    unitPanel: (unitInfo, deps) => {
      const strip = s('<div id="unit-actions"></div>'),
        details = new UnitDetails(unitInfo, deps),
        actions = new UnitActions(strip, deps.unitAction);

      return {
        strip,
        update: (unit) => details.update(unit),
        actions: (unit, tile) => actions.build(unit, tile),
        dispose: () => {},
      };
    },
    gameMenu: popupGameMenu,
  })
);

// The names alone, which neither follow the theme nor cover the yields.
cityLabels.provide('names', {
  layer: CityNames,
  followTheme: false,
  giveWayToYields: false,
});

cityScreen.provide('page', cityWindow(classicCityLayout));

reports.provide('classic', {
  cityStatus: (player, portal, transport) =>
    new CityStatus(player, portal, transport),
  trade: (player, portal, transport) =>
    new TradeReport(player, portal, transport),
  // v474.05's Military Advisor, which lists no units of its own (#1074).
  military: (_player, _portal, transport) => new MilitaryReport(transport),
  intelligence: (transport, civilization, player) =>
    new IntelligenceReport(transport, civilization, player),
  civilizationScore: (transport) => new CivilizationScoreReport(transport),
  happiness: (player, portal, transport) =>
    new HappinessReport(player, portal, transport),
  topCities: (_player, _portal, transport) => new TopCitiesReport(transport),
  wonders: (_player, _portal, transport) => new WondersReport(transport),
  science: (player) => new ScienceReport(player),
  civilopedia: (model) => new Civilopedia(model),
  lines: (report) => new LinesReport(report),
});

choices.provide('classic', {
  cityBuild: (...args) => new CityBuildSelectionWindow(...args),
  unitSelection: (...args) => new UnitSelectionWindow(...args),
});

choiceList.provide(
  'selectionWindow',
  (
    title,
    rows,
    onChoose,
    {
      intro = null,
      chosen = null,
      canClose = true,
      autoChooseSingle = true,
      modal = false,
      plainLabel = ({ label }: ListRow) => label,
      plainIntro = intro,
    } = {}
  ) => {
    const window = new SelectionWindow(
      title,
      rows.map((row) => ({ label: plainLabel(row), value: row.value })),
      onChoose,
      plainIntro === null ? null : listIntro(plainIntro),
      {
        canClose,
        autoChooseSingle,
        displayAll: true,
        modal,
      }
    );

    if (chosen !== null && !window.autoChosen()) {
      window.selectionList().value = chosen;
    }

    return window;
  }
);

talks.provide('windows', talksWindows);

messages.provide('windows', messageWindows);

gameWindows.provide('windows', {
  tradeRates: tradeRatesWindow,
  spaceship: (ship) => new SpaceshipWindow(ship),
  gameOver: (ending) => new GameOverWindow(ending),
  findCity: findCityWindow,
});

menuWindows.provide('windows', {
  options: (portal) => void new GameOptions(portal),
  loadGame: (transport) => void chooseSave(transport),
  howToPlay: () => void HowToPlay.open(),
});

mapMenus.provide('popups', popupMenus);

windowChrome.provide('plain', plainChrome);

// The theme it comes with (#736), Civ1 classic, whose tokens are in `styles/_civ1-classic.scss`. It draws with Civ1's
//  interface art, and the pixel art's where Civ1's isn't there (#1063).
registerTheme({
  id: 'civ1-classic',
  name: 'GameOptions.theme-choice.civ1-classic',
  art: ['civ1', 'civ1-pixelart'],
});

// It fills every slot, which the build checks; what it names as features is checked as it registers (#861).
const checked: Pick<InterfaceManifest, 'slots'> = manifest;

registerInterface(checked);
