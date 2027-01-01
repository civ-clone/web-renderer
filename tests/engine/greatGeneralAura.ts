// Is a player told what each of their units has from a Great General as he comes and goes (the Great people add-on)?
//  Through the worker's own requests, as the page starts a game. A unit that hasn't moved has to be sent again when he
//  walks off, comes back, boards a ship, changes hands or is lost; and any other unit's move must send nobody else.
//
// Imports `src/js/pluginSets.ts`, never `src/js/plugins.ts`, which would run every plugin in the default set.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import { Horseman, Sail, Warrior } from '@civ-clone/civ1-unit/Units';
import Disembark from '@civ-clone/base-unit-action-disembark/Disembark';
import Embark from '@civ-clone/base-unit-action-embark/Embark';
import Game from '@civ-clone/ui-worker-client/Game';
import GreatGeneral from '@civ-clone/core-great-person/GreatGeneral';
import Move from '@civ-clone/base-unit-action-move/Move';
import Player from '@civ-clone/core-player/Player';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { greatPeopleBorn } from '@civ-clone/core-great-person/GreatPeopleBorn';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { stepsBetween } from '@civ-clone/base-great-general/greatGenerals';
import { unitGreatGeneralAura } from '@civ-clone/great-people/registerAdditionalData';

const failures: string[] = [],
  receivers = new Map<string, (data: any, meta?: any) => void>(),
  replies: { data: any; id: number }[] = [],
  refused: { message: string; id: number }[] = [],
  // Each unit as the page last had it, by its id, and those sent since `sent` was last cleared.
  units = new Map<string, any>(),
  sent = new Set<string>();
let checks = 0,
  finished = false,
  turns = 0,
  asked = 0;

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
    process.stderr.write('FAIL greatGeneralAura: stopped before the checks\n');
    process.exitCode = 1;
  }
});

// Every unit in what the page is sent, whole or as a patch: a unit sent again has all its own data.
const keep = (data: unknown): void => {
  const looked = new Set<unknown>(),
    look = (value: any): void => {
      if (value === null || typeof value !== 'object' || looked.has(value)) {
        return;
      }

      looked.add(value);

      if (
        typeof value.id === 'string' &&
        Array.isArray(value.__) &&
        value.__.includes('Unit')
      ) {
        units.set(value.id, { ...value });
        sent.add(value.id);
      }

      Object.values(value).forEach(look);
    };

  look(data);
};

const transport: any = {
    receive: (channel: string, handler: (data: any, meta?: any) => void) => {
      receivers.set(channel, handler);

      return () => {};
    },
    receiveOnce: () => () => {},
    reply: (_: string, data: any, id: number) =>
      void replies.push({ data, id }),
    request: () => new Promise(() => {}),
    send: (channel: string, data: any) => {
      if (channel === 'requestFailed') {
        refused.push(data);
      }

      if (channel === 'gameData' || channel === 'gameDataPatch') {
        keep(data);
      }
    },
  },
  until = async (what: string, done: () => boolean): Promise<void> => {
    for (let i = 0; i < 6000; i++) {
      if (done()) {
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    throw new Error(`${what} never came`);
  },
  ask = async (channel: string, data: unknown): Promise<any> => {
    const id = 1000 + asked++;

    receivers.get(channel)!(data, { id });
    await until(
      `an answer to ${channel}`,
      () =>
        replies.some((reply) => reply.id === id) ||
        refused.some((failure) => failure.id === id)
    );

    const failure = refused.find((candidate) => candidate.id === id);

    if (failure) {
      throw new Error(failure.message);
    }

    return replies.find((reply) => reply.id === id)!.data;
  },
  // The aura of each as the page has it, and as the engine does.
  told = (...some: Unit[]): unknown[] =>
    some.map((unit) => units.get(unit.id())?.greatGeneralAura),
  has = (...some: Unit[]): number[] =>
    some.map((unit) => unitGreatGeneralAura(unit)),
  // Its order aboard a ship, or ashore from one, where `to` is either.
  aboardOrAshore = (unit: Unit, to: Tile) =>
    unit
      .actions(to)
      .find((order) => order instanceof Embark || order instanceof Disembark),
  // `unit` goes to `to`, next to it or not, with moves to spare: all that follows a move does, and only whether
  //  it may be ordered isn't asked.
  go = (unit: Unit, to: Tile): void => {
    unit.moves().set(20);
    unit.action(
      aboardOrAshore(unit, to) ??
        new Move(unit.tile(), to, unit, defaultGame.rules)
    );

    if (unit.tile() !== to) {
      throw new Error(`${unit.constructor.name} didn't go`);
    }
  };

(async (): Promise<void> => {
  engine.on('turn:start', () => void turns++);
  new Game(transport, pluginsFrom(pluginSets));

  await ask('choosePluginSet', {
    id: 'civ1-enhanced',
    addOns: ['great-people'],
  });
  Object.entries({
    width: 48,
    height: 32,
    difficulty: 'Chieftain',
    seats: [{ kind: 'human', civilization: 'Roman' }, { kind: 'computer' }],
  }).forEach(([name, value]) => receivers.get('setOption')!({ name, value }));
  receivers.get('start')!(null);
  await until('the first turn', () => turns > 0 && units.size > 0);

  // Only a unit of their own comes with its aura.
  const ours = defaultGame.units
      .entries()
      .find(
        (unit: Unit) => units.get(unit.id())?.greatGeneralAura !== undefined
      )!,
    player = ours.player(),
    rival = defaultGame.players
      .entries()
      .find((other: Player) => other !== player)!,
    world = ours.tile().map(),
    free = (tile: Tile): boolean =>
      tile.isLand() &&
      defaultGame.units.getByTile(tile).length === 0 &&
      defaultGame.cities.getByTile(tile) === null,
    // A post on a coast for the General, away from everyone, and another out of its reach; and where a unit stands near
    //  each, as far off as his aura goes from the first. Never on his own tile, whose units his own move sends again.
    [post, sea, near, away, beyond] = world
      .entries()
      .filter(
        (tile: Tile) =>
          free(tile) &&
          defaultGame.units
            .entries()
            .every((unit: Unit) => stepsBetween(tile, unit.tile()) > 6)
      )
      .flatMap((tile: Tile) => {
        const round = tile.getSurroundingArea(5).entries(),
          edge = round.find(
            (other: Tile) => free(other) && stepsBetween(tile, other) === 2
          ),
          water = tile.getNeighbours().find((other) => other.isWater()),
          far = round
            .filter(
              (other: Tile) => free(other) && stepsBetween(tile, other) === 5
            )
            .flatMap((other: Tile) => {
              const next = other.getNeighbours().find(free);

              return next ? [[other, next]] : [];
            })[0];

        return edge && water && far ? [[tile, water, edge, ...far]] : [];
      })[0]! as [Tile, Tile, Tile, Tile, Tile],
    place = <T extends Unit>(
      Type: new (...args: any[]) => T,
      owner: Player,
      tile: Tile
    ): T => new Type(null, owner, tile, defaultGame.rules),
    warrior = place(Warrior, player, near),
    horseman = place(Horseman, player, beyond),
    // Whoever goes for no reason but that what is waiting is sent: nobody's aura is his business.
    flush = (): void => {
      const from = horseman.tile(),
        to = from.getNeighbours().find(free)!;

      go(horseman, to);
      go(horseman, from);
    };

  flush();
  expect(
    'nobody has an aura before there is a General',
    told(warrior, horseman),
    [0, 0]
  );

  const general = place(GreatGeneral, player, post);

  defaultGame.extension(greatPeopleBorn).forPlayer(player).add('GreatGeneral');
  flush();
  expect(
    'a General arrives: who stands two tiles off has his aura, and who is far off hasn’t',
    [has(warrior, horseman), told(warrior, horseman)],
    [
      [0.15, 0],
      [0.15, 0],
    ]
  );

  go(general, away);
  expect(
    'he walks off: who he leaves hasn’t it, though they haven’t moved, and who he comes to has',
    [has(warrior, horseman), told(warrior, horseman)],
    [
      [0, 0.15],
      [0, 0.15],
    ]
  );

  go(general, post);
  expect(
    'he comes back: it’s the other way about',
    [has(warrior, horseman), told(warrior, horseman)],
    [
      [0.15, 0],
      [0.15, 0],
    ]
  );

  sent.clear();
  flush();
  expect(
    'another unit’s move sends nobody who stands still again',
    [sent.has(horseman.id()), sent.has(warrior.id()), sent.has(general.id())],
    [true, false, false]
  );

  const ship = place(Sail, player, sea);

  flush();
  go(general, sea);
  expect(
    'he goes aboard a ship, where he leads nobody: who is on the shore hasn’t it',
    [general.tile() === ship.tile(), has(warrior), told(warrior)],
    [true, [0], [0]]
  );

  go(general, post);
  expect('he lands, and they have it', told(warrior), [0.15]);

  // The client sends its main player all their units again when one changes hands: this is what comes of it, whoever sends
  //  them.
  general.transfer(rival, null);
  flush();
  expect(
    'he goes over to another player, and takes it with him',
    [has(warrior), told(warrior)],
    [[0], [0]]
  );

  general.transfer(player, null);
  flush();
  expect('he comes back, and they have it', told(warrior), [0.15]);

  general.destroy();
  flush();
  expect(
    'he is lost, or used up: they haven’t',
    [has(warrior), told(warrior)],
    [[0], [0]]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL greatGeneralAura: ${
        failures.length
      } of ${checks} checks\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS greatGeneralAura (${checks} checks)\n`);
  process.exit(0);
})().catch((error: any): void => {
  process.stderr.write(`FAIL greatGeneralAura: ${error?.stack ?? error}\n`);
  process.exit(1);
});
