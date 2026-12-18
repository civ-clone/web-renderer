// Rates kept to 100 between them as one is moved (#1058, #2177), with no sliders: the others share the difference, each
//  within its bounds; what they can't take goes back to the one moved, and only then to the locked ones.

import rebalance, { Share } from '@civ-clone/ui-widgets/lib/rebalance';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (
  description: string,
  actual: unknown,
  expected: unknown
): void => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}: expected ${JSON.stringify(
        expected
      )}, got ${JSON.stringify(actual)}`
    );
  }
};

// A suite that stops before its checks would otherwise exit 0 (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL rebalance: stopped after ${checks} checks, before the end\n`
    );
    process.exitCode = 1;
  }
});

const share = (value: number, max = 100): Share => ({
    value,
    max,
    locked: false,
  }),
  locked = (value: number, max = 100): Share => ({
    value,
    max,
    locked: true,
  });

expect(
  'rates already at 100 are left',
  rebalance([share(30), share(30), share(40)], 0),
  [30, 30, 40]
);
expect(
  'one raised takes from the others alike',
  rebalance([share(50), share(30), share(40)], 0),
  [50, 20, 30]
);
expect(
  'one lowered gives to them alike',
  rebalance([share(10), share(30), share(40)], 0),
  [10, 40, 50]
);
expect(
  'a point that can’t be shared goes to the first',
  rebalance([share(31), share(30), share(40)], 0),
  [31, 29, 40]
);
expect(
  'one at 0 has nothing to give, and the rest comes from the other (#1058)',
  rebalance([share(70), share(0), share(60)], 0),
  [70, 0, 30]
);
expect(
  'one that runs out leaves the rest to the other',
  rebalance([share(80), share(5), share(55)], 0),
  [80, 0, 20]
);
expect(
  'one that fills up leaves the rest to the other',
  rebalance([share(10), share(50, 60), share(10)], 0),
  [10, 60, 30]
);
expect(
  'a locked one holds as another moves',
  rebalance([share(50), locked(30), share(40)], 0),
  [50, 30, 20]
);
expect(
  'what the others can’t take goes back to the one moved, before a lock gives',
  rebalance([share(90), locked(30), share(10)], 0),
  [70, 30, 0]
);
expect(
  'a locked one moves where nothing else can bring them to 100',
  rebalance([locked(20, 60), locked(0, 60), share(60, 60)], 2),
  [30, 10, 60]
);
expect(
  'maximums that come to less than 100 leave them short, at the most they can be',
  rebalance([share(10, 30), share(10, 30), share(30, 30)], 2),
  [30, 30, 30]
);
expect(
  'one set over its maximum stops at it, and the others make up 100',
  rebalance([share(80, 60), share(0), share(20)], 0),
  [60, 10, 30]
);
expect(
  'fractions are rounded, and it comes to an end',
  rebalance([share(41.6), share(22.6), share(10.4)], 0),
  [42, 36, 22]
);
expect('one on its own is all of it', rebalance([share(40)], 0), [100]);

{
  const shares = [share(50), share(30), share(40)];

  rebalance(shares, 0);
  expect(
    'what it is given is left as it was',
    shares.map(({ value }) => value),
    [50, 30, 40]
  );
}

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL rebalance (${failures.length} of ${checks} checks)\n${failures
      .map((failure) => `  - ${failure}`)
      .join('\n')}\n`
  );
  process.exitCode = 1;
} else {
  process.stdout.write(`PASS rebalance (${checks} checks)\n`);
}
