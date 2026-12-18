import { PlayerAction } from '@civ-clone/ui-protocol/types';
import Actions from '@civ-clone/ui-hud/components/Actions';
import GameDetails from '@civ-clone/ui-hud/components/GameDetails';
import PlayerDetails from '@civ-clone/ui-hud/components/PlayerDetails';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import PowerList from '@civ-clone/ui-hud/components/PowerList';
import { openReport } from '@civ-clone/ui-reports/components/reports';
import reportEntries from '@civ-clone/ui-client/lib/reportEntries';
import { ScreenState } from '@civ-clone/ui-client/game/ScreenModel';
import Transport from '@civ-clone/ui-client/Transport';
import { UnitPanel } from '@civ-clone/ui-hud/components/unitPanel';
import turnControls, {
  NextTurnControl,
  TurnControls,
} from '@civ-clone/ui-hud/components/turnControls';
import { t } from 'i18next';

// The panels around the map: the player's actions (the end-turn area, which the interface's `turnControls` fill
//  (#860), and the secondary panel), the active unit's action buttons, and the game and player details. Rebuilt on
//  every render from what `ScreenModel` says the screen shows. The sidebar's Power list is told the turn, and asks for itself on a new one (#701,
//  #708).
//
// Reaches beyond its own panels in one place: `build` moves the primary panel to the end of `gameArea` when it isn't
//  there already. Not every time: a panel put back in the page plays its rows' entrance again (#416).

export type HudDeps = {
  actionArea: HTMLElement;
  // The Next Turn button's units item (#702), under an interface that has one: the map centred on the active unit.
  centreActiveUnit?: () => void;
  // An action dismissed for the turn (#416).
  dismiss: (action: PlayerAction) => void;
  gameArea: HTMLElement;
  gameInfo: HTMLElement;
  playerInfo: HTMLElement;
  portal: MapPortal;
  // The sidebar's Power list (#701, #708), when the page has it.
  power?: Pick<PowerList, 'turn'> | null;
  secondaryActionArea: HTMLElement;
  transport: Transport;
  // The active unit's actions, as the interface shows them (#860).
  unitActions: Pick<UnitPanel, 'actions'>;
};

export class Hud {
  #deps: HudDeps;
  // The end-turn area, as the interface fills it (#860).
  #turnControls: TurnControls;
  #secondaryActions: Actions;

  constructor(deps: HudDeps) {
    this.#deps = deps;

    const { actionArea, portal, secondaryActionArea, transport } = deps;

    this.#turnControls = turnControls.current()(actionArea, {
      centreActiveUnit: deps.centreActiveUnit ?? (() => {}),
      dismiss: deps.dismiss,
      portal,
      transport,
    });
    this.#secondaryActions = new Actions(
      secondaryActionArea,
      portal,
      transport
    );
  }

  /** The Next Turn button, if the interface has one: Enter and Shift+Enter press and skip it (`InputController`). */
  nextTurn(): NextTurnControl | null {
    return this.#turnControls.nextTurn();
  }

  build({
    data,
    turn,
    waiting,
    primary,
    kept,
    secondary,
    unit,
    unitTile,
    viewer,
  }: ScreenState): void {
    const { gameArea, gameInfo, playerInfo, portal, power, transport } =
      this.#deps;

    this.#turnControls.build({
      primary,
      kept,
      actions: data.player.actions,
      waiting,
      player: data.player,
      turn,
    });

    this.#secondaryActions.build(secondary);

    this.#deps.unitActions.actions(unit, unitTile);

    if (gameArea.lastElementChild !== this.#deps.actionArea) {
      gameArea.append(this.#deps.actionArea);
    }

    const gameDetails = new GameDetails(
      gameInfo,
      data.turn,
      data.year,
      data.difficulty
    );

    gameDetails.build();

    const playerDetails = new PlayerDetails(
      playerInfo,
      data.player,
      transport,
      {
        // As their keys open them (#166).
        science: {
          key: reportEntries.get('scienceReport')?.key ?? '',
          open: () =>
            openReport('scienceReport', {
              player: data.player,
              portal,
              transport,
            }),
          title: t('ScienceReport.title'),
        },
        trade: {
          key: reportEntries.get('tradeReport')?.key ?? '',
          open: () =>
            openReport('tradeReport', {
              player: data.player,
              portal,
              transport,
            }),
          title: t('TradeReport.title'),
        },
      }
    );

    playerDetails.build();

    power?.turn(turn, viewer);
  }
}

export default Hud;
