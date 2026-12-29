// The host has gone, and couldn't be found again (#2128, `network/hostLost`): a guest who holds a copy of the game is
//  offered it, to keep or to carry on from at their own page; one who holds none is offered nothing, and the caller
//  says the connection has gone as it always has.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import './lib/dom';
import './lib/interfaces';

import GuestCopy from '../../packages/network/GuestCopy';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import { copyOf, fileOf } from '@civ-clone/ui-protocol/lib/gameCopy';
import hostLost from '@civ-clone/ui-network/hostLost';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { pack } from '@civ-clone/ui-protocol/lib/packed';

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
    process.stderr.write(`FAIL hostLost: stopped after ${checks} checks\n`);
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
  buttons = (): string[] =>
    Array.from(open().pop()?.querySelectorAll<HTMLElement>('button') ?? [])
      .map(({ textContent }) => textContent?.trim() ?? '')
      .filter((label) => label !== ''),
  press = (label: string): void =>
    Array.from(open().pop()!.querySelectorAll<HTMLElement>('button'))
      .find(({ textContent }) => textContent?.trim() === label)!
      .click(),
  said = (): string =>
    Array.from(open().pop()?.querySelectorAll('.body p') ?? [])
      .map(({ textContent }) => textContent?.trim())
      .join(' ');

(async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');

  applyInterface('classic', null);

  const did: [string, unknown, unknown?][] = [],
    uses = (fails: boolean = false) => ({
      download: async (name: string, file: string): Promise<void> => {
        did.push(['download', name, JSON.parse(file).opensAs]);

        if (fails) {
          throw new Error('no room');
        }
      },
      carryOn: async (file: string): Promise<void> => {
        did.push(['carryOn', JSON.parse(file).meta]);

        if (fails) {
          throw new Error('not handed over');
        }
      },
      failed: (error: unknown): void => {
        did.push(['failed', (error as Error).message]);
      },
    });

  expect(
    'with no copy of the game there is nothing to offer',
    [hostLost(new GuestCopy(), uses()), hostLost(null, uses()), open().length],
    [null, null, 0]
  );

  const copy = new GuestCopy(),
    file = {
      format: 2,
      meta: { turn: 12, name: 'as the host called it' },
      entities: [{ id: 'A-1' }],
      game: 'the game',
    };

  await copy.take({
    game: 'the game',
    turn: 12,
    opensAs: 'Player-2',
    whole: await pack(fileOf(copyOf(file))),
    fingerprint: copyOf(file).fingerprint,
  });

  expect('with one, it is offered', hostLost(copy, uses()) !== null, true);
  expect(
    'saying which turn it is of, and to keep it or to carry on from it',
    [/turn 12\b/.test(said()), buttons()],
    [true, ['Carry on from my copy', 'Download my copy']]
  );

  press('Download my copy');
  await settle();
  await settle();

  expect(
    'downloaded, it is theirs to open, named for the turn; and still offered',
    [did.splice(0), buttons().length],
    [[['download', 'My copy, turn 12', 'Player-2']], 2]
  );

  press('Carry on from my copy');
  await settle();
  await settle();

  expect(
    'carried on from, it is opened at this page, under that name, and no longer offered',
    [did.splice(0), open().length],
    [[['carryOn', { turn: 12, name: 'My copy, turn 12' }]], 0]
  );

  // What can't be done is said, and the copy offered again: it is all they have of the game.
  hostLost(copy, uses(true));
  press('Download my copy');
  await settle();
  await settle();
  press('Carry on from my copy');
  await settle();
  await settle();

  expect(
    'a download or a carrying on that fails is said, and the copy is offered again',
    [did.splice(0).map(([what, why]) => [what, why]), buttons().length],
    [
      [
        ['download', 'My copy, turn 12'],
        ['failed', 'no room'],
        ['carryOn', { turn: 12, name: 'My copy, turn 12' }],
        ['failed', 'not handed over'],
      ],
      2,
    ]
  );

  open().forEach((window) => window.remove());

  // While the host is still looked for: offered already, saying so, and gone if they are found.
  const meanwhile = hostLost(copy, uses(), true)!;

  expect(
    'offered while the host is still looked for, it says so',
    [/still looking for the host/.test(said()), buttons().length],
    [true, 2]
  );

  meanwhile.close();

  expect('and goes when they are found', open().length, 0);

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL hostLost (${failures.length} of ${checks}):\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS hostLost (${checks} checks)\n`);
  process.exit(0);
})();
