// How the page says a year (`yearLabel`): one function, for the status window, a meeting, Continue, the Hall of Fame
//  and how a game ended. A whole year is said exactly as it was when the status window and the meeting window each
//  had their own copy; a year with a part to it, as a game with more than one turn to the year has (#2124), is said
//  as the whole year it is in.

import { document } from './lib/dom';
import GameDetails from '@civ-clone/ui-hud/components/GameDetails';
import i18next, { t } from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import yearLabel from '@civ-clone/ui-client/lib/yearLabel';

const failures: string[] = [];
let checks = 0,
  finished = false;

// A suite that never reaches its checks must not pass by exiting 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL yearLabel: stopped after ${checks} checks\n`);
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

// The status window's and the meeting window's own, as each had it before there was one.
const before = (year: number): string =>
  t('GameDetails.year', {
    year: Math.abs(year) || 1,
    context: year < 0 ? 'bce' : 'ce',
  });

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');
  await import('@civ-clone/ui-client/translations/en-GB');

  for (const language of ['en', 'en-GB']) {
    await i18next.changeLanguage(language);

    // Every whole year a game of Civilization or Civilization II has, and well beyond.
    const whole = Array.from({ length: 12001 }, (_, index) => index - 6000);

    expect(
      `${language}: every whole year from 6000 BCE to 6000 CE is said as it was, to the letter`,
      whole.filter((year) => yearLabel(year) !== before(year)),
      []
    );
    expect(
      `${language}: as the years the games start and turn on are, with no year 0`,
      [-4000, -3980, -1000, -1, 0, 1, 1000, 1850, 2020, 2100].map(yearLabel),
      [
        '4000 BCE',
        '3980 BCE',
        '1000 BCE',
        '1 BCE',
        '1 CE',
        '1 CE',
        '1000 CE',
        '1850 CE',
        '2020 CE',
        '2100 CE',
      ]
    );
    expect(
      `${language}: a year with a part to it is said as the whole year it is in`,
      [200, 200.5, 201, 279.5, 280, 0.5, 1.25, 1999.999].map(yearLabel),
      [
        '200 CE',
        '200 CE',
        '201 CE',
        '279 CE',
        '280 CE',
        '1 CE',
        '1 CE',
        '1999 CE',
      ]
    );
    expect(
      `${language}: before the common era too, where the earlier year is the larger number`,
      [-201, -200.5, -200, -1.5, -0.5].map(yearLabel),
      ['201 BCE', '201 BCE', '200 BCE', '2 BCE', '1 BCE']
    );
    expect(
      `${language}: the status window says the year with it`,
      [-4000, 0, 200, 200.5, 2020].map((year) =>
        new GameDetails(
          document.createElement('div'),
          { _: 'Turn', value: 1 } as any,
          { _: 'Year', value: year } as any
        ).year()
      ),
      ['4000 BCE', '1 CE', '200 CE', '200 CE', '2020 CE']
    );
  }
};

run()
  .catch((error) => {
    failures.push(`threw: ${error?.stack ?? error}`);
  })
  .then(() => {
    finished = true;

    if (failures.length > 0) {
      process.stderr.write(
        `FAIL yearLabel: ${
          failures.length
        } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
      );
      process.exitCode = 1;

      return;
    }

    process.stdout.write(`PASS yearLabel: ${checks} checks\n`);
  });
