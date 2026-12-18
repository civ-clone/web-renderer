import { GameData, PlayerTradeRates, Unit } from '@civ-clone/ui-protocol/types';
import GameKeyboard, {
  KeyCommand,
  KeyPress,
  KeyState,
} from '@civ-clone/ui-client/game/GameKeyboard';
import { emit, off, on } from '@dom111/element';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import MapRenderer from '@civ-clone/ui-map/MapRenderer';
import Transport from '@civ-clone/ui-client/Transport';
import endTurn from '@civ-clone/ui-client/lib/endTurn';
import { mappedKeyFromEvent } from '@civ-clone/ui-platform/lib/mappedKey';
import { openReport } from '@civ-clone/ui-reports/components/reports';
import { openTradeRates } from '@civ-clone/ui-hud/components/Actions/AdjustTradeRates';
import { t } from 'i18next';
import { toggleTileIcons } from '@civ-clone/ui-client/lib/tileIcons';

// The game's keyboard on the page: reads each key press, asks `GameKeyboard` what it does, and carries it out (#2183).
//
// Its keys are the leader screens (F1 to F9), the Civilopedia (`?`), a key passed on to a modal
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
    target.matches('input, select, textarea, [contenteditable]');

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
  // Whether the whole map is being watched, which is nobody's game: no civilization's own reports then.
  nobodys?: () => boolean;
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

// What Tab focuses: the first orb, or the Next Turn button (#702).
const FIRST_ACTION = 'div.action:first-child button, button.ui-next-turn';

export class InputController {
  #deps: InputControllerDeps;
  #keyboard = new GameKeyboard();
  #listener = (event: KeyboardEvent): void => this.#keydown(event);
  #keyupListener = (): void => this.#keyboard.release();

  constructor(deps: InputControllerDeps) {
    this.#deps = deps;

    on(document, 'keydown', this.#listener);
    on(document, 'keyup', this.#keyupListener);
  }

  // With the game (`GameSession#dispose`): left listening, a game left for the main menu would go on taking the keys.
  dispose(): void {
    off(document, 'keydown', this.#listener);
    off(document, 'keyup', this.#keyupListener);
  }

  #keydown(event: KeyboardEvent): void {
    // The open one on top, the last in the page: a closed one isn't drawn, and shouldn't take the keys (#351).
    const modalWindow =
        Array.from(
          document.querySelectorAll('dialog.window.modal[open]')
        ).pop() ?? null,
      { commands, prevent, stop } = this.#keyboard.press(
        this.#pressOf(event),
        this.#state(modalWindow)
      );

    commands.forEach((command) => this.#run(command, event, modalWindow));

    if (stop) {
      event.stopPropagation();
    }

    if (prevent) {
      event.preventDefault();
    }
  }

  #pressOf(event: KeyboardEvent): KeyPress {
    return {
      key: mappedKeyFromEvent(event),
      typed: event.key,
      code: event.code,
      shift: event.shiftKey,
      modified: event.ctrlKey || event.metaKey || event.altKey,
      repeat: event.repeat,
      into: {
        takesEnter: takesEnter(event.target),
        takesText: takesText(event.target),
        nextTurn: isNextTurn(event.target),
      },
    };
  }

  #state(modalWindow: Element | null): KeyState {
    const { actionArea, data, mapView, nextTurn, unitController, waiting } =
      this.#deps;

    return {
      picking: () => mapView.picking(),
      modalOpen: () => modalWindow !== null,
      windowOpen: () => document.querySelector('dialog.window[open]') !== null,
      focus: () =>
        document.activeElement === null
          ? null
          : document.activeElement === document.body
          ? 'page'
          : 'element',
      nobodys: () => this.#deps.nobodys?.() ?? false,
      pressUnitKey: (key) => unitController.pressKey(key),
      activeUnit: () => unitController.active(),
      nextTurn: () => {
        const button = nextTurn?.() ?? null;

        return button && { meeting: button.hasMeeting?.() ?? false };
      },
      waiting,
      player: () => data().player,
      hasFirstAction: () => actionArea.querySelector(FIRST_ACTION) !== null,
    };
  }

  #run(
    command: KeyCommand,
    event: KeyboardEvent,
    modalWindow: Element | null
  ): void {
    const {
      actionArea,
      data,
      gameMenu,
      mapView,
      nextTurn,
      notificationBar,
      portal,
      transport,
      unitController,
    } = this.#deps;

    switch (command.do) {
      case 'endPicking':
        unitController.endChoosingTarget?.();
        mapView.endPicking();

        return;

      case 'openReport':
        openReport(command.report, {
          player: data().player,
          portal,
          transport,
        });

        return;

      case 'saveGame':
        return gameMenu.saveGame();

      case 'findCity':
        return gameMenu.findCity();

      case 'passToWindow':
        emit(
          modalWindow!,
          new KeyboardEvent('keydown', {
            key: event.key,
          })
        );

        return;

      case 'blur':
        return (document.activeElement as HTMLElement | null)?.blur();

      case 'pressNextTurn':
        return nextTurn?.()?.press();

      case 'skipNextTurn':
        return nextTurn?.()?.skip();

      case 'endTurn':
        endTurn(transport);

        return;

      case 'focusFirstAction':
        return actionArea
          .querySelector<HTMLButtonElement>(FIRST_ACTION)
          ?.focus();

      case 'centre':
        mapView.centre(command.tile);

        return;

      case 'wait':
        return unitController.wait();

      case 'toggleUnits':
        mapView.toggleUnits();

        return;

      case 'toggleYields':
        mapView.toggleYields();

        return;

      case 'toggleTileIcons':
        toggleTileIcons();

        return;

      case 'toggleGrid':
        mapView.toggleGrid();

        return;

      case 'zoom':
        mapView.zoomBy(command.steps);

        return;

      case 'turnMap':
        if (command.by === 'north') {
          mapView.faceNorth();
        } else {
          mapView.turnBy(command.by);
        }

        return;

      case 'openTradeRates':
        openTradeRates(command.action.value as PlayerTradeRates, transport);

        return;

      case 'enableCheats':
        gameMenu.enableCheats();
        notificationBar.show(t('GameMenu.cheat.enabled'));

        return;
    }
  }
}

export default InputController;
