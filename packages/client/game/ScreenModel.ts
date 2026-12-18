import {
  GameData,
  PlayerAction,
  Tile,
  Unit,
} from '@civ-clone/ui-protocol/types';
import Dismissals from '../lib/dismissals';
import Notices from './Notices';
import { actionKey } from '../lib/nextTurnQueue';
import partitionActions from '../lib/playerActionPanels';

// What the screen round the map shows of the game (#2184), worked out from the latest data for each time it's drawn,
//  with no interface in it: the player's actions by where they belong, without those dismissed for the turn (#416), the
//  active unit's orders, and whose view the page has.

/** What the screen shows, as of the data it was worked out from. */
export type ScreenState = {
  /** The player, the turn, the year and the difficulty. */
  data: GameData;
  /** The game's turn. */
  turn: number;
  /** Whether the turn has ended and the next one hasn't come. */
  waiting: boolean;
  /** The actions that go with ending the turn, in priority order, the page's notices among them. */
  primary: PlayerAction[];
  /** Those of them the player hasn't dismissed this turn (#416). */
  kept: PlayerAction[];
  /** The player's other actions, in the player's order. */
  secondary: PlayerAction[];
  /** The unit to give orders to: none while waiting. */
  unit: Unit | null;
  /** The active unit's tile, as the world holds it. */
  unitTile: Tile | null;
  /** Whose view the page has: the player's, or while watching (#607) whichever was chosen. */
  viewer: string;
};

export type ScreenModelDeps = {
  /** A notification dismissed (#416): the screen is drawn again, and auto end turn looked at again, now. */
  changed?: () => void;
  /** The notifications dismissed this turn (#416), which auto end turn reads too. */
  dismissals?: Dismissals;
  /** The page's notices, cleared as the player ends their turn. */
  notices: Pick<Notices, 'actions'>;
  /** The game's turn now, which a dismissal is for: it may be newer than the state last drawn's (#416). */
  turn?: () => number;
  /** Whose view the page has, while watching (#607): several civilizations' or the whole map's is shaped as one of
   *  them, so the player alone doesn't say (#2022). */
  viewer?: () => string | null;
  world: { get(x: number, y: number): Tile };
};

export class ScreenModel {
  #deps: ScreenModelDeps;
  #dismissals: Dismissals;
  #turn = 0;

  constructor(deps: ScreenModelDeps) {
    this.#deps = deps;
    this.#dismissals = deps.dismissals ?? new Dismissals();
  }

  /** Dismisses `action`: a notice for good, as opening it does, and a city in disorder for the rest of the turn. */
  dismiss(action: PlayerAction): void {
    if (action._ === 'Notice') {
      (action.value as unknown as { dismiss(): void }).dismiss();
    } else {
      this.#dismissals.dismiss(
        actionKey(action),
        this.#deps.turn?.() ?? this.#turn
      );
    }

    this.#deps.changed?.();
  }

  /** What the screen shows of `data`, with `activeUnit` the player's active unit. */
  state(
    data: GameData,
    activeUnit: Unit | null,
    waiting: boolean
  ): ScreenState {
    const { notices, viewer, world } = this.#deps,
      { primary, secondary } = partitionActions(
        data.player.actions,
        notices.actions(data, waiting),
        waiting
      ),
      turn = Number(data.turn?.value ?? 0);

    this.#turn = turn;

    return {
      data,
      turn,
      waiting,
      primary,
      kept: primary.filter(
        (action) => !this.#dismissals.has(actionKey(action), turn)
      ),
      secondary,
      unit: waiting ? null : activeUnit,
      unitTile:
        activeUnit === null
          ? null
          : world.get(activeUnit.tile.x, activeUnit.tile.y),
      viewer: viewer?.() ?? data.player.id,
    };
  }
}

export default ScreenModel;
