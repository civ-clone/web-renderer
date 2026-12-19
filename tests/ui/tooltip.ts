// The tooltip (#742): opened after the delay on hover and at once on focus, closed on leaving, blur or Escape (which
//  goes no further when it closed one, and passes through when there was none), one panel for them all, what it says
//  read afresh each time, and an open one moving to the anchor that replaced its own.

// Must stay first: modules read `document` as they load.
import './lib/dom';
import './lib/interfaces';

import tooltip, {
  hideTooltip,
  showTooltipOver,
} from '@civ-clone/ui-component-tooltip/Tooltip';
import Window from '@civ-clone/ui-component-window/Window';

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

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
  // Until the tooltip's looked again after a redraw: it looks in a timer it sets then, and closes in one that sets.
  //  Each wait here is set after the timer before it has run, so it runs after the tooltip's, however late they run.
  settled = async () => {
    await wait(0);
    await wait(0);
  },
  panel = () => document.getElementById('tooltip'),
  shown = () =>
    panel() && !panel()!.hidden
      ? panel()!.querySelector('h4')?.textContent
      : null,
  escape = (target: EventTarget) => {
    const event = new Event('keydown', { bubbles: true, cancelable: true });

    Object.assign(event, { key: 'Escape' });
    target.dispatchEvent(event);

    return event;
  },
  anchor = (tag = 'div', title = 'The browser’s own') => {
    const element = document.createElement(tag);

    element.title = title;
    document.body.append(element);

    return element;
  };

const run = async () => {
  {
    let reads = 0;

    const element = anchor();

    tooltip(
      element,
      () => {
        reads++;

        return {
          title: 'Treasury',
          rows: [['Income', `${reads}`]],
          total: ['Net', '-3 / turn'],
        };
      },
      { delay: 30 }
    );

    expect(
      'its own title goes, and a div is made focusable',
      [element.getAttribute('title'), element.getAttribute('tabindex')],
      [null, '0']
    );

    element.dispatchEvent(new Event('mouseenter'));

    expect('not before the delay', shown(), null);

    await wait(60);

    expect('after it, the panel', shown(), 'Treasury');
    expect(
      'its rows and total, the total marked',
      [
        Array.from(panel()!.querySelectorAll('dt, dd')).map(
          (item) => item.textContent
        ),
        panel()!.querySelectorAll('.total').length,
        panel()!.getAttribute('role'),
        element.getAttribute('aria-describedby'),
      ],
      [['Income', '1', 'Net', '-3 / turn'], 2, 'tooltip', 'tooltip']
    );

    element.dispatchEvent(new Event('mouseleave'));

    expect(
      'leaving closes it',
      [shown(), element.getAttribute('aria-describedby')],
      [null, null]
    );

    element.dispatchEvent(new Event('mouseenter'));
    element.dispatchEvent(new Event('mouseleave'));
    await wait(60);

    expect('leaving before the delay never opens it', shown(), null);

    element.dispatchEvent(new Event('focus'));

    expect(
      'focus opens it at once, read afresh',
      [shown(), panel()!.querySelector('dd')?.textContent],
      ['Treasury', '2']
    );

    // Whether it goes further is checked in the browser: the test DOM doesn't run capturing listeners first.
    const closing = escape(element);

    expect(
      'Escape closes it, and stops there',
      [shown(), closing.defaultPrevented, closing.cancelBubble],
      [null, true, true]
    );

    const passing = escape(element);

    expect(
      'with none open, Escape passes through',
      [passing.defaultPrevented, passing.cancelBubble],
      [false, false]
    );

    element.dispatchEvent(new Event('focus'));
    element.dispatchEvent(new Event('blur'));

    expect('blur closes it', shown(), null);
    expect(
      'a button keeps its own place in the tab order',
      (() => {
        const button = anchor('button');

        tooltip(button, () => ({ title: 'x', rows: [] }));

        return button.hasAttribute('tabindex');
      })(),
      false
    );
  }

  {
    const first = anchor(),
      second = anchor();

    tooltip(first, () => ({ title: 'First', rows: [] }));
    tooltip(second, () => ({ title: 'Second', rows: [] }));

    first.dispatchEvent(new Event('focus'));
    second.dispatchEvent(new Event('focus'));

    expect(
      'one panel for every tooltip, last in the document',
      [
        document.querySelectorAll('.tooltip').length,
        shown(),
        first.hasAttribute('aria-describedby'),
        document.body.lastElementChild === panel(),
      ],
      [1, 'Second', false, true]
    );

    hideTooltip();
  }

  // The top bar is rebuilt on every update: an open tooltip moves to the item that replaced its own, saying what it
  //  says now.
  {
    const before = anchor();

    tooltip(before, () => ({ title: 'Gold 120', rows: [] }), {
      key: 'treasury',
    });
    before.dispatchEvent(new Event('focus'));
    before.remove();

    const after = anchor();

    tooltip(after, () => ({ title: 'Gold 95', rows: [] }), { key: 'treasury' });
    await wait(0);

    expect(
      'a rebuilt anchor takes over the open tooltip',
      [shown(), after.getAttribute('aria-describedby')],
      ['Gold 95', 'tooltip']
    );

    hideTooltip();

    const other = anchor();

    other.remove();
    tooltip(anchor(), () => ({ title: 'Research', rows: [] }), {
      key: 'research',
    });
    await wait(0);

    expect('but not one about something else', shown(), null);
  }

  // The city screen draws its new content before swapping it in: the anchor the tooltip's open over is still there as
  //  the new one is made, and goes without a `mouseleave` or `blur` once it's swapped.
  {
    const section = anchor(),
      before = document.createElement('button');

    section.append(before);
    tooltip(before, () => ({ title: 'Alms Bowls', rows: [] }), {
      key: 'belief:Alms',
    });
    before.dispatchEvent(new Event('focus'));

    const drawn = document.createElement('div'),
      after = document.createElement('button'),
      other = document.createElement('button');
    let focused = false;

    // linkedom keeps no focus: what's asked is that it's given to the new anchor.
    after.focus = () => {
      focused = true;
    };
    drawn.append(other, after);
    tooltip(other, () => ({ title: 'Field Blessings', rows: [] }), {
      key: 'belief:Field',
    });
    tooltip(after, () => ({ title: 'Alms Bowls, redrawn', rows: [] }), {
      key: 'belief:Alms',
    });
    section.replaceChildren(drawn);
    await settled();

    expect(
      'drawn before the old one goes, a rebuilt anchor takes over the open tooltip, and the focus with it',
      [shown(), after.getAttribute('aria-describedby'), focused],
      ['Alms Bowls, redrawn', 'tooltip', true]
    );

    hideTooltip();

    // The same, opened by the pointer: it moves to the new anchor, and stays there while the pointer is over that,
    //  which the browser is asked 50ms on.
    const hovered = document.createElement('button');

    section.replaceChildren(hovered);
    tooltip(hovered, () => ({ title: 'Devotion', rows: [] }), {
      key: 'belief:Devotion',
      delay: 0,
    });
    hovered.dispatchEvent(new Event('mouseenter'));
    await settled();

    const redrawn = document.createElement('button');

    // The test DOM knows no pointer: this one's under it.
    redrawn.matches = (selector: string) =>
      selector === ':hover' ||
      Element.prototype.matches.call(redrawn, selector);
    tooltip(redrawn, () => ({ title: 'Devotion, redrawn', rows: [] }), {
      key: 'belief:Devotion',
    });
    section.replaceChildren(redrawn);
    await settled();

    const movedOver = [shown(), redrawn.getAttribute('aria-describedby')];

    await wait(80);

    expect(
      'opened by the pointer, a rebuilt anchor drawn before the old one goes takes it over too, and keeps it while pointed at',
      [movedOver, shown()],
      [['Devotion, redrawn', 'tooltip'], 'Devotion, redrawn']
    );

    // And drawn again where the pointer isn't (the test DOM's own answer): it moves, and closes once that's found.
    const elsewhere = document.createElement('button');

    tooltip(elsewhere, () => ({ title: 'Devotion, moved', rows: [] }), {
      key: 'belief:Devotion',
    });
    section.replaceChildren(elsewhere);
    await settled();

    const movedAway = shown();

    await wait(80);

    expect(
      'and one drawn where the pointer isn’t takes it over, then closes it',
      [movedAway, shown()],
      ['Devotion, moved', null]
    );

    hideTooltip();

    const gone = document.createElement('button');

    section.replaceChildren(gone);
    tooltip(gone, () => ({ title: 'Shrine', rows: [] }), { key: 'shrine' });
    gone.dispatchEvent(new Event('focus'));

    const replacement = document.createElement('div');

    tooltip(replacement, () => ({ title: 'Temple', rows: [] }), {
      key: 'temple',
    });
    section.replaceChildren(replacement);
    await settled();

    expect(
      'and one whose anchor goes after the redraw, with nothing in its place, closes',
      shown(),
      null
    );
  }

  // A window updated with nothing in the place of the anchor its tooltip is open over, and so no `tooltip()` call to
  //  look again: it closes. And one closed takes its tooltip with it.
  {
    const body = document.createElement('div'),
      button = document.createElement('button');

    body.append(button);

    const window = new Window('Religion', body);

    tooltip(button, () => ({ title: 'Shrine Keepers', rows: [] }));
    button.dispatchEvent(new Event('focus'));

    const opened = shown();

    window.update(document.createElement('div'));
    await settled();

    expect(
      'a window updated without the anchor its tooltip is open over closes it',
      [opened, shown()],
      ['Shrine Keepers', null]
    );

    const kept = document.createElement('button');

    window.update(kept);
    tooltip(kept, () => ({ title: 'Fervour', rows: [] }));
    kept.dispatchEvent(new Event('focus'));
    window.update(kept);
    await settled();

    expect(
      'but one updated with the anchor still in it keeps it',
      shown(),
      'Fervour'
    );

    window.close();

    expect('and closing the window closes it', shown(), null);
  }

  // The review of #759: nothing left open over an anchor that's gone, and Escape elsewhere left to do its own thing.
  {
    const element = anchor();

    tooltip(element, () => ({ title: 'Late', rows: [] }), { delay: 20 });
    element.dispatchEvent(new Event('mouseenter'));
    element.remove();
    await wait(40);

    expect(
      'a pointer delay that ends after the anchor went opens nothing',
      shown(),
      null
    );
  }

  {
    const research = anchor();

    tooltip(research, () => ({ title: 'Steam Engine', rows: [] }), {
      key: 'research',
    });
    research.dispatchEvent(new Event('focus'));
    research.remove();

    // The top bar rebuilt with research done: only the treasury comes back.
    tooltip(anchor(), () => ({ title: 'Treasury', rows: [] }), {
      key: 'treasury',
    });
    await wait(10);

    expect(
      "one open over an anchor that's gone, with nothing in its place, closes",
      shown(),
      null
    );
  }

  {
    const element = anchor(),
      elsewhere = anchor('button');

    tooltip(element, () => ({ title: 'Treasury', rows: [] }));
    element.dispatchEvent(new Event('focus'));

    const pressed = escape(elsewhere);

    expect(
      'Escape pressed elsewhere closes it and goes on to do its own thing',
      [shown(), pressed.defaultPrevented, pressed.cancelBubble],
      [null, false, false]
    );
  }

  {
    const before = anchor();

    tooltip(before, () => ({ title: 'Gold 120', rows: [] }), {
      key: 'treasury',
    });
    before.dispatchEvent(new Event('focus'));
    before.remove();

    const after = anchor();
    let focused = false;

    after.addEventListener('focus', () => (focused = true));
    tooltip(after, () => ({ title: 'Gold 95', rows: [] }), { key: 'treasury' });
    await wait(10);

    expect(
      'opened by focus, it takes the focus with it to the new anchor',
      [shown(), focused],
      ['Gold 95', true]
    );

    hideTooltip();
  }

  {
    // Two in one, and kept in the window where it fits neither under nor over what it's about.
    const prototype = HTMLElement.prototype,
      was = Object.getOwnPropertyDescriptor(prototype, 'offsetHeight'),
      wasHeight = window.innerHeight,
      about = anchor();

    Object.defineProperty(prototype, 'offsetHeight', {
      get: () => 300,
      configurable: true,
    });
    Object.defineProperty(window, 'innerHeight', {
      value: 400,
      configurable: true,
      writable: true,
    });

    const topsAt = (top: number): string => {
      showTooltipOver(
        about,
        () => ({ left: 0, top, bottom: top + 20 }),
        () => ({
          title: 'Babylon',
          rows: [['Bank', '20 / 120']],
          under: { title: 'Hills', rows: [['Movement cost', '2']] },
        })
      );

      return panel()!.style.top;
    };

    expect(
      'under what it’s about, or over it, or where it fits neither way as low as the window has room for',
      [topsAt(50), topsAt(350), topsAt(200)],
      ['74px', '46px', '96px']
    );
    expect(
      'what it has under it follows, with a title and rows of its own',
      [...panel()!.children].map((part) => [part.tagName, part.textContent]),
      [
        ['H4', 'Babylon'],
        ['DL', 'Bank20 / 120'],
        ['H4', 'Hills'],
        ['DL', 'Movement cost2'],
      ]
    );

    hideTooltip();

    if (was) {
      Object.defineProperty(prototype, 'offsetHeight', was);
    } else {
      delete (prototype as any).offsetHeight;
    }

    Object.assign(window, { innerHeight: wasHeight });
  }

  {
    // On a touch screen (#812).
    const was = window.matchMedia;

    window.matchMedia = ((query: string) => ({
      matches: query === '(hover: none)',
    })) as typeof window.matchMedia;

    const action = anchor('button'),
      figure = anchor();

    document.body.append(action, figure);
    tooltip(action, () => ({ title: 'Next Turn', rows: [] }), { delay: 5 });
    tooltip(figure, () => ({ title: 'Gold 90', rows: [] }), { delay: 5 });

    action.dispatchEvent(new Event('mouseenter'));
    await wait(15);
    expect('a tap on a button opens no tooltip', shown(), null);

    figure.dispatchEvent(new Event('mouseenter'));
    await wait(15);
    expect('a tap on anything else still does', shown(), 'Gold 90');

    hideTooltip();
    action.remove();
    figure.remove();
    window.matchMedia = was;
  }

  if (failures.length) {
    process.stderr.write(
      `FAIL tooltip\n${failures.map((failure) => `  ${failure}`).join('\n')}\n`
    );
    process.exit(1);
  }

  console.log(`PASS tooltip (${checks} checks)`);
};

run();
