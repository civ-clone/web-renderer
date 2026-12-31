// Personalities kept in this browser and passed on as links (civ-clone/web-renderer#2361): what a name and a code may
//  be, storage that's missing, blocked or holding something else, a link there and back, and the title screen's offer of
//  one opened from its link.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import { document } from './lib/dom';

import {
  cleanPersonalityName,
  forgetPersonality,
  freePersonalityName,
  keepPersonality,
  keptPersonalities,
  keptPersonalitiesSize,
  personalityFromLink,
  personalityLink,
  personalityNameLength,
  PersonalityStorage,
} from '@civ-clone/ui-client/lib/keptPersonalities';
import i18next from 'i18next';
import sharedPersonalityPrompt from '@civ-clone/ui-menus/components/sharedPersonalityPrompt';

const failures: string[] = [];
let checks = 0,
  finished = false;

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL sharedPersonality: stopped before its end\n');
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
  },
  memory = (
    items: { [key: string]: string } = {}
  ): PersonalityStorage & { items: { [key: string]: string } } => ({
    items,
    getItem: (key) => items[key] ?? null,
    setItem: (key, value) => {
      items[key] = value;
    },
  }),
  blocked: PersonalityStorage = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };

const run = async (): Promise<void> => {
  await i18next.init({ lng: 'en', defaultNS: 'default', resources: {} });
  await import('@civ-clone/ui-menus/translations/en');

  {
    const store = memory(),
      from = () => store;

    expect(
      'kept by name, the same name in any case replaced, and forgotten',
      [
        keepPersonality('  Old\n Hawk ', 'Aggression+5', from),
        keepPersonality('Builder', 'Building+5 Army-3', from),
        keepPersonality('old hawk', 'Aggression+4 Boldness+5', from),
        keptPersonalities(from),
        forgetPersonality('BUILDER', from),
        keptPersonalities(from),
      ],
      [
        true,
        true,
        true,
        [
          { name: 'Builder', code: 'Building+5 Army-3' },
          { name: 'old hawk', code: 'Aggression+4 Boldness+5' },
        ],
        true,
        [{ name: 'old hawk', code: 'Aggression+4 Boldness+5' }],
      ]
    );
    expect(
      'nothing is kept without a name or a code',
      [
        keepPersonality('  ', 'Army+1', from),
        keepPersonality('Name', '', from),
        keepPersonality('Name', 'not a code!', from),
        keptPersonalities(from).length,
      ],
      [false, false, false, 1]
    );

    for (let number = 0; number < keptPersonalitiesSize; number++) {
      keepPersonality(`N${number}`, 'Army+1', from);
    }

    expect(
      'past as many as are kept, the oldest goes',
      [
        keptPersonalities(from).length,
        keptPersonalities(from).some(({ name }) => name === 'old hawk'),
      ],
      [keptPersonalitiesSize, false]
    );
  }

  expect(
    'storage that is blocked, missing or holds something else keeps none, and says so',
    [
      keptPersonalities(() => blocked),
      keepPersonality('A', 'Army+1', () => blocked),
      keepPersonality('A', 'Army+1', () => null),
      ...['not JSON', '{"a":1}', 'null'].map((held) =>
        keptPersonalities(() => memory({ 'civ.personalities': held }))
      ),
      keptPersonalities(() =>
        memory({
          'civ.personalities': JSON.stringify([
            null,
            3,
            { name: 'Bad', code: '<b>' },
            { name: '', code: 'Army+1' },
            { name: 'Good', code: 'Army+1', more: 1 },
          ]),
        })
      ),
    ],
    [[], false, false, [], [], [], [{ name: 'Good', code: 'Army+1' }]]
  );

  {
    const long = 'x'.repeat(personalityNameLength + 5),
      store = memory(),
      from = () => store;

    keepPersonality('Hawk', 'Army+1', from);
    keepPersonality('Hawk 2', 'Army+1', from);
    keepPersonality(long, 'Army+1', from);

    expect(
      'a name on one line, no longer than it may be, and a free one numbered',
      [
        cleanPersonalityName('a\u202E\u0000b\t c '),
        cleanPersonalityName(long).length,
        freePersonalityName('hawk', from),
        freePersonalityName('Dove', from),
        freePersonalityName(long, from).length,
        freePersonalityName(long, from).endsWith('x 2'),
      ],
      ['a b c', personalityNameLength, 'hawk 3', 'Dove', 40, true]
    );
  }

  {
    const hawk = { name: 'Élan & “Hawk” #1 + 2', code: 'Aggression+5 Army-3' },
      link = personalityLink('https://civ.one/play/?civ2=1&x#room=abc', hawk);

    expect(
      'a link asks for every scale and nothing else of the page, says it after the #, and is read back',
      [
        link.split('#')[0],
        personalityFromLink(link),
        personalityFromLink(
          personalityLink('https://civ.one/', { ...hawk, name: '' })
        ),
      ],
      ['https://civ.one/play/?leaders=1', hawk, { name: '', code: hawk.code }]
    );
    expect(
      'what isn’t one is none: no #, no code, a game’s room, markup, and one too long',
      [
        '',
        'Aggression+3',
        'https://civ.one/#name=A',
        '#room=abc',
        '#personality=%3Cimg%3E',
        `#personality=${'Army%2B1+'.repeat(100)}Army%2B1`,
      ].map(personalityFromLink),
      [null, null, null, null, null, null]
    );
  }

  // The title screen's offer.
  const store = memory();

  (globalThis as { localStorage?: unknown }).localStorage = store;

  const replaced: unknown[] = [],
    history = {
      state: { leaveGuard: true },
      replaceState: (state: unknown, _: string, to?: string | URL | null) =>
        void replaced.push(to, state),
    },
    at = (search: string, hash: string): HTMLElement | null =>
      sharedPersonalityPrompt({ hash, pathname: '/', search }, history),
    hash = personalityLink('https://civ.one/', {
      name: '<b>Hawk</b> & co',
      code: 'Aggression+5',
    }).replace(/^[^#]*/, ''),
    click = (element: Element): void =>
      void element.dispatchEvent(new Event('click', { bubbles: true })),
    said = (element: Element): string =>
      element.querySelector('span')!.textContent ?? '';

  expect(
    'nothing is offered without a personality in the address, or where every scale isn’t asked for',
    [at('?leaders=1', ''), at('?leaders=1', '#room=abc'), at('', hash)],
    [null, null, null]
  );

  {
    const prompt = at('?leaders=1', hash)!,
      host = document.createElement('div');

    host.append(prompt);

    const before = said(prompt),
      [keep, dismiss] = Array.from(prompt.querySelectorAll('button'));

    click(keep!);

    expect(
      'one is offered by its name, as text; kept, it says so and leaves the address',
      [
        before,
        prompt.querySelector('b'),
        said(prompt),
        prompt.querySelectorAll('button').length,
        keptPersonalities(),
        replaced,
      ],
      [
        'A leader’s personality was shared with you: “<b>Hawk</b> & co”.',
        null,
        'Kept as “<b>Hawk</b> & co”. To use it, customize a new game and open a computer player’s Personality.',
        1,
        [{ name: '<b>Hawk</b> & co', code: 'Aggression+5' }],
        ['/?leaders=1', { leaveGuard: true }],
      ]
    );

    click(dismiss!);
    expect('dismissed, it goes', host.children.length, 0);
  }

  {
    const prompt = at('?leaders=1', '#personality=Army%2B2')!,
      host = document.createElement('div');

    replaced.splice(0);
    host.append(prompt);
    click(prompt.querySelectorAll('button')[1]!);

    expect(
      'one without a name has one to be kept by; dismissed, it isn’t kept, nor asked of again',
      [
        said(prompt),
        keptPersonalities().length,
        replaced,
        host.children.length,
      ],
      [
        'A leader’s personality was shared with you: “Shared leader”.',
        1,
        ['/?leaders=1', { leaveGuard: true }],
        0,
      ]
    );
  }

  {
    (globalThis as { localStorage?: unknown }).localStorage = blocked;
    replaced.splice(0);

    const prompt = at('?leaders=1', hash)!;

    click(prompt.querySelector('button')!);

    expect(
      'where the browser won’t keep it, it says so, and the address still has it',
      [said(prompt).startsWith('This browser won’t keep it.'), replaced],
      [true, []]
    );
  }
};

run().then(
  () => {
    finished = true;

    if (failures.length > 0) {
      console.error(
        `FAIL sharedPersonality (${
          failures.length
        } of ${checks}):\n  ${failures.join('\n  ')}`
      );
      process.exit(1);
    }

    console.log(`PASS sharedPersonality (${checks} checks)`);
  },
  (error) => {
    finished = true;
    console.error('FAIL sharedPersonality', error);
    process.exit(1);
  }
);
