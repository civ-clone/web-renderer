// The new interface's menu (#808): where it opens, its rows, and the one hover that the pointer, a finger sliding from
//  the press that opened it and the arrow keys all move, which is the row that runs. Then the Game menu built on it,
//  which its button toggles (and the classic one, which a second press now closes, #710), and the unit's long press
//  menu.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import plainJson from './lib/plainJson';
import './lib/interfaces';
import './lib/artPacks';

import UiMenu, {
  EDGE_MARGIN,
  LAUNCHER_GAP,
  POINT_GAP,
  UiMenuOptions,
  openMenu,
  placeMenu,
} from '@civ-clone/ui-interface-modern/components/UiMenu';
import openUnitMenu, {
  squareLine,
} from '@civ-clone/ui-interface-modern/components/UiUnitMenu';
import { Tile, Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import { closeViewWindows } from '@civ-clone/ui-client/lib/reports';
import { provideMainMenuReturn } from '@civ-clone/ui-client/lib/mainMenu';
import GameMenu from '@civ-clone/ui-menus/components/GameMenu';
import { dropDownGameMenu } from '@civ-clone/ui-interface-modern/components/sharedMenus';
import { popupGameMenu } from '@civ-clone/ui-interface-classic/components/popupMenus';
import cheatRows from '@civ-clone/ui-game/debug/cheats';
import PopupMenu from '@civ-clone/ui-component-popup-menu/PopupMenu';
import UnitActionMenu from '@civ-clone/ui-interface-classic/components/UnitActionMenu';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import { RequestFailed } from '@civ-clone/core-data-client/AbstractTransport';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (plainJson(actual) !== plainJson(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${plainJson(actual)}`
    );
  }
};

// A suite that stops before its checks would otherwise pass in silence (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL ui-menu: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

// Unit sprites aren't loaded, which is logged.
console.error = () => {};

// linkedom has no canvas context: one that draws nothing.
(globalThis as any).HTMLCanvasElement.prototype.getContext = () =>
  new Proxy(
    { getImageData: () => ({ data: [] }) } as { [key: string]: unknown },
    {
      get: (target, key: string) => (key in target ? target[key] : () => {}),
      set: (target, key: string, value) => {
        target[key] = value;

        return true;
      },
    }
  );

// linkedom has a MutationObserver, which `./lib/dom` doesn't make global: the menu watches for windows opening with it.
(globalThis as any).MutationObserver ??= (window as any).MutationObserver;

// No layout: the element "under the pointer" is whichever the test says.
let underPointer: Element | null = null;

(document as any).elementFromPoint = () => underPointer;

const pointer = (
  type: string,
  target: EventTarget = document.body,
  init: { button?: number; isPrimary?: boolean; pointerType?: string } = {}
): Event => {
  const event = new Event(type, { bubbles: true, cancelable: true });

  Object.assign(event, {
    clientX: 10,
    clientY: 10,
    button: 0,
    isPrimary: true,
    ...init,
  });
  target.dispatchEvent(event);

  return event;
};

const key = (name: string, target: EventTarget = document.body): Event => {
  const event = new KeyboardEvent('keydown', {
    key: name,
    bubbles: true,
    cancelable: true,
  });

  target.dispatchEvent(event);

  return event;
};

const rows = (menu: UiMenu): HTMLElement[] =>
  Array.from(menu.element().querySelectorAll('.ui-menu-item'));

const hovered = (menu: UiMenu): string[] =>
  rows(menu)
    .filter((row) => row.hasAttribute('data-hover'))
    .map((row) => row.querySelector('.ui-menu-label')!.textContent!);

const menuOf = (options: Partial<UiMenuOptions> = {}, ran: string[] = []) =>
  new UiMenu({
    label: 'Test',
    anchor: { point: { x: 100, y: 100 } },
    sections: [
      {
        items: [
          { label: 'One', key: 'F1', action: () => ran.push('One') },
          { label: 'Two', disabled: true, action: () => ran.push('Two') },
        ],
      },
      {
        heading: 'Reports',
        items: [{ label: 'Three', action: () => ran.push('Three') }],
      },
      { heading: 'Empty', items: [] },
      {
        rule: true,
        items: [
          { label: 'Quit', danger: true, action: () => ran.push('Quit') },
        ],
      },
    ],
    ...options,
  });

(async () => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');
  await import('../../translations/civ1-unit/en');
  await import('../../translations/civ1-world/en');

  // Where it opens.
  {
    const viewport = { width: 800, height: 600 },
      size = { width: 200, height: 300 },
      launcher = {
        left: 700,
        right: 740,
        top: 10,
        bottom: 50,
        width: 40,
        height: 40,
      };

    expect(
      'under a launcher: its right edge on the launcher’s, just below it',
      placeMenu({ below: launcher }, size, viewport),
      { left: 540, top: 50 + LAUNCHER_GAP, maxHeight: 600 - EDGE_MARGIN - 54 }
    );
    expect(
      'under a launcher at the left edge: kept inside the viewport',
      placeMenu({ below: { ...launcher, left: 0, right: 40 } }, size, viewport)
        .left,
      EDGE_MARGIN
    );
    expect(
      'over a press: centred above it',
      placeMenu({ point: { x: 400, y: 400 } }, size, viewport),
      {
        left: 300,
        top: 400 - POINT_GAP - 300,
        maxHeight: 400 - POINT_GAP - EDGE_MARGIN,
      }
    );
    expect(
      'over a press near the top: below it',
      placeMenu({ point: { x: 400, y: 100 } }, size, viewport).top,
      100 + POINT_GAP
    );
    expect(
      'over a press near the right edge: moved in',
      placeMenu({ point: { x: 790, y: 400 } }, size, viewport).left,
      800 - EDGE_MARGIN - 200
    );
    expect(
      'a press left below the viewport by a resize: kept on screen',
      placeMenu(
        { point: { x: 400, y: 700 } },
        { width: 200, height: 300 },
        { width: 800, height: 400 }
      ),
      {
        left: 300,
        top: 400 - EDGE_MARGIN - POINT_GAP - 300,
        maxHeight: 400 - EDGE_MARGIN - POINT_GAP - EDGE_MARGIN,
      }
    );
    expect(
      'its first row on a press (#814): the row’s middle on the point',
      placeMenu({ point: { x: 400, y: 400 }, rowAt: 60 }, size, viewport),
      { left: 300, top: 340, maxHeight: 600 - EDGE_MARGIN - 340 }
    );
    expect(
      'taller than the room below it: stays on the point, scrolling',
      placeMenu({ point: { x: 400, y: 500 }, rowAt: 60 }, size, viewport),
      { left: 300, top: 440, maxHeight: 600 - EDGE_MARGIN - 440 }
    );
    expect(
      'no room for its header above the press: off the point, as any other',
      placeMenu({ point: { x: 400, y: 50 }, rowAt: 60 }, size, viewport).top,
      50 + POINT_GAP
    );
    expect(
      'no room for the row below the press: off the point, above it',
      placeMenu({ point: { x: 400, y: 570 }, rowAt: 60 }, size, viewport).top,
      570 - POINT_GAP - 300
    );
    expect(
      'taller than both sides, with more room above: from the top, scrolling',
      placeMenu(
        { point: { x: 400, y: 500 } },
        { width: 200, height: 590 },
        viewport
      ),
      { left: 300, top: EDGE_MARGIN, maxHeight: 500 - POINT_GAP - EDGE_MARGIN }
    );
  }

  // What it holds.
  {
    const menu = menuOf(),
      element = menu.element();

    expect(
      'a menu, its rows menu items, the empty section left out',
      [
        element.getAttribute('role'),
        rows(menu).map((row) => row.getAttribute('role')),
        Array.from(element.querySelectorAll('.ui-menu-eyebrow')).map(
          (eyebrow) => eyebrow.textContent
        ),
        element.querySelectorAll('.ui-menu-rule').length,
      ],
      ['menu', ['menuitem', 'menuitem', 'menuitem', 'menuitem'], ['Reports'], 1]
    );
    expect(
      'a key shown only where there is one, and named for assistive technology',
      rows(menu).map((row) => [
        row.querySelector('kbd')?.textContent ?? null,
        row.getAttribute('aria-keyshortcuts'),
      ]),
      [
        ['F1', 'F1'],
        [null, null],
        [null, null],
        [null, null],
      ]
    );
    expect(
      'the row that ends the game marked, the disabled one disabled',
      rows(menu).map((row) => [
        row.classList.contains('danger'),
        (row as HTMLButtonElement).disabled,
      ]),
      [
        [false, false],
        [false, true],
        [false, false],
        [true, false],
      ]
    );
    expect(
      'in the page, and the one open',
      [element.parentNode === document.body, openMenu() === menu],
      [true, true]
    );

    menu.close();
  }

  // The pointer's hover is the selection.
  {
    const ran: string[] = [],
      menu = menuOf({}, ran),
      [one, two, three] = rows(menu);

    expect('opened with the pointer: nothing hovered', hovered(menu), []);

    underPointer = three.querySelector('.ui-menu-label');
    pointer('pointermove');
    expect('the row under the pointer, by any part of it', hovered(menu), [
      'Three',
    ]);

    underPointer = one;
    pointer('pointermove');
    expect('one hover at a time', hovered(menu), ['One']);

    underPointer = two;
    pointer('pointermove');
    expect('a disabled row takes none: off the rows', hovered(menu), []);

    underPointer = one;
    pointer('pointermove');
    pointer('pointerdown', one);
    expect('pressed', one.hasAttribute('data-pressed'), true);

    pointer('pointerup', one);
    expect(
      'lifted on a row: it runs, and the menu closes',
      [ran, menu.isOpen(), openMenu()],
      [['One'], false, null]
    );
  }

  // A press outside closes it; its launcher's own press is the launcher's.
  {
    const launcher = document.createElement('button');

    document.body.append(launcher);

    const menu = menuOf({ launcher });

    expect(
      'the launcher says it is open',
      launcher.getAttribute('aria-expanded'),
      'true'
    );

    underPointer = null;
    pointer('pointerdown', launcher);
    expect(
      'a press on the launcher leaves it to the launcher',
      menu.isOpen(),
      true
    );

    pointer('pointerdown', document.body);
    expect(
      'a press elsewhere closes it',
      [menu.isOpen(), launcher.getAttribute('aria-expanded')],
      [false, 'false']
    );

    launcher.remove();
  }

  // Only the page losing focus closes it: not an element's blur, which reaches the window's capture listener too, as the
  //  launcher's does when the keys move the focus to the first row.
  {
    const launcher = document.createElement('button');

    document.body.append(launcher);

    const menu = menuOf({ launcher, byKeyboard: true });

    launcher.dispatchEvent(new Event('blur', { bubbles: true }));
    expect('an element’s blur: still open', menu.isOpen(), true);

    window.dispatchEvent(new Event('blur'));
    expect('the window’s blur: closed', menu.isOpen(), false);

    launcher.remove();
  }

  // One pointer drives it: a second finger's slide, press and lift are nothing to it.
  {
    const ran: string[] = [],
      menu = menuOf({ pressed: true }, ran),
      [one, , three] = rows(menu),
      second = { isPrimary: false };

    underPointer = one;
    pointer('pointermove', document.body, second);
    expect('a second finger’s slide: no hover', hovered(menu), []);

    pointer('pointerdown', one, second);
    expect(
      'a second finger’s press: not drawn pressed',
      one.hasAttribute('data-pressed'),
      false
    );

    pointer('pointerup', document.body, second);
    expect(
      'a second finger’s lift: nothing run, still held',
      [ran, menu.isOpen()],
      [[], true]
    );

    underPointer = three;
    pointer('pointermove');
    pointer('pointerup');
    expect('the first finger’s still does', ran, ['Three']);
  }

  // A press held down (#814): the first row opens under it, chosen, and letting go runs it.
  {
    const ran: string[] = [],
      first = () => document.querySelector('.first-row .ui-menu-item'),
      stub = (document as any).elementFromPoint;

    (document as any).elementFromPoint = first;

    const menu = menuOf(
      { pressed: true, firstRowOnPoint: true, className: 'first-row' },
      ran
    );

    (document as any).elementFromPoint = stub;
    underPointer = rows(menu)[0];

    expect('held: the first row is chosen', hovered(menu), ['One']);

    pointer('pointerup', document.body, { pointerType: 'mouse' });
    expect('letting go runs it', [ran, menu.isOpen()], [['One'], false]);

    underPointer = null;

    const elsewhere = menuOf({ pressed: true, firstRowOnPoint: true });

    expect(
      'kept off the point for want of room: nothing is chosen',
      hovered(elsewhere),
      []
    );
    elsewhere.close();

    const plain = menuOf({ pressed: true });

    expect('held, any other menu: nothing is chosen', hovered(plain), []);
    plain.close();
  }

  // The click a lift sends finds the menu gone: it isn't left to land on what was under it.
  {
    // The rows run above are done waiting for their own clicks.
    await new Promise((resolve) => setTimeout(resolve, 550));

    const under = document.createElement('button'),
      clicks: string[] = [];

    document.body.append(under);

    // A finger's slide from the long press sends no click, so waits for none: the next tap is a real one.
    const slid = menuOf({ pressed: true });

    underPointer = rows(slid)[0];
    pointer('pointermove');
    pointer('pointerup', document.body, { pointerType: 'touch' });

    const tap = new Event('click', { bubbles: true, cancelable: true });

    under.dispatchEvent(tap);
    expect(
      'a slid finger’s lift: the next tap left alone',
      tap.defaultPrevented,
      false
    );

    const menu = menuOf(),
      [one] = rows(menu);

    underPointer = one;
    pointer('pointermove');
    pointer('pointerup');

    // After the menu's listener: linkedom runs a node's in the order they were added, and a window's after the page's.
    window.addEventListener('click', (event) => clicks.push(event.type));

    const click = new Event('click', { bubbles: true, cancelable: true });

    under.dispatchEvent(click);
    expect(
      'the lift’s click: swallowed',
      [menu.isOpen(), click.defaultPrevented, clicks],
      [false, true, []]
    );

    under.dispatchEvent(new Event('click', { bubbles: true }));
    expect('the next click: left alone', clicks, ['click']);

    under.remove();
  }

  // A press lifted by another button still lets go of the hold.
  {
    const ran: string[] = [],
      menu = menuOf({ pressed: true }, ran),
      [one] = rows(menu);

    underPointer = one;
    pointer('pointermove');
    pointer('pointerup', document.body, { button: 1 });
    underPointer = null;
    pointer('pointerup');
    expect(
      'the middle button’s hold let go: nothing run, still open',
      [ran, menu.isOpen()],
      [[], true]
    );

    menu.close();
  }

  // The browser taking a press to scroll the menu chooses nothing.
  {
    const ran: string[] = [],
      menu = menuOf({}, ran),
      [one] = rows(menu);

    underPointer = one;
    pointer('pointermove');
    pointer('pointerdown', one);
    pointer('pointercancel');
    expect(
      'scrolling: nothing pressed, hovered or run, and still open',
      [one.hasAttribute('data-pressed'), hovered(menu), ran, menu.isOpen()],
      [false, [], [], true]
    );

    menu.close();
  }

  // Kept in reach when the window changes: a phone turned leaves room for less.
  {
    const launcher = document.createElement('button'),
      viewport = window as unknown as {
        innerWidth: number;
        innerHeight: number;
      },
      { innerWidth, innerHeight } = viewport;

    document.body.append(launcher);
    launcher.getBoundingClientRect = () =>
      ({
        left: 700,
        right: 740,
        top: 10,
        bottom: 50,
        width: 40,
        height: 40,
      } as DOMRect);

    viewport.innerWidth = 800;
    viewport.innerHeight = 600;

    const menu = menuOf({
        launcher,
        anchor: { below: launcher.getBoundingClientRect() },
      }),
      element = menu.element();

    Object.defineProperty(element, 'offsetWidth', { value: 200 });
    Object.defineProperty(element, 'offsetHeight', { value: 300 });

    launcher.getBoundingClientRect = () =>
      ({
        left: 500,
        right: 540,
        top: 10,
        bottom: 50,
        width: 40,
        height: 40,
      } as DOMRect);
    viewport.innerWidth = 600;
    viewport.innerHeight = 300;
    window.dispatchEvent(new Event('resize'));

    expect(
      'resized: under the launcher where it is now, scrolling in the room left',
      [
        element.style.getPropertyValue('left'),
        element.style.getPropertyValue('max-height'),
      ],
      ['340px', `${300 - EDGE_MARGIN - 50 - LAUNCHER_GAP}px`]
    );

    menu.close();

    // Held, it isn't moved from under the press: it moves when the press is let go of.
    const held = menuOf({
        pressed: true,
        anchor: { point: { x: 240, y: 100 } },
      }),
      heldElement = held.element();

    Object.defineProperty(heldElement, 'offsetWidth', { value: 200 });
    Object.defineProperty(heldElement, 'offsetHeight', { value: 50 });

    const placedAt = heldElement.style.getPropertyValue('left');

    viewport.innerWidth = 250;
    window.dispatchEvent(new Event('resize'));
    expect(
      'resized under a held press: left where it is',
      heldElement.style.getPropertyValue('left'),
      placedAt
    );

    underPointer = null;
    pointer('pointerup');
    expect(
      'and placed once it’s let go of',
      heldElement.style.getPropertyValue('left'),
      `${250 - EDGE_MARGIN - 200}px`
    );

    held.close();
    launcher.remove();
    viewport.innerWidth = innerWidth;
    viewport.innerHeight = innerHeight;
  }

  // Only the main button (or a finger) runs a row.
  {
    const ran: string[] = [],
      menu = menuOf({}, ran),
      [one] = rows(menu);

    underPointer = one;
    pointer('pointermove');

    const rightDown = new Event('pointerdown', {
      bubbles: true,
      cancelable: true,
    });

    Object.assign(rightDown, { clientX: 10, clientY: 10, button: 2 });
    one.dispatchEvent(rightDown);
    expect(
      'the right button pressed on a row: not drawn pressed',
      one.hasAttribute('data-pressed'),
      false
    );

    const right = new Event('pointerup', { bubbles: true, cancelable: true });

    Object.assign(right, { clientX: 10, clientY: 10, button: 2 });
    document.body.dispatchEvent(right);
    expect(
      'the right button lifted on a row: nothing run, still open',
      [ran, menu.isOpen()],
      [[], true]
    );

    menu.close();
  }

  // Space on the launcher or a row is cancelled through its keyup, on which some browsers click whatever has the focus
  //  by then: the launcher, or a confirm button the row's window focused.
  {
    const keyup = (name: string): Event => {
      const event = new Event('keyup', { bubbles: true, cancelable: true });

      Object.assign(event, { key: name });
      window.dispatchEvent(event);

      return event;
    };

    const launcher = document.createElement('button');

    document.body.append(launcher);

    const menu = menuOf({ launcher });

    Object.defineProperty(document, 'activeElement', {
      configurable: true,
      get: () => launcher,
    });
    key(' ');
    delete (document as any).activeElement;

    expect(
      'Space on the launcher: closed, and its keyup cancelled',
      [
        menu.isOpen(),
        keyup('a').defaultPrevented,
        keyup(' ').defaultPrevented,
        keyup(' ').defaultPrevented,
      ],
      [false, false, true, false]
    );

    launcher.remove();

    const ran: string[] = [],
      chosen = menuOf({ byKeyboard: true }, ran);

    key(' ');
    expect(
      'Space on a row: run, and its keyup cancelled',
      [ran, chosen.isOpen(), keyup(' ').defaultPrevented],
      [['One'], false, true]
    );
  }

  // The keys move the same hover.
  {
    const ran: string[] = [],
      menu = menuOf({ byKeyboard: true }, ran);

    expect('opened from the keyboard: the first row', hovered(menu), ['One']);

    key('ArrowDown');
    expect('down, past the disabled row', hovered(menu), ['Three']);

    key('ArrowDown');
    key('ArrowDown');
    expect('round the end', hovered(menu), ['One']);

    key('ArrowUp');
    expect('up, round the start', hovered(menu), ['Quit']);

    key('Home');
    key('End');
    expect('Home and End', hovered(menu), ['Quit']);

    underPointer = rows(menu)[2];
    pointer('pointermove');
    expect('the pointer takes the hover from the keys', hovered(menu), [
      'Three',
    ]);

    // linkedom runs no capture phase, so which listener goes first can't be shown here: in a browser the menu's, on the
    //  window, goes before the game's, on the document. What's shown is which keys the menu keeps from the game.
    const enter = key('Enter');

    expect(
      'Enter runs the hovered row, and is the menu’s alone',
      [ran, menu.isOpen(), enter.defaultPrevented],
      [['Three'], false, true]
    );

    const other = menuOf();

    key('ArrowDown');

    const f4 = key('F4');

    expect(
      'another key closes it, and is left to the game',
      [other.isOpen(), f4.defaultPrevented],
      [false, false]
    );

    const loose = menuOf(),
      space = key(' ');

    expect(
      'Space with nothing chosen: closed, and kept from the game',
      [loose.isOpen(), space.defaultPrevented],
      [false, true]
    );

    const held = menuOf();

    key('Control');
    key('Alt');
    expect('a modifier on its own leaves it open', held.isOpen(), true);
    held.close();

    const escaped = menuOf(),
      escape = key('Escape');

    expect(
      'Escape closes it, and is the menu’s alone',
      [escaped.isOpen(), escape.defaultPrevented],
      [false, true]
    );
  }

  // Slide to choose, from the press that opened it.
  {
    const ran: string[] = [],
      held = menuOf({ pressed: true }, ran);

    underPointer = null;
    pointer('pointerup');
    expect(
      'lifted where it opened: it stays, for a tap',
      [held.isOpen(), ran],
      [true, []]
    );

    held.close();

    const slid = menuOf({ pressed: true }, ran);

    underPointer = rows(slid)[2];
    pointer('pointermove');
    expect('slid onto a row: it’s hovered', hovered(slid), ['Three']);

    pointer('pointerup');
    expect('lifted there: it runs', [ran, slid.isOpen()], [['Three'], false]);

    const off = menuOf({ pressed: true }, ran);

    underPointer = rows(off)[0];
    pointer('pointermove');
    underPointer = null;
    pointer('pointermove');
    pointer('pointerup');
    expect(
      'slid off the rows and lifted: closed, nothing run',
      [ran, off.isOpen()],
      [['Three'], false]
    );
  }

  // One at a time, and a window opening closes it.
  {
    const first = menuOf(),
      second = menuOf();

    expect(
      'a second closes the first',
      [first.isOpen(), second.isOpen()],
      [false, true]
    );

    {
      const dialog = document.createElement('dialog');

      const ghost = document.createElement('div');

      ghost.className = 'window ui-window-ghost';
      document.body.append(ghost);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect('a closing window’s ghost: still open', second.isOpen(), true);
      ghost.remove();

      dialog.className = 'window';
      document.body.append(dialog);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect('a window opening closes it', second.isOpen(), false);
      dialog.remove();
    }
  }

  // The Game menu: under the new interface its button toggles the menu.
  {
    applyInterface('modern', null);

    const holder = document.createElement('div');

    document.body.append(holder);

    const transport = {
        send: () => {},
        // The reports ask, and wait.
        request: () => new Promise(() => {}),
      } as any,
      gameMenu = new GameMenu(
        () => ({ civilization: { _: 'Roman' } } as any),
        { save: () => {} },
        {} as any,
        transport,
        false,
        undefined,
        // The game's debug code brings the cheat items (#863).
        () => cheatRows({} as any, transport)
      );

    holder.append(dropDownGameMenu(() => gameMenu.rows()));

    const button = holder.querySelector('button') as HTMLButtonElement,
      click = (detail: number) => {
        const event = new Event('click', { bubbles: true });

        Object.assign(event, { detail });
        button.dispatchEvent(event);
      };

    expect(
      'the button says it opens a menu',
      [
        button.getAttribute('aria-haspopup'),
        button.getAttribute('aria-expanded'),
        button.getAttribute('aria-label'),
      ],
      ['menu', 'false', 'Game menu']
    );

    click(1);

    const menu = openMenu()!;

    expect(
      'opened: game, reports with their keys, reference, then Retire and Quit',
      [
        Array.from(menu.element().querySelectorAll('.ui-menu-eyebrow')).map(
          (eyebrow) => eyebrow.textContent
        ),
        rows(menu).map((row) => [
          row.querySelector('.ui-menu-label')!.textContent,
          row.querySelector('kbd')?.textContent ?? null,
          row.classList.contains('danger'),
        ]),
      ],
      [
        ['Reports', 'Reference'],
        [
          ['Save Game', 'Shift+S', false],
          ['Load Game', null, false],
          ['Options', null, false],
          ['City Status', 'F1', false],
          ['Military Report', 'F2', false],
          ['Intelligence Report', 'F3', false],
          ['Happiness Report', 'F4', false],
          ['Trade Report', 'F5', false],
          ['Science Report', 'F6', false],
          ['Wonders of the World', 'F7', false],
          ['Top Cities in the World', 'F8', false],
          ['Civilization Score', 'F9', false],
          ['Find City', '/', false],
          ['Civilopedia', '?', false],
          ['How to play', null, false],
          ['Retire', null, true],
          ['Quit', null, true],
        ],
      ]
    );
    expect('open', button.getAttribute('aria-expanded'), 'true');

    // As the browser does it: the press, which is the launcher's, then the click.
    underPointer = null;
    pointer('pointerdown', button);
    click(1);
    expect(
      'pressed again: closed (#710)',
      [menu.isOpen(), openMenu()],
      [false, null]
    );

    click(0);
    expect('from the keyboard: the first row hovered', hovered(openMenu()!), [
      'Save Game',
    ]);
    openMenu()!.close();

    gameMenu.enableCheats();
    click(1);
    expect(
      'with cheats on, their section',
      Array.from(
        openMenu()!.element().querySelectorAll('.ui-menu-eyebrow')
      ).map((eyebrow) => eyebrow.textContent),
      ['Reports', 'Reference', 'Cheats']
    );
    expect(
      'and its items',
      rows(openMenu()!)
        .map((row) => row.querySelector('.ui-menu-label')!.textContent)
        .slice(-6, -2),
      ['Reveal Map', 'Grant Advance', 'Create Unit', 'Grant Gold']
    );
    openMenu()!.close();

    // The Wonders of the World (#992), beside Top Cities: chosen, it opens its report.
    click(1);

    const wondersRow = rows(openMenu()!).find(
      (row) =>
        row.querySelector('.ui-menu-label')!.textContent ===
        'Wonders of the World'
    )!;

    underPointer = wondersRow;
    pointer('pointermove');
    pointer('pointerdown', wondersRow);
    pointer('pointerup', wondersRow);

    const wondersReport = document.querySelector('dialog.wonders-report');

    expect(
      'Wonders of the World opens its report, and the menu closes',
      [wondersReport !== null, openMenu()],
      [true, null]
    );
    wondersReport?.remove();

    holder.remove();
  }

  // Our spaceship (M2e): a row once there is one, after the Civilization Score, which opens the spaceship window with
  //  Launch only while the Launch action is offered (under Civ2's rules, only once the ship can go).
  {
    applyInterface('modern', null);

    const holder = document.createElement('div');

    document.body.append(holder);

    const sent: unknown[] = [],
      spaceship = {
        _: 'Spaceship',
        id: 'spaceship-1',
        activeParts: [],
        inactiveParts: [],
        chanceOfSuccess: 0.5,
        flightTime: 12,
        launched: false,
        player: { civilization: { _: 'Roman' } },
        successful: null,
        yields: [],
        supply: { lifeSupport: 1, energy: 1, fuel: 0.5, mass: 20 },
      },
      player: any = {
        civilization: { _: 'Roman' },
        spaceship: null,
        actions: [],
        mandatoryActions: [],
      },
      gameMenu = new GameMenu(
        () => player,
        { save: () => sent.push('save') },
        {} as any,
        {
          send: (channel: string, data: unknown) => sent.push([channel, data]),
          request: () => new Promise(() => {}),
        } as any,
        false,
        undefined,
        undefined,
        () => nobodys
      );

    let nobodys = false;

    holder.append(dropDownGameMenu(() => gameMenu.rows()));

    const button = holder.querySelector('button') as HTMLButtonElement,
      open = () => {
        const event = new Event('click', { bubbles: true });

        Object.assign(event, { detail: 1 });
        button.dispatchEvent(event);

        return rows(openMenu()!).map(
          (row) => row.querySelector('.ui-menu-label')!.textContent
        );
      },
      choose = (label: string) => {
        const row = rows(openMenu()!).find(
          (candidate) =>
            candidate.querySelector('.ui-menu-label')!.textContent === label
        )!;

        underPointer = row;
        pointer('pointermove');
        pointer('pointerdown', row);
        pointer('pointerup', row);
      },
      launchButton = () =>
        document.querySelector(
          'dialog.spaceship footer button'
        ) as HTMLButtonElement | null;

    expect(
      'with no ship, no Spaceship row',
      open().includes('Spaceship'),
      false
    );
    openMenu()!.close();

    player.spaceship = spaceship;

    const labels = open();

    expect(
      'with one, a Spaceship row after the Civilization Score',
      labels.slice(
        labels.indexOf('Civilization Score'),
        labels.indexOf('Civilization Score') + 2
      ),
      ['Civilization Score', 'Spaceship']
    );
    openMenu()!.close();

    nobodys = true;

    expect(
      "watching the whole map, only the reports that are everyone's, and no Spaceship",
      open(),
      [
        'Save Game',
        'Load Game',
        'Options',
        'Wonders of the World',
        'Top Cities in the World',
        'Find City',
        'Civilopedia',
        'How to play',
        'Retire',
        'Quit',
      ]
    );
    openMenu()!.close();

    nobodys = false;
    open();

    choose('Spaceship');

    expect(
      'chosen, it opens the spaceship window, with Launch held while the action isn’t offered, and pressing it sends nothing',
      [
        launchButton() !== null,
        launchButton()?.disabled,
        (launchButton()?.click(), sent),
      ],
      [true, true, []]
    );
    document.querySelector('dialog.spaceship')?.remove();

    player.actions = [{ _: 'LaunchSpaceship', value: spaceship }];
    open();
    choose('Spaceship');
    launchButton()?.click();

    expect(
      'with the action offered, Launch sends it',
      [launchButton()?.disabled ?? 'closed', sent],
      ['closed', [['action', { name: 'LaunchSpaceship', id: 'spaceship-1' }]]]
    );

    open();
    choose('Spaceship');

    const shown = document.querySelectorAll('dialog.spaceship').length;

    closeViewWindows();

    expect(
      'chosen again, it closes as the view changes',
      [shown, document.querySelectorAll('dialog.spaceship').length],
      [1, 0]
    );
    document.querySelector('dialog.spaceship')?.remove();

    // What ends the game or leaves it is asked about first (#2184).
    const question = () =>
        document.querySelector(
          'dialog.confirmationWindow'
        ) as HTMLElement | null,
      answer = (label: string) =>
        Array.from(question()!.querySelectorAll('button'))
          .find((candidate) => candidate.textContent!.trim().startsWith(label))!
          .click(),
      asked = (label: string) => {
        sent.length = 0;
        open();
        choose(label);

        return [
          question()?.querySelector('p')?.textContent?.split(' ')[0] ?? null,
          [...sent],
        ];
      };

    expect('Save Game saves at once', asked('Save Game'), [null, ['save']]);

    const cancelled = ['Load Game', 'Quit', 'Retire'].map((label) => {
      const [words, sentBefore] = asked(label);

      answer('Cancel');

      return [words !== null, sentBefore, [...sent], question()];
    });

    expect(
      'Load Game, Quit and Retire ask first, and cancelled do nothing',
      cancelled,
      [
        [true, [], [], null],
        [true, [], [], null],
        [true, [], [], null],
      ]
    );

    asked('Retire');
    answer('OK');

    expect(
      'Retire, confirmed, is sent',
      [sent, question()],
      [[['retire', null]], null]
    );

    let left = 0;

    provideMainMenuReturn(() => left++);
    asked('Quit');

    const leftBefore = left;

    answer('OK');
    provideMainMenuReturn(null);

    expect(
      'Quit, confirmed, goes to the main menu and sends nothing',
      [leftBefore, left, sent],
      [0, 1, []]
    );

    holder.remove();
  }

  // The classic Game menu: a second press closes it, rather than opening it again (#710).
  {
    applyInterface('classic', null);

    const holder = document.createElement('div');

    document.body.append(holder);

    const gameMenu = new GameMenu(
      () => ({ civilization: { _: 'Roman' } } as any),
      { save: () => {} },
      {} as any,
      { send: () => {} } as any
    );

    holder.append(popupGameMenu(() => gameMenu.rows()));

    const button = holder.querySelector('button') as HTMLButtonElement,
      press = () => {
        pointer('pointerdown', button);
        pointer('pointerup', button);
        button.dispatchEvent(new Event('click', { bubbles: true }));
      },
      shown = () =>
        Array.from(document.querySelectorAll('.popup-menu')).filter(
          (menu) => !menu.classList.contains('hide')
        ).length;

    press();
    expect('pressed: open', shown(), 1);

    press();
    expect('pressed again: closed', shown(), 0);

    press();
    expect('and again: open', shown(), 1);

    pointer('pointerup', document.body);

    // From the keyboard (#853): Enter or Space on the button is a click with no pointer behind it.
    const open = () =>
        Array.from(document.querySelectorAll('.popup-menu')).filter(
          (menu) => !menu.classList.contains('hide')
        )[0] as HTMLElement | undefined,
      items = () =>
        Array.from(open()?.querySelectorAll('button') ?? []) as HTMLElement[],
      keyboardClick = (target: HTMLElement) => {
        const event = new Event('click', { bubbles: true });

        Object.assign(event, { detail: 0 });
        target.dispatchEvent(event);
      },
      // linkedom does no focus: what was last asked to take it.
      focused: { element: Element | null } = { element: null },
      focus = HTMLElement.prototype.focus,
      activeElement = Object.getOwnPropertyDescriptor(
        document,
        'activeElement'
      ),
      // The game's own keys, which listen on the page.
      reachedThePage: string[] = [],
      pageKeys = (event: Event) =>
        reachedThePage.push((event as KeyboardEvent).key);

    HTMLElement.prototype.focus = function (this: HTMLElement) {
      focused.element = this;
    };
    Object.defineProperty(document, 'activeElement', {
      configurable: true,
      get: () => focused.element,
    });
    document.addEventListener('keydown', pageKeys);

    expect(
      'the classic button says it opens a menu, too',
      button.getAttribute('aria-haspopup'),
      'menu'
    );

    // Enter and Space on the button are its own, to open the menu: the game would end the turn, or give an order.
    key('Enter', button);
    key(' ', button);
    expect(
      'Enter and Space on the classic button are kept from the game',
      reachedThePage,
      []
    );
    key('a', button);
    expect('another key on it is the game’s still', reachedThePage, ['a']);
    reachedThePage.length = 0;

    keyboardClick(button);
    expect(
      'opened from the keyboard: a menu, named, its items menu items, the first with the focus',
      [
        open()?.getAttribute('role'),
        open()?.getAttribute('aria-label'),
        items().every((item) => item.getAttribute('role') === 'menuitem'),
        focused.element === items()[0],
        items()[0]?.textContent,
      ],
      ['menu', 'Game menu', true, true, 'Save Game']
    );

    key('ArrowDown', items()[0]);
    expect('Down: the next item', focused.element === items()[1], true);

    key('ArrowUp', items()[1]);
    key('ArrowUp', items()[0]);
    expect(
      'Up from the first: round to the last',
      focused.element === items()[items().length - 1],
      true
    );

    key('Home', items()[items().length - 1]);
    expect('Home: the first', focused.element === items()[0], true);

    key('End', items()[0]);
    expect(
      'End: the last',
      focused.element === items()[items().length - 1],
      true
    );

    key('Enter', items()[0]);
    key(' ', items()[0]);
    expect(
      'none of them reaches the game, where they are orders',
      reachedThePage,
      []
    );

    key('a', items()[0]);
    expect('another key does', reachedThePage, ['a']);
    reachedThePage.length = 0;

    key('Escape', items()[0]);
    expect(
      'Escape: closed, the focus back on the button, and not the game’s to hear',
      [shown(), focused.element === button, reachedThePage],
      [0, true, []]
    );

    // Enter on an item: its action, once, then closed. Nothing took the focus, so what opened the menu has it again.
    const runs: string[] = [],
      launcher = {},
      menuOf = (byKeyboard: boolean) =>
        new PopupMenu(
          launcher,
          0,
          0,
          [
            { label: 'One', action: () => runs.push('one') },
            { label: 'Two', action: () => runs.push('two') },
          ],
          { byKeyboard, restoreFocus: button }
        );

    menuOf(true);

    const two = items()[1];

    focused.element = two;
    keyboardClick(two);
    // A browser that sends the press's `pointerup` as well must not run it twice.
    pointer('pointerup', two);

    expect(
      'Enter on an item runs it once, closes the menu and gives the focus back',
      [runs, shown(), focused.element === button],
      [['two'], 0, true]
    );

    // The other way round, as a browser whose tap is a click with no pointer behind it has it: once, still.
    runs.length = 0;
    menuOf(true);

    const one = items()[0];

    pointer('pointerup', one);
    keyboardClick(one);
    expect('a press whose click follows it runs the item once', runs, ['one']);

    // The Enter that opened the menu, still held: its repeats land on the first item, and must not choose it.
    menuOf(true);

    const repeat = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      }),
      fresh = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
      });

    Object.assign(repeat, { repeat: true });
    items()[0].dispatchEvent(repeat);
    items()[0].dispatchEvent(fresh);
    expect(
      'a held key’s repeat is not the item’s to click; a fresh press is',
      [repeat.defaultPrevented, fresh.defaultPrevented, reachedThePage],
      [true, false, []]
    );
    key('Escape', items()[0]);

    // An item that throws: the menu still closes, rather than staying up with nothing in it that can run.
    const broken = new PopupMenu(
      {},
      0,
      0,
      [
        {
          label: 'Broken',
          action: () => {
            throw new Error('broken');
          },
        },
      ],
      { byKeyboard: true }
    );

    // linkedom throws a listener's error from `dispatchEvent`, where a browser reports it and carries on.
    try {
      keyboardClick(broken.element().querySelector('button') as HTMLElement);
    } catch {
      // The item's own error, which isn't the menu's to hide.
    }

    expect('an item that throws still closes its menu', shown(), 0);

    // Where it's put (#1315, #1752). linkedom does no layout, so the menu here is 200 px wide and `tall`, in a window
    //  1000 px by `high`, drawn from the point it's put at by its alignment as the stylesheet draws it.
    const view = window as unknown as {
        innerHeight: number;
        innerWidth: number;
      },
      { innerHeight, innerWidth } = view,
      proto = HTMLElement.prototype as unknown as {
        getBoundingClientRect?: () => DOMRect;
      },
      had = Object.getOwnPropertyDescriptor(proto, 'getBoundingClientRect'),
      px = (menu: PopupMenu, name: string): number =>
        parseFloat(menu.element().style.getPropertyValue(name)),
      scrolled: string[] = [];
    let tall = 300;

    view.innerHeight = 500;
    view.innerWidth = 1000;
    proto.getBoundingClientRect = function (this: HTMLElement): DOMRect {
      const centred = this.classList.contains('center'),
        most = parseFloat(this.style.getPropertyValue('max-height')),
        height = Number.isNaN(most) ? tall : Math.min(tall, most),
        // Wider by the room kept for a scrollbar.
        width = this.hasAttribute('data-scrolls') ? 216 : 200;

      return {
        left:
          parseFloat(this.style.getPropertyValue('left')) -
          (centred ? width / 2 : 0),
        top:
          parseFloat(this.style.getPropertyValue('top')) - (centred ? 16 : 0),
        width,
        height,
      } as DOMRect;
    };

    const placed = (
        x: number,
        y: number,
        align: 'left' | 'center' = 'left'
      ): PopupMenu =>
        new PopupMenu(
          launcher,
          x,
          y,
          [{ label: 'One', action: () => scrolled.push('one') }],
          { align }
        ),
      // Its box as it's drawn, and whether its rows scroll.
      box = (menu: PopupMenu) => {
        const { left, top, height } = menu.element().getBoundingClientRect();

        return [left, top, height, menu.element().hasAttribute('data-scrolls')];
      };

    expect(
      'the classic menu opens at the press where it fits, and one about the press a little above it',
      [box(placed(50, 120)), box(placed(500, 120, 'center'))],
      [
        [50, 120, 300, false],
        [400, 104, 300, false],
      ]
    );
    expect(
      'near the foot of the window it opens upwards, its last row by the press, rather than as a sliver',
      [box(placed(50, 480)), box(placed(500, 460, 'center'))],
      [
        [50, 180, 300, false],
        [400, 176, 300, false],
      ]
    );
    expect(
      'and near the window’s sides it’s moved in, whole',
      [
        box(placed(950, 0)),
        box(placed(990, 100, 'center')),
        box(placed(10, 100, 'center')),
      ],
      [
        [800, 0, 300, false],
        [800, 84, 300, false],
        [0, 84, 300, false],
      ]
    );

    tall = 450;
    expect(
      'too tall for either side, it has the larger, where its rows scroll',
      [box(placed(0, 120)), box(placed(0, 400))],
      [
        [0, 120, 380, true],
        [0, 0, 400, true],
      ]
    );

    expect(
      'and is whole at the window’s right side, with the room kept for its scrollbar',
      [box(placed(950, 120)), box(placed(990, 120, 'center'))],
      [
        [784, 120, 380, true],
        [784, 104, 396, true],
      ]
    );

    // The window made shorter while it's open, then as it was.
    tall = 300;

    const resized = placed(0, 100),
      sizes = [box(resized)];

    [350, 500].forEach((high) => {
      view.innerHeight = high;
      window.dispatchEvent(new Event('resize'));
      sizes.push(box(resized));
    });

    expect(
      'a menu that’s open follows the window as it’s made shorter, and taller again',
      sizes,
      [
        [0, 100, 300, false],
        [0, 100, 250, true],
        [0, 100, 300, false],
      ]
    );

    resized.remove();
    view.innerHeight = 200;
    window.dispatchEvent(new Event('resize'));
    expect(
      'and one that’s closed no longer does',
      px(resized, 'max-height'),
      400
    );

    view.innerHeight = 500;
    tall = 450;

    const capped = placed(0, 120);

    if (had === undefined) {
      delete proto.getBoundingClientRect;
    } else {
      Object.defineProperty(proto, 'getBoundingClientRect', had);
    }

    view.innerHeight = innerHeight;
    view.innerWidth = innerWidth;

    // Its scrollbar dragged and let go: a press that began on the menu's own box, not a row, leaves it open wherever
    //  it's let go, and runs no row it's let go over.
    const row = capped.element().querySelector('button') as HTMLElement;

    scrolled.length = 0;
    pointer('pointerdown', capped.element());
    pointer('pointerup', row);
    expect(
      'a drag of its scrollbar let go over a row leaves it open, the row not run',
      [shown(), scrolled],
      [1, []]
    );
    pointer('pointerdown', capped.element());
    pointer('pointerup', document.body);
    expect('and one let go outside it leaves it open too', shown(), 1);

    // A press that begins anywhere else is a press as any other, whatever became of the one before.
    pointer('pointerdown', capped.element());
    pointer('pointerdown', row);
    pointer('pointerup', row);
    expect(
      'a press on a row after one on the scrollbar runs the row and closes the menu',
      [shown(), scrolled],
      [0, ['one']]
    );

    // A press on the scrollbar whose release never came (let go outside the browser): the next press isn't one on it.
    placed(0, 0);
    pointer('pointerdown', open()!);
    pointer('pointerdown', document.body);
    pointer('pointerup', document.body);
    expect(
      'a press outside after one on the scrollbar that was never let go closes the menu',
      shown(),
      0
    );

    const panned = new PopupMenu({}, 0, 0, [
      { label: 'One', action: () => {} },
    ]);

    pointer('pointerdown', panned.element());
    pointer('pointercancel', panned.element());
    pointer('pointerup', document.body);
    expect(
      'a press on the scrollbar the browser took over holds back no later release',
      shown(),
      0
    );

    // A press on an item, as before: run, closed, and the focus left where it was.
    runs.length = 0;
    menuOf(false);
    focused.element = null;
    pointer('pointerup', items()[0]);

    expect(
      'a press on an item runs it and closes the menu, and moves no focus',
      [runs, shown(), focused.element],
      [['one'], 0, null]
    );

    document.removeEventListener('keydown', pageKeys);
    HTMLElement.prototype.focus = focus;

    if (activeElement) {
      Object.defineProperty(document, 'activeElement', activeElement);
    } else {
      delete (document as any).activeElement;
    }

    holder.remove();
  }

  // The long press menu.
  {
    applyInterface('modern', null);

    const grassland = {
        id: 'Tile-1',
        x: 1,
        y: 1,
        terrain: { _: 'Grassland', features: [] },
      } as unknown as Tile,
      hills = {
        id: 'Tile-2',
        x: 2,
        y: 1,
        terrain: { _: 'Hills', features: [] },
      } as unknown as Tile,
      ocean = {
        id: 'Tile-3',
        x: 9,
        y: 9,
        terrain: { _: 'Ocean', features: [] },
      } as unknown as Tile,
      action = (name: string, to: Tile): UnitAction =>
        ({
          _: name,
          __: [],
          id: `${name}-${to.id}`,
          from: grassland,
          to,
        } as UnitAction),
      unit = {
        _: 'Settlers',
        id: 'Unit-1',
        tile: grassland,
        player: {
          id: 'Player-1',
          civilization: {
            _: 'Roman',
            attributes: [{ name: 'colors', value: ['#fff', '#000'] }],
          },
          world: { width: 40, height: 20, topologyId: 'square' },
        },
        status: { _: 'Active' },
        actions: [
          action('Fortify', grassland),
          action('FoundCity', grassland),
          action('Disband', grassland),
        ],
        actionsForNeighbours: { e: [action('Move', hills)] },
        routeOrders: [],
      } as unknown as Unit,
      sent: unknown[] = [],
      // Go to's turns (#2290): asked for when the menu opens on a far tile, answered when `answer` says.
      asked: unknown[] = [],
      answers: ((reply: unknown) => void)[] = [],
      transport = {
        send: (...args: unknown[]) => sent.push(args),
        request: (request: any) => {
          asked.push([request.channel(), ...request.args()]);

          return new Promise((resolve) => answers.push(resolve));
        },
      } as any,
      answer = async (reply: unknown): Promise<void> => {
        answers.shift()!(reply);
        await new Promise((resolve) => setTimeout(resolve));
      },
      noDraw = () => {};

    const own = openUnitMenu(100, 100, unit, grassland, transport, {
      pressed: true,
      draw: noDraw,
    })!;

    expect(
      'on its own square: the unit, the square, and its orders with keys',
      [
        own.element().querySelector('.ui-menu-name')?.textContent,
        own.element().querySelector('.ui-menu-square')?.textContent,
        rows(own).map((row) => [
          row.querySelector('.ui-menu-label')!.textContent,
          row.querySelector('kbd')?.textContent ?? null,
          row.querySelector('canvas') !== null,
        ]),
      ],
      [
        'Settlers',
        'Grassland',
        [
          ['Fortify', 'f', true],
          ['Found a new city', 'b', true],
          ['Disband', 'Shift+D', true],
        ],
      ]
    );

    underPointer = rows(own)[1];
    pointer('pointermove');
    pointer('pointerup');
    expect('slid onto Found City and lifted: sent', sent, [
      [
        'action',
        {
          name: 'ActiveUnit',
          id: 'Unit-1',
          unitAction: 'FoundCity',
          target: 'Tile-1',
        },
      ],
    ]);

    const neighbour = openUnitMenu(100, 100, unit, hills, transport, {
      draw: noDraw,
    })!;

    expect(
      'a neighbour: which way it is, and no keys',
      [
        neighbour.element().querySelector('.ui-menu-square')?.textContent,
        rows(neighbour).map((row) => row.querySelector('kbd')),
      ],
      ['Hills · E', [null]]
    );
    neighbour.close();

    const distant = openUnitMenu(100, 100, unit, ocean, transport, {
      draw: noDraw,
    })!;

    expect(
      'a distant square: Go to',
      [
        distant.element().querySelector('.ui-menu-square')?.textContent,
        rows(distant).map(
          (row) => row.querySelector('.ui-menu-label')!.textContent
        ),
      ],
      ['Ocean', ['Go to']]
    );

    const detail = (menu: UiMenu): (string | null)[] =>
      rows(menu).map(
        (row) => row.querySelector('.ui-menu-detail')?.textContent ?? null
      );

    expect('a distant tile: its turns asked for', asked, [
      ['goToTurns', { unit: 'Unit-1', tile: 'Tile-3' }],
    ]);
    await answer({ route: true, turns: 3 });
    expect('and shown beside Go to once answered', detail(distant), [
      '3 turns',
    ]);
    distant.close();

    const noRoute = openUnitMenu(100, 100, unit, ocean, transport, {
      draw: noDraw,
    })!;

    await answer({ route: false, turns: null });
    expect('no route there, said so', detail(noRoute), ['No route']);
    noRoute.close();

    const bare = openUnitMenu(100, 100, unit, ocean, transport, {
      draw: noDraw,
    })!;

    await answer({ route: true, turns: null });
    expect('a route, but no saying how long: left bare', detail(bare), [null]);
    bare.close();

    const failed = openUnitMenu(100, 100, unit, ocean, transport, {
      draw: noDraw,
    })!;

    await answer(Promise.reject(new RequestFailed('goToTurns', 'no answer')));
    expect(
      "a request that failed: left bare, and the row's still there",
      [detail(failed), failed.isOpen()],
      [[null], true]
    );
    failed.close();

    const closed = openUnitMenu(100, 100, unit, ocean, transport, {
      draw: noDraw,
    })!;

    closed.close();
    await answer({ route: true, turns: 1 });
    expect('answered after it closed: left alone', detail(closed), [null]);

    asked.length = 0;
    openUnitMenu(100, 100, unit, hills, transport, { draw: noDraw })!.close();
    openUnitMenu(100, 100, unit, grassland, transport, {
      draw: noDraw,
    })!.close();
    expect('nearer tiles: nothing asked', asked, []);

    // The classic interface's menu puts the turns in Go to's label.
    {
      const launcher = {},
        classic = new UnitActionMenu(
          launcher,
          100,
          100,
          unit,
          ocean,
          transport
        ),
        labels = (): string[] =>
          Array.from(
            classic
              .element()
              .querySelectorAll<HTMLButtonElement>(
                ':scope > button:not(.close)'
              )
          ).map((button) => button.textContent!);

      expect('classic: Go to, until answered', labels(), ['Go to']);
      await answer({ route: true, turns: 2 });
      expect('classic: with its turns once answered', labels(), [
        'Go to (2 turns)',
      ]);
      classic.remove();

      const closedClassic = new UnitActionMenu(
          launcher,
          100,
          100,
          unit,
          ocean,
          transport
        ),
        goTo = closedClassic
          .element()
          .querySelector<HTMLButtonElement>(':scope > button')!;

      closedClassic.remove();
      await answer({ route: true, turns: 2 });
      expect(
        'classic: answered after it closed, while it fades: left alone',
        goTo.textContent,
        'Go to'
      );
    }

    // Only a far square's opens on its first row for a held press (#814): nearer, the orders can't be undone.
    const stub = (document as any).elementFromPoint,
      held = (tile: Tile, pressed: boolean): string[] => {
        (document as any).elementFromPoint = () =>
          Array.from(document.querySelectorAll('.ui-unit-menu'))
            .pop()
            ?.querySelector('.ui-menu-item');

        const menu = openUnitMenu(100, 100, unit, tile, transport, {
            draw: noDraw,
            pressed,
          })!,
          chosen = hovered(menu);

        menu.close();

        return chosen;
      };

    expect(
      'held: chosen on a far square only',
      [
        held(ocean, true),
        held(hills, true),
        held(grassland, true),
        held(ocean, false),
      ],
      [['Go to'], [], [], []]
    );
    (document as any).elementFromPoint = stub;

    expect(
      'no actions yet: no menu',
      openUnitMenu(
        100,
        100,
        { ...unit, actions: undefined } as unknown as Unit,
        grassland,
        transport,
        { draw: noDraw }
      ),
      null
    );
    expect(
      'a direction it has no word for',
      squareLine(hills, 'up'),
      'Hills · UP'
    );

    applyInterface('classic', null);
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL ui-menu: ${failures.length} of ${checks} checks\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS ui-menu: ${checks} checks\n`);
  process.exit(0);
})();
