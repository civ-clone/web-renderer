/**
 * Marks a yield named in a translation (#1995), so the page draws the yield's icon before the word: `${yieldMark('Gold')}
 *  gold a turn`, where the yield is meant (an amount of gold, not a Gold Rush). The mark names the yield by its group,
 *  as the engine sends it and `yieldKinds` registers it (`Food`, `Production`, `Trade`, `Gold`, `Luxuries`,
 *  `Research`, a plugin's `Faith` or `Culture`). Put it right before the word, inside the translation, so each language
 *  marks the word it uses.
 *
 * The mark is invisible: Unicode tag characters, which a browser doesn't draw, so text that reaches the page before
 *  its icons are drawn, or somewhere they aren't (a window's title, an option in a list), reads as the words alone.
 *  `drawYieldMarks` (`@civ-clone/ui-city/components/lib/yieldText`) turns each into the yield's icon.
 */
export const yieldMark = (group: string): string => {
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(group)) {
    throw new TypeError(`${group} isn't a yield's group name.`);
  }

  return (
    MARK_START +
    Array.from(group, (character) =>
      String.fromCodePoint(TAG_OFFSET + character.codePointAt(0)!)
    ).join('') +
    MARK_END
  );
};

// U+E0001 LANGUAGE TAG opens a mark and U+E007F CANCEL TAG closes it; between them, the group's name, each letter as
//  its tag character (U+E0020 to U+E007E stand for the printable ASCII). All are default-ignorable: never drawn.
const TAG_OFFSET = 0xe0000;

export const MARK_START = '\u{E0001}';

export const MARK_END = '\u{E007F}';

/** Every mark in a text, with the group it names as its first group. A new one each call, as it's global. */
export const yieldMarks = (): RegExp =>
  /\u{E0001}([\u{E0041}-\u{E005A}\u{E0061}-\u{E007A}][\u{E0030}-\u{E0039}\u{E0041}-\u{E005A}\u{E0061}-\u{E007A}]*)\u{E007F}/gu;

/** The group a mark's tag characters name. */
export const markedGroup = (tags: string): string =>
  Array.from(tags, (character) =>
    String.fromCodePoint(character.codePointAt(0)! - TAG_OFFSET)
  ).join('');

/** `text` without its marks: for somewhere only plain text will do (a canvas, a comparison). */
export const withoutYieldMarks = (text: string): string =>
  text.replace(yieldMarks(), '');

/**
 * `text` without any tag character, whole marks and stray ones alike: for what a player types (a city's name, their
 *  own), which never marks a yield, so that nothing typed or pasted can look like a mark, or part of one, to every
 *  page the name reaches.
 */
export const withoutTagCharacters = (text: string): string =>
  text.replace(/[\u{E0000}-\u{E007F}]/gu, '');

export default yieldMark;
