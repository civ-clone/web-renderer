import { t } from 'i18next';
import { storeCarriedRaised } from '@civ-clone/ui-client/lib/raisedActions';
import {
  AskRepair,
  PendingLoad,
  asRepaired,
  repairedName,
} from '@civ-clone/ui-menus/lib/savedGame';

// An error's message, for saying: anything thrown, `Error` or not.
const describe = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Drops what was raised in a game handed over (#2107), unless `load` is the save that was: the hand-over's may have been
 *  given up for the menu, and another save, whose player can have the same id, loaded from there (#2343).
 */
export const keepRaisedFor = (
  load: PendingLoad | null,
  handedOver: boolean
): void => {
  if (load === null || !handedOver) {
    storeCarriedRaised(null);
  }
};

/** The name a save handed over has, for its fixed copy's: the file's own, or none to speak of. */
export const savedName = ({ data }: PendingLoad): string => {
  try {
    const name = JSON.parse(data)?.meta?.name;

    return typeof name === 'string' ? name : 'civ-clone';
  } catch {
    return 'civ-clone';
  }
};

/**
 * How the page goes on to the menu, or to the save `load`, from what it has open (#673): `here`, on this page; or,
 *  where what the player has chosen since takes a new page (`needsNewPage`), `reload`, for the menu or a save that's
 *  still waiting in the browser's storage (`handedOver`), which the new page reads; or `hand-over`, for one chosen on
 *  this page, which is handed over to the new page first.
 */
export const reopening = (
  load: PendingLoad | null,
  handedOver: boolean,
  needsNewPage: boolean
): 'here' | 'reload' | 'hand-over' =>
  !needsNewPage ? 'here' : load === null || handedOver ? 'reload' : 'hand-over';

/**
 * The worker's offer to fix `pendingLoad`, a save loaded as it is that it found was made by an older version, should
 *  the page not have offered already: asked (`ask`), and, to fix it, loaded again (`load`) with what it's to be kept
 *  as, the page's name for it (`fixAs`) where it gave one; or back to the menu (`toMenu`), when the player says no or
 *  it can't be loaded again.
 */
export const offerToFix = async (
  pendingLoad: PendingLoad,
  {
    ask,
    load,
    toMenu,
  }: {
    ask: AskRepair;
    load: (load: PendingLoad) => Promise<void>;
    toMenu: () => void;
  }
): Promise<void> => {
  if (!(await ask())) {
    toMenu();

    return;
  }

  // Kept as the page would have kept it, with what it's of for Continue, where the page said.
  const { fixAs, ...rest } = pendingLoad;

  await load({
    ...rest,
    repair: fixAs ?? { name: repairedName(savedName(pendingLoad)) },
  }).catch((): void => toMenu());
};

/**
 * `pendingLoad`'s save as the worker will have it, for its art: with the repairs it was asked to have made, or those
 *  made without asking, and, for one that needs fixing that wasn't asked to be, as it would be, as the worker offers
 *  to fix it. The save as `JSON.parse` reads it, as the page reads what it needs of it before the worker does. Or
 *  `null`, where a repair can't be made: said (`alert`), as a save chosen on the menu says it (`loadSaveFromFile`),
 *  the save waiting in the browser's storage forgotten (`discard`, where it's `handedOver`), and back to the menu
 *  (`toMenu`), where the page is still on this load (`stillOpen`), rather than a start that stopped, whose "try again"
 *  would make the same repair again (#2052).
 */
export const repairedSave = async (
  pendingLoad: PendingLoad,
  handedOver: boolean,
  {
    alert,
    discard,
    toMenu,
    stillOpen,
    repair = asRepaired,
  }: {
    alert: (message: string) => void;
    discard: () => Promise<void>;
    toMenu: () => void;
    stillOpen: () => boolean;
    // The repairs, on the page's copy: `asRepaired`, but for a test.
    repair?: <T>(save: T) => T;
  }
): Promise<ReturnType<typeof JSON.parse> | null> => {
  // A file that can no longer be read at all (it was read when it was chosen) is said in the same words: "try again"
  //  would read it the same way.
  try {
    return repair(JSON.parse(pendingLoad.data));
  } catch (error) {
    console.error(error);

    alert(t('SavedGame.repair.could-not-fix', { error: describe(error) }));

    if (handedOver) {
      await discard();
    }

    if (stillOpen()) {
      toMenu();
    }

    return null;
  }
};
