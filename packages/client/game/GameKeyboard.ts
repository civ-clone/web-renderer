// What each key does in a game (#2183), as commands for the interface to carry out: no page is needed. A key is the
//  first of these it can be: giving up a long-range order, saving, Find City, a window's own key, the active unit's
//  order, then the turn, the map and the trade rates. A report's key opens it, and then goes on as any other does.

import { gameLacks } from '../lib/gameLacks';
import { PlayerAction, Tile, Unit } from '@civ-clone/ui-protocol/types';
import gameKeys, { zoomKeys } from '../lib/gameKeys';
import reportEntries, { reportForKey } from '../lib/reportEntries';
import { hasLandmarks } from '../lib/landmarks';
import { hasTileMarks } from '../lib/tileMarks';

/** Something a key asks of the interface. */
export type KeyCommand =
  // Gives up choosing a tile for a long-range order (M2b).
  | { do: 'endPicking' }
  | { do: 'openReport'; report: string }
  | { do: 'saveGame' }
  | { do: 'findCity' }
  // Hands the key to the modal window on top.
  | { do: 'passToWindow' }
  // Takes the focus off whatever has it.
  | { do: 'blur' }
  // The Next Turn button's (#702): presses it, or skips its item.
  | { do: 'pressNextTurn' }
  | { do: 'skipNextTurn' }
  // Ends the turn, where there's no such button.
  | { do: 'endTurn' }
  | { do: 'focusFirstAction' }
  | { do: 'centre'; tile: Tile }
  | { do: 'wait' }
  | { do: 'toggleUnits' }
  | { do: 'toggleYields' }
  | { do: 'toggleTileIcons' }
  | { do: 'toggleLandmarkNames' }
  | { do: 'toggleGrid' }
  | { do: 'zoom'; steps: number }
  // Turns the map, by eighths of a turn, or back to north.
  | { do: 'turnMap'; by: number | 'north' }
  | { do: 'openTradeRates'; action: PlayerAction }
  | { do: 'enableCheats' };

/** A key as it was pressed. */
export type KeyPress = {
  /** The key, as `mappedKey` gives it. */
  key: string;
  /** What it typed, before any mapping. */
  typed: string;
  /** Where it is on a US keyboard (`KeyboardEvent#code`). */
  code: string;
  shift: boolean;
  /** Whether Ctrl, Cmd or Alt was held. */
  modified: boolean;
  /** Whether it's a repeat of one held down. */
  repeat: boolean;
  /** Whether what it was typed into answers Enter itself (a button, a field), takes text, or is the Next Turn button. */
  into: { takesEnter: boolean; takesText: boolean; nextTurn: boolean };
};

/** How the game and the interface stand as a key is pressed, and the one thing done as it's decided (`pressUnitKey`). */
export type KeyState = {
  /** Whether a tile's being chosen for a long-range order. */
  picking(): boolean;
  /** Whether a modal window is open, and whether any window is. */
  modalOpen(): boolean;
  windowOpen(): boolean;
  /** What has the focus: the page itself, something on it, or nothing. */
  focus(): 'page' | 'element' | null;
  /** Whether the whole map is being watched, which is nobody's game: no civilization's own reports then. */
  nobodys(): boolean;
  /** Plays the key as the active unit's order: whether it was one. */
  pressUnitKey(key: string): boolean;
  activeUnit(): Unit | null;
  /**
   * The Next Turn button, or null for an interface without one. `meeting` is whether talks wait on the player's answer,
   *  which are all it's pressed for while the game waits for the next turn.
   */
  nextTurn(): { meeting: boolean } | null;
  /** Whether the turn has been ended and the game is waiting for the next one. */
  waiting(): boolean;
  player(): { actions: PlayerAction[]; mandatoryActions: PlayerAction[] };
  /** Whether there's an action for `focusFirstAction` to focus. */
  hasFirstAction(): boolean;
};

/** What to do about a key: `prevent` keeps the browser from acting on it, `stop` anything else on the page. */
export type KeyAnswer = {
  commands: KeyCommand[];
  prevent: boolean;
  stop: boolean;
};

// The keys that turn a map that turns (the 3D map, docs/3d-renderer.md §9.1), by eighths of a turn, and the one that
//  turns it back to north. None is a unit's order, nor the numeric keypad's (`mappedKey`).
const turnKeys: { [key: string]: number | 'north' } = {
    '[': -1,
    ']': 1,
    '\\': 'north',
  },
  // And the same keys where they are on a US keyboard, for layouts that type them only with AltGr or Option, which the
  //  game leaves to the browser: only where what they type there is none of the game's own keys. A German keyboard
  //  types ü, + and # on them, and + is the trade rates'.
  turnCodes: { [code: string]: number | 'north' } = {
    BracketLeft: -1,
    BracketRight: 1,
    Backslash: 'north',
  },
  // What a key types that's the game's own whatever key types it: a letter or digit (a unit's order, a report), the
  //  trade rates' `+` and `-`, or the Civilopedia's `?` and a window's filter's `/` (which Dvorak types on `[`).
  gameKey = (key: string): boolean => /^[a-z0-9+\-=/?]$/i.test(key),
  // A letter as typed with Shift alone deciding its case, so Caps Lock doesn't turn `p` (CleanPollution) into `P`
  //  (Pillage), or `d` into `D` (Disband) (#479).
  withoutCapsLock = (key: string, shift: boolean): string =>
    /^[a-z]$/i.test(key)
      ? shift
        ? key.toUpperCase()
        : key.toLowerCase()
      : key,
  // Keeps the key from the browser, with or without something to do: a key held down does its command once.
  taken = (...commands: KeyCommand[]): KeyAnswer => ({
    commands,
    prevent: true,
    stop: false,
  }),
  // And from the rest of the page.
  takenAlone = (...commands: KeyCommand[]): KeyAnswer => ({
    commands,
    prevent: true,
    stop: true,
  }),
  // Leaves it to the browser too.
  shared = (...commands: KeyCommand[]): KeyAnswer => ({
    commands,
    prevent: false,
    stop: false,
  });

export class GameKeyboard {
  #lastShiftedCode = '';
  // The zoom key being held down (#1101), whose repeats carry on zooming: none for a key first pressed elsewhere, as `x`
  //  closing the city screen, held on after it's closed. Let go of any key, none.
  #zoomKeyHeld: string | null = null;

  /** A key was let go. */
  release(): void {
    this.#zoomKeyHeld = null;
  }

  /**
   * A key was pressed: what to do about it, as things stand. Not a way to look a key up, so call it once for each press:
   *  the active unit's order is played here (`pressUnitKey`), as the turn's and the map's keys are only tried if the
   *  unit doesn't take it, and held keys and the cheats' sequence are remembered.
   */
  press(press: KeyPress, state: KeyState): KeyAnswer {
    // None of the game's keys takes Ctrl, Cmd or Alt: those are the browser's (Ctrl+R reloads, Ctrl+F finds), and
    //  must not also build a road or fortify (#479).
    if (press.modified) {
      return shared();
    }

    const key = withoutCapsLock(press.key, press.shift),
      modal = state.modalOpen();

    // Escape gives up choosing a tile for a long-range order (M2b), wherever the focus is: its window may not have it.
    //  A modal window opened over the map since (a city, a report) answers Escape first.
    if (key === 'Escape' && !modal && state.picking()) {
      return taken({ do: 'endPicking' });
    }

    // The reports' keys (#166), and a game's plugins' reports': read as the key is pressed. Not over a modal window,
    //  which would leave the report drawn but out of reach until the modal one closes (#183).
    const report = reportForKey(key);

    if (report === null || modal) {
      return this.#answer(press, key, report !== null, state);
    }

    const opened: KeyCommand[] =
        (reportEntries.get(report)?.everyones || !state.nobodys()) &&
        // Nor one about what this game has none of (#2353).
        !gameLacks(reportEntries.get(report)?.needs)
          ? [{ do: 'openReport', report }]
          : [],
      // Its key goes on as any other does.
      { commands, stop } = this.#answer(press, key, true, state);

    // Opened or not: F5 would reload the page.
    return { commands: [...opened, ...commands], prevent: true, stop };
  }

  // What `key` does beside opening a report, which `isReport` says it's for.
  #answer(
    press: KeyPress,
    key: string,
    isReport: boolean,
    state: KeyState
  ): KeyAnswer {
    const { repeat } = press,
      modal = state.modalOpen();

    // Save Game, as the game menu's, and not over a modal window either. `S`, as `s` is Sleep. Once for a key held
    //  down, not a file for each repeat.
    if (key === gameKeys.saveGame && !modal) {
      // Not part of the Shift+5, Shift+6 sequence below.
      this.#lastShiftedCode = '';

      return repeat ? taken() : taken({ do: 'saveGame' });
    }

    // Find City, with no window open: one takes `/` for its own filter, and may be the list already (#346). Once for a
    //  key held down.
    if (key === gameKeys.findCity && !state.windowOpen()) {
      return repeat ? taken() : taken({ do: 'findCity' });
    }

    if (modal && state.focus() === 'page') {
      return taken({ do: 'passToWindow' });
    }

    // Kept while a move or another order is answered, and played once it has been (#326, #543).
    if (state.pressUnitKey(key)) {
      return takenAlone();
    }

    if (key === 'Escape' && state.focus() !== null) {
      return shared({ do: 'blur' });
    }

    return (
      this.#turnAnswer(press, key, modal, state) ??
      this.#mapAnswer(press, key, isReport, modal, state) ??
      this.#lastAnswer(press, key, modal, state)
    );
  }

  // Ending the turn, and the keyboard's way to the actions.
  #turnAnswer(
    { into, repeat, shift, typed }: KeyPress,
    key: string,
    modal: boolean,
    state: KeyState
  ): KeyAnswer | null {
    const button = state.nextTurn();

    // Not from something that takes Enter itself (a button, a field), nor over a modal window. Shift+Enter on the button
    //  itself skips too: Enter alone there is the button's own click.
    if (
      button !== null &&
      (key === gameKeys.endTurn || (typed === gameKeys.endTurn && shift)) &&
      !modal &&
      (!state.waiting() || button.meeting) &&
      // Once for a key held down: not a run through the queue.
      !repeat &&
      (!into.takesEnter || (shift && into.nextTurn))
    ) {
      return takenAlone({ do: shift ? 'skipNextTurn' : 'pressNextTurn' });
    }

    if (
      button === null &&
      key === gameKeys.endTurn &&
      !state.waiting() &&
      state.player().mandatoryActions.some(({ _ }) => _ === 'EndTurn')
    ) {
      return takenAlone({ do: 'endTurn' });
    }

    return key === gameKeys.firstAction && state.hasFirstAction()
      ? takenAlone({ do: 'focusFirstAction' })
      : null;
  }

  // Where the map looks, and what it shows.
  #mapAnswer(
    { code, into, repeat }: KeyPress,
    key: string,
    isReport: boolean,
    modal: boolean,
    state: KeyState
  ): KeyAnswer | null {
    const unit = state.activeUnit();

    if (key === gameKeys.centre && unit) {
      return shared({ do: 'centre', tile: unit.tile });
    }

    if (key === gameKeys.wait && unit) {
      return takenAlone({ do: 'wait' });
    }

    if (key === gameKeys.toggleUnits) {
      return shared({ do: 'toggleUnits' });
    }

    if (key === gameKeys.toggleYields) {
      return shared({ do: 'toggleYields' });
    }

    // Not as the key's held either: whether every marked tile has its icon is the player's choice, kept like the grid's
    //  below. Nothing in a game that marks no tiles.
    if (key === gameKeys.toggleTileIcons) {
      return !repeat && hasTileMarks()
        ? shared({ do: 'toggleTileIcons' })
        : shared();
    }

    // The landmarks' names on the map, the same way: nothing in a game whose map has none.
    if (key === gameKeys.toggleLandmarkNames) {
      return !repeat && hasLandmarks()
        ? shared({ do: 'toggleLandmarkNames' })
        : shared();
    }

    // Not as the key's held: it changes the player's choice, which is kept, and would flicker.
    if (key === gameKeys.toggleGrid) {
      return repeat ? shared() : shared({ do: 'toggleGrid' });
    }

    if (modal || into.takesText) {
      return null;
    }

    // Held down, it carries on zooming, if it zoomed when first pressed: the map draws what's asked within a frame
    //  once.
    if (key in zoomKeys && (!repeat || this.#zoomKeyHeld === key)) {
      this.#zoomKeyHeld = key;

      return taken({ do: 'zoom', steps: zoomKeys[key]! });
    }

    const by =
      turnKeys[key] ??
      // A report's key (#166) is the report's, wherever it is on the keyboard.
      (gameKey(key) || isReport ? undefined : turnCodes[code]);

    // Once for each press: held down, it would spin.
    return by !== undefined && !repeat ? taken({ do: 'turnMap', by }) : null;
  }

  // The trade rates, and the cheats.
  #lastAnswer(
    { code, repeat, shift }: KeyPress,
    key: string,
    modal: boolean,
    state: KeyState
  ): KeyAnswer {
    // Adjust trade rates, when the engine offers it (#274), and not over a modal window (#183). On the key typed, so
    //  Shift+= and the numeric keypad's both count, on any layout (#662). Once for a key held down.
    if (
      (key === gameKeys.tradeRates || key === gameKeys.tradeRatesDown) &&
      !modal
    ) {
      const action = state
        .player()
        .actions.find(({ _ }) => _ === 'AdjustTradeRates');

      if (action) {
        return repeat ? taken() : taken({ do: 'openTradeRates', action });
      }
    }

    // Shift+5 then Shift+6, as in Civ1: turns on the game menu's cheat items for this session. Matched on the physical
    //  keys, because what Shift+5 types depends on the keyboard layout. Shift itself, pressed again between the two,
    //  doesn't break the sequence (#479).
    if (key === 'Shift') {
      return shared();
    }

    const shiftedCode = shift ? code : '';

    if (this.#lastShiftedCode === 'Digit5' && shiftedCode === 'Digit6') {
      return shared({ do: 'enableCheats' });
    }

    this.#lastShiftedCode = shiftedCode;

    return shared();
  }
}

export default GameKeyboard;
