// Everybody in a game played from more than one page keeps a copy of the whole of it (#2128), over a stub of the host
//  page's transport through the worker's own `Game`, with the guest's side kept by the real `GuestCopy`:
//
// - a guest is sent the game whole as it starts, packed, and then what changed as each round starts, which is far
//   smaller;
// - their copy, kept up to date by those changes, is the host's own save of the same moment, to the letter, but for
//   whose it is to open, which is theirs;
// - a copy that what is sent doesn't fit is asked for whole again, once a round whatever the guest's page says;
// - a guest who comes back says which copy they hold, and is sent the game whole unless it is the one they would be;
// - one who has gone is sent nothing;
// - the file a guest's copy writes loads, as their own player's.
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
import GuestCopy from '../../packages/network/GuestCopy';
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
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
        `FAIL guestCopies: ${failures.length} of ${checks}\n  ${failures.join(
          '\n  '
        )}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS guestCopies: ${checks} checks\n`);
    process.exit(0);
  };

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL guestCopies: stopped before the checks ran\n');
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

let ratesTried = false,
  turnStarts = 0,
  guestPlayer: Player | null = null;

engine.on('turn:start', (): void => {
  turnStarts++;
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

    // A city the computer founded for them while they were gone.
    if (mandatory.constructor.name === 'CityBuild') {
      const cityBuild: any = mandatory.value();

      await act({
        name: 'CityBuild',
        id: cityBuild.id(),
        chosen: cityBuild.available()[0].item().name,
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

// A page of the guest's own, opening the file their copy wrote: what it is sent, as the last line of what it says.
const loading = process.argv.indexOf('--load');

if (loading !== -1) {
  receivers.get('load')!({
    data: readFileSync(process.argv[loading + 1], 'utf8'),
  });

  (async (): Promise<void> => {
    for (let i = 0; i < 3000; i++) {
      if (
        host.some(({ channel }) =>
          /^(loadFailed|turnStarted|passOn)$/.test(channel)
        )
      ) {
        break;
      }

      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    finished = true;
    process.stdout.write(
      `${JSON.stringify({
        refused:
          host.find(({ channel }) => channel === 'loadFailed')?.data.message ??
          (host.some(({ channel }) => /^(turnStarted|passOn)$/.test(channel))
            ? null
            : 'nothing came of it'),
        as: host
          .filter(({ channel }) => channel === 'gameData')
          .map(({ data }) => (reconstituteData(data) as any).player.id),
      })}\n`
    );
    process.exit(0);
  })();
}

loading === -1 &&
  (async (): Promise<void> => {
    // The host's own save as each round starts, to hold the guest's copy against: the same moment the copy is made.
    engine.on('turn:start', (turn: number): void => {
      receivers.get('save')!({ name: `at-${turn}` });
    });

    receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });
    receivers.get('setOption')!({ name: 'remoteSeats', value: ['guest'] });

    Object.entries({
      width: 40,
      height: 30,
      difficulty: 'Chieftain',
      players: 3,
    }).forEach(([name, value]) => receivers.get('setOption')!({ name, value }));

    receivers.get('start')!(null);

    await until(
      () => count(guest, 'turnStarted') > 0,
      "the guest's first turn"
    );

    guestPlayer = playerRegistryInstance.entries()[1]!;

    const kept = new GuestCopy(),
      copies = (): Message[] =>
        guest.filter(({ channel }) => channel === 'copy'),
      kinds = (from: number = 0): string[] =>
        copies()
          .slice(from)
          .map(({ data }) =>
            'whole' in data ? 'whole' : 'held' in data ? 'held' : 'changes'
          ),
      // What is packed takes a moment to be sent: waited for until nothing more comes.
      settled = async (): Promise<void> => {
        for (let had = -1; had !== copies().length; ) {
          had = copies().length;

          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      },
      fits: boolean[] = [];
    let taken = 0;

    const take = async (): Promise<void> => {
        await settled();

        for (const { data } of copies().slice(taken)) {
          taken++;
          fits.push(await kept.take(data));
        }
      },
      // The host's file at a turn, as a copy has it: without whose it is to open, the moment it was written, or the
      //  name it was written under.
      plain = (text: string | null | undefined): string => {
        if (typeof text !== 'string') {
          return String(text);
        }

        const { opensAs, ...file } = JSON.parse(text);

        return JSON.stringify({
          ...file,
          meta: { ...file.meta, createdAt: 0, name: '' },
        });
      },
      hostFile = (turn: number | null): string | undefined =>
        host.find(
          ({ channel, data }) =>
            channel === 'saveGame' && data.name === `at-${turn}`
        )?.data.data,
      rounds = async (more: number): Promise<void> => {
        for (let round = 0; round < more; round++) {
          const started = count(guest, 'turnStarted');

          await playGuestTurn(false);
          await until(
            () => count(guest, 'turnStarted') > started,
            'the next turn'
          );
        }
      };

    await rounds(4);
    await take();

    expect(
      'the guest is sent the game whole as it starts, and only what changed from then on',
      [kinds()[0], [...new Set(kinds().slice(1))]],
      ['whole', ['changes']]
    );
    expect(
      'once as each round starts, and no more: each is the whole game written out',
      [turnStarts >= 5, kinds().length - turnStarts],
      [true, 0]
    );
    expect(
      'each fits the copy they hold',
      [fits.every((fit) => fit), fits.length],
      [true, kinds().length]
    );
    expect(
      'their copy is the host’s own save of the same moment, to the letter',
      plain(kept.file()) === plain(hostFile(kept.turn)),
      true
    );
    expect('and is of the turn the game is at', kept.turn, turnStarts);
    expect(
      'the file it writes is theirs to open, and says which game it is',
      [JSON.parse(kept.file()!).opensAs, JSON.parse(kept.file()!).game],
      [guestPlayer!.id(), kept.game]
    );
    expect(
      'what changed in a round is far less to send than the game',
      copies()
        .slice(1)
        .every(
          ({ data }) => data.changes.length * 4 < copies()[0].data.whole.length
        ),
      true
    );
    expect(
      'nothing of it is the page’s to draw from: it comes on its own channel, packed',
      copies().every(
        ({ data }) => typeof (data.whole ?? data.changes) === 'string'
      ),
      true
    );
    expect('nothing was sent for a seat nobody has', strays, []);

    // A copy that missed a round: what comes next doesn't fit it, and it is asked for whole.
    const stale = new GuestCopy(),
      [first, , third] = copies();

    expect(
      'a copy that missed a round is not brought up to date by the next',
      [await stale.take(first.data), await stale.take(third.data)],
      [true, false]
    );
    expect('and is left as it was', stale.fingerprint, first.data.fingerprint);

    let had = copies().length;

    say({ channel: 'copy', data: null });
    say({ channel: 'copy', data: null });
    say({ channel: 'copy', data: { whole: true } });
    await settled();

    expect(
      'asked for, the game is sent whole again, once a round whatever is asked',
      kinds(had),
      ['whole']
    );
    expect(
      'which is the copy everybody else holds',
      [await stale.take(copies().at(-1)!.data), stale.fingerprint],
      [true, kept.fingerprint]
    );
    taken = copies().length;

    // What isn't the game, or isn't for this copy, is not kept.
    const before = kept.fingerprint,
      sent = copies().at(-1)!.data;

    expect(
      'what can’t be read, or is for another game, is not taken',
      [
        await kept.take(null),
        await kept.take({ ...sent, whole: 'not packed at all' }),
        await kept.take({ ...sent, whole: undefined, changes: 'nor this' }),
        await kept.take({ ...copies()[1].data, game: 'another' }),
        await kept.take({ ...sent, opensAs: 5 }),
        kept.fingerprint,
      ],
      [false, false, false, false, false, before]
    );

    // Back, at a page that says which copy it holds.
    had = copies().length;

    const backAt = guest.length;

    receivers.get('remote')!({
      seat: 'guest',
      here: true,
      copy: kept.fingerprint,
    });
    await settled();

    const marker = copies().at(-1)!.data,
      sinceBack = guest.slice(backAt).map(({ channel }) => channel);

    // Their page is sent the game before it is told which copy is of it: the other way about, the page would take
    //  the copy for one of a game it no longer has.
    expect(
      'it is said after the game is sent again, and is of the game, the turn and the player the copy was',
      [
        sinceBack.indexOf('gameData') !== -1 &&
          sinceBack.indexOf('gameData') < sinceBack.lastIndexOf('copy'),
        [marker.game, marker.turn, marker.opensAs],
        'whole' in marker || 'changes' in marker,
      ],
      [true, [kept.game, kept.turn, sent.opensAs], false]
    );
    expect(
      'and a copy of another turn, or of another game, is not the one it says',
      [
        await kept.take({ ...marker, turn: marker.turn + 1 }),
        await kept.take({ ...marker, game: 'another' }),
        await kept.take({ ...marker, held: 'another' }),
      ],
      [false, false, false]
    );

    expect(
      'a guest back with the copy they would be sent is sent only that it is the one, which it is',
      [kinds(had), await kept.take(copies().at(-1)!.data)],
      [['held'], true]
    );

    receivers.get('remote')!({ seat: 'guest', here: true, copy: 'another' });
    await settled();
    receivers.get('remote')!({
      seat: 'guest',
      here: true,
      copy: { fingerprint: kept.fingerprint },
    });
    await settled();
    receivers.get('remote')!({ seat: 'guest', here: true });
    await settled();

    expect(
      'one back with another, with nothing that could be one, or with none, is sent it whole',
      kinds(had).slice(1),
      ['whole', 'whole', 'whole']
    );
    taken = copies().length;

    // Gone: the computer plays for them, and nothing is sent to nobody.
    receivers.get('remote')!({ seat: 'guest', gone: true });
    receivers.get('playFor')!(null);
    had = copies().length;

    const turnsBefore = turnStarts;

    await until(() => turnStarts >= turnsBefore + 2, 'the game to go on');
    await settled();

    expect('a guest who has gone is sent nothing of it', kinds(had), []);

    // And back, with the copy they had: the game has gone on, so it is sent whole, and then kept up as before.
    receivers.get('remote')!({
      seat: 'guest',
      here: true,
      copy: kept.fingerprint,
    });
    await until(
      () =>
        count(guest.slice(-200), 'turnStarted') > 0 || kinds(had).length > 0,
      'the guest to be back'
    );
    await settled();

    expect(
      'back with a copy from before, they are sent the game whole',
      // The round they came back in may end before this looks, and what that changed is sent as well.
      kinds(had)[0],
      'whole'
    );

    await until(() => {
      const turns = guest
        .map(({ channel }, index) => (channel === 'turnStarted' ? index : -1))
        .filter((index) => index !== -1);

      return (
        turns.length > 0 &&
        !guest
          .slice(turns.at(-1)!)
          .some(({ channel }) => channel === 'turnEnded')
      );
    }, 'a turn of the guest’s own again');
    await rounds(2);
    taken = had;
    fits.length = 0;
    await take();

    expect(
      'and then what changes, as before',
      [
        kinds(had).slice(0, 3),
        kinds(had)
          .slice(1)
          .every((kind) => kind === 'changes'),
        fits.length === kinds(had).length && fits.every(Boolean),
      ],
      [['whole', 'changes', 'changes'], true, true]
    );
    expect(
      'their copy is the host’s save again',
      plain(kept.file()) === plain(hostFile(kept.turn)),
      true
    );

    const sizes = copies().map(
      ({ data }) => (data.whole ?? data.changes ?? '').length
    );

    // The file their copy writes loads, as their own player's, at a page of their own: the host's seat is then
    //  somebody away's.
    const path = join(
      mkdtempSync(join(tmpdir(), 'guest-copies-')),
      'copy.json'
    );

    writeFileSync(path, kept.file()!);

    let loaded: { refused: string | null; as: string[] } = {
      refused: 'never ran',
      as: [],
    };

    try {
      loaded = JSON.parse(
        execFileSync(
          process.execPath,
          [...process.execArgv, __filename, '--load', path],
          { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
        )
          .trim()
          .split('\n')
          .pop()!
      );
    } catch (error: any) {
      loaded.refused = String(error?.stderr || error);
    }

    expect('the file a copy writes loads', loaded.refused, null);
    expect('as the game of the player whose copy it was', loaded.as, [
      guestPlayer!.id(),
    ]);

    process.stdout.write(
      `guestCopies: whole ${sizes[0]} packed; changes ${sizes
        .slice(1, 5)
        .join(', ')}\n`
    );

    finish();
  })().catch((error) => {
    failures.push(String(error?.stack ?? error));
    finish();
  });
