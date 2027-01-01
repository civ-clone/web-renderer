// Units hidden from a player (#2571, Civilization III's submarines), from a real `DataTransferClient`: nothing the page is
//  sent names one, or its stand-in, until a unit of the player's finds it; then it's on its tile, and off it again once
//  nothing finds it. The page's copy is kept by its own `applyDataPatches`.

import './lib/seed';
import '@civ-clone/ui-worker-client/Game';
import {
  Battleship,
  Destroyer,
  NuclearSubmarine,
  TacticalNuclear,
  Tank,
  Transport,
} from '@civ-clone/civ3/unit/Units';
import { Roman } from '@civ-clone/civ3/civilization/Civilizations';
import * as Advances from '@civ-clone/civ3/science/Advances';
import Advance from '@civ-clone/core-science/Advance';
import { Contact } from '@civ-clone/civ3/diplomacy/Interactions';
import City from '@civ-clone/core-city/City';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Grassland, Ocean } from '@civ-clone/civ3/world/Terrains';
import { levelNumbers } from '@civ-clone/civ3/difficulty/level';
import { Move } from '@civ-clone/library-unit/Actions/Move';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import { Warrior } from '@civ-clone/civ3/unit/Units';
import World from '@civ-clone/core-world/World';
import { addPlayer } from '@civ-clone/civ3/player/lib/addPlayer';
import applyDataPatches from '@civ-clone/ui-client/lib/applyDataPatches';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import {
  unionView,
  worldView,
} from '@civ-clone/ui-worker-client/ObserverViews';
import { playerView, View } from '@civ-clone/ui-worker-client/Client/View';
import { currentWorkerRules } from '@civ-clone/ui-worker-client/workerRules';
import { councilReport } from '@civ-clone/ui-worker-client/lib/council';
import { unknownUnitOf } from '@civ-clone/ui-worker-client/Client/standIns';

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
    process.stderr.write('FAIL hiddenUnits: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const size = 20;

// Sea, but for a strip of land each player has a unit on, so that neither is out of the game.
class Strip extends FillGenerator {
  generate() {
    return Promise.resolve(
      Array.from({ length: size * size }, (_, index) =>
        index < size ? new Grassland() : new Ocean()
      )
    );
  }
}

const run = async (): Promise<void> => {
  await pluginsFrom(pluginSets)
    .sets.find(({ id }) => id === 'civ3')!
    .load();
  await import('@civ-clone/ui-rules-civ3');

  const { rules, transports } = defaultGame;

  // Two players are put on this world by hand, so it seats nobody and starts no game as it's built.
  rules.unregister(
    rules.getById('civ3-player:world/built/choose-start-tiles')!
  );

  const world = await new World(
      new Strip(size, size, Ocean),
      rules,
      defaultGame.landMasses
    ).build(),
    us = addPlayer(defaultGame, world),
    them = addPlayer(defaultGame, world),
    at = (x: number, y: number): Tile => world.get(x, y),
    put = (Type: any, owner: any, x: number, y: number): Unit =>
      new Type(null, owner, at(x, y), rules, transports),
    place = (tile: Tile): string => `${tile.x()},${tile.y()}`,
    ours = defaultGame.playerWorlds.getByPlayer(us);

  // They know each other, and the whole world.
  defaultGame.interactions.register(new Contact(us, them, rules));
  ours.register(
    ...world.tiles().filter((tile) => ours.getByTile(tile) === null)
  );
  // Losing a unit with no city would put us out of the game.
  new City(us, at(6, 0), 'Home', rules);

  // Far from all of it: its moves only have what's waiting sent.
  const messenger = put(Warrior, us, 2, 0);

  put(Warrior, them, 10, 0);

  const submarine = put(NuclearSubmarine, them, 10, 10),
    missile = put(TacticalNuclear, them, 10, 10),
    battleship = put(Battleship, us, 7, 10),
    destroyer = put(Destroyer, us, 4, 10),
    hidden = [submarine, missile].flatMap((unit) => [
      unit.id(),
      unknownUnitOf(unit).id(),
    ]);

  (submarine as any).stow(missile);

  /** A page for a client of `player`'s, or of a `view`'s, and what it has been sent. */
  const pageOf = (player: any, view?: View) => {
    const sent: string[] = [],
      handlers = new Map<string, Set<(data: any) => void>>(),
      plain = (value: any) =>
        JSON.parse(JSON.stringify(value?.toPlainObject?.() ?? value ?? null)),
      known = view ?? playerView(() => player, defaultGame as any);
    const last: { [channel: string]: any } = {};
    let page: any = { hierarchy: {}, objects: {} };

    const receive = (channel: string, handler: (data: any) => void) => {
        const listening = handlers.get(channel) ?? new Set();

        handlers.set(channel, listening.add(handler));

        return () => listening.delete(handler);
      },
      client = new DataTransferClient(
        player,
        {
          receive,
          receiveOnce: (channel: string, handler: (data: any) => void) => {
            const stop = receive(channel, (data) => {
              stop();
              handler(data);
            });

            return stop;
          },
          send: (channel: string, data: any) => {
            const payload = plain(data);

            sent.push(JSON.stringify(payload) ?? '');
            last[channel] = payload;

            if (channel === 'gameData') {
              page = payload;
            } else if (channel === 'gameDataPatch') {
              applyDataPatches(page, payload, { changed: () => {} } as any);
            }
          },
        } as any,
        // As an observer has one.
        view === undefined
          ? {}
          : { automationEnabled: true, readOnly: true, view }
      );

    return {
      client,
      sent: () => sent,
      // What of the submarine and its missile is in what has been sent since last asked, by id, and whether any was.
      told: (): [boolean, string[]] => {
        const all = sent.splice(0);

        return [
          all.length > 0,
          hidden.filter((id) => all.some((data) => data.includes(`"${id}"`))),
        ];
      },
      // The turns a Go to there is said to take.
      turnsTo: (unit: Unit, tile: Tile): number | null => {
        handlers
          .get('goToTurns')!
          .forEach((handler) =>
            handler({ unit: unit.id(), tile: known.tile(tile)!.id() })
          );

        return last.goToTurns.turns;
      },
      // What the page has on a tile, by type.
      shown: (tile: Tile): string[] =>
        page.objects[known.tile(tile)!.id()].units
          .map((unit: any) => page.objects[unit?.['#ref'] ?? unit?.id] ?? unit)
          .map((unit: any) => unit._)
          .sort(),
    };
  };

  const { client, sent, told, shown, turnsTo } = pageOf(us),
    go = async (unit: Unit, x: number, y: number): Promise<void> => {
      unit.moves().set(unit.movement().value());

      const [move] = unit
        .actions(at(x, y))
        .filter((action) => action instanceof Move);

      unit.action(move);
      await wait(50);
    };

  defaultGame.clients.register(client);
  defaultGame.turn.increment();
  void client.takeTurn();
  await wait(100);
  expect('the turn’s hand-over says nothing of it', told(), [true, []]);

  await go(battleship, 8, 10);
  await go(battleship, 9, 10);
  expect('nor does a ship of ours that comes next to it', told(), [true, []]);

  await go(submarine, 10, 11);
  expect(
    'nor its own move, beside our ship, of which nothing at all is sent',
    told(),
    [false, []]
  );

  client.refresh();
  await wait(50);
  expect('nor all of it sent again', told(), [true, []]);
  expect('its tile is empty on the page', shown(at(10, 11)), []);

  // Their age is sent with the squares their units are on, for one of ours that knows none of their cities.
  const resent = async (): Promise<boolean[]> => {
      sent().splice(0);
      await go(messenger, messenger.tile().x() === 2 ? 3 : 2, 0);

      const all = sent().slice();

      return [at(10, 0), at(10, 11)].map((tile) =>
        all.some((data) => data.includes(`"${ours.getByTile(tile)!.id()}"`))
      );
    },
    theirResearch = defaultGame.playerResearch.getByPlayer(them);

  await resent();
  Object.values(Advances)
    .filter(
      (AdvanceType) => !theirResearch.completed(AdvanceType as typeof Advance)
    )
    .slice(0, 30)
    .forEach((AdvanceType) =>
      theirResearch.addAdvance(AdvanceType as typeof Advance)
    );
  expect(
    'their new age comes with the square of a unit we see, and says nothing of the one it is on',
    await resent(),
    [true, false]
  );
  expect('nor does it put it on its tile', shown(at(10, 11)), []);

  // Six tiles from it, and five moves.
  const distant = put(Battleship, us, 4, 11);

  expect(
    'nor by how long it takes to get there, against the tiles about it',
    [at(10, 10), at(10, 11), at(10, 12)].map((tile) => turnsTo(distant, tile)),
    [2, 2, 2]
  );
  told();

  // One tile is as far as a Destroyer sees.
  await go(destroyer, 5, 11);
  await go(destroyer, 6, 11);
  await go(destroyer, 7, 11);
  await go(destroyer, 8, 11);
  expect('nor a Destroyer still too far off', told(), [true, []]);
  await go(destroyer, 9, 11);
  expect('found, it is on its tile with what it carries', shown(at(10, 11)), [
    'NuclearSubmarine',
    'TacticalNuclear',
  ]);
  expect(
    'and a Go to there stops short of it',
    turnsTo(distant, at(10, 11)),
    1
  );
  distant.destroy();

  await go(destroyer, 8, 11);
  expect('and not once the Destroyer has gone', shown(at(10, 11)), []);

  await go(destroyer, 9, 11);
  expect('found again', shown(at(10, 11)).length, 2);
  await go(submarine, 11, 12);
  expect(
    'it slips away, from the tile it was on and unseen where it goes',
    [shown(at(10, 11)), shown(at(11, 12))],
    [[], []]
  );

  await go(submarine, 10, 11);
  expect('and comes back into sight', shown(at(10, 11)).length, 2);
  // What the submarine's own move has waiting goes first.
  await go(messenger, 3, 0);
  destroyer.destroy();
  await go(messenger, 2, 0);
  expect('lost with the Destroyer', shown(at(10, 11)), []);

  const second = put(Destroyer, us, 9, 12);

  await go(messenger, 3, 0);
  expect('and found by a new one', shown(at(10, 11)).length, 2);

  // An upgrade can change what a unit sees, though this one doesn't: the tile goes again.
  const goesAgain = async (x: number): Promise<boolean> => {
    sent().splice(0);
    await go(messenger, x, 0);

    return sent().some((data) =>
      data.includes(`"${ours.getByTile(at(10, 11))!.id()}"`)
    );
  };

  expect('nothing sends its tile of itself', await goesAgain(2), false);
  defaultGame.engine.emit('unit:upgraded', second, Destroyer, Destroyer);
  expect('it goes again as a ship is upgraded', await goesAgain(3), true);

  second.transfer(them);
  await go(messenger, 2, 0);
  expect('lost as the ship changes hands', shown(at(10, 11)), []);
  second.transfer(us);
  await go(messenger, 3, 0);
  expect('and found as it comes back', shown(at(10, 11)).length, 2);

  // Two players watched as one, only the second of them ever with a ship that finds it; and the whole map.
  defaultGame.units
    .getByPlayer(us)
    .filter((unit) => unit instanceof Destroyer)
    .forEach((unit) => unit.destroy());

  const friend = addPlayer(defaultGame, world);

  put(Warrior, friend, 15, 0);
  defaultGame.interactions.register(new Contact(friend, them, rules));

  const scout = put(Destroyer, friend, 12, 13),
    both = unionView([us, friend], defaultGame as any),
    whole = worldView(us, defaultGame as any),
    pair = pageOf(us, both.view),
    all = pageOf(us, whole.view);

  [pair, all].forEach(({ client }) => client.initialData());
  await wait(50);
  expect('two watched as one, with nothing to find it', pair.told(), [
    true,
    [],
  ]);
  expect('a watcher of the whole map sees it', all.shown(at(10, 11)).length, 2);

  await go(scout, 11, 12);
  expect('found by the second of them', pair.shown(at(10, 11)).length, 2);
  await go(scout, 12, 13);
  pair.told();
  await go(battleship, 9, 9);
  pair.client.refresh();
  await wait(50);
  expect(
    'and gone with that ship, with nothing more said of it',
    [pair.shown(at(10, 11)), pair.told()],
    [[], [true, []]]
  );
  expect('though not from the whole map', all.shown(at(10, 11)).length, 2);

  // Into port and out of it, past a ship of ours that finds nothing: nobody is shown the tile it was hidden on.
  defaultGame.units
    .getByPlayer(us)
    .filter((unit) => unit instanceof Destroyer)
    .forEach((unit) => unit.destroy());
  // On the coast, next to the sea.
  new City(them, at(10, 0), 'Port', rules);
  put(Battleship, us, 9, 1);

  // What the page is shown moving, from where and to where.
  const moves = (): string[] =>
      sent()
        .splice(0)
        .map((data) => JSON.parse(data))
        .filter((data: any) => data?.kind === 'moved')
        .map(
          ({ unit, from, to, carried }: any) =>
            `${unit.type} ${from.x},${from.y} ${to.x},${to.y}${
              carried ? ' carried' : ''
            }`
        ),
    sail = async (x: number, y: number): Promise<string[]> => {
      moves();
      await go(submarine, x, y);

      return moves();
    };

  submarine.setTile(at(10, 2));
  missile.setTile(at(10, 2));
  expect('a submarine at sea isn’t shown moving', await sail(10, 1), []);
  expect('nor coming into port', await sail(10, 0), []);
  client.flush();
  await wait(50);
  expect(
    'though there it is',
    shown(at(10, 0)).includes('NuclearSubmarine'),
    true
  );
  expect('nor putting to sea', await sail(10, 1), []);
  expect(
    'and it’s gone from the port',
    shown(at(10, 0)).includes('NuclearSubmarine'),
    false
  );

  // Changing hands between others, out of our sight, says nothing either, by its tile going again.
  const third = addPlayer(defaultGame, world),
    sentFor = async (unit: Unit): Promise<boolean> => {
      client.flush();
      await wait(50);
      told();
      defaultGame.engine.emit('unit:transferred', unit, third, them);
      client.flush();
      await wait(50);

      return sent().some((data) =>
        data.includes(`"${known(unit.tile()).id()}"`)
      );
    },
    known = (tile: Tile) =>
      playerView(() => us, defaultGame as any).tile(tile)!,
    plainShip = put(Battleship, them, 8, 2);

  expect(
    'a submarine changing hands says nothing',
    await sentFor(submarine),
    false
  );
  expect('though any other ship doing so does', await sentFor(plainShip), true);

  // Run into, by a ship that sees nothing in its way: found where it is, until it moves.
  const blind = put(Battleship, us, 11, 2);

  blind.moves().set(blind.movement().value());
  told();
  expect(
    'the orders beside it are to move there',
    blind.actions(at(10, 1)).map((action) => action.sourceClass().name),
    blind.actions(at(12, 1)).map((action) => action.sourceClass().name)
  );
  await go(blind, 10, 1);
  expect(
    'whoever runs into it stays where they were, and sees it',
    [place(blind.tile()), shown(at(10, 1))],
    ['11,2', ['NuclearSubmarine', 'TacticalNuclear']]
  );
  expect(
    'and is told of it',
    sent().some((data) => data.includes('Civ3.found')),
    true
  );
  await go(submarine, 9, 2);
  expect('and not once it has moved', shown(at(10, 1)), []);

  // Nor does the High Council (#2122) know of one beside a city of ours with nobody to defend it. Any peace is over
  //  first, in which it would say nothing of a unit it knew of either.
  defaultGame.interactions
    .getDeclarationsByPlayers(us, them)
    .forEach((declaration) => declaration.expire());

  const ownView = playerView(() => us, defaultGame as any),
    // How many units the Marshal counts by our city.
    counted = (): number =>
      (
        councilReport(us, {
          game: defaultGame,
          sees: (unit) => ownView.hasSeen(unit.tile()) && ownView.sees(unit),
          intelligence: () => [],
          power: () => [],
        }).find(({ adviser }) => adviser === 'war') as any
      ).attackers ?? 0;

  // Their Battleship at 8,2: not the submarine at 9,2.
  expect('the council counts a ship it can see', counted(), 1);

  put(NuclearSubmarine, them, 6, 1);
  expect('and not a submarine beside the city', counted(), 1);

  put(Battleship, them, 7, 1);
  expect('where another ship is one more', counted(), 2);

  // Nor of what's aboard a ship at sea, which the map doesn't draw. Made before its ship, it would be the first there.
  const without = counted(),
    cargo = put(Tank, them, 7, 2),
    carrier = put(Transport, them, 7, 2) as any;

  expect('aboard nothing, it would be counted', counted(), without + 1);
  expect('the ship takes it', carrier.stow(cargo), true);
  // Civ3's own attacks a little, and would be counted in its cargo's place.
  carrier.attack = () => ({ value: () => 0 });
  expect('and then it isn’t', counted(), without);

  // And Civ3 says how many of a city are born content, for its warning of a first disorder.
  expect(
    'the council can ask how many are born content',
    Number(
      currentWorkerRules()?.bornContent?.(
        defaultGame.cities.getByPlayer(us)[0]!
      )
    ),
    levelNumbers(defaultGame.difficulty).bornContent
  );

  // What an advance gives is what this civilization can build of it, not another's own units.
  const research = defaultGame.playerResearch.getByPlayer(us),
    { offered } = research,
    civilizationOf = us.civilization;

  research.offered = () => [Advances.BronzeWorking] as any;
  us.civilization = () => new Roman();

  const { gives } = councilReport(us, {
    game: defaultGame,
    sees: () => false,
    intelligence: () => [],
    power: () => [],
  }).find(({ adviser }) => adviser === 'science') as any;

  expect(
    'the Scholar names no other civilization’s units',
    gives.filter((name: string) => ['Hoplite', 'Impi'].includes(name)),
    []
  );
  expect('but names our own', gives.includes('Spearman'), true);
  research.offered = offered;
  us.civilization = civilizationOf;

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(`FAIL hiddenUnits\n  ${failures.join('\n  ')}\n`);
    process.exit(1);
  }

  console.log(`PASS hiddenUnits (${checks} checks)`);
  process.exit(0);
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
