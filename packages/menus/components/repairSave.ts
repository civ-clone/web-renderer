import { ask } from '@civ-clone/ui-client/lib/messages';
import plainText from '@civ-clone/ui-platform/lib/plainText';

/**
 * Says that a save was made by an older version and can't be loaded as it is, and offers to try to fix it: settles
 *  `true` for Try to fix this save, `false` for Cancel, or the window closed. The same words wherever it's asked, the
 *  page's or the worker's: which repairs it needs is for the console.
 */
export const askToRepair = (): Promise<boolean> =>
  new Promise<boolean>((resolve): void => {
    let fix = false;

    ask({
      title: plainText('SavedGame.repair.title'),
      text: plainText('SavedGame.repair.body'),
      yes: plainText('SavedGame.repair.fix'),
      onYes: (): void => {
        fix = true;
      },
      modal: true,
      name: 'repair-save',
      // It closes before it's agreed to, at once: so it's settled just after.
    }).on('close', () => queueMicrotask(() => resolve(fix)));
  });

// The name a fixed copy of a save is kept under: in the saves' own file, which has no windows, and said here too.
export { repairedName } from '../lib/savedGame';

export default askToRepair;
