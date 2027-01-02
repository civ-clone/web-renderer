// A notice told as a story (#2475): what a plugin brings for a topic (its colours, its seal, its pictures) is found by
//  how the topic begins; the panel shows each part there is as text, and drops a picture that can't be had; the window is
//  dressed in the style's colours, or left in the interface's; and an objective's notice is one, with its own words and
//  its facts as they are when it's opened.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import './lib/dom';
import './lib/interfaces';
import './lib/artPacks';

import { Player, PlayerObjective } from '@civ-clone/ui-protocol/types';
import {
  StoryStyle,
  storyPicture,
  storyStyle,
  storyStyles,
} from '@civ-clone/ui-client/lib/stories';
import { noticeStories, storyOf } from '@civ-clone/ui-client/lib/noticeStories';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { Notice } from '@civ-clone/ui-client/game/Notices';
import { Notification } from '@civ-clone/ui-client/game/NotificationQueue';
import { PlayerActionBehaviourContext } from '@civ-clone/ui-client/lib/builtInActions';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import bundledFile from '@civ-clone/ui-platform/lib/bundledFile';
import i18next from 'i18next';
import { join } from 'path';
import { readFileSync } from 'fs';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import { objectiveStory } from '../../packages/client/lib/objectives';
import openNotice from '../../packages/client/lib/builtInActions/notice';
import fetchStoryPictures from '@civ-clone/ui-client/lib/storyPictures';
import followObjectives from '@civ-clone/ui-client/game/ObjectivesFollow';
import { openReport } from '@civ-clone/ui-client/lib/reports';
import storyPanel from '@civ-clone/ui-component-story/storyPanel';
import { tell } from '@civ-clone/ui-client/lib/messages';

const failures: string[] = [];
let checks = 0,
  finished = false;

// A suite that never reaches its checks must not pass by exiting 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL stories: stopped after ${checks} checks\n`);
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

const settle = () => new Promise((resolve) => setTimeout(resolve, 0)),
  open = (): HTMLElement[] =>
    Array.from(
      document.querySelectorAll<HTMLElement>(
        'dialog.window:not(.ui-window-ghost)'
      )
    ),
  said = (within: Element, selector: string): (string | undefined)[] =>
    Array.from(within.querySelectorAll(selector)).map(({ textContent }) =>
      textContent?.trim()
    ),
  refused = (register: () => unknown): string | null => {
    try {
      register();

      return null;
    } catch (error) {
      return (error as Error).message;
    }
  };

const objective = (given: Partial<PlayerObjective> = {}): PlayerObjective => ({
  id: 'fixture-take-ye',
  group: 'fixture',
  status: 'active',
  condition: {
    type: 'all-of',
    conditions: [
      { type: 'city-held', name: 'Ye <b>' },
      { type: 'city-held', name: 'Nanpi' },
    ],
  } as unknown as PlayerObjective['condition'],
  progress: { current: 1, target: 2 },
  requires: [],
  reward: { gold: 1500 },
  endsGame: null,
  completedTurn: null,
  failedTurn: null,
  ...given,
});

const parts = [
  { current: 1, target: 1 },
  { current: 0, target: 1 },
];

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');
  i18next.addResources('en', 'default', {
    'Objectives.fixture-take-ye.title': 'Take Ye',
    'Objectives.fixture-take-ye.story': 'The brothers are at war.\n\nTake Ye.',
    'Objectives.fixture-take-ye.completed': 'Ye <i>has</i> fallen.',
  });

  const colours = { paper: '#ece0c4', ink: '#2a221c', accent: '#9e2b1e' },
    style: StoryStyle = {
      topics: ['objective/fixture-'],
      colours,
      seal: { text: '魏', lang: 'zh-Hant' },
      pictures: {
        'objective/fixture-take-ye': { src: './siege-A1.jpg' },
        'objective/fixture-take-ye/failed': { src: 'data:image/png;base64,AA' },
      },
    };

  // What a plugin brings.
  {
    const scope = new GameScope(),
      nearer: StoryStyle = { topics: ['objective/fixture-take-'] };

    expect(
      'with no style there is neither one nor a picture for a topic',
      [storyStyle('objective/a'), storyPicture('objective/a')],
      [null, null]
    );

    scope.register(storyStyles, 'fixture', style);
    expect(
      'a style is found by how a topic begins, and for no other topic',
      [
        storyStyle('objective/fixture-take-ye/story') === style,
        storyStyle('wonder/fixture-take-ye'),
        storyStyle('objective/other'),
      ],
      [true, null, null]
    );
    expect(
      'a picture is the topic’s own, or the nearest above it’s, and no object’s own property is taken for one',
      [
        storyPicture('objective/fixture-take-ye/story')?.src,
        storyPicture('objective/fixture-take-ye/failed')?.src,
        storyPicture('objective/fixture-take-yes'),
        storyPicture('constructor'),
        storyPicture(''),
      ],
      ['dist/siege-A1.jpg', 'data:image/png;base64,AA', null, null, null]
    );

    scope.register(storyStyles, 'nearer', nearer);
    expect(
      'where two suit a topic the longer beginning has it, and the other’s picture is still there for it',
      [
        storyStyle('objective/fixture-take-ye/story') === nearer,
        storyStyle('objective/fixture-hold') === style,
        storyPicture('objective/fixture-take-ye/story')?.src,
      ],
      [true, true, 'dist/siege-A1.jpg']
    );
    scope.dispose();
    expect(
      'and all of it goes with the game',
      storyStyle('objective/fixture-take-ye'),
      null
    );

    const check = (given: unknown) =>
      refused(() => storyStyles.register('odd', given as StoryStyle));

    expect(
      'a style that isn’t one is refused',
      [
        check(null),
        check({ topics: [] }),
        check({ topics: ['a'], colours: { paper: 'red' } }),
        check({ topics: ['a'], seal: { text: '' } }),
        check({ topics: ['a'], pictures: { a: {} } }),
      ],
      [
        'odd must say what topics it is for.',
        'odd must say what topics it is for.',
        'odd’s colours must be a paper, an ink and an accent.'.replace(
          '’',
          "'"
        ),
        "odd's seal must say something.",
        "odd's pictures must each have an image's address.",
      ]
    );
  }

  expect(
    'a file the build wrote is found beside its scripts, and any other address is as it was',
    [
      bundledFile('./siege-A1.jpg'),
      bundledFile('data:image/png;base64,AA'),
      bundledFile('https://example.test/a.jpg'),
    ],
    [
      'dist/siege-A1.jpg',
      'data:image/png;base64,AA',
      'https://example.test/a.jpg',
    ]
  );

  // The panel on its own.
  {
    const bare = storyPanel({ heading: 'A <b>heading</b>', text: ['One'] }),
      full = storyPanel({
        kicker: 'A & B',
        heading: 'All',
        text: ['One <i>', 'Two'],
        picture: { src: 'a.jpg', alt: 'Ships' },
        seal: { text: '吳', lang: 'zh-Hant' },
        checks: [
          { text: '2/2 <b>', done: true },
          { text: 'Wait', done: false },
        ],
        facts: [{ label: 'Reward', value: '5 <gold>' }],
      }),
      image = full.querySelector('img')!;

    expect(
      'the panel has only the parts it’s given, each as text',
      [
        said(bare, '.story-heading'),
        bare.querySelector('figure, .story-kicker, .story-seal, ul, dl'),
        said(full, '.story-kicker, .story-heading, .story-text p, dt, dd'),
        image.getAttribute('src'),
        image.getAttribute('alt'),
        full.querySelector('.story-seal')?.getAttribute('lang'),
        full.querySelector('.story-seal')?.getAttribute('aria-hidden'),
        said(full, '.story-checks li'),
        Array.from(full.querySelectorAll('.check-mark')).map((mark) => [
          mark.classList.contains('checked'),
          mark.getAttribute('aria-label'),
        ]),
      ],
      [
        ['A <b>heading</b>'],
        null,
        ['A & B', 'All', 'One <i>', 'Two', 'Reward', '5 <gold>'],
        'a.jpg',
        'Ships',
        'zh-Hant',
        'true',
        ['2/2 <b>', 'Wait'],
        [
          [true, 'Done'],
          [false, 'To do'],
        ],
      ]
    );

    // What it leads to, each a button: one that's locked can't be chosen.
    const chosen: string[] = [],
      leading = storyPanel({
        heading: 'All',
        text: [],
        choices: (['done', 'open', 'locked'] as const).map((state) => ({
          label: `${state} <b>`,
          ...(state === 'open' ? { detail: 'A line <i>' } : {}),
          state,
          choose: () => void chosen.push(state),
        })),
      }),
      choices = Array.from(
        leading.querySelectorAll<HTMLButtonElement>('.story-choice')
      );

    choices.forEach((one) => one.click());
    expect(
      'what a story leads to is buttons, each saying how it stands, and only those not locked can be chosen, though each can be come to',
      [
        said(leading, '.story-choice-name, .story-choice-detail'),
        choices.map((one) => [
          one.querySelector('[role=img]')?.getAttribute('aria-label'),
          one.getAttribute('aria-disabled'),
          // Come to with the keyboard, locked or not.
          one.disabled,
        ]),
        chosen,
      ],
      [
        ['done <b>', 'open <b>', 'A line <i>', 'locked <b>'],
        [
          ['Done', null, false],
          ['To do', null, false],
          ['Locked', 'true', false],
        ],
        ['done', 'open'],
      ]
    );

    const warn = console.warn,
      warned: unknown[] = [];

    console.warn = (...what: unknown[]) => void warned.push(what[0]);
    image.dispatchEvent(new Event('error'));
    console.warn = warn;
    expect(
      'and a picture that can’t be had goes, with the rest as it was, and is said',
      [full.querySelector('figure'), said(full, '.story-heading'), warned],
      [null, ['All'], ["A story's picture couldn't be shown: a.jpg"]]
    );
  }

  // An objective as a story.
  const told = (key: string, given?: Partial<PlayerObjective>) =>
    objectiveStory({ key, data: { objective: 'fixture-take-ye' } }, [
      objective(given),
    ]);

  expect(
    'an objective to do is told with the cities it asks for, how far along it is and what it’s worth',
    told('Objective.active'),
    {
      topic: 'objective/fixture-take-ye/story',
      kicker: 'New objective',
      heading: 'Take Ye',
      text: 'The brothers are at war.\n\nTake Ye.',
      facts: [
        { label: 'Cities', value: 'Ye <b>, Nanpi' },
        { label: 'Progress', value: '1 of 2' },
        {
          label: 'Reward',
          value: '1,500 gold',
          picture: { yield: 'Gold' },
        },
      ],
    }
  );
  expect(
    'one done says its reward alone, one failed nothing, by its title where it has no words, and one opened late says how it stands now',
    [
      told('Objective.completed', { status: 'complete' })?.facts?.map(
        ({ label }) => label
      ),
      told('Objective.failed', { status: 'failed' }),
      told('Objective.active', { status: 'complete' })?.facts?.map(
        ({ label }) => label
      ),
      told('Objective.active', { status: 'failed' })?.facts,
    ],
    [
      ['Reward'],
      {
        topic: 'objective/fixture-take-ye/failed',
        kicker: 'Objective failed',
        heading: 'Take Ye',
        text: 'Take Ye',
        facts: [],
      },
      ['Reward'],
      [],
    ]
  );
  expect(
    'no other notice is one, nor one about an objective the player hasn’t got, whatever its data is',
    [
      objectiveStory({ key: 'City.captured', data: {} }, [objective()]),
      objectiveStory({ key: 'constructor', data: {} }, [objective()]),
      objectiveStory(
        { key: 'Objective.active', data: { objective: 'not-mine' } },
        [objective()]
      ),
      objectiveStory({ key: 'Objective.active' } as unknown as Notification, [
        objective(),
      ]),
    ],
    [null, null, null, null]
  );

  // Told by whoever says a notice is one.
  {
    const scope = new GameScope(),
      errors: unknown[] = [],
      error = console.error,
      context = {} as Parameters<typeof storyOf>[1],
      notification = { key: 'a' } as unknown as Notification;

    console.error = (...what: unknown[]) => void errors.push(what[0]);
    scope.register(noticeStories, 'fails', () => {
      throw new Error('no');
    });
    scope.register(noticeStories, 'passes', () => null);
    scope.register(noticeStories, 'tells', () => ({ topic: 'a/b' }));

    const story = storyOf(notification, context);

    scope.dispose();
    console.error = error;
    expect(
      'a teller that fails is said and passed over, and with none a notice is plain',
      [story, errors, storyOf(notification, context)],
      [{ topic: 'a/b' }, ["fails couldn't tell a notice as a story:"], null]
    );
  }

  // Fetched before they're told.
  {
    const scope = new GameScope(),
      make = document.createElement.bind(document),
      made: HTMLElement[] = [],
      asked = (): (string | null)[][] =>
        made
          .splice(0)
          .map((image) => [
            image.getAttribute('src'),
            image.getAttribute('fetchpriority'),
          ]);

    scope.register(storyStyles, 'fixture', {
      topics: ['objective/fetched-'],
      pictures: Object.fromEntries(
        ['now', 'now/completed', 'later', 'lost'].map((step) => [
          `objective/fetched-${step}`,
          { src: `./${step.replace('/', '-')}.jpg` },
        ])
      ),
    });
    document.createElement = ((name: string) => {
      const element = make(name);

      if (name === 'img') {
        made.push(element);
      }

      return element;
    }) as typeof document.createElement;

    let player = {
        id: 'Player-1',
        objectives: [
          objective({ id: 'fetched-later', status: 'locked' }),
          objective({ id: 'fetched-now' }),
        ],
      } as unknown as Player,
      update = (): void => {};

    const followed = followObjectives(scope, {
        player: () => player,
        onUpdated: (listener) => {
          update = listener;

          return () => {};
        },
        notify: () => {},
        open: () => {},
        fresh: () => false,
        observing: false,
      }),
      atStart = asked();

    followed.begin();
    update();

    const again = asked();

    fetchStoryPictures(['objective/fetched-later', 'nothing/of-it']);

    const had = asked();

    // One that couldn't be had is asked for again.
    fetchStoryPictures(['objective/fetched-lost']);
    made[0]!.dispatchEvent(new Event('error'));
    fetchStoryPictures(['objective/fetched-lost']);

    const lost = asked().map(([src]) => src);

    document.createElement = make;
    followed.dispose();
    scope.dispose();
    expect(
      'a game’s objectives have their pictures fetched as it starts, each once: what there is to do now first, and the rest behind everything else; one that couldn’t be had is asked for again',
      [atStart, again, had, lost],
      [
        [
          ['dist/now.jpg', 'high'],
          ['dist/now-completed.jpg', 'high'],
          ['dist/later.jpg', 'low'],
        ],
        [],
        [],
        ['dist/lost.jpg', 'dist/lost.jpg'],
      ]
    );
  }

  for (const look of ['classic', 'modern']) {
    applyInterface(look, null);

    const scope = new GameScope(),
      player = {
        id: 'Player-1',
        objectives: [objective()],
      } as unknown as Player,
      notice = (): Notice =>
        ({
          notification: {
            key: 'Objective.active',
            data: {
              objective: 'fixture-take-ye',
              title: 'Take Ye',
              text: 'As it was sent',
            },
          },
          city: null,
          unit: null,
          dismiss: () => {},
        } as unknown as Notice),
      openIt = async (): Promise<HTMLElement> => {
        await openNotice(
          { name: 'Notice', value: notice() } as unknown as Parameters<
            typeof openNotice
          >[0],
          {
            player,
            portal: {},
            transport: {},
            complete: () => {},
          } as unknown as PlayerActionBehaviourContext
        );
        await settle();

        return open().pop()!;
      },
      close = (): void =>
        open().forEach((dialog) =>
          dialog.querySelector<HTMLElement>('button.close')?.click()
        );

    // With nothing that tells it as a story, it's the notice it always was.
    const plain = await openIt();

    expect(
      `an objective’s notice is a plain one where nothing tells it as a story (${look})`,
      [plain.querySelector('.story'), said(plain, '.body p')],
      [null, ['As it was sent']]
    );
    close();

    scope.register(noticeStories, 'objectives', (notification, { player }) =>
      objectiveStory(notification, player.objectives!)
    );

    const undressed = await openIt();

    expect(
      `told as one, with no style, it’s in the interface’s own colours, with no picture or seal, and its window says what kind it is (${look})`,
      [
        said(undressed, 'header h3'),
        said(undressed, '.story-heading'),
        said(undressed, '.story-text p'),
        said(undressed, 'dt'),
        undressed.querySelector('.story-picture, .story-seal, .story-kicker'),
        undressed.classList.contains('story-dressed'),
        undressed.querySelector('dd .yield-icon, dd [class*="icon"]') !== null,
      ],
      [
        ['New objective'],
        ['Take Ye'],
        ['The brothers are at war.', 'Take Ye.'],
        ['Cities', 'Progress', 'Reward'],
        null,
        false,
        true,
      ]
    );
    close();

    scope.register(storyStyles, 'fixture', style);
    // Sent with how far along each part is, as an engine sends it now.
    player.objectives = [objective({ parts })];

    const dressed = await openIt();

    expect(
      `with one, it’s in the style’s colours, with its picture and seal (${look})`,
      [
        dressed.classList.contains('story-dressed'),
        ['paper', 'ink', 'accent'].map((colour) =>
          dressed.style.getPropertyValue(`--story-${colour}`)
        ),
        dressed.querySelector('img')?.getAttribute('src'),
        said(dressed, '.story-seal'),
      ],
      [
        true,
        [colours.paper, colours.ink, colours.accent],
        'dist/siege-A1.jpg',
        ['魏'],
      ]
    );
    expect(
      `and what there is to do is a list to tick, in place of the count (${look})`,
      [
        said(dressed, '.story-checks li'),
        dressed.querySelector('.check-list')?.getAttribute('role'),
        dressed.querySelector('.check-mark')?.getAttribute('aria-label'),
        said(dressed, 'dt'),
      ],
      [['1/2 cities'], 'list', 'To do', ['Cities', 'Reward']]
    );
    close();
    expect(`and closed, it has gone (${look})`, open().length, 0);

    // What's left to fade out as it closes, in the modern interface.
    const ghosts = Array.from(
      document.querySelectorAll<HTMLElement>('.ui-window-ghost.story-dressed')
    );

    expect(
      `and what fades as it goes keeps its colours (${look})`,
      ghosts.map((ghost) => ghost.style.getPropertyValue('--story-paper')),
      look === 'modern' ? [colours.paper] : []
    );

    // Anything else that has a story to tell, answered.
    const answered: string[] = [];

    tell({
      title: 'The first <b>Wonder</b>',
      text: ['It stands.'],
      story: { topic: 'wonder/pyramids' },
      answers: [{ label: 'Go on', does: () => void answered.push('on') }],
    });
    await settle();

    const other = open().pop()!;

    expect(
      `anything can tell one, which is called what its notice is where it says no more (${look})`,
      [said(other, 'header h3'), said(other, '.story-heading')],
      [['The first <b>Wonder</b>'], ['The first <b>Wonder</b>']]
    );
    Array.from(other.querySelectorAll<HTMLElement>('button'))
      .find(({ textContent }) => textContent?.includes('Go on'))!
      .click();
    expect(
      `and it’s answered as any notice is (${look})`,
      [answered, open().length],
      [['on'], 0]
    );
    scope.dispose();

    // The report it leads to, told the same way.
    {
      const game = new GameScope();

      game.register(storyStyles, 'fixture', style);
      player.objectives = [objective({ parts })];

      const followed = followObjectives(game, {
          player: () => player,
          onUpdated: () => () => {},
          notify: () => {},
          open: () => {},
          fresh: () => false,
          observing: false,
        }),
        report = async (): Promise<HTMLElement> => {
          openReport('objectives', {
            player,
            portal: {},
            transport: {},
          } as unknown as Parameters<typeof openReport>[1]);
          await settle();

          return open().pop()!;
        },
        shut = (dialog: HTMLElement): void =>
          dialog.querySelector<HTMLElement>('button.close')?.click(),
        shown = await report();

      expect(
        `the Objectives report is in the same style, with the picture, the seal and the list (${look})`,
        [
          ['lines-report', 'story-window', 'prose-window', 'story-dressed'].map(
            (name) => shown.classList.contains(name)
          ),
          shown.style.getPropertyValue('--story-paper'),
          shown.querySelector('.story img')?.getAttribute('src'),
          said(shown, '.story-seal'),
          said(shown, '.story-heading'),
          said(shown, '.story-text p'),
          said(shown, '.story-checks li'),
          said(shown, '.story-facts dt'),
        ],
        [
          [true, true, true, true],
          colours.paper,
          'dist/siege-A1.jpg',
          ['魏'],
          ['Take Ye'],
          ['The brothers are at war.', 'Take Ye.'],
          ['1/2 cities'],
          ['Cities', 'Reward'],
        ]
      );
      shut(shown);
      player.objectives = [
        objective(),
        objective({ id: 'fixture-take-ye/too' }),
      ];

      const two = await report();

      expect(
        `two told with the same picture show it once (${look})`,
        [
          two.querySelectorAll('.story').length,
          two.querySelectorAll('.story-picture').length,
        ],
        [2, 1]
      );
      shut(two);
      player.objectives = [objective({ status: 'complete', completedTurn: 9 })];

      const done = await report();

      expect(
        `and still is once there is nothing left to do (${look})`,
        [
          done.classList.contains('story-dressed'),
          said(done, '.story-kicker, .story-text p'),
          said(done, '.shown-lines > p, .shown-lines > h4'),
        ],
        [
          true,
          ['Objective completed', 'Ye <i>has</i> fallen.'],
          ['Every objective is done.', 'Completed'],
        ]
      );
      shut(done);
      followed.dispose();
      game.dispose();
    }
  }

  // The style's colours reach everything a window has of its own: what the modern theme works out at the root from a
  //  colour it's given, for its buttons, keys, ticks, title bar and rings, is worked out again from the story's.
  {
    const read = (...path: string[]): string =>
        readFileSync(join(process.cwd(), 'packages', ...path), 'utf8'),
      own = read('component-story', 'styles', '_story.scss').split('\n}\n')[0]!,
      [dressed, header] = own.split('> header {') as [string, string],
      told = (from: string): Set<string> =>
        new Set(
          [...from.matchAll(/(--ui-[a-z-]+[a-z0-9]*):/g)].map(
            ([, name]) => name!
          )
        ),
      again = told(dressed);

    expect(
      'a story’s window is in its style’s colours throughout, the ring round what is chosen too, which on the title bar is the paper’s',
      [
        [
          ...read('interface-modern', 'styles', '_slate.scss').matchAll(
            /(--ui-(?:btn|title-btn|kbd|check|focus|footer)[a-z-]*):([^;]*);/g
          ),
        ]
          .filter(([, , value]) =>
            [...value!.matchAll(/var\((--ui-[a-z0-9-]+)\)/g)].some(([, name]) =>
              again.has(name!)
            )
          )
          .map(([, name]) => name!)
          .filter((name) => !again.has(name)),
        [...header.matchAll(/(--ui-[a-z-]*focus[a-z-]*):\s*([^;]*);/g)].map(
          ([, name, value]) => [name, value!.includes('--story-paper')]
        ),
      ],
      [
        [],
        [
          ['--ui-focus', true],
          ['--ui-btn-focus-outline', true],
          ['--ui-focus-outline', true],
          ['--ui-focus-colour', true],
        ],
      ]
    );
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL stories (${failures.length} of ${checks})\n\n${failures.join(
        '\n\n'
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS stories (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error: unknown) => {
  process.stderr.write(`FAIL stories: ${(error as Error)?.stack ?? error}\n`);
  process.exit(1);
});
