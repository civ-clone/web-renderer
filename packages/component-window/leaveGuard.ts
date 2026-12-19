import { withoutForgottenParams } from '@civ-clone/ui-platform/lib/forgetVisitParam';

/** Asks the player whether to leave the game, calling `leave` if so, and says when it's no longer asking (`close`). */
export type AskToLeave = (leave: () => void) => {
  on(event: 'close', listener: () => void): unknown;
};

/**
 * Stops Back, or closing the tab, from silently ending a game in progress.
 *
 * Back is caught with a history entry of our own: pressing it lands on the entry beneath, which we answer by putting
 *  ours back and asking. Anything else that leaves the page gets the browser's own prompt, which is all a page is
 *  allowed.
 *
 * The page's own reloads — the reload shortcut, loading a save — have already asked, so they call `allowLeaving()`
 *  first rather than asking twice.
 */
let guarding = false,
  leaving = false,
  asking = false,
  ask: AskToLeave = () => ({ on: () => {} });

const pushGuardEntry = (): void =>
    // Back lands on the entry beneath, whose address can hold a `?interface=` the player has since chosen over.
    history.pushState(
      { leaveGuard: true },
      '',
      withoutForgottenParams(location.href)
    ),
  popStateHandler = (): void => {
    if (!guarding || leaving) {
      return;
    }

    pushGuardEntry();

    // Pressing Back again while we are asking would otherwise stack another prompt.
    if (asking) {
      return;
    }

    asking = true;

    ask(() => {
      allowLeaving();

      // Past our entry and the one beneath it, to wherever Back was going.
      history.go(-2);
    }).on('close', () => {
      asking = false;
    });
  },
  beforeUnloadHandler = (event: BeforeUnloadEvent): void => {
    if (!guarding || leaving) {
      return;
    }

    event.preventDefault();
    event.returnValue = '';
  };

/** Guards the game from here on, asking with `askToLeave`. */
export const guardLeaving = (askToLeave: AskToLeave): void => {
  ask = askToLeave;

  if (guarding) {
    return;
  }

  guarding = true;
  leaving = false;

  // Its own entry is still the page's after a game left without a new page (`stopGuarding`): one is enough.
  if (history.state?.leaveGuard !== true) {
    pushGuardEntry();
  }

  window.addEventListener('popstate', popStateHandler);
  window.addEventListener('beforeunload', beforeUnloadHandler);
};

export const allowLeaving = (): void => {
  leaving = true;
};

/**
 * Stops guarding: the game has gone and the page stays (#673), so there is nothing to lose by leaving until the next
 *  game guards again. The history entry stays where it is, for that game to use: going back past it now would race the
 *  next game's own entry.
 */
export const stopGuarding = (): void => {
  guarding = false;
  leaving = false;
  asking = false;

  window.removeEventListener('popstate', popStateHandler);
  window.removeEventListener('beforeunload', beforeUnloadHandler);
};

export default guardLeaving;
