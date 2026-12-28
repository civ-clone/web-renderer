import i18next, { t } from 'i18next';
import { endAllProgress } from '@civ-clone/ui-platform/lib/progress';
import { s } from '@dom111/element';

// Said in English when the game fails before its text has loaded.
const FALLBACK = {
  body: 'The game could not start. Reload the page to try again.',
  reload: 'Reload',
  menu: 'Back to the menu',
  'not-loaded': 'That save could not be loaded.',
};

// An error's message, for saying: anything thrown, `Error` or not.
const describe = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Tells the player the game could not start (#850). A failure while starting used to be logged and nothing more, which
 *  left a blank page. It is a `<dialog>`, shown as a modal where the browser can, so it is over whatever was drawn
 *  before the failure. The error goes in as text: it can hold text from a save file. With `toMenu`, a save that was
 *  being loaded can be left for the menu (#1114), as Reload tries loading it again; and with `menuFirst`, going back is
 *  what's put first, for one that trying again may only stop again (#1193).
 */
export const showStartFailure = (
  error: unknown,
  parent: HTMLElement = document.body,
  reload: () => void = (): void => window.location.reload(),
  toMenu: (() => void) | null = null,
  menuFirst: boolean = false
): HTMLDialogElement => {
  const dialog = document.createElement('dialog'),
    what = document.createElement('p'),
    first = menuFirst && toMenu !== null,
    again = s<HTMLButtonElement>(
      `<button type="button" class="btn-${
        first ? 'secondary' : 'primary'
      }"></button>`
    ),
    detail = describe(error),
    // In the game's words once it has them. Its text may not have loaded even then (it is fetched after i18next
    //  starts), so the English stands in for a missing string rather than its key.
    say = (key: keyof typeof FALLBACK): string =>
      i18next.isInitialized
        ? t(`StartFailure.${key}`, { defaultValue: FALLBACK[key] })
        : FALLBACK[key];

  // Nothing is waited for any more, and the loading bar (#1715) would otherwise be over this.
  endAllProgress();

  dialog.className = 'start-failure';
  dialog.setAttribute('role', 'alertdialog');

  what.textContent = say(first ? 'not-loaded' : 'body');
  dialog.setAttribute('aria-label', what.textContent);
  dialog.append(what);

  if (detail) {
    const why = document.createElement('p');

    why.textContent = detail;
    dialog.append(why);
  }

  again.textContent = say('reload');
  again.addEventListener('click', (): void => reload());
  dialog.append(again);

  if (toMenu !== null) {
    const menu = s<HTMLButtonElement>(
      `<button type="button" class="btn-${
        first ? 'primary' : 'secondary'
      }"></button>`
    );

    menu.textContent = say('menu');
    menu.addEventListener('click', (): void => toMenu());
    // First in the page too, so the dialog opens with the focus on it.
    if (first) {
      again.before(menu);
    } else {
      dialog.append(menu);
    }
  }

  parent.append(dialog);

  try {
    dialog.showModal();
  } catch {
    // No modal to be had (an older browser, or a dialog already open in a way that forbids it): shown where it is.
    dialog.setAttribute('open', '');
  }

  return dialog;
};

export default showStartFailure;
