// What a Civ1 game's cities send of what each tile in their radius yields them (`squareYields`): nothing in a game
//  without a `CityTileYield` rule, its first data and its patches as they always were; and, once a plugin brings one
//  mid-game (a golden age's, say), every one of the player's cities goes again with what each tile yields it through
//  that rule, once. In a hot-seat game, the other person's cities go again too, by their next hand-over.
//
// Drives a seeded game of the default set with two human `DataTransferClient`s, as `cityNews` drives one: each founds
//  a city on their first turn, and the rule comes on the first person's second. On the first person's first turn, the
//  research they choose is theirs by the time the worker says it has handled the choice.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import { config } from './lib/seed';
import './lib/spawnedClients';

import ChoiceMeta from '@civ-clone/core-client/ChoiceMeta';
import City from '@civ-clone/core-city/City';
import CityTileYield from '@civ-clone/core-city/Rules/CityTileYield';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import Effect from '@civ-clone/core-rule/Effect';
import EndTurn from '@civ-clone/base-player-action-end-turn/EndTurn';
import MandatoryPlayerAction from '@civ-clone/core-player/MandatoryPlayerAction';
import Player from '@civ-clone/core-player/Player';
import Production from '@civ-clone/base-terrain-yield-production/Production';
import { Settlers } from '@civ-clone/civ1-unit/Units';
import SimpleAIClient from '@civ-clone/simple-ai-client/SimpleAIClient';
import Tile from '@civ-clone/core-world/Tile';
import Yield from '@civ-clone/core-yield/Yield';
import { instance as cityRegistryInstance } from '@civ-clone/core-city/CityRegistry';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerResearchRegistryInstance } from '@civ-clone/core-science/PlayerResearchRegistry';
import { instance as playerWorldRegistryInstance } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import { instance as ruleRegistryInstance } from '@civ-clone/core-rule/RuleRegistry';
import { instance as unitRegistryInstance } from '@civ-clone/core-unit/UnitRegistry';
import { actionHandled, sendAction } from './lib/sendAction';

/** One person at the hot seat: their player, client, what their page has been sent, and their turns so far. */
type Seat = {
  player: Player;
  client: DataTransferClient;
  helper: SimpleAIClient;
  actionHandler: ((action: any) => unknown) | null;
  pendingChoice: ((value: any) => void) | null;
  // Every city their first data and patches sent since `clear`.
  citiesSent: any[];
  turns: number;
};

const seats: Seat[] = [];

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

  if (a !== e) {
    failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
  }
};

const fail = (reason: string, error?: unknown): never => {
  process.stderr.write(
    `FAIL civ1TileYields: ${reason}\n${
      error instanceof Error ? error.stack : String(error ?? '')
    }\n`
  );
  process.exit(1);

  throw new Error(reason);
};

const settle = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 50));

const collectCities = (seat: Seat, value: any): void => {
  if (value === null || typeof value !== 'object') {
    return;
  }

  if (value._ === 'City') {
    seat.citiesSent.push(value);
  }

  Object.values(value).forEach((item) => collectCities(seat, item));
};

const clear = (seat: Seat): void => {
  seat.client.flush();
  seat.citiesSent = [];
};

const sentOf = (seat: Seat, city: City): any[] =>
  seat.citiesSent.filter((sent) => sent.id === city.id());

const shields = (yields: { _: string; value: number }[]): number =>
  yields
    .filter(({ _ }) => _ === 'Production')
    .reduce((total, { value }) => total + value, 0);

const ownShields = (tile: Tile, player: Player): number =>
  shields(
    tile.yields(player).map((tileYield) => ({
      _: tileYield.constructor.name,
      value: tileYield.value(),
    }))
  );

// Whether what was sent of `city` says each tile yields it what its own yields and the rule give.
const withTheRule = (sent: any, city: City): boolean => {
  const tiles = city.tiles().entries(),
    givesShields = tiles.find((tile) => ownShields(tile, city.player()) > 0);

  if (givesShields === undefined) {
    fail(`no tile around ${city.name()} gives a shield`);
  }

  return (
    sent?.squareYields?.length === tiles.length &&
    shields(
      sent.squareYields.find(
        ({ x, y }: { x: number; y: number }) =>
          x === givesShields!.x() && y === givesShields!.y()
      ).yields
    ) ===
      ownShields(givesShields!, city.player()) + 1
  );
};

const foundCity = async (seat: Seat): Promise<City> => {
  const [founder] = unitRegistryInstance
    .getByPlayer(seat.player)
    .filter((unit) => unit instanceof Settlers);

  if (!founder) {
    fail('a person has no Settlers to start with');
  }

  await sendAction(seat.actionHandler!, {
    name: 'ActiveUnit',
    id: founder.id(),
    unitAction: 'FoundCity',
    target: playerWorldRegistryInstance
      .getByPlayer(seat.player)
      .getByTile(founder.tile())!
      .id(),
  }).then(settle);

  seat.client.flush();

  const [city] = cityRegistryInstance.getByPlayer(seat.player);

  if (!city) {
    fail('the starting Settlers could not found a city');
  }

  return city!;
};

// Ends the turn, with nothing left to do first: no moves, and something researched.
const endTurn = (seat: Seat): void => {
  unitRegistryInstance
    .getByPlayer(seat.player)
    .forEach((unit) => unit.moves().set(0));

  const research = playerResearchRegistryInstance.getByPlayer(seat.player);

  if (research.researching() === null) {
    research.research(research.available()[0]);
  }

  const mandatory = seat.player
    .actions()
    .filter((action) => action instanceof MandatoryPlayerAction);

  if (mandatory.length !== 1 || !(mandatory[0] instanceof EndTurn)) {
    fail(
      `there is more to do than end the turn: ${mandatory
        .map((action) => action.constructor.name)
        .join(', ')}`
    );
  }

  seat.actionHandler!({ name: 'EndTurn' });
};

const report = (): void => {
  if (failures.length > 0) {
    process.stderr.write(
      `FAIL civ1TileYields (${failures.length} of ${checks} checks)\n${failures
        .map((failure) => `  ${failure}`)
        .join('\n')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ1TileYields (${checks} checks)\n`);
  process.exit(0);
};

// What each person does on each of their turns.
const turn = async (seat: Seat): Promise<void> => {
  const [first, second] = seats as [Seat, Seat],
    cityOf = (of: Seat): City =>
      cityRegistryInstance.getByPlayer(of.player)[0]!;

  seat.turns++;

  if (seat.turns === 1) {
    expect(
      'without a rule, the first data has no city with what its tiles yield it',
      seat.citiesSent.filter((sent) => 'squareYields' in sent).length,
      0
    );

    // What a unit order's window waits for before it sends the order (`completeOnceHandled` on the page): by the
    //  worker's word that it has handled the research chosen, the player is researching it.
    if (seat === first) {
      const research = playerResearchRegistryInstance.getByPlayer(seat.player),
        [advance] = research.available();

      await sendAction(seat.actionHandler!, {
        name: 'ChooseResearch',
        id: research.id(),
        chosen: advance!.name,
      });

      expect(
        'by the time the worker says it has handled the research chosen, the player is researching it',
        research.researching() === advance,
        true
      );
    }

    const city = await foundCity(seat);

    expect(
      'without a rule, a city founded goes as it always has',
      [
        sentOf(seat, city).length > 0,
        sentOf(seat, city).some((sent) => 'squareYields' in sent),
      ],
      [true, false]
    );

    endTurn(seat);

    return;
  }

  if (seat === first && seat.turns === 2) {
    clear(first);
    clear(second);

    // A plugin's rule, mid-game: a shield more on every tile that gives one, as a golden age gives.
    ruleRegistryInstance.register(
      new CityTileYield(
        'test:city/tile-yield/one-more',
        new Effect((city: City, tile: Tile, yields: Yield[]): void =>
          yields
            .filter((tileYield) => tileYield instanceof Production)
            .filter((tileYield) => tileYield.value() > 0)
            .forEach((tileYield) => tileYield.add(1, 'test'))
        )
      )
    );

    first.client.flush();

    const capital = cityOf(first),
      [sent] = sentOf(first, capital);

    expect(
      "once a rule comes, the person's city goes again, each tile with what it yields the city through the rule",
      withTheRule(sent, capital),
      true
    );

    clear(first);
    first.client.flush();

    expect('and only once', sentOf(first, capital).length, 0);

    endTurn(first);

    return;
  }

  if (seat === second && seat.turns === 2) {
    const city = cityOf(second),
      sent = sentOf(second, city);

    expect(
      "by the other person's next hand-over, their city has gone again, through the rule",
      sent.length > 0 && withTheRule(sent[sent.length - 1], city),
      true
    );

    report();
  }
};

const transportFor = (seat: () => Seat) => ({
  receive: (channel: string, handler: (...args: any[]) => unknown) => {
    if (channel === 'action') {
      seat().actionHandler = handler;
    }

    return () => false;
  },
  receiveOnce: (channel: string, handler: (value: any) => void) => {
    if (channel === 'chooseFromList') {
      seat().pendingChoice = handler;
    }

    return () => {
      seat().pendingChoice = null;
    };
  },
  send: (channel: string, data: any): void => {
    const sitting = seat();

    if (channel === 'actionHandled') {
      actionHandled(data);

      return;
    }

    if (channel === 'chooseFromList') {
      const meta = data as ChoiceMeta<any>,
        respond = sitting.pendingChoice;

      // `receiveOnce` is registered after the send, so answer on the next tick.
      setTimeout(() =>
        sitting.helper
          .chooseFromList(meta)
          .then((value) => {
            const [choice] = meta
              .choices()
              .filter((choice) => choice.value() === value);

            (sitting.pendingChoice ?? respond)!(choice?.id());
          })
          .catch((error) => fail('the helper could not choose', error))
      );

      return;
    }

    if (channel === 'gameData' || channel === 'gameDataPatch') {
      collectCities(sitting, JSON.parse(JSON.stringify(data)));
    }

    if (channel === 'turnStarted') {
      setTimeout(() =>
        turn(sitting).catch((error) =>
          fail('the test could not be played', error)
        )
      );
    }
  },
});

engine.on('engine:start', (): void => {
  new Array(Math.max(config.players, 3)).fill(0).forEach((_, index): void => {
    const player = new Player();

    playerRegistryInstance.register(player);

    if (index < 2) {
      const seat = {
        player,
        helper: new SimpleAIClient(player),
        actionHandler: null,
        pendingChoice: null,
        citiesSent: [],
        turns: 0,
      } as unknown as Seat;

      seat.client = new DataTransferClient(
        player,
        transportFor(() => seat) as any
      );
      seats.push(seat);
      clientRegistryInstance.register(seat.client);

      return;
    }

    clientRegistryInstance.register(new SimpleAIClient(player));
  });
});

engine.setOption('players', Math.max(config.players, 3));
engine.setOption('height', config.height);
engine.setOption('width', config.width);

process.on('uncaughtException', (error) => fail('uncaught exception', error));
process.on('unhandledRejection', (error) => fail('unhandled rejection', error));

engine.start();

import('../../src/js/plugins')
  .then(() => engine.emit('plugins:load:end'))
  .catch((error) => fail('failed to load plugins', error));
