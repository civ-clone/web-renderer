// Can a game that is passed on as a file be hosted from one (#2128)? Three people and a computer player, through the
//  worker's own `Game`, each page's part in a process of its own:
//
// - a file made for one person to open is hosted by another, who says which seat is theirs, with the person the file
//   is for playing their own seat from somewhere else (#162), and the third away;
// - the one somewhere else is sent their own game, once, and what the file kept for them, and nobody else's;
// - the game stops at the turn of the one away, everybody is told, and the file made there has all three as people;
// - that file opens for the one it is for, with nobody connected;
// - a seat given to somebody who isn't connected is somebody away's, the same person can't have two, and a game with
//   nobody at the host's own page isn't hosted.
//
//   --scenario make <out>              set the game up, play to the second person's turn, save to <out>
//   --scenario host <in> <out> <how>   load <in> as the first person with others connected, <how>; save to <out>
//   --scenario open <in>               load <in> with nobody connected

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ClientDescriptor } from '@civ-clone/core-save-game/SaveGame';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as currentPlayerRegistryInstance } from '@civ-clone/core-player/CurrentPlayerRegistry';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import Game from '@civ-clone/ui-worker-client/Game';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import MandatoryPlayerAction from '@civ-clone/core-player/MandatoryPlayerAction';
import { instance as playerWorldRegistryInstance } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import civOnePlugins from './lib/plugins';
import reconstituteData from '@civ-clone/core-data-client/reconstituteData';
import { savedSeats } from '@civ-clone/ui-protocol/lib/savedSeats';

type Report = {
  failed: string | null;
  // Why the load was refused, if it was.
  refused: string | null;
  // Whether a guest's going was said while the game was being put back.
  heardGone?: boolean;
  // Each person, by name, and the player that is theirs.
  people: { [name: string]: string };
  // The players the host's page was sent whole, and each guest's page, by who is connected.
  sentWhole: string[];
  guests: {
    [id: string]: {
      // How many times they were sent the game before their first turn was handed over, and whose it was.
      games: number;
      whole: string[];
      channels: string[];
      // What they were told of the game, and the lines along the top of the page.
      told: unknown[];
      progress: unknown[];
    };
  };
  // Whether anybody somewhere else was sent the game before the host's own page was.
  guestsFirst: boolean;
  // Who the page was asked to pass things on to that isn't connected.
  strays: string[];
  bound: string[];
  passedOn: {
    name: string | null;
    civilization: string | null;
    seats?: unknown;
    gone?: boolean;
    computer?: boolean;
  } | null;
  stoppedAt: string | null;
  passedOnTimes?: number;
  // The turn handed over at the host's own page, if it was.
  turnStarted: boolean;
  // Of the file the scenario loaded: what it kept for each person.
  kept: { [playerId: string]: unknown[] };
  // Of the file the scenario wrote.
  clients: ClientDescriptor[];
  opensAs: string | null;
  handovers: unknown[];
  notices: { [playerId: string]: unknown[] };
};

const SEATS = [
    { kind: 'human', name: 'Ann' },
    { kind: 'human', name: 'Bob' },
    { kind: 'human', name: 'Cat' },
    { kind: 'computer' },
  ],
  OPTIONS = { width: 40, height: 25, difficulty: 'Chieftain' };

const scenarioIndex = process.argv.indexOf('--scenario'),
  scenario = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 1],
  [input, output, how] =
    scenarioIndex === -1 ? [] : process.argv.slice(scenarioIndex + 2);

const play = (name: string, from: string, to?: string): void => {
  const receivers = new Map<string, (data: any, meta?: any) => void>(),
    sent: { channel: string; data: any }[] = [],
    remote: { seat: string; channel: string; data: any }[] = [],
    transport: any = {
      receive: (channel: string, handler: (data: any, meta?: any) => void) => {
        receivers.set(channel, handler);

        return () => receivers.delete(channel);
      },
      receiveOnce: () => () => {},
      reply: () => {},
      request: () => new Promise(() => {}),
      send: (channel: string, data: any) => {
        if (channel === 'remote') {
          const message = structuredClone(data.message);

          if (message.channel === 'gameData' && !has('gameData')) {
            report.guestsFirst = true;
          }

          remote.push({
            seat: data.seat,
            channel: message.channel,
            data: message.data,
          });

          return;
        }

        sent.push({ channel, data: structuredClone(data) });
      },
    },
    until = async (done: () => boolean, tries = 6000): Promise<boolean> => {
      for (let i = 0; i < tries; i++) {
        if (done()) {
          return true;
        }

        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      return false;
    },
    has = (channel: string): boolean =>
      sent.some((message) => message.channel === channel),
    connected: string[] = [],
    report: Report = {
      failed: null,
      refused: null,
      people: {},
      sentWhole: [],
      guests: {},
      guestsFirst: false,
      strays: [],
      bound: [],
      passedOn: null,
      stoppedAt: null,
      turnStarted: false,
      kept: {},
      clients: [],
      opensAs: null,
      handovers: [],
      notices: {},
    },
    whole = (messages: { channel: string; data: any }[]): string[] => [
      ...new Set(
        messages
          .filter(({ channel }) => channel === 'gameData')
          .map(({ data }) => (reconstituteData(data) as any).player.id)
      ),
    ],
    finish = (failed: string | null = null): never => {
      report.failed = failed;
      report.refused =
        sent.find(({ channel }) => channel === 'loadFailed')?.data.message ??
        null;
      report.sentWhole = whole(sent);
      report.turnStarted = has('turnStarted');
      report.strays = [
        ...new Set(
          remote
            .map(({ seat }) => seat)
            .filter((seat) => !connected.includes(seat))
        ),
      ];
      report.guests = Object.fromEntries(
        connected.map((id) => {
          const theirs = remote.filter(({ seat }) => seat === id),
            first = theirs.findIndex(
              ({ channel }) => channel === 'turnStarted'
            );

          return [
            id,
            {
              games: (first === -1
                ? theirs
                : theirs.slice(0, first + 1)
              ).filter(({ channel }) => channel === 'gameData').length,
              whole: whole(theirs),
              channels: theirs
                .map(({ channel }) => channel)
                .filter(
                  (channel, index, all) => all.indexOf(channel) === index
                ),
              told: theirs
                .filter(({ channel }) => channel === 'gameNotification')
                .map(({ data }) => data),
              progress: theirs
                .filter(({ channel }) => channel === 'notification')
                .map(({ data }) => data),
            },
          ];
        })
      );
      report.bound = playerRegistryInstance
        .entries()
        .map(
          (player) =>
            clientRegistryInstance.getBy('player', player)[0]?.constructor
              .name ?? 'none'
        );

      process.stdout.write(JSON.stringify(report) + '\n');
      process.exit(0);
    },
    passOn = async (): Promise<void> => {
      if (
        !(await until(
          () => has('passOn') || has('workerError') || has('loadFailed')
        ))
      ) {
        finish('the game never stopped at the turn of somebody away');
      }

      if (has('workerError') || has('loadFailed')) {
        finish();
      }

      report.passedOn = sent.find(({ channel }) => channel === 'passOn')!.data;
      report.stoppedAt =
        currentPlayerRegistryInstance.entries()[0]?.id() ?? null;

      receivers.get('save')!({ name: 'passed on', passOn: true });

      const saved = sent.find(({ channel }) => channel === 'saveGame');

      if (!saved) {
        finish('nothing was saved');
      }

      const file = JSON.parse(saved!.data.data);

      report.clients = file.clients;
      report.opensAs = file.opensAs ?? null;
      report.handovers = file.handovers ?? [];
      report.notices = file.notices ?? {};

      if (to) {
        writeFileSync(to, saved!.data.data);
      }
    };

  console.error = () => {};
  console.warn = () => {};

  new Game(transport, civOnePlugins);

  (async (): Promise<void> => {
    // Whoever is at the page has automation play for them, so that nobody need answer for them.
    if (name !== 'open') {
      receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });
    }

    if (name === 'make') {
      Object.entries({ ...OPTIONS, seats: SEATS }).forEach(([option, value]) =>
        receivers.get('setOption')!({ name: option, value })
      );

      to = from;

      receivers.get('start')!(null);

      await passOn();

      finish();
    }

    const data = readFileSync(from, 'utf8'),
      file = JSON.parse(data);

    savedSeats(file).forEach(({ playerId, seat }) => {
      if (seat.kind === 'human' && seat.name !== undefined) {
        report.people[seat.name] = playerId;
      }
    });

    // Something the file kept for Bob, as one made after he had been away a while would have.
    if (how === 'guest') {
      file.notices = {
        ...file.notices,
        [report.people.Bob]: [
          { hierarchy: { key: 'Kept.for-bob', data: {} }, objects: {} },
        ],
      };
    }

    report.kept = file.notices ?? {};

    if (name === 'open') {
      receivers.get('load')!({ data });

      await until(
        () => has('turnStarted') || has('loadFailed') || has('passOn')
      );

      finish();
    }

    const { Ann, Bob, Cat } = report.people,
      seat = (name: string, remote: string) => ({
        kind: 'human',
        name,
        remote,
      }),
      mine = { kind: 'human', name: 'Ann', here: true },
      say = (ids: string[]): void => {
        connected.push(...ids);
        receivers.get('setOption')!({ name: 'remoteSeats', value: ids });
        // What each typed as their name, and the host: for seats nobody named, which these aren't.
        receivers.get('setOption')!({
          name: 'playerNames',
          value: {
            host: 'Hattie',
            guests: Object.fromEntries(ids.map((id) => [id, `typed ${id}`])),
          },
        });
      };

    // A turn played from somewhere else: no orders for any unit, the first of whatever else is asked, and its end.
    const endTurn = async (seat: string, playerId: string): Promise<void> => {
      const player = playerRegistryInstance
          .entries()
          .find((candidate) => candidate.id() === playerId)!,
        handled = (): number =>
          remote.filter(
            (message) =>
              message.seat === seat && message.channel === 'actionHandled'
          ).length,
        act = async (action: { [key: string]: unknown }): Promise<void> => {
          const before = handled();

          receivers.get('remote')!({
            seat,
            message: { channel: 'action', data: action },
          });

          if (!(await until(() => handled() > before))) {
            finish(`no answer to ${JSON.stringify(action)}`);
          }
        };

      for (let step = 0; step < 300; step++) {
        const [mandatory] = player
          .actions()
          .filter(
            (action) =>
              action instanceof MandatoryPlayerAction &&
              action.constructor.name !== 'EndTurn'
          );

        if (!mandatory) {
          await act({ name: 'EndTurn' });

          return;
        }

        const value: any = mandatory.value();

        if (mandatory.constructor.name === 'ChooseResearch') {
          await act({
            name: 'ChooseResearch',
            id: value.id(),
            chosen: value.available()[0].name,
          });
        } else if (mandatory.constructor.name === 'ActiveUnit') {
          await act({
            name: 'ActiveUnit',
            id: value.id(),
            unitAction: 'NoOrders',
            target: playerWorldRegistryInstance
              .getByPlayer(player)
              .getByTile(value.tile())!
              .id(),
          });
        } else {
          finish(`asked for ${mandatory.constructor.name}`);
        }
      }

      finish('the turn never ran out of things to do');
    };

    // Bob, whom the file is for, plays from somewhere else; Ann hosts; Cat is away.
    if (how === 'guest') {
      say(['bob']);
      receivers.get('load')!({
        data: JSON.stringify(file),
        seats: { [Bob]: seat('Bob', 'bob'), [Ann]: mine },
      });

      // Theirs to play, as the file is at their turn.
      if (
        !(await until(
          () =>
            remote.some(({ channel }) => channel === 'turnStarted') ||
            has('loadFailed')
        ))
      ) {
        finish('the turn was never handed to the one somewhere else');
      }

      if (has('loadFailed')) {
        finish();
      }

      // They play their turn out: on to Cat, who follows them, in the same turn.
      await endTurn('bob', Bob);

      await passOn();

      finish();
    }

    // A file at Cat's turn, hosted by Cat with Bob joined and Ann away: Bob is sent the game as it is put back, though
    //  the turn isn't his, and who the game waits for.
    if (how === 'later') {
      say(['bob']);
      receivers.get('load')!({
        data,
        seats: {
          [Bob]: seat('Bob', 'bob'),
          [Cat]: { kind: 'human', name: 'Cat', here: true },
        },
      });

      await passOn();

      finish();
    }

    // Bob goes while the game is being put back: he is waited for, as anybody who goes is. The page says both that
    //  nobody is connected and that he has gone, as the host's page does: heard once his seat is there and before
    //  the game moves, which is when it was taken as the computer's to play.
    if (how === 'left') {
      say(['bob']);
      engine.once('game:loaded', (): void => {
        receivers.get('setOption')!({ name: 'remoteSeats', value: [] });
        receivers.get('remote')!({ seat: 'bob', gone: true });
        report.heardGone = true;
      });
      receivers.get('load')!({
        data,
        seats: { [Bob]: seat('Bob', 'bob'), [Ann]: mine },
      });

      await passOn();

      // With three people in the game, the computer's playing for them isn't the host's alone to say.
      receivers.get('playFor')!(null);
      await new Promise((resolve) => setTimeout(resolve, 500));

      report.stoppedAt =
        currentPlayerRegistryInstance.entries()[0]?.id() ?? null;
      report.passedOnTimes = sent.filter(
        ({ channel }) => channel === 'passOn'
      ).length;

      finish();
    }

    // Bob's seat given to somebody who isn't connected: Bob is away, and it is his turn.
    if (how === 'stale') {
      say(['bob']);
      receivers.get('load')!({
        data,
        seats: { [Bob]: seat('Bob', 'somebody-else'), [Ann]: mine },
      });

      await passOn();

      finish();
    }

    // One person connected, given two seats: they have the first, and the other is away.
    if (how === 'twice') {
      say(['bob']);
      receivers.get('load')!({
        data,
        seats: {
          [Bob]: seat('Bob', 'bob'),
          [Cat]: seat('Cat', 'bob'),
          [Ann]: mine,
        },
      });

      await until(
        () =>
          remote.some(({ channel }) => channel === 'turnStarted') ||
          has('loadFailed')
      );

      finish();
    }

    // The page doesn't say whose seat is its own: not the one played from somewhere else, though the file is theirs.
    if (how === 'unsaid') {
      say(['bob']);
      receivers.get('load')!({ data, seats: { [Bob]: seat('Bob', 'bob') } });

      await until(
        () =>
          remote.some(({ channel }) => channel === 'turnStarted') ||
          has('loadFailed')
      );

      // Whose the host's page has, once it is sent anything.
      receivers.get('remote')!({ seat: 'bob', gone: true });

      await until(() => has('gameData') || has('passOn'));

      finish();
    }

    // Everybody somewhere else, and nobody at the page.
    if (how === 'nobody') {
      say(['ann', 'bob', 'cat']);
      receivers.get('load')!({
        data,
        seats: {
          [Ann]: seat('Ann', 'ann'),
          [Bob]: seat('Bob', 'bob'),
          [Cat]: seat('Cat', 'cat'),
        },
      });

      await until(() => has('loadFailed') || has('gameData'), 1500);

      finish();
    }

    finish(`no such way to host: ${how}`);
  })().catch((error: any): void => {
    process.stderr.write(`${error?.stack ?? error}\n`);
    process.exit(1);
  });
};

if (scenario !== null) {
  if (!['make', 'host', 'open'].includes(scenario) || !input) {
    process.stderr.write(`FAIL hostFromFile: bad scenario '${scenario}'\n`);
    process.exit(1);
  }

  play(scenario, input, output);
} else {
  const failures: string[] = [];
  let checks = 0,
    finished = false;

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
  };

  // A run that stops before it reports has checked nothing (#473).
  process.on('exit', (code: number): void => {
    if (code === 0 && !finished) {
      process.stderr.write(
        'FAIL hostFromFile: stopped before the checks ran\n'
      );
      process.exitCode = 1;
    }
  });

  const run = (...args: string[]): Report => {
    try {
      const out = execFileSync(
        process.execPath,
        [...process.execArgv, __filename, '--scenario', ...args],
        { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
      );

      return JSON.parse(out.trim().split('\n').pop()!);
    } catch (error: any) {
      process.stderr.write(
        `FAIL hostFromFile: '${args[0]}' failed\n${error?.stderr ?? error}\n`
      );
      process.exit(1);
    }
  };

  const directory = mkdtempSync(join(tmpdir(), 'host-from-file-')),
    first = join(directory, 'first.json'),
    second = join(directory, 'second.json'),
    kinds = (clients: ClientDescriptor[], people: Report['people']) =>
      Object.fromEntries(
        Object.entries(people).map(([name, playerId]) => {
          const descriptor: any = clients.find(
            (client) => client.playerId === playerId
          );

          return [name, [descriptor?.kind, descriptor?.name]];
        })
      );

  // Ann sets the game up, and it stops at Bob's turn.
  const made = run('make', first);

  expect('the game is set up', made.failed, null);
  expect('and stops for Bob', made.passedOn?.name, 'Bob');

  // Ann hosts from that file, though it is Bob's to open: Bob joins, and Cat is away.
  const hosted = run('host', first, second, 'guest'),
    { Ann, Bob, Cat } = hosted.people;

  expect('a file is hosted with somebody connected', hosted.failed, null);
  expect('and isn’t refused', hosted.refused, null);
  expect(
    'the host plays the seat they say is theirs, and is sent nobody else’s game',
    hosted.sentWhole,
    [Ann]
  );
  expect(
    'the one somewhere else is sent their own game, and nobody else’s',
    hosted.guests.bob?.whole,
    [Bob]
  );
  expect('once, as their turn is handed over', hosted.guests.bob?.games, 1);
  expect(
    'with what the file kept for them',
    JSON.stringify(hosted.guests.bob?.told ?? []).includes('Kept.for-bob'),
    true
  );
  expect('nothing goes to anybody who isn’t connected', hosted.strays, []);
  expect(
    'the game stops at the turn of the one who is away',
    [hosted.passedOn?.name, hosted.stoppedAt],
    ['Cat', Cat]
  );
  expect(
    'and whoever is somewhere else is told it has gone to a file',
    hosted.guests.bob?.progress.some(
      (notice: any) => notice?.key === 'Game.progress.passed-on'
    ),
    true
  );
  expect(
    'the file made there has all three as people, by name',
    kinds(hosted.clients, hosted.people),
    { Ann: ['human', 'Ann'], Bob: ['human', 'Bob'], Cat: ['human', 'Cat'] }
  );
  expect('and is Cat’s to open', hosted.opensAs, Cat);
  expect('its history says it was passed on twice', hosted.handovers.length, 2);

  // Cat opens it alone.
  const opened = run('open', second);

  expect('that file opens with nobody connected', opened.refused, null);
  expect('as Cat, whose turn it is', opened.sentWhole, [Cat]);
  expect('and it is handed over', opened.turnStarted, true);
  expect('with nothing sent anywhere else', opened.strays, []);

  // Hosted at somebody else's turn.
  const later = run('host', second, '', 'later');

  expect(
    'hosted at the host’s own turn, the one somewhere else is sent their game as it is put back, before the host’s turn is, once',
    [
      later.refused,
      later.guests.bob?.whole,
      later.guests.bob?.games,
      later.guestsFirst,
    ],
    [null, [Bob], 1, true]
  );
  expect(
    'and who the game is waiting for',
    later.guests.bob?.progress.some((notice: any) =>
      ['Game.progress.player', 'Game.progress.unmet-player'].includes(
        notice?.key
      )
    ),
    true
  );
  expect(
    'the host plays their own seat, and the game stops for the one away',
    [later.sentWhole, later.passedOn?.name],
    [[Cat], 'Ann']
  );
  expect(
    'said with who plays from a page of their own, for the game to be opened at this page with them still in it',
    later.passedOn?.seats,
    { [Bob]: { kind: 'human', name: 'Bob', remote: 'bob' } }
  );

  // Gone before the game is back.
  const left = run('host', first, '', 'left');

  expect(
    'somebody who goes while the game is put back is waited for, as anybody who goes is: the game is theirs to be sent, and not the computer’s to play alone with three people in it',
    [
      left.heardGone,
      left.refused,
      left.passedOn?.name,
      left.passedOn?.gone,
      left.passedOn?.computer,
    ],
    [true, null, 'Bob', true, false]
  );
  expect(
    'and the host’s asking for the computer to play is refused: the game still waits for them',
    [left.stoppedAt, left.passedOnTimes],
    [Bob, 1]
  );

  // A seat given to somebody who isn't connected.
  const stale = run('host', first, '', 'stale');

  expect(
    'a seat given to somebody who isn’t connected is somebody away’s: the game stops for them',
    [stale.refused, stale.passedOn?.name, stale.stoppedAt],
    [null, 'Bob', Bob]
  );
  expect('and nothing is sent for them', stale.strays, []);
  expect(
    'stopped again where the file already was, for the same person, its history has that stop once, and whom it was for',
    stale.handovers.map((entry: any) => entry.to),
    [Bob]
  );
  expect('nor to whoever is connected', stale.guests.bob?.whole, []);

  // One connection, two seats.
  const twice = run('host', first, '', 'twice');

  expect(
    'somebody connected has one seat, however many they are given',
    [twice.refused, twice.guests.bob?.whole],
    [null, [Bob]]
  );

  // Whose seat is the page's, unsaid.
  const unsaid = run('host', first, '', 'unsaid');

  expect(
    'a page that doesn’t say whose seat is its own never has the one played from somewhere else',
    [unsaid.refused, unsaid.guests.bob?.whole, unsaid.sentWhole.includes(Bob)],
    [null, [Bob], false]
  );

  // Nobody at the page.
  const nobody = run('host', first, '', 'nobody');

  expect(
    'a game with everybody somewhere else and nobody at the page isn’t hosted',
    [typeof nobody.refused, nobody.sentWhole, nobody.guests.ann?.whole],
    ['string', [], []]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL hostFromFile (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS hostFromFile (${checks} checks)\n`);
}
