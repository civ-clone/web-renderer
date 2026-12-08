#!/usr/bin/env node

// Runs tests/engine/civilWar.ts: a civilization that loses its capital splits
// in civil war (#125), a person's empire too with Civ1 Enhanced's option on.
//
// Twice, in two processes, as `lost-wonders.js` does: one plays the split and
// saves, the other loads that save, with a civilization that joined mid-game.

const fs = require('fs');
const os = require('os');
const path = require('path');

const { runSuite } = require('./lib/suite');

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'civil-war-')),
  saveFile = path.join(directory, 'game.json');

process.on('exit', () =>
  fs.rmSync(directory, { recursive: true, force: true })
);

runSuite('engine', 'civilWar', {
  runs: ['save', 'load'].map((mode) => ({
    args: [`--${mode}`, saveFile],
    label: mode,
  })),
});
