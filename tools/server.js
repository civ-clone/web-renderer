#!/usr/bin/env node

// Builds the server for games between people (#165) as dist/server/, beside the page it serves, and runs it unless
//  told only to build. docs/dedicated-host.md has more.
//
//   npm run server                    build, and serve http://localhost:8090
//   node tools/server.js --build      build only: `node dist/server/server.js` then runs it

const { spawn } = require('child_process');
const path = require('path');

const { webRenderer } = require('./lib/paths');
const { withEngineSources } = require('./lib/engineSources');

const outdir = path.join(webRenderer, 'dist', 'server');

const build = ({ outdir: to = outdir, names = ['server', 'game'] } = {}) =>
  require('esbuild').build(
    withEngineSources({
      entryPoints: names.map((name) =>
        path.join(webRenderer, 'src', 'js', 'server', `${name}.ts`)
      ),
      bundle: true,
      // The engine's ids come from its classes' names.
      keepNames: true,
      platform: 'node',
      format: 'cjs',
      target: 'node22',
      // ws's own optional helpers, which are compiled and aren't installed: it does without.
      external: ['bufferutil', 'utf-8-validate'],
      sourcemap: true,
      outdir: to,
      logLevel: 'warning',
    })
  );

if (require.main === module) {
  build().then(
    () => {
      if (process.argv.includes('--build')) {
        return;
      }

      const server = spawn(process.execPath, [path.join(outdir, 'server.js')], {
        stdio: 'inherit',
        env: { ...process.env, PAGE_DIR: process.env.PAGE_DIR ?? webRenderer },
      });

      ['SIGINT', 'SIGTERM'].forEach((signal) =>
        process.on(signal, () => server.kill(signal))
      );
      server.on('exit', (code) => process.exit(code ?? 1));
    },
    () => process.exit(1)
  );
}

module.exports = { build, outdir };
