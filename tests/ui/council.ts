// The High Council (#2122) on the page: what each piece of advice says and where its button goes, that it's only among the
//  reports where the address asks for it, and that the window asks again as the game changes, once at a time.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import {
  COUNCIL_REPORT,
  CouncilWindow,
  offerCouncil,
} from '@civ-clone/ui-reports/components/CouncilReport';
import {
  CouncilAdvice,
  CouncilReport,
  councilAdvisers,
} from '@civ-clone/ui-protocol/council';
import { GameData, Player } from '@civ-clone/ui-protocol/types';
import {
  councilAsked,
  councilWords,
} from '@civ-clone/ui-reports/components/lib/council';
import { RequestFailed } from '@civ-clone/core-data-client/AbstractTransport';
import addFormatters from '@civ-clone/ui-game/app/i18nFormatters';
import {
  offersTurnEnded,
  offersTurnStarted,
} from '@civ-clone/ui-client/lib/offers';
import { instance as dataChanges } from '@civ-clone/ui-client/lib/DataChanges';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { playerActionBehaviours } from '@civ-clone/ui-client/lib/builtInActions';
import reportEntries from '@civ-clone/ui-client/lib/reportEntries';
import { reportOpeners } from '@civ-clone/ui-client/lib/reports';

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

// A suite that stops before its checks would otherwise pass in silence (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL council: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

// Enough for an answer to be shown, and longer than the window made here waits after a change.
const wait = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 20));

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  addFormatters(i18next);
  await import('./lib/strings');
  await import('../../translations/civ1-civilization/en');
  await import('../../translations/civ1-city-improvement/en');

  const opened: string[] = [],
    city = {
      _: 'City',
      id: 'City-1',
      name: 'Ost & West',
      growth: { id: 'CityGrowth-1' },
      build: { id: 'CityBuild-1' },
      player: { id: 'Player-1' },
      originalPlayer: { civilization: { _: 'Roman' } },
    },
    player = {
      id: 'Player-1',
      actions: [],
      cities: [city],
      research: { id: 'Research-1' },
    } as unknown as Player,
    context = {
      player,
      portal: {
        openCity: ({ id }: { id: string }) => opened.push(id),
      } as any,
      transport: {} as any,
    },
    words = (
      advice: CouncilAdvice,
      actions: string[] = []
    ): [string, string, string | null] => {
      const {
        advice: says,
        why,
        act,
      } = councilWords(advice, {
        ...context,
        player: {
          ...player,
          actions: actions.map((_) => ({ _, id: _ })),
        } as unknown as Player,
      });

      return [says, why, act?.label ?? null];
    },
    threat = {
      adviser: 'war' as const,
      say: 'threatened' as const,
      city: 'City-1',
      unit: 'Catapult',
      civilization: 'Greek',
      attackers: 1,
      defenders: 1,
      wanted: 2,
    },
    buy = {
      adviser: 'trade' as const,
      say: 'buy' as const,
      city: 'City-1',
      item: 'CityWalls',
      cost: 80,
      gold: 1200,
      turns: 9 as number | null,
    };

  expect('a threat, with a city’s name as it’s written', words(threat), [
    'Send more defenders to Ost & West.',
    'I can see a Catapult of the Greeks close by. I count 1 defending, and want 2.',
    'Go to Ost & West',
  ]);
  expect(
    'and of several',
    words({ ...threat, attackers: 3 })[1],
    'I can see 3 units of the Greeks close by, a Catapult among them. I count 1 defending, and want 2.'
  );
  expect('an improvement to buy, by its name', words(buy).slice(0, 2), [
    'Buy the City Walls in Ost & West.',
    'It costs 80 of our 1,200 gold, and saves waiting 9 turns.',
  ]);
  expect(
    'and where it would never be built',
    words({ ...buy, turns: null })[1],
    'It costs 80 of our 1,200 gold, and the city is making nothing toward it.'
  );

  const all: [CouncilAdvice, string[], string | null][] = [
    [
      { adviser: 'war', say: 'undefended', city: 'City-1', wanted: 1 },
      [],
      'Go to Ost & West',
    ],
    [
      { adviser: 'people', say: 'disorder', city: 'City-1', cities: 1 },
      [],
      'Go to Ost & West',
    ],
    [
      { adviser: 'people', say: 'disorder', city: 'City-1', cities: 3 },
      [],
      'Go to Ost & West',
    ],
    [
      { adviser: 'people', say: 'unrest', city: 'City-1' },
      [],
      'Go to Ost & West',
    ],
    [
      { adviser: 'people', say: 'hungry', city: 'City-1', short: 2 },
      [],
      'Go to Ost & West',
    ],
    [
      { adviser: 'people', say: 'government', government: 'Monarchy' },
      ['Revolution'],
      'Start a revolution',
    ],
    [
      { adviser: 'people', say: 'government', government: 'Monarchy' },
      [],
      'Read about Monarchy',
    ],
    ...[0, 1, 4].map((turns): [CouncilAdvice, string[], string] => [
      { adviser: 'trade', say: 'bankrupt', gold: 20, loss: 5, turns },
      ['AdjustTradeRates'],
      'Trade rates',
    ]),
    [
      { adviser: 'trade', say: 'bankrupt', gold: 20, loss: 5, turns: 4 },
      [],
      'Trade Report',
    ],
    [
      {
        adviser: 'science',
        say: 'choose',
        advance: 'Masonry',
        gives: ['CityWalls', 'Pyramids'],
      },
      ['ChooseResearch'],
      'Choose research',
    ],
    [
      { adviser: 'science', say: 'next', advance: 'Masonry', gives: [] },
      ['ChooseResearch'],
      'Read about Masonry',
    ],
    [
      { adviser: 'diplomacy', say: 'war', civilization: 'Greek' },
      [],
      'Intelligence Report',
    ],
    [
      { adviser: 'diplomacy', say: 'treaty', civilization: 'Greek' },
      [],
      'Intelligence Report',
    ],
    ...councilAdvisers.map((adviser): [CouncilAdvice, string[], null] => [
      { adviser, say: 'quiet' },
      [],
      null,
    ]),
  ];

  all.forEach(([advice, actions, label]) => {
    const [says, why, act] = words(advice, actions),
      missing = [says, why].filter(
        (text) => /Council\.|\{\{|undefined/.test(text) || text === ''
      );

    expect(
      `${advice.adviser}'s ${advice.say} is worded, and its button is ${label}`,
      [missing, act],
      [advice.say === 'quiet' ? [''] : [], label]
    );
  });

  expect(
    'what an advance gives is named, a government among them',
    words({
      adviser: 'science',
      say: 'next',
      advance: 'CeremonialBurial',
      gives: ['Monarchy', 'CityWalls'],
    })[1],
    'It would give us Monarchy and City Walls.'
  );
  expect(
    'a city lost since is nothing to ask about',
    words({ ...threat, city: 'City-9' }),
    ['Our cities are well enough guarded. I ask for nothing.', '', null]
  );

  councilWords(threat, context).act!.does();
  expect('its button opens the city', opened.splice(0), ['City-1']);

  const choosing = playerActionBehaviours.get('ChooseResearch');

  expect('and research is chosen as its own button has it', !!choosing, true);

  // Only where it's asked for.
  expect(
    'it’s asked for by the address',
    ['', '?council=1', '?council=0', '?campaigns=1'].map(councilAsked),
    [false, true, false, false]
  );
  expect(
    'and isn’t among the reports until then',
    [reportEntries.has(COUNCIL_REPORT), reportOpeners.has(COUNCIL_REPORT)],
    [false, false]
  );
  offerCouncil();
  expect(
    'nor missing once it is, with no key of its own',
    [
      reportEntries.get(COUNCIL_REPORT)?.group,
      reportEntries.get(COUNCIL_REPORT)?.key,
      reportOpeners.has(COUNCIL_REPORT),
    ],
    ['reports', undefined, true]
  );

  // The window.
  const requests: {
      answer: (report: CouncilReport) => void;
      fail: (error: unknown) => void;
    }[] = [],
    report = (war: CouncilAdvice): CouncilReport => [
      war,
      ...councilAdvisers
        .slice(1)
        .map((adviser): CouncilAdvice => ({ adviser, say: 'quiet' })),
    ],
    council = new CouncilWindow(
      {
        ...context,
        transport: {
          request: () =>
            new Promise((answer, fail) => requests.push({ answer, fail })),
        } as any,
      },
      1
    ),
    element = council.element(),
    changed = (): void => {
      // A tile: somebody else's unit has come or gone.
      dataChanges.collect(['PlayerTile-7']);
      dataChanges.notify({ player } as GameData);
    },
    said = (): (string | null)[] =>
      [...element.querySelectorAll('.advice')].map((text) => text.textContent);
  // Until it has asked so many times, however slow the machine: an answer can set its wait going after this one's.
  const asked = async (times: number): Promise<void> => {
    for (let tries = 0; requests.length < times && tries < 250; tries++) {
      await wait();
    }
  };

  expect('it asks as it opens', requests.length, 1);

  changed();
  changed();
  await wait();
  expect('and not again while it waits', requests.length, 1);

  requests[0]!.answer(report(threat));
  await asked(2);
  expect(
    'it shows each adviser, in their order',
    [said().length, said()[0]],
    [5, 'Send more defenders to Ost & West.']
  );
  expect(
    'then asks once for what changed meanwhile, however often',
    requests.length,
    2
  );

  const button = element.querySelector<HTMLButtonElement>('.act')!;

  requests[1]!.answer(report(threat));
  await wait();
  expect(
    'the same answer leaves the button that may have the focus',
    element.querySelector('.act') === button,
    true
  );

  button.click();
  expect('which opens the city', opened.splice(0), ['City-1']);

  changed();
  changed();
  await asked(3);
  await wait();
  expect('changes together are asked about once', requests.length, 3);
  requests[2]!.answer(report({ adviser: 'war', say: 'quiet' }));
  await wait();
  expect(
    'what has been done is no longer asked for',
    said()[0],
    words({
      adviser: 'war',
      say: 'quiet',
    })[0]
  );

  // While others take their turns.
  offersTurnEnded();
  changed();
  await wait();
  await wait();
  expect('it doesn’t ask between turns', requests.length, 3);
  offersTurnStarted();
  await asked(4);
  await wait();
  expect('and asks once as the next starts', requests.length, 4);

  // Two cities of one name.
  player.cities.push({ ...city, id: 'City-2' } as any);
  requests[3]!.answer(report(threat));
  await wait();
  changed();
  await asked(5);
  requests[4]!.answer(report({ ...threat, city: 'City-2' }));
  await wait();
  element.querySelector<HTMLButtonElement>('.act')!.click();
  expect('the button goes to the one meant', opened.splice(0), ['City-2']);

  changed();
  await asked(6);
  requests[5]!.answer([]);
  await wait();
  expect(
    'somebody watching is told why it’s empty',
    element.querySelector('.council-wait')?.textContent,
    'The council advises only those who are playing, and you’re watching.'
  );

  changed();
  await asked(7);

  let closed = false;

  council.on('close', () => (closed = true));
  requests[6]!.fail(new RequestFailed('council', 'broken'));
  await wait();
  expect('a request that fails closes it', closed, true);

  changed();
  await wait();
  expect('and closed, it asks for nothing', requests.length, 7);

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL council (${failures.length} of ${checks}):\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exitCode = 1;

    return;
  }

  process.stdout.write(`PASS council (${checks} checks)\n`);
};

run().catch((error) => {
  process.stderr.write(`FAIL council: ${error.stack ?? error}\n`);
  process.exit(1);
});
