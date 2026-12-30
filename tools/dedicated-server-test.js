#!/usr/bin/env node

// Runs tests/engine/dedicatedServer.ts (#165) over the game's process as `tools/server.js` builds it.

const fs = require('fs');
const os = require('os');
const path = require('path');

const { build } = require('./server');
const { regeneratePlugins, runSuite } = require('./lib/suite');

const outdir = fs.mkdtempSync(path.join(os.tmpdir(), 'dedicated-game-'));

process.on('exit', () => fs.rmSync(outdir, { recursive: true, force: true }));

if (!process.env.SUITE_BUNDLES) {
  regeneratePlugins();
}

build({ outdir, names: ['game'] }).then(
  () =>
    runSuite('engine', 'dedicatedServer', {
      runs: [
        { env: { ...process.env, GAME_JS: path.join(outdir, 'game.js') } },
      ],
      esbuild: { external: ['bufferutil', 'utf-8-validate'] },
    }),
  () => process.exit(1)
);
