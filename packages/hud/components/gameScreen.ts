import { defineSlot } from '@civ-clone/ui-platform/lib/interfaceMode';

// The interface's `gameScreen` slot (#2184): what lays out the screen a game is played on, into the page's empty
//  `#game`. The page knows none of its markup. An interface may use the layout the others do (`gameLayout`), change
//  it, or draw one of its own.

/** The parts of the screen that the game draws into. */
export type GameScreenAreas = {
  // The player's actions, and the end of the turn (`turnControls`).
  actionArea: HTMLElement;
  // The player's other actions, such as a revolution.
  secondaryActionArea: HTMLElement;
  // The active unit, and its actions where they're apart from it (`unitPanel`).
  unitInfo: HTMLElement;
  unitActionArea: HTMLElement;
  // The Game menu's button.
  gameMenu: HTMLElement;
  // The turn and the year, and the player's empire.
  gameInfo: HTMLElement;
  playerInfo: HTMLElement;
  // What holds the map, what's said over it, and the canvas it's drawn on.
  mapWrapper: HTMLElement;
  mapPortal: HTMLCanvasElement;
  minimapCanvas: HTMLCanvasElement;
  // What floats over the map, so the active unit is kept clear of it.
  coversMap: HTMLElement[];
  // The lists of cities (#700) and power (#701, #708): a screen without one goes without.
  citiesList: HTMLElement | null;
  powerList: HTMLElement | null;
};

/** Lays the screen out in `host`, in place of whatever is there. */
export type GameScreen = (host: HTMLElement) => GameScreenAreas;

export const gameScreen = defineSlot<GameScreen>('gameScreen');

export default gameScreen;
