import ConfirmationWindow from '@civ-clone/ui-component-window/ConfirmationWindow';
import { t } from 'i18next';

// Text as text, in the window's markup.
const escaped = (text: string): string =>
  text.replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      }[character]!)
  );

/**
 * Says that a save was made by an older version and can't be loaded as it is, and offers to try to fix it: settles
 *  `true` for Try to fix this save, `false` for Cancel, or the window closed. The same words wherever it's asked, the
 *  page's or the worker's: which repairs it needs is for the console.
 */
export const askToRepair = (): Promise<boolean> =>
  new Promise<boolean>((resolve): void => {
    const asked = new ConfirmationWindow(
      t('SavedGame.repair.title'),
      escaped(t('SavedGame.repair.body')),
      (): void => resolve(true),
      {
        okLabel: 'SavedGame.repair.fix',
        cancelLabel: 'Generic.cancel',
        classes: ['confirmationWindow', 'repair-save-window'],
        modal: true,
      }
    );

    // After OK has settled it, this settles nothing.
    asked.on('close', (): void => resolve(false));
  });

/** The name a fixed copy of the save `name` is kept under, beside it. */
export const repairedName = (name: string): string =>
  t('SavedGame.repair.name', { name });

export default askToRepair;
