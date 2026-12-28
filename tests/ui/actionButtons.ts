// The round action buttons (#703): each has the interface's tooltip rather than the browser's, opening on focus, its
//  title naming it for a screen reader, and its key, where it has one, after the title; buttons added once their icon
//  has loaded are given theirs too, and the tooltip goes when its action does.

// Must stay first: modules read `document` as they load.
import './lib/dom';
import './lib/interfaces';

import { PlayerAction } from '@civ-clone/ui-protocol/types';
import Action from '@civ-clone/ui-hud/components/Actions/Action';
import Actions from '@civ-clone/ui-hud/components/Actions';
import Portal from '@civ-clone/ui-map/components/Portal';
import EndTurn from '@civ-clone/ui-hud/components/Actions/EndTurn';
import Transport from '@civ-clone/ui-client/Transport';
import { hideTooltip } from '@civ-clone/ui-component-tooltip/Tooltip';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { s } from '@dom111/element';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}
    expected: ${JSON.stringify(expected)}
    actual:   ${JSON.stringify(actual)}`
    );
  }
};

const panel = () => document.getElementById('tooltip'),
  shown = () =>
    panel() && !panel()!.hidden
      ? panel()!.querySelector('h4')?.textContent
      : null,
  transport = {} as Transport,
  action = { _: 'EndTurn', value: null } as unknown as PlayerAction;

// An action whose button comes later, as those waiting on an icon do.
class Later extends Action {
  add(key: string | null = null): void {
    this.append(
      s(
        `<button class="btn-bare later" title="Later"${
          key ? ` aria-keyshortcuts="${key}"` : ''
        }></button>`
      )
    );
  }
}

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');

  {
    const endTurn = new EndTurn(action, transport),
      button = endTurn.element().querySelector('button')!;

    document.body.append(endTurn.element());

    expect(
      "End Turn's button is named by its label, with no title of the browser's",
      [button.getAttribute('aria-label'), button.hasAttribute('title')],
      ['End turn', false]
    );

    button.dispatchEvent(new Event('focus'));

    expect(
      'focus shows the tooltip, with the key',
      shown(),
      'End turn (Enter)'
    );
    expect(
      'a tooltip of a title alone has no rows',
      panel()!.querySelector('dl')!.children.length,
      0
    );

    endTurn.remove();

    expect("an action that's removed takes its tooltip with it", shown(), null);
  }

  {
    const later = new Later(action, transport);

    document.body.append(later.element());
    later.add();

    const button = later.element().querySelector('button')!;

    button.dispatchEvent(new Event('focus'));

    expect(
      'a button added after the action was built has its tooltip too, with no key where it has none',
      [button.getAttribute('aria-label'), shown()],
      ['Later', 'Later']
    );

    hideTooltip();
    later.element().remove();
  }

  {
    const later = new Later(action, transport);

    document.body.append(later.element());
    later.add('Plus');
    later.element().querySelector('button')!.dispatchEvent(new Event('focus'));

    expect(
      'a key named for `aria-keyshortcuts` is shown as the key',
      shown(),
      'Later (+)'
    );

    hideTooltip();
    later.element().remove();
  }

  {
    const actions = new Actions(
        document.createElement('div'),
        {} as Portal,
        transport
      ),
      endTurn = { _: 'EndTurn', value: null } as unknown as PlayerAction;

    document.body.append(actions.element());
    actions.build([endTurn]);
    actions
      .element()
      .querySelector('button')!
      .dispatchEvent(new Event('focus'));
    actions.build([]);

    expect(
      'rebuilding the actions closes the tooltip of one gone',
      shown(),
      null
    );

    actions.element().remove();
  }

  // Clicked or tapped, an orb does what it says, whatever in it was hit: the button, or the glyph's `<svg>` (#741).
  {
    const sent: unknown[] = [],
      recording = {
        send: (name: string, data: unknown) => sent.push([name, data]),
      } as unknown as Transport,
      actions = new Actions(
        document.createElement('div'),
        {} as Portal,
        recording
      ),
      endTurn = { _: 'EndTurn', value: null } as unknown as PlayerAction;

    document.body.append(actions.element());
    actions.build([endTurn]);

    const orb = actions.element().querySelector('button')!,
      glyph = orb.querySelector('svg');

    (glyph ?? orb).dispatchEvent(new Event('click', { bubbles: true }));

    expect(
      'a click on End Turn ends the turn',
      [glyph !== null, sent],
      [true, [['action', { name: 'EndTurn' }]]]
    );

    actions.element().remove();
  }

  // With an orb focused, the game still hears its own keys (#2200), but not those the orb's button uses: Tab would go
  //  back to the first orb each time, and Space is the active unit's order. The arrows move between the orbs.
  {
    const sent: unknown[] = [],
      actions = new Actions(
        document.createElement('div'),
        {} as Portal,
        {
          send: (name: string, data: unknown) => sent.push([name, data]),
        } as unknown as Transport
      ),
      endTurn = { _: 'EndTurn', value: null } as unknown as PlayerAction,
      heard: string[] = [],
      listener = (event: Event): void => {
        heard.push((event as KeyboardEvent).key);
      };

    document.body.append(actions.element());
    actions.build([endTurn]);
    document.addEventListener('keydown', listener);

    const orb = actions.element().querySelector('button')!,
      press = (keys: (string | { key: string; code: string })[]): string[] => {
        heard.length = 0;
        keys.forEach((key) =>
          orb.dispatchEvent(
            Object.assign(
              new Event('keydown', { bubbles: true, cancelable: true }),
              typeof key === 'string'
                ? { key, code: key }
                : { ...key, location: 3 }
            )
          )
        );

        return [...heard];
      },
      // Before the panel has the focus to act on, so it's the orb that keeps these back.
      unfocused = press(['Tab', 'Enter', ' ']);

    // linkedom has no focus of its own.
    Object.defineProperty(document, 'activeElement', {
      configurable: true,
      get: () => orb,
    });
    orb.focus = () => undefined;

    const focused = press([
        ...['F2', 'F8', 'c', 'Escape'],
        ...['Tab', 'Enter', ' ', 'ArrowLeft', 'ArrowRight'],
      ]),
      // With Num Lock on, then off; and an arrow as Safari on a Mac sends it, with the keypad's `location`.
      keypad = press([
        { key: '8', code: 'Numpad8' },
        { key: '9', code: 'Numpad9' },
        { key: 'ArrowUp', code: 'Numpad8' },
        { key: 'PageUp', code: 'Numpad9' },
      ]),
      arrow = press([{ key: 'ArrowUp', code: 'ArrowUp' }]);

    // On the panel itself, which takes it first in a browser: linkedom has no capturing, so an orb would stop it.
    sent.length = 0;
    actions
      .element()
      .dispatchEvent(
        Object.assign(
          new Event('keydown', { bubbles: true, cancelable: true }),
          { key: 'Enter', code: 'NumpadEnter', location: 3 }
        )
      );

    Reflect.deleteProperty(document, 'activeElement');
    document.removeEventListener('keydown', listener);

    expect(
      'the game hears its keys with an orb focused, but for those the orb uses',
      [unfocused, focused],
      [[], ['F2', 'F8', 'c', 'Escape']]
    );

    expect(
      "the keypad is all the game's with an orb focused, straight and diagonal, and no arrow is (#2221)",
      [keypad, arrow],
      [['8', '9', 'ArrowUp', 'PageUp'], []]
    );

    expect("the keypad's Enter presses the orb focused", sent, [
      ['action', { name: 'EndTurn' }],
    ]);

    // What Space opens takes the focus before the key is let go, and some browsers click that on the keyup (#2149).
    const released = (): boolean => {
      const event = Object.assign(
        new Event('keyup', { bubbles: true, cancelable: true }),
        { key: ' ' }
      );

      window.dispatchEvent(event);

      return event.defaultPrevented;
    };

    Object.defineProperty(document, 'activeElement', {
      configurable: true,
      get: () => orb,
    });

    const unpressed = released(),
      // On the panel, as its Enter above.
      pressSpace = (): boolean =>
        actions
          .element()
          .dispatchEvent(
            Object.assign(
              new Event('keydown', { bubbles: true, cancelable: true }),
              { key: ' ', code: 'Space' }
            )
          );

    pressSpace();

    Reflect.deleteProperty(document, 'activeElement');

    expect(
      "an orb pressed with Space cancels that Space's keyup, and no other (#2149)",
      [unpressed, released(), released()],
      [false, true, false]
    );

    // A keyup that never comes (the app switched away with Space down) mustn't leave a later press to be swallowed.
    const afterwards = (between: Event): boolean => {
      Object.defineProperty(document, 'activeElement', {
        configurable: true,
        get: () => orb,
      });
      pressSpace();
      Reflect.deleteProperty(document, 'activeElement');
      window.dispatchEvent(between);

      return released();
    };
    const keydown = (key: string, repeat = false): Event =>
      Object.assign(new Event('keydown', { bubbles: true, cancelable: true }), {
        key,
        repeat,
      });

    expect(
      'it stops waiting once the window loses the focus or Space is pressed again, but not as it repeats, nor for another key pressed while it’s down (#2343)',
      [
        afterwards(new Event('blur')),
        afterwards(keydown(' ')),
        afterwards(keydown(' ', true)),
        afterwards(keydown('a')),
      ],
      [false, false, true, true]
    );

    actions.element().remove();
  }

  if (failures.length) {
    process.stderr.write(
      `FAIL actionButtons\n${failures
        .map((failure) => `  ${failure}`)
        .join('\n')}\n`
    );
    process.exit(1);
  }

  console.log(`PASS actionButtons (${checks} checks)`);
};

run();
