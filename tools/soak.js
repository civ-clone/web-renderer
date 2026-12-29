#!/usr/bin/env node

// Whole headless games of any plugin set, on any grid, with either kind of player, several seeds at once
// (civ-clone/web-renderer#1008). Each game is `tests/engine/run.ts` in a process of its own; this reports how each
// ended, how long its turns took and anything that went wrong, and fails if any game did. docs/soak.md has more.
//
//   npm run soak -- --set civ1 --clients end-turn --games 8 --until-game-over
//   npm run soak -- --set civ2 --grid staggered-iso --forbid-prefix civ1- --games 8 --turns 150

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { webRenderer } = require('./lib/paths');
const { buildSync } = require('./lib/engineSources');
const { advancesAtEnd, bulbsAtEnd, describePace } = require('./lib/pace');

const START = '<<<conformance';
const END = 'conformance>>>';
const CLIENTS = ['simple-ai', 'end-turn'];
// The last turn a game played until it ends may reach: Civ1's ends by 2100 at the latest, near turn 550.
const UNTIL_GAME_OVER_LIMIT = 1000;

const usage = `usage: soak.js [options]

  --set <id>              the plugin set (src/js/pluginSets.ts), default its default
  --add-ons <a,b,…>       the add-ons ticked, by id, or none for the set alone; default those a new game has ticked
  --grid <topology>       square, staggered-iso or hex-odd-r, default square
  --clients <kind>        ${CLIENTS.join(' or ')}, default simple-ai
  --games <n>             games to play, seeds 1 to n, default 4
  --seeds <a,b,…>         these seeds instead
  --turns <n>             play to turn n, default 50; with --until-game-over, the limit (default ${UNTIL_GAME_OVER_LIMIT})
  --until-game-over       play until the game ends; reaching the turn limit first fails the game
  --without <id>          switch a rule set off (repeatable), as civ2-enhanced:ages
  --forbid-prefix <p>     fail a game whose rules include an id starting with p (repeatable)
  --players <n>           default 4
  --city-states <n>       city states beside them, default none; needs the City states add-on
  --width <n>, --height <n>  default 60 by 40 (an even height for staggered-iso and hex-odd-r)
  --difficulty <name>     a difficulty's class name, default King
  --jobs <n>              games at once, default half the CPUs
  --timeout <seconds>     per game, default 1800
  --people <n>            the first n players are people to the rules, though computer players play them, default none
  --person-level <level>  every 10 turns give those people advances until they know as many as the computer players'
                          median, or their leader (Civ2 only)
  --research-reference <level>
                          only price research as if they knew as many: median or leader (plain Civ2 only)
  --pace <file>           measure the pace of research (tests/engine/lib/pace.ts), adding each sample to file as JSON
                          lines and printing a table at the end
  --pace-every <n>        turns between samples, default 25
  --min-advances <n>      fail unless the players know n advances each on average at the end (needs --pace)
  --min-bulbs <n>         fail unless the players make n bulbs a turn each on average at the end (needs --pace)
  --grant-advances-at <n> at turn n every player learns every advance and the largest has the Apollo Program, to show
                          whether the space race can be won once research doesn't hold it back
  --save-at <n>           save each game as turn n starts, in --saves
  --from-saves            play each seed on from its save in --saves
  --saves <directory>     where the games saved are, one file a seed
  --checkpoint <n>        hash the whole game at turn n, to compare two runs (repeatable)
  --allow-errors          don't fail a game for errors it logged and carried on from
  --json <file>           write every game's report to file`;

const parseArguments = (args) => {
  const options = {
      addOns: null,
      allowErrors: false,
      clients: 'simple-ai',
      checkpoints: [],
      cityStates: null,
      difficulty: null,
      forbidPrefixes: [],
      without: [],
      fromSaves: false,
      games: 4,
      grantAdvancesAt: null,
      grid: null,
      height: null,
      jobs: Math.max(1, Math.floor(os.cpus().length / 2)),
      json: null,
      minAdvances: null,
      minBulbs: null,
      pace: null,
      paceEvery: 25,
      people: null,
      personLevel: null,
      researchReference: null,
      players: null,
      saveAt: null,
      saves: null,
      seeds: null,
      set: null,
      timeout: 1800,
      turns: null,
      untilGameOver: false,
      width: null,
    },
    number = (name, value) => {
      const parsed = Number(value);

      if (!Number.isInteger(parsed) || parsed < 1) {
        throw new Error(
          `${name} takes a whole number of at least 1, not '${value}'`
        );
      }

      return parsed;
    },
    level = (name, value) => {
      if (!['median', 'leader'].includes(value)) {
        throw new Error(`${name} takes median or leader, not '${value}'`);
      }

      return value;
    };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i],
      value = () => {
        if (i + 1 >= args.length) {
          throw new Error(`${arg} needs a value`);
        }

        return args[++i];
      };

    switch (arg) {
      case '--add-ons': {
        const ids = value();

        options.addOns = ids === 'none' ? [] : ids.split(',');
        break;
      }
      case '--allow-errors':
        options.allowErrors = true;
        break;
      case '--clients':
        options.clients = value();

        if (!CLIENTS.includes(options.clients)) {
          throw new Error(
            `--clients is ${CLIENTS.join(' or ')}, not '${options.clients}'`
          );
        }
        break;
      case '--difficulty':
        options.difficulty = value();
        break;
      case '--without':
        options.without.push(value());
        break;

      case '--forbid-prefix':
        options.forbidPrefixes.push(value());
        break;
      case '--games':
        options.games = number(arg, value());
        break;
      case '--grid':
        options.grid = value();
        break;
      case '--height':
        options.height = number(arg, value());
        break;
      case '--jobs':
        options.jobs = number(arg, value());
        break;
      case '--json':
        options.json = path.resolve(value());
        break;
      case '--checkpoint':
        options.checkpoints.push(number(arg, value()));
        break;
      case '--city-states':
        options.cityStates = number(arg, value());
        break;
      case '--grant-advances-at':
        options.grantAdvancesAt = number(arg, value());
        break;
      case '--min-advances':
        options.minAdvances = number(arg, value());
        break;
      case '--min-bulbs':
        options.minBulbs = number(arg, value());
        break;
      case '--pace':
        options.pace = path.resolve(value());
        break;
      case '--pace-every':
        options.paceEvery = number(arg, value());
        break;
      case '--people':
        options.people = number(arg, value());
        break;
      case '--players':
        options.players = number(arg, value());
        break;
      case '--person-level':
        options.personLevel = level(arg, value());
        break;
      case '--research-reference':
        options.researchReference = level(arg, value());
        break;
      case '--save-at':
        options.saveAt = number(arg, value());
        break;
      case '--from-saves':
        options.fromSaves = true;
        break;
      case '--saves':
        options.saves = path.resolve(value());
        break;
      case '--seeds':
        options.seeds = value()
          .split(',')
          .map((seed) => number('--seeds', seed));
        break;
      case '--set':
        options.set = value();
        break;
      case '--timeout':
        options.timeout = number(arg, value());
        break;
      case '--turns':
        options.turns = number(arg, value());
        break;
      case '--until-game-over':
        options.untilGameOver = true;
        break;
      case '--width':
        options.width = number(arg, value());
        break;
      case '--help':
      case '-h':
        console.log(usage);
        process.exit(0);
        break;
      default:
        throw new Error(`unknown argument '${arg}'\n\n${usage}`);
    }
  }

  options.seeds ??= Array.from({ length: options.games }, (_, i) => i + 1);

  // A seed is a game: the same one twice would only play it twice, and its two runs would share a file.
  if (new Set(options.seeds).size !== options.seeds.length) {
    throw new Error(
      `--seeds lists a seed more than once: ${options.seeds.join(',')}`
    );
  }
  if (options.minAdvances !== null && options.pace === null) {
    throw new Error('--min-advances needs --pace');
  }

  if (
    (options.personLevel !== null || options.researchReference !== null) &&
    !options.people
  ) {
    throw new Error('--person-level and --research-reference need --people');
  }

  // civ2-enhanced prices most advances by a rule of its own, which this leaves alone.
  if (options.researchReference !== null && options.set !== 'civ2') {
    throw new Error('--research-reference needs --set civ2');
  }

  if (options.minBulbs !== null && options.pace === null) {
    throw new Error('--min-bulbs needs --pace');
  }

  if (
    (options.saveAt !== null || options.fromSaves) !==
    (options.saves !== null)
  ) {
    throw new Error('--saves goes with --save-at or --from-saves');
  }

  options.turns ??= options.untilGameOver ? UNTIL_GAME_OVER_LIMIT : 50;

  return options;
};

// `run.ts`'s configuration for one game: only what was asked for, so `run.ts`'s defaults stay the conformance run's.
const configFor = (options, seed) => {
  const config = {
    seed,
    turns: options.turns,
    // Snapshots are for the conformance fixture, and a long game's outgrow the heap.
    checkpoints: options.checkpoints ?? [],
    clients: options.clients,
    forbidPrefixes: options.forbidPrefixes,
    without: options.without,
    untilGameOver: options.untilGameOver,
  };

  const saved = options.saves
    ? path.join(options.saves, `seed-${seed}.json.gz`)
    : null;

  [
    ['from', options.fromSaves ? saved : null],
    ['saveAt', options.saveAt ? { turn: options.saveAt, file: saved } : null],
    ['addOns', options.addOns],
    ['cityStates', options.cityStates],
    ['difficulty', options.difficulty],
    ['grantAdvancesAt', options.grantAdvancesAt ?? null],
    ['grid', options.grid],
    ['height', options.height],
    [
      'pace',
      options.pace ? { every: options.paceEvery, file: options.pace } : null,
    ],
    ['people', options.people ?? null],
    ['personLevel', options.personLevel ?? null],
    ['researchReference', options.researchReference ?? null],
    ['players', options.players],
    ['set', options.set],
    ['width', options.width],
  ].forEach(([key, value]) => {
    if (value !== null) {
      config[key] = value;
    }
  });

  return config;
};

const bundle = (directory) => {
  const outfile = path.join(directory, 'run.js');

  // As tools/conformance.js: the `.ts` sources, and `keepNames` because DataObject ids come from class names.
  buildSync({
    entryPoints: [path.join(webRenderer, 'tests', 'engine', 'run.ts')],
    bundle: true,
    keepNames: true,
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    outfile,
    logLevel: 'error',
  });

  return outfile;
};

// One game, in a process of its own. Its stdout goes to a file, which node writes synchronously, so a long game's
//  document isn't cut off by `process.exit()` before a pipe drains; the AI logs there too.
const play = (entry, directory, options, seed) =>
  new Promise((resolve) => {
    const outPath = path.join(directory, `seed-${seed}.out`),
      fd = fs.openSync(outPath, 'w'),
      started = Date.now(),
      stderr = [];
    let timedOut = false;

    const child = spawn(process.execPath, [entry], {
      cwd: webRenderer,
      env: {
        ...process.env,
        CONFORMANCE_CONFIG: JSON.stringify(configFor(options, seed)),
      },
      stdio: ['ignore', fd, 'pipe'],
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, options.timeout * 1000);

    let stderrLength = 0;

    child.stderr.on('data', (chunk) => {
      stderr.push(chunk);
      stderrLength += chunk.length;

      // The last 64 KB or so is plenty to see what went wrong.
      while (stderr.length > 1 && stderrLength - stderr[0].length > 65536) {
        stderrLength -= stderr.shift().length;
      }
    });

    child.on('close', (code, signal) => {
      clearTimeout(timer);
      fs.closeSync(fd);

      const output = fs.readFileSync(outPath, 'utf8'),
        start = output.indexOf(START),
        end = output.indexOf(END);
      let run = null,
        checksums = {};

      if (start !== -1 && end !== -1) {
        try {
          const document = JSON.parse(output.slice(start + START.length, end));

          run = document.run ?? null;
          checksums = document.checksums ?? {};
        } catch (e) {}
      }

      fs.unlinkSync(outPath);

      resolve({
        seed,
        code,
        signal,
        timedOut,
        seconds: (Date.now() - started) / 1000,
        stderr: Buffer.concat(stderr).toString('utf8'),
        checksums,
        run,
      });
    });
  });

// Why a game failed, if it did.
const problems = (game, options) => {
  const found = [];

  if (game.timedOut) {
    found.push(`timed out after ${options.timeout}s`);
  } else if (game.code !== 0 && game.run?.endReason !== 'isolation') {
    found.push(`exited ${game.code ?? game.signal}`);
  }

  if (!game.run) {
    found.push('no report');

    return found;
  }

  if (game.run.isolation.forbidden.length > 0) {
    found.push(
      `${
        game.run.isolation.forbidden.length
      } forbidden rule id(s): ${game.run.isolation.forbidden
        .slice(0, 5)
        .join(', ')}${game.run.isolation.forbidden.length > 5 ? ', …' : ''}`
    );
  }

  if (game.run.errors > 0 && !options.allowErrors) {
    found.push(`${game.run.errors} error(s) logged`);
  }

  if (options.untilGameOver && game.run.endReason !== 'game-over') {
    found.push(`no ending by turn ${options.turns}`);
  }

  return found;
};

const pad = (value, width) => String(value).padEnd(width);

// A game's counters (`tests/engine/lib/counters.ts`), summed over its players: `null` for a report without them.
const totals = (counters) => {
  if (!counters) {
    return null;
  }

  const sum = {
    governmentTurns: {},
    governmentChanges: 0,
    revolutions: 0,
    unitsBuilt: 0,
    unitsBuiltByKind: {},
    apolloBuilt: 0,
    spaceshipParts: 0,
    spaceshipsLaunched: 0,
    spaceshipsArrived: 0,
    barbarianAdvances: 0,
  };

  counters.players.forEach((player) => {
    Object.entries(player.governmentTurns).forEach(([government, turns]) => {
      sum.governmentTurns[government] =
        (sum.governmentTurns[government] ?? 0) + turns;
    });
    Object.entries(player.unitsBuiltByKind).forEach(([kind, count]) => {
      sum.unitsBuiltByKind[kind] = (sum.unitsBuiltByKind[kind] ?? 0) + count;
    });
    [
      'governmentChanges',
      'revolutions',
      'unitsBuilt',
      'apolloBuilt',
      'spaceshipParts',
      'spaceshipsLaunched',
      'spaceshipsArrived',
    ].forEach((key) => {
      sum[key] += player[key] ?? 0;
    });

    if (player.barbarian) {
      sum.barbarianAdvances += player.advancesKnown ?? 0;
    }
  });

  return { ...sum, game: counters.game };
};

// Adds `next`'s totals into `into`, for the soak's own.
const addTotals = (into, next) => {
  Object.entries(next).forEach(([key, value]) => {
    if (typeof value === 'number') {
      into[key] = (into[key] ?? 0) + value;
    } else {
      into[key] = addTotals(into[key] ?? {}, value);
    }
  });

  return into;
};

// What the counters came to, on a few lines for the console.
const describeTotals = (sum, indent) => {
  const list = (counts) =>
    Object.entries(counts)
      .map(([key, value]) => `${key} ${value}`)
      .join(', ') || 'none';
  const game = sum.game;

  return [
    `governments (player turns): ${list(sum.governmentTurns)}; changes ${
      sum.governmentChanges
    }, revolutions ${sum.revolutions}`,
    `treaties: ceasefire ${game.ceasefire}, peace ${game.peace}, alliance ${game.alliance}, war ${game.war}`,
    `units built ${sum.unitsBuilt}: ${list(sum.unitsBuiltByKind)}`,
    `space: Apollo ${sum.apolloBuilt}, parts ${sum.spaceshipParts}, launched ${sum.spaceshipsLaunched}, arrived ${sum.spaceshipsArrived}`,
    `barbarians: raids at sea ${game.barbarianRaidsAtSea}, uprisings ${game.barbarianUprisings}, from huts ${game.barbarianHuts}, landings ${game.barbarianLandings}, cities taken ${game.citiesTakenByBarbarians}, ransoms ${game.barbarianRansoms}, advances known ${sum.barbarianAdvances}`,
    `civil wars ${game.civilWars}, global warmings ${game.globalWarmings}, meltdowns ${game.nuclearMeltdowns}, respawns ${game.respawns}`,
  ]
    .map((text) => `${indent}${text}`)
    .join('\n');
};

// What the game's add-ons did, on a line: how many of their rules ran, and the ids of those that never did.
const describeAddOns = (run, indent) => {
  const rules = Object.entries(run.addOnRules ?? {}),
    idle = rules.filter(([, times]) => times === 0).map(([id]) => id);

  return run.addOns?.length > 0
    ? `\n${indent}add-ons ${run.addOns.join(', ')}: ${
        rules.length - idle.length
      } of ${rules.length} rules ran${
        idle.length > 0 ? `; never: ${idle.join(', ')}` : ''
      }`
    : '';
};

const line = (game, found) => {
  const run = game.run;

  if (!run) {
    return `seed ${pad(game.seed, 4)} FAIL  ${found.join('; ')}`;
  }

  const ending = run.ending
    ? `${run.ending.route} turn ${run.ending.turn} (${run.ending.year})`
    : run.endReason;

  return [
    `seed ${pad(game.seed, 4)}`,
    pad(found.length > 0 ? 'FAIL' : 'ok', 5),
    pad(ending, 28),
    `last turn ${pad(run.turn, 4)} (${pad(run.year, 5)})`,
    `${pad(run.msPerTurn ?? '-', 7)} ms/turn`,
    `${pad(run.errors, 3)} errors`,
    `${game.seconds.toFixed(1)}s`,
    found.length > 0 ? `\n           ${found.join('; ')}` : '',
    run.counters
      ? `\n${describeTotals(totals(run.counters), '           ')}`
      : '',
    describeAddOns(run, '           '),
  ].join('  ');
};

const pool = async (items, size, work) => {
  const results = [];
  let next = 0;

  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;

        results[index] = await work(items[index]);
      }
    })
  );

  return results;
};

const main = async () => {
  let options;

  try {
    options = parseArguments(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }

  if (options.saveAt !== null) {
    // Before the games are played, not after hours of them.
    fs.mkdirSync(options.saves, { recursive: true });
  }

  if (options.fromSaves) {
    const missing = options.seeds
      .map((seed) => path.join(options.saves, `seed-${seed}.json.gz`))
      .filter((file) => !fs.existsSync(file));

    if (missing.length > 0) {
      console.error(`no such save: ${missing.join(', ')}`);
      process.exit(2);
    }
  }

  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'soak-')),
    started = Date.now();

  console.log(
    `soak: set ${options.set ?? '(default)'}, grid ${
      options.grid ?? 'square'
    }, ${options.clients} clients, ${options.seeds.length} game(s), ${
      options.untilGameOver
        ? `until game over (limit turn ${options.turns})`
        : `${options.turns} turns`
    }${
      options.forbidPrefixes.length > 0
        ? `, forbidding ${options.forbidPrefixes.join(', ')}`
        : ''
    }, ${Math.min(options.jobs, options.seeds.length)} at once`
  );

  const entry = bundle(directory);

  const games = await pool(options.seeds, options.jobs, async (seed) => {
    const game = await play(entry, directory, options, seed),
      found = problems(game, options);

    console.log(line(game, found));

    if (found.length > 0 && game.stderr.trim() !== '' && !game.run) {
      console.log(
        game.stderr
          .trim()
          .split('\n')
          .slice(-15)
          .map((text) => `           ${text}`)
          .join('\n')
      );
    }

    return { ...game, problems: found };
  });

  fs.rmSync(directory, { recursive: true, force: true });

  const failed = games.filter((game) => game.problems.length > 0),
    seconds = (Date.now() - started) / 1000,
    counted = games
      .map((game) => totals(game.run?.counters))
      .filter((sum) => sum !== null),
    endings = games
      .map((game) => game.run?.ending?.route)
      .filter((route) => route !== undefined)
      .reduce((all, route) => ({ ...all, [route]: (all[route] ?? 0) + 1 }), {});

  if (counted.length > 0) {
    console.log(
      `\nall ${counted.length} game(s): endings ${
        Object.entries(endings)
          .map(([route, count]) => `${route} ${count}`)
          .join(', ') || 'none'
      }\n${describeTotals(
        counted.reduce((all, sum) => addTotals(all, sum), {}),
        '  '
      )}`
    );
  }

  const paces = games
      .filter((game) => game.run?.pace)
      .map((game) => ({ seed: game.seed, pace: game.run.pace })),
    shortfalls = [
      ['advances a player', advancesAtEnd, options.minAdvances],
      ['bulbs a turn a player', bulbsAtEnd, options.minBulbs],
    ]
      .filter(([, , least]) => least !== null)
      .map(([what, read, least]) => [
        what,
        paces.length > 0 ? read(paces.map(({ pace }) => pace)) : 0,
        least,
      ])
      .filter(([, value, least]) => value < least),
    tooSlow = shortfalls.length > 0;

  if (paces.length > 0) {
    console.log(`\n${describePace(paces)}`);
  }

  shortfalls.forEach(([what, value, least]) =>
    console.log(
      `\nresearch is too slow: ${value.toFixed(
        1
      )} ${what}, expected at least ${least}`
    )
  );

  if (options.json) {
    fs.writeFileSync(
      options.json,
      JSON.stringify(
        {
          options,
          seconds,
          games: games.map(({ stderr, ...game }) => game),
        },
        null,
        2
      ) + '\n'
    );
  }

  console.log(
    `\n${failed.length === 0 && !tooSlow ? 'PASS' : 'FAIL'} soak: ${
      games.length - failed.length
    } of ${games.length} game(s) clean in ${seconds.toFixed(1)}s`
  );

  process.exit(failed.length === 0 && !tooSlow ? 0 : 1);
};

if (require.main === module) {
  main();
}

module.exports = { configFor, parseArguments, totals };
