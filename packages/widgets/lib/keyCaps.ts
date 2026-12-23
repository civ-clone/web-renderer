import { splitKeyMarks } from '@civ-clone/ui-platform/lib/keyMark';

/** `text` as nodes, each key it marks (`keyMark`, #2325) a key cap. All of it is set as text, never as markup. */
export const keyCapNodes = (text: string): Node[] =>
  splitKeyMarks(text).map((part, index) => {
    if (index % 2 === 0) {
      return document.createTextNode(part);
    }

    const cap = document.createElement('kbd');

    cap.textContent = part;

    return cap;
  });
