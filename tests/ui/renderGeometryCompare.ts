// Checks that renderGeometry's diff wraps non-array entries on both sides, so a
// real mutation is reported under its own key instead of being buried behind
// false differences on unchanged non-array entries (#552).

import { compareRecordings, serialise } from './lib/recordingDiff';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      'FAIL renderGeometryCompare: the checks did not finish\n'
    );
    process.exitCode = 1;
  }
});

const check = (name: string, ok: boolean, detail?: string): void => {
  checks++;

  if (!ok) {
    failures.push(`${name}${detail ? `: ${detail}` : ''}`);
  }
};

const terrainKey = 'landscape 8x8 locked scale 1 canvas 320x240',
  baseline: { [key: string]: unknown } = {
    'city map scale 1': { draws: '2 abc' },
    'city screen middle': { draws: '3 def' },
    [terrainKey]: [{ step: 'build', draws: '5 original' }],
    'made canvases': { draws: { 'unnamed-0 16x16': '1 xyz' } },
  },
  parsedFixture = JSON.parse(serialise(baseline)) as { [key: string]: unknown };

// Identical recording with unwrapped non-array entries must produce zero differences.
const unchanged = compareRecordings(parsedFixture, baseline);
check(
  'unchanged non-array entries report no differences',
  unchanged.length === 0,
  unchanged.join('\n')
);

// Deliberate terrain mutation must be reported solely under its own key.
const mutated = {
    ...baseline,
    [terrainKey]: [{ step: 'build', draws: '5 mutated' }],
  },
  diffs = compareRecordings(parsedFixture, mutated);

check(
  'deliberate terrain mutation produces exactly one difference',
  diffs.length === 1,
  diffs.join('\n')
);
check(
  'difference names the terrain entry key rather than a non-array entry',
  diffs[0]?.includes(`.${terrainKey}[0].draws`) === true,
  diffs[0]
);
check(
  'no false difference is reported for non-array entries',
  diffs.every(
    (diff) =>
      !diff.includes('city map') &&
      !diff.includes('city screen') &&
      !diff.includes('made canvases')
  ),
  diffs.join('\n')
);

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL renderGeometryCompare\n${failures
      .map((failure) => `  ${failure}`)
      .join('\n')}\n`
  );
  process.exit(1);
}

console.log(`PASS renderGeometryCompare (${checks} checks)`);
