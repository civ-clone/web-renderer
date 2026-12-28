// A game saved while a computer player is moving, loaded (#2266): that player can ask the person something, talks say,
//  before the person's own turn comes. The page has to have been sent the game by then, or it has no game to ask it in,
//  and nothing a plugin brings to the page for it.
//
// Played through the worker's own `Game` over a stub transport. The game is saved as a computer player's turn starts,
//  as the person's does, and waiting at its ending, which is then played on from, and each save is loaded in a process of its own, where the computer players do nothing but
//  ask the person one thing, once.
//
// Every save of it says which game it is, as its ending does, loaded or not (#1180).
//
//   --scenario save <file>   save to <file>.computer, <file>.person and <file>.ending
//   --scenario load <file>   load <file>, until the person's turn is handed over

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import ChoiceMeta from '@civ-clone/core-client/ChoiceMeta';
import Game from '@civ-clone/ui-worker-client/Game';
import Player from '@civ-clone/core-player/Player';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import civOnePlugins from './lib/plugins';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { dirname, join } from 'path';
import { instance as gameResultRegistryInstance } from '@civ-clone/core-turn-based-game/GameResultRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';

const scenarioIndex = process.argv.indexOf('--scenario'),
  scenario = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 1],
  file = scenarioIndex === -1 ? '' : process.argv[scenarioIndex + 2]!,
  // What the page hears that this is about, in the order it hears it.
  HEARD = ['gameData', 'turnEnded', 'chooseFromList', 'turnStarted'];

const play = (): void => {
  const receivers = new Map<string, (data: any) => void>(),
    heard: string[] = [],
    // Which game each save, and its ending, says it is.
    games: unknown[] = [],
    details = { civilization: 'Roman', turn: 1, year: -4000 },
    finish = (report: unknown): void => {
      writeFileSync(`${file}.games`, JSON.stringify(games));
      process.stdout.write(`${JSON.stringify(report)}\n`, () =>
        process.exit(0)
      );
    },
    transport: any = {
      receive: (channel: string, handler: (data: any) => void) => {
        receivers.set(channel, handler);

        return () => {};
      },
      receiveOnce: (channel: string, handler: (data: any) => void) => {
        receivers.set(channel, handler);

        return () => {};
      },
      reply: () => {},
      request: () => new Promise(() => {}),
      send: (channel: string, data: any) => {
        if (channel === 'saveGame') {
          writeFileSync(`${file}.${data.name}`, data.data);
          games.push(data.details.game, JSON.parse(data.data).game);
        }

        if (channel === 'gameOver') {
          games.push(data.game);
        }

        if (channel === 'loadFailed') {
          finish([`loadFailed: ${data.message}`]);
        }

        // Loaded at its ending: the person keeps playing.
        if (
          scenario === 'load' &&
          channel === 'notification' &&
          String(data).startsWith('loaded ') &&
          gameResultRegistryInstance.pending()
        ) {
          setTimeout(() => receivers.get('gameContinue')!(null), 1);
        }

        if (scenario !== 'load' || !HEARD.includes(channel)) {
          return;
        }

        heard.push(channel);

        // Answered with the first of what's offered, as the page does, a moment later.
        if (channel === 'chooseFromList') {
          const [choice] = data.choices();

          setTimeout(() => receivers.get('chooseFromList')!(choice.id()), 1);
        }

        if (channel === 'turnStarted') {
          finish(heard);
        }
      },
    },
    isPerson = (player: Player): boolean =>
      clientRegistryInstance.getByPlayer(player).constructor.name ===
      'DataTransferClient';

  new Game(transport, civOnePlugins);

  if (scenario === 'save') {
    const saved = new Set<string>();

    engine.on('player:turn-start', (player: Player): void => {
      const name = isPerson(player) ? 'person' : 'computer';

      if (saved.has(name)) {
        return;
      }

      saved.add(name);
      receivers.get('save')!({ name, details });

      if (saved.size === 2) {
        receivers.get('retire')!(null);
      }
    });

    // The game stops at the end of the turn it ended in, and is saved there once it has.
    engine.on('turn:end', (): void => {
      setTimeout((): void => {
        receivers.get('save')!({ name: 'ending', details });
        finish([
          ...saved,
          gameResultRegistryInstance.pending() ? 'ending' : 'not ended',
        ]);
      }, 0);
    });

    // The person's seat plays itself, so that nobody need answer its choices.
    receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });
    Object.entries({
      width: 40,
      height: 25,
      difficulty: 'Chieftain',
      // A computer player first, so that one moves before the person as each turn starts.
      seats: [{ kind: 'computer' }, { kind: 'human' }, { kind: 'computer' }],
    }).forEach(([name, value]) => receivers.get('setOption')!({ name, value }));
    receivers.get('start')!(null);

    return;
  }

  let asked = false;

  SimpleAIClient.prototype.takeTurn = async (): Promise<void> => {
    if (asked) {
      return;
    }

    asked = true;

    await clientRegistryInstance
      .entries()
      .find(({ constructor }) => constructor.name === 'DataTransferClient')!
      .chooseFromList(new ChoiceMeta<any>([true, false], 'load-mid-round'));
  };

  receivers.get('load')!({ data: readFileSync(file, 'utf8') });
};

if (scenario !== null) {
  play();
} else {
  const failures: string[] = [];
  let checks = 0;

  const expect = (
      description: string,
      actual: unknown,
      expected: unknown
    ): void => {
      checks++;

      const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

      if (a !== e) {
        failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
      }
    },
    run = (name: string, path: string): string[] =>
      JSON.parse(
        execFileSync(
          process.execPath,
          [process.argv[1]!, '--scenario', name, path],
          {
            encoding: 'utf8',
            maxBuffer: 256 * 1024 * 1024,
            timeout: 2 * 60 * 1000,
          }
        )
          .trim()
          .split('\n')
          .slice(-1)[0]!
      ),
    path = join(mkdtempSync(join(tmpdir(), 'load-mid-round-')), 'game');

  try {
    expect(
      'a game is saved as each kind of player’s turn starts, and at its ending',
      run('save', path).sort(),
      ['computer', 'ending', 'person']
    );

    const games: string[] = JSON.parse(readFileSync(`${path}.games`, 'utf8'));

    expect(
      'each save says which game it is, in the file and beside it, as the ending does: the same one throughout',
      [games.length, typeof games[0], new Set(games).size],
      [7, 'string', 1]
    );
    expect(
      'loaded on a computer player’s turn, the page has the game, and that the turn isn’t the person’s, before it’s asked anything',
      run('load', `${path}.computer`),
      ['gameData', 'turnEnded', 'chooseFromList', 'turnStarted']
    );
    expect(
      'loaded on the person’s own turn, it’s sent the game once, with the turn',
      run('load', `${path}.person`),
      ['gameData', 'turnStarted']
    );
    expect(
      'loaded at its ending and played on from, the page has the game before a computer player asks anything',
      run('load', `${path}.ending`),
      ['gameData', 'turnEnded', 'chooseFromList', 'turnStarted']
    );
    expect(
      'and its ending, loaded, says it is that game still',
      JSON.parse(readFileSync(`${path}.ending.games`, 'utf8')),
      [games[0]]
    );
  } finally {
    rmSync(dirname(path), { recursive: true, force: true });
  }

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL loadMidRound (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS loadMidRound (${checks} checks)\n`);
}
