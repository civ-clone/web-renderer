import { spriteAliases } from '@civ-clone/ui-assets/lib/pluginArt';
import temporarySpriteAliases from './temporarySpriteAliases';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';

/**
 * A UI package's page part (#1823): its default export, called with the game's scope as a game that has the package
 *  starts. All it registers through the scope goes when the game is left. Importing it must change nothing.
 */
export type UiPagePart = (scope: GameScope) => void;

// The page parts there are, by package name: `src/js/uiPackages.ts`, written by `buildPluginList.js`, hands them in.
let parts: { [name: string]: UiPagePart } = {};

/** The page parts this build has, by package name: set once, as the page starts. */
export const setUiPageParts = (given: { [name: string]: UiPagePart }): void => {
  parts = { ...given };
};

/**
 * Starts the page part of each UI package the game has (`GameData.uiPackages`, as the worker names them) through the
 *  game's `scope`, in the worker's order. One with no page part here (a worker part alone, or a host's package this
 *  page doesn't have) is passed over; one that fails is said, and the rest are started.
 */
export const startUiPackages = (names: unknown, scope: GameScope): void => {
  if (!Array.isArray(names)) {
    return;
  }

  names.forEach((name: unknown): void => {
    if (
      typeof name !== 'string' ||
      !Object.prototype.hasOwnProperty.call(parts, name)
    ) {
      return;
    }

    try {
      parts[name]!(scope);
    } catch (error) {
      console.error(`${name}'s page part couldn't be started:`, error);
    }

    // TEMPORARY SHIM (#2353), to be deleted with `temporarySpriteAliases.ts`: the pictures a package should say it
    //  borrows itself, unless it has begun to.
    if (
      Object.prototype.hasOwnProperty.call(temporarySpriteAliases, name) &&
      spriteAliases.entries().length === 0
    ) {
      scope.register(spriteAliases, `${name} (temporary)`, {
        ...temporarySpriteAliases[name]!,
      });
    }
  });
};
