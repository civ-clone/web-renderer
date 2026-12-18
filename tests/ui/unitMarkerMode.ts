// How the unit awaiting orders is marked, as chosen or as the theme says (#753, #2185). No page is made for this suite,
//  as a map that isn't drawn on one asks too: `mapView` has the marks themselves.

import { unitMarkerMode } from '@civ-clone/ui-map/lib/unitMarkerMode';

const failures: string[] = [];
let checks = 0,
  finished = false;

process.on('exit', () => {
  if (!finished) {
    process.stderr.write('FAIL unitMarkerMode: stopped before the end\n');
    process.exitCode = 1;
  }
});

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}: expected ${JSON.stringify(
        expected
      )}, got ${JSON.stringify(actual)}`
    );
  }
};

expect(
  'with no page to ask, the theme’s way is the blink, and a choice is kept',
  [
    typeof document,
    typeof window,
    unitMarkerMode('theme'),
    unitMarkerMode('ring'),
  ],
  ['undefined', 'undefined', 'blink', 'ring']
);

// The mode: the player's choice, or the theme's for "the theme's way" (or a choice it doesn't know), or failing a theme
//  that says, the blink.
expect(
  'the mode: chosen, or the theme’s, or the blink',
  [
    unitMarkerMode('both', () => 'ring'),
    unitMarkerMode('theme', () => 'ring'),
    unitMarkerMode('theme', () => 'both'),
    unitMarkerMode('theme', () => ''),
    unitMarkerMode('sparkle', () => 'nonsense'),
  ],
  ['both', 'ring', 'both', 'blink', 'blink']
);

// A player who has asked their system for less motion (#856): the ring where the theme would blink, and what they
//  chose in Options as chosen.
expect(
  'less motion asked for: the ring in place of the theme’s blink, and a chosen blink kept',
  [
    unitMarkerMode(
      'theme',
      () => 'blink',
      () => true
    ),
    unitMarkerMode(
      'theme',
      () => 'both',
      () => true
    ),
    unitMarkerMode(
      'theme',
      () => '',
      () => true
    ),
    unitMarkerMode(
      'blink',
      () => 'ring',
      () => true
    ),
    unitMarkerMode(
      'theme',
      () => 'blink',
      () => false
    ),
  ],
  ['ring', 'ring', 'ring', 'blink', 'blink']
);

finished = true;

if (failures.length) {
  process.stderr.write(
    `FAIL unitMarkerMode (${
      failures.length
    } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS unitMarkerMode (${checks} checks)\n`);
process.exit(0);
