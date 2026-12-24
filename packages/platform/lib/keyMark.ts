// Marks a key named in the middle of a sentence (#2325), so the page can draw it as a key cap, as `yieldMark` marks a
//  yield: `press ${keyMark('B')}`. The marks either side are Unicode tag characters, which a browser doesn't draw, so
//  text shown where no cap is drawn reads as the words alone. Their tags are brackets, which no yield's name has.

const START = '\u{E0001}\u{E005B}\u{E007F}';
const END = '\u{E0001}\u{E005D}\u{E007F}';

export const keyMark = (key: string): string => `${START}${key}${END}`;

/** `text` split at its marks: the words at the even places, and the keys they name at the odd ones. */
export const splitKeyMarks = (text: string): string[] =>
  text.split(new RegExp(`${START}(.*?)${END}`, 'u'));
