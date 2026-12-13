import { windowsShown } from '@civ-clone/ui-component-window/Window';

// How long one of a menu's items waits on the window it asked for (#1050): some take a moment to open, as a new game
//  asks which game first. Once a window has shown, the wait is over.
const opening = 1000;

/**
 * A menu's items, made to open one window at a time (#1050): wraps each item's action so it is ignored while a window
 *  is open, as the second click of a double-click, or while the window the last item asked for has yet to show.
 *  Otherwise a second click opened a second copy of the window, left behind once the first was closed. One for each
 *  menu, shared by all its items, whether taken by a click or a key.
 */
export const oneWindowAtATime = (): ((
  action: () => unknown
) => (event?: Event) => void) => {
  let last = -Infinity,
    shownThen = windowsShown();

  return (action) => (event) => {
    const now = performance.now();

    if (
      ((event as MouseEvent | undefined)?.detail ?? 1) > 1 ||
      document.querySelector('dialog[open]') !== null ||
      (now - last < opening && windowsShown() === shownThen)
    ) {
      return;
    }

    last = now;
    shownThen = windowsShown();

    action();
  };
};

export default oneWindowAtATime;
