import { GameScope, Registry } from '@civ-clone/ui-platform/lib/registry';

// What a question of a game's own rules says, where what it's about takes more putting into words than a translation can
//  do of itself (`ChooseFromList.<key>`): which of its words it needs goes by what's in it.

/** What's said of one: as text, not HTML. */
export type ChoiceSaying = {
  title(data: unknown): string;
  body(data: unknown): string;
  choice(value: unknown, data: unknown): string;
  /** What the button says with that one chosen: nothing for what any list's does. */
  primary?(value: unknown, data: unknown): string;
};

export const choiceSayings = new Registry<ChoiceSaying>(
  'words for a question',
  (saying, name): void => {
    (['title', 'body', 'choice'] as const).forEach((part) => {
      if (typeof saying?.[part] !== 'function') {
        throw new TypeError(`${name} must have a ${part} function.`);
      }
    });
  }
);

/** Has a game word the question `key`. Gone when the game is left. */
export const registerChoiceSaying = (
  scope: GameScope,
  key: string,
  saying: ChoiceSaying
): void => {
  scope.register(choiceSayings, key, saying);
};

/** `words` of the question `key`, if a game has any, or `usual`: also where it can't find them. */
export const sayingFor = (
  key: string,
  words: (saying: ChoiceSaying) => string | undefined,
  usual: () => string
): string => {
  const saying = choiceSayings.get(key);

  if (saying !== undefined) {
    try {
      return words(saying) ?? usual();
    } catch (error) {
      console.error(`${key} couldn't be worded:`, error);
    }
  }

  return usual();
};

export default choiceSayings;
