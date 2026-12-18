import { City, Player, PlayerAction, Unit } from '@civ-clone/ui-protocol/types';
import { GameMenuRows } from '@civ-clone/ui-client/lib/gameMenu';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import { NextTurnControl } from './turnControls';
import { ObserverState } from '@civ-clone/ui-protocol/observer';
import { ScreenState } from '@civ-clone/ui-client/game/ScreenModel';
import Transport from '@civ-clone/ui-client/Transport';
import { defineSlot } from '@civ-clone/ui-platform/lib/interfaceMode';

// The interface's `gameScreen` slot (#2184): the screen a game is played on, laid out in the page's empty `#game`. The
//  page knows none of its markup: it gives the map the canvases the screen placed, tells the screen what the game is
//  now (`ScreenModel`), and is asked for what the player chose. An interface may use the layout the others do
//  (`gameLayout`, with parts of its own), or draw a screen of its own.

/** Where the screen has the map. */
export type MapPlace = {
  /** The map's, in an element of its own which the map fills, and whose size it follows. Only the map's once it's made:
   *  it may put another in its place. */
  canvas: HTMLCanvasElement;
  minimap: HTMLCanvasElement;
  /** What floats over the map, so the active unit is kept clear of it: as much of each as shows within its parent. */
  covers: HTMLElement[];
};

/** What the screen asks of the game, and what it shows that isn't in its state. */
export type GameScreenDeps = {
  /** The player, or, for a game being watched, whoever the view is shaped as. */
  player: () => Player;
  /** The cities to list: the player's, or those of every civilization watched (#2022). */
  cities: (player: Player) => City[];
  /** The map, for opening a city, and for the reports. */
  portal: MapPortal;
  transport: Transport;
  centreActiveUnit: () => void;
  /** Dismisses an action for the turn (#416). The screen is updated after it. */
  dismiss: (action: PlayerAction) => void;
  /** Makes a unit chosen on the screen the active one, as choosing it from the map does (#482). */
  setActiveUnit: (unit: Unit) => void;
  /** Gives a unit an order, as its key would (#543), with what the player chose for it, if it offers a choice. */
  unitAction: (unitId: string, unitAction: string, choice?: string) => void;
  /** What the Game menu offers, asked each time it opens. */
  gameMenu: () => GameMenuRows;
};

export interface GameScreen {
  readonly map: MapPlace;
  /** Draws the rest of the screen, once there's a map: once, and before it's told or asked anything but `nextTurn` and
   *  `dispose`, which may come first where the game stopped as it started. What's shown comes in any order after it: a
   *  game being watched says so before its first `update`. */
  start(deps: GameScreenDeps): void;
  /** Shows the game as it is now. */
  update(state: ScreenState): void;
  /** Shows the active unit, or that there's none: at once, apart from `update`, and again as its art changes. */
  showUnit(unit: Unit | null): void;
  /** Says why the controls have stopped responding, or with nothing, that they haven't. */
  showWaiting(text: string): void;
  /** For a game being watched (#607): what it's seen as, and its pace, as they change. */
  showObserver(state: ObserverState): void;
  /** The one control for the turn, if the screen has one and has started. */
  nextTurn(): NextTurnControl | null;
  /** The first of the player's actions, which Tab goes to. */
  hasFirstAction(): boolean;
  focusFirstAction(): void;
  /** Stops listening: the game has ended, or been left, or stopped before the screen was started. */
  dispose(): void;
}

/** Lays a screen out in `host`, in place of whatever is there. */
export type GameScreenFactory = (host: HTMLElement) => GameScreen;

export const gameScreen = defineSlot<GameScreenFactory>('gameScreen');

export default gameScreen;
