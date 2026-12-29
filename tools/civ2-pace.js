#!/usr/bin/env node

// Civ2's computer players still found cities and learn fast enough by turn 200 to reach the space race before the game
// ends (civ-clone/web-renderer#1133): one game, long before that. docs/soak.md has the whole race, run by hand.
//
// They made 33.7, 25.5, 13.6 and 3.1 bulbs a turn here, 19.0 on average, while their Settlers worked the land before
// founding cities.

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'civ2-pace-')),
  { status } = spawnSync(
    process.execPath,
    [
      path.join(__dirname, 'soak.js'),
      ...['--set', 'civ2', '--grid', 'staggered-iso', '--add-ons', 'none'],
      ...['--seeds', '1', '--turns', '200', '--jobs', '1'],
      ...['--pace', path.join(directory, 'pace.jsonl')],
      ...['--min-bulbs', '25'],
    ],
    { stdio: 'inherit' }
  );

fs.rmSync(directory, { recursive: true, force: true });

process.exit(status ?? 1);
