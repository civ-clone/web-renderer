// The ending window's offer of a file for each person away from the game (#2347): a button each, and who they are,
//  which a file or a person gave, drawn as text and never as markup.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';

import GameOverWindow from '@civ-clone/ui-reports/components/GameOverWindow';
import { ShownEnding } from '@civ-clone/ui-client/lib/gameOver';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';

const failures: string[] = [];
let checks = 0;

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

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');

  const sent: string[] = [],
    ending = (passOn: ShownEnding['passOn']): ShownEnding => ({
      reason: 'date',
      title: 'Game over',
      text: 'It ended.',
      score: null,
      rating: null,
      scoringComplete: false,
      hallOfFame: { entries: [], current: null },
      keepPlaying: null,
      keepWatching: null,
      passOn,
      toMainMenu: (): void => {},
    }),
    nasty = '<img src=x onerror=alert(1)> & Bob',
    offered = new GameOverWindow(
      ending(
        ['Ann', nasty].map((to) => ({
          to,
          download: (): void => void sent.push(to),
        }))
      )
    ),
    section = offered.element().querySelector('.pass-on'),
    buttons = [...(section?.querySelectorAll('button') ?? [])];

  expect(
    'each person away has a button, under what says why, by who they are',
    [
      (section?.querySelector('p')?.textContent?.length ?? 0) > 0,
      buttons.map((button) => button.textContent),
    ],
    [true, ['Download the game for Ann', `Download the game for ${nasty}`]]
  );
  expect(
    'who they are is drawn as text, whatever it is made of',
    section?.querySelectorAll('img').length,
    0
  );

  buttons.forEach((button) => button.click());

  expect('and each downloads theirs', sent, ['Ann', nasty]);

  offered.close();

  const none = new GameOverWindow(ending([]));

  expect(
    'with nobody away, nothing is offered',
    none.element().querySelector('.pass-on'),
    null
  );

  none.close();

  const scored = new GameOverWindow({
    ...ending([]),
    score: {
      terms: [{ term: 'citizens', value: 3154 }],
      bonus: null,
      total: 3154,
      scoringComplete: false,
    },
  });

  expect(
    'a score of a thousand or more is told in full',
    scored.element().querySelector('.content h3')?.textContent,
    'Civilization Score: 3,154'
  );

  scored.close();
};

run().then(
  (): void => {
    if (failures.length > 0) {
      console.error(
        `FAIL gameOverWindow (${
          failures.length
        } of ${checks}):\n  ${failures.join('\n  ')}`
      );
      process.exit(1);
    }

    console.log(`PASS gameOverWindow (${checks} checks)`);
    process.exit(0);
  },
  (error: unknown): void => {
    console.error(`FAIL gameOverWindow: ${(error as Error)?.stack ?? error}`);
    process.exit(1);
  }
);
