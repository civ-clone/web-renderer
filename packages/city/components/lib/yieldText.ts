import {
  MARK_START,
  markedGroup,
  yieldMarks,
} from '@civ-clone/ui-protocol/yieldMark';
import { yieldIcon } from './cityYields';
import yieldKinds from '@civ-clone/ui-assets/lib/yieldKinds';

// Where a mark is left as it is, being invisible: text an element can't hold an icon in (an option in a list, a text
//  box's), or that isn't shown as text (a script, a style).
const plainOnly = new Set([
  'OPTION',
  'OPTGROUP',
  'SCRIPT',
  'STYLE',
  'TEXTAREA',
  'TITLE',
  'SELECT',
]);

const inPlainOnly = (node: Node): boolean => {
  for (
    let element = node.parentElement;
    element !== null;
    element = element.parentElement
  ) {
    if (plainOnly.has(element.tagName.toUpperCase())) {
      return true;
    }

    // An SVG's text can't hold an HTML icon either.
    if (element.namespaceURI === 'http://www.w3.org/2000/svg') {
      return true;
    }
  }

  return false;
};

// A tag character outside a whole mark: one a mark lost in being cut short, or that came in some other way (typed,
//  pasted). Never drawn, and dropped where a mark is drawn beside it.
const strayTags = /[\u{E0000}-\u{E007F}]/gu;

/**
 * `text` as nodes, each yield it marks (`yieldMark`, #1995) drawn as the yield's icon before its word, as the city
 *  screen draws it: the icon is decorative, as the word beside it says the yield. A word joiner keeps the icon on the
 *  line with its word. A mark for a yield the page doesn't know (yet) as one a city has (`yieldKinds`) is kept, still
 *  invisible, for when it does. `null` where nothing is drawn, so text is only replaced where it changes, and drawing
 *  again finds nothing to do.
 */
const drawnYieldText = (text: string): Node[] | null => {
  const nodes: Node[] = [];
  let last = 0;
  let kept = '';
  let drawn = false;

  const keep = (plain: string): void => {
    kept += plain;
  };

  const flush = (): void => {
    if (kept !== '') {
      nodes.push(document.createTextNode(kept));
      kept = '';
    }
  };

  for (const match of text.matchAll(yieldMarks())) {
    keep(text.slice(last, match.index).replace(strayTags, ''));

    const group = markedGroup(match[1]!);

    if (yieldKinds.get(group) !== undefined) {
      const icon = yieldIcon(group);

      icon.classList.add('yield-in-text');
      icon.setAttribute('aria-hidden', 'true');
      icon.dataset.yield = group;
      flush();
      nodes.push(icon);
      keep('\u2060');
      drawn = true;
    } else {
      keep(match[0]);
    }

    last = match.index! + match[0].length;
  }

  if (!drawn) {
    return null;
  }

  keep(text.slice(last).replace(strayTags, ''));
  flush();

  return nodes;
};

/**
 * `text` as nodes, each yield it marks (`yieldMark`, #1995) drawn as the yield's icon before its word (see
 *  `drawnYieldText`), or as one text node where there's none to draw.
 */
export const yieldText = (text: string): Node[] =>
  drawnYieldText(text) ?? [document.createTextNode(text)];

/** Sets `element`'s text to `text`, its marked yields drawn as icons (`yieldText`). */
export const setYieldText = (element: Element, text: string): void =>
  element.replaceChildren(...yieldText(text));

/**
 * Draws each marked yield (`yieldMark`) in the text within `root` as its icon, in place: for text that reached the page
 *  by `textContent` or as HTML. A text node changes only where a mark is drawn, so drawing again changes nothing, and
 *  a stray tag character, or a mark for a yield the page doesn't know, is left be.
 */
export const drawYieldMarks = (root: Node): void => {
  const marked: Text[] = [];

  if (root.nodeType === 3) {
    if ((root as Text).data.includes(MARK_START) && !inPlainOnly(root)) {
      marked.push(root as Text);
    }
  } else if (root.textContent?.includes(MARK_START)) {
    const walker = document.createTreeWalker(root, 4);

    for (
      let node = walker.nextNode();
      node !== null;
      node = walker.nextNode()
    ) {
      if ((node as Text).data.includes(MARK_START) && !inPlainOnly(node)) {
        marked.push(node as Text);
      }
    }
  }

  marked.forEach((node) => {
    if (node.parentNode === null) {
      return;
    }

    const nodes = drawnYieldText(node.data);

    if (nodes !== null) {
      node.replaceWith(...nodes);
    }
  });
};

/** Draws the marked yields (`drawYieldMarks`) in what `records` say was added, or had its text changed. */
export const drawChanged = (
  records: Pick<MutationRecord, 'type' | 'target' | 'addedNodes'>[]
): void =>
  records.forEach((record) => {
    if (record.type === 'characterData') {
      drawYieldMarks(record.target);

      return;
    }

    record.addedNodes.forEach((node) => drawYieldMarks(node));
  });

/**
 * Keeps drawing the marked yields (`drawYieldMarks`) in whatever is added to `root` from now on, or whose text changes:
 *  so a translation that marks a yield shows its icon wherever the page puts it, with nothing to do where it's put. The
 *  observer, for a test to stop it.
 */
export const watchYieldMarks = (root: Node): MutationObserver => {
  const observer = new MutationObserver(drawChanged);

  observer.observe(root, {
    characterData: true,
    childList: true,
    subtree: true,
  });

  drawYieldMarks(root);

  // A yield registered later (a plugin's, as it activates) has its marks drawn then.
  const unwatchKinds = yieldKinds.onChange(() => drawYieldMarks(root));
  const disconnect = observer.disconnect.bind(observer);

  observer.disconnect = (): void => {
    unwatchKinds();
    disconnect();
  };

  return observer;
};

export default yieldText;
