// What a click on the map does, and what a tooltip over it is about and says, as data (#2183), with no page: an interface
//  carries the first out and words the second. `squareTooltip` checks the words, and `bannerClicks` that a click is carried out.

import { City, Tile } from '@civ-clone/ui-protocol/types';
import {
  tileSummary,
  tooltipSubject,
} from '@civ-clone/ui-client/lib/tileTooltip';
import clickAnswers from '@civ-clone/ui-client/lib/tileClick';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', () => {
  if (!finished) {
    process.stderr.write('FAIL tileAnswers: stopped before the end\n');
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

const ME = 'me',
  RIVAL = 'rival',
  cityOf = (id: string, owner: string, more: object = {}): City =>
    ({
      id,
      player: { id: owner },
      tile: { x: 9, y: 4 },
      ...more,
    } as unknown as City),
  unitOf = (id: string, owner: string) => ({ id, player: { id: owner } }),
  tileOf = (more: object = {}): Tile =>
    ({
      x: 3,
      y: 5,
      units: [],
      improvements: [],
      yields: [],
      terrain: { _: 'Grassland', features: [] },
      ...more,
    } as unknown as Tile),
  // Each answer, in brief.
  said = (
    tile: Tile | null,
    bannerCity: City | null = null,
    playerId: string | null = ME
  ): string[] =>
    clickAnswers(tile, bannerCity, playerId).map((answer) => {
      switch (answer.kind) {
        case 'open-city':
          return `open ${answer.city.id}${answer.centre ? ' and centre' : ''}`;

        case 'choose-unit':
          return `choose ${answer.units.map(({ id }) => id).join(' ')}`;

        case 'centre':
          return `centre ${answer.x},${answer.y}`;
      }
    }),
  mine = cityOf('mine', ME, { build: {} }),
  theirs = cityOf('theirs', RIVAL);

expect('a click on land centres on it', said(tileOf()), ['centre 3,5']);

expect(
  'on units: yours are offered to choose from, and a rival’s aren’t',
  [
    said(
      tileOf({
        units: [unitOf('a', ME), unitOf('b', RIVAL), unitOf('c', ME)],
      })
    ),
    said(tileOf({ units: [unitOf('b', RIVAL)] })),
  ],
  [['choose a c', 'centre 3,5'], ['centre 3,5']]
);

expect(
  'on a city: it opens, or else its units, or else the map centres',
  said(tileOf({ city: mine, units: [unitOf('a', ME)] })),
  ['open mine and centre', 'choose a', 'centre 3,5']
);

expect(
  'on a banner: its city opens, or else the map centres on that, even past a locked pole',
  [said(tileOf(), theirs), said(null, theirs)],
  [
    ['open theirs', 'centre 9,4'],
    ['open theirs', 'centre 9,4'],
  ]
);

expect(
  'on a banner over a city, or over units of yours: the tile wins',
  [
    said(tileOf({ city: mine }), theirs),
    said(tileOf({ units: [unitOf('a', ME)] }), theirs),
    said(tileOf({ units: [unitOf('b', RIVAL)] }), theirs),
  ],
  [
    ['open mine and centre', 'centre 3,5'],
    ['choose a', 'centre 3,5'],
    ['open theirs', 'centre 9,4'],
  ]
);

expect('past a locked pole, nothing', said(null), []);

expect(
  'someone watching has no units to choose from',
  said(tileOf({ units: [unitOf('a', ME)] }), null, null),
  ['centre 3,5']
);

const about = (
  tile: Tile | null,
  city: City | null,
  tiles: boolean
): string | null => tooltipSubject(tile, city, tiles)?.about ?? null;

expect(
  'a tooltip is about a city you see in full, whether or not tiles have them, and about the tile of any other',
  [
    about(tileOf(), mine, true),
    about(tileOf(), mine, false),
    about(tileOf(), theirs, true),
    about(tileOf(), theirs, false),
  ],
  ['city', 'city', 'tile', null]
);

const withTile = (
  tile: Tile | null,
  city: City | null,
  tiles: boolean
): [string, boolean] | null => {
  const subject = tooltipSubject(tile, city, tiles);

  return subject && [subject.about, subject.tile === tile];
};

expect(
  'your city has its tile with it, pointed at by its banner or its tile, but where tiles have none; a rival’s is its tile’s',
  [
    withTile(tileOf({ city: mine }), mine, true),
    withTile(tileOf({ city: mine }), null, true),
    withTile(tileOf({ city: mine }), mine, false),
    withTile(tileOf({ city: mine }), null, false),
    withTile(tileOf({ city: theirs }), null, true),
  ],
  [['city', true], ['city', true], ['city', false], null, ['tile', true]]
);

expect(
  'and about a tile you’ve seen, where tiles have them',
  [
    about(tileOf(), null, true),
    about(tileOf(), null, false),
    about(tileOf({ terrain: { _: 'Unknown', features: [] } }), null, true),
    about(null, null, true),
  ],
  ['tile', null, null, null]
);

expect(
  'what a tile’s tooltip says: yields summed in the map’s order, its terrain’s figures, and what’s been built',
  tileSummary(
    tileOf({
      terrain: {
        _: 'Hills',
        defence: 1.5,
        movementCost: 2,
        features: [{ _: 'Coal' }],
      },
      improvements: [{ _: 'Road' }, { _: 'Mine' }],
      yields: [
        { _: 'Trade', value: 1 },
        { _: 'Production', value: 2 },
        { _: 'Food', value: 1 },
        { _: 'Production', value: 1 },
      ],
      workedBy: mine,
    }),
    ME
  ),
  {
    terrain: 'Hills',
    features: ['Coal'],
    yields: [
      { _: 'Food', value: 1 },
      { _: 'Production', value: 3 },
      { _: 'Trade', value: 1 },
    ],
    defenceBonus: 0.5,
    movementCost: 2,
    improvements: ['Road', 'Mine'],
    city: null,
    rival: false,
    workedBy: mine,
  }
);

const { defenceBonus, movementCost } = tileSummary(
  tileOf({
    terrain: { _: 'Ocean', defence: 1, movementCost: null, features: [] },
  }),
  ME
);

expect(
  'no better to defend, and nowhere to go: neither has a figure',
  [defenceBonus, movementCost],
  [null, null]
);

const cities = (more: object, playerId: string | null = ME) => {
  const { city, rival, workedBy } = tileSummary(tileOf(more), playerId);

  return [city?.id ?? null, rival, workedBy?.id ?? null];
};

expect(
  'whose city is on it, or your own working it: never which rival’s does, nor the city’s own as well',
  [
    cities({ city: mine, workedBy: mine }),
    cities({ city: theirs }),
    cities({ workedBy: theirs }),
    cities({ workedBy: mine }, null),
    cities({}),
  ],
  [
    ['mine', false, null],
    ['theirs', true, null],
    [null, false, null],
    [null, false, null],
    [null, false, null],
  ]
);

finished = true;

if (failures.length) {
  process.stderr.write(
    `FAIL tileAnswers (${
      failures.length
    } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS tileAnswers (${checks} checks)\n`);
process.exit(0);
