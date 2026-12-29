// A player whose page is somewhere else (#162) plays a seat of their own, over a stub of the host page's transport
//  through the worker's own `Game`. The host's page says who is connected (`setOption` `remoteSeats`), and that player
//  takes a computer's seat when the game starts. Everything to and from them goes inside the `remote` channel:
//
// - they are sent the game as its first turn starts, as they may see it, and then their own turns;
// - what they send moves their units and ends their turn, and the game goes on to the next player;
// - what only the host may do (cheats, retiring, the menu's requests) is not theirs to do;
// - when they go, the computer plays out their turn and their seat, and when they are back they are sent the game
//   again and play on;
// - a save records their seat as a person's (#2128), for whoever loads it to say where they play from.
//
// The host's own seat is played by automation throughout, so nobody need answer for it.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import './lib/seed';

import Game from '@civ-clone/ui-worker-client/Game';
import MandatoryPlayerAction from '@civ-clone/core-player/MandatoryPlayerAction';
import Player from '@civ-clone/core-player/Player';
import Unit from '@civ-clone/core-unit/Unit';
import civOnePlugins from './lib/plugins';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerWorldRegistryInstance } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import codec from '@civ-clone/ui-network/lib/codec';
import { isDeepStrictEqual } from 'util';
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
        `FAIL remoteSeat: ${failures.length} of ${checks}\n  ${failures.join(
          '\n  '
        )}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS remoteSeat: ${checks} checks\n`);
    process.exit(0);
  };

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL remoteSeat: stopped before the checks ran\n');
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
    messages.filter((message) => message.channel === channel).length,
  // What JSON would lose of a message: the paths of what doesn't come back as it went.
  lostToJson = (value: unknown): boolean =>
    !isDeepStrictEqual(
      JSON.parse(JSON.stringify(value ?? null)),
      value ?? null
    );

new Game(transport, civOnePlugins);

let ratesTried = false,
  turnStarts = 0,
  guestPlayer: Player | null = null;

engine.on('turn:start', (): void => {
  turnStarts++;
});

// The guest's own turns, as the engine starts and ends them.
let guestTurnsStarted = 0,
  guestTurnsEnded = 0;

engine.on('player:turn-start', (player: Player): void => {
  if (player === guestPlayer) {
    guestTurnsStarted++;
  }
});
engine.on('player:turn-end', (player: Player): void => {
  if (player === guestPlayer) {
    guestTurnsEnded++;
  }
});

// The guest's go, played by hand through the `remote` channel: the first unit moves if it can, every other is given no
//  orders, and the turn is ended.
const playGuestTurn = async (move: boolean): Promise<string[]> => {
  const sent: string[] = [],
    act = async (action: { name: string; [key: string]: any }) => {
      const handled = count(guest, 'actionHandled');

      sent.push(action.unitAction ?? action.name);
      say({ channel: 'action', data: action });

      await until(
        () => count(guest, 'actionHandled') > handled,
        `the answer to ${JSON.stringify(action)}`
      );
    },
    playerWorld = playerWorldRegistryInstance.getByPlayer(guestPlayer!);

  let moved = !move;

  for (let step = 0; step < 50; step++) {
    const [mandatory] = guestPlayer!
      .actions()
      .filter(
        (action) =>
          action instanceof MandatoryPlayerAction &&
          action.constructor.name !== 'EndTurn'
      );

    if (!mandatory) {
      // Rates that aren't every rate once, from 0 to 100, are not set, though each comes to 100.
      const [adjust] = guestPlayer!
          .actions()
          .filter((action) => action.constructor.name === 'AdjustTradeRates'),
        rates: any = adjust?.value(),
        shares = (): [string, number][] =>
          rates.all().map((rate: any) => [rate.constructor.name, rate.value()]),
        were = shares();

      if (adjust && !ratesTried) {
        ratesTried = true;

        await act({
          name: 'AdjustTradeRates',
          id: rates.id(),
          value: [[were[0]![0], 100]],
        });
        await act({
          name: 'AdjustTradeRates',
          id: rates.id(),
          value: were.map(([name], index) => [
            name,
            index === 0 ? 200 : index === 1 ? -100 : 0,
          ]),
        });

        expect('rates that are no split of 100 are left alone', shares(), were);
      }

      await act({ name: 'EndTurn' });

      return sent;
    }

    if (mandatory.constructor.name === 'ChooseResearch') {
      const research: any = mandatory.value();

      await act({
        name: 'ChooseResearch',
        id: research.id(),
        chosen: research.available()[0].name,
      });

      continue;
    }

    if (mandatory.constructor.name !== 'ActiveUnit') {
      failures.push(`the guest was asked for ${mandatory.constructor.name}`);

      return sent;
    }

    const unit = mandatory.value() as Unit,
      [target] = moved
        ? []
        : unit
            .tile()
            .getNeighbours()
            .filter((tile) =>
              unit
                .actions(tile)
                .some((action) => action.sourceClass().name === 'Move')
            );

    if (target) {
      moved = true;

      const from = unit.tile();

      await act({
        name: 'ActiveUnit',
        id: unit.id(),
        unitAction: 'Move',
        target: playerWorld.getByTile(target)!.id(),
      });

      expect('the unit the guest moved has moved', unit.tile() !== from, true);

      continue;
    }

    await act({
      name: 'ActiveUnit',
      id: unit.id(),
      unitAction: 'NoOrders',
      target: playerWorld.getByTile(unit.tile())!.id(),
    });
  }

  failures.push('the guest never ran out of things to do');

  return sent;
};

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

  const players = playerRegistryInstance.entries(),
    clients = players.map(
      (player: Player) =>
        clientRegistryInstance.getBy('player', player)[0]?.constructor.name
    );

  guestPlayer = players[1]!;

  expect('the seats', clients, [
    'DataTransferClient',
    'DataTransferClient',
    'SimpleAIClient',
  ]);
  expect('nothing was sent for a seat nobody has', strays, []);
  const game = guest.find(({ channel }) => channel === 'gameData');

  expect(
    'the guest is asked what a player is asked as a game starts, then sent the game, before anything of a turn',
    [...new Set(guest.map(({ channel }) => channel))].slice(0, 2),
    ['chooseFromList', 'gameData']
  );
  expect(
    "then that the turn isn't theirs yet, before it is: their page would take orders nobody was listening for",
    guest
      .map(({ channel }) => channel)
      .filter((channel) => /^(gameData|turn(Started|Ended))$/.test(channel)),
    ['gameData', 'turnEnded', 'turnStarted']
  );
  expect(
    "the game the guest is sent is the guest's own",
    JSON.stringify(game?.data).includes(guestPlayer.id()),
    true
  );
  expect('the host is sent the game too', count(host, 'gameData'), 1);
  expect(
    'and both are told the game is other people’s too, where what ends it for everyone is nobody’s to do (#2128)',
    [host, guest].map(
      (sent) =>
        (
          reconstituteData(
            sent.find(({ channel }) => channel === 'gameData')!.data
          ) as any
        ).shared
    ),
    [true, true]
  );
  expect(
    'and not the same one',
    isDeepStrictEqual(
      host
        .find(({ channel }) => channel === 'gameData')!
        .data.toPlainObject?.() ??
        host.find(({ channel }) => channel === 'gameData')!.data,
      game!.data
    ),
    false
  );
  expect(
    'the guest is told whose turn it is',
    count(guest, 'notification') > 0,
    true
  );

  // The guest's first turn, by hand.
  const first = await playGuestTurn(true);

  expect('the guest moved a unit', first.includes('Move'), true);
  expect('and ended the turn', first.at(-1), 'EndTurn');

  await until(() => count(guest, 'turnEnded') === 2, 'the turn to end');
  await until(() => count(guest, 'turnStarted') === 2, 'the next turn');

  expect('the game went on', turnStarts >= 2, true);

  // What isn't the guest's to do or ask.
  const before = guest.length;

  say({ channel: 'cheat', data: { name: 'RevealMap', value: null } });
  say({ channel: 'retire', data: null });
  say({ channel: 'getRequirements', data: null, id: 6 });
  say({ channel: 'pluginSets', data: [], id: 7 });
  say({ channel: 'save', data: { name: 'theirs' } });
  // What a handler can't take is nothing to the worker, and neither is an order that isn't one.
  say({ channel: 'action' });
  say({ channel: 'action', data: null });
  say({ channel: 'action', data: 'EndTurn' });
  say({ channel: 'action', data: { name: 5 } });
  say('nonsense');
  say({ channel: 5 });
  say({ channel: 'action', data: { name: 'EndTurn' } }, 'nobody');

  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(
    'what the rules say is theirs to ask, and a request only the host may make is refused, by its id',
    guest
      .slice(before)
      // Everybody's copy of the game is made as the round starts and arrives when it is ready, which may be now: it
      //  answers nothing that was asked here.
      .filter(({ channel }) => channel !== 'copy')
      .map(({ channel, data }) => [channel, data?.channel, data?.id]),
    [
      ['getRequirements', undefined, undefined],
      ['requestFailed', 'pluginSets', 7],
    ]
  );
  expect('their rates were tried', ratesTried, true);
  expect('the game is not over', count(host, 'gameOver'), 0);
  expect('nothing was saved for them', count(host, 'saveGame'), 0);
  expect("it is still the guest's turn", count(guest, 'turnEnded'), 2);

  // Their connection went and came back mid-turn: the game again, and that the turn is still theirs, which frees
  //  whatever their page was waiting on an answer to.
  const midTurn = guest.length;

  receivers.get('remote')!({ seat: 'guest', here: true });

  expect(
    'a guest back in their own turn is sent the game, then that the turn is theirs',
    guest
      .slice(midTurn)
      .map(({ channel }) => channel)
      .filter((channel) => /^(gameData|turn(Started|Ended))$/.test(channel)),
    ['gameData', 'turnStarted']
  );

  // The guest goes part-way through the turn (#2128): the turn waits for them, and the host is told, to pass the game
  //  on to them as a file, or, there being two people in it, to have the computer play for them.
  const waited = host.length,
    turnsBefore = turnStarts;

  receivers.get('remote')!({ seat: 'guest', gone: true });
  // Something they are told while they are gone, part-way through a turn that had been handed to them: kept for
  //  them, as nothing reaches a page that has gone.
  engine.emit(
    'player:age-reached',
    { player: () => guestPlayer },
    { name: 'Later' },
    { name: 'Earlier' }
  );

  await new Promise((resolve) => setTimeout(resolve, 400));

  const toldOf = (messages: Message[]): number =>
      messages.filter(
        ({ channel, data }) =>
          channel === 'gameNotification' &&
          JSON.stringify(data).includes('Player.age-reached')
      ).length,
    toldWhileGone = toldOf(guest);

  expect(
    'the turn of a guest who has gone waits for them, and the host is told it is theirs to be sent',
    [
      turnStarts - turnsBefore,
      host
        .slice(waited)
        .filter(({ channel }) => channel === 'passOn')
        .map(({ data }) => [
          data.gone,
          data.votes && { ...data.votes, for: undefined },
          data.name,
        ]),
    ],
    [0, [[true, { agreed: 0, needed: 1, mine: false }, 'Gus']]]
  );

  // Back while it waits: the game goes on from where they were, and there is nothing to pass on.
  const returned = guest.length;

  receivers.get('remote')!({ seat: 'guest', here: true });

  expect(
    'back, they are sent the game and that the turn is still theirs, and the host that the wait is over',
    [
      guest
        .slice(returned)
        .map(({ channel }) => channel)
        .filter((channel) => /^(gameData|turn(Started|Ended))$/.test(channel)),
      count(host.slice(waited), 'passOnOver'),
    ],
    [['gameData', 'turnStarted'], 1]
  );
  expect(
    'what they were told while they were gone was kept, and is sent when they are back, once, after the game',
    [
      toldWhileGone,
      toldOf(guest.slice(returned)),
      guest
        .slice(returned)
        .map(({ channel }) => channel)
        .filter((channel) => /^(gameData|gameNotification)$/.test(channel))
        .slice(0, 1),
    ],
    [0, 1, ['gameData']]
  );

  // Gone again, and the host has the computer play for them: it plays out the turn, and the next ones.
  const left = guest.length;

  receivers.get('remote')!({ seat: 'guest', gone: true });
  receivers.get('playFor')!(null);

  await until(() => turnStarts >= turnsBefore + 2, 'the game to go on');

  expect(
    'played for, their later turns don’t wait',
    count(host.slice(waited), 'passOn'),
    2
  );

  expect(
    'no turn is handed to a guest who has gone',
    count(guest.slice(left), 'turnStarted'),
    0
  );

  // And comes back: the game again, as it stands, and their turns by hand.
  const back = guest.length,
    ended = count(guest, 'turnEnded');

  receivers.get('remote')!({ seat: 'guest', here: true });

  expect(
    "the guest is sent the game again, and that the turn isn't theirs just now",
    guest
      .slice(back)
      .map(({ channel }) => channel)
      .filter((channel) => /^(gameData|turn(Started|Ended))$/.test(channel)),
    ['gameData', 'turnEnded']
  );

  await until(
    () => count(guest.slice(back), 'turnStarted') === 1,
    'a turn by hand again'
  );

  const again = await playGuestTurn(false);

  expect('the guest ended a turn again', again.at(-1), 'EndTurn');

  await until(
    () => count(guest, 'turnEnded') === ended + 2,
    'that turn to end'
  );

  // Gone while it is somebody else's turn (#2128): their own, when it comes, isn't begun for nobody. It waits whole,
  //  and is taken once they are back.
  await until(
    () => guestTurnsEnded === guestTurnsStarted,
    'the guest’s turn to be over'
  );

  const away = guest.length,
    offers = count(host, 'passOn'),
    turnsTheirs = guestTurnsStarted;

  receivers.get('remote')!({ seat: 'guest', gone: true });

  await until(
    () => guestTurnsStarted > turnsTheirs && count(host, 'passOn') > offers,
    'the game to wait for the guest at their next turn'
  );
  await new Promise((resolve) => setTimeout(resolve, 100));

  const whileGone = guest
    .slice(away)
    .map(({ channel }) => channel)
    .filter((channel) => /^(turnStarted|gameNotification)$/.test(channel));

  const cameBack = guest.length;

  receivers.get('remote')!({ seat: 'guest', here: true });

  await until(
    () => count(guest.slice(cameBack), 'turnStarted') > 0,
    'the turn that waited to be taken'
  );

  expect(
    'a turn that starts for a guest who has gone is not begun, nor its news told, until they are back: then the game, and the turn, once',
    [
      whileGone,
      guest
        .slice(cameBack)
        .map(({ channel }) => channel)
        .filter((channel) => /^(gameData|turn(Started|Ended))$/.test(channel)),
    ],
    [[], ['gameData', 'turnStarted']]
  );

  const whole = await playGuestTurn(false);

  expect('and it is theirs to play to its end', whole.at(-1), 'EndTurn');

  // A save of it keeps both people's seats.
  receivers.get('save')!({ name: 'ours' });

  await until(() => count(host, 'saveGame') === 1, 'the save');

  const saved = JSON.parse(
    host.find(({ channel }) => channel === 'saveGame')!.data.data
  );

  expect(
    'a save has both people’s seats as people’s',
    (JSON.stringify(saved).match(/"kind":"human"/g) ?? []).length,
    2
  );

  const seatNames: string[] = [];

  JSON.stringify(saved, (key, value) => {
    if (value?.kind === 'human') {
      seatNames.push(value.name ?? null);
    }

    return value;
  });

  expect(
    'each by the name they typed, the host first, as nobody named their seats',
    seatNames,
    ['Hattie', 'Gus']
  );

  // What the guest was sent, as JSON would carry it: the page it goes to is at the far end of a connection that
  //  carries text. What JSON alone would lose is for that connection's own encoding to keep.
  const lossy = guest.filter(lostToJson).map(({ channel }) => channel);

  expect(
    'every message to the guest comes back from the connection as it went',
    guest.filter(
      (message) =>
        !isDeepStrictEqual(codec.decode(codec.encode(message)), message)
    ).length,
    0
  );
  expect('some of them JSON alone would have changed', lossy.length > 0, true);

  process.stdout.write(
    `remoteSeat: ${guest.length} messages to the guest, ${
      lossy.length
    } that JSON alone would change (${[...new Set(lossy)].join(', ')})\n`
  );

  finish();
})().catch((error) => {
  failures.push(String(error?.stack ?? error));
  finish();
});
