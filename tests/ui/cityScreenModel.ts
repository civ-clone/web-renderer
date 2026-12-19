// A city's screen with no page (#2184): `CityScreenModel` follows its city as the game changes and says when it's lost,
//  steps through the player's cities, sends what the player does once, asks before gold is spent and for a name, and
//  offers what can be built only to a screen still open on the city it asked about (#484, #678). A city that can't be
//  changed (#58) sends nothing. And what each key means there (`cityKeyCommand`).

import {
  City,
  CityImprovement,
  GameData,
  Specialist,
  SpendCost,
} from '@civ-clone/ui-protocol/types';
import {
  CityKeyPress,
  cityKeyCommand,
} from '@civ-clone/ui-client/lib/cityKeys';
import CityScreenModel, {
  CityQuestion,
} from '@civ-clone/ui-client/game/CityScreenModel';
import {
  Opened,
  closeOpened,
  closesWithGame,
} from '@civ-clone/ui-platform/lib/opened';
import i18next from 'i18next';
import { playerActionBehaviours } from '@civ-clone/ui-client/lib/builtInActions';
import { RequestFailed } from '@civ-clone/core-data-client/AbstractTransport';
import { instance as dataChanges } from '@civ-clone/ui-client/lib/DataChanges';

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
    process.stderr.write(
      `FAIL cityScreenModel: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

type Answer = { resolve(value: unknown): void; reject(error: unknown): void };

const player = {
    id: 'Player-1',
    cities: [] as City[],
    treasuries: [
      { id: 'Treasury-c', yield: { _: 'Culture' } },
      { id: 'Treasury-g', yield: { _: 'Gold' } },
    ],
  },
  city = (name: string): City =>
    ({
      id: `City-${name}`,
      name,
      player,
      originalPlayer: { civilization: { _: 'Sumerian' } },
      growth: { id: `Growth-${name}` },
      units: [],
      specialists: [{ _: 'Entertainer', id: `Entertainer-${name}` }],
      build: {
        id: `Build-${name}`,
        building: { item: { _: 'Warriors', __: ['Warriors', 'Unit'] } },
        cost: { value: 10 },
        progress: { value: 0 },
      },
    } as unknown as City),
  data = (): GameData => ({ player } as unknown as GameData),
  gold = { resource: { _: 'Gold' }, value: 90 } as unknown as SpendCost,
  changed = (...ids: string[]): void => {
    dataChanges.collect(new Set(ids));
    dataChanges.notify(data());
  },
  settle = (): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, 0));

const open = (shown: City, readOnly = false) => {
  const said: unknown[] = [],
    sent: unknown[] = [],
    answers: Answer[] = [],
    asked: { question: CityQuestion; yes: () => void }[] = [],
    names: ((name: string) => void)[] = [],
    closed: string[] = [],
    asking = (what: string): Opened => {
      let heard = (): void => {};

      return {
        close: () => {
          closed.push(what);
          heard();
        },
        on: (_event, listener) => (heard = listener),
      };
    },
    model = new CityScreenModel(
      shown,
      {
        request: () =>
          new Promise((resolve, reject) => answers.push({ resolve, reject })),
        send: (_channel: string, payload: unknown) => void sent.push(payload),
      } as any,
      {
        show: ({ id }, why) => void said.push([why, id]),
        lost: () => void said.push('lost'),
        chooseBuild: ({ id }, available) => {
          said.push([id, available]);

          return asking('builds');
        },
        confirm: (question, yes) => {
          asked.push({ question, yes });

          return asking(question.kind);
        },
        askName: (name, given) => {
          said.push(`name: ${name}`);
          names.push(given);

          return asking('name');
        },
      },
      { readOnly }
    );

  model.follow();

  return { model, said, sent, answers, asked, names, closed };
};

const run = async (): Promise<void> => {
  // No words: a city's name falls back to its own.
  await i18next.init({ lng: 'en', resources: {} });

  expect('there is no page', typeof document, 'undefined');
  expect(
    'and what the built-in actions do is there without one',
    [
      'AdjustTradeRates',
      'ChooseGovernment',
      'ChooseResearch',
      'CityBuild',
      'CivilDisorder',
      'EndTurn',
      'LaunchSpaceship',
      'Notice',
      'Revolution',
    ].filter((name) => !playerActionBehaviours.has(name)),
    []
  );

  const [ur, kish, uruk] = [city('Ur'), city('Kish'), city('Uruk')];

  player.cities = [ur, kish, uruk];

  // Lost with its questions still open: they close with it, and an answer that comes even so does nothing.
  {
    const { model, sent, answers, asked, names, closed } = open(uruk);

    model.completeProduction(gold);
    model.sellImprovement({ id: 'Temple-1' } as CityImprovement, gold);
    model.rename();
    void model.chooseProduction();
    answers[0]!.resolve([]);
    await settle();

    expect('a question stays while the screen does', closed, []);

    model.close();

    expect('what was asked closes with the screen, the last first', closed, [
      'builds',
      'name',
      'sellImprovement',
      'completeProduction',
    ]);

    asked.forEach(({ yes }) => yes());
    names.forEach((given) => given('Eridu'));

    expect('and an answer to it sends nothing', sent, []);

    closed.splice(0);
    model.keep({ close: () => void closed.push('late'), on: () => {} });

    expect('one opened once the screen has gone closes at once', closed, [
      'late',
    ]);
  }

  // Followed, stepped and lost.
  {
    const { model, said, answers } = open(ur);

    changed('City-Ur');
    changed('Treasury-g');
    changed('City-Kish');

    expect(
      'the city is shown again as it changes, and as only the gold does, and not as another city does',
      said.splice(0),
      [
        ['changed', 'City-Ur'],
        ['gold', 'City-Ur'],
      ]
    );

    model.step(-1);
    changed('City-Ur');
    changed('City-Uruk');

    expect(
      'stepping back from the first shows the last, which is followed in its place',
      [said.splice(0), model.city().id],
      [
        [
          ['stepped', 'City-Uruk'],
          ['changed', 'City-Uruk'],
        ],
        'City-Uruk',
      ]
    );

    void model.chooseProduction();
    player.cities = [ur, kish];
    changed('Player-1');
    player.cities = [ur, kish, uruk];
    changed('City-Uruk');
    answers[0]!.resolve(['for a city lost']);
    await settle();

    expect(
      'a city lost closes the screen, once, with nothing more offered, though the screen hasn’t said it has gone',
      said.splice(0),
      ['lost']
    );

    const alone = { ...player, cities: [] as City[] },
      only = { ...city('Eridu'), player: alone } as unknown as City;

    alone.cities.push(only);

    const single = open(only);

    single.model.step(1);

    expect('an only city has nowhere to step to', single.said, []);
    single.model.close();
  }

  // What can be built.
  {
    const { model, said, answers, sent } = open(ur);

    void model.chooseProduction();
    void model.chooseProduction();
    answers[0]!.resolve(['Temple']);
    await settle();

    expect(
      'what can be built is asked for once, however often it is, and offered',
      [answers.length, said.splice(0)],
      [1, [['Build-Ur', ['Temple']]]]
    );

    void model.chooseProduction();
    model.step(1);
    void model.chooseProduction();
    answers[1]!.resolve(['for Ur']);
    answers[2]!.resolve(['for Kish']);
    await settle();

    expect('stepped on, only the new city’s is offered', said.splice(0), [
      ['stepped', 'City-Kish'],
      ['Build-Kish', ['for Kish']],
    ]);

    // Away and back while waiting: the first answer is for nobody, and leaves the second's still awaited.
    void model.chooseProduction();
    model.step(1);
    model.step(-1);
    said.splice(0);
    void model.chooseProduction();
    answers[3]!.resolve(['stale']);
    await settle();
    void model.chooseProduction();

    const meanwhile = [said.splice(0), answers.length];

    answers[4]!.resolve(['fresh']);
    await settle();

    expect(
      'stepped away and back, only what was asked for since is offered',
      [meanwhile, said.splice(0)],
      [[[], 5], [['Build-Kish', ['fresh']]]]
    );

    // Refused, as the worker couldn't answer: the player has been told, and can ask again.
    void model.chooseProduction();
    answers[5]!.reject(new RequestFailed('CityBuildAvailable', 'no'));
    await settle();
    void model.chooseProduction();

    expect(
      'a refused answer offers nothing, and can be asked for again',
      [said.splice(0), answers.length],
      [[], 7]
    );

    model.close();
    model.step(1);
    answers[6]!.resolve(['too late']);
    changed('City-Kish');
    await settle();

    expect('closed, nothing more is offered or shown', said, []);

    // As a screen that takes its time to go may still be clicked on.
    model.rename();
    model.toggleAuto();
    model.toggleLock();
    model.changeSpecialist({ id: 'Entertainer-Ur' } as Specialist);
    model.completeProduction({} as SpendCost);
    model.sellImprovement({} as CityImprovement, {} as SpendCost);

    expect('nor asked, nor sent', [said, sent], [[], []]);
  }

  // What's sent.
  {
    const { model, sent } = open(ur),
      entertainer = { id: 'Entertainer-Ur' } as Specialist;

    model.changeSpecialist(entertainer);
    model.changeSpecialist(entertainer);

    changed('Treasury-g');
    model.changeSpecialist(entertainer);

    const before = sent.splice(0);

    changed('City-Ur');
    model.changeSpecialist(entertainer);

    expect(
      'a specialist is changed once until the city has changed with it, and not only the gold',
      [before, sent.splice(0)],
      [
        [{ name: 'ChangeSpecialist', id: 'Entertainer-Ur' }],
        [{ name: 'ChangeSpecialist', id: 'Entertainer-Ur' }],
      ]
    );

    model.toggleAuto();
    model.toggleLock();

    expect('Auto and the lock are turned the other way', sent.splice(0), [
      { name: 'ChangeProduction', id: 'Build-Ur', auto: true },
      { name: 'ChangeProduction', id: 'Build-Ur', lock: true },
    ]);

    const library = open({
      ...ur,
      build: { ...ur.build, building: { item: { _: 'Library', __: [] } } },
    } as unknown as City);

    library.model.toggleLock();
    library.model.close();

    expect('a build that can’t be made again isn’t locked', library.sent, []);
    model.close();
  }

  // What's asked first.
  {
    const { model, sent, asked, names, said, closed } = open(ur);

    model.completeProduction(gold);
    model.sellImprovement(
      { id: 'Temple-1', _: 'Temple' } as unknown as CityImprovement,
      gold
    );

    expect(
      'buying and selling are asked about, with what each is of, and nothing is sent yet',
      [
        asked.map(({ question }) => [
          question.kind,
          question.kind === 'completeProduction'
            ? [question.item._, question.treasury.id, question.hold]
            : question.improvement.id,
        ]),
        sent.length,
      ],
      [
        [
          ['completeProduction', ['Warriors', 'Treasury-g', null]],
          ['sellImprovement', 'Temple-1'],
        ],
        0,
      ]
    );

    model.rename();
    model.step(1);

    expect('what was asked stays open as the screen steps on', closed, []);

    asked.forEach(({ yes }) => yes());
    names[0]!('Ur');
    names[0]!('Uruk II');

    expect(
      'answered after a step, they are for the city asked about, and the name it had is no new name',
      [said[0], sent],
      [
        'name: Ur',
        [
          {
            name: 'CompleteProduction',
            id: 'Build-Ur',
            treasury: 'Treasury-g',
          },
          {
            name: 'SellImprovement',
            id: 'City-Ur',
            improvement: 'Temple-1',
            treasury: 'Treasury-g',
          },
          { name: 'RenameCity', id: 'City-Ur', cityName: 'Uruk II' },
        ],
      ]
    );
    model.close();
  }

  // A city that can't be changed.
  {
    const { model, said, sent, answers, asked } = open(ur, true);

    changed('City-Ur');
    model.step(1);
    model.rename();
    model.toggleAuto();
    model.toggleLock();
    model.completeProduction(gold);
    model.sellImprovement({} as CityImprovement, gold);
    model.changeSpecialist({ id: 'Entertainer-Ur' } as Specialist);
    await model.chooseProduction();

    expect(
      'a city that can’t be changed is shown as it was sent, and sends and asks nothing',
      [said, sent, answers.length, asked.length],
      [[], [], 0, 0]
    );
  }

  // What an interface opens goes with the game.
  {
    const gone: string[] = [],
      listeners: (() => void)[] = [],
      opened = (name: string, close = () => {}): Opened =>
        closesWithGame({
          close: () => {
            gone.push(name);
            close();
          },
          on: (_event, listener) => listeners.push(listener),
        }),
      { error } = console;

    opened('city');
    opened('broken', () => {
      throw new Error('stuck');
    });
    opened('closed');
    listeners[2]!();

    // A window used again while it's open, as the Civilopedia's is.
    const again = opened('again'),
      before = listeners.length;

    closesWithGame(again);

    expect(
      'one opened again while it’s open is kept once',
      listeners.length,
      before
    );
    listeners[before - 1]!();
    console.error = () => {};
    closeOpened();
    closeOpened();
    console.error = error;

    expect(
      'left, the game takes what’s still open with it, the last opened first, past one that fails, and once',
      gone,
      ['broken', 'city']
    );
  }

  // The keys.
  const press = (
      key: string,
      how: Partial<CityKeyPress> = {},
      readOnly = false,
      of = ur
    ) =>
      cityKeyCommand(
        { key, modified: false, onControl: false, inField: false, ...how },
        of,
        readOnly
      ),
    library = {
      ...ur,
      build: { building: { item: { _: 'Library', __: ['Library'] } } },
    } as unknown as City;

  expect(
    'each key has its command',
    ['c', 'A', 'l', 'b', 'ArrowLeft', 'ArrowRight', 'x', 'Enter', 'q'].map(
      (key) => press(key)
    ),
    [
      'chooseProduction',
      'toggleAuto',
      'toggleLock',
      'buy',
      'previous',
      'next',
      'close',
      'close',
      null,
    ]
  );
  expect(
    'a number is the specialist drawn there, if there is one',
    [press('1'), press('2'), press('1', { modified: true })],
    [{ changeSpecialist: ur.specialists![0] }, null, null]
  );
  expect(
    'Enter on a control is the control’s, the arrows in a field the field’s, and only a unit’s build can be locked',
    [
      press('Enter', { onControl: true }),
      press('ArrowLeft', { inField: true }),
      press('ArrowLeft', { modified: true }),
      press('l', {}, false, library),
    ],
    [null, null, null, null]
  );
  expect(
    'a city that can’t be changed only closes',
    ['c', 'a', 'l', 'b', '1', 'ArrowLeft', 'x', 'Enter'].map((key) =>
      press(key, {}, true)
    ),
    [null, null, null, null, null, null, 'close', 'close']
  );

  finished = true;
};

run()
  .catch((error) => {
    failures.push(`threw: ${error?.stack ?? error}`);
    finished = true;
  })
  .then(() => {
    if (failures.length > 0) {
      process.stderr.write(
        `FAIL cityScreenModel: ${
          failures.length
        } of ${checks} checks\n  ${failures.join('\n  ')}\n`
      );
      process.exitCode = 1;

      return;
    }

    process.stdout.write(`PASS cityScreenModel (${checks} checks)\n`);
  });
