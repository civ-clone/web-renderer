import gameKeys, { zoomKeys } from '@civ-clone/ui-client/lib/gameKeys';
import { GameData, Unit } from '@civ-clone/ui-protocol/types';
import { emit, off, on } from '@dom111/element';
import { t } from 'i18next';
import {
  openCityStatus,
  openCivilizationScore,
  openHappinessReport,
  openIntelligenceReport,
  openMilitaryReport,
  openTopCities,
  openTradeReport,
  openWondersReport,
} from '@civ-clone/ui-reports/components/reports';
import Civilopedia from '@civ-clone/ui-reports/components/Civilopedia';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import MapRenderer from '@civ-clone/ui-map/MapRenderer';
import ScienceReport from '@civ-clone/ui-reports/components/ScienceReport';
import Transport from '@civ-clone/ui-client/Transport';
import { PlayerTradeRates } from '@civ-clone/ui-protocol/types';
import endTurn from '@civ-clone/ui-client/lib/endTurn';
import { mappedKeyFromEvent } from '@civ-clone/ui-platform/lib/mappedKey';
import { openTradeRates } from '@civ-clone/ui-hud/components/Actions/AdjustTradeRates';

// A letter as typed with Shift alone deciding its case, so Caps Lock doesn't turn `p` (CleanPollution) into `P`
//  (Pillage), or `d` into `D` (Disband) (#479).
const withoutCapsLock = (key: string, event: KeyboardEvent): string =>
  /^[a-z]$/i.test(key)
    ? event.shiftKey
      ? key.toUpperCase()
      : key.toLowerCase()
    : key;

// The game's keyboard: the leader screens (F1 to F9), the Civilopedia (`?`), a key passed on to a modal
//  window, Shift+S to save, the unit keys, Escape, Enter to end the turn, Tab to the first action, `c`/`w`/`t`/`y`/`g`,
//  `z`/`x` to zoom the map in and out, `+`/`-` for the trade rates, and the Shift+5, Shift+6 cheat sequence.
//
// Registered on `document` in the bubble phase, after `ReloadGuard` (which must stay the first bubble listener: it
//  reads whether the game has started, as F5 is the Trade Report once it has) and after `DebugPanel`'s capture-phase
//  hotkeys. It is the last `keydown` bubble listener on `document`.
//
// Reaches into the document beyond the elements it is given: a key typed while the body has the focus goes to the top
//  `dialog.window.modal[open]`, read from `document` and `document.activeElement` on each key press; Escape blurs
//  `document.activeElement`; and Tab focuses the first action button in `actionArea`.

// What answers Enter for itself, so the Next Turn button doesn't take it from it (#702).
//  A window, open but not modal (a report), keeps it too.
const takesEnter = (target: EventTarget | null): boolean =>
    target instanceof Element &&
    (target.matches(
      'button, a[href], input, select, textarea, summary, [contenteditable], [role="button"]'
    ) ||
      target.closest('dialog') !== null),
  isNextTurn = (target: EventTarget | null): boolean =>
    target instanceof Element && target.matches('.ui-next-turn'),
  // What a letter typed into is for: a window's filter, say, not the map.
  takesText = (target: EventTarget | null): boolean =>
    target instanceof Element &&
    target.matches('input, select, textarea, [contenteditable]'),
  // The keys that turn a map that turns (the 3D map, docs/3d-renderer.md §9.1), by eighths of a turn, and the one that
  //  turns it back to north. None is a unit's order, nor the numeric keypad's (`mappedKey`).
  turnKeys: { [key: string]: number } = { '[': -1, ']': 1 },
  NORTH_KEY = '\\',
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
  gameKey = (key: string): boolean => /^[a-z0-9+\-=/?]$/i.test(key);

export type InputControllerDeps = {
  // The primary actions' area, whose first button Tab focuses.
  actionArea: HTMLElement;
  // Read on every key press, so always the latest rebuild.
  data: () => GameData;
  gameMenu: { enableCheats(): void; findCity(): void; saveGame(): void };
  // Under the new interface (#702): Enter presses the Next Turn button and Shift+Enter skips its item, in place of
  //  Enter ending the turn. Read on every key press, as the HUD makes it.
  //  While waiting, only talks waiting on the player's answer are pressed (`hasMeeting`).
  nextTurn?: () => {
    hasMeeting?(): boolean;
    press(): void;
    skip(): void;
  } | null;
  mapView: Pick<
    MapRenderer,
    | 'centre'
    | 'endPicking'
    | 'picking'
    | 'faceNorth'
    | 'toggleUnits'
    | 'toggleYields'
    | 'toggleGrid'
    | 'turnBy'
    | 'zoomBy'
  >;
  notificationBar: { show(text: string): void };
  // The map as the reports (F1 to F8) hold it.
  portal: MapPortal;
  transport: Transport;
  unitController: {
    active(): Unit | null;
    // Gives up choosing a square for a long-range order (M2b).
    endChoosingTarget?(): void;
    pressKey(key: string): boolean;
    wait(): void;
  };
  // Read on every key press: whether the turn has been ended and the game is waiting for the next one.
  waiting: () => boolean;
};

export class InputController {
  #deps: InputControllerDeps;
  #lastShiftedCode = '';
  #leaderScreensMap: { [key: string]: () => any };
  #listener = (event: KeyboardEvent): void => this.#keydown(event);
  // The zoom key being held down (#1101), whose repeats carry on zooming: none for a key first pressed elsewhere, as `x`
  //  closing the city screen, held on after it's closed. Let go of any key, none.
  #zoomKeyHeld: string | null = null;
  #keyupListener = (): void => {
    this.#zoomKeyHeld = null;
  };

  constructor(deps: InputControllerDeps) {
    this.#deps = deps;

    const { data, portal, transport } = deps;

    this.#leaderScreensMap = {
      [gameKeys.cityStatus]: () =>
        openCityStatus(data().player, portal, transport),
      [gameKeys.militaryReport]: () => openMilitaryReport(transport),
      [gameKeys.intelligenceReport]: () => openIntelligenceReport(transport),
      [gameKeys.happinessReport]: () =>
        openHappinessReport(data().player, portal, transport),
      [gameKeys.tradeReport]: () =>
        openTradeReport(data().player, portal, transport),
      [gameKeys.scienceReport]: () => new ScienceReport(data().player),
      [gameKeys.wondersReport]: () =>
        openWondersReport(data().player, portal, transport),
      [gameKeys.topCities]: () =>
        openTopCities(data().player, portal, transport),
      [gameKeys.civilizationScore]: () => openCivilizationScore(transport),
      // Civ1 opened its Civilopedia from the menu alone (#183).
      [gameKeys.civilopedia]: () => Civilopedia.open(transport),
    };

    on(document, 'keydown', this.#listener);
    on(document, 'keyup', this.#keyupListener);
  }

  // With the game (`GameSession#dispose`): left listening, a game left for the main menu would go on taking the keys.
  dispose(): void {
    off(document, 'keydown', this.#listener);
    off(document, 'keyup', this.#keyupListener);
  }

  #keydown(event: KeyboardEvent): void {
    const {
        actionArea,
        data,
        gameMenu,
        mapView,
        nextTurn,
        notificationBar,
        transport,
        unitController,
        waiting,
      } = this.#deps,
      leaderScreensMap = this.#leaderScreensMap;

    // None of the game's keys takes Ctrl, Cmd or Alt: those are the browser's (Ctrl+R reloads, Ctrl+F finds), and
    //  must not also build a road or fortify (#479).
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    const key = withoutCapsLock(mappedKeyFromEvent(event), event);

    // Escape gives up choosing a square for a long-range order (M2b), wherever the focus is: its window may not have it.
    //  A modal window opened over the map since (a city, a report) answers Escape first.
    if (
      key === 'Escape' &&
      this.#deps.mapView.picking() &&
      document.querySelector('dialog.window.modal[open]') === null
    ) {
      this.#deps.unitController.endChoosingTarget?.();
      this.#deps.mapView.endPicking();

      event.preventDefault();

      return;
    }

    // The open one on top, the last in the page: a closed one isn't drawn, and shouldn't take the keys (#351).
    const modalWindow = Array.from(
      document.querySelectorAll('dialog.window.modal[open]')
    ).pop();

    // Not over a modal window, which would leave the screen drawn but out of reach until the modal one closes (#183).
    if (key in leaderScreensMap && !modalWindow) {
      // Checked by `key`, as mapped, but run by `event.key`: for these keys the two are the same.
      leaderScreensMap[event.key]!();

      event.preventDefault();
    }

    // Save Game, as the game menu's, and not over a modal window either. `S`, as `s` is Sleep. Once for a key held
    //  down, not a file for each repeat.
    if (key === gameKeys.saveGame && !modalWindow) {
      if (!event.repeat) {
        gameMenu.saveGame();
      }

      // Not part of the Shift+5, Shift+6 sequence below.
      this.#lastShiftedCode = '';

      event.preventDefault();

      return;
    }

    // Find City, with no window open: one takes `/` for its own filter, and may be the list already (#346). Once for a
    //  key held down.
    if (
      key === gameKeys.findCity &&
      !document.querySelector('dialog.window[open]')
    ) {
      if (!event.repeat) {
        gameMenu.findCity();
      }

      event.preventDefault();

      return;
    }

    if (document.activeElement === document.body && modalWindow) {
      event.preventDefault();

      emit(
        modalWindow,
        new KeyboardEvent('keydown', {
          key: event.key,
        })
      );

      return;
    }

    // Kept while a move or another order is answered, and played once
    // it has been (#326, #543).
    if (unitController.pressKey(key)) {
      event.stopPropagation();
      event.preventDefault();

      return;
    }

    if (key === 'Escape' && document.activeElement !== null) {
      (document.activeElement as HTMLElement).blur();

      return;
    }

    const button = nextTurn?.() ?? null;

    // Not from something that takes Enter itself (a button, a field), nor over a modal window. Shift+Enter on the button
    //  itself skips too: Enter alone there is the button's own click.
    if (
      button !== null &&
      (key === gameKeys.endTurn ||
        (event.key === gameKeys.endTurn && event.shiftKey)) &&
      !modalWindow &&
      (!waiting() || (button.hasMeeting?.() ?? false)) &&
      // Once for a key held down: not a run through the queue.
      !event.repeat &&
      (!takesEnter(event.target) ||
        (event.shiftKey && isNextTurn(event.target)))
    ) {
      if (event.shiftKey) {
        button.skip();
      } else {
        button.press();
      }

      event.stopPropagation();
      event.preventDefault();

      return;
    }

    if (
      button === null &&
      key === gameKeys.endTurn &&
      !waiting() &&
      data().player.mandatoryActions.some((action) => action._ === 'EndTurn')
    ) {
      endTurn(transport);

      event.stopPropagation();
      event.preventDefault();

      return;
    }

    if (key === gameKeys.firstAction) {
      const topAction = actionArea.querySelector(
        // The first orb, or the Next Turn button (#702).
        'div.action:first-child button, button.ui-next-turn'
      ) as HTMLButtonElement | null;

      if (topAction !== null) {
        topAction.focus();

        event.preventDefault();
        event.stopPropagation();

        return;
      }
    }

    const activeUnit = unitController.active();

    if (key === gameKeys.centre && activeUnit) {
      mapView.centre(activeUnit.tile);

      return;
    }

    if (key === gameKeys.wait && activeUnit) {
      unitController.wait();

      event.stopPropagation();
      event.preventDefault();

      return;
    }

    if (key === gameKeys.toggleUnits) {
      mapView.toggleUnits();

      return;
    }

    if (key === gameKeys.toggleYields) {
      mapView.toggleYields();

      return;
    }

    // Not as the key's held: it changes the player's choice, which is kept, and would flicker.
    if (key === gameKeys.toggleGrid) {
      if (!event.repeat) {
        mapView.toggleGrid();
      }

      return;
    }

    // Held down, it carries on zooming, if it zoomed when first pressed: the map draws what's asked within a frame
    //  once.
    if (
      key in zoomKeys &&
      !modalWindow &&
      !takesText(event.target) &&
      (!event.repeat || this.#zoomKeyHeld === key)
    ) {
      this.#zoomKeyHeld = key;
      this.#deps.mapView.zoomBy(zoomKeys[key]!);

      event.preventDefault();

      return;
    }

    // Once for each press: held down, it would spin.
    const turn =
      key === NORTH_KEY
        ? 'north'
        : turnKeys[key] ?? (gameKey(key) ? undefined : turnCodes[event.code]);

    if (
      turn !== undefined &&
      !modalWindow &&
      !takesText(event.target) &&
      !event.repeat
    ) {
      if (turn === 'north') {
        this.#deps.mapView.faceNorth();
      } else {
        this.#deps.mapView.turnBy(turn);
      }

      event.preventDefault();

      return;
    }

    // Adjust trade rates, when the engine offers it (#274), and not over a modal window (#183). On the key typed, so
    //  Shift+= and the numeric keypad's both count, on any layout (#662). Once for a key held down.
    if (
      (key === gameKeys.tradeRates || key === gameKeys.tradeRatesDown) &&
      !modalWindow
    ) {
      const adjustTradeRates = data().player.actions.find(
        (action) => action._ === 'AdjustTradeRates'
      );

      if (adjustTradeRates) {
        if (!event.repeat) {
          openTradeRates(adjustTradeRates.value as PlayerTradeRates, transport);
        }

        event.preventDefault();

        return;
      }
    }

    // Shift+5 then Shift+6, as in Civ1: turns on the game menu's
    // cheat items for this session. Matched on the physical keys,
    // because what Shift+5 types depends on the keyboard layout.
    // Shift itself, pressed again between the two, doesn't break the
    // sequence (#479).
    if (key === 'Shift') {
      return;
    }

    const shiftedCode = event.shiftKey ? event.code : '';

    if (this.#lastShiftedCode === 'Digit5' && shiftedCode === 'Digit6') {
      gameMenu.enableCheats();

      notificationBar.show(t('GameMenu.cheat.enabled'));

      return;
    }

    this.#lastShiftedCode = shiftedCode;
  }
}

export default InputController;
