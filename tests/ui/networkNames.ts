// The name everybody gives in a game with other people (#162), as the page asks for it: whoever joins is asked before
//  anything is connected, the host before there is a link to send, and neither goes on without one. What was given
//  the last time in this browser is offered first.
// Must stay first: `Window.ts` reads `document.body` as it loads.
import { document } from './lib/dom';
import './lib/interfaces';
import './lib/classicInterface';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import HostWindow from '@civ-clone/ui-network/components/HostWindow';
import { HostedGuests } from '@civ-clone/ui-network/hostGames';
import NameWindow from '@civ-clone/ui-network/components/NameWindow';
import { cleanPlayerName } from '@civ-clone/ui-protocol/lib/playerName';
import { provideNewGame } from '@civ-clone/ui-client/lib/mainMenu';

const failures: string[] = [];
let checks = 0,
  finished = false;

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL networkNames: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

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

// What this browser keeps.
const kept = new Map<string, string>();

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string): string | null => kept.get(key) ?? null,
    setItem: (key: string, value: string): void => void kept.set(key, value),
  },
});

// And what this tab does.
const tab = new Map<string, string>();

Object.defineProperty(globalThis, 'sessionStorage', {
  configurable: true,
  value: {
    getItem: (key: string): string | null => tab.get(key) ?? null,
    setItem: (key: string, value: string): void => void tab.set(key, value),
  },
});

// What linkedom leaves out, which the windows use: nothing here depends on what they do.
Object.assign(globalThis, {
  MutationObserver: class {
    observe(): void {}
    disconnect(): void {}
  },
});

const settle = (): Promise<void> =>
    new Promise((resolve) => setImmediate(resolve)),
  click = (element: Element): void =>
    void element.dispatchEvent(new Event('click', { bubbles: true })),
  press = (element: Element, key: string): void =>
    void element.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true })
    ),
  type = (input: HTMLInputElement, value: string): void => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  },
  shown = (classes: string): HTMLElement | null =>
    ([...document.querySelectorAll(`.${classes}`)].find(
      (element) => element.isConnected
    ) as HTMLElement | undefined) ?? null;

(async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');

  // What linkedom's inputs leave out.
  const input = document.createElement('input');

  if (typeof (input as { select?: unknown }).select !== 'function') {
    Object.getPrototypeOf(input).select = (): void => {};
  }

  // Joining.
  let given: string | null = null;

  void NameWindow.ask().then((name) => (given = name));

  let asking = shown('networkNameWindow')!,
    name = asking.querySelector('input') as HTMLInputElement,
    join = asking.querySelector('.network-name button') as HTMLButtonElement;

  expect(
    'whoever joins is asked their name, with none to offer at first',
    name.value,
    ''
  );
  expect('and can’t join without one', join.disabled, true);

  press(name, 'Enter');
  press(name, 'Escape');
  click(join);
  type(name, '   ');
  press(name, 'Enter');
  await settle();

  expect(
    'by Enter, Escape or the button, or with only space typed',
    [given, shown('networkNameWindow') !== null],
    [null, true]
  );

  type(name, '  Zed\u202E  ');

  expect('with a name, they can', join.disabled, false);

  click(join);
  await settle();

  expect('and join as it, cleaned', given, 'Zed');
  expect('the window going', shown('networkNameWindow'), null);
  expect('the name is kept for next time', kept.get('civ.playerName'), 'Zed');

  // The page loaded again in the same tab: straight back, as who it was.
  given = null;
  void NameWindow.ask().then((name) => (given = name));
  await settle();

  expect(
    'a tab that has given a name isn’t asked again',
    [given, shown('networkNameWindow')],
    ['Zed', null]
  );

  // Another tab, or another day.
  tab.clear();
  given = null;
  void NameWindow.ask().then((name) => (given = name));

  asking = shown('networkNameWindow')!;
  name = asking.querySelector('input') as HTMLInputElement;

  expect('and offered first then', name.value, 'Zed');

  press(name, 'Enter');
  await settle();

  expect('so that Enter alone joins', given, 'Zed');

  // Somebody in the game has that name.
  given = null;
  void NameWindow.askAnother('<b>Zed</b>').then((name) => (given = name));

  asking = shown('networkNameWindow')!;
  name = asking.querySelector('input') as HTMLInputElement;

  expect(
    'whoever has a name somebody there has is told so, as text, and asked for another',
    [
      asking.querySelector('.network-name p')?.textContent,
      asking.querySelector('.network-name b'),
      name.value,
    ],
    [
      'Somebody in this game is already called <b>Zed</b>. What else are you called?',
      null,
      '<b>Zed</b>',
    ]
  );

  type(name, 'Zed 2');
  press(name, 'Enter');
  await settle();

  expect(
    'which is this tab’s, and not what is offered next time',
    [given, tab.get('civ.playerName'), kept.get('civ.playerName')],
    ['Zed 2', 'Zed 2', 'Zed']
  );

  // Hosting.
  kept.clear();

  let own = '',
    asked = 0,
    guests: ReturnType<HostedGuests['guests']> = [];

  const said: string[] = [],
    listeners: (() => void)[] = [],
    hosted: HostedGuests = {
      link: 'https://example.test/#the-link',
      guests: () => guests,
      name: () => own,
      nameTaken: () => guests.some(({ name }) => name === own),
      setName: (name) => void (own = cleanPlayerName(name)),
      onChange: (listener) => {
        listeners.push(listener);

        return (): void => {};
      },
      reachable: () => true,
      settingUp: () => void said.push('setup'),
      waiting: () => void said.push('waiting'),
      close: () => {},
    },
    parts = () => {
      const element = shown('networkHostWindow')!,
        inputs = [...element.querySelectorAll('input')] as HTMLInputElement[];

      return {
        element,
        name: inputs.find((input) => !input.readOnly)!,
        link: inputs.find((input) => input.readOnly)!,
        start: [...element.querySelectorAll('.network-host button')].at(
          -1
        ) as HTMLButtonElement,
        who: () =>
          [...element.querySelectorAll('.network-host li')].map((item) => [
            item.textContent,
            item.children.length,
          ]),
      };
    };

  provideNewGame(() => void asked++);

  HostWindow.show(hosted);

  let host = parts();

  expect(
    'the host is asked their name before there is a link to send or a game to start',
    [
      host.name.value,
      (host.link.closest('p') as HTMLElement).hidden,
      host.start.disabled,
    ],
    ['', true, true]
  );

  press(host.name, 'Enter');
  click(host.start);
  await settle();

  expect(
    'and starts nothing without one, by Enter or the button',
    [asked, shown('networkHostWindow') !== null],
    [0, true]
  );

  type(host.name, ' Hattie ');

  expect(
    'with a name, the link is there to send and the game to start',
    [own, (host.link.closest('p') as HTMLElement).hidden, host.start.disabled],
    ['Hattie', false, false]
  );
  expect(
    'kept for next time once it is typed, and not letter by letter',
    kept.get('civ.playerName'),
    undefined
  );

  host.name.dispatchEvent(new Event('change', { bubbles: true }));

  expect(
    'and the name is kept for next time',
    kept.get('civ.playerName'),
    'Hattie'
  );

  type(host.name, '');

  expect(
    'taken away again, so is the link',
    [own, (host.link.closest('p') as HTMLElement).hidden, host.start.disabled],
    ['', true, true]
  );

  type(host.name, 'Hattie');

  // Who has joined, by the names they typed: theirs to choose, so only ever text.
  guests = [
    { id: 'a', state: 'connected', name: '<i>Gus</i>' },
    { id: 'b', state: 'connected', name: '' },
  ];
  listeners.forEach((listener) => listener());

  expect(
    'whoever has joined is listed by name, or by number without one',
    host.who(),
    [
      ['<i>Gus</i> (player 1)', 0],
      ['Player 2', 0],
    ]
  );

  guests[1].name = 'Hattie';
  listeners.forEach((listener) => listener());
  press(host.name, 'Enter');
  await settle();

  expect(
    'nothing starts while a guest has the host’s name, which is said',
    [
      asked,
      host.start.disabled,
      (host.link.closest('p') as HTMLElement).hidden,
      host.element.querySelector('#network-host-name-needed')?.textContent,
    ],
    [
      0,
      true,
      false,
      'Somebody who has joined is called that too. Type another name to start.',
    ]
  );

  guests[1].name = 'Hal';
  listeners.forEach((listener) => listener());
  press(host.name, 'Enter');
  await settle();

  expect(
    'Enter in the name starts the game, once there is one',
    [asked, said.includes('setup'), shown('networkHostWindow')],
    [1, true, null]
  );

  // Opened again, in this visit or another.
  HostWindow.show(hosted);
  host = parts();

  expect(
    'the name given is there the next time',
    [host.name.value, (host.link.closest('p') as HTMLElement).hidden],
    ['Hattie', false]
  );

  host.element.querySelector<HTMLElement>('.close')?.click?.();
  own = '';
  press(host.element, 'Escape');
  await settle();

  HostWindow.show(hosted);
  host = parts();

  expect(
    'and in another visit, the one this browser kept',
    [host.name.value, own],
    ['Hattie', 'Hattie']
  );

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL networkNames (${failures.length} of ${checks}):\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS networkNames (${checks} checks)\n`);
  process.exit(0);
})();
