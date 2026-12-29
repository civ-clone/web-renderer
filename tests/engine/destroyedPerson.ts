// A person whose civilization is destroyed while another is still playing (#2347): a host and a guest whose page is
//  somewhere else (#162), over a stub of the host page's transport through the worker's own `Game`.
//
// - the guest is destroyed, in their own turn: the game doesn't end, they are told so at their own page, once, their
//   turn is over and the game goes on;
// - their page going and coming back is told again, and handed nothing to play;
// - then the host is destroyed: nobody is left, and the game ends for the host, the guest being told that the
//   others' game has ended.
//
// The host's own seat is played by automation throughout, so nobody need answer for it.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import './lib/seed';

import Defeated from '@civ-clone/core-player/Rules/Defeated';
import Game from '@civ-clone/ui-worker-client/Game';
import Player from '@civ-clone/core-player/Player';
import civOnePlugins from './lib/plugins';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import reconstituteData from '@civ-clone/core-data-client/reconstituteData';

type Message = { channel: string; data?: any; id?: number };

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
    checks++;

    const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

    if (a !== e) {
      failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
    }
  },
  finish = (): never => {
    finished = true;

    if (failures.length > 0) {
      process.stderr.write(
        `FAIL destroyedPerson: ${
          failures.length
        } of ${checks}\n  ${failures.join('\n  ')}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS destroyedPerson: ${checks} checks\n`);
    process.exit(0);
  };

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      'FAIL destroyedPerson: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

const receivers = new Map<string, (data: any, meta?: { id: number }) => void>(),
  // What the host's page was sent, and what it was given to pass on to the player somewhere else.
  host: Message[] = [],
  guest: Message[] = [],
  // To seats that nobody was seated in.
  strays: string[] = [],
  transport: any = {
    receive: (channel: string, handler: (data: any, meta?: any) => void) => {
      receivers.set(channel, handler);

      return () => receivers.delete(channel);
    },
    receiveOnce: () => () => {},
    reply: () => {},
    request: () => new Promise(() => {}),
    send: (channel: string, data: any) => {
      if (channel !== 'remote') {
        host.push({ channel, data });

        return;
      }

      if (data.seat !== 'guest') {
        strays.push(data.seat);

        return;
      }

      // As the host's page passes it on: it has been through the worker's messages by then.
      const message: Message = structuredClone(data.message);

      guest.push(message);

      // Whatever they are asked to choose (their civilization, as the game starts), they take the first.
      if (message.channel === 'chooseFromList') {
        const [choice] = (reconstituteData(message.data) as any).choices;

        setTimeout(() => say({ channel: 'chooseFromList', data: choice.id }));
      }
    },
  },
  until = async (done: () => boolean, what: string): Promise<void> => {
    for (let i = 0; i < 3000; i++) {
      if (done()) {
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    failures.push(`waited too long for ${what}`);
    finish();
  },
  say = (message: unknown, seat: string = 'guest'): void =>
    receivers.get('remote')!({ seat, message }),
  count = (messages: Message[], channel: string): number =>
    messages.filter((message) => message.channel === channel).length;

new Game(transport, civOnePlugins);

let guestPlayer: Player;

(async (): Promise<void> => {
  receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });
  receivers.get('setOption')!({ name: 'remoteSeats', value: ['guest'] });
  // What each typed as their name, as the host's page says it: for the seats, which nobody named.
  receivers.get('setOption')!({
    name: 'playerNames',
    value: {
      host: 'Hattie',
      guests: { guest: 'Gus\u{E0041}', nobody: 'Nobody', constructor: 7 },
    },
  });

  Object.entries({
    width: 40,
    height: 30,
    difficulty: 'Chieftain',
    players: 3,
  }).forEach(([name, value]) => receivers.get('setOption')!({ name, value }));

  receivers.get('start')!(null);

  await until(() => count(guest, 'turnStarted') > 0, "the guest's first turn");

  const [hostPlayer, second] = playerRegistryInstance.entries();

  guestPlayer = second!;

  const over: string[] = [];

  engine.on(
    'game:over',
    (result: any): void => void over.push(result.reason())
  );

  let turns = 0;

  engine.on('turn:start', (): void => void turns++);

  const names = (): (string | undefined)[] =>
      playerRegistryInstance
        .entries()
        .map(
          (player: Player) =>
            clientRegistryInstance.getBy('player', player)[0]?.constructor.name
        ),
    overs = (messages: Message[]): unknown[] =>
      messages
        .filter(({ channel }) => channel === 'gameOver')
        .map(({ data }) => [
          data.reason,
          data.keepPlaying,
          data.goesOn ?? null,
        ]),
    guestCivilization = guestPlayer.civilization().sourceClass().name,
    turnsBefore = turns,
    guestTurns = count(guest, 'turnStarted'),
    ended = count(guest, 'turnEnded');

  // The guest's civilization is destroyed, in their own turn: the game is the host's to go on with.
  ruleRegistryInstance.process(Defeated, guestPlayer, hostPlayer!);

  await until(() => turns >= turnsBefore + 2, 'the game to go on');

  expect(
    'a person destroyed while another is still playing doesn’t end the game, and is told so at their own page, once',
    [over, overs(guest), overs(host)],
    [[], [['destroyed', false, true]], []]
  );
  expect(
    'their turn is over, and no other is handed to them',
    [
      count(guest, 'turnEnded') > ended,
      count(guest, 'turnStarted') - guestTurns,
    ],
    [true, 0]
  );
  expect(
    'they are no longer a player, and nobody takes their place as a person',
    [
      playerRegistryInstance.entries().includes(guestPlayer),
      names().filter((name) => name === 'DataTransferClient').length,
    ],
    [false, 1]
  );
  process.stdout.write(
    `destroyedPerson: after the guest, ${names().join(
      ', '
    )}; ${playerRegistryInstance
      .entries()
      .map((player: Player) => player.civilization().sourceClass().name)
      .join(', ')} (the guest was ${guestCivilization})\n`
  );

  // Their page goes, and is back: a page that wasn't there to hear it, or was loaded again, is told again.
  receivers.get('remote')!({ seat: 'guest', gone: true });

  const back = guest.length;

  receivers.get('remote')!({ seat: 'guest', here: true });
  await new Promise((resolve) => setTimeout(resolve, 100));

  expect(
    'back at their page, they are sent the game as it stands and told again; nothing is theirs to play or to answer',
    [
      guest
        .slice(back)
        .map(({ channel }) => channel)
        .filter((channel) =>
          /^(gameData|turn(Started|Ended)|gameOver|chooseFromList)$/.test(
            channel
          )
        ),
      overs(guest.slice(back)),
    ],
    [['gameData', 'turnEnded', 'gameOver'], [['destroyed', false, true]]]
  );

  // And goes on being told what happens: notices aren't kept from them as from somebody gone.
  const toldOf = (): number =>
      guest.filter(
        ({ channel, data }) =>
          channel === 'gameNotification' &&
          JSON.stringify(data).includes('Player.age-reached')
      ).length,
    toldBefore = toldOf();

  engine.emit(
    'player:age-reached',
    { player: () => guestPlayer },
    { name: 'Later' },
    { name: 'Earlier' }
  );

  await new Promise((resolve) => setTimeout(resolve, 400));

  expect(
    'and they go on being told what happens, which isn’t kept from them as from somebody gone',
    toldOf() - toldBefore,
    1
  );

  const toldSoFar = overs(guest).length;

  // Then the host's: nobody is left, and the game ends.
  ruleRegistryInstance.process(
    Defeated,
    hostPlayer!,
    playerRegistryInstance.entries().at(-1)!
  );

  await until(() => over.length > 0, 'the game to end');
  await new Promise((resolve) => setTimeout(resolve, 100));

  expect(
    'the last person destroyed ends the game, which they are told; whoever was destroyed before is told the others’ game has ended',
    [
      over,
      overs(host),
      overs(guest).length - toldSoFar,
      guest
        .filter(({ channel }) => channel === 'gameOver')
        .map(({ data }) => data.afterYours ?? null)
        .at(-1),
    ],
    [['destroyed'], [['destroyed', false, null]], 1, true]
  );

  // A page of theirs that comes back after that is told the game has ended, not that it goes on.
  const afterEnd = guest.length;

  receivers.get('remote')!({ seat: 'guest', gone: true });
  receivers.get('remote')!({ seat: 'guest', here: true });
  await new Promise((resolve) => setTimeout(resolve, 100));

  expect(
    'coming back after the game has ended, they are told it has, with no score of their own',
    guest
      .slice(afterEnd)
      .filter(({ channel }) => channel === 'gameOver')
      .map(({ data }) => [
        data.afterYours ?? null,
        data.goesOn ?? null,
        data.score,
        data.rating,
      ]),
    [[true, null, null, null]]
  );

  finish();
})().catch((error) => {
  failures.push(String(error?.stack ?? error));
  finish();
});
