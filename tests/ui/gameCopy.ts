// A copy of the whole game kept in parts (#2128): what a copy writes out is the file it was made of, the changes
//  between two copies take one to the other, and changes that aren't for a copy, or leave it other than they say, are
//  refused whole.

import {
  CopyChanges,
  changesBetween,
  copyOf,
  fileOf,
  isCopyChanges,
  withChanges,
} from '@civ-clone/ui-protocol/lib/gameCopy';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(expected)?.slice(
        0,
        400
      )}\n    actual:   ${JSON.stringify(actual)?.slice(0, 400)}`
    );
  }
};

const entity = (id: string, state: unknown = {}) => ({ id, type: 'T', state }),
  first = {
    format: 2,
    meta: { turn: 1, name: 'a "quoted" name' },
    entities: [
      entity('A-1', { n: 1 }),
      entity('B-1', { text: 'é,]}"' }),
      entity('C-1'),
      entity('D-1'),
    ],
    registries: { units: ['A-1', 'B-1'] },
    opensAs: 'Player-1',
    notices: { 'Player-2': [1] },
  },
  { opensAs, ...shared } = first,
  one = copyOf(first);

expect(
  'a copy writes out the file it was made of, to the letter, but for whose it is to open',
  fileOf(one),
  JSON.stringify(shared)
);
expect(
  'which the reader says',
  JSON.parse(fileOf(one, 'Player-2')).opensAs,
  'Player-2'
);
expect(
  'two copies of the same file have the same fingerprint, whoever it was to open as',
  copyOf(JSON.parse(JSON.stringify({ ...first, opensAs: 'Player-9' })))
    .fingerprint,
  one.fingerprint
);
expect(
  'what isn’t a save is no copy',
  [
    null,
    [],
    {},
    { entities: {} },
    { entities: [{ id: 5 }] },
    { entities: [entity('A-1'), entity('A-1')] },
    { entities: ['A-1'] },
  ].map((file) => {
    try {
      copyOf(file);

      return 'copied';
    } catch (error) {
      return (error as Error).constructor.name;
    }
  }),
  Array(7).fill('TypeError')
);

// A round on: one changed, two gone, some new at the start, in the middle (two in a row) and at the end, a field
//  changed, one gone and one new, and the fields in another order.
const second = {
    format: 2,
    entities: [
      entity('0-new'),
      entity('A-1', { n: 2 }),
      entity('A-2'),
      entity('A-3'),
      entity('D-1'),
      entity('E-new'),
    ],
    meta: { turn: 2, name: 'a "quoted" name' },
    registries: { units: ['A-1', 'B-1'] },
    handovers: [{ id: 'h' }],
  },
  two = copyOf(second, one),
  changes = changesBetween(one, two),
  wire = (value: CopyChanges): unknown => JSON.parse(JSON.stringify(value)),
  applied = withChanges(one, wire(changes));

expect(
  'the changes say which copy they are for, and which they leave',
  [changes.from, changes.to],
  [one.fingerprint, two.fingerprint]
);
expect(
  'and hold only what changed',
  {
    keys: changes.keys,
    fields: changes.fields?.map(([key]) => key),
    gone: changes.gone,
    set: changes.set?.map(([id]) => id),
    add: changes.add?.map(([id, , before]) => [id, before]),
    drop: changes.drop,
  },
  {
    keys: ['format', 'entities', 'meta', 'registries', 'handovers'],
    fields: ['meta', 'handovers'],
    gone: ['notices'],
    set: ['A-1'],
    add: [
      ['E-new', null],
      ['A-3', 'D-1'],
      ['A-2', 'A-3'],
      ['0-new', 'A-1'],
    ],
    drop: ['B-1', 'C-1'],
  }
);
expect(
  'a copy with the changes made is the next file, to the letter',
  applied === null ? null : fileOf(applied),
  JSON.stringify(second)
);
expect('with its fingerprint', applied?.fingerprint, two.fingerprint);
expect(
  'and the copy they were made to is as it was',
  fileOf(one),
  JSON.stringify(shared)
);
expect(
  'a copy made beside the one before is the same as one made alone',
  two.fingerprint,
  copyOf(second).fingerprint
);
expect(
  'nothing changed is no changes, and fits',
  [
    Object.keys(changesBetween(two, copyOf(second))),
    withChanges(two, changesBetween(two, copyOf(second)))?.fingerprint,
  ],
  [['from', 'to'], two.fingerprint]
);

// Round after round, each made beside the one before.
let host = two,
  guest = applied!,
  file: typeof second = second;

for (let round = 0; round < 40; round++) {
  file = {
    ...file,
    meta: { ...file.meta, turn: file.meta.turn + 1 },
    entities: [
      ...file.entities
        .filter((kept, index) => (index + round) % 5 !== 0)
        .map((kept, index) =>
          (index + round) % 3 === 0 ? entity(kept.id, { round }) : kept
        ),
      ...Array.from({ length: (round % 4) * 3 }, (unused, index) =>
        entity(`N-${round}-${index}`, { index })
      ),
    ].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  };

  const next = copyOf(file, host),
    kept = withChanges(guest, wire(changesBetween(host, next)));

  if (kept === null || fileOf(kept) !== JSON.stringify(file)) {
    failures.push(`round ${round}: the copy kept isn’t the file`);

    break;
  }

  host = next;
  guest = kept;
}

checks++;

expect(
  'many in a row are put in without running out of room',
  (() => {
    const many = {
        ...second,
        entities: [
          ...Array.from({ length: 30000 }, (unused, index) =>
            entity(`M-${String(index).padStart(5, '0')}`)
          ),
          ...second.entities,
        ],
      },
      made = withChanges(two, wire(changesBetween(two, copyOf(many, two))));

    return made === null ? null : fileOf(made) === JSON.stringify(many);
  })(),
  true
);

// Thousands put in before the same one, which an honest host never sends, are refused as quickly as any other: the
//  page that reads them is somebody's game.
expect(
  'a great many put in before the same entity, which don’t make the copy they say, are refused without the page stopping for them',
  (() => {
    const at = Date.now(),
      made = withChanges(two, {
        from: two.fingerprint,
        to: 'nothing',
        add: Array.from({ length: 200000 }, (unused, index) => [
          `Z-${index}`,
          '{}',
          null,
        ]),
      } as CopyChanges);

    return [made, Date.now() - at < 5000];
  })(),
  [null, true]
);

expect(
  'several put in before the same entity stand in the order given',
  (() => {
    const ids = ['Y-1', 'Y-2', 'Y-3'],
      wanted = copyOf(
        {
          ...second,
          entities: [...second.entities, ...ids.map((id) => entity(id))],
        },
        two
      ),
      made = withChanges(two, {
        from: two.fingerprint,
        to: wanted.fingerprint,
        add: ids.map((id) => [id, JSON.stringify(entity(id)), null]),
      } as CopyChanges);

    return made?.order.slice(-3) ?? null;
  })(),
  ['Y-1', 'Y-2', 'Y-3']
);

// What doesn't fit is refused whole.
const refused = (description: string, change: (changes: any) => void) => {
  const altered = wire(changes) as any;

  change(altered);

  expect(description, withChanges(one, altered), null);
};

expect(
  'changes for another copy aren’t made',
  withChanges(two, wire(changes)),
  null
);
refused('nor changes that leave it other than they say', (altered) => {
  altered.set[0][1] = JSON.stringify(entity('A-1', { n: 3 }));
});
refused('nor one that sets what isn’t there', (altered) => {
  altered.set[0][0] = 'Z-1';
});
refused('or drops it', (altered) => {
  altered.drop.push('Z-1');
});
refused('or puts in what is', (altered) => {
  altered.add[0][0] = 'D-1';
});
refused('or puts something before what isn’t', (altered) => {
  altered.add[0][2] = 'B-1';
});
refused(
  'or names a field twice, or one with no text, or the entities as a field',
  (altered) => {
    altered.keys.push('meta');
  }
);
refused('a field with no text', (altered) => {
  altered.keys.push('other');
});
refused('the entities as a field', (altered) => {
  altered.fields.push(['entities', '[]']);
});
refused('whose it is to open', (altered) => {
  altered.fields.push(['opensAs', '"Player-1"']);
  altered.keys.push('opensAs');
});
expect(
  'what isn’t changes at all is refused before it is read',
  [
    null,
    'changes',
    {},
    { from: 'a' },
    { from: 'a', to: 'b', set: [['x']] },
    { from: 'a', to: 'b', add: [['x', 'y']] },
    { from: 'a', to: 'b', drop: [5] },
    { from: 'a', to: 'b', keys: 'entities' },
    { from: 'a', to: 'b', fields: [['a', 1]] },
  ].map(isCopyChanges),
  Array(9).fill(false)
);

if (failures.length) {
  process.stderr.write(
    `FAIL gameCopy (${failures.length} of ${checks}):\n  ${failures.join(
      '\n  '
    )}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS gameCopy (${checks} checks)\n`);
