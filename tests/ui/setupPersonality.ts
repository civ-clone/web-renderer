// A computer seat's personality in the game setup (civ-clone/web-renderer#2361), in both interfaces, built under
//  linkedom and answered by a fake worker: the button and its dials for a computer's seat only, a dial left alone shown
//  where the worker says the seat would stand, what Start sends for a dial moved and for one left alone again, and what
//  a setup made from another keeps. And what a personality costs in points, which the dials can be held to.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import './lib/dom';
import './lib/interfaces';
import './lib/grids';
import './lib/artPacks';
import './lib/selectValue';

import GameSetup, {
  requestSetupData,
} from '@civ-clone/ui-client/lib/gameSetup';
import GameSetupForm from '@civ-clone/ui-interface-modern/components/GameSetupForm';
import GameSetupWindow from '@civ-clone/ui-interface-classic/components/GameSetupWindow';
import {
  affordableSteps,
  limitPoints,
  personalityBudget,
  personalityCost,
  placeCost,
  pointsLimited,
} from '@civ-clone/ui-client/lib/personalityPoints';
import {
  personalityCode,
  personalityFromCode,
} from '@civ-clone/ui-client/lib/personalityCode';
import {
  personalityFromLink,
  personalityLink,
} from '@civ-clone/ui-client/lib/keptPersonalities';
import Request from '@civ-clone/core-data-client/Request';
import Transport from '@civ-clone/ui-client/Transport';
import i18next from 'i18next';

const NAME = 'setupPersonality',
  failures: string[] = [];
let checks = 0,
  finished = false;

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL ${NAME}: stopped after ${checks} checks, before the end\n`
    );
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

// Boldness is offered last and drawn second, under the scale it follows: what is drawn is not the order offered.
const SCALES = ['AggressionScale', 'NerveScale', 'BoldnessScale'],
  // Caesar is aggressive, and boldness follows aggression: the seat's own, where it has one.
  LEADERS: { [leader: string]: number } = { JuliusCaesar: 1, Hammurabi: -1 },
  civilizations = [
    { name: 'Babylonian', leaders: ['Hammurabi'], colours: [] },
    { name: 'Roman', leaders: ['JuliusCaesar', 'Augustus'], colours: [] },
    { name: 'Zulu', leaders: ['Shaka'], colours: [] },
  ];

type Sent = { channel: string; args: unknown[] };

const fakeWorker = () => {
  const log: Sent[] = [],
    transport = {
      send: (channel: string, ...args: unknown[]) =>
        log.push({ channel, args }),
      request: async (request: Request): Promise<unknown> => {
        log.push({ channel: request.channel(), args: request.args() });

        switch (request.channel()) {
          case 'civilizations':
            return civilizations;
          case 'aiClients':
            return ['SimpleAIClient'];
          case 'difficulties':
            return [{ name: 'Prince', level: 2 }];
          case 'getOptions':
            return {};
          case 'civilizationsRuledOut':
            return (request.args() as [{ seats: unknown[] }])[0].seats.map(
              () => []
            );
          case 'leaderScales': {
            const [query] = request.args() as [
              {
                leader: string | null;
                personality: { [scale: string]: number };
              } | null
            ];

            if (query === null) {
              return {
                scales: SCALES,
                unset: {},
                // Boldness, offered last, follows Aggression first of two, so it's drawn second; and one that names
                //  itself and a scale nobody offers, which leads its own.
                follows: {
                  BoldnessScale: ['AggressionScale', 'NerveScale'],
                  NerveScale: ['NerveScale', 'MilitarismScale'],
                },
              };
            }

            const leader = LEADERS[query.leader ?? ''] ?? 0;

            return {
              scales: SCALES,
              unset: {
                AggressionScale: leader,
                BoldnessScale: query.personality.AggressionScale ?? leader,
                NerveScale: 0,
              },
            };
          }
          default:
            return undefined;
        }
      },
    } as unknown as Transport;

  return { log, transport };
};

const settle = (): Promise<void> =>
    new Promise((resolve) => setImmediate(resolve)),
  click = (element: Element): void => {
    element.dispatchEvent(new Event('click', { bubbles: true }));
  },
  choose = (element: Element, value: string): void => {
    (element as HTMLSelectElement).value = value;
    element.dispatchEvent(new Event('change', { bubbles: true }));
  },
  // A dial dragged to `steps` from the middle and let go.
  move = (input: HTMLInputElement, steps: number): void => {
    input.value = String(steps);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };

type Asked = typeof GameSetupForm | typeof GameSetupWindow;

const open = async (Setup: Asked) => {
  const worker = fakeWorker(),
    form = await (Setup as typeof GameSetupForm).ask(worker.transport),
    element = form.element(),
    body = (): HTMLElement =>
      (element.querySelector('.ui-game-setup-table tbody') ??
        element.querySelector('table.seats tbody')) as HTMLElement;

  return {
    ...worker,
    form,
    element,
    rows: () => Array.from(body().children) as HTMLElement[],
    toggles: () =>
      Array.from(
        body().querySelectorAll('button[name=personality]')
      ) as HTMLButtonElement[],
    dials: () =>
      Array.from(body().querySelectorAll('.setup-personality-dial')).map(
        (dial) => ({
          scale: dial.getAttribute('data-scale'),
          label: dial.querySelector('label')!.textContent,
          ends: [
            dial.querySelector('.low')!.textContent,
            dial.querySelector('.high')!.textContent,
          ],
          input: dial.querySelector('input') as HTMLInputElement,
          follows: dial.hasAttribute('data-follows'),
          reset: dial.querySelector('button') as HTMLButtonElement,
          unset: dial.hasAttribute('data-unset'),
        })
      ),
    // Each dial as it's shown: where it is, and whether it's the seat's own.
    shown: () =>
      Array.from(body().querySelectorAll('.setup-personality-dial')).map(
        (dial) => [
          Number(dial.querySelector('input')!.getAttribute('value')),
          !dial.hasAttribute('data-unset'),
        ]
      ),
    start: () =>
      (element.querySelector('button.start') ??
        element.querySelector('button[name=start]')) as HTMLButtonElement,
    seats: (): any[] =>
      (
        [...worker.log]
          .reverse()
          .find(({ channel }) => channel === 'setOptions')?.args[0] as any
      )?.seats,
  };
};

const run = async (): Promise<void> => {
  await i18next.init({
    lng: 'en',
    defaultNS: 'default',
    resources: {},
  });
  await import('@civ-clone/ui-menus/translations/en');

  // What a personality costs (#2361), and how far a dial reaches with what's left.
  {
    const ends = { A: 1, B: -1, C: 1 },
      held: { [key: string]: string } = {},
      storage = () => ({
        getItem: (key: string) => held[key] ?? null,
        setItem: (key: string, value: string) => void (held[key] = value),
      }),
      blocked = () => {
        throw new Error('blocked, on purpose');
      };

    expect(
      'each step from the middle costs as much as the last or more, both ways alike, and three ends are the budget',
      [
        [0, 1, 2, 3, 4, 5, -5].map(placeCost),
        personalityCost(ends),
        personalityBudget,
        personalityCost({}),
        personalityCost({ A: 0, B: 0.2, C: -0.6 }),
        // Between two steps, as a setup carried over can have it.
        [0.1, -0.1].map((place) => personalityCost({ A: place })),
      ],
      [[0, 1, 2, 4, 6, 9, 9], 27, 27, 0, 5, [1, 1]]
    );
    expect(
      'a dial goes as far as the points reach; with none left it stays in the middle, and one past them comes back',
      [
        affordableSteps({}, 'A', 5),
        affordableSteps({ A: 1, B: 1, C: 0.8 }, 'D', 5),
        affordableSteps({ A: 1, B: 1, C: 0.8 }, 'D', -3),
        affordableSteps(ends, 'D', 4),
        affordableSteps({ ...ends, D: 1 }, 'D', 4),
        affordableSteps({ ...ends, D: 0.6 }, 'D', 4),
        affordableSteps({ ...ends, D: 0.6 }, 'D', -2),
      ],
      [5, 2, -2, 0, 4, 3, -2]
    );
    expect(
      'nobody is held to the points until they ask, and a browser that keeps nothing doesn’t fail',
      [
        pointsLimited(storage),
        limitPoints(true, storage),
        pointsLimited(storage),
        limitPoints(true, blocked),
        pointsLimited(blocked),
      ],
      [false, true, true, false, false]
    );
  }

  // A worker that can't say what scales there are: the setup still opens, with none to offer.
  const silent = fakeWorker(),
    asked = silent.transport.request.bind(silent.transport);

  (silent.transport as { request: unknown }).request = async (
    request: Request
  ): Promise<unknown> => {
    if (request.channel() === 'leaderScales') {
      throw new Error('no such request');
    }

    return asked(request);
  };

  expect(
    'a worker that fails to say what scales there are leaves the setup with none',
    (await requestSetupData(silent.transport as unknown as Transport))
      .leaderScales,
    []
  );
  for (const Setup of [GameSetupForm, GameSetupWindow] as Asked[]) {
    const id = Setup === GameSetupForm ? 'form' : 'window',
      view = await open(Setup),
      seats = view.rows().length;

    expect(
      `${id}: every computer's seat has the button, and the person's has none`,
      [
        view.toggles().length,
        view.rows()[0]!.querySelector('[name=personality]'),
      ],
      [seats - 1, null]
    );
    expect(
      `${id}: closed, with no dials, and not marked`,
      [
        view.toggles()[0]!.getAttribute('aria-expanded'),
        view.dials().length,
        view.toggles()[0]!.hasAttribute('data-set'),
      ],
      ['false', 0, false]
    );

    click(view.toggles()[0]!);
    await settle();

    expect(
      `${id}: the dials are in groups, each scale with those that follow it under it, marked`,
      [
        Array.from(
          view.rows()[2]!.querySelectorAll('.setup-personality-group')
        ).map((group) =>
          Array.from(group.querySelectorAll('.setup-personality-dial')).map(
            (dial) => dial.getAttribute('data-scale')
          )
        ),
        view.dials().map(({ follows }) => follows),
        // A group with followers is named by the scale that leads it; one alone isn't a group to a reader.
        Array.from(
          view.rows()[2]!.querySelectorAll('.setup-personality-group')
        ).map((group) =>
          group.getAttribute('role') === 'group'
            ? document.getElementById(group.getAttribute('aria-labelledby')!)
                ?.textContent
            : null
        ),
      ],
      [
        [['AggressionScale', 'BoldnessScale'], ['NerveScale']],
        [false, true, false],
        ['Aggression', null],
      ]
    );
    expect(
      `${id}: opened, a row of dials follows the seat's, one for each scale, named, with its ends`,
      [
        view.rows().length,
        view.rows()[2]!.className,
        view.toggles()[0]!.getAttribute('aria-expanded'),
        view.dials().map(({ scale, label, ends }) => [scale, label, ends]),
      ],
      [
        seats + 1,
        'setup-personality-row',
        'true',
        [
          ['AggressionScale', 'Aggression', ['Friendly', 'Aggressive']],
          ['BoldnessScale', 'Boldness', ['Less', 'More']],
          // One with no words of its own, by its name.
          ['NerveScale', 'Nerve', ['Less', 'More']],
        ],
      ]
    );
    expect(
      `${id}: all left alone, in the middle with the leader left to chance, with nothing to undo`,
      [view.shown(), view.dials().map(({ reset }) => reset.disabled)],
      [
        [
          [0, false],
          [0, false],
          [0, false],
        ],
        [true, true, true],
      ]
    );

    // What follows a place the seat has follows it whoever leads.
    move(view.dials()[0]!.input, -4);
    await settle();

    expect(
      `${id}: with the leader left to chance, what follows a dial moved still follows it`,
      view.shown(),
      [
        [-4, true],
        [-4, false],
        [0, false],
      ]
    );

    click(view.dials()[0]!.reset);
    await settle();

    // A leader known: Babylon's only one.
    choose(
      view.rows()[1]!.querySelector('select[name=civilization]')!,
      'Babylonian'
    );
    await settle();

    expect(
      `${id}: the dials stay open when the seats are drawn again, and follow the leader now known`,
      view.shown(),
      [
        [-5, false],
        [-5, false],
        [0, false],
      ]
    );

    move(view.dials()[0]!.input, 3);
    await settle();

    expect(
      `${id}: a dial moved is the seat's own, what follows it follows, and the button is marked`,
      [
        view.shown(),
        view.dials()[0]!.reset.disabled,
        view.toggles()[0]!.hasAttribute('data-set'),
      ],
      [
        [
          [3, true],
          [3, false],
          [0, false],
        ],
        false,
        true,
      ]
    );

    click(view.start());
    await settle();

    expect(
      `${id}: Start sends that seat's place, exactly, and nothing for the dials left alone or the other seats`,
      view.seats()?.map(({ personality }) => personality ?? null),
      [null, { AggressionScale: 0.6 }, ...new Array(seats - 2).fill(null)]
    );
    expect(
      `${id}: a setup made from it keeps the place, drops a scale the game hasn't and a place past the ends`,
      (() => {
        const data = {
            aiClients: ['SimpleAIClient'],
            civilizations,
            difficulties: [],
            existing: {},
            leaderScales: ['AggressionScale'],
          } as any,
          carried = view.form.seats().map((seat, index) =>
            index === 2
              ? {
                  ...seat,
                  personality: { AggressionScale: 3, NerveScale: 1 },
                }
              : index === 1
              ? {
                  ...seat,
                  personality: { ...seat.personality, NerveScale: 1 },
                }
              : seat
          ),
          made = new GameSetup(data, { seats: carried });

        return [
          made.seats.slice(0, 3).map(({ personality }) => personality ?? null),
          // And none at all where it isn't offered.
          new GameSetup({ ...data, leaderScales: [] }, { seats: carried }).seats
            .slice(0, 3)
            .map(({ personality }) => personality ?? null),
        ];
      })(),
      [
        [null, { AggressionScale: 0.6 }, null],
        [null, null, null],
      ]
    );

    click(view.dials()[0]!.reset);
    await settle();

    expect(
      `${id}: left alone again, it goes back to its leader's, and the button is unmarked`,
      [view.shown(), view.toggles()[0]!.hasAttribute('data-set')],
      [
        [
          [-5, false],
          [-5, false],
          [0, false],
        ],
        false,
      ]
    );

    expect(
      `${id}: and the seat holds no place at all`,
      view.form.seats().some((seat) => 'personality' in seat),
      false
    );

    // The seat's places as a code (#2361): what the dials say, and a code put in moves them.
    const code = (): HTMLInputElement =>
        view.rows()[2]!.querySelector('[name=personality-code]')!,
      problem = (): string =>
        view.rows()[2]!.querySelector('.setup-personality-code .problem')!
          .textContent ?? '',
      was = view.form.seats()[1]!.personality;

    move(view.dials()[0]!.input, 3);
    await settle();

    expect(
      `${id}: the code says where the dials are, in the order the scales are offered`,
      [
        code().value.includes('Aggression+3'),
        code().value,
        code().getAttribute('aria-invalid'),
      ],
      [
        true,
        personalityCode(
          view.form.seats()[1]!.personality ?? {},
          ['AggressionScale', 'NerveScale', 'BoldnessScale'],
          5
        ),
        null,
      ]
    );

    choose(code(), 'boldness-2, NerveScale+9 aggression:0');
    await settle();

    expect(
      `${id}: a code put in moves the seat and its dials, by any case, an end at most, the middle kept`,
      [
        view.form.seats()[1]!.personality,
        view.dials().map(({ scale, input }) => [scale, input.value]),
        code().value,
        problem(),
      ],
      [
        { BoldnessScale: -0.4, NerveScale: 1, AggressionScale: 0 },
        [
          ['AggressionScale', '0'],
          ['BoldnessScale', '-2'],
          ['NerveScale', '5'],
        ],
        'Aggression+0 Nerve+5 Boldness-2',
        '',
      ]
    );

    choose(code(), 'Luck+1 Nerve+1 oops');
    await settle();

    expect(
      `${id}: a code that names no scale here changes nothing, and says which parts`,
      [
        view.form.seats()[1]!.personality,
        code().getAttribute('aria-invalid'),
        problem(),
      ],
      [
        { BoldnessScale: -0.4, NerveScale: 1, AggressionScale: 0 },
        'true',
        'Not understood: Luck+1 oops',
      ]
    );

    // Enter in the field puts the code in and starts nothing; any case of a name's ending is read.
    const enter = new Event('keydown', { bubbles: true, cancelable: true });
    const sent = (): number =>
        view.log.filter(({ channel }) => channel === 'setOptions').length,
      before = sent();

    (enter as unknown as { key: string }).key = 'Enter';
    code().value = 'NERVESCALE-1';
    code().dispatchEvent(enter);
    await settle();

    expect(
      `${id}: Enter in the code puts it in, and goes no further`,
      [
        view.form.seats()[1]!.personality,
        enter.defaultPrevented,
        sent() - before,
        code().getAttribute('aria-label'),
      ],
      [{ NerveScale: -0.2 }, true, 0, 'Code 2']
    );

    // Emptied: every dial is left to the leader again.
    choose(code(), '');
    await settle();

    expect(
      `${id}: an empty code leaves every dial to the leader`,
      [
        view.form.seats()[1]!.personality,
        view.toggles()[0]!.hasAttribute('data-set'),
        code().getAttribute('aria-invalid'),
      ],
      [undefined, false, null]
    );

    // Kept in this browser (#2361): named and kept, chosen again, put in from a link, and passed on as one.
    let full = false;

    const row = (): HTMLElement =>
        view.rows()[2]!.querySelector<HTMLElement>('.setup-personality-kept')!,
      part = <T extends HTMLElement = HTMLButtonElement>(name: string): T =>
        row().querySelector<T>(`[name=personality-${name}]`)!,
      named = (name: string): void => {
        part<HTMLInputElement>('name').value = name;
        part('name').dispatchEvent(new Event('input', { bubbles: true }));
      },
      listed = (): (string | null)[] =>
        Array.from(row().querySelectorAll('option')).map(
          ({ textContent }) => textContent
        ),
      items: { [key: string]: string } = {};

    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (key: string) => items[key] ?? null,
      setItem: (key: string, value: string) => {
        if (full) {
          throw new Error('full, on purpose');
        }

        items[key] = value;
      },
    };
    // linkedom has no address.
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { href: 'https://civ.one/?civ2=1', search: '?civ2=1' },
    });
    named('Hawk');

    expect(
      `${id}: with every dial left alone, there is nothing to keep or pass on`,
      [part('keep').disabled, part('copy').disabled, part('delete').disabled],
      [true, true, true]
    );

    choose(code(), 'Aggression+4 Nerve-1');
    await settle();

    const unnamed = part('keep').disabled;

    named('Hawk');
    click(part('keep'));
    await settle();

    expect(
      `${id}: kept under its name, it's in the list and chosen there`,
      [
        unnamed,
        listed(),
        part<HTMLSelectElement>('kept').value,
        part<HTMLInputElement>('name').value,
        JSON.parse(items['civ.personalities'] ?? 'null'),
        part('delete').disabled,
        row().querySelector('[role=status]')!.textContent,
      ],
      [
        false,
        ['Choose one…', 'Hawk'],
        'Hawk',
        'Hawk',
        [{ name: 'Hawk', code: 'Aggression+4 Nerve-1' }],
        false,
        'Kept.',
      ]
    );

    move(view.dials()[0]!.input, -5);
    await settle();

    const moved = part<HTMLSelectElement>('kept').value;

    choose(part('kept'), 'Hawk');
    await settle();

    expect(
      `${id}: a dial moved, it's no longer that one; chosen again, every dial goes back to it`,
      [
        moved,
        view.form.seats()[1]!.personality,
        view.dials().map(({ input }) => input.value),
        code().value,
        part<HTMLSelectElement>('kept').value,
      ],
      [
        '',
        { AggressionScale: 0.8, NerveScale: -0.2 },
        // Boldness, left alone, follows Aggression.
        ['4', '4', '-1'],
        'Aggression+4 Nerve-1',
        'Hawk',
      ]
    );

    // Kept elsewhere, with its scales in another order and another spelling: it's still that one.
    items['civ.personalities'] = JSON.stringify([
      { name: 'Hawk', code: 'nerve-1 AggressionScale4' },
    ]);
    choose(part('kept'), 'Hawk');
    await settle();

    expect(
      `${id}: one whose code has its scales in another order is still the one chosen`,
      [part<HTMLSelectElement>('kept').value, part('delete').disabled],
      ['Hawk', false]
    );

    items['civ.personalities'] = JSON.stringify([
      { name: 'Hawk', code: 'Aggression+4 Nerve-1' },
    ]);

    const copied: string[] = [],
      clipboard = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        clipboard: {
          writeText: async (text: string) => void copied.push(text),
        },
      },
    });
    click(part('copy'));
    await settle();

    const told = row().querySelector('[role=status]')!.textContent;

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {},
    });
    click(part('copy'));
    await settle();

    const link = part<HTMLInputElement>('link'),
      byHand = row().querySelector('[role=status]')!.textContent ?? '';

    if (clipboard !== undefined) {
      Object.defineProperty(globalThis, 'navigator', clipboard);
    }

    expect(
      `${id}: its link is copied with its name, and shown where it can't be`,
      [
        copied.map(personalityFromLink),
        told,
        [byHand, link.hidden, link.value === copied[0]],
      ],
      [
        [{ name: 'Hawk', code: 'Aggression+4 Nerve-1' }],
        'Link copied. Whoever opens it can keep this personality.',
        ['Copy this link:', false, true],
      ]
    );

    choose(
      code(),
      personalityLink('https://civ.one/', {
        name: 'Dove',
        code: 'Aggression-5',
      })
    );
    await settle();

    expect(
      `${id}: a link put in as a code is read, and its name with it`,
      [
        view.form.seats()[1]!.personality,
        code().value,
        part<HTMLInputElement>('name').value,
        part('keep').disabled,
      ],
      [{ AggressionScale: -1 }, 'Aggression-5', 'Dove', false]
    );

    choose(
      code(),
      personalityLink('https://civ.one/', {
        name: 'Hawk',
        code: 'Aggression-4',
      })
    );
    await settle();

    const another = part<HTMLInputElement>('name').value;

    // One of a scale these rules don't have: the seat, the list and the name stay as they were.
    items['civ.personalities'] = JSON.stringify([
      { name: 'Hawk', code: 'Aggression+4 Nerve-1' },
      { name: 'Seer', code: 'Aggression+5 Foresight+3' },
    ]);
    // Listed once the seats are drawn again.
    click(view.toggles()[1]!);
    await settle();
    click(view.toggles()[1]!);
    await settle();
    choose(part('kept'), 'Seer');
    await settle();

    expect(
      `${id}: a link's name that's one of yours already is numbered; one kept that can't be read changes nothing, and says why`,
      [
        another,
        part<HTMLSelectElement>('kept').value,
        part<HTMLInputElement>('name').value,
        view.form.seats()[1]!.personality,
        code().value,
        problem(),
      ],
      [
        'Hawk 2',
        '',
        'Hawk 2',
        { AggressionScale: -0.8 },
        'Aggression-4',
        'Not understood: Foresight+3',
      ]
    );
    items['civ.personalities'] = JSON.stringify([
      { name: 'Hawk', code: 'Aggression+4 Nerve-1' },
    ]);

    // A name typed stays while another seat's dials are opened and shut.
    named('Falcon');
    click(view.toggles()[1]!);
    await settle();
    click(view.toggles()[1]!);
    await settle();

    expect(
      `${id}: a name typed stays while the seats are drawn again`,
      part<HTMLInputElement>('name').value,
      'Falcon'
    );

    // Deleted, once asked.
    choose(part('kept'), 'Hawk');
    await settle();

    // Two alike: each is told from the other by its name.
    named('Zebra');
    click(part('keep'));
    await settle();

    expect(
      `${id}: one kept that's like another is the one chosen`,
      [listed(), part<HTMLSelectElement>('kept').value],
      [['Choose one…', 'Hawk', 'Zebra'], 'Zebra']
    );

    const deleteIt = async (): Promise<void> => {
      click(part('delete'));
      await settle();

      const asking = Array.from(document.querySelectorAll('dialog, .window'))
        // The latest: the other interface's stays in the page, shut.
        .reverse()
        .find((element) =>
          (element.textContent ?? '').includes('Delete the personality')
        )!;

      click(
        Array.from(asking.querySelectorAll('footer button')).find(
          (button) => !(button.textContent ?? '').includes('ancel')
        )!
      );
      await settle();
    };

    // A link to one of two alike is the one of its name.
    choose(
      code(),
      personalityLink('https://civ.one/', {
        name: 'Hawk',
        code: 'Aggression+4 Nerve-1',
      })
    );
    await settle();

    const linkedTo = part<HTMLSelectElement>('kept').value;

    choose(part('kept'), 'Zebra');
    await settle();
    named('Quagga');
    await deleteIt();

    expect(
      `${id}: a link to one of two alike chooses it by name; deleting one leaves a name being typed`,
      [linkedTo, listed(), part<HTMLInputElement>('name').value],
      ['Hawk', ['Choose one…', 'Hawk'], 'Quagga']
    );
    choose(part('kept'), 'Hawk');
    await settle();
    full = true;
    await deleteIt();

    expect(
      `${id}: one the browser won't let go of is still there, and it says so`,
      [
        listed(),
        part<HTMLSelectElement>('kept').value,
        row().querySelector('[role=status]')!.textContent,
      ],
      [
        ['Choose one…', 'Hawk'],
        'Hawk',
        'It couldn’t be deleted: this browser won’t keep the change.',
      ]
    );
    full = false;
    await deleteIt();

    expect(
      `${id}: one deleted, once asked, is gone from the list, and the seat stands where it did`,
      [listed(), items['civ.personalities'], view.form.seats()[1]!.personality],
      [['Choose one…'], '[]', { AggressionScale: 0.8, NerveScale: -0.2 }]
    );

    delete (globalThis as { localStorage?: unknown }).localStorage;
    choose(code(), '');
    await settle();

    if (was !== undefined) {
      choose(code(), personalityCode(was, SCALES, 5));
      await settle();
    }

    // Set again, then closed: it stays the seat's, and marked.
    move(view.dials()[1]!.input, -2);
    await settle();
    click(view.toggles()[0]!);
    await settle();

    expect(
      `${id}: closed again, the seat keeps its place and its mark`,
      [
        view.rows().length,
        view.toggles()[0]!.hasAttribute('data-set'),
        view.form.seats()[1]!.personality,
      ],
      [seats, true, { BoldnessScale: -0.4 }]
    );

    // Made a person's and a computer's again: its dials are shut, and its places gone.
    click(view.toggles()[0]!);
    await settle();

    const kind = (index: number, value: string): void => {
      const row = view.rows()[index]!,
        radio = row.querySelector<HTMLInputElement>(
          `input[type=radio][value=${value}]`
        ),
        select = row.querySelector<HTMLSelectElement>('select[name=kind]');

      if (radio) {
        radio.checked = true;
        radio.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        choose(select!, value);
      }
    };

    // The person's seat first, as only one can be a person's.
    kind(0, 'computer');
    await settle();
    kind(1, 'human');
    await settle();

    expect(
      `${id}: made a person's, the seat has no button or dials`,
      [
        view.rows()[1]!.querySelector('[name=personality]'),
        view.dials().length,
      ],
      [null, 0]
    );

    kind(1, 'computer');
    await settle();
    kind(0, 'human');
    await settle();

    expect(
      `${id}: a computer's again, its dials are shut and its places gone`,
      [
        view.rows()[1]!.querySelector('[name=personality]') === null,
        view.dials().length,
        view.form.seats()[1]!.personality ?? null,
      ],
      [false, 0, null]
    );
  }

  // Straight from the setup: a seat made a person's stands nowhere of its own.
  const data = await requestSetupData(fakeWorker().transport),
    setup = new GameSetup(data, {
      seats: [
        { kind: 'computer', name: '' },
        { kind: 'computer', name: '' },
      ],
    });

  expect(
    "a code: only the scales with a place, the middle as +0; read back by any spelling, and what it can't read",
    [
      personalityCode({ B: -0.4, A: -0 }, ['A', 'B', 'C'], 5),
      personalityFromCode('a+5;BScale-07  C3 D+1 A+ +2', ['A', 'B', 'C'], 5),
    ],
    [
      'A+0 B-2',
      { places: { A: 1, B: -1, C: 0.6 }, unknown: ['D+1', 'A+', '+2'] },
    ]
  );
  expect(
    'groups straight from the setup, and one whose leader itself follows is listed alone',
    [
      setup.leaderScaleGroups(),
      new GameSetup({
        ...data,
        leaderScales: ['A', 'B', 'C'],
        leaderFollows: { B: ['A'], C: ['B'] },
      }).leaderScaleGroups(),
    ],
    [
      [['AggressionScale', 'BoldnessScale'], ['NerveScale']],
      [['A', 'B'], ['C']],
    ]
  );

  setup.setPlace(setup.seats[0]!, 'AggressionScale', 0.2);
  setup.setPlace(setup.seats[0]!, 'BoldnessScale', 7);

  expect('a place past the ends isn’t taken', setup.seats[0]!.personality, {
    AggressionScale: 0.2,
  });

  setup.setKind(setup.seats[0]!, 'human');

  expect(
    'a seat made a person’s loses its places, and sends none',
    [
      setup.seats[0]!.personality,
      'personality' in (setup.seatsPayload()[0] as object),
    ],
    [undefined, false]
  );

  // Held to the points there are (#2361), with a fourth scale, as three at their ends are all there is to spend.
  SCALES.push('LearningScale');

  for (const Setup of [GameSetupForm, GameSetupWindow] as Asked[]) {
    const id = Setup === GameSetupForm ? 'form' : 'window',
      held: { [key: string]: string } = {};

    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (key: string) => held[key] ?? null,
      setItem: (key: string, value: string) => void (held[key] = value),
    };

    const view = await open(Setup);

    click(view.toggles()[0]!);
    click(view.toggles()[1]!);
    await settle();

    const part = <T extends Element = HTMLInputElement>(name: string): T =>
        view.element.querySelector<T>(`[name=personality-${name}]`)!,
      // What's said of the points, for the first seat with its dials open.
      said = (): (string | boolean | null)[] => {
        const points = view.element.querySelector('.setup-personality-points')!,
          spent = points.querySelector('.spent')!;

        return [
          spent.textContent,
          spent.hasAttribute('data-over'),
          points.querySelector('.problem')!.textContent,
        ];
      },
      dial = (scale: string) =>
        view.dials().find((each) => each.scale === scale)!,
      tick = async (on: boolean): Promise<void> => {
        part('limit').checked = on;
        part('limit').dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
      };

    choose(part('code'), 'Aggression+5 Nerve-5 Boldness+5 Learning+4');
    await settle();

    // linkedom reads a box's tick from its attribute only, which is how it's drawn.
    const free = [...said(), part('limit').hasAttribute('checked')];

    await tick(true);

    expect(
      `${id}: what the dials cost is shown; held to what there is, one already past it says by how much, and keeps its places`,
      [
        free,
        said(),
        held['civ.personality-limit'],
        Array.from(
          view.element.querySelectorAll<HTMLInputElement>(
            '[name=personality-limit]'
          )
        ).map((box) => box.hasAttribute('checked')),
        view.form.seats()[1]!.personality?.LearningScale,
      ],
      [
        ['Points: 33', false, '', false],
        ['Points: 33 of 27, 6 too many', true, ''],
        'true',
        [true, true],
        0.8,
      ]
    );

    move(dial('BoldnessScale').input, 3);
    await settle();

    const back = said();

    move(dial('LearningScale').input, 5);
    await settle();

    expect(
      `${id}: it comes back within them, and then a dial stops where they run out, and says so`,
      [
        back,
        said(),
        dial('LearningScale').input.value,
        dial('LearningScale').input.getAttribute('aria-valuetext'),
      ],
      [
        ['Points: 28 of 27, 1 too many', true, ''],
        [
          'Points: 28 of 27, 1 too many',
          true,
          'Not enough points left for that.',
        ],
        '4',
        '4 of 5 towards More. Points: 6',
      ]
    );

    choose(part('code'), 'Aggression+5 Nerve-5 Boldness+5');
    await settle();
    move(dial('LearningScale').input, 2);
    await settle();

    expect(
      `${id}: with none left, a dial left to its leader stays so`,
      [said(), dial('LearningScale').unset, part('code').value],
      [
        ['Points: 27 of 27', false, 'Not enough points left for that.'],
        true,
        'Aggression+5 Nerve-5 Boldness+5',
      ]
    );

    choose(part('code'), 'Aggression+5 Nerve-5 Boldness+5 Learning-1');
    await settle();

    expect(
      `${id}: a code that costs more than there is isn't put in, and says what it costs`,
      [
        part('code').getAttribute('aria-invalid'),
        view.element.querySelector('.setup-personality-code .problem')!
          .textContent,
        view.form.seats()[1]!.personality?.LearningScale,
      ],
      [
        'true',
        'Costs 28 points, and there are 27. Untick “Stay within 27” to use it.',
        undefined,
      ]
    );

    await tick(false);

    expect(
      `${id}: no longer held to them, it is, without putting it in again`,
      [said(), part('code').value, held['civ.personality-limit']],
      [
        ['Points: 28', false, ''],
        'Aggression+5 Nerve-5 Boldness+5 Learning-1',
        'false',
      ]
    );

    // Hammurabi stands at Friendly, so a dial left to him does, for nothing.
    choose(
      view.rows()[1]!.querySelector('select[name=civilization]')!,
      'Babylonian'
    );
    choose(part('code'), 'Nerve-5 Boldness+5 Learning+5');
    await settle();
    await tick(true);

    const leader = dial('AggressionScale').input.value;

    move(dial('AggressionScale').input, -4);
    await settle();

    expect(
      `${id}: with none left, a dial moved back from where its leader stands goes to the middle, which is free`,
      [leader, dial('AggressionScale').input.value, part('code').value],
      ['-5', '0', 'Aggression+0 Nerve-5 Boldness+5 Learning+5']
    );

    // One kept, and a link, that cost too much: neither is put in, and the list goes back to what the seat has.
    held['civ.personalities'] = JSON.stringify([
      { name: 'Dear', code: 'Aggression+1 Nerve-5 Boldness+5 Learning+5' },
    ]);
    await tick(true);
    // With a code already refused in the field, which isn't what the seat has.
    choose(part('code'), 'Aggression+2 Nerve-5 Boldness+5 Learning+5');
    await settle();
    choose(part<HTMLSelectElement>('kept'), 'Dear');
    await settle();

    const kept = [
      part<HTMLSelectElement>('kept').value,
      part('code').value,
      view.element.querySelector('.setup-personality-code .problem')!
        .textContent,
    ];

    choose(
      part('code'),
      'https://civ.one/#personality=Aggression%2B1+Nerve-5+Boldness%2B5+Learning%2B5&name=Dearer'
    );
    await settle();

    expect(
      `${id}: nor is one kept put in that costs too much, or one from a link`,
      [
        kept,
        part('code').getAttribute('aria-invalid'),
        view.form.seats()[1]!.personality?.AggressionScale,
      ],
      [
        [
          '',
          'Aggression+0 Nerve-5 Boldness+5 Learning+5',
          'Costs 28 points, and there are 27. Untick “Stay within 27” to use it.',
        ],
        'true',
        0,
      ]
    );
    await tick(false);
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL ${NAME} (${failures.length} of ${checks} checks)\n  ${failures
        .slice(0, 20)
        .join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS ${NAME} (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL ${NAME}: ${error.stack ?? error}\n`);
  process.exit(1);
});
