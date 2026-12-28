import { Element, off, on, s } from '@dom111/element';
import { h } from '@civ-clone/ui-widgets/lib/html';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';
import { t } from 'i18next';

// WeakMap so a menu whose launcher is dropped without an explicit `remove()`
// doesn't stay pinned in this module-level registry for the page lifetime.
const menuMap = new WeakMap<object, PopupMenu>();

/** Whether `launcher` has a menu open (#710). */
export const hasPopupMenu = (launcher: object): boolean =>
  menuMap.has(launcher);

export interface PopupMenuAction {
  label: string;
  action: (menu: PopupMenu) => void;
}

export interface PopupMenuOptions {
  align: 'left' | 'center' | 'right';
  // Opened from the keyboard: the first item takes the focus, for the arrow keys to move (#853).
  byKeyboard: boolean;
  fullWidth: boolean;
  // What the menu is called, for assistive technology.
  label: string | null;
  // What opened it: given the focus back when the keyboard closes the menu.
  restoreFocus: HTMLElement | null;
  target: HTMLElement;
}

export class PopupMenu extends Element {
  #actions: PopupMenuAction[] = [];
  #launcher: object;
  #targetPointerUpListener: (event: PointerEvent) => void = () => {};
  #targetPressListener: (event: Event) => void = () => {};
  #targetCancelListener: () => void = () => {};
  #resizeListener: () => void = () => this.place();
  // It has been placed once, so how far it's scrolled is the player's.
  #placed = false;
  #centerX: number;
  #centerY: number;
  // An item has run: a press's `pointerup` and a click with no pointer behind it must not both run one.
  #done = false;
  // A press began on the menu's own box and not a row, which where its rows scroll is its scrollbar (#1315): letting
  //  it go, wherever the drag ended, neither closes the menu nor runs the row under it.
  #ownPress = false;
  #options: PopupMenuOptions = {
    align: 'left',
    byKeyboard: false,
    fullWidth: false,
    label: null,
    restoreFocus: null,
    target: document.body,
  };

  constructor(
    launcher: any,
    centerX: number,
    centerY: number,
    actions: PopupMenuAction[],
    options: Partial<PopupMenuOptions> = {}
  ) {
    super(s(`<div class="popup-menu hide" role="menu"></div>`));

    if (menuMap.has(launcher)) {
      const existingMenu = menuMap.get(launcher)!;

      existingMenu.remove();
    }

    menuMap.set(launcher, this);

    this.#launcher = launcher;
    this.#actions = actions;
    this.#centerX = centerX;
    this.#centerY = centerY;
    this.#options = {
      ...this.#options,
      ...options,
    };

    this.build();
  }

  build() {
    const actions = this.#actions;

    if (actions.length === 0) {
      this.remove();

      return;
    }

    this.removeClass('hide');

    if (this.#options.label !== null) {
      this.element().setAttribute('aria-label', this.#options.label);
    }

    this.append(
      ...actions.map(({ action, label }) => {
        const button = s(`<button class="btn-bare" role="menuitem"></button>`);

        // As text: a label can carry what a plugin or another player named, such as a city's name.
        button.textContent = label;

        return this.#item(button, () => action(this));
      }),
      this.#item(
        s(
          `<button class="btn-bare close" role="menuitem" aria-label="${t(
            'Generic.close'
          )}">${glyph('close')}</button>`
        ),
        () => {}
      )
    );

    // The keys, while the focus is in the menu (#853). Kept from the game's own, which would move a unit.
    on(this.element(), 'keydown', (event: KeyboardEvent) => this.#key(event));

    this.addClass(this.#options.align);

    if (this.#options.fullWidth) {
      this.addClass('full-width');
    }

    // Every press says anew whether it's one on the scrollbar, wherever it begins, and one the browser takes over (a
    //  finger's pan, which ends in no `pointerup`) isn't one any more: so none is left waiting for a release.
    this.#targetPressListener = (event: Event) => {
      this.#ownPress = event.target === this.element();
    };
    this.#targetCancelListener = () => {
      this.#ownPress = false;
    };

    this.#options.target.addEventListener(
      'pointerdown',
      this.#targetPressListener,
      true
    );
    this.#options.target.addEventListener(
      'pointercancel',
      this.#targetCancelListener,
      true
    );

    // A press let go anywhere closes it, but for one that began on its scrollbar.
    this.#targetPointerUpListener = () => {
      if (this.#ownPress) {
        this.#ownPress = false;

        return;
      }

      this.remove();
    };

    on(this.#options.target, 'pointerup', this.#targetPointerUpListener);

    this.#options.target.append(this.element());

    this.place();
    window.addEventListener('resize', this.#resizeListener);

    if (this.#options.byKeyboard) {
      this.#items()[0]?.focus();
    }
  }

  /**
   * Puts the menu where it was opened, whole within the window where it can be (#1752), as it opens and whenever the
   *  window or what's in it changes size: below the press, or above it where it doesn't fit below and there's more room
   *  above, and moved in from the sides. No taller than the room it has: its rows scroll within it, as the page itself
   *  doesn't (#1315). It isn't slid up over the press instead, as that would leave whichever row landed there under the
   *  finger that opened it, to be run as it's let go. Opened upwards, that's Close.
   */
  protected place(): void {
    const element = this.element(),
      { style } = element,
      { innerWidth, innerHeight } = window,
      scrolled = element.scrollTop;

    // Its own size, and how far its alignment draws it from the point it's put at (`transform`).
    style.setProperty('left', '0px');
    style.setProperty('top', '0px');
    style.removeProperty('max-height');
    element.removeAttribute('data-scrolls');

    const { top: shiftY, height } = element.getBoundingClientRect(),
      top = Math.min(innerHeight, Math.max(0, this.#centerY + shiftY)),
      // As far past the press as the menu opened downwards starts before it.
      bottom = Math.min(innerHeight, Math.max(0, this.#centerY - shiftY)),
      below = innerHeight - top,
      upwards = height > below && bottom > below,
      room = upwards ? bottom : below,
      scrolls = height > room;

    // Before its width is measured, as a menu that scrolls is wider by the room kept for its scrollbar.
    element.toggleAttribute('data-scrolls', scrolls);

    const { left: shiftX, width } = element.getBoundingClientRect(),
      left = Math.max(0, Math.min(this.#centerX + shiftX, innerWidth - width));

    style.setProperty('left', `${left - shiftX}px`);
    style.setProperty(
      'top',
      `${(upwards ? bottom - Math.min(height, room) : top) - shiftY}px`
    );
    style.setProperty('max-height', `${room}px`);

    if (scrolls) {
      // As it opens upwards, its last row is by the press; after that, it's as the player scrolled it.
      element.scrollTop =
        upwards && !this.#placed ? element.scrollHeight : scrolled;
    }

    this.#placed = true;
  }

  // An item: run by a press on it, or by a click with no pointer behind it, which is Enter or Space on the focused
  //  item, or assistive technology's (#853). Then the menu closes.
  #item(button: HTMLElement, run: () => void): HTMLElement {
    const choose = (byKeyboard: boolean): void => {
      // Not the end of a drag of the menu's scrollbar, let go over the item.
      if (this.#done || (!byKeyboard && this.#ownPress)) {
        return;
      }

      this.#done = true;

      try {
        run();
      } finally {
        // Closed whatever became of it: an item that threw would otherwise leave a menu nothing in it can run.
        //  Chosen with the keys, the focus is on the item, which is about to go: back to what opened the menu, unless
        //  what ran took it (a window does). A press leaves the focus where it always did.
        this.#close(byKeyboard && this.#hasFocus());
      }
    };

    return h(button, {
      pointerup: () => choose(false),
      click: (event: MouseEvent) => {
        if (event.detail === 0) {
          choose(true);
        }
      },
    });
  }

  #items(): HTMLElement[] {
    return Array.from(this.element().querySelectorAll('button'));
  }

  #hasFocus(): boolean {
    return this.element().contains(document.activeElement);
  }

  #close(restoreFocus: boolean): void {
    this.remove();

    if (restoreFocus) {
      this.#options.restoreFocus?.focus();
    }
  }

  #key(event: KeyboardEvent): void {
    const items = this.#items(),
      current = items.indexOf(document.activeElement as HTMLElement),
      to = (index: number): void =>
        items[(index + items.length) % items.length]?.focus();

    switch (event.key) {
      case 'ArrowDown':
        to(current + 1);

        break;

      case 'ArrowUp':
        to(current === -1 ? -1 : current - 1);

        break;

      case 'Home':
        to(0);

        break;

      case 'End':
        to(-1);

        break;

      case 'Escape':
        this.#close(true);

        break;

      // The focused item's own: the browser clicks it. Only kept from the game, where they are orders. Not a key
      //  still held from opening the menu, though: its repeat would choose the first item, which then has the focus.
      case 'Enter':
      case ' ':
        if (event.repeat) {
          event.preventDefault();
        }

        event.stopPropagation();

        return;

      default:
        return;
    }

    event.preventDefault();
    event.stopPropagation();
  }

  override remove() {
    this.addClass('hide');

    setTimeout(() => {
      super.remove();
    }, 250);

    window.removeEventListener('resize', this.#resizeListener);
    off(this.#options.target, 'pointerup', this.#targetPointerUpListener);
    this.#options.target.removeEventListener(
      'pointerdown',
      this.#targetPressListener,
      true
    );
    this.#options.target.removeEventListener(
      'pointercancel',
      this.#targetCancelListener,
      true
    );

    if (menuMap.get(this.#launcher) === this) {
      menuMap.delete(this.#launcher);
    }
  }
}

export default PopupMenu;
