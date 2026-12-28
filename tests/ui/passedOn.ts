// What a save keeps for a game passed between people (#2128), read as what it is: who the file opens as, what of it
//  is a notice, and that a notice's data never says how its own text is filled in.

import {
  keptNotice,
  opensAs,
  sentNotice,
} from '@civ-clone/ui-protocol/lib/passedOn';
import i18next from 'i18next';
import noticeText from '@civ-clone/ui-client/lib/noticeText';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', () => {
  if (!finished) {
    process.stderr.write('FAIL passedOn: stopped before the end\n');
    process.exitCode = 1;
  }
});

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}: expected ${JSON.stringify(
        expected
      )}, got ${JSON.stringify(actual)}`
    );
  }
};

const run = async (): Promise<void> => {
  const people = ['Player-1', 'Player-2'],
    at = (...currentPlayers: unknown[]) => ({ registries: { currentPlayers } });

  expect(
    'a file opens as whoever it says it is for',
    opensAs({ opensAs: 'Player-1', ...at('Player-2') }, people),
    'Player-1'
  );
  expect(
    'one that doesn’t say, as the person whose turn it was saved at',
    opensAs(at('Player-2', 'Player-3'), people),
    'Player-2'
  );
  expect(
    'one for somebody who is no longer a person in it, likewise',
    opensAs({ opensAs: 'Player-3', ...at('Player-2') }, people),
    'Player-2'
  );
  expect(
    'one saved at a computer player’s turn, as the first person',
    opensAs(at('Player-3'), people),
    'Player-1'
  );
  expect(
    'and a file with anything else there, as the first person too',
    [
      opensAs({}, people),
      opensAs({ opensAs: 5, registries: { currentPlayers: 'nobody' } }, people),
      opensAs({ opensAs: ['Player-2'], registries: {} }, people),
    ],
    ['Player-1', 'Player-1', 'Player-1']
  );
  expect(
    'with nobody in it, it opens as nobody',
    opensAs(at('Player-3'), []) ?? null,
    null
  );

  expect(
    'a notice is read as its key, its data and whether it waits as a button, and nothing more',
    keptNotice({
      key: 'City.grown',
      data: { city: 'Rome' },
      bubble: true,
      open: 'not a function',
      id: 'Notification-1',
    }),
    { bubble: true, data: { city: 'Rome' }, key: 'City.grown' }
  );
  expect(
    'what isn’t one is nothing',
    [
      'words',
      null,
      undefined,
      5,
      ['a list'],
      {},
      { key: 5, data: {} },
      { key: '', data: {} },
      // A key that names a namespace of its own, or isn't a key at all.
      { key: 'default:Meeting', data: {} },
      { key: 'City grown', data: {} },
      { key: '$t(Other)', data: {} },
    ].map(keptNotice),
    [null, null, null, null, null, null, null, null, null, null, null]
  );
  expect(
    'one with nothing else is a window’s, about nothing',
    keptNotice({ key: 'Some.thing', bubble: 'yes' }),
    { bubble: false, data: null, key: 'Some.thing' }
  );

  expect(
    'a notice as a save keeps it is its two parts, and nothing beside them',
    sentNotice({ hierarchy: { '#ref': 'a' }, objects: { a: {} }, open: 'x' }),
    { hierarchy: { '#ref': 'a' }, objects: { a: {} } }
  );
  expect(
    'and what hasn’t both is nothing',
    [
      'words',
      null,
      ['a list'],
      { hierarchy: {} },
      { hierarchy: 'none', objects: {} },
      { hierarchy: {}, objects: [] },
      // A reference to what every object has, which would be handed to the page as the notice's data.
      { hierarchy: { key: 'X', data: { '#ref': '__proto__' } }, objects: {} },
      { hierarchy: { '#ref': 'a' }, objects: { a: { '#ref': 'constructor' } } },
      JSON.parse('{"hierarchy":{"#ref":"a"},"objects":{"__proto__":{}}}'),
    ].map(sentNotice),
    [null, null, null, null, null, null, null, null, null]
  );

  await i18next.init({
    lng: 'en',
    resources: {
      en: {
        notification: {
          Notification: { title: 'News' },
          Test: { title: '{{name}} has grown', body: 'To {{size}}' },
          Counted: { title_one: 'One city', title_other: '{{count}} cities' },
          Ended: {
            title: 'An agreement is over',
            title_broken: 'An agreement was broken',
            'title_run-out': 'An agreement has run its course',
            title_Gold: 'An agreement in gold is over',
            // What a context that isn't plain words would otherwise reach.
            title_1: 'One',
            'title_-broken': 'Hyphen first',
            title_broken_one: 'A plural’s',
            title_b2: 'A digit',
          },
        },
      },
    },
  });

  const markup = '<img src=x onerror=alert(1)>',
    escaped = '&lt;img src=x onerror=alert(1)&gt; has grown';

  expect(
    'a notice’s data fills its text in, escaped',
    noticeText({ key: 'Test', data: { name: markup } }, 'title'),
    escaped
  );
  expect(
    'and can’t say that it isn’t to be, nor whose words to use',
    noticeText(
      {
        key: 'Test',
        data: {
          name: markup,
          interpolation: { escapeValue: false },
          lng: 'cimode',
          ns: 'translation',
          replace: { name: markup },
          defaultValue: markup,
        },
      },
      'title'
    ),
    escaped
  );

  expect(
    'nor what to say where the key has no words, whatever the count',
    noticeText(
      {
        key: 'Unknown',
        data: {
          count: 1,
          defaultValue_one: markup,
          defaultValue_other: markup,
          context: 'male',
          defaultValue_male: markup,
        },
      },
      'title'
    ),
    // The page's own words for a notice with none: this suite has only their key.
    'Notification.title'
  );
  expect(
    'a count is the notice’s to give, as a number alone',
    [
      noticeText({ key: 'Counted', data: { count: 1 } }, 'title'),
      noticeText({ key: 'Counted', data: { count: 3 } }, 'title'),
      noticeText({ key: 'Counted', data: { count: markup } }, 'title'),
    ],
    ['One city', '3 cities', 'Notification.title']
  );
  expect(
    'a context is the notice’s to give as plain words, letters joined by hyphens, which picks another of its own texts',
    [
      noticeText({ key: 'Ended', data: {} }, 'title'),
      noticeText({ key: 'Ended', data: { context: 'broken' } }, 'title'),
      noticeText({ key: 'Ended', data: { context: 'run-out' } }, 'title'),
      noticeText({ key: 'Ended', data: { context: 'Gold' } }, 'title'),
      noticeText({ key: 'Ended', data: { context: 'unknown' } }, 'title'),
    ],
    [
      'An agreement is over',
      'An agreement was broken',
      'An agreement has run its course',
      'An agreement in gold is over',
      'An agreement is over',
    ]
  );
  expect(
    'and nothing else is one, even where it would name a text: not a number, a digit, a hyphen first, a plural’s ending, markup, another key or a list',
    [
      1,
      '1',
      'b2',
      '-broken',
      'broken_one',
      markup,
      'broken.title',
      'broken:x',
      ['broken'],
    ].map((context) =>
      noticeText({ key: 'Ended', data: { context } }, 'title')
    ),
    Array(9).fill('An agreement is over')
  );
  expect(
    'and as text, for where a title is set as text, nothing is markup either way',
    noticeText({ key: 'Test', data: { name: markup } }, 'title', true),
    `${markup} has grown`
  );

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL passedOn (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS passedOn (${checks} checks)\n`);
  process.exit(0);
};

void run();
