// The game stops to be passed on (#2128, `game/lib/passOn`): the file is offered until the player says they have it,
//  or the next player takes their turn at the same page (#161), behind a cover, with the file kept before the game
//  that is open is taken down for it.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import './lib/dom';
import './lib/interfaces';

import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import offerPassOn, { askPlayFor } from '../../packages/game/lib/passOn';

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
    process.stderr.write(`FAIL passOn: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

// What a tab keeps, which Node has none of.
const kept = new Map<string, string>();

Object.defineProperty(globalThis, 'sessionStorage', {
  configurable: true,
  value: {
    getItem: (key: string): string | null => kept.get(key) ?? null,
    setItem: (key: string, value: string): void => void kept.set(key, value),
  },
});

const settle = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  },
  open = (): HTMLElement[] =>
    Array.from(
      document.querySelectorAll<HTMLElement>(
        'dialog.window:not(.ui-window-ghost)'
      )
    ),
  top = (): HTMLElement | undefined => open().pop(),
  buttons = (): string[] =>
    Array.from(top()?.querySelectorAll<HTMLElement>('button') ?? [])
      .map(({ textContent }) => textContent?.trim() ?? '')
      .filter((label) => label !== ''),
  press = async (label: string): Promise<void> => {
    Array.from(top()!.querySelectorAll<HTMLElement>('button'))
      .find(({ textContent }) => textContent?.trim() === label)!
      .click();

    await settle();
  },
  covered = (): boolean => top()?.classList.contains('hand-over') === true,
  escape = async (): Promise<void> => {
    top()!.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: 'Escape',
      })
    );

    await settle();
  };

(async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');

  applyInterface('classic', null);

  const did: string[] = [],
    fails = new Set<string>(),
    step =
      <Result>(name: string, result: Result) =>
      async (): Promise<Result> => {
        did.push(name);

        if (fails.has(name)) {
          throw new Error(`no ${name}`);
        }

        return result;
      },
    uses = (kept: boolean = true) => ({
      download: step('download', undefined),
      keep: step('keep', kept),
      open: step('open', undefined),
      toMenu: (): void => void did.push('toMenu'),
      playFor: (absent: string): void => void did.push(`playFor ${absent}`),
      notWritten: (error: unknown): void =>
        void did.push(`said: ${(error as Error).message}`),
    }),
    to = { name: 'Bob', civilization: null },
    closeAll = (): void => open().forEach((window) => window.remove());

  offerPassOn(to, uses());

  expect(
    'the game is offered as a file, or to whoever is here; not yet as had',
    [buttons(), covered()],
    [['Download the game', 'They’re here'], false]
  );

  await escape();

  expect('and can’t be put aside', open().length, 1);

  await press('Download the game');

  expect(
    'downloaded, the player can say they have it',
    [did.splice(0), buttons()],
    [['download'], ['Download it again', 'I have the file', 'They’re here']]
  );

  await press('I have the file');

  expect(
    'which leaves the game',
    [did.splice(0), open().length],
    [['toMenu'], 0]
  );

  // A download that can't be made is said, and nothing is had.
  fails.add('download');
  offerPassOn(to, uses());
  await press('Download the game');

  expect(
    'a download that fails is said, and the file is still to be had',
    [did.splice(0), buttons()],
    [
      ['download', 'said: no download'],
      ['Download the game', 'They’re here'],
    ]
  );

  fails.clear();

  // They're here: covered while they change places, and nothing is opened yet.
  await press('They’re here');

  expect(
    'whoever is next is asked to say they are there, over a cover, with nothing opened',
    [did.splice(0), buttons(), covered(), /Bob/.test(top()!.textContent ?? '')],
    [[], ['Start my turn', 'Back'], true, true]
  );

  await escape();

  expect(
    'a stray Escape leaves the cover where it is',
    [covered(), buttons()],
    [true, ['Start my turn', 'Back']]
  );

  await press('Back');

  expect(
    'Back is the offer again',
    [covered(), buttons()],
    [false, ['Download the game', 'They’re here']]
  );

  await press('They’re here');
  await press('Start my turn');

  expect(
    'started, the file is kept in the browser before it is opened, behind a cover that has no answers',
    [did.splice(0), covered(), buttons(), top()!.querySelector('button')],
    [['keep', 'open'], true, [], null]
  );

  closeAll();

  // The browser won't keep it: handed to the player instead, before it is opened.
  offerPassOn(to, uses(false));
  await press('They’re here');
  await press('Start my turn');

  expect(
    'a file the browser won’t keep is downloaded before it is opened',
    did.splice(0),
    ['keep', 'download', 'open']
  );

  closeAll();

  // Neither: nothing is opened, as the game would be gone with nothing holding the turn.
  fails.add('download');
  offerPassOn(to, uses(false));
  await press('They’re here');
  await press('Start my turn');

  expect(
    'a file that can be neither kept nor downloaded is not opened: it is said, and they are asked again, still covered',
    [did.splice(0), covered(), buttons()],
    [['keep', 'download', 'said: no download'], true, ['Start my turn', 'Back']]
  );

  closeAll();
  fails.clear();

  // Already downloaded: not kept again.
  offerPassOn(to, uses());
  await press('Download the game');
  await press('They’re here');
  await press('Start my turn');

  expect(
    'a file already downloaded is kept too before it is opened, as a download can’t say it was kept',
    did.splice(0),
    ['download', 'keep', 'open']
  );

  closeAll();

  // It can't be opened, which whatever couldn't has said: asked again, and not said twice.
  fails.add('open');
  offerPassOn(to, uses());
  await press('They’re here');
  await press('Start my turn');

  expect(
    'a game that isn’t opened leaves them asked again, still covered, with one cover and nothing said twice',
    [did.splice(0), covered(), buttons(), open().length],
    [['keep', 'open'], true, ['Start my turn', 'Back'], 1]
  );

  await press('Back');

  expect(
    'and Back then offers a file that was kept, and not downloaded, as still to be had',
    buttons(),
    ['Download the game', 'They’re here']
  );

  closeAll();
  fails.clear();

  // Two who share the page: asked once, and then each of their turns is the next to start.
  const between = (from: string, next: string, game = 'one') => ({
    name: next,
    civilization: null,
    between: { game, from, to: next },
  });

  offerPassOn(between('Ann', 'Bob'), uses());

  expect(
    'the first time, whoever is next may be anywhere',
    [covered(), buttons()],
    [false, ['Download the game', 'They’re here']]
  );

  await press('They’re here');
  await press('Start my turn');
  closeAll();
  did.splice(0);

  for (const [from, next] of [
    ['Bob', 'Ann'],
    ['Ann', 'Bob'],
  ]) {
    offerPassOn(between(from, next), uses());

    expect(
      `then ${next}’s turn is theirs to start, still covered`,
      [covered(), buttons(), top()!.textContent!.includes(`${next}’s turn`)],
      [true, ['Start my turn', 'Back'], true]
    );

    await press('Start my turn');

    expect('and opened as it was', did.splice(0), ['keep', 'open']);

    closeAll();
  }

  offerPassOn(between('Bob', 'Ann'), uses());
  await press('Back');

  expect(
    'Back is how to pass it on as a file after all',
    [covered(), buttons()],
    [false, ['Download the game', 'They’re here']]
  );

  closeAll();

  // As when somebody else has agreed that the computer should play for them, which offers it afresh.
  offerPassOn(between('Bob', 'Ann'), uses());

  expect(
    'and who was gone back from isn’t taken to be there the next time',
    covered(),
    false
  );

  await press('They’re here');
  await press('Start my turn');
  closeAll();
  did.splice(0);
  offerPassOn(between('Bob', 'Ann'), uses());

  expect('until they take a turn there again', covered(), true);

  closeAll();

  // Ending a turn with Enter, and pressing it once more, in either interface.
  for (const look of ['classic', 'modern']) {
    applyInterface(look, null);
    offerPassOn(between('Ann', 'Bob'), uses());
    top()!.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        key: 'Enter',
      })
    );
    await settle();

    expect(
      `Enter doesn’t start the next player’s turn (${look})`,
      [did.splice(0), covered(), buttons()],
      [[], true, ['Start my turn', 'Back']]
    );

    closeAll();
  }

  applyInterface('classic', null);

  for (const [whom, to] of [
    ['a third, who hasn’t been here,', between('Bob', 'Cat')],
    ['the same players in another game', between('Ann', 'Bob', 'two')],
    [
      'one whose own page has lost its connection',
      { ...between('Ann', 'Bob'), gone: true },
    ],
  ] as [string, Parameters<typeof offerPassOn>[0]][]) {
    offerPassOn(to, uses());
    expect(`${whom} is offered the file`, covered(), false);
    closeAll();
  }

  // It couldn't be opened, but they are here: they said so.
  fails.add('open');
  offerPassOn(between('Ann', 'Bob', 'three'), uses());
  await press('They’re here');
  await press('Start my turn');
  closeAll();
  fails.clear();
  did.splice(0);
  offerPassOn(between('Ann', 'Bob', 'three'), uses());
  expect('one whose turn couldn’t be opened is still here', covered(), true);
  closeAll();

  // A save may say its game's id is anything.
  for (const game of ['constructor', '__proto__']) {
    offerPassOn(between('Ann', 'Bob', game), uses());

    const first = covered();

    await press('They’re here');
    await press('Start my turn');
    closeAll();
    did.splice(0);
    offerPassOn(between('Bob', 'Ann', game), uses());
    expect(
      `a game whose id is ${game} is as any other`,
      [first, covered()],
      [false, true]
    );
    closeAll();
  }

  // Somebody whose connection has gone (#2128): said.
  offerPassOn({ ...to, gone: true }, uses());

  expect(
    'of somebody whose connection has gone it says so',
    [/connection has gone/.test(top()!.textContent ?? ''), buttons()],
    [true, ['Download the game', 'They’re here']]
  );

  closeAll();

  // The computer can play for them: this player's alone to say with two people in the game.
  offerPassOn(
    { ...to, votes: { agreed: 0, needed: 1, for: 'Player-2', mine: false } },
    uses()
  );

  expect(
    'with two people in the game, the computer is offered, and nothing is said of anybody agreeing',
    [buttons(), /agree/.test(top()!.textContent ?? '')],
    [
      ['Download the game', 'They’re here', 'Let the computer play for them'],
      false,
    ]
  );

  await press('Let the computer play for them');

  expect(
    'and asked for',
    [did.splice(0), open().length],
    [['playFor Player-2'], 0]
  );

  // With more, it is asked of the others, and how they stand is said.
  offerPassOn(
    { ...to, votes: { agreed: 0, needed: 2, for: 'Player-2', mine: false } },
    uses()
  );

  expect(
    'with more, it is to ask for, and how many it takes is said',
    [
      buttons(),
      /once 2 of the other players agree/.test(top()!.textContent ?? ''),
    ],
    [
      [
        'Download the game',
        'They’re here',
        'Ask for the computer to play for them',
      ],
      true,
    ]
  );

  await press('Ask for the computer to play for them');

  expect('and asked for', did.splice(0), ['playFor Player-2']);

  offerPassOn(
    { ...to, votes: { agreed: 1, needed: 2, for: 'Player-2', mine: true } },
    uses()
  );

  expect(
    'having asked, a player isn’t offered it again, and is told how it stands',
    [
      buttons(),
      /Agreed so far: 1 of the 2 it takes/.test(top()!.textContent ?? ''),
    ],
    [['Download the game', 'They’re here'], true]
  );

  closeAll();
  offerPassOn(
    { ...to, votes: { agreed: 1, needed: 2, for: 'Player-2', mine: false } },
    uses()
  );

  expect(
    'another of them, shown the game after that, is offered to agree',
    buttons(),
    [
      'Download the game',
      'They’re here',
      'Agree that the computer plays for them',
    ]
  );

  closeAll();

  // How the others stand changes with nothing new said, one of them going: the same offer, with the same file.
  const counted = offerPassOn(
    { ...to, votes: { agreed: 0, needed: 2, for: 'Player-2', mine: false } },
    uses()
  );

  await press('Download the game');
  did.splice(0);
  counted.counted({ agreed: 0, needed: 1, for: 'Player-2', mine: false });

  expect(
    'a count that changes is said in the same offer, with the file still had and nothing made again',
    [buttons(), open().length, did.splice(0)],
    [
      [
        'Download it again',
        'I have the file',
        'They’re here',
        'Let the computer play for them',
      ],
      1,
      [],
    ]
  );

  // While the next player is changing places, nothing of the offer is shown; back at it, it is as last counted.
  await press('They’re here');
  counted.counted({ agreed: 1, needed: 2, for: 'Player-2', mine: false });

  expect(
    'not shown over the next player taking their place',
    [buttons(), open().length],
    [['Start my turn', 'Back'], 1]
  );

  await press('Back');

  expect('and as last counted when they go back to it', buttons(), [
    'Download it again',
    'I have the file',
    'They’re here',
    'Agree that the computer plays for them',
  ]);

  counted.close();
  counted.counted({ agreed: 0, needed: 1, for: 'Player-2', mine: false });

  expect('nor once it is over', open().length, 0);

  // Nor once an answer has been pressed: what was asked for brings the next offer, with the file that has it in.
  const answered = offerPassOn(
    { ...to, votes: { agreed: 0, needed: 2, for: 'Player-2', mine: false } },
    uses()
  );

  await press('Ask for the computer to play for them');
  did.splice(0);
  answered.counted({ agreed: 1, needed: 1, for: 'Player-2', mine: true });

  expect(
    'an offer that has been answered isn’t shown again for a count',
    open().length,
    0
  );

  answered.close();

  // Asked of a player at a page of their own.
  const question = askPlayFor(
    { for: 'Player-2', name: 'Bob', civilization: null, agreed: 1, needed: 2 },
    (): void => void did.push('agreed')
  );

  expect(
    'a player at a page of their own is asked, of whom, and how it stands',
    [
      /waiting for Bob/.test(top()!.textContent ?? ''),
      /1 of the 2/.test(top()!.textContent ?? ''),
      buttons(),
    ],
    [true, true, ['Agree', 'Not now']]
  );

  await press('Not now');

  expect('who can leave it', [did.splice(0), open().length], [[], 0]);

  // Nobody has asked yet, of somebody whose connection has gone: theirs to ask for.
  askPlayFor(
    { for: 'Player-2', name: 'Bob', civilization: null, agreed: 0, needed: 2 },
    (): void => void did.push('asked')
  );

  expect(
    'with nobody having asked, a player at a page of their own can ask for it, and is told what it takes',
    [
      /once 2 of the other players agree/.test(top()!.textContent ?? ''),
      /has asked/.test(top()!.textContent ?? ''),
      buttons(),
    ],
    [true, false, ['Ask for the computer to play', 'Not now']]
  );

  await press('Ask for the computer to play');

  expect('and does', [did.splice(0), open().length], [['asked'], 0]);

  askPlayFor(
    { for: 'Player-2', name: 'Bob', civilization: null, agreed: 0, needed: 1 },
    (): void => void did.push('decided')
  );

  expect(
    'where theirs is the only say, it is theirs to decide, and nothing is said of asking',
    [
      /agree|ask/i.test(top()!.textContent ?? ''),
      /the computer can play for them until they are back\./.test(
        top()!.textContent ?? ''
      ),
      buttons(),
    ],
    [false, true, ['Let the computer play for them', 'Not now']]
  );

  await press('Let the computer play for them');

  expect('and does', [did.splice(0), open().length], [['decided'], 0]);

  askPlayFor(
    { for: 'Player-2', name: null, civilization: null, agreed: 1, needed: 3 },
    (): void => void did.push('agreed')
  );
  await press('Agree');

  expect('or agree', [did.splice(0), open().length], [['agreed'], 0]);

  askPlayFor(
    { for: 'Player-2', name: 'Bob', civilization: null, agreed: 2, needed: 3 },
    () => {}
  );
  question.close();
  top()?.remove();

  // They are back: whatever is open goes, and nothing under way brings it back.
  let downloaded: () => void = (): void => {};
  const slow = offerPassOn(
    { ...to, gone: true },
    {
      ...uses(),
      download: (): Promise<void> =>
        new Promise((resolve) => {
          downloaded = resolve;
        }),
    }
  );

  await press('Download the game');
  slow.close();
  downloaded();
  await settle();

  expect(
    'closed as they come back, a download still being made offers nothing when it is done',
    open().length,
    0
  );

  const covering = offerPassOn({ ...to, gone: true }, uses());

  await press('They’re here');
  covering.close();

  expect('and the cover goes too', open().length, 0);

  // Back while the file is still being kept: the game that is open is not taken down for it.
  let keptNow: (kept: boolean) => void = (): void => {};
  const keeping = offerPassOn(
    { ...to, gone: true },
    {
      ...uses(),
      keep: (): Promise<boolean> =>
        new Promise((resolve) => {
          did.push('keep');
          keptNow = resolve;
        }),
    }
  );

  await press('They’re here');
  await press('Start my turn');
  keeping.close();
  keptNow(true);
  await settle();

  const refused = offerPassOn(
    { ...to, gone: true },
    {
      ...uses(),
      keep: (): Promise<boolean> =>
        new Promise((resolve) => {
          did.push('keep');
          keptNow = resolve;
        }),
    }
  );

  await press('They’re here');
  await press('Start my turn');
  refused.close();
  keptNow(false);
  await settle();

  expect(
    'closed as they come back while the file is being kept, nothing is opened or downloaded once it is, and nothing is shown',
    [did.splice(0), open().length],
    [['keep', 'keep'], 0]
  );

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL passOn (${failures.length} of ${checks}):\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS passOn (${checks} checks)\n`);
  process.exit(0);
})();
