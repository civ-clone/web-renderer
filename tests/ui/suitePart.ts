// The command line of a suite run in parts (#1710): `--part k/n` picks a share, and anything that would be taken for
//  the whole suite while asking for a part of it is refused.
import { partOf } from './lib/part';

const failures: string[] = [];
let checks = 0;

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

const read = (argv: string[], shares?: number): unknown => {
  try {
    return partOf(argv, shares);
  } catch (error) {
    return (error as Error).message;
  }
};

expect(
  'without --part, the whole suite; with it, its share',
  [read(['--measure']), read(['--part', '2/3'], 3), read(['--part', '4/4'])],
  [null, { k: 2, n: 3 }, { k: 4, n: 4 }]
);
expect(
  '--part=k/n is refused, saying how to ask',
  [read(['--part=1/3'], 3), read(['--part=1/4'])],
  [
    '--part=1/3 isn’t read: --part needs a share of 3, as in --part 1/3',
    '--part=1/4 isn’t read: --part needs a share, as in --part 1/4',
  ]
);
expect(
  'so is a share there isn’t, or none at all',
  [
    read(['--part'], 3),
    read(['--part', '4/3'], 3),
    read(['--part', '0/3'], 3),
    read(['--part', '1/4'], 3),
  ].map((said) => said === '--part needs a share of 3, as in --part 1/3'),
  [true, true, true, true]
);

if (failures.length > 0) {
  process.stderr.write(
    `FAIL suitePart: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS suitePart (${checks} checks)\n`);
