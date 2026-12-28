// The named parts of a game's map (#2124), as any plugin defines them with core-landmark, on the page: the model that
//  turns the list a player is sent into which landmarks a tile is part of (DOM-free), put together only as the list
//  changes; their names, from their plugin's words, their own `name` or their id as words; the notices for those
//  newly found, said once, and never for what a player already knew; and what follows a game's, through what a
//  plugin's own would go through: the line under the active unit's tile in both interfaces, and the row of a tile's
//  tooltip. A game with no landmarks has none of it.

// Must stay first: the components read `document` as they load.
import './lib/dom';
import './lib/interfaces';
import './lib/classicInterface';
import './lib/artPacks';

import {
  LANDMARKS_LINE,
  followLandmarks,
} from '@civ-clone/ui-client/game/LandmarksFollow';
import { tilesKey } from '@civ-clone/ui-client/lib/landmarkLabels';
import {
  LandmarkModel,
  LandmarkWatch,
  hasLandmarks,
  landmarkName,
  landmarkNamed,
  landmarkNotices,
  landmarksLine,
  landmarksOf,
  onLandmarksChanged,
  readableId,
  shownLandmarks,
} from '@civ-clone/ui-client/lib/landmarks';
import {
  Player,
  PlayerLandmark,
  Tile,
  Unit,
} from '@civ-clone/ui-protocol/types';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { Notification } from '@civ-clone/ui-client/game/NotificationQueue';
import Transport from '@civ-clone/ui-client/Transport';
import UnitCard from '@civ-clone/ui-interface-modern/components/UnitCard';
import UnitDetails from '@civ-clone/ui-interface-classic/components/UnitDetails';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import {
  noticeAnswers,
  noticePlace,
} from '@civ-clone/ui-client/lib/builtInActions/cityAnswers';
import noticeText from '@civ-clone/ui-client/lib/noticeText';
import squareTooltip from '@civ-clone/ui-hud/components/Map/squareTooltip';
import { squareTooltipRows } from '@civ-clone/ui-client/lib/squareTooltipRows';
import { unitDetailRows } from '@civ-clone/ui-client/lib/unitDetailRows';

const failures: string[] = [];
let checks = 0,
  finished = false;

// A suite that never reaches its checks must not pass by exiting 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL landmarks: stopped after ${checks} checks\n`);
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

// The unit sprites aren't loaded, which is logged.
const { error: logError } = console;

console.error = () => {};

// linkedom has no canvas context: one that draws nothing, and reads back no pixels.
(globalThis as any).HTMLCanvasElement.prototype.getContext = () =>
  new Proxy(
    { getImageData: () => ({ data: [] }) } as { [key: string]: unknown },
    {
      get: (target, key: string) => (key in target ? target[key] : () => {}),
      set: (target, key: string, value) => {
        target[key] = value;

        return true;
      },
    }
  );

const YELLOW = 'fixture-yellow-river',
  PLAIN = 'fixture-north-china-plain',
  QINLING = 'fixture-qinling',
  BOHAI = 'fixture-bohai-sea',
  TAI = 'fixture-lake-tai',
  UNWORDED = 'fixture-unworded-marsh',
  row = (y: number, from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, index) => ({
      x: from + index,
      y,
    })),
  landmark = (
    id: string,
    kind: string,
    tiles: { x: number; y: number }[],
    name?: string
  ): PlayerLandmark => ({
    id,
    kind,
    tiles,
    ...(name === undefined ? {} : { name }),
  }),
  // The river crosses the plain at 4,2 and 5,2, and meets the sea at 6,2, which the plain reaches too.
  river = landmark(YELLOW, 'river', row(2, 1, 6)),
  plain = landmark(PLAIN, 'plain', [
    ...row(1, 4, 6),
    ...row(2, 4, 6),
    ...row(3, 4, 6),
  ]),
  sea = landmark(BOHAI, 'sea', [{ x: 6, y: 2 }, ...row(2, 7, 8)]),
  range = landmark(QINLING, 'mountain-range', row(7, 1, 3)),
  playerWith = (landmarks?: unknown, id = 'Player-1'): Player =>
    ({ id, ...(landmarks === undefined ? {} : { landmarks }) } as Player);

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');
  // Each landmark's own words, as its plugin's UI package brings them.
  i18next.addResources('en', 'default', {
    [`Landmarks.${YELLOW}.name`]: 'Yellow River',
    [`Landmarks.${PLAIN}.name`]: 'North China Plain',
    [`Landmarks.${QINLING}.name`]: 'Qinling',
    [`Landmarks.${BOHAI}.name`]: 'Bohai Sea',
    [`Landmarks.${TAI}.name`]: 'Lake Tai',
    [`Landmarks.${TAI}.named`]: '{{name}}',
    [`Landmarks.${QINLING}.found`]:
      'The {{name}} stand before you, & <snow> on them.',
    'Fixture.named-in-play': 'Sun’s Landing',
    'Fixture.holds-keys.inner': 'Not a name',
  });

  // The list, as it was sent.
  expect(
    'a player sent no landmarks has none at all, which isn’t the same as having seen none; something else under the key is none at all too; and what isn’t a landmark, or a tile, is left out',
    [
      landmarksOf(playerWith()),
      landmarksOf(null),
      landmarksOf(playerWith('none')),
      landmarksOf(playerWith([])),
      landmarksOf(
        playerWith([
          null,
          { id: 7, tiles: [] },
          { id: 'fixture-no-tiles', kind: 'lake' },
          {
            id: 'fixture-odd',
            tiles: [{ x: 1, y: 1 }, null, { x: 'a', y: 2 }, { x: 2.5, y: 1 }],
            name: '',
          },
          river,
        ])
      ),
    ],
    [
      null,
      null,
      null,
      [],
      [{ id: 'fixture-odd', kind: '', tiles: [{ x: 1, y: 1 }] }, river],
    ]
  );

  // Names.
  expect(
    'a landmark is called what its plugin calls it; one nothing words is its id as words, never a key; one named during play is that name, read as a translation’s key first and otherwise as it stands, whatever is in it',
    [
      landmarkName(river),
      landmarkName(landmark(UNWORDED, 'marsh', [])),
      readableId('three-kingdoms-yellow-river'),
      readableId('---'),
      landmarkName(landmark(YELLOW, 'river', [], 'Fixture.named-in-play')),
      landmarkName(landmark(YELLOW, 'river', [], 'Dom’s Ford')),
      landmarkName(landmark(YELLOW, 'river', [], 'Lake: Tai & Co. <east>')),
      landmarkName(landmark(YELLOW, 'river', [], 'Fixture.holds-keys')),
      landmarkName(landmark(YELLOW, 'river', [], 'Fixture.missing.key')),
    ],
    [
      'Yellow River',
      'Fixture Unworded Marsh',
      'Three Kingdoms Yellow River',
      '---',
      'Sun’s Landing',
      'Dom’s Ford',
      'Lake: Tai & Co. <east>',
      'Fixture.holds-keys',
      'Fixture.missing.key',
    ]
  );
  expect(
    'in a sentence it takes an article, unless its plugin says how it stands, or it carries a name of its own, which stands as it is',
    [
      landmarkNamed(river),
      landmarkNamed(landmark(TAI, 'lake', [])),
      landmarkNamed(landmark(UNWORDED, 'marsh', [], 'Dom’s Ford')),
      landmarkNamed(landmark(UNWORDED, 'marsh', [], 'Fixture.named-in-play')),
      landmarkNamed(landmark(UNWORDED, 'marsh', [])),
      landmarkNamed(landmark(TAI, 'lake', [], 'Dom’s Mere')),
    ],
    [
      'the Yellow River',
      'Lake Tai',
      'Dom’s Ford',
      'Sun’s Landing',
      'the Fixture Unworded Marsh',
      'Dom’s Mere',
    ]
  );

  // The model.
  {
    const model = new LandmarkModel(),
      all = [plain, sea, range, river];

    expect(
      'with nothing given, no tile is part of anything',
      [model.at(4, 2), model.namesAt(4, 2), model.all(), model.version],
      [[], [], [], 0]
    );
    expect(
      'it is put together as it is given a list, and not again for the same list, though it is another copy of it',
      [
        model.update(all, 'Player-1'),
        model.version,
        model.update(
          all.map((each) => ({ ...each, tiles: [...each.tiles] })),
          'Player-1'
        ),
        model.version,
      ],
      [true, 1, false, 1]
    );
    expect(
      'a tile in several says them in a set order, what runs through first, then land, then the water around it; a tile in one says that; a tile in none says nothing',
      [
        model.namesAt(4, 2),
        model.namesAt(6, 2),
        model.namesAt(1, 2),
        model.namesAt(5, 1),
        model.namesAt(8, 2),
        model.namesAt(2, 7),
        model.namesAt(0, 0),
        model.namesAt(2, 6),
      ],
      [
        ['Yellow River', 'North China Plain'],
        ['Yellow River', 'North China Plain', 'Bohai Sea'],
        ['Yellow River'],
        ['North China Plain'],
        ['Bohai Sea'],
        ['Qinling'],
        [],
        [],
      ]
    );
    expect(
      'of two of the same sort, the one seen less of comes first, and then by id',
      (() => {
        const sorts = new LandmarkModel();

        sorts.update([
          landmark('fixture-b', 'plain', row(0, 0, 3)),
          landmark('fixture-c', 'basin', row(0, 0, 1)),
          landmark('fixture-a', 'plateau', row(0, 0, 3)),
        ]);

        return sorts.at(0, 0).map(({ id }) => id);
      })(),
      ['fixture-c', 'fixture-a', 'fixture-b']
    );
    expect(
      'it answers for a landmark too: the tiles of it the player has seen, in the order they were sent, its sort and its name, and nothing of one they haven’t seen',
      [
        model.tilesOf(YELLOW),
        model.landmark(QINLING),
        model.tilesOf('fixture-unseen'),
        model.landmark('fixture-unseen'),
        model.all().map(({ id }) => id),
      ],
      [
        river.tiles,
        {
          id: QINLING,
          kind: 'mountain-range',
          name: 'Qinling',
          tiles: range.tiles,
          seen: tilesKey(range.tiles),
        },
        [],
        null,
        [YELLOW, QINLING, PLAIN, BOHAI],
      ]
    );

    const further = { ...river, tiles: [...river.tiles, { x: 0, y: 2 }] };

    expect(
      'it is put together again as a tile more of one is seen, as one more is found, as one is named, and for another player',
      [
        model.update([plain, sea, range, further], 'Player-1'),
        model.namesAt(0, 2),
        model.update(
          [plain, sea, range, further, landmark(TAI, 'lake', row(9, 0, 0))],
          'Player-1'
        ),
        model.namesAt(0, 9),
        model.update(
          [
            plain,
            sea,
            range,
            further,
            landmark(TAI, 'lake', row(9, 0, 0), 'Dom’s Mere'),
          ],
          'Player-1'
        ),
        model.namesAt(0, 9),
        model.update([plain], 'Player-2'),
        model.namesAt(4, 2),
        model.update(null, 'Player-2'),
        model.namesAt(4, 2),
        model.version,
        // As many tiles of the same landmark, elsewhere: another player's, or the same player's. Never taken for
        //  the same.
        model.update([landmark(TAI, 'lake', row(9, 0, 3))], 'Player-1'),
        model.update([landmark(TAI, 'lake', row(9, 0, 3))], 'Player-1'),
        model.update([landmark(TAI, 'lake', row(9, 0, 3))], 'Player-2'),
        model.update([landmark(TAI, 'lake', row(3, 5, 8))], 'Player-2'),
        [model.whose, model.offered, model.all()[0]!.tiles[0]],
        model.all()[0]!.seen === tilesKey(row(3, 5, 8)),
        tilesKey(row(3, 5, 8)) === tilesKey(row(9, 0, 3)),
        model.update([], 'Player-2'),
        [model.offered, model.size],
        model.update(null, 'Player-2'),
        model.offered,
      ],
      [
        true,
        ['Yellow River'],
        true,
        ['Lake Tai'],
        true,
        ['Dom’s Mere'],
        true,
        ['North China Plain'],
        true,
        [],
        6,
        true,
        false,
        true,
        true,
        ['Player-2', true, { x: 5, y: 3 }],
        true,
        false,
        true,
        [true, 0],
        true,
        false,
      ]
    );
    expect(
      'a landmark sent twice is taken once, and a tile sent twice of one is in it once',
      (() => {
        const twice = new LandmarkModel();

        twice.update([
          landmark(YELLOW, 'river', [
            { x: 1, y: 1 },
            { x: 1, y: 1 },
          ]),
          river,
        ]);

        return [twice.namesAt(1, 1), twice.namesAt(1, 2), twice.all().length];
      })(),
      [['Yellow River'], [], 1]
    );
    expect(
      'a tile’s landmarks are one line, and a tile in none has no line',
      [
        landmarksLine(model.namesAt(0, 0)),
        landmarksLine(['Yellow River', 'North China Plain']),
      ],
      [null, 'Yellow River, North China Plain']
    );
  }

  // What is newly found.
  {
    const watch = new LandmarkWatch(),
      ids = (found: PlayerLandmark[]) => found.map(({ id }) => id);

    expect(
      'a player whose landmarks haven’t come is not yet seen; the first list of theirs is what they know already; after it each one new to them is found once, however many more tiles of it they see; and each player’s are kept apart',
      [
        ids(watch.next('Player-1', null)),
        ids(watch.next('Player-1', [river])),
        ids(watch.next('Player-1', [river])),
        ids(watch.next('Player-1', [river, plain, plain])),
        ids(watch.next('Player-1', [{ ...river, tiles: [] }, plain])),
        ids(watch.next('Player-2', [])),
        ids(watch.next('Player-2', [river, plain])),
        ids(watch.next('Player-1', null)),
        ids(watch.next('Player-1', [river, plain, sea])),
      ],
      [[], [], [], [PLAIN], [], [], [YELLOW, PLAIN], [], [BOHAI]]
    );

    const late = new LandmarkWatch();

    expect(
      'once the game has begun, a player whose data says nothing of landmarks has found none: the first named during play is found; one whose list was there is as before; and before it has begun, nothing is',
      [
        ids(late.next('Player-1', null)),
        ids(late.next('Player-1', null, true)),
        ids(late.next('Player-1', [river], true)),
        ids(late.next('Player-1', [river, plain], true)),
        ids(late.next('Player-2', [river], true)),
        ids(late.next('Player-2', null, true)),
        ids(late.next('Player-2', [river, plain], true)),
        ids(late.next('Player-3', null)),
        ids(late.next('Player-3', [river])),
      ],
      [[], [], [YELLOW], [PLAIN], [], [], [PLAIN], [], []]
    );
  }

  // The notices.
  const said = (notices: Notification[]) =>
    notices.map((notice) => [
      notice.key,
      notice.bubble,
      noticeText(notice, 'title', true),
      noticeText(notice, 'body', true),
      noticePlace(notice.data),
    ]);

  expect(
    'nothing found is no notice; up to three found together are each said, by the page’s words or the landmark’s own, with a tile of it to show on the map',
    [
      landmarkNotices([]),
      said(
        landmarkNotices([river, range, landmark(TAI, 'lake', row(9, 0, 0))])
      ),
    ],
    [
      [],
      [
        [
          'Landmark.found',
          true,
          'Yellow River',
          'You have found the Yellow River.',
          { x: 3, y: 2 },
        ],
        [
          'Landmark.found',
          true,
          'Qinling',
          'The Qinling stand before you, & <snow> on them.',
          { x: 2, y: 7 },
        ],
        [
          'Landmark.found',
          true,
          'Lake Tai',
          'You have found Lake Tai.',
          { x: 0, y: 9 },
        ],
      ],
    ]
  );
  expect(
    'more than three are said as one, which names the first two and counts the rest, and shows the first',
    [
      said(
        landmarkNotices([
          river,
          landmark(TAI, 'lake', row(9, 0, 0)),
          plain,
          sea,
        ])
      ),
      said(
        landmarkNotices([
          range,
          river,
          plain,
          sea,
          landmark(UNWORDED, 'marsh', []),
        ])
      ),
    ],
    [
      [
        [
          'Landmark.found',
          true,
          '4 landmarks found',
          'You have found the Yellow River, Lake Tai and 2 more.',
          { x: 3, y: 2 },
        ],
      ],
      [
        [
          'Landmark.found',
          true,
          '5 landmarks found',
          'You have found the Qinling, the Yellow River and 3 more.',
          { x: 2, y: 7 },
        ],
      ],
    ]
  );
  {
    const shown: number[][] = [],
      [found] = landmarkNotices([river]),
      answers = noticeAnswers(null, noticePlace(found!.data), {
        openCity: () => true,
        emit: (_: string, x: number, y: number) => void shown.push([x, y]),
      } as any);

    answers.forEach(({ does }) => does?.());
    expect(
      'opened, the notice offers to show the landmark on the map, at a tile of it the player has seen',
      [answers.map(({ label }) => label), shown],
      [['OK', 'Show on map'], [[3, 2]]]
    );
  }

  // Followed in a game.
  const game = (
      landmarks: unknown,
      {
        observing = false,
        scope = new GameScope(),
      }: { observing?: boolean; scope?: GameScope } = {}
    ) => {
      const listeners: (() => void)[] = [],
        notices: Notification[] = [];
      let player = playerWith(landmarks);

      const followed = followLandmarks(scope, {
          player: () => player,
          onUpdated: (listener) => {
            listeners.push(listener);

            return () => void listeners.splice(listeners.indexOf(listener), 1);
          },
          notify: (notification) => void notices.push(notification),
          observing,
        }),
        told = (): string[] =>
          notices.splice(0).map(({ data }) => data.landmarks.join('+'));

      return {
        scope,
        followed,
        listening: () => listeners.length,
        told,
        update: (next: unknown, id = 'Player-1'): string[] => {
          player = playerWith(next, id);
          listeners.forEach((listener) => listener());

          return told();
        },
        begin: (): string[] => {
          followed.begin();

          return told();
        },
      };
    },
    there = () => [
      unitDetailRows.has(LANDMARKS_LINE),
      squareTooltipRows.has(LANDMARKS_LINE),
    ],
    registered = () =>
      JSON.stringify([
        unitDetailRows.entries().map(([id]) => id),
        squareTooltipRows.entries().map(([id]) => id),
      ]),
    before = registered();

  // What each interface shows of a tile.
  const value = (value: number) => ({ value }),
    tileAt = (x: number, y: number) =>
      ({
        id: `Tile-${x}-${y}`,
        x,
        y,
        terrain: { _: 'Plains', features: [] },
        improvements: [{ _: 'Irrigation' }, { _: 'Road' }],
        yields: [],
        units: [] as Unit[],
        city: null,
        workedBy: null,
      } as unknown as Tile),
    unitAt = (x: number, y: number): Unit =>
      ({
        _: 'Musketman',
        id: `Unit-${x}-${y}`,
        active: true,
        attack: value(1),
        busy: null,
        city: null,
        defence: value(3),
        improvements: [],
        movement: value(1),
        moves: value(1),
        player: {
          id: 'Player-1',
          civilization: {
            _: 'Roman',
            attributes: [{ name: 'colors', value: ['#ffffff', '#000000'] }],
          },
        },
        tile: tileAt(x, y),
        visibility: value(1),
      } as unknown as Unit),
    deps = {
      portal: { openCity: () => true },
      transport: { send: () => {} } as unknown as Transport,
      setActiveUnit: () => {},
    },
    modern = (() => {
      const element = document.createElement('div');

      document.body.append(element);

      return { element, card: new UnitCard(element, deps) };
    })(),
    classic = (() => {
      const element = document.createElement('div');

      document.body.append(element);

      return { element, card: new UnitDetails(element, deps) };
    })(),
    // What each says of the tile a unit is on: the tile's own line, then the landmarks' line, or null without one.
    shownFor = (x: number, y: number) => {
      const unit = unitAt(x, y);

      modern.card.update(unit);
      classic.card.update(unit);

      const lines = (element: HTMLElement, selector: string) =>
          Array.from(element.querySelectorAll(selector)).map((line) => [
            line.querySelector('dt')?.textContent,
            line.querySelector('dd')?.textContent,
          ]),
        tooltip = squareTooltip(tileAt(x, y), 'Player-1');

      return {
        modern: [
          modern.element
            .querySelector('.ui-unit-card-where')
            ?.textContent?.includes('Plains, Irrigation, Road'),
          lines(
            modern.element,
            `.ui-unit-card-details-row[data-detail="${LANDMARKS_LINE}"]`
          ),
        ],
        classic: [
          classic.element.querySelector('.tile')?.textContent,
          lines(
            classic.element,
            `.unit-details-row[data-detail="${LANDMARKS_LINE}"]`
          ),
        ],
        tooltip: tooltip.rows
          .filter(([label]) => label === 'Part of')
          .map(([, row]) => row),
      };
    };

  {
    const ordinary = game(undefined);

    expect(
      'a game with no landmarks has nothing of it: no line under a unit’s tile in either interface, no row in a tile’s tooltip, nothing registered, and no notice, however long it is played',
      [
        there(),
        ordinary.begin(),
        ordinary.update(undefined),
        ordinary.update(undefined),
        there(),
        registered() === before,
        shownFor(4, 2),
        ordinary.followed.model.all(),
      ],
      [
        [false, false],
        [],
        [],
        [],
        [false, false],
        true,
        {
          modern: [true, []],
          classic: ['Plains, Irrigation, Road (4, 2)', []],
          tooltip: [],
        },
        [],
      ]
    );

    expect(
      'until a plugin gives the player some, as it may at any time, naming a landmark during play: the lines are there, and each is said as found, as the player had found none',
      [ordinary.update([river, plain]), there()],
      [
        [YELLOW, PLAIN],
        [true, true],
      ]
    );

    expect(
      'a tile in two landmarks says both under the unit’s tile in each interface, and in the tile’s tooltip; a tile in one says that; a tile in none says nothing more than it did',
      [shownFor(4, 2), shownFor(1, 2), shownFor(0, 0)],
      [
        {
          modern: [true, [['Part of', 'Yellow River, North China Plain']]],
          classic: [
            'Plains, Irrigation, Road (4, 2)',
            [['Part of', 'Yellow River, North China Plain']],
          ],
          tooltip: ['Yellow River, North China Plain'],
        },
        {
          modern: [true, [['Part of', 'Yellow River']]],
          classic: [
            'Plains, Irrigation, Road (1, 2)',
            [['Part of', 'Yellow River']],
          ],
          tooltip: ['Yellow River'],
        },
        {
          modern: [true, []],
          classic: ['Plains, Irrigation, Road (0, 0)', []],
          tooltip: [],
        },
      ]
    );

    expect(
      'a landmark found is said once, the unit’s card says it as the tile comes to be part of it, and more tiles of it seen say nothing',
      [
        shownFor(7, 2).modern,
        ordinary.update([river, plain, sea]),
        shownFor(7, 2).modern,
        shownFor(7, 2).classic,
        ordinary.update([river, plain, sea]),
        ordinary.update([
          { ...river, tiles: [...river.tiles, { x: 0, y: 2 }] },
          plain,
          sea,
        ]),
        shownFor(0, 2).tooltip,
      ],
      [
        [true, []],
        [BOHAI],
        [true, [['Part of', 'Bohai Sea']]],
        ['Plains, Irrigation, Road (7, 2)', [['Part of', 'Bohai Sea']]],
        [],
        [],
        ['Yellow River'],
      ]
    );

    const many = [
      river,
      plain,
      sea,
      range,
      landmark(TAI, 'lake', row(9, 0, 0)),
      landmark(UNWORDED, 'marsh', row(9, 5, 6)),
      landmark('fixture-han', 'river', row(8, 0, 4)),
    ];

    expect(
      'three found together are said one each, and four as one',
      [
        ordinary.update(many.slice(0, 6)).length,
        ordinary.update([
          ...many,
          landmark('fixture-a', 'plain', row(5, 0, 0)),
          landmark('fixture-b', 'plain', row(5, 1, 1)),
          landmark('fixture-c', 'plain', row(5, 2, 2)),
        ]),
      ],
      [3, ['fixture-han+fixture-a+fixture-b+fixture-c']]
    );

    expect(
      'a game passed from hand to hand shows each player’s in turn: the next player’s tiles say only their own landmarks, what they already know isn’t said to them, what they find is, and the first isn’t told of it again when the page is theirs',
      [
        ordinary.update([range], 'Player-2'),
        shownFor(4, 2).modern,
        shownFor(2, 7).modern,
        ordinary.update([range, river], 'Player-2'),
        ordinary.update(many, 'Player-1').length,
        shownFor(4, 2).tooltip,
        ordinary.update(undefined, 'Player-3'),
        shownFor(4, 2).tooltip,
        ordinary.update([river], 'Player-3'),
        ordinary.update([river, plain], 'Player-3'),
      ],
      [
        [],
        [true, []],
        [true, [['Part of', 'Qinling']]],
        [YELLOW],
        // The three found while the page was the other's (`fixture-a` to `-c`) aren't in this list: nothing new.
        0,
        ['Yellow River, North China Plain'],
        [],
        [],
        // Their data said nothing of landmarks, in a game under way: they had found none.
        [YELLOW],
        [PLAIN],
      ]
    );

    ordinary.scope.dispose();
    ordinary.followed.dispose();
    expect(
      'and it goes as the game is left, and follows no more',
      [there(), ordinary.listening(), registered() === before, shownFor(2, 7)],
      [
        [false, false],
        0,
        true,
        {
          modern: [true, []],
          classic: ['Plains, Irrigation, Road (2, 7)', []],
          tooltip: [],
        },
      ]
    );
  }

  {
    const started = game([river, plain]);

    expect(
      'a game that starts with landmarks, new or loaded, has its lines before anything is drawn and says nothing of what the player knows as it starts, nor of what comes before the page can show a notice; then each found is said once',
      [
        there(),
        started.update([river, plain, range]),
        started.begin(),
        started.begin(),
        started.update([river, plain, range]),
        started.update([river, plain, range, sea]),
        started.update([river, plain, range, sea]),
      ],
      [[true, true], [], [], [], [], [BOHAI], []]
    );
    started.scope.dispose();
    started.followed.dispose();

    const unseen = game([]);

    unseen.begin();
    expect(
      'a player who has seen none of a map’s landmarks is in a game that has them all the same (so what shows and hides their names is there from the start), with no line on any tile, and is told of the first they find',
      [
        there(),
        hasLandmarks(),
        shownLandmarks()?.size,
        shownFor(4, 2).tooltip,
        unseen.update([river]),
        hasLandmarks(),
      ],
      [[true, true], true, 0, [], [YELLOW], true]
    );
    unseen.scope.dispose();
    unseen.followed.dispose();

    // A map with no landmarks until one is named during play.
    const named = game(undefined),
      late = [
        named.begin(),
        named.update(undefined),
        named.update([river]),
        named.update([river, plain]),
      ];

    named.scope.dispose();
    named.followed.dispose();

    const early = game(undefined);

    expect(
      'in a game whose map had no landmarks, the first to be named during play is said; unless it came before the page had begun, as what a save already holds does',
      [late, early.update([river]), early.begin(), early.update([river])],
      [[[], [], [YELLOW], [PLAIN]], [], [], []]
    );
    early.scope.dispose();
    early.followed.dispose();

    const watched = game([river], { observing: true });

    expect(
      'a watcher has the lines of whoever they watch, and is told nothing',
      [
        there(),
        watched.begin(),
        watched.update([river, plain]),
        shownFor(4, 2).tooltip,
      ],
      [[true, true], [], [], ['Yellow River, North China Plain']]
    );
    watched.scope.dispose();
    watched.followed.dispose();
  }

  {
    // What the map writes their names from: the game's landmarks, there only while the game has any.
    const heard: number[] = [],
      stop = onLandmarksChanged(() => void heard.push(1)),
      none = game(undefined),
      without = [hasLandmarks(), shownLandmarks(), heard.splice(0).length];

    none.update([river]);

    const found = [
      hasLandmarks(),
      shownLandmarks() === none.followed.model,
      heard.splice(0).length > 0,
    ];

    none.update([river]);

    const same = heard.splice(0).length;

    none.update([{ ...river, tiles: [...river.tiles, { x: 0, y: 2 }] }]);

    const more = heard.splice(0).length;

    none.scope.dispose();
    none.followed.dispose();
    expect(
      'the game’s landmarks are there for the map to write their names from once the player’s data says anything of them, what follows them is told as one is found or more of one is seen and not otherwise, and they go with the game',
      [
        without,
        found,
        same,
        more,
        hasLandmarks(),
        shownLandmarks(),
        heard.splice(0).length > 0,
      ],
      [[false, null, 0], [true, true, true], 0, 1, false, null, true]
    );
    stop();
  }

  {
    // A plugin of the game's with a line of its own under the same name: the page's is left out, and the game goes on.
    const scope = new GameScope(),
      { warn } = console,
      warned: unknown[] = [];

    scope.register(unitDetailRows, LANDMARKS_LINE, {
      order: 1,
      row: () => ({ label: 'Theirs', value: 'own' }),
    });
    console.warn = (...args: unknown[]) => void warned.push(args);

    try {
      const taken = game([river], { scope });

      taken.begin();
      expect(
        'where a plugin has a line of its own called the same, the page’s is left out and said once, the tooltip’s row is still there, and what is found is still said',
        [
          warned.length,
          shownFor(1, 2).classic[1],
          shownFor(1, 2).tooltip,
          taken.update([river, plain]),
        ],
        [1, [['Theirs', 'own']], ['Yellow River'], [PLAIN]]
      );
      taken.followed.dispose();
    } finally {
      console.warn = warn;
      scope.dispose();
    }
  }

  finished = true;
  console.error = logError;

  if (failures.length) {
    process.stderr.write(
      `FAIL landmarks: ${
        failures.length
      } of ${checks} checks failed\n\n${failures
        .map((failure) => `  ${failure}`)
        .join('\n\n')}\n`
    );
    process.exitCode = 1;

    return;
  }

  process.stdout.write(`PASS landmarks: ${checks} checks\n`);
};

run().catch((error) => {
  process.stderr.write(`FAIL landmarks: ${error?.stack ?? error}\n`);
  process.exitCode = 1;
});
