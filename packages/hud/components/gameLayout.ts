import { GameScreenDeps, GameScreenFactory } from './gameScreen';
import Actions from './Actions';
import CitiesList from './CitiesList';
import GameDetails from './GameDetails';
import { GameMenuRows } from '@civ-clone/ui-client/lib/gameMenu';
import ObserverBar from './ObserverBar';
import PlayerDetails, { Report } from './PlayerDetails';
import PowerList from './PowerList';
import SidebarSection from '@civ-clone/ui-widgets/components/SidebarSection';
import { TurnControls, TurnControlsDeps } from './turnControls';
import { UnitPanel, UnitPanelDeps } from './unitPanel';
import { openReport } from '@civ-clone/ui-client/lib/reports';
import reportEntries from '@civ-clone/ui-client/lib/reportEntries';
import { s } from '@dom111/element';
import { t } from 'i18next';

/** What an interface puts in the shared layout. */
export type GameLayoutParts = {
  /** Fills the end-turn area with the player's actions, and ends the turn. */
  turnControls: (
    actionArea: HTMLElement,
    deps: TurnControlsDeps
  ) => TurnControls;
  /** Shows the active unit and its actions in the sidebar's unit section. */
  unitPanel: (unitInfo: HTMLElement, deps: UnitPanelDeps) => UnitPanel;
  /** The button that opens the Game menu of `rows`. */
  gameMenu: (rows: () => GameMenuRows) => HTMLElement;
};

/**
 * The layout the interfaces share (#697): a bar across the top, the map beneath it, and over the map the sidebar's
 *  sections, the active unit's actions where they're apart from it, and the player's actions. What's over the map
 *  comes after it in the document, which is what paints it on top. The cities (#700) and power (#701, #708) start
 *  collapsed, until the player opens them.
 */
export const gameLayout =
  (parts: GameLayoutParts): GameScreenFactory =>
  (host) => {
    const gameInfo = s('<div id="gameDetails"></div>'),
      playerInfo = s('<div id="playerDetails"></div>'),
      secondaryActionArea = s('<div id="other-actions"></div>'),
      gameMenu = s('<div id="game-menu"></div>'),
      canvas = s<HTMLCanvasElement>('<canvas></canvas>'),
      // Always in the document and emptied rather than hidden, so that setting the text is announced: it explains why
      //  the controls have stopped responding.
      waiting = s(
        '<div class="waiting" role="status" aria-live="polite"></div>'
      ),
      map = s('<div id="map"></div>', canvas, waiting),
      minimap = s<HTMLCanvasElement>(
        '<canvas id="minimap" width="190"></canvas>'
      ),
      unitInfo = s('<div id="unitInfo"></div>'),
      citiesInfo = s('<div id="citiesList"></div>'),
      powerInfo = s('<div id="powerList"></div>'),
      actionArea = s('<div id="actions"></div>'),
      section = (
        key: string,
        title: string,
        content: HTMLElement,
        collapsedByDefault = false
      ): HTMLElement =>
        new SidebarSection(key, title, [content], undefined, {
          collapsedByDefault,
        }).element(),
      worldSection = section('world', t('Sidebar.world'), minimap),
      unitSection = section('unit', t('Sidebar.unit'), unitInfo),
      citiesSection = section('cities', t('Sidebar.cities'), citiesInfo, true),
      powerSection = section('power', t('Sidebar.power'), powerInfo, true),
      sections = [worldSection, unitSection, citiesSection, powerSection];

    host.replaceChildren(
      s(
        '<div id="top-bar"></div>',
        gameInfo,
        playerInfo,
        secondaryActionArea,
        gameMenu
      ),
      map,
      s('<div id="sidebar"></div>', ...sections),
      actionArea
    );

    // Made by `start`, once there's a map.
    let deps!: GameScreenDeps,
      turnControls: TurnControls | null = null,
      unitPanel: UnitPanel | null = null,
      secondaryActions!: Actions,
      citiesList: CitiesList | null = null,
      powerList!: PowerList,
      observerBar: ObserverBar | null = null;

    return {
      map: { canvas, minimap, covers: sections },

      start: (given) => {
        deps = given;

        const {
          player,
          cities,
          portal,
          transport,
          centreActiveUnit,
          dismiss,
          setActiveUnit,
          unitAction,
        } = deps;

        unitPanel = parts.unitPanel(unitInfo, {
          portal,
          transport,
          setActiveUnit,
          unitAction,
        });

        if (unitPanel.strip) {
          actionArea.before(unitPanel.strip);
        }

        citiesList = new CitiesList(
          citiesInfo,
          player(),
          portal,
          undefined,
          cities
        );
        powerList = new PowerList(powerInfo, transport);
        turnControls = parts.turnControls(actionArea, {
          centreActiveUnit,
          dismiss,
          portal,
          transport,
        });
        secondaryActions = new Actions(secondaryActionArea, portal, transport);
        gameMenu.append(parts.gameMenu(deps.gameMenu));
      },

      update: ({
        data,
        turn,
        waiting,
        primary,
        kept,
        secondary,
        unit,
        unitTile,
        viewer,
      }) => {
        const { player } = data,
          { portal, transport } = deps,
          // As its key opens it (#166).
          report = (name: string, title: string): Report => ({
            key: reportEntries.get(name)?.key ?? '',
            open: () => openReport(name, { player, portal, transport }),
            title,
          });

        turnControls!.build({
          primary,
          kept,
          actions: player.actions,
          waiting,
          player,
          turn,
        });
        secondaryActions.build(secondary, player);
        unitPanel!.actions(unit, unitTile);

        new GameDetails(
          gameInfo,
          data.turn,
          data.year,
          data.difficulty,
          data.yearsPerTurn ?? null
        ).build();
        new PlayerDetails(playerInfo, player, transport, {
          science: report('scienceReport', t('ScienceReport.title')),
          trade: report('tradeReport', t('TradeReport.title')),
        }).build();

        powerList.turn(turn, viewer);
      },

      showUnit: (unit) => {
        // With no unit active, its section goes rather than standing empty over the map (#697). Shown before the card
        //  is drawn, so the card can measure itself (#743).
        unitSection.hidden = unit === null;
        unitPanel!.update(unit);
      },

      showWaiting: (text) => {
        waiting.textContent = text;
      },

      showObserver: (state) => {
        // The whole map is nobody's game (#613): the player's panel would show whoever shapes the payload, and the
        //  cities nobody's (#2022).
        const nobodys = state.view.kind === 'world';

        playerInfo.hidden = nobodys;
        citiesSection.hidden = nobodys;

        if (observerBar === null) {
          observerBar = new ObserverBar(map, deps.transport, state);
        } else {
          observerBar.update(state);
        }
      },

      nextTurn: () => turnControls?.nextTurn() ?? null,

      hasFirstAction: () => turnControls!.firstAction() !== null,

      focusFirstAction: () => turnControls!.firstAction()?.focus(),

      dispose: () => {
        unitPanel?.dispose();
        citiesList?.dispose();
      },
    };
  };

export default gameLayout;
