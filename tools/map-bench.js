#!/usr/bin/env node

// Times the built game's map in a real browser, on a real save: how long it takes to come up, and what each frame costs
// standing still, panning, zoomed out and turning. For each: frames a second, the page's script time a frame, draw
// calls and triangles; and, for `byShader` and `byShaderFar`, the triangles by what they're drawn into (the screen, or a
// texture, as the sun's shadows are) and by shader, each named by a few of its uniforms.
//
//   node tools/map-bench.js <checkout> <save.json> [options]
//
//   <checkout>       a built checkout (`npm run build`): its `index.html` and `dist/` are served as they are
//   <save.json>      a saved game, unpacked (`gunzip -k`): never commit one
//   --2d             the 2D map, to compare with
//   --reveal         the whole world shown first, by the cheat menu's Reveal Map: the most there is to draw
//   --uncapped       frames as fast as they'll come, for what a frame costs past the display's 60 a second
//   --dsf 2          the display's pixels to a CSS pixel
//   --size 1880x800  the window
//   --only a,b       only these, with load: building (with --reveal), still, pan, byShader, zoomOut, stillFar,
//                    panFar, byShaderFar, turn, zoomIn, stillNear, panNear
//   --profile dir    a .cpuprofile of each, for `tools/cpu-profile-summary.js`
//   --shots dir      a screenshot as it opens, zoomed out and close in, to compare before and after a change
//   --label name     named in the results, the profiles and the screenshots
//   --quality name   how much the 3D map draws: low, medium or high, as Options has it (high, where it's not said)
//   --query a=b      more for the page's query string (`debug=1` for what the map takes of the graphics card's memory)
//                    Take memory in a run of its own: reckoning it each second is in the frames that are timed.
//
// The results are JSON on stdout, and progress on stderr. Take timings on an idle machine (`uptime`), from the
// production build: the counts hold whatever else is running, the times don't.
//
// Chrome is driven over its DevTools protocol with node's own WebSocket, as `tools/browser-smoke.js` drives it, but
// with its GPU, at the size and pixel density asked for.

const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2),
  flag = (name, fallback) => {
    const at = args.indexOf(`--${name}`);

    return at === -1 ? fallback : args[at + 1];
  },
  has = (name) => args.includes(`--${name}`),
  [checkout, saveFile] = args.filter(
    (arg, index) =>
      !arg.startsWith('--') &&
      ![
        'dsf',
        'size',
        'profile',
        'label',
        'only',
        'quality',
        'query',
        'shots',
      ].includes((args[index - 1] ?? '').replace(/^--/, ''))
  ),
  DSF = Number(flag('dsf', '2')),
  [WIDTH, HEIGHT] = flag('size', '1880x800').split('x').map(Number),
  PROFILE_DIR = flag('profile', null),
  LABEL = flag('label', has('2d') ? '2d' : '3d'),
  ONLY = flag('only', null)?.split(','),
  QUALITY = flag('quality', null),
  QUERY = flag('query', ''),
  SHOTS = flag('shots', null),
  CHROME =
    process.env.CHROME ??
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

if (QUALITY !== null && !['low', 'medium', 'high'].includes(QUALITY)) {
  console.error(`--quality is low, medium or high, not ${QUALITY}`);
  process.exit(2);
}

if (!checkout || !saveFile) {
  console.error('usage: map-bench.js <checkout> <save.json> [options]');
  process.exit(2);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const PENDING = 'civ-clone:pending-save',
  // This hand-over's own key, which its marker names (#1155).
  PENDING_KEY = `civ-clone:pending-save:${Date.now()}-tool`,
  PENDING_SEATS = 'civ-clone:pending-save-seats',
  PENDING_DB = 'civ-clone-saved-game',
  PENDING_STORE = 'pending-save';

const TYPES = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.map': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.ktx2': 'image/ktx2',
  '.wasm': 'application/wasm',
};

const serve = () =>
  new Promise((resolve) => {
    const server = http.createServer((request, response) => {
      const pathname = decodeURIComponent(
        new URL(request.url, 'http://localhost').pathname
      );

      // The save, for the page to fetch and hand over to itself.
      if (pathname === '/__bench-save.json') {
        response.writeHead(200, {
          'Cache-Control': 'no-store',
          'Content-Type': 'application/json',
        });
        fs.createReadStream(saveFile).pipe(response);

        return;
      }

      let file = null;

      try {
        const wanted = path.join(
            checkout,
            pathname.endsWith('/') ? `${pathname}index.html` : pathname
          ),
          inside = path.relative(checkout, wanted);

        if (
          !inside.startsWith('..') &&
          !path.isAbsolute(inside) &&
          fs.statSync(wanted).isFile()
        ) {
          file = wanted;
        }
      } catch {
        // Not there.
      }

      if (file === null) {
        response.writeHead(404);
        response.end();

        return;
      }

      response.writeHead(200, {
        'Cache-Control': 'no-store',
        'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      });
      fs.createReadStream(file).pipe(response);
    });

    server.listen(0, '127.0.0.1', () => resolve(server));
  });

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();

      server.close(() => resolve(port));
    });
  });

// Run in the page before anything of its own: each frame's callbacks timed, and what WebGL was asked to draw in them
// counted.
const INSTRUMENT = `
(() => {
  const bench = (window.__bench = { frames: [], recording: false, long: [], contexts: 0 });
  let draws = 0, triangles = 0, current = null;

  const tris = (mode, count, instances) =>
    (mode === 4 ? count / 3 : mode === 5 || mode === 6 ? Math.max(0, count - 2) : 0) * instances;

  // Each draw filed by where it's drawn to (the screen, or a texture: a shadow's map) and the shader drawing it.
  const names = new WeakMap(), programs = new WeakMap();
  let program = 'none', target = 'screen', serial = 0;
  bench.breakdown = null;
  const note = (count) => {
    draws++; triangles += count;
    if (bench.breakdown) {
      const key = target + ' | ' + program, entry = (bench.breakdown[key] ??= { draws: 0, triangles: 0 });
      entry.draws++; entry.triangles += count;
    }
  };

  const wrap = (proto) => {
    if (!proto) return;
    const { drawElements, drawArrays, drawElementsInstanced, drawArraysInstanced, shaderSource, attachShader, useProgram, bindFramebuffer } = proto;
    proto.drawElements = function (mode, count, ...rest) { note(tris(mode, count, 1)); return drawElements.call(this, mode, count, ...rest); };
    proto.drawArrays = function (mode, first, count) { note(tris(mode, count, 1)); return drawArrays.call(this, mode, first, count); };
    if (drawElementsInstanced) proto.drawElementsInstanced = function (mode, count, type, offset, instances) { note(tris(mode, count, instances)); return drawElementsInstanced.call(this, mode, count, type, offset, instances); };
    if (drawArraysInstanced) proto.drawArraysInstanced = function (mode, first, count, instances) { note(tris(mode, count, instances)); return drawArraysInstanced.call(this, mode, first, count, instances); };
    // The built game's shaders have no names: each is known by the uniforms and attributes few others have.
    proto.shaderSource = function (shader, source) {
      names.set(shader, [...String(source).matchAll(/(?:uniform|attribute|in)\\s+(?:(?:lowp|mediump|highp)\\s+)?\\w+\\s+(\\w+)/g)].map((match) => match[1]));
      return shaderSource.call(this, shader, source);
    };
    proto.attachShader = function (made, shader) {
      const known = programs.get(made) ?? { id: ++serial, words: [] };
      known.words.push(...(names.get(shader) ?? []));
      programs.set(made, known);
      (bench.programs ??= []).push(known);
      return attachShader.call(this, made, shader);
    };
    proto.useProgram = function (made) { program = (made && programs.get(made)?.id) || 0; return useProgram.call(this, made); };
    proto.bindFramebuffer = function (where, buffer) { target = buffer ? 'texture' : 'screen'; return bindFramebuffer.call(this, where, buffer); };
  };

  wrap(window.WebGL2RenderingContext?.prototype);
  wrap(window.WebGLRenderingContext?.prototype);

  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const context = getContext.call(this, type, ...rest);
    if (context && /webgl/.test(type) && !this.__benchSeen) { this.__benchSeen = true; bench.contexts++; bench.gl = context; }
    return context;
  };

  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) =>
    raf((time) => {
      // One record for each of the browser's frames, however many callbacks it runs.
      if (current === null || current.time !== time) {
        current = { time, js: 0, draws: 0, triangles: 0 };
        if (bench.recording) bench.frames.push(current);
      }
      const d = draws, t = triangles, started = performance.now();
      try { callback(time); } finally {
        current.js += performance.now() - started;
        current.draws += draws - d;
        current.triangles += triangles - t;
        // How many triangles the last frame that drew anything drew, kept whether or not frames are.
        if (current.draws > 0) bench.lastDrawn = current.triangles;
      }
    });

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) if (bench.recording) bench.long.push(Math.round(entry.duration));
    }).observe({ entryTypes: ['longtask'] });
  } catch {}

  // The browser's own frames, whether or not the page asks for any: how smoothly it can show them.
  let last = 0;
  bench.intervals = [];
  // When the page's frames of the last two seconds came, whether or not the game drew in them: a gap is the page
  // held up.
  bench.ticks = [];
  const tick = (time) => {
    if (bench.recording && last) bench.intervals.push(time - last);
    bench.ticks.push(time);
    while (bench.ticks[0] < time - 2000) bench.ticks.shift();
    last = time;
    raf(tick);
  };
  raf(tick);
})();
`;

// What's to be put away however this ends, a failure or a signal too: Chrome, and its profile.
const stops = new Set();

process.on('exit', () => stops.forEach((stop) => stop()));
['SIGINT', 'SIGTERM', 'SIGHUP'].forEach((signal) =>
  process.on(signal, () => process.exit(130))
);

// How long Chrome has to answer, in milliseconds: a tab that's crashed or hung never does.
const ANSWER_WITHIN = 180_000;

const launch = async () => {
  const port = await freePort(),
    profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bench3d-')),
    child = spawn(
      CHROME,
      [
        '--headless=new',
        `--remote-debugging-port=${port}`,
        `--user-data-dir=${profile}`,
        `--window-size=${WIDTH},${HEIGHT}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--enable-gpu',
        '--use-angle=metal',
        '--ignore-gpu-blocklist',
        '--disable-extensions',
        '--disable-background-networking',
        '--disable-component-update',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
        ...(has('uncapped')
          ? ['--disable-frame-rate-limit', '--disable-gpu-vsync']
          : []),
        'about:blank',
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    );

  // Read as it comes, so Chrome never waits on a full pipe.
  child.stderr.resume();

  const stop = () => {
    stops.delete(stop);
    // At once: it has nothing to save, and its profile's taken away next.
    child.kill('SIGKILL');

    try {
      fs.rmSync(profile, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 100,
      });
    } catch {
      // A temporary directory.
    }
  };

  stops.add(stop);

  let target;

  for (let attempt = 0; attempt < 300 && !target; attempt++) {
    await sleep(100);

    try {
      target = (
        await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      ).find(({ type }) => type === 'page');
    } catch {
      // Not listening yet.
    }
  }

  if (!target) {
    throw new Error('Chrome never opened a page');
  }

  const socket = new WebSocket(target.webSocketDebuggerUrl),
    waiting = new Map(),
    problems = [],
    workers = [];
  let nextId = 0;

  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });

  // Whatever's still asked when Chrome goes, or its tab crashes, is answered with that, and so is whatever's asked
  // after.
  let gone = null;

  const lost = (why) => {
    gone ??= why;
    waiting.forEach(({ reject }) => reject(new Error(gone)));
    waiting.clear();
  };

  socket.onclose = () => lost('Chrome went away');

  const send = (method, params = {}, sessionId = undefined) =>
    new Promise((resolve, reject) => {
      if (gone !== null) {
        reject(new Error(gone));

        return;
      }

      const id = ++nextId,
        late = setTimeout(() => {
          waiting.delete(id);
          reject(new Error(`no answer to ${method}`));
        }, ANSWER_WITHIN);

      waiting.set(id, {
        resolve: (value) => {
          clearTimeout(late);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(late);
          reject(error);
        },
      });
      socket.send(
        JSON.stringify({
          id,
          method,
          params,
          ...(sessionId === undefined ? {} : { sessionId }),
        })
      );
    });

  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);

    if (message.method === 'Inspector.targetCrashed') {
      lost('the tab crashed');

      return;
    }

    if (message.id && waiting.has(message.id)) {
      const { resolve, reject } = waiting.get(message.id);

      waiting.delete(message.id);

      if (message.error) {
        reject(new Error(message.error.message));
      } else {
        resolve(message.result);
      }

      return;
    }

    if (
      message.method === 'Runtime.consoleAPICalled' &&
      message.params.type === 'error'
    ) {
      problems.push(
        message.params.args
          .map((argument) => argument.value ?? argument.description ?? '')
          .join(' ')
          .slice(0, 200)
      );
    }

    if (message.method === 'Runtime.exceptionThrown') {
      problems.push(
        `Uncaught: ${(
          message.params.exceptionDetails.exception?.description ??
          message.params.exceptionDetails.text
        ).slice(0, 300)}`
      );
    }

    if (message.method === 'Target.attachedToTarget') {
      workers.push(message.params.sessionId);
      send('Runtime.enable', {}, message.params.sessionId).catch(() => {});
    }

    if (message.method === 'Page.javascriptDialogOpening') {
      problems.push(`alert: ${message.params.message}`);
      send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
    }
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Target.setAutoAttach', {
    autoAttach: true,
    waitForDebuggerOnStart: false,
    flatten: true,
  });
  await send('Emulation.setDeviceMetricsOverride', {
    width: WIDTH,
    height: HEIGHT,
    deviceScaleFactor: DSF,
    mobile: false,
  });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: INSTRUMENT });

  const run = async (body) => {
    const result = await send('Runtime.evaluate', {
      expression: `(async () => { ${body} })()`,
      awaitPromise: true,
      returnByValue: true,
    });

    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.exception?.description ??
          result.exceptionDetails.text
      );
    }

    return result.result.value;
  };

  return {
    gone: () => gone !== null,
    problems,
    workers,
    send,
    run,
    goto: (url) => send('Page.navigate', { url }),
    key: async (key, code, keyCode, text) => {
      const event = { key, code, windowsVirtualKeyCode: keyCode };

      await send('Input.dispatchKeyEvent', {
        type: text ? 'keyDown' : 'rawKeyDown',
        ...event,
        ...(text ? { text } : {}),
      });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
    },
    mouse: (type, x, y, extra = {}) =>
      send('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        button: 'left',
        buttons: type === 'mouseReleased' ? 0 : 1,
        clickCount: 1,
        ...extra,
      }),
    close: () => {
      try {
        socket.close();
      } catch {
        // Gone.
      }

      stop();
    },
  };
};

// Waits for `check` to give something, for up to `timeout` by the clock. A check that throws in the page is asked
// again; with Chrome gone, or not answering, there's no more to wait for.
const until = async (page, check, { timeout = 60_000, every = 100 } = {}) => {
  const by = Date.now() + timeout;

  while (Date.now() < by) {
    const value = await page.run(check).catch((error) => {
      if (page.gone() || /^no answer to /.test(error.message)) {
        throw error;
      }

      return null;
    });

    if (value) {
      return value;
    }

    await sleep(every);
  }

  return false;
};

const quantile = (values, q) => {
  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].sort((a, b) => a - b);

  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
};

const round = (value, places = 1) =>
  Math.round(value * 10 ** places) / 10 ** places;

// What was recorded since `record`: the browser's frames, and those the page drew in.
const summary = (recorded, seconds) => {
  const drawn = recorded.frames.filter(({ draws }) => draws > 0),
    js = recorded.frames.map((frame) => frame.js);

  return {
    seconds: round(seconds),
    fps: round(recorded.intervals.length / seconds),
    interval: {
      median: round(quantile(recorded.intervals, 0.5)),
      p95: round(quantile(recorded.intervals, 0.95)),
      max: round(Math.max(0, ...recorded.intervals)),
    },
    over33: recorded.intervals.filter((ms) => ms > 33.4).length,
    framesDrawn: drawn.length,
    js: {
      median: round(quantile(js, 0.5)),
      p95: round(quantile(js, 0.95)),
      max: round(Math.max(0, ...js)),
    },
    draws: {
      median: quantile(
        drawn.map((frame) => frame.draws),
        0.5
      ),
      max: Math.max(0, ...drawn.map((frame) => frame.draws)),
    },
    triangles: {
      median: Math.round(
        quantile(
          drawn.map((frame) => frame.triangles),
          0.5
        )
      ),
      max: Math.round(Math.max(0, ...drawn.map((frame) => frame.triangles))),
    },
    longTasks: recorded.long.length,
    longest: Math.max(0, ...recorded.long),
  };
};

// What `action` costs, under `name`. Left out by `--only`, one that `moves` the camera, or that those after it need
// done (the world revealed), is still done, unmeasured, so those after it are at the zoom their names say. The rest
// leave the camera where they found it.
const record = async (page, name, action, results, moves = false) => {
  if (ONLY && !ONLY.includes(name)) {
    if (moves) {
      await action();
    }

    return;
  }

  if (PROFILE_DIR) {
    await page.send('Profiler.enable');
    await page.send('Profiler.setSamplingInterval', { interval: 200 });
    await page.send('Profiler.start');
  }

  await page.run(
    `__bench.frames = []; __bench.intervals = []; __bench.long = []; __bench.recording = true;`
  );

  const started = Date.now();

  await action();

  const seconds = (Date.now() - started) / 1000,
    recorded = await page.run(
      `__bench.recording = false; return { frames: __bench.frames, intervals: __bench.intervals, long: __bench.long };`
    );

  if (PROFILE_DIR) {
    const { profile } = await page.send('Profiler.stop');

    fs.mkdirSync(PROFILE_DIR, { recursive: true });
    fs.writeFileSync(
      path.join(PROFILE_DIR, `${LABEL}-${name}.cpuprofile`),
      JSON.stringify(profile)
    );
  }

  results[name] = summary(recorded, seconds);

  // What the 3D map reckons it takes of the card's memory, where its debug overlay is there to say (`--query debug=1`).
  const memory = await page.run(
    `return /GPU memory about (\\d+) MB \\(meshes (\\d+), pictures (\\d+), drawn into (\\d+)\\)/.exec(document.querySelector('.map3d-stats')?.textContent ?? '')?.slice(1).map(Number) ?? null;`
  );

  if (memory !== null) {
    const [total, meshes, pictures, drawnInto] = memory;

    results[name].gpuMemoryMB = { total, meshes, pictures, drawnInto };
  }

  console.error(`  ${name}: ${JSON.stringify(results[name])}`);
};

// What one frame draws, by where to and with which shader, the biggest first: taken over a short pan, and back.
const breakdown = async (page, name, results) => {
  if (ONLY && !ONLY.includes(name)) {
    return;
  }

  await page.run(
    `__bench.breakdown = {}; __bench.frames = []; __bench.recording = true;`
  );
  await drag(page, [WIDTH * 0.6, HEIGHT / 2], [WIDTH * 0.4, HEIGHT / 2], 500);
  await sleep(200);

  const { by, frames } = await page.run(
    `__bench.recording = false;
     const frames = __bench.frames.filter((frame) => frame.draws > 0).length;
     const all = [...new Set(__bench.programs ?? [])], counts = {};
     all.forEach(({ words }) => new Set(words).forEach((word) => (counts[word] = (counts[word] ?? 0) + 1)));
     const label = (id) => {
       const known = all.find((one) => one.id === Number(id));
       if (!known) return 'program ' + id;
       return '#' + id + ' ' + [...new Set(known.words)].sort((a, b) => counts[a] - counts[b] || a.localeCompare(b)).slice(0, 6).join(',');
     };
     const by = {};
     Object.entries(__bench.breakdown).forEach(([key, value]) => {
       const [where, id] = key.split(' | ');
       by[where + ' | ' + label(id)] = value;
     });
     __bench.breakdown = null;
     return { by, frames };`
  );

  await drag(page, [WIDTH * 0.4, HEIGHT / 2], [WIDTH * 0.6, HEIGHT / 2], 500);

  results[name] = Object.entries(by)
    .map(([key, { draws, triangles }]) => ({
      key,
      draws: Math.round(draws / Math.max(1, frames)),
      triangles: Math.round(triangles / Math.max(1, frames)),
    }))
    .sort((a, b) => b.triangles - a.triangles)
    .slice(0, 24);
  console.error(`  ${name} (per frame, over ${frames} frames):`);
  results[name].forEach(({ key, draws, triangles }) =>
    console.error(
      `    ${String(triangles).padStart(9)} tris ${String(draws).padStart(
        4
      )} draws  ${key.slice(0, 150)}`
    )
  );
};

// The page as it is, saved where `--shots` says, for looking at before and after a change.
const shot = async (page, name) => {
  if (!SHOTS) {
    return;
  }

  await sleep(400);

  const { data } = await page.send('Page.captureScreenshot', { format: 'png' });

  fs.mkdirSync(SHOTS, { recursive: true });
  fs.writeFileSync(
    path.join(SHOTS, `${LABEL}-${name}.png`),
    Buffer.from(data, 'base64')
  );
};

// A drag with the left button, from one point to another, over `ms`.
const drag = async (page, from, to, ms) => {
  const steps = Math.max(2, Math.round(ms / 16));

  await page.mouse('mouseMoved', from[0], from[1], { buttons: 0 });
  await page.mouse('mousePressed', from[0], from[1]);

  for (let step = 1; step <= steps; step++) {
    await page.mouse(
      'mouseMoved',
      from[0] + ((to[0] - from[0]) * step) / steps,
      from[1] + ((to[1] - from[1]) * step) / steps
    );
    await sleep(16);
  }

  // Held still before it's let go, so the map doesn't glide on and is left where the drag put it.
  await sleep(150);
  await page.mouse('mouseReleased', to[0], to[1]);
};

// The wheel turned as far as the map zooms, out or in. One turn of the wheel zooms only so far, however much it's
// turned (`WheelTurn` in `mapGestures.ts`), and a pause starts another: so several turns, each more than one takes,
// with a pause between. It always ends as far out or in as the map goes, whatever a slow frame does to the pauses,
// so what's measured after it is at the same distance in every run.
const wheel = async (page, deltaY) => {
  for (let turn = 0; turn < 4; turn++) {
    for (let step = 0; step < 14; step++) {
      await page.send('Input.dispatchMouseEvent', {
        type: 'mouseWheel',
        x: WIDTH / 2,
        y: HEIGHT / 2,
        deltaX: 0,
        deltaY,
      });
      await sleep(40);
    }

    await sleep(500);
  }

  await sleep(1500);
};

const pan = async (page) => {
  const y = HEIGHT / 2 + 60;

  for (let pass = 0; pass < 3; pass++) {
    await drag(page, [WIDTH * 0.7, y], [WIDTH * 0.3, y - 120], 900);
    await sleep(150);
    await drag(page, [WIDTH * 0.3, y - 120], [WIDTH * 0.7, y], 900);
    await sleep(150);
  }
};

const turnText = `return document.body.textContent.match(/turn\\s+(\\d+)/i)?.[1] ?? null;`;

const main = async () => {
  const server = await serve(),
    base = `http://127.0.0.1:${server.address().port}`,
    url = `${base}/?${has('reveal') ? 'cheat=1' : ''}${
      QUERY ? `&${QUERY}` : ''
    }`,
    page = await launch(),
    results = {};

  try {
    await page.goto(url);
    await until(
      page,
      `return /Hall of fame|Load a Saved Game|Load/i.test(document.body.innerText);`
    );

    // Handed over as Load game hands it over, its seats as they are, and the page loaded again into it.
    await page.run(`
      const save = await (await fetch('/__bench-save.json')).text();
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open(${JSON.stringify(PENDING_DB)}, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(${JSON.stringify(
          PENDING_STORE
        )});
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise((resolve, reject) => {
        const transaction = database.transaction(${JSON.stringify(
          PENDING_STORE
        )}, 'readwrite');
        transaction.objectStore(${JSON.stringify(
          PENDING_STORE
        )}).put(save, ${JSON.stringify(PENDING_KEY)});
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error);
      });
      database.close();
      // The first game's timing of the 3D map (docs/3d-renderer.md §9.4) said to be done: it draws every frame for a
      //  few seconds and may draw less after, neither of which is to be in what's timed here.
      localStorage.setItem(
        'gameOptions',
        JSON.stringify({
          ...JSON.parse(localStorage.getItem('gameOptions') ?? '{}'),
          // The map measured, as Options' Map chooses it.
          map: ${JSON.stringify(has('2d') ? '2d' : '3d')},
          map3dQualityMeasured: true,
          ...${JSON.stringify(
            QUALITY === null ? {} : { map3dQuality: QUALITY }
          )},
        })
      );
      sessionStorage.setItem(${JSON.stringify(PENDING)}, ${JSON.stringify(
      PENDING_KEY
    )});
      sessionStorage.setItem(${JSON.stringify(PENDING_SEATS)}, '{}');
    `);

    const navigated = Date.now();

    await page.goto(url);

    const first = await until(
      page,
      `return performance.getEntriesByName('civ:first-render')[0]?.startTime ?? null;`,
      { timeout: 120_000 }
    );

    if (!first) {
      throw new Error(
        `the game never drew: ${page.problems.slice(0, 5).join(' | ')}`
      );
    }

    // Settled: a second, by the page's clock, in which its frames came without a gap (none over 100 ms, so nothing
    // held it up) and none the game drew took it more than 4 ms. It needn't draw any: a map standing still asks for
    // none, so what's waited for must have begun before this is asked. Asked for two minutes by this clock, from a
    // second after its frames are first kept, so it's always a whole second that's judged.
    // Within a phase being recorded (`recording`), the frames kept so far are left: they're the phase's.
    const settle = async (since, recording = false) => {
      await page.run(
        recording
          ? `__bench.recording = true;`
          : `__bench.frames = []; __bench.recording = true;`
      );
      await sleep(600);

      const by = Date.now() + 120_000;

      while (Date.now() < by) {
        await sleep(500);

        const quiet = await page.run(
          `const now = performance.now(),
             ticks = [now - 1000, ...__bench.ticks.filter((time) => time > now - 1000), now],
             recent = __bench.frames.filter((frame) => frame.time > now - 1000);
           return __bench.ticks.length > 0 && __bench.ticks[0] <= now - 1000 &&
             ticks.every((time, at) => at === 0 || time - ticks[at - 1] <= 100) &&
             recent.every((frame) => frame.js < 4);`
        );

        if (quiet) {
          return Date.now() - since;
        }
      }

      return null;
    };

    const settled = await settle(navigated);

    if (settled === null) {
      console.error(
        '  never settled: measured as it is, perhaps still building'
      );
    }

    const marks = await page.run(
      `__bench.recording = false;
       const mark = (name) => Math.round(performance.getEntriesByName(name)[0]?.startTime ?? -1);
       const gl = __bench.gl, info = gl?.getExtension('WEBGL_debug_renderer_info');
       const canvas = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
       return {
         loadSent: mark('civ:load-sent'),
         gameData: mark('civ:game-data-received'),
         firstRender: mark('civ:first-render'),
         renderer: gl && info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl ? 'webgl, renderer hidden' : 'no webgl',
         canvas: canvas ? [canvas.width, canvas.height, canvas.clientWidth, canvas.clientHeight] : null,
         dpr: devicePixelRatio,
         reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
         visible: document.visibilityState,
         focused: document.hasFocus(),
         heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576),
         turn: (() => { ${turnText} })(),
       };`
    );

    results.load = { ...marks, settledMs: settled };
    console.error(`  load: ${JSON.stringify(results.load)}`);

    // The whole world shown, by the cheat menu's Reveal Map (`--reveal`): a late game's usually all explored, and
    //  that's the most there is to draw.
    if (has('reveal')) {
      const began = Date.now(),
        press = (find) =>
          page.run(
            `const found = (() => { ${find} })();
             found?.click();
             return found ? found.textContent.trim().slice(0, 40) || found.getAttribute('aria-label') : null;`
          ),
        opened = await press(
          `return [...document.querySelectorAll('button')].find((button) => /menu/i.test(button.getAttribute('aria-label') ?? button.title ?? ''));`
        );

      await sleep(500);
      // The engine answers from its worker in its own time, and the map may be drawing all the while, as what's on it
      // idles: a frame with more triangles than it drew before is the world come, and only then is it waited to
      // settle.
      const before = await page.run(`return __bench.lastDrawn ?? 0;`);

      // Timed while the world's built, as `building`: whether frames are missed as the land and what's on it are made.
      let settledMs = null,
        built = true;

      await record(
        page,
        'building',
        async () => {
          const revealed = await press(
            `return [...document.querySelectorAll('button, [role=menuitem]')].find((item) => item.textContent.trim() === 'Reveal Map');`
          );

          if (!revealed) {
            throw new Error(
              `no Reveal Map to press (the menu's button: ${opened})`
            );
          }

          if (
            !(await until(
              page,
              `return (__bench.lastDrawn ?? 0) > ${before} * 1.05;`,
              { timeout: 20_000 }
            ))
          ) {
            console.error(
              '  no more was drawn after Reveal Map: all in view explored already, or the 2D map'
            );
            built = false;
          }

          settledMs = await settle(began, true);
        },
        results,
        true
      );

      // Nothing more came to build: what was timed was the wait for it, not building.
      if (!built) {
        delete results.building;
      }

      results.reveal = {
        settledMs,
        heapMB: await page.run(
          `return Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576);`
        ),
      };
      console.error(`  reveal: ${JSON.stringify(results.reveal)}`);
    }

    // The pointer over the map, so its keys and wheel are the map's.
    await page.mouse('mouseMoved', WIDTH / 2, HEIGHT / 2, { buttons: 0 });

    await shot(page, 'opening');
    await record(page, 'still', () => sleep(3000), results);
    await record(page, 'pan', () => pan(page), results);
    await breakdown(page, 'byShader', results);

    // Out as far as it goes, by the wheel (`wheel`).
    await record(
      page,
      'zoomOut',
      async () => {
        await wheel(page, 240);
      },
      results,
      true
    );
    await shot(page, 'far');
    await record(page, 'stillFar', () => sleep(3000), results);
    await record(page, 'panFar', () => pan(page), results);
    await breakdown(page, 'byShaderFar', results);
    await record(
      page,
      'turn',
      async () => {
        for (let step = 0; step < 8; step++) {
          await page.key(']', 'BracketRight', 221, ']');
          await sleep(350);
        }
      },
      results
    );
    await record(
      page,
      'zoomIn',
      async () => {
        await wheel(page, -240);
      },
      results,
      true
    );
    await record(page, 'stillNear', () => sleep(3000), results);
    await shot(page, 'near');
    await record(page, 'panNear', () => pan(page), results);

    results.heapMB = await page.run(
      `return Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576);`
    );
  } finally {
    results.problems = [...new Set(page.problems)].slice(0, 8);
    page.close();
    server.close();
  }

  console.log(
    JSON.stringify(
      { label: LABEL, dsf: DSF, size: [WIDTH, HEIGHT], results },
      null,
      1
    )
  );
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
