import { GameScope, Registry } from '@civ-clone/ui-platform/lib/registry';
import { Interactions } from '@civ-clone/ui-protocol/types';

// What's said in the talks by a plugin's own kind of proposal or answer (#2133), by its class, where a translation
//  (`diplomacy` namespace) can't say it: a deal lists what is on it. Anything else is `interactionLabels`' alone.

/** The words, already translated, or null to leave them to the translations. `own`: whether it's ours. */
export type InteractionWords = (
  interaction: Interactions,
  own: boolean
) => string | null;

export const interactionWords = new Registry<InteractionWords>(
  'words of the talks',
  (words, name): void => {
    if (typeof words !== 'function') {
      throw new TypeError(`What ${name} says must be a function.`);
    }
  }
);

/** Adds what's said by a kind of proposal or answer for a game, by its class. Gone when the game is left. */
export const registerInteractionWords = (
  scope: GameScope,
  name: string,
  words: InteractionWords
): void => {
  scope.register(interactionWords, name, words);
};

export default interactionWords;
