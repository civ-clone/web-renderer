// What the page is sent when a person chooses an advance that comes free (#2548): the engine has them learn it once
//  they've answered, after the patch of whatever brought it, so the page is sent it then. The page's copy is kept by its
//  own `applyDataPatches`, from a real `DataTransferClient`. And when they raze a city as they take it, answered as late.

import { unknownPlayerOf } from '@civ-clone/ui-worker-client/Client/standIns';
import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import {
  Alphabet,
  Masonry,
  Nationalism,
} from '@civ-clone/civ3/science/Advances';
import {
  Palace,
  Temple,
} from '@civ-clone/civ3/city-improvement/CityImprovements';
import { Contact } from '@civ-clone/civ3/diplomacy/Interactions';
import { Warrior, Workers } from '@civ-clone/civ3/unit/Units';
import { answerOrder, tellToLeave } from '@civ-clone/civ3/trespass/lib/telling';
import { dependenciesOf } from '@civ-clone/civ3/diplomacy/registerRules';
import { holderOf } from '@civ-clone/core-territory/TileOwner';
import { makePeace } from '@civ-clone/civ3/diplomacy/lib/declareWar';
import City from '@civ-clone/core-city/City';
import Deal from '@civ-clone/core-deal/Deal';
import UnitTerm from '@civ-clone/base-deal-term-unit/UnitTerm';
import { carryOut } from '@civ-clone/core-deal/carryOut';
import Tile from '@civ-clone/core-world/Tile';
import { Client } from '@civ-clone/core-client/Client';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Grassland } from '@civ-clone/civ3/world/Terrains';
import World from '@civ-clone/core-world/World';
import { addPlayer } from '@civ-clone/civ3/player/lib/addPlayer';
import applyDataPatches from '@civ-clone/ui-client/lib/applyDataPatches';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { learnFree } from '@civ-clone/civ3/science/lib/freeAdvance';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';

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
  wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      'FAIL civ3FreeAdvance: stopped before the checks ran\n'
    );
    process.exitCode = 1;
  }
});

const run = async (): Promise<void> => {
  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ3')!
    .load();
  await import('@civ-clone/ui-rules-civ3');

  // One player is put on this world by hand, so it seats nobody and starts no game as it's built.
  defaultGame.rules.unregister(
    defaultGame.rules.getById('civ3-player:world/built/choose-start-tiles')!
  );

  const world = await new World(
      new FillGenerator(20, 20, Grassland),
      defaultGame.rules,
      defaultGame.landMasses
    ).build(),
    us = addPlayer(defaultGame, world),
    them = addPlayer(defaultGame, world),
    handlers = new Map<string, Set<(data: any) => void>>(),
    asked: any[] = [],
    plain = (value: any) =>
      JSON.parse(JSON.stringify(value.toPlainObject?.() ?? value));
  let page: any = { hierarchy: {}, objects: {} };

  const receive = (channel: string, handler: (data: any) => void) => {
      const listening = handlers.get(channel) ?? new Set();

      handlers.set(channel, listening.add(handler));

      return () => listening.delete(handler);
    },
    client = new DataTransferClient(us, {
      receive,
      receiveOnce: (channel: string, handler: (data: any) => void) => {
        const stop = receive(channel, (data) => {
          stop();
          handler(data);
        });

        return stop;
      },
      send: (channel: string, data: any) => {
        if (channel === 'gameData') {
          page = plain(data);
        } else if (channel === 'gameDataPatch') {
          applyDataPatches(page, plain(data), { changed: () => {} } as any);
        } else if (channel === 'chooseFromList') {
          asked.push(data);
        }
      },
    } as any),
    research = defaultGame.playerResearch.getByPlayer(us),
    // What the page has us knowing, by name.
    shown = (): string[] =>
      (page.objects[research.id()]?.complete ?? [])
        .map(
          (value: any) => page.objects[value?.['#ref'] ?? value?.id] ?? value
        )
        .map((advance: any) => advance._)
        .sort(),
    answer = async (Wanted: unknown): Promise<string> => {
      const question = asked.shift();

      [...(handlers.get('chooseFromList') ?? [])].forEach((handler) =>
        handler(
          question
            .choices()
            .find((choice: any) => choice.value() === Wanted)
            .id()
        )
      );
      await wait(100);

      return question.key();
    };

  defaultGame.clients.register(client, new Client(them));
  defaultGame.turn.increment();
  void client.takeTurn();
  await wait(100);

  // As the Theory of Evolution gives them.
  learnFree(defaultGame, research, 2);
  await wait(100);
  expect('nothing is learned before it is chosen', shown(), []);

  expect(
    'a person is asked which advance to have for nothing',
    await answer(Masonry),
    'research.free-advance'
  );
  expect('and the page shows it once it is chosen', shown(), ['Masonry']);
  await answer(Alphabet);
  expect('as it does the next', shown(), ['Alphabet', 'Masonry']);
  expect('with nothing more to ask', asked.length, 0);

  const found = (player: typeof us, x: number, y: number, name: string): City =>
      new City(player, world.get(x, y), name, defaultGame.rules),
    onPage = (city: City): boolean =>
      JSON.stringify(page.objects[us.id()].cities).includes(city.id());

  const ours = found(us, 3, 3, 'Ours');

  found(them, 15, 15, 'Theirs');

  const taken = found(them, 8, 3, 'Taken');

  [...Array(3)].forEach(() => defaultGame.cityGrowth.getByCity(taken).grow());
  taken.capture(us);
  client.flush();
  await wait(100);
  expect('the city is ours on the page', onPage(taken), true);
  expect('whether to raze it is asked', await answer(true), 'city.raze');
  expect('it is razed', taken.destroyed(), true);
  expect('and the page has it no longer', onPage(taken), false);

  // What is ordered from its own screen goes with the order.
  const order = async (name: string, value: { id(): string }) => {
      [...(handlers.get('action') ?? [])].forEach((handler) =>
        handler({ name, id: value.id() })
      );
      await wait(200);
    },
    kept = found(them, 8, 8, 'Kept'),
    left = found(us, 3, 9, 'Left');

  [...Array(3)].forEach(() => defaultGame.cityGrowth.getByCity(kept).grow());
  kept.capture(us);
  client.flush();
  await wait(100);
  await answer(false);
  expect('kept and left are ours', [kept, left].map(onPage), [true, true]);
  await order('RazeCity', kept);
  await order('AbandonCity', left);
  expect(
    'razed and left',
    [kept, left].map((city) => city.destroyed()),
    [true, true]
  );
  expect('neither is on the page', [kept, left].map(onPage), [false, false]);

  research.addAdvance(Nationalism);
  new Temple(ours, defaultGame.rules);
  client.flush();
  await wait(100);

  const culture = (): number =>
      page.objects[ours.id()].yields
        .map((value: any) => page.objects[value?.['#ref']] ?? value)
        .filter((made: any) => made._ === 'Culture')
        .reduce((total: number, made: any) => total + made.value, 0),
    made = (): number =>
      ours
        .yields()
        .filter((each) => each.constructor.name === 'Culture')
        .reduce((total, each) => total + each.value(), 0),
    before = made();

  await order('Mobilise', us);
  expect('mobilising halves the culture', made() < before, true);
  expect('on the page too', culture(), made());

  // Units on another's land at peace: asked to leave, then ordered, and gone once whoever they're with says so.
  if (!defaultGame.interactions.getByPlayers(us, them).length) {
    defaultGame.interactions.register(new Contact(us, them, defaultGame.rules));
  }

  makePeace(dependenciesOf(defaultGame), us, them);

  const near = (city: City, player: typeof us): Warrior =>
      new Warrior(
        null,
        player,
        city
          .tile()
          .getNeighbours()
          .find((tile) => holderOf(tile) === city.player())!,
        defaultGame.rules
      ),
    theirCity = defaultGame.cities.getByPlayer(them)[0]!,
    stray = near(ours, them),
    resolve = (value: any): any => page.objects[value?.['#ref']] ?? value,
    telling = (): unknown[] =>
      (page.objects[us.id()].actions ?? [])
        .map(resolve)
        .filter((action: any) => action._ === 'TellToLeave')
        .map((action: any) => resolve(action.telling));

  client.flush();
  await wait(100);
  // What the worker refuses is answered with what there is to do.
  await order('TellToLeave', us);
  expect('they can be asked to leave', telling(), [
    { id: them.id(), isOrder: false },
  ]);
  await order('TellToLeave', them);
  expect('and once asked, not again that turn', telling(), []);
  stray.destroy();

  const guest = near(theirCity, us),
    from = guest.tile(),
    placeOf = ({ x, y }: any): string => `${x},${y}`,
    place = (tile: Tile): string => `${tile.x()},${tile.y()}`,
    onTile = (): string =>
      placeOf(resolve(page.objects[guest.id()]?.tile) ?? {});

  tellToLeave(them, us, defaultGame);
  defaultGame.turn.increment();
  tellToLeave(them, us, defaultGame);
  client.flush();
  await wait(100);
  expect('it is on their land', onTile(), place(from));
  void answerOrder(us, them, defaultGame);
  await wait(100);
  expect(
    'whoever is ordered off is asked',
    await answer(false),
    'trespass.leave-or-fight'
  );
  expect('and it goes', holderOf(guest.tile()) === them, false);
  expect('on the page too', onTile(), place(guest.tile()));

  // The turn doesn't end while they're being asked, and one saved meanwhile is asked again as the turn is handed over (#2588).
  const late = near(theirCity, us),
    ended: boolean[] = [],
    endTurn = (): Promise<void> =>
      client
        .handleAction({ name: 'EndTurn' })
        .then((over) => void ended.push(over));

  defaultGame.turn.increment();
  tellToLeave(them, us, defaultGame);
  defaultGame.turn.increment();
  tellToLeave(them, us, defaultGame);
  asked.splice(0);
  // As a game just loaded is: nobody has asked.
  void client.takeTurn();
  await wait(100);
  expect(
    'an order still to be answered is asked about as the turn is handed over',
    asked.map((question) => question.key()),
    ['trespass.leave-or-fight']
  );

  const ending = endTurn();

  await wait(50);
  expect('the turn waits for the answer', ended, []);
  void answerOrder(us, them, defaultGame);
  await wait(50);
  expect('which isn’t asked for twice', asked.length, 1);
  await answer(false);
  await ending;
  expect('and goes on once it’s given', ended, [false]);
  expect('with them gone', holderOf(late.tile()) === them, false);
  late.destroy();

  // Workers given in a deal go from one capital to the other, with no move made for the page to hear of.
  await pluginSets.loaders['@civ-clone/deals']!();
  await pluginSets.loaders['@civ-clone/deals-civ3']!();

  const another = addPlayer(defaultGame, world);

  found(another, 3, 15, 'Another');

  const capitals = new Map(
      [us, them, another].map((player) => {
        const [city] = defaultGame.cities
          .getByPlayer(player)
          .filter((city) => !city.destroyed());

        if (
          !defaultGame.cityImprovements
            .getByCity(city!)
            .some((one) => one instanceof Palace)
        ) {
          new Palace(city!, defaultGame.rules);
        }

        return [player, city!.tile()] as [typeof us, Tile];
      })
    ),
    workers = new Workers(null, us, capitals.get(us)!, defaultGame.rules),
    // Where the page has them: on which tiles, and whether among our own.
    workersOnPage = (): [string[], boolean] => [
      Object.values<any>(page.objects)
        .filter(
          (value) =>
            Array.isArray(value.units) &&
            value.terrain !== undefined &&
            value.units.some(
              (unit: any) => (unit['#ref'] ?? unit.id) === workers.id()
            )
        )
        .map(placeOf),
      JSON.stringify(page.objects[us.id()].units).includes(workers.id()),
    ],
    // Whose Workers the page has at `player`'s capital, by the id it has for each player. Others' have ids of their own.
    ownersAt = (player: typeof us): string[] => {
      const [there] = Object.values<any>(page.objects).filter(
        (value) =>
          Array.isArray(value.units) &&
          value.terrain !== undefined &&
          placeOf(value) === place(capitals.get(player)!)
      );

      return (there?.units ?? [])
        .map(resolve)
        .filter((unit: any) => unit._ === 'Workers')
        .map((unit: any) => resolve(unit.player).id);
    },
    give = async (from: typeof us, to: typeof us) => {
      await carryOut(
        new Deal(from, to, new UnitTerm(from, to, workers)),
        defaultGame.rules
      );
      client.flush();
      await wait(200);
    };

  // We know where both of the others' capitals are.
  [them, another].forEach((player) =>
    defaultGame.playerWorlds.getByPlayer(us)!.register(capitals.get(player)!)
  );
  client.flush();
  await wait(100);
  expect('our Workers are at our capital', workersOnPage(), [
    [place(capitals.get(us)!)],
    true,
  ]);
  await give(us, them);
  expect(
    'given away, they are gone from it',
    [workersOnPage()[0], ownersAt(us)],
    [[], []]
  );
  expect('and at theirs, as theirs', ownersAt(them), [
    unknownPlayerOf(them).id(),
  ]);
  expect('and not ours', workersOnPage()[1], false);
  await give(them, another);
  expect(
    'passed on to somebody else, they are at that capital alone, as their new owner’s',
    [ownersAt(them), ownersAt(another)],
    [[], [unknownPlayerOf(another).id()]]
  );
  await give(another, us);
  expect('given back, they are there again', workersOnPage(), [
    [place(capitals.get(us)!)],
    true,
  ]);

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL civ3FreeAdvance (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ3FreeAdvance (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL civ3FreeAdvance: ${error?.stack ?? error}\n`);
  process.exit(1);
});
