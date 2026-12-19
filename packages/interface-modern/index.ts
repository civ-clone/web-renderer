import GameOptions from '@civ-clone/ui-menus/components/GameOptions';
import GameOverWindow from '@civ-clone/ui-reports/components/GameOverWindow';
import HowToPlay from '@civ-clone/ui-menus/components/HowToPlay';
import { chooseSave } from '@civ-clone/ui-menus/components/LoadGameWindow';
import findCityWindow from '@civ-clone/ui-city/components/FindCity';
import menuWindows from '@civ-clone/ui-menus/components/menuWindows';
import { gameWindows } from '@civ-clone/ui-client/lib/gameWindows';
import SpaceshipWindow from '@civ-clone/ui-hud/components/SpaceshipWindow';
import tradeRatesWindow from '@civ-clone/ui-hud/components/TradeRatesWindow';
import messageWindows from '@civ-clone/ui-hud/components/messageWindows';
import { messages } from '@civ-clone/ui-client/lib/messages';
import CityBanners from './components/CityBanners';
import CityBuildChoice from './components/CityBuildChoice';
import CityStatusTable from './components/CityStatusTable';
import CivilizationScoreTable from './components/CivilizationScoreTable';
import HappinessTable from './components/HappinessTable';
import IntelligenceTable from './components/IntelligenceTable';
import MilitaryTable from './components/MilitaryTable';
import NextTurn from './components/NextTurn';
import NotificationRows from './components/NotificationRows';
import TitleMenu from './components/TitleMenu';
import TopCitiesTable from './components/TopCitiesTable';
import TradeTable from './components/TradeTable';
import UnitCard from './components/UnitCard';
import UnitCardActions from './components/UnitCardActions';
import UnitStackChoice from './components/UnitStackChoice';
import WondersTable from './components/WondersTable';
import { choiceList } from '@civ-clone/ui-hud/components/choiceList';
import choiceWindowList from './components/choiceWindowList';
import { choices } from '@civ-clone/ui-city/components/choices';
import gameLayout from '@civ-clone/ui-hud/components/gameLayout';
import gameScreen from '@civ-clone/ui-hud/components/gameScreen';
import cityLabels from '@civ-clone/ui-map/components/Map/cityLabels';
import cityLayout from './components/CityLayout';
import { cityScreen } from '@civ-clone/ui-city/components/openCity';
import { cityWindow } from '@civ-clone/ui-city/components/City';
import meetingTalks from './components/meetingTalks';
import manifest from './manifest.json';
import mapMenus from '@civ-clone/ui-menus/components/mapMenus';
import sharedMenus, { dropDownGameMenu } from './components/sharedMenus';
import {
  InterfaceManifest,
  registerInterface,
} from '@civ-clone/ui-platform/lib/interfaceMode';
import { registerTheme } from '@civ-clone/ui-widgets/lib/theme';
import Civilopedia from '@civ-clone/ui-reports/components/Civilopedia';
import ScienceReport from '@civ-clone/ui-reports/components/ScienceReport';
import LinesReport from '@civ-clone/ui-reports/components/LinesReport';
import { reports } from '@civ-clone/ui-reports/components/reports';
import { s } from '@dom111/element';
import talks from '@civ-clone/ui-hud/components/talks';
import nextTurnQueue from '@civ-clone/ui-client/lib/nextTurnQueue';
import titleScreen from '@civ-clone/ui-menus/components/titleScreen';
import windowChrome from '@civ-clone/ui-component-window/windowChrome';
import framedChrome from './components/framedChrome';

// The modern interface (#735, #825): its manifest, and the pieces it fills its slots with. Those only it uses are its
//  own, in `components/`; the rest are shared.

titleScreen.provide('titleMenu', TitleMenu);

gameScreen.provide(
  'modern',
  gameLayout({
    // The notification rows (#416) over the Next Turn button (#702), in place of the orbs.
    turnControls: (
      actionArea,
      { centreActiveUnit, dismiss, portal, transport }
    ) => {
      const rows = s('<div class="ui-notification-rows"></div>'),
        next = s('<div class="ui-next-turn-area"></div>');

      actionArea.replaceChildren(rows, next);

      const notificationRows = new NotificationRows(rows, {
          dismiss,
          portal,
          transport,
        }),
        nextTurn = new NextTurn(next, {
          centreActiveUnit,
          portal,
          transport,
        });

      return {
        build: ({ kept, actions, waiting, player, turn }) => {
          notificationRows.build(
            kept.filter((action) =>
              ['CivilDisorder', 'Notice'].includes(action._)
            ),
            player
          );
          nextTurn.build(
            nextTurnQueue(kept, actions, waiting),
            waiting,
            player,
            turn
          );
        },
        nextTurn: () => nextTurn,
        firstAction: () => next.querySelector('button.ui-next-turn'),
      };
    },
    // The unit's card, with its actions in it (#743): no strip at the bottom left.
    unitPanel: (unitInfo, deps) => {
      const card = new UnitCard(unitInfo, deps),
        actions = new UnitCardActions(card.actionArea(), deps.unitAction);

      return {
        update: (unit) => card.update(unit),
        actions: (unit, tile) => actions.build(unit, tile),
        dispose: () => card.dispose(),
      };
    },
    gameMenu: dropDownGameMenu,
  })
);

// The banners (#747), drawn with the theme's tokens and fonts, and wide enough to cover a row of the yields.
cityLabels.provide('banners', {
  layer: CityBanners,
  followTheme: true,
  giveWayToYields: true,
});

cityScreen.provide('window', cityWindow(cityLayout));

reports.provide('tables', {
  cityStatus: (player, portal) => new CityStatusTable(player, portal),
  trade: (player, portal) => new TradeTable(player, portal),
  military: (player, portal, transport) =>
    new MilitaryTable(transport, player, portal),
  intelligence: (transport, civilization) =>
    new IntelligenceTable(transport, civilization),
  civilizationScore: (transport) => new CivilizationScoreTable(transport),
  happiness: (player, portal) => new HappinessTable(player, portal),
  topCities: (player, portal, transport) =>
    new TopCitiesTable(player, portal, transport),
  wonders: (player, portal, transport) =>
    new WondersTable(player, portal, transport),
  science: (player) => new ScienceReport(player),
  civilopedia: (model) => new Civilopedia(model),
  lines: (report) => new LinesReport(report),
});

choices.provide('choiceWindows', {
  cityBuild: (...args) => new CityBuildChoice(...args),
  unitSelection: (...args) => new UnitStackChoice(...args),
});

choiceList.provide('choiceWindow', choiceWindowList);

talks.provide('meetingWindow', meetingTalks);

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

mapMenus.provide('shared', sharedMenus);

windowChrome.provide('framed', framedChrome);

// The theme it comes with (#736), Slate and brass, whose tokens are in `styles/_slate.scss`: the default, which the
//  stylesheet draws on `:root` with no `data-ui-theme`. It draws with Civ1's interface art, and the pixel art's where
//  Civ1's isn't there (#1063).
registerTheme({
  id: 'slate',
  name: 'GameOptions.theme-choice.slate',
  default: true,
  art: ['civ1', 'civ1-pixelart'],
});

// It fills every slot, which the build checks; what it names as features is checked as it registers (#861).
const checked: Pick<InterfaceManifest, 'slots'> = manifest;

registerInterface(checked);
