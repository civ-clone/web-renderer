// A player's cities' production can be changed while it isn't their turn: it is done at once, the page is told, and it is
//  what the city goes on with as their next turn starts. Nothing else they send then is heeded.
//
// Drives a seeded game with a human `DataTransferClient` that is not automated, as `turnHandover.ts` does: each turn is
//  played by a `SimpleAIClient` for the same player. After it ends, its cities' production is changed as the page would.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import { config } from './lib/seed';
import './lib/spawnedClients';

import ChoiceMeta from '@civ-clone/core-client/ChoiceMeta';
import type CityBuild from '@civ-clone/core-city-build/CityBuild';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import Player from '@civ-clone/core-player/Player';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import { instance as cityBuildRegistryInstance } from '@civ-clone/core-city-build/CityBuildRegistry';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as turn } from '@civ-clone/core-turn-based-game/Turn';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';

import { instance as currentPlayers } from '@civ-clone/core-player/CurrentPlayerRegistry';
import hearFirst from '@civ-clone/ui-worker-client/lib/hearFirst';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      'FAIL productionBetweenTurns: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

const finish = (): void => {
  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL productionBetweenTurns\n${failures
        .map((line) => `  ${line}`)
        .join('\n')}\n`
    );
    process.exit(1);
  }

  console.log(`PASS productionBetweenTurns (${checks} checks)`);
  process.exit(0);
};

let human: Player | null = null,
  helper: SimpleAIClient | null = null,
  hear: (action: any) => void = () => {},
  answer: ((value: any) => void) | null = null,
  handedOver = false,
  // Whether each thing sent in a computer player's turn was heard before the person's.
  heard: boolean[] = [],
  stage = 0,
  patches: string[] = [];

const builds = (): CityBuild[] =>
    cityBuildRegistryInstance
      .entries()
      .filter((cityBuild) => cityBuild.city().player() === human),
  name = (cityBuild: CityBuild): string | null =>
    cityBuild.building()?.item().name ?? null,
  // Something the city could build and isn't, past what else has been picked.
  others = (cityBuild: CityBuild): string[] =>
    cityBuild
      .available()
      .map((item) => item.item().name)
      .filter((item) => item !== name(cityBuild)),
  change = (cityBuild: CityBuild, how: object): void =>
    hear({
      name: cityBuild.building() === null ? 'CityBuild' : 'ChangeProduction',
      id: cityBuild.id(),
      ...how,
    });

const settle = (): Promise<void> =>
  new Promise((resolve) => setImmediate(resolve));

// Between the player's turns, one step after each of them.
const between = async (): Promise<void> => {
  const [cityBuild] = builds();

  const theirs = cityBuildRegistryInstance
    .entries()
    .find((build) => build.city().player() !== human);

  // Until both have a city.
  if (
    cityBuild === undefined ||
    others(cityBuild).length < 2 ||
    theirs === undefined ||
    others(theirs).length === 0
  ) {
    return;
  }

  const [first, second] = others(cityBuild),
    at = turn.value();

  patches = [];
  stage++;

  if (stage === 1) {
    change(cityBuild, { chosen: first });
    change(cityBuild, { chosen: second });
    await settle();

    expect(
      'what a city builds is changed at once, though it isn’t the player’s turn',
      [name(cityBuild), handedOver, turn.value()],
      [second, false, at]
    );
    expect(
      'and the page is told',
      patches.some(
        (patch) => patch.includes(cityBuild.id()) && patch.includes(second)
      ),
      true
    );

    const was = name(theirs);

    change(theirs, { chosen: others(theirs)[0] });
    await settle();
    expect('nobody changes what another’s city builds', name(theirs), was);
  } else if (stage === 2) {
    cityBuild.clearQueue();
    change(cityBuild, { queue: { op: 'add', chosen: first } });
    change(cityBuild, { queue: { op: 'add', chosen: second } });
    change(cityBuild, { lock: true });
    await settle();

    const queued = (): string[] => cityBuild.queued().map((item) => item.name);

    expect(
      'and so are its queue and its lock',
      [queued(), cityBuild.locked()],
      [[first, second], true]
    );

    change(cityBuild, {
      lock: false,
    });
    change(cityBuild, {
      queue: { op: 'remove', index: 0, queued: [first, second] },
    });
    await settle();

    expect(
      'each on top of the one before',
      [queued(), cityBuild.locked()],
      [[second], false]
    );
  } else {
    const was = name(cityBuild);

    [null, 'x', {}, { name: 'EndTurn' }, { name: 'ChangeProduction' }].forEach(
      (sent) => hear(sent)
    );
    hear({ name: 'ChangeProduction', id: {}, chosen: first });
    hear({ name: 'ReassignWorkers', id: cityBuild.city().id() });
    await settle();

    expect(
      'nothing else is heeded, and what makes no sense does no harm',
      [name(cityBuild), handedOver, patches.length > 0],
      [was, false, true]
    );

    expect(
      'what is sent while computer players take their turns is heard before the player’s starts',
      [heard.length > 0, heard.includes(false)],
      [true, false]
    );
    finish();
  }
};

const fail = (error: unknown): void => {
  finished = true;
  console.error('FAIL productionBetweenTurns:', error);
  process.exit(1);
};

const transport = {
  receive: (channel: string, handler: (action: any) => void) => {
    if (channel === 'action') {
      hear = handler;
    }

    return () => false;
  },
  receiveOnce: (channel: string, handler: (value: any) => void) => {
    if (channel === 'chooseFromList') {
      answer = handler;
    }

    return () => {
      answer = null;
    };
  },
  send: (channel: string, data: any): void => {
    if (channel === 'chooseFromList') {
      const meta = data as ChoiceMeta<any>;

      // `receiveOnce` is registered after the send, so answer on the next tick.
      setTimeout(() =>
        helper!
          .chooseFromList(meta)
          .then((value) =>
            answer?.(
              meta
                .choices()
                .find((choice) => choice.value() === value)
                ?.id()
            )
          )
          .catch(fail)
      );
    } else if (channel === 'gameDataPatch') {
      patches.push(JSON.stringify(data));
    } else if (channel === 'turnStarted') {
      handedOver = true;

      setTimeout(() =>
        helper!
          .takeTurn()
          .then(() => hear({ name: 'EndTurn' }))
          .catch(fail)
      );
    } else if (channel === 'turnEnded') {
      handedOver = false;
      // Once the order that ended it has been dealt with.
      setTimeout(() => void between().catch(fail), 0);
    }
  },
};

engine.on('player:defeated', (player: Player): void => {
  if (player === human) {
    fail('the player was defeated before every check');
  }
});

engine.on('engine:start', (): void => {
  new Array(config.players).fill(0).forEach((_, index): void => {
    const player = new Player();

    playerRegistryInstance.register(player);

    if (index === 0) {
      human = player;
      helper = new SimpleAIClient(player);
      clientRegistryInstance.register(
        new DataTransferClient(player, transport as any)
      );

      return;
    }

    // Something is sent as each computer player's turn starts, which takes no pause: heard by the time a person's turn
    //  could be next.
    const computer = new SimpleAIClient(player),
      takeTurn = computer.takeTurn.bind(computer);

    computer.takeTurn = (): Promise<any> => {
      setTimeout((): void => {
        heard.push(currentPlayers.entries()[0] !== human);
      }, 0);

      return takeTurn();
    };

    clientRegistryInstance.register(hearFirst(computer, () => true));
  });
});

engine.setOption('players', config.players);
engine.setOption('height', config.height);
engine.setOption('width', config.width);

process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);

engine.start();

import('../../src/js/plugins')
  .then(() => engine.emit('plugins:load:end'))
  .catch(fail);
