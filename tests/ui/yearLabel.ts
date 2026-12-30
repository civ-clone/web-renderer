// How the page says a year (`yearLabel`): one function, for the status window, a meeting, Continue, the Hall of Fame
//  and how a game ended. A whole year is said exactly as it was when the status window and the meeting window each
//  had their own copy; a year with a part to it, as a game with more than one turn to the year has (#2124), is said
//  as the whole year it is in, unless the worker says the game has two turns to the year: then the two are Early and
//  Late, in every place that says a year.

import { document } from './lib/dom';
import './lib/interfaces';
import { GameSaves } from '@civ-clone/ui-client/game/GameSaves';
import MeetingWindow from '@civ-clone/ui-interface-modern/components/MeetingWindow';
import { continueLabel } from '@civ-clone/ui-interface-modern/components/TitleMenu';
import { hallOfFameEntry } from '@civ-clone/ui-client/lib/hallOfFame';
import { hallOfFameTable } from '@civ-clone/ui-reports/components/HallOfFameWindow';
import GameDetails from '@civ-clone/ui-hud/components/GameDetails';
import i18next, { t } from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import yearLabel, { saysDates } from '@civ-clone/ui-client/lib/yearLabel';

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

    // A game the worker says has two turns to the year.
    expect(
      `${language}: with two turns to the year, a year's first turn is Early and its second Late, before the common era too, where Early 201 BCE comes before Late 201 BCE and both before 200 BCE`,
      [200, 200.5, 201, 279.5, 280, 0, 0.5, -201, -200.5, -200, -0.5].map(
        (year) => yearLabel(year, 0.5)
      ),
      [
        'Early 200 CE',
        'Late 200 CE',
        'Early 201 CE',
        'Late 279 CE',
        'Early 280 CE',
        'Early 1 CE',
        'Late 1 CE',
        'Early 201 BCE',
        'Late 201 BCE',
        'Early 200 BCE',
        'Late 1 BCE',
      ]
    );
    expect(
      `${language}: any other part of a year a turn has no words for which, and the year is said whole: four turns to the year, three, and a year and a half; as is a year that isn't on a half`,
      [
        yearLabel(200.25, 0.25),
        yearLabel(200.5, 0.25),
        yearLabel(200, 1 / 3),
        yearLabel(201.5, 1.5),
        yearLabel(200.25, 0.5),
      ],
      ['200 CE', '200 CE', '200 CE', '201 CE', '200 CE']
    );
    // Turns shorter than a month: the day, by the Julian calendar, and the time where they're shorter than a day.
    const on = (day: number, year = 1066, length = 365): number =>
      year + day / length;

    expect(
      `${language}: with turns shorter than a month the year is said as the day it is, from its first to its last`,
      [on(0), on(30), on(31), on(58), on(59), on(262), on(286), on(364)].map(
        (year) => yearLabel(year, 1 / 365)
      ),
      [
        '1 January 1066',
        '31 January 1066',
        '1 February 1066',
        '28 February 1066',
        '1 March 1066',
        '20 September 1066',
        '14 October 1066',
        '31 December 1066',
      ]
    );
    expect(
      `${language}: a leap year has its 29 February, and is divided into 366 days: every fourth, 1100 among them, and 1 BCE and each fourth before it`,
      [
        yearLabel(on(59, 1068, 366), 1 / 366),
        yearLabel(on(60, 1068, 366), 1 / 366),
        yearLabel(on(365, 1068, 366), 1 / 366),
        yearLabel(on(59, 1100, 366), 1 / 366),
        yearLabel(on(59, -1, 366), 1 / 366),
        yearLabel(on(59, -5, 366), 1 / 366),
        yearLabel(on(73, -44), 1 / 365),
      ],
      [
        '29 February 1068',
        '1 March 1068',
        '31 December 1068',
        '29 February 1100',
        '29 February 1 BCE',
        '29 February 5 BCE',
        '15 March 44 BCE',
      ]
    );
    expect(
      `${language}: with turns shorter than a day the time is said too, to the nearest five minutes`,
      [
        yearLabel(on(286 + 9 / 24), 1 / 24 / 365),
        yearLabel(on(286), 1 / 24 / 365),
        yearLabel(on(286 + 23.5 / 24), 0.5 / 365),
        yearLabel(on(286 + 9 / 24 + 7 / 1440), 1 / 288 / 365),
        yearLabel(on(286 + 9 / 24 + 8 / 1440), 1 / 288 / 365),
        // The last minutes of a day are the next day's first, and of a year the next year's.
        yearLabel(on(286 + 1439 / 1440), 1 / 24 / 365),
        yearLabel(on(364 + 1439 / 1440), 1 / 24 / 365),
      ],
      [
        '14 October 1066, 09:00',
        '14 October 1066, 00:00',
        '14 October 1066, 23:30',
        '14 October 1066, 09:05',
        '14 October 1066, 09:10',
        '15 October 1066, 00:00',
        '1 January 1067, 00:00',
      ]
    );

    // Added up a turn at a time, and the turn's length as the worker has it, one year less another.
    const summed: string[] = [];

    for (let turn = 0, year = 1066; turn < 365 * 24; turn++) {
      const said = yearLabel(year, 1066 + 1 / 24 / 365 - 1066),
        at = new Date(Date.UTC(2001, 0, 1, turn)),
        // 2001 isn't a leap year either.
        expected = `${at.getUTCDate()} ${at.toLocaleString('en', {
          month: 'long',
          timeZone: 'UTC',
        })} 1066, ${String(at.getUTCHours()).padStart(2, '0')}:00`;

      if (said !== expected) {
        summed.push(`${said} for ${expected}`);
      }

      year += 1 / 24 / 365;
    }

    expect(
      `${language}: every hour of a year, added up one at a time, is said as that hour of that day`,
      summed,
      []
    );
    expect(
      `${language}: a day a turn has no time, worked out from years however rounded, and in a leap year either way; nor has a week`,
      [
        yearLabel(on(262), 1066 + 263 / 365 - (1066 + 262 / 365)),
        yearLabel(on(262), 1 / 366),
        yearLabel(on(263, 1068, 366), 1 / 365),
        yearLabel(on(262), 7 / 365),
        yearLabel(on(262), 30 / 365),
      ],
      [
        '20 September 1066',
        '20 September 1066',
        '20 September 1068',
        '20 September 1066',
        '20 September 1066',
      ]
    );
    expect(
      `${language}: a month a turn or longer is no date, nor is a turn of no length`,
      [
        yearLabel(on(262), 1 / 12),
        yearLabel(on(262), 1066 + 1 / 12 - 1066),
        saysDates(null),
        saysDates(0),
        saysDates(0.5),
        saysDates(1),
      ],
      ['1066 CE', '1066 CE', false, false, false, false]
    );
    expect(
      `${language}: a game of whole years is said as it was whatever it is told: a year a turn, twenty, or nothing`,
      whole.filter(
        (year) =>
          yearLabel(year, null) !== before(year) ||
          yearLabel(year, 1) !== before(year) ||
          yearLabel(year, 20) !== before(year)
      ),
      []
    );
    expect(
      `${language}: the status window says which turn of the year it is, told the game has two`,
      [200, 200.5, -200.5].map((year) =>
        new GameDetails(
          document.createElement('div'),
          { _: 'Turn', value: 1 } as any,
          { _: 'Year', value: year } as any,
          null,
          0.5
        ).year()
      ),
      ['Early 200 CE', 'Late 200 CE', 'Late 201 BCE']
    );

    // A save's details, as the page writes them, and Continue, which has only those to go by.
    const savedDetails = (year: number, yearsPerTurn?: number | null): any => {
        let details: any = null;

        new GameSaves(
          {
            player: () => ({ civilization: { _: 'Shu' } } as any),
            turn: () => 22,
            year: () => year,
            ...(yearsPerTurn === undefined
              ? {}
              : { yearsPerTurn: () => yearsPerTurn }),
          },
          {
            send: (channel: string, data: any) => void (details = data.details),
          } as any
        ).save();

        return details;
      },
      continued = (details: any): string =>
        continueLabel({
          name: 'a save',
          kind: 'player',
          savedAt: 0,
          details,
        } as any);

    expect(
      `${language}: a save of a game of whole years says what it always has, and one of a game with two turns to the year says so too`,
      [savedDetails(1945), savedDetails(1945, null), savedDetails(210.5, 0.5)],
      [
        { civilization: 'Shu', turn: 22, year: 1945 },
        { civilization: 'Shu', turn: 22, year: 1945 },
        { civilization: 'Shu', turn: 22, year: 210.5, yearsPerTurn: 0.5 },
      ]
    );
    expect(
      `${language}: so Continue says Late 210 CE of that save, Early 210 CE of one a turn before, and the year alone of any other, a save made before this among them`,
      [
        continued(savedDetails(210.5, 0.5)).endsWith('Late 210 CE'),
        continued(savedDetails(210, 0.5)).endsWith('Early 210 CE'),
        continued(savedDetails(1945)).endsWith(' 1945 CE'),
        continued({ civilization: 'Shu', turn: 22, year: 210.5 }).endsWith(
          ' 210 CE'
        ),
      ],
      [true, true, true, true]
    );

    // The Hall of Fame, should a game with two turns to the year ever be entered: the entry keeps what the ending said.
    const ending = (given: any): any => ({
        id: 'GameResult-1',
        reason: 'retired',
        you: { civilization: 'Roman', leader: null },
        winner: null,
        turn: 22,
        year: 210.5,
        difficulty: null,
        score: { terms: [], bonus: null, total: 5, scoringComplete: false },
        rating: 3,
        famousLeader: null,
        discovery: null,
        scoringComplete: false,
        ...given,
      }),
      yearCell = (details: any): string =>
        hallOfFameTable([hallOfFameEntry(details, 0)!])
          .querySelectorAll('tr')[1]!
          .querySelectorAll('td')[3]!.textContent!;

    expect(
      `${language}: the Hall of Fame says the year as the ending did`,
      [
        'yearsPerTurn' in hallOfFameEntry(ending({ year: 1850 }), 0)!,
        yearCell(ending({ year: 1850 })),
        yearCell(ending({ yearsPerTurn: 0.5 })),
      ],
      [false, '1850 CE', 'Late 210 CE']
    );

    // The meeting window's "First met", from what the worker says of the year they met in.
    const firstMet = async (given: any): Promise<string | null> => {
      const meeting = new MeetingWindow('Meeting', {
        nation: { civilization: 'Wu', leader: 'Sun Quan', nation: 'Wu' },
        lines: [],
        replies: [],
        onChoose: () => {},
        intelligence: Promise.resolve([
          {
            civilization: 'Wu',
            colors: null,
            leader: null,
            leaderTitle: null,
            treaty: 'peace',
            attitude: null,
            theirEmbassy: false,
            details: null,
            talks: false,
            ...given,
          },
        ]) as any,
      });

      await new Promise((resolve) => setTimeout(resolve, 0));

      const said =
        Array.from(meeting.element().querySelectorAll('.ui-meeting-fact dd'))[1]
          ?.textContent ?? null;

      meeting.close();

      return said;
    };

    expect(
      `${language}: the meeting window says when they met the same way`,
      [
        await firstMet({ firstMet: -3000 }),
        await firstMet({ firstMet: 204.5 }),
        await firstMet({ firstMet: 204.5, yearsPerTurn: 0.5 }),
        await firstMet({ firstMet: 204, yearsPerTurn: 0.5 }),
      ],
      ['3000 BCE', '204 CE', 'Late 204 CE', 'Early 204 CE']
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
