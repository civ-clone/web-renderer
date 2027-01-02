// What a save keeps for a game passed between people (#2128), read as what it is: who the file opens as, what of it
//  is a notice, and that a notice's data never says how its own text is filled in.

import {
  HANDOVERS_REMEMBERED,
  Handover,
  compareHandovers,
  handover,
  handovers,
  keptNotice,
  opensAs,
  rememberHandovers,
  rememberedHandovers,
  sentNotice,
} from '@civ-clone/ui-protocol/lib/passedOn';
import {
  GAMES_REMEMBERED,
  handoversSeen,
  seeHandovers,
} from '@civ-clone/ui-client/lib/handovers';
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
    'one from an older save is called what it is now',
    [
      'Civ3.captured',
      'Civ3.captured.theirs.many',
      'Civ3.overrun.many',
      'Civ3.unpaid',
      'Civ3.trespass.we-left',
      'Civ3.trespass',
      'Civ3.capturedElsewhere',
    ].map((key) => keptNotice({ key })?.key),
    [
      'Units.captured',
      'Units.captured.theirs.many',
      'Units.overrun.many',
      'Units.unpaid',
      'Units.withdrawn',
      'Civ3.trespass',
      'Civ3.capturedElsewhere',
    ]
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

  // The game's history of being passed on, and what a browser remembers of it.
  const entry = (id: string, turn = 1, seat = 'Player-1'): Handover => ({
      id,
      turn,
      seat,
    }),
    list = (...ids: string[]): Handover[] =>
      ids.map((id, index) => entry(id, index + 1)),
    compared = (mine: Handover[], theirs: Handover[]) =>
      compareHandovers(rememberHandovers(mine), theirs);

  expect(
    'a handover is read with only what one has',
    handover({
      id: 'abc-1',
      turn: 3,
      seat: 'Player-2',
      name: 'Bob',
      computer: true,
      html: '<b>',
    }),
    { id: 'abc-1', turn: 3, seat: 'Player-2', name: 'Bob', computer: true }
  );
  expect(
    'one whose id, turn or seat isn’t what one has isn’t one, and a name too long or not text is left out',
    [
      handover({ id: '<img>', turn: 1, seat: 'Player-1' }),
      handover({ id: 'a', turn: -1, seat: 'Player-1' }),
      handover({ id: 'a', turn: 1.5, seat: 'Player-1' }),
      handover({ id: 'a', turn: '1', seat: 'Player-1' }),
      handover({ id: 'a', turn: 1, seat: 'Player 1<' }),
      handover({ id: 'a', turn: 1, seat: 'Player-1', name: 'x'.repeat(101) }),
      handover({ id: 'a', turn: 1, seat: 'Player-1', name: { toString: 1 } }),
      handover(null),
      handover(['a']),
    ],
    [
      null,
      null,
      null,
      null,
      null,
      { id: 'a', turn: 1, seat: 'Player-1' },
      { id: 'a', turn: 1, seat: 'Player-1' },
      null,
      null,
    ]
  );
  expect(
    'a history is read as far as it is one, so no entry changes place',
    [
      handovers([entry('a'), entry('b'), { id: 'c' }, entry('d')]).map(
        ({ id }) => id
      ),
      handovers('abc'),
      handovers({ length: 2 }),
    ],
    [['a', 'b'], [], []]
  );
  expect(
    'a file with the history remembered is the same, one that continues it is newer, and one it continues is older',
    [
      compared([], []),
      compared([], list('a')),
      compared(list('a', 'b'), list('a', 'b')),
      compared(list('a', 'b'), list('a', 'b', 'c')),
      compared(list('a', 'b'), list('a')),
      compared(list('a', 'b'), []),
    ].map(({ is }) => is),
    ['same', 'newer', 'same', 'newer', 'older', 'older']
  );
  expect(
    'where each has an entry the other doesn’t, the game has split, and both are given',
    [
      compared(list('a', 'b'), list('a', 'c')),
      compared(list('a', 'b'), list('a', 'c', 'd', 'e')),
      compared(list('a', 'b', 'f', 'g'), list('a', 'c')),
      compared(list('a'), list('z')),
    ],
    [
      { is: 'split', mine: entry('b', 2), theirs: entry('c', 2) },
      { is: 'split', mine: entry('b', 2), theirs: entry('c', 2) },
      { is: 'split', mine: entry('b', 2), theirs: entry('c', 2) },
      { is: 'split', mine: entry('a', 1), theirs: entry('z', 1) },
    ]
  );

  const long = list(
      ...Array.from(
        { length: HANDOVERS_REMEMBERED + 20 },
        (_, index) => `e${index}`
      )
    ),
    remembered = rememberHandovers(long);

  expect(
    'only the last of a long history is remembered, with how long it was',
    [remembered.count, remembered.latest.length, remembered.latest[0]?.id],
    [long.length, HANDOVERS_REMEMBERED, 'e20']
  );
  expect(
    'which still tells the same, a newer and an older file, and a split within what is remembered',
    [
      compareHandovers(remembered, long).is,
      compareHandovers(remembered, [...long, entry('new')]).is,
      compareHandovers(remembered, long.slice(0, -3)).is,
      compareHandovers(remembered, [...long.slice(0, -3), entry('other')]).is,
    ],
    ['same', 'newer', 'older', 'split']
  );
  expect(
    'a file that parted from it before what is remembered is older, and never a split that can’t be shown',
    [
      compareHandovers(remembered, long.slice(0, 5)).is,
      compareHandovers(remembered, [...long.slice(0, 5), entry('other')]).is,
    ],
    ['older', 'older']
  );
  expect(
    'what is remembered is read as that, or not at all',
    [
      rememberedHandovers(remembered) !== null,
      rememberedHandovers({ count: 2, latest: [entry('a')] }),
      rememberedHandovers({ count: 1, latest: [{ id: '<b>' }] }),
      rememberedHandovers({ count: '1', latest: [entry('a')] }),
      rememberedHandovers(null),
    ],
    [true, null, null, null, null]
  );

  // Kept in the browser, by game.
  const kept = new Map<string, string>(),
    storage = () => ({
      getItem: (key: string): string | null => kept.get(key) ?? null,
      setItem: (key: string, value: string): void => void kept.set(key, value),
    });

  expect(
    'nothing is remembered of a game never seen passed on',
    handoversSeen('game-1', storage),
    { count: 0, latest: [] }
  );

  seeHandovers('game-1', list('a', 'b'), storage);
  seeHandovers('game-2', rememberHandovers(list('x')), storage);

  expect(
    'each game’s history is remembered apart, given whole or already cut down',
    [
      handoversSeen('game-1', storage).latest.map(({ id }) => id),
      handoversSeen('game-2', storage).latest.map(({ id }) => id),
      handoversSeen(undefined, storage).count,
    ],
    [['a', 'b'], ['x'], 0]
  );

  seeHandovers(undefined, list('q'), storage);
  seeHandovers('game-1', { count: 5, latest: [] } as never, storage);

  expect(
    'a game with no id, or a history that isn’t one, changes nothing',
    handoversSeen('game-1', storage).count,
    2
  );

  kept.set('civ.handovers', '{"game-1":"<img>"}');

  expect(
    'and what the browser kept is read with the same care',
    handoversSeen('game-1', storage),
    { count: 0, latest: [] }
  );

  kept.clear();

  for (let game = 0; game < GAMES_REMEMBERED + 5; game++) {
    seeHandovers(`game-${game}`, list('a'), storage);
  }

  expect(
    'only so many games are remembered, the longest unseen going first',
    [
      JSON.parse(kept.get('civ.handovers')!).length,
      handoversSeen('game-4', storage).count,
      handoversSeen('game-5', storage).count,
    ],
    [GAMES_REMEMBERED, 0, 1]
  );

  seeHandovers('game-5', list('a', 'b'), storage);
  seeHandovers('game-new', list('a'), storage);

  expect(
    'and one seen again is the latest seen, so another goes before it',
    [
      handoversSeen('game-5', storage).count,
      handoversSeen('game-6', storage).count,
      handoversSeen('game-7', storage).count,
    ],
    [2, 0, 1]
  );

  kept.clear();
  seeHandovers('x'.repeat(65), list('a'), storage);
  seeHandovers('<img>', list('a'), storage);

  expect('a game id that isn’t one is never kept', kept.size, 0);

  kept.set(
    'civ.handovers',
    JSON.stringify([['x'.repeat(65), rememberHandovers(list('a'))]])
  );

  expect(
    'a game id that isn’t one, however a file or the browser came by it, is neither kept nor read',
    [
      handoversSeen('x'.repeat(65), storage).count,
      handoversSeen('<img>', storage).count,
    ],
    [0, 0]
  );
  expect(
    'a browser that keeps nothing says nothing',
    [
      handoversSeen('game-1', () => null).count,
      seeHandovers('game-1', list('a'), () => {
        throw new Error('blocked');
      }),
    ],
    [0, undefined]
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
