// A yield a translation marks (#1995) has its icon drawn before its word, wherever the text is put: by `textContent` or
//  as HTML, now or later. The mark is invisible and reads as nothing where it isn't drawn; a mark for a yield the page
//  doesn't know (yet) is kept, and drawn once it's registered; text in an option, a title, a text box or an SVG is left
//  alone; drawing twice draws nothing twice; and a stray or broken mark (a name cut short, a pasted character) is left
//  be, never drawn over and over.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import { document } from './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import yieldMark, {
  markedGroup,
  withoutYieldMarks,
  yieldMarks,
} from '@civ-clone/ui-protocol/yieldMark';
import {
  drawChanged,
  drawYieldMarks,
  setYieldText,
  watchYieldMarks,
  yieldText,
} from '@civ-clone/ui-city/components/lib/yieldText';
import i18next from 'i18next';
import { readFileSync } from 'fs';
import { join } from 'path';
import yieldKinds from '@civ-clone/ui-assets/lib/yieldKinds';
import { seatsFromOptions } from '@civ-clone/ui-protocol/lib/seats';
import { seatFromDescriptor } from '@civ-clone/ui-protocol/lib/savedSeats';
import { cleanCityNames } from '@civ-clone/ui-worker-client/loadGame';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL yieldMarks: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

// What an element shows: its text, each icon as [group].
const shown = (element: Element): string =>
  Array.from(element.childNodes)
    .map((node) =>
      node.nodeType === 3
        ? (node as Text).data.replace(/⁠/g, '')
        : (node as Element).classList?.contains('yield-in-text')
        ? `[${(node as Element).getAttribute('data-yield') ?? 'icon'}]`
        : shown(node as Element)
    )
    .join('');

const icons = (element: Element): number =>
  element.querySelectorAll('.yield-in-text').length;

(async () => {
  await i18next.init({ ...i18nOptions, lng: 'en' });

  i18next.addResources('en', 'default', {
    'Test.upkeep': `Upkeep: {{count}} ${yieldMark('Gold')}gold a turn`,
  });

  const text = i18next.t('Test.upkeep', { count: 2 });

  expect(
    'a marked string reads as its words alone',
    withoutYieldMarks(text),
    'Upkeep: 2 gold a turn'
  );
  expect(
    'the mark is invisible: tag characters only',
    /^[\u{E0001}-\u{E007F}]+$/u.test(
      text.replace('Upkeep: 2 ', '').replace('gold a turn', '')
    ),
    true
  );

  const nodes = yieldText(text),
    paragraph = document.createElement('p');

  paragraph.replaceChildren(...nodes);
  expect('the mark becomes one icon', icons(paragraph), 1);
  expect(
    'the icon comes before its word, the words kept',
    shown(paragraph),
    'Upkeep: 2 [Gold]gold a turn'
  );
  expect(
    'the icon is decorative',
    paragraph.querySelector('.yield-in-text')?.getAttribute('aria-hidden'),
    'true'
  );
  expect(
    'a word joiner keeps the icon with its word',
    paragraph.textContent!.includes('⁠gold'),
    true
  );

  const unknown = document.createElement('p');

  setYieldText(unknown, `+1 ${yieldMark('Nonsense')}nonsense`);
  expect('a yield the page doesn’t know has no icon', icons(unknown), 0);
  expect(
    '…and its word stays',
    withoutYieldMarks(unknown.textContent!),
    '+1 nonsense'
  );

  const plain = document.createElement('p');

  setYieldText(plain, 'No yield named here');
  expect(
    'text with no mark is left as it is',
    plain.textContent,
    'No yield named here'
  );

  // Text put on the page any way at all: by textContent, inside HTML, in an option.
  const root = document.createElement('div');

  root.innerHTML = `<p class="a"></p><ul><li>2 ${yieldMark(
    'Food'
  )}food and 1 ${yieldMark(
    'Trade'
  )}trade</li></ul><select><option>3 ${yieldMark(
    'Gold'
  )}gold</option></select>`;
  root.querySelector('.a')!.textContent = `+2 ${yieldMark('Research')}science`;
  drawYieldMarks(root);
  expect('each marked yield in a tree is drawn', icons(root), 3);
  expect(
    'text set by textContent is drawn',
    shown(root.querySelector('.a')!),
    '+2 [Research]science'
  );
  expect(
    'two in one text node are both drawn',
    shown(root.querySelector('li')!),
    '2 [Food]food and 1 [Trade]trade'
  );
  expect(
    'an option keeps its text, the mark unseen',
    withoutYieldMarks(root.querySelector('option')!.textContent!),
    '3 gold'
  );

  drawYieldMarks(root);
  expect('drawing again draws nothing twice', icons(root), 3);

  // What's added later is drawn as it arrives: linkedom's observer, for this suite only, as other suites run without one.
  (globalThis as any).MutationObserver ??= (
    document.defaultView as any
  ).MutationObserver;
  const watched = document.createElement('div');

  document.body.append(watched);

  const observer = watchYieldMarks(watched),
    later = document.createElement('span');

  later.textContent = `${yieldMark('Luxuries')}Luxuries`;
  watched.append(later);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect('text added later is drawn as it arrives', icons(watched), 1);

  later.textContent = `${yieldMark('Production')}production`;
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect('text that changes is drawn again', icons(watched), 1);
  expect('…as its new words', shown(later), '[Production]production');

  // A text node's own text changing (characterData), not its element's children: as the observer is told of it, as
  //  linkedom's own observer sends no such record.
  const textNode = document.createTextNode('plain'),
    changedText = document.createElement('p');

  changedText.append(textNode);
  textNode.data = `1 ${yieldMark('Gold')}gold`;
  drawChanged([
    {
      type: 'characterData',
      target: textNode,
      addedNodes: document.createDocumentFragment().childNodes,
    },
  ]);
  expect(
    'a text node whose text changes is drawn',
    shown(changedText),
    '1 [Gold]gold'
  );

  // Text that can't hold an icon keeps the mark, unseen.
  watched.innerHTML = `<svg><text>1 ${yieldMark(
    'Gold'
  )}gold</text></svg><textarea>2 ${yieldMark(
    'Gold'
  )}gold</textarea><title>3 ${yieldMark('Gold')}gold</title>`;
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(
    'nothing is drawn in an SVG, a text box or a title',
    icons(watched),
    0
  );

  // A stray or broken mark, as a name cut short or pasted in might hold: left be, so the watcher's own change doesn't
  //  start it again, without end.
  const textPrototype = Object.getPrototypeOf(document.createTextNode(''));
  const replaceWith = textPrototype.replaceWith;
  let replaced = 0;

  textPrototype.replaceWith = function (...nodes: Node[]): void {
    replaced++;

    if (replaced > 100) {
      observer.disconnect();
    }

    return replaceWith.apply(this, nodes);
  };

  for (const [what, data] of [
    ['a lone start', 'Rome\u{E0001}'],
    ['a mark cut short', `Rome ${yieldMark('Gold').slice(0, 4)}`],
    ['a mark with a digit first', '\u{E0001}\u{E0031}\u{E007F}x'],
    ['a broken mark beside a whole one', `\u{E0001}1 ${yieldMark('Gold')}gold`],
  ] as [string, string][]) {
    replaced = 0;
    const span = document.createElement('span');

    span.textContent = data;
    watched.replaceChildren(span);

    for (let tick = 0; tick < 20; tick++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    expect(`${what} is drawn once at most, and done`, replaced <= 1, true);
  }

  expect(
    '…a whole mark beside it still drawn, the stray dropped',
    shown(watched.querySelector('span')!),
    '1 [Gold]gold'
  );
  textPrototype.replaceWith = replaceWith;

  // A yield registered later (a plugin's) has its marks drawn then.
  const pending = document.createElement('span');

  pending.textContent = `3 ${yieldMark('Testfaith')}faith`;
  watched.replaceChildren(pending);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect('a yield not yet registered isn’t drawn', icons(watched), 0);

  const unregister = yieldKinds.register('Testfaith', {
    order: 99,
    row: false,
  });

  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(
    '…and is, once it is',
    shown(watched.querySelector('span')!),
    '3 [Testfaith]faith'
  );
  unregister();
  observer.disconnect();

  // A name typed for a seat never holds a mark, whole or in part.
  expect(
    'a seat’s name and its remote name are kept free of tag characters',
    seatsFromOptions(
      [
        {
          kind: 'human',
          name: `Al${yieldMark('Gold')}ice\u{E0001}`,
          remote: '\u{E0001}Bob',
        },
      ],
      undefined
    ).map(({ name, remote }) => [name, remote]),
    [['Alice', 'Bob']]
  );

  // …and one read from a save, as is every city's name.
  expect(
    'a saved seat’s name is kept free of tag characters',
    seatFromDescriptor({
      kind: 'human',
      module: 'DataTransferClient',
      name: 'Al\u{E0001}ice',
    } as any).name,
    'Alice'
  );

  const savedCity = {
    current: `Ro${yieldMark('Gold')}me`,
    name(): string {
      return this.current;
    },
    setName(name: string): void {
      this.current = name;
    },
  };

  cleanCityNames({ cities: { entries: () => [savedCity] } } as any);
  expect(
    'a saved city’s name is kept free of tag characters',
    savedCity.current,
    'Rome'
  );

  // The page watches its whole body from the start.
  expect(
    'the page watches its body for marks',
    /watchYieldMarks\(document\.body\)/.test(
      readFileSync(join('packages', 'game', 'bootstrap.ts'), 'utf8')
    ),
    true
  );

  // Every mark in the interface's own translations names a yield the page knows.
  await import('./lib/strings');

  // Those of Civilization III's and IV's page parts name culture too, which each adds in a game of it (#2548, #2604).
  for (const { default: page } of [
    await import('@civ-clone/ui-page-civ3/page'),
    await import('@civ-clone/ui-page-civ4/page'),
  ]) {
    page({
      // Its icons alone: the art beside them is loaded with the browser's own calls.
      register: (registry: any, key: string, value: unknown) =>
        registry === yieldKinds &&
        !registry.has(key) &&
        registry.register(key, value),
    } as any);
  }

  const unknownMarks: string[] = [];
  const visit = (value: unknown, key: string): void => {
    if (typeof value === 'string') {
      for (const match of value.matchAll(yieldMarks())) {
        const group = markedGroup(match[1]!);

        if (!yieldKinds.has(group)) {
          unknownMarks.push(`${key}: ${group}`);
        }
      }
    } else if (value !== null && typeof value === 'object') {
      Object.entries(value).forEach(([name, inner]) =>
        visit(inner, `${key}.${name}`)
      );
    }
  };

  visit(i18next.store.data, 'resources');
  expect('every mark names a yield the page knows', unknownMarks, []);

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL yieldMarks (${failures.length} of ${checks})\n\n${failures.join(
        '\n\n'
      )}\n`
    );
    process.exitCode = 1;
  } else {
    process.stdout.write(`PASS yieldMarks (${checks} checks)\n`);
  }
})().catch((error) => {
  finished = true;
  process.stderr.write(`FAIL yieldMarks: ${error?.stack ?? error}\n`);
  process.exitCode = 1;
});
