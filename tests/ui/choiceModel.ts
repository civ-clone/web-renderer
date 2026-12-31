// What a list the engine asks the player to choose from says and offers (#2183). No page is needed: `choiceHandler` and
//  `choiceLists` have it shown and answered.

import { choiceModel, isTalks } from '@civ-clone/ui-client/lib/choiceModel';
import type {
  ChoiceModel,
  ListModel,
} from '@civ-clone/ui-client/lib/choiceModel';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import i18next from 'i18next';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', () => {
  if (!finished) {
    process.stderr.write('FAIL choiceModel: stopped before the end\n');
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

const choicesOf = (...names: string[]) =>
    names.map((name) => ({ id: `id-${name}`, value: { _: name } })),
  listOf = (model: ChoiceModel): ListModel => {
    if (model.kind !== 'list') {
      throw new Error(`A list was expected, not ${model.kind}.`);
    }

    return model;
  },
  // An answer in the talks, by the player `by`.
  answerBy = (by: string | undefined, id: string) => ({
    id,
    value: { _: 'Resolution', __: ['Resolution'], by: { id: by } },
  });

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');
  // The names of civilizations are the page's.
  i18next.addResource('en', 'civilization', 'Roman.plural', 'Romans');

  const civilizations = { key: 'choose-civilization', data: null },
    peoples = listOf(
      choiceModel(
        { ...civilizations, choices: choicesOf('Roman', 'Aztec', 'Zulu') },
        () => 0.5
      )
    );

  expect(
    'Random comes first among the civilizations, and is answered with one of those offered; any other with itself',
    [
      peoples.rows.map(({ value }) => value),
      peoples.answer('@random'),
      peoples.answer('id-Zulu'),
      peoples.preselected,
    ],
    [
      ['@random', 'id-Roman', 'id-Aztec', 'id-Zulu'],
      'id-Aztec',
      'id-Zulu',
      null,
    ]
  );
  expect(
    'but not with only one to be',
    listOf(
      choiceModel({ ...civilizations, choices: choicesOf('Roman') })
    ).rows.map(({ value }) => value),
    ['id-Roman']
  );

  const levels = listOf(
    choiceModel({
      key: 'choose-difficulty',
      choices: choicesOf('Chieftain', 'Warlord', 'Prince', 'King'),
    })
  );

  expect(
    'the difficulty levels have Prince preselected, and each says which to remember',
    [
      levels.preselected,
      levels.difficultyOf('id-King'),
      levels.difficultyOf('nothing'),
      peoples.difficultyOf('id-Roman'),
      levels.offersAdvances,
    ],
    ['id-Prince', 'King', null, null, false]
  );

  const advances = listOf(
    choiceModel({
      key: 'diplomacy.exchange-knowledge',
      choices: choicesOf('Alphabet', 'Pottery'),
    })
  );

  expect(
    'only a list of advances says which each row is',
    [
      advances.offersAdvances,
      advances.advanceOf('id-Pottery'),
      advances.advanceOf('nothing'),
      peoples.advanceOf('id-Roman'),
    ],
    [true, 'Pottery', null, null]
  );
  const escape = listOf(
    choiceModel({
      key: 'capture-city.palace-escape',
      choices: [{ id: 'yes', value: true }],
    })
  );

  expect(
    'a plain value is a choice too, and is never an advance or a level',
    [
      escape.rows.map(({ value }) => value),
      escape.advanceOf('yes'),
      escape.difficultyOf('yes'),
    ],
    [['yes'], null, null]
  );

  expect(
    'what a list says: its title, its first row, and the button with that chosen',
    [peoples, levels, escape].map(({ rows, title }) => [
      title,
      rows[0]?.label,
      rows[0]?.primary,
    ]),
    [
      ['Choose your civilization', 'Random', 'Play as a random civilization'],
      ['Difficulty level', 'Chieftain (easiest)', 'Play at Chieftain level'],
      ['Capital captured', 'Yes, move the Palace', 'Yes, move the Palace'],
    ]
  );
  expect(
    'and the question over it',
    levels.body,
    'This game was saved before there were difficulty levels. Which level should it be played at?'
  );

  const vote = listOf(
    choiceModel({
      key: 'united-nations.vote',
      choices: [
        {
          id: 'them',
          value: { _: 'Player', civilization: { _: 'Roman' } },
        },
        { id: 'none', value: null },
      ],
    })
  );

  expect(
    'none of the others can be a choice, and says so',
    vote.rows.map(({ label, value }) => [value, label]),
    [
      ['them', 'The Romans'],
      ['none', 'Nobody'],
    ]
  );

  const election = listOf(
    choiceModel({
      key: 'united-nations.hold-election',
      choices: [
        { id: 'no', value: false },
        { id: 'yes', value: true },
      ],
    })
  );

  expect(
    'whether to call a vote at all is asked in words, not now first',
    [election.title, ...election.rows.map(({ primary }) => primary)],
    ['Call a United Nations vote?', 'Not now', 'Call the vote']
  );
  expect(
    'and an advance that comes free is one of a list of advances',
    listOf(
      choiceModel({
        key: 'research.free-advance',
        choices: choicesOf('Alphabet', 'Pottery'),
      })
    ).advanceOf('id-Pottery'),
    'Pottery'
  );

  const talk = (...choices: ReturnType<typeof answerBy>[]) => {
    const model = choiceModel({ key: 'negotiation.next-step', choices });

    return model.kind === 'talks'
      ? [model.us?.id ?? null, model.negotiation]
      : model.kind;
  };

  expect(
    'in the talks, the answers are ours where they’re all one player’s',
    [
      talk(answerBy('a', '1'), answerBy('a', '2')),
      talk(answerBy('a', '1'), answerBy('b', '2')),
      talk(answerBy(undefined, '1'), answerBy(undefined, '2')),
      talk(),
    ],
    [
      ['a', null],
      [null, null],
      [null, null],
      [null, null],
    ]
  );
  const said = { _: 'Negotiation', interactions: [] },
    step = choiceModel({
      key: 'negotiation.next-step',
      choices: [answerBy('a', '1')],
      data: said,
    });

  expect(
    'and what’s been said so far is there to show',
    step.kind === 'talks' && step.negotiation,
    said
  );
  expect(
    'and a choice made along the way is part of them, a city taken isn’t',
    [
      'negotiation.next-step',
      'diplomacy.exchange-knowledge',
      'capture-city.steal-advance',
    ].map(isTalks),
    [true, true, false]
  );

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL choiceModel (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS choiceModel (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL choiceModel: ${error?.stack ?? error}\n`);
  process.exit(1);
});
