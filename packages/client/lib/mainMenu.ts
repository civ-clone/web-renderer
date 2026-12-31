// Leaving a game for the main menu without a new page (#673): Quit, a game's ending, and a game that can't be drawn all
//  used to reload, which needed every file again and hung on a poor connection. The page says how (`Renderer`), as it
//  is the one that can take a game down and open the menu again; before it has, or on a page that can't, the way back
//  is still a reload.

import type { GameSetupPreset } from './gameSetup';

/** Takes the game down and opens the main menu again, on the same page. */
export type MainMenuReturn = () => void;

let toMainMenu: MainMenuReturn | null = null;

/** Goes back to the main menu with `mainMenuReturn` from now on, or by reloading, given null. */
export const provideMainMenuReturn = (
  mainMenuReturn: MainMenuReturn | null
): void => {
  toMainMenu = mainMenuReturn;
};

/**
 * Leaves the game for the main menu: on this page where it can be, or with `reload`. The caller has already asked,
 *  where there was something to ask.
 */
export const returnToMainMenu = (
  reload: () => void = (): void => window.location.reload()
): void => (toMainMenu ?? reload)();

// How many times the page has left what it had open (a game, or the menu) for something else, without a new page.
let left = 0;

/** Notes that the page has left what it had open: whatever was still on its way for it is no longer wanted. */
export const pageLeft = (): void => {
  left++;
};

/**
 * Whether the page still has open what it had when this was called: asked again after waiting for something (art
 *  fetched, say), before going on with it. A reload used to end whatever was still waiting; now the page outlives it
 *  (#673), and a new game still being readied mustn't start in the worker of a save loaded meanwhile.
 */
export const whileOpen = (): (() => boolean) => {
  const opened = left;

  return (): boolean => left === opened;
};

/** Opens the interface's own game setup, as Customise… does, with what `preset` says of it. */
export type SetUpGame = (preset?: GameSetupPreset) => void;

/** Something the main menu offers that isn't the menu's own to know of, each word read as the menu is built. */
export type MainMenuExtra = {
  name: string;
  label: () => string;
  /** The key that does the same, as one letter. */
  hotkey: () => string;
  /**
   * Given what takes the menu away, for something that starts a game (#2353), as the menu's own New Game is; and what
   *  opens the game setup, for something that starts one there (#162).
   */
  action: (finished: () => void, setUp: SetUpGame) => void;
  /** Whether the menu offers it, asked as the menu is built: always, where this isn't given. */
  shown?: () => boolean;
};

const extras: MainMenuExtra[] = [];

/** Has the main menu offer `extra` whenever it offers a new game, from the next time it is built. */
export const addMainMenuExtra = (extra: MainMenuExtra): void => {
  if (!extras.some(({ name }) => name === extra.name)) {
    extras.push(extra);
  }
};

/** What the main menu offers beside a new game just now: each extra, but one that says it isn't to be (`shown`). */
export const mainMenuExtras = (): MainMenuExtra[] =>
  extras.filter(({ shown }) => shown?.() ?? true);

let newGame: (() => void) | null = null,
  setUpGame: SetUpGame | null = null,
  takeMenuAway: (() => void) | null = null;

const newGameListeners = new Set<() => void>();

/**
 * The way to ask which new game to start, while the menu that asks is up, and the way to its setup (`SetUpGame`). Returns
 *  what withdraws them, if they are still the way. `finished` takes the menu away, for a game started from elsewhere over
 *  it (`mainMenuFinished`), as the menu's own is.
 */
export const provideNewGame = (
  ask: (() => void) | null,
  setUp: SetUpGame | null = null,
  finished: (() => void) | null = null
): (() => void) => {
  const changed = (newGame === null) !== (ask === null);

  newGame = ask;
  setUpGame = ask === null ? null : setUp;
  takeMenuAway = ask === null ? null : finished;

  if (changed) {
    [...newGameListeners].forEach((listener) => listener());
  }

  return (): void => {
    if (newGame === ask && ask !== null) {
      newGame = null;
      setUpGame = null;
      takeMenuAway = null;

      [...newGameListeners].forEach((listener) => listener());
    }
  };
};

/** Whether a menu is up that can be asked for a new game. */
export const canOpenNewGame = (): boolean => newGame !== null;

/** Calls `listener` whenever a way to a new game comes or goes. Returns what stops it. */
export const onNewGameWay = (listener: () => void): (() => void) => {
  newGameListeners.add(listener);

  return (): void => void newGameListeners.delete(listener);
};

/** Takes away the menu that is up, if one is: for what starts a game over it from somewhere other than its items. */
export const mainMenuFinished = (): void => takeMenuAway?.();

let startingNewGame = false;

/** Says a new game that was chosen is being started, or no longer is: between the last question and the menu going. */
export const newGameStarting = (starting: boolean): void => {
  startingNewGame = starting;
};

/** Whether a new game that was chosen is being started: nothing is asked any more, and the menu has yet to go. */
export const isNewGameStarting = (): boolean => startingNewGame;

/** Asks which new game to start, as the menu's own item does. Whether there was a menu to ask. */
export const openNewGame = (): boolean => {
  const ask = newGame;

  ask?.();

  return ask !== null;
};

/** Opens the game setup with `preset`, as Customise… does. Whether there was a menu to open it over. */
export const openGameSetup = (preset?: GameSetupPreset): boolean => {
  const setUp = setUpGame;

  setUp?.(preset);

  return setUp !== null;
};

export default returnToMainMenu;
