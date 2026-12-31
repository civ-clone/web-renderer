// What the game asks and tells the player (#2236, `client/lib/messages`): said as data by whoever asks, and drawn by the
//  interface's `messages` slot, a window in both of these. Its words are shown as text; a question or an answer goes
//  before what it does; Escape backs out; one that must be answered can't be closed; and each goes with the game. And
//  the shared code makes none of those windows itself, so an interface can draw every one its own way.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import './lib/dom';
import './lib/interfaces';

import {
  ask,
  askText,
  messages,
  tell,
} from '@civ-clone/ui-client/lib/messages';
import askToRepair from '@civ-clone/ui-menus/components/repairSave';
import { readFileSync, readdirSync } from 'fs';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import { closeOpened } from '@civ-clone/ui-platform/lib/opened';
import Notifications from '@civ-clone/ui-hud/components/Notifications';
import { NoticeAnswer } from '@civ-clone/ui-client/lib/messages';
import {
  noticeAnswers,
  noticePlace,
} from '@civ-clone/ui-client/lib/builtInActions/cityAnswers';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { join } from 'path';

// linkedom doesn't select a field's text.
(globalThis as any).HTMLInputElement.prototype.select = () => {};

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

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL messages: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0)),
  open = (): HTMLElement[] =>
    Array.from(
      document.querySelectorAll<HTMLElement>(
        'dialog.window:not(.ui-window-ghost)'
      )
    ),
  button = (label: string): HTMLElement => {
    const buttons = Array.from(
        open().pop()!.querySelectorAll<HTMLElement>('button')
      ),
      found = buttons.find(({ textContent }) => textContent?.includes(label));

    if (found === undefined) {
      throw new Error(
        `no '${label}' among: ${buttons.map(({ textContent }) => textContent)}`
      );
    }

    return found;
  },
  said = (): (string | undefined)[] =>
    Array.from(open().pop()!.querySelectorAll('.body p')).map(
      ({ textContent }) => textContent?.trim()
    ),
  escape = (): void => {
    const event = new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      key: 'Escape',
    });

    open().pop()!.dispatchEvent(event);
  };

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');

  for (const look of ['classic', 'modern']) {
    applyInterface(look, null);

    const did: unknown[] = [];

    ask({
      title: 'Buy <b>it</b>?',
      text: 'For <i>5</i> & more',
      yes: 'Buy & keep',
      onYes: () => did.push(['bought', open().length]),
    });
    await settle();

    expect(
      `a question's words are text (${look})`,
      [
        open()[0]?.querySelector('h3')?.textContent?.trim(),
        said().includes('For <i>5</i> & more'),
        button('Buy & keep') !== undefined,
        button('Cancel') !== undefined,
      ],
      ['Buy <b>it</b>?', true, true, true]
    );

    button('Buy & keep').click();
    expect(
      `agreed to, it goes, and then it's done, once (${look})`,
      [did.splice(0), open().length],
      [[['bought', 0]], 0]
    );

    ask({ title: 'Sure?', text: 'Is it?', onYes: () => did.push('yes') });
    await settle();
    button('Cancel').click();
    expect(
      `declined, nothing's done (${look})`,
      [did.splice(0), open().length],
      [[], 0]
    );

    let closed = 0;

    tell({ title: 'News', text: ['One <u>1</u>', 'Two'] }).on(
      'close',
      () => closed++
    );
    await settle();
    expect(
      `something to read has a paragraph for each of its own (${look})`,
      said().filter((line) => line !== 'News'),
      ['One <u>1</u>', 'Two']
    );
    escape();
    expect(
      `read, it's closed, and says so (${look})`,
      [open().length, closed],
      [0, 1]
    );

    const choice = (mustAnswer: boolean) =>
      tell({
        title: 'Treaty',
        text: 'We have signed it.',
        mustAnswer,
        name: 'pick-tile',
        answers: [
          { label: 'Keep', cancel: true, does: () => did.push('kept') },
          { label: 'Break', does: () => did.push(['broke', open().length]) },
        ],
      });

    choice(true);
    await settle();
    expect(
      `one that must be answered has no way to close it, and is known by its name (${look})`,
      [
        open()[0]!.querySelector('button.close') === null,
        open()[0]!.classList.contains('pick-tile'),
        // Prose, so no wider than is easy to read (#2474).
        open()[0]!.classList.contains('prose-window'),
      ],
      [true, true, true]
    );
    escape();
    expect(
      `Escape is the answer that backs out (${look})`,
      [did.splice(0), open().length],
      [['kept'], 0]
    );

    const named: string[] = [],
      name = () =>
        askText({
          title: 'Call it?',
          label: 'A <b>name</b>',
          value: 'Old & good',
          maxLength: 12,
          onGiven: (text) => named.push(`${text} ${open().length}`),
        });

    name();
    await settle();

    const box = open()[0]!.querySelector('input')!,
      asked = [box.value, box.getAttribute('maxlength')],
      label = open()[0]!.querySelector('label')?.textContent?.trim();

    // Enter held from the button that asked repeats on the box, and on its buttons: nothing is given (#2149).
    const held = (target: Element): boolean => {
      const event = Object.assign(
        new Event('keydown', { bubbles: true, cancelable: true }),
        { key: 'Enter', repeat: true }
      );

      target.dispatchEvent(event);

      return event.defaultPrevented;
    };

    expect(
      `a held Enter gives no words, on the box or a button (${look})`,
      [held(box), held(button('OK')), named, open().length],
      [true, true, [], 1]
    );

    box.value = '  New  ';
    button('OK').click();
    name();
    await settle();
    open()[0]!.querySelector('input')!.value = '   ';
    button('OK').click();
    expect(
      `words asked for come back trimmed, once it’s gone, and none at all aren’t given (${look})`,
      [asked, label, named, open().length],
      [['Old & good', '12'], 'A <b>name</b>', ['New 0'], 0]
    );

    const stopped: string[] = [],
      tip = () =>
        tell({
          title: 'Tip',
          text: 'Found a <city>',
          tip: {
            name: 'found-city',
            stopLabel: 'No more',
            stop: () => stopped.push('stop'),
          },
        });

    tip();
    await settle();

    const words = open()[0]!.querySelector('.game-tip p')?.textContent;
    const tipIsProse = open()[0]!.classList.contains('prose-window');

    escape();
    tip();
    await settle();
    open()[0]!.querySelector<HTMLInputElement>('.game-tip input')!.checked =
      true;
    escape();
    expect(
      `a tip can be told there are to be no more, as it closes (${look})`,
      [words, tipIsProse, stopped, open().length],
      ['Found a <city>', true, ['stop'], 0]
    );

    const repaired = [askToRepair(), null as unknown as Promise<boolean>];

    await settle();

    const isModal = open()[0]!.classList.contains('modal');
    const askIsProse = open()[0]!.classList.contains('prose-window');

    button('fix').click();
    repaired[1] = askToRepair();
    await settle();
    escape();
    expect(
      `fixing a save is agreed to, or not, whichever way it closes (${look})`,
      [isModal, askIsProse, await Promise.all(repaired)],
      [true, true, [true, false]]
    );

    choice(false);
    await settle();
    expect(
      `its answers are in order, the first the main one or the one that backs out (${look})`,
      Array.from(open()[0]!.querySelectorAll('button'))
        .filter(({ textContent }) => /Keep|Break/.test(textContent ?? ''))
        .map(({ className }) => /btn-(\w+)/.exec(className)?.[1]),
      ['quiet', 'secondary']
    );
    button('Break').click();
    expect(`an answer goes before what it does (${look})`, did.splice(0), [
      ['broke', 0],
    ]);

    choice(true);
    ask({ title: 'Sure?', text: 'Is it?', onYes: () => did.push('yes') });
    closeOpened();
    expect(
      `left, the game takes them with it, unanswered (${look})`,
      [open().length, did.splice(0)],
      [0, []]
    );
  }

  // An interface with no windows at all is told the same.
  const told: string[] = [],
    heard: (() => void)[] = [];

  messages.provide('windows', {
    ask: ({ title }) => {
      told.push(`asked ${title}`);

      return { close: () => {}, on: () => {} };
    },
    askText: ({ title }) => {
      told.push(`asked for ${title}`);

      return { close: () => {}, on: () => {} };
    },
    tell: ({ title }) => {
      told.push(`told ${title}`);

      return {
        close: () => {},
        on: (_event, listener) => heard.push(listener),
      };
    },
  });
  ask({ title: 'A', text: '', onYes: () => {} });
  tell({ title: 'B', text: '' });
  expect(
    'an interface can do it without a window',
    [told.splice(0), open().length],
    [['asked A', 'told B'], 0]
  );

  // And the game's notifications still come one at a time, with no window on the page to say that one's open.
  heard.splice(0);

  const notifications = new Notifications();

  notifications.receive({ key: 'fixture.first', data: {} });
  notifications.receive({ key: 'fixture.second', data: {} });

  // Longer than it waits between looking for room.
  await new Promise((resolve) => setTimeout(resolve, 700));

  const first = told.length;

  notifications.receive({ key: 'fixture.third', data: {} });
  // Said twice, as an interface might: the second's still open.
  heard.splice(0).forEach((closed) => (closed(), closed()));
  expect(
    'the next notification waits for the last to close, however often it says so',
    [first, told.length],
    [1, 2]
  );
  heard.splice(0).forEach((closed) => closed());

  // A notice that says where it happened (#2283) can be found on the map, once there's a map: its answers are OK and
  //  Show on map, which centres it there.
  const answered: (NoticeAnswer[] | undefined)[] = [],
    centred: number[][] = [];

  messages.provide('windows', {
    ask: () => ({ close: () => {}, on: () => {} }),
    askText: () => ({ close: () => {}, on: () => {} }),
    tell: ({ answers }) => {
      answered.push(answers);

      return {
        close: () => {},
        on: (_event, listener) => heard.push(listener),
      };
    },
  });

  const placed = new Notifications(),
    at = { x: 4, y: 7 };

  placed.receive({ key: 'fixture.no-map', data: { at } });
  await new Promise((resolve) => setImmediate(resolve));
  heard.splice(0).forEach((closed) => closed());

  placed.showPlacesWith((x, y) => centred.push([x, y]));
  placed.receive({ key: 'fixture.placed', data: { at } });
  placed.receive({ key: 'fixture.nowhere', data: {} });
  await new Promise((resolve) => setTimeout(resolve, 700));
  heard.splice(0).forEach((closed) => closed());
  await new Promise((resolve) => setTimeout(resolve, 700));
  heard.splice(0).forEach((closed) => closed());

  answered[1]?.[1]?.does?.();

  expect(
    'a notice with a place offers Show on map once there is a map, and none without one',
    [
      answered.map((answers) => answers?.map(({ label }) => label) ?? null),
      centred,
    ],
    [[null, ['OK', 'Show on map'], null], [[4, 7]]]
  );

  placed.dispose();

  // A held notice (#2283): one about a city of ours opens it or finds it, as before; one about somewhere else that was
  //  seen, a city lost or a battle, finds that.
  const portal = {
      openCity: () => true,
      // What shows a place closes what covers the map first (#2287), so it's asked for that, not moved.
      emit: (event: string, x: number, y: number) =>
        event === 'show-place' && centred.push([x, y]),
    } as unknown as Parameters<typeof noticeAnswers>[2],
    labels = (answers: NoticeAnswer[]) =>
      answers.map(({ label }) => label.replace(/^View .*/, 'View')),
    elsewhere = noticeAnswers(
      null,
      noticePlace({ at: { x: 1, y: 2 } }),
      portal
    );

  centred.splice(0);
  elsewhere[1].does?.();

  expect(
    'a held notice about somewhere seen offers Show on map there',
    [labels(elsewhere), centred],
    [['OK', 'Show on map'], [[1, 2]]]
  );
  expect(
    'one about a city of ours offers the city first',
    labels(
      noticeAnswers(
        {
          name: 'Ur',
          tile: { x: 5, y: 5 },
          originalPlayer: { civilization: { _: 'Babylonian' } },
        } as any,
        noticePlace({ at: { x: 1, y: 2 } }),
        portal
      )
    ),
    // The city's name is formatted by the game's own, which this suite hasn't.
    ['OK', 'View', 'Show on map']
  );
  expect(
    'one about nowhere offers nothing',
    labels(noticeAnswers(null, noticePlace({}), portal)),
    ['OK']
  );

  // Which shared files still make such a window: those that show more than words and buttons, or are asked on the title
  //  screen, or before there's an interface to ask.
  const root = join(process.cwd(), 'packages'),
    sources = (directory: string): string[] =>
      readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
        entry.name === 'node_modules'
          ? []
          : entry.isDirectory()
          ? sources(join(directory, entry.name))
          : entry.name.endsWith('.ts')
          ? [join(directory, entry.name)]
          : []
      );

  expect(
    'shared code that asks or tells in words and buttons goes through the slot',
    sources(root)
      .filter((path) =>
        /component-window\/(Action|Confirmation|Notification)Window'/.test(
          readFileSync(path, 'utf8')
        )
      )
      .map((path) => path.slice(root.length + 1))
      .filter((path) => !/^(component|interface)-/.test(path))
      .sort(),
    [
      'hud/components/TextQuestionWindow.ts',
      'hud/components/messageWindows.ts',
      'menus/components/LoadGameWindow.ts',
      'menus/lib/personalityControls.ts',
      'network/components/AskWindow.ts',
      'network/components/HostWindow.ts',
      'network/components/NameWindow.ts',
      'network/components/ServerGameWindow.ts',
      'network/lib/makeOnServer.ts',
    ]
  );

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL messages (${
        failures.length
      } of ${checks} checks)\n  - ${failures.join('\n  - ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS messages (${checks} checks)\n`);
};

run().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
