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
    between?: { game: string; from: string; to: string };
    name: string | null;
    civilization: string | null;
    seats?: unknown;
    gone?: boolean;
    votes?: unknown;
  } | null;
  stoppedAt: string | null;
  passedOnTimes?: number;
  votes?: unknown;
  filed?: unknown;
  // Whom the file says the computer plays for by agreement.
  agreed?: unknown;
  // Whether the game went on at an answer to a question no longer asked.
  stale?: boolean;
  // How much the one away had been told, before the computer played for them and after.
  toldThem?: number[];
  over?: boolean;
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
    if (how === 'guest' || how === 'kept' || how === 'waited') {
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
    // What a file kept for Bob is still his when his page goes as the game is put back: in the file made while he is
    //  gone, and sent to his page when it is back.
    //  `waited`, where the page says nobody is connected, so he is waited for and it is his own turn the game stops at.
    if (how === 'kept' || how === 'waited') {
      say(['bob']);
      engine.once('game:loaded', (): void => {
        if (how === 'waited') {
          receivers.get('setOption')!({ name: 'remoteSeats', value: [] });
        }

        receivers.get('remote')!({ seat: 'bob', gone: true });
      });
      receivers.get('load')!({
        data: JSON.stringify(file),
        seats: { [Bob]: seat('Bob', 'bob'), [Ann]: mine },
      });

      await passOn();

      const told = (): unknown[] =>
          remote
            .filter(
              (message) =>
                message.seat === 'bob' && message.channel === 'gameNotification'
            )
            .map(({ data }) => (data as any)?.hierarchy?.key ?? null),
        before = told();

      const sofar = remote.length;

      receivers.get('remote')!({ seat: 'bob', here: true });
      await until(() => told().length > 0);
      receivers.get('save')!({ name: 'back' });

      // What his page was sent on coming back, in order, of the game, his turn and what was kept.
      const order = remote
        .slice(sofar)
        .filter(
          (message) =>
            message.seat === 'bob' &&
            ['gameData', 'turnStarted', 'gameNotification'].includes(
              message.channel
            )
        )
        .map(({ channel }) => channel);
      report.stoppedAt =
        currentPlayerRegistryInstance.entries()[0]?.id() ?? null;

      const back = JSON.parse(
        sent.filter(({ channel }) => channel === 'saveGame').at(-1)!.data.data
      );

      report.votes = [
        before,
        (report.notices[Bob] ?? []).map(
          (notice: any) => notice?.hierarchy?.key ?? null
        ),
        told(),
        back.notices?.[Bob] ?? null,
        order,
      ];

      finish();
    }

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

      // With three people in the game, the computer's playing for them isn't the host's alone to say: asked for, it
      //  takes the other one too, and the game still waits. What the host said goes in the file.
      receivers.get('playFor')!(null);
      receivers.get('playFor')!(null);
      await new Promise((resolve) => setTimeout(resolve, 500));

      const offers = sent.filter(({ channel }) => channel === 'passOn');

      report.stoppedAt =
        currentPlayerRegistryInstance.entries()[0]?.id() ?? null;
      report.passedOnTimes = offers.length;
      report.votes = offers.at(-1)!.data.votes;

      receivers.get('save')!({ name: 'asked', passOn: true });

      const asked = sent.filter(({ channel }) => channel === 'saveGame').at(-1)!
        .data.data;

      report.filed = JSON.parse(asked).votes;

      if (to) {
        writeFileSync(to, asked);
      }

      finish();
    }

    // Four people, the computer's seat given to Dan: Ann hosts, and the other three play from pages of their own.
    //  Bob's goes at his turn, and it takes two of the other three.
    if (how === 'four') {
      const Dan = (file.clients as ClientDescriptor[])
          .map(({ playerId }) => playerId)
          .find((playerId) => ![Ann, Bob, Cat].includes(playerId))!,
        started = (seat: string): boolean =>
          remote.some(
            (message) =>
              message.seat === seat && message.channel === 'turnStarted'
          ),
        of = (seat: string, channel: string): unknown[] =>
          remote
            .filter(
              (message) => message.seat === seat && message.channel === channel
            )
            .map(({ data }) => data),
        // What the host's page has been sent about the game's being passed on, of each kind.
        offers = (): number[] =>
          ['passOn', 'passOnCounted'].map(
            (kind) => sent.filter(({ channel }) => channel === kind).length
          ),
        pause = (): Promise<void> =>
          new Promise((resolve) => setTimeout(resolve, 200));

      say(['bob', 'cat', 'dan']);
      receivers.get('load')!({
        data,
        seats: {
          [Bob]: seat('Bob', 'bob'),
          [Cat]: seat('Cat', 'cat'),
          [Dan]: seat('Dan', 'dan'),
          [Ann]: mine,
        },
      });

      if (!(await until(() => started('bob') || started('dan')))) {
        finish('the turn was never handed to anybody somewhere else');
      }

      // Whichever of them the file has first.
      if (!started('bob')) {
        await endTurn('dan', Dan);

        if (!(await until(() => started('bob')))) {
          finish('the turn was never handed to the one who goes');
        }
      }

      receivers.get('remote')!({ seat: 'bob', gone: true });
      await until(() => has('passOn'));

      if (!has('passOn')) {
        finish('the game never stopped for the one who went');
      }

      const first = sent.find(({ channel }) => channel === 'passOn')!.data
          .votes,
        stood = offers(),
        notices = of('dan', 'notification').length,
        answers = of('dan', 'playForAsked').length;

      // Dan's connection goes and comes back before anybody has asked: it takes two of those left either way, so
      //  the host's page is told nothing, and Dan, back, is told what the game waits on.
      receivers.get('remote')!({ seat: 'dan', gone: true });
      await pause();
      receivers.get('remote')!({ seat: 'dan', here: true });
      await pause();

      const flapped = [
        offers().map((count, index) => count - stood[index]),
        of('dan', 'notification')
          .slice(notices)
          .map((notice) => (notice as { key: string }).key),
        // Offered it once more, to ask for himself.
        of('dan', 'playForAsked').slice(answers),
      ];

      // Ann asks: Cat and Dan are asked.
      receivers.get('playFor')!({ for: Bob });
      await until(() =>
        of('dan', 'playForAsked').some(
          (data) => ((data as any)?.agreed ?? 0) > 0
        )
      );

      const asked = ['cat', 'dan'].map(
          (seat) =>
            (of(seat, 'playForAsked').at(-1) as { agreed: number } | null)
              ?.agreed ?? null
        ),
        questions = of('dan', 'playForAsked').length,
        asking = offers();

      // Dan goes and comes back again: nothing has changed for anybody else, and Dan is asked again.
      receivers.get('remote')!({ seat: 'dan', gone: true });
      await pause();
      receivers.get('remote')!({ seat: 'dan', here: true });
      await pause();

      const again = [
        offers().map((count, index) => count - asking[index]),
        of('dan', 'playForAsked').length - questions,
        (of('dan', 'playForAsked').at(-1) as { for: string } | null)?.for ??
          null,
      ];

      // Dan agrees: two of three, and the computer plays.
      receivers.get('remote')!({
        seat: 'dan',
        message: { channel: 'playFor', data: { for: Bob } },
      });
      await until(() => has('passOnOver'));
      receivers.get('save')!({ name: 'four' });

      const filed = JSON.parse(
        sent.filter(({ channel }) => channel === 'saveGame').at(-1)!.data.data
      );

      report.votes = [first, flapped, asked, again];
      report.over = has('passOnOver');
      report.filed = filed.playedFor ?? null;

      finish();
    }

    // Asked live: Ann hosts, Bob and Cat play from pages of their own, and Bob's goes at his turn.
    if (
      how === 'live' ||
      how === 'counted' ||
      how === 'asks' ||
      how === 'leftOpen'
    ) {
      say(['bob', 'cat']);
      receivers.get('load')!({
        data,
        seats: {
          [Bob]: seat('Bob', 'bob'),
          [Cat]: seat('Cat', 'cat'),
          [Ann]: mine,
        },
      });

      if (
        !(await until(() =>
          remote.some(
            (message) =>
              message.seat === 'bob' && message.channel === 'turnStarted'
          )
        ))
      ) {
        finish('the turn was never handed to the one somewhere else');
      }

      // What each page was sent about the asking: a question, or that there is none to answer.
      const told = (seat: string): unknown[] =>
          remote
            .filter(
              (message) =>
                message.seat === seat && message.channel === 'playForAsked'
            )
            .map(({ data }) => data),
        asks = (seat: string): unknown[] =>
          told(seat).filter((data) => data !== null);

      receivers.get('remote')!({ seat: 'bob', gone: true });
      await until(() => has('passOn'));

      const before = [asks('bob').length, asks('cat').length];

      // Cat's connection goes with the question open at her page; Bob comes back, so nothing is waited for; then
      //  Cat does, and is told there is nothing to answer.
      if (how === 'leftOpen') {
        receivers.get('remote')!({ seat: 'cat', gone: true });
        receivers.get('remote')!({ seat: 'bob', here: true });
        await until(() => has('passOnOver'));

        const whileGone = told('cat').length;

        receivers.get('remote')!({ seat: 'cat', here: true });

        report.votes = [asks('cat').length, told('cat').slice(whileGone)];
        report.over = has('passOnOver');

        finish();
      }

      // Cat asks, from her own page, before the host has: the host's offer is to agree, and agreeing settles it.
      if (how === 'asks') {
        const offered = sent.filter(
          ({ channel }) => channel === 'passOn'
        ).length;

        receivers.get('remote')!({
          seat: 'cat',
          message: { channel: 'playFor', data: { for: Bob } },
        });
        await until(
          () =>
            sent.filter(({ channel }) => channel === 'passOn').length > offered
        );

        report.votes = [
          asks('cat'),
          told('cat').at(-1),
          sent.filter(({ channel }) => channel === 'passOn').at(-1)!.data.votes,
        ];
        receivers.get('playFor')!({ for: Bob });
        await until(() => has('passOnOver'));
        report.over = has('passOnOver');

        finish();
      }

      // Before anybody has asked, Cat's connection goes and comes back: what it takes follows who is there to say.
      if (how === 'counted') {
        // How it stands as the page was last told it: with the game offered, or since, by the count alone.
        const counts = (): { channel: string; data: any }[] =>
            sent.filter(
              ({ channel }) =>
                channel === 'passOn' || channel === 'passOnCounted'
            ),
          needed = (): unknown => {
            const { channel, data } = counts().at(-1)!;

            return (channel === 'passOn' ? data.votes : data).needed;
          },
          offers = (): number =>
            sent.filter(({ channel }) => channel === 'passOn').length,
          offered = offers();

        receivers.get('remote')!({ seat: 'cat', gone: true });
        await until(() => needed() === 1);

        const without = needed();

        receivers.get('remote')!({ seat: 'cat', here: true });
        await until(() => needed() === 2);

        // Her page loading again changes nothing: nobody has asked, and it takes what it took, so the game isn't
        //  offered again for it.
        const said = counts().length;

        receivers.get('remote')!({ seat: 'cat', here: true });
        await new Promise((resolve) => setTimeout(resolve, 200));
        // Nor was it offered again for her going and coming back: the file is the same, and only the count was said.
        report.votes = [
          without,
          needed(),
          counts().length - said,
          offers() - offered,
        ];
      }

      // Ann asks for the computer to play for him: Cat is asked, and Bob, who isn't there, is not.
      receivers.get('playFor')!(null);
      await until(() =>
        asks('cat').some((ask) => ((ask as any)?.agreed ?? 0) > 0)
      );

      const asked = [asks('bob').length, asks('cat')];

      // Cat goes too, without saying: Ann is the only one left with a say, and has said. The computer plays.
      if (how === 'counted') {
        receivers.get('remote')!({ seat: 'cat', gone: true });

        await until(() => has('passOnOver'));
        report.over = has('passOnOver');
        receivers.get('save')!({ name: 'counted' });

        const counted = JSON.parse(
          sent.filter(({ channel }) => channel === 'saveGame').at(-1)!.data.data
        );

        report.filed = counted.playedFor ?? null;
        report.handovers = counted.handovers ?? [];

        finish();
      }

      // What Bob's page might say while it is gone counts for nothing; nor does Cat's answer to a question about
      //  somebody the game isn't waiting for, a dialog left open from before. Her answer about Bob does.
      receivers.get('remote')!({
        seat: 'bob',
        message: { channel: 'playFor', data: null },
      });
      receivers.get('remote')!({
        seat: 'cat',
        message: { channel: 'playFor', data: { for: Ann } },
      });
      await new Promise((resolve) => setTimeout(resolve, 300));
      report.stale = has('passOnOver');
      receivers.get('remote')!({
        seat: 'cat',
        message: { channel: 'playFor', data: { for: Bob } },
      });

      if (
        !(await until(() =>
          remote.some(
            (message) =>
              message.seat === 'cat' && message.channel === 'turnStarted'
          )
        ))
      ) {
        finish('the game never went on to the next one');
      }

      report.over = has('passOnOver');
      report.votes = [before, asked, told('cat').at(-1)];

      // Bob is back: nobody plays for him, and what was agreed is forgotten.
      receivers.get('remote')!({ seat: 'bob', here: true });
      receivers.get('save')!({ name: 'back' });

      const back = JSON.parse(
        sent.filter(({ channel }) => channel === 'saveGame').at(-1)!.data.data
      );

      report.filed = back.votes ?? back.playedFor ?? null;

      finish();
    }

    // The file with Ann's say in it, opened by Cat as herself: Bob is away, and it is his turn.
    if (how === 'vote') {
      receivers.get('load')!({
        data,
        seats: { [Cat]: { kind: 'human', name: 'Cat', here: true } },
      });

      await passOn();

      report.votes = report.passedOn!.votes;

      // Cat agrees: that is both of the others, so the computer plays his turn, and the game goes on to Cat's own,
      //  which automation plays here, and stops for Ann.
      receivers.get('playFor')!(null);

      if (
        !(await until(() =>
          sent.some(
            ({ channel, data }) => channel === 'passOn' && data.name === 'Ann'
          )
        ))
      ) {
        finish('the game never went on past the one the computer plays for');
      }

      report.over = has('passOnOver');

      receivers.get('save')!({ name: 'played for', passOn: true });

      const after = JSON.parse(
        sent.filter(({ channel }) => channel === 'saveGame').at(-1)!.data.data
      );

      report.handovers = after.handovers ?? [];
      report.filed = after.votes;
      report.agreed = after.playedFor;
      report.clients = after.clients;
      // What Bob was told, before the computer played his turn and after.
      report.toldThem = [
        (JSON.parse(data).notices?.[Bob] ?? []).length,
        (after.notices?.[Bob] ?? []).length,
      ];

      if (to) {
        writeFileSync(to, JSON.stringify(after));
      }

      finish();
    }

    // That file again, opened by Ann: the computer still plays for Bob, with nobody asked.
    if (how === 'voted') {
      receivers.get('load')!({
        data,
        seats: { [Ann]: mine },
      });

      if (
        !(await until(() =>
          sent.some(
            ({ channel, data }) => channel === 'passOn' && data.name === 'Cat'
          )
        ))
      ) {
        finish('the game never came round to the next one away');
      }

      report.passedOnTimes = sent.filter(
        ({ channel, data }) => channel === 'passOn' && data.name === 'Bob'
      ).length;
      // How it stands for Cat, the next one away: Bob, whom the computer plays for, has no say in it.
      report.votes = sent.find(
        ({ channel, data }) => channel === 'passOn' && data.name === 'Cat'
      )!.data.votes;

      receivers.get('save')!({ name: 'on', passOn: true });

      report.handovers =
        JSON.parse(
          sent.filter(({ channel }) => channel === 'saveGame').at(-1)!.data.data
        ).handovers ?? [];

      finish();
    }

    // Bob opens it as himself: nobody plays for him any more.
    if (how === 'returned') {
      receivers.get('load')!({
        data,
        seats: { [Bob]: { kind: 'human', name: 'Bob', here: true } },
      });

      await passOn();

      receivers.get('save')!({ name: 'back', passOn: true });

      const back = JSON.parse(
        sent.filter(({ channel }) => channel === 'saveGame').at(-1)!.data.data
      );

      report.filed = back.votes ?? back.playedFor ?? null;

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
    'which the page is told is between the host’s own player and them, in the game the file is of',
    hosted.passedOn?.between,
    { game: made.passedOn?.between?.game, from: Ann, to: Cat }
  );
  expect(
    'a game that has an id',
    typeof made.passedOn?.between?.game,
    'string'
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
  const asked = join(directory, 'asked.json'),
    played = join(directory, 'played.json'),
    left = run('host', first, asked, 'left');

  expect(
    'somebody who goes while the game is put back is waited for, as anybody who goes is: the game is theirs to be sent, and not the computer’s to play alone with three people in it',
    [
      left.heardGone,
      left.refused,
      left.passedOn?.name,
      left.passedOn?.gone,
      left.passedOn?.votes,
    ],
    [true, null, 'Bob', true, { agreed: 0, needed: 2, for: Bob, mine: false }]
  );
  expect(
    'the host’s asking for the computer to play is one of the two it takes, however often it is said: the game still waits, and the host is told how it stands',
    [left.stoppedAt, left.passedOnTimes, left.votes],
    [Bob, 2, { agreed: 1, needed: 2, for: Bob, mine: true }]
  );
  expect('and the file says who has asked', left.filed, { [Bob]: [Ann] });

  // The vote by file (#2128): each of the others opens the game as themselves, and says.
  const vote = run('host', asked, played, 'vote');

  expect(
    'opened by another of them as themselves, the game stops for the one away, and they are told one has agreed',
    [vote.refused, vote.failed, vote.passedOn?.name, vote.votes],
    [null, null, 'Bob', { agreed: 1, needed: 2, for: Bob, mine: false }]
  );
  expect(
    'once they agree too, the computer plays that turn and the game goes on, which its history says',
    [
      vote.over,
      (vote.handovers as { seat: string; computer?: boolean }[]).some(
        (handover) => handover.seat === Bob && handover.computer === true
      ),
      vote.filed,
      vote.agreed,
    ],
    [true, true, { [Bob]: [Ann, Cat] }, [Bob]]
  );
  expect(
    'what they had been told is still kept for them once the computer has played for them',
    vote.toldThem![1] >= vote.toldThem![0],
    true
  );
  expect(
    'and their seat is still a person’s, for them to come back to',
    kinds(vote.clients, vote.people).Bob,
    kinds(left.clients, left.people).Bob
  );

  // And live.
  const live = run('host', first, '', 'live');

  expect(
    'when a guest’s connection goes, each of the others who is there can ask for the computer to play; asked for, each who hasn’t said is asked to agree, and the game goes on once enough do',
    [live.refused, live.failed, live.stale, live.over, live.votes, live.filed],
    [
      null,
      null,
      false,
      true,
      [
        [0, 1],
        [
          0,
          [
            { for: Bob, name: 'Bob', civilization: null, agreed: 0, needed: 2 },
            { for: Bob, name: 'Bob', civilization: null, agreed: 1, needed: 2 },
          ],
        ],
        null,
      ],
      null,
    ]
  );

  const asks = run('host', first, '', 'asks');

  expect(
    'a guest can ask for it before the host has: they aren’t asked again, and the host’s offer is then to agree, which settles it',
    [asks.refused, asks.failed, asks.votes, asks.over],
    [
      null,
      null,
      [
        [{ for: Bob, name: 'Bob', civilization: null, agreed: 0, needed: 2 }],
        null,
        { agreed: 1, needed: 2, for: Bob, mine: false },
      ],
      true,
    ]
  );

  const leftOpen = run('host', first, '', 'leftOpen');

  expect(
    'a guest whose own connection went with the question open, back once nothing is waited for, is told there is nothing to answer',
    [leftOpen.refused, leftOpen.failed, leftOpen.votes, leftOpen.over],
    [null, null, [1, [null]], true]
  );

  const counted = run('host', first, '', 'counted');

  expect(
    'what it takes follows who is there to say, as one of them goes and comes back, and is said again only when it changes; and one going without saying leaves those who are there to decide: what had been agreed is then enough, the game goes on, and its history says so once',
    [
      counted.refused,
      counted.failed,
      counted.votes,
      counted.over,
      counted.filed,
      (counted.handovers as { seat: string; computer?: boolean }[]).filter(
        (handover) => handover.seat === Bob && handover.computer === true
      ).length,
    ],
    [null, null, [1, 2, 0, 0], true, [Bob], 1]
  );

  const voted = run('host', played, '', 'voted');

  expect(
    'opened again, the computer still plays for them, and the game never stops at their turn',
    [voted.refused, voted.failed, voted.passedOnTimes],
    [null, null, 0]
  );
  expect(
    'whoever the computer plays for has no say on the next one away, so what it takes is still what those left can give',
    voted.votes,
    { agreed: 0, needed: 1, for: Cat, mine: false }
  );
  expect(
    'and its history says the computer was given their seat once, as they agreed to it, and not again each time it plays',
    [vote, voted].map(
      ({ handovers }) =>
        (handovers as { seat: string; computer?: boolean }[]).filter(
          (handover) => handover.seat === Bob && handover.computer === true
        ).length
    ),
    [1, 1]
  );

  const kept = run('host', first, '', 'kept');

  expect(
    'what a file kept for somebody whose page goes as the game is put back is still theirs: none of it sent to a page that isn’t there, all of it in the file made meanwhile, and sent when their page is back, after which nothing is kept',
    [kept.refused, kept.failed, (kept.votes as unknown[]).slice(0, 4)],
    [null, null, [[], ['Kept.for-bob'], ['Kept.for-bob'], null]]
  );

  const waited = run('host', first, '', 'waited');

  expect(
    'and the same of somebody waited for at their own turn: kept while they are gone, and sent with the hand-over of the turn that waited, after the game and the turn, once each',
    [waited.refused, waited.failed, waited.stoppedAt, waited.votes],
    [
      null,
      null,
      Bob,
      [
        [],
        ['Kept.for-bob'],
        ['Kept.for-bob'],
        null,
        ['gameData', 'turnStarted', 'gameNotification'],
      ],
    ]
  );

  const four = run('host', first, '', 'four');

  expect(
    'with four people it takes two of the other three; one of them going and coming back with that unchanged has the game neither offered nor counted again, and they are told what it waits on; once it is asked they are asked, and again when they come back; and the second to agree settles it',
    [four.refused, four.failed, four.votes, four.over, four.filed],
    [
      null,
      null,
      [
        { agreed: 0, needed: 2, for: Bob, mine: false },
        [
          [0, 0],
          ['Game.progress.waiting'],
          [{ for: Bob, name: 'Bob', civilization: null, agreed: 0, needed: 2 }],
        ],
        [1, 1],
        [[0, 0], 1, Bob],
      ],
      true,
      [Bob],
    ]
  );

  const returned = run('host', played, '', 'returned');

  expect(
    'until they open it as themselves: nobody plays for them then, and what was agreed is forgotten',
    [returned.refused, returned.failed, returned.filed],
    [null, null, null]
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
