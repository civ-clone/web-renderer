// The rubble a destroyed city leaves on its square (`lib/rubble.ts`), for the 3D map: kept by the worker from the turn
//  the city went, as the engine keeps no such turn, and broken down over 10 to 20 turns, each city's its own.
//  1. each city's lasts between the fewest and most turns, its own, the same each time it's asked;
//  2. a square's rubble is fresh on the turn its city went, broken down further each turn, and gone at its last;
//  3. none where a city stands again, though it's still sent till it would have gone, nor where none went;
//  4. the squares whose rubble changes each turn are those to send again, up to and including the turn it goes, and
//     after that it's forgotten, and not saved;
//  5. a save keeps it, and loading one with none, or with anything that isn't a record, keeps only what's sound;
//  6. the tile's `rubble` data reads the current turn;
//  7. a square its player knew in a save made before there was rubble is given the key, so it's sent.

import {
  RUBBLE_TURNS_LEAST,
  RUBBLE_TURNS_MOST,
  Rubble,
  rubbleLasts,
} from '@civ-clone/ui-worker-client/lib/rubble';
import AdditionalDataRegistry from '@civ-clone/core-data-object/AdditionalDataRegistry';
import City from '@civ-clone/core-city/City';
import CityRegistry from '@civ-clone/core-city/CityRegistry';
import Player from '@civ-clone/core-player/Player';
import PlayerTile from '@civ-clone/core-player-world/PlayerTile';
import Tile from '@civ-clone/core-world/Tile';
import Turn from '@civ-clone/core-turn-based-game/Turn';
import { rubble as rubbleData } from '@civ-clone/ui-worker-client/AdditionalData/rubble';
import UndiscoveredTile from '@civ-clone/core-player-world/UndiscoveredTile';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

  if (a !== e) {
    failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
  }
};

// Only its position is read, and tiles are compared by identity.
const tileAt = (x: number, y: number) =>
    ({ x: () => x, y: () => y } as unknown as Tile),
  founder = { id: () => 'founder' } as unknown as Player,
  // Only its id, square, founder and whether it's destroyed are read.
  cityOn = (id: string, tile: Tile, destroyed: boolean) =>
    ({
      id: () => id,
      tile: () => tile,
      destroyed: () => destroyed,
      originalPlayer: () => founder,
    } as unknown as City),
  registryOf = (...cities: City[]) => ({
    entries: () => cities,
    getByTile: (tile: Tile) =>
      cities.find((city) => !city.destroyed() && city.tile() === tile) ?? null,
  });

// 1.
const ids = Array.from({ length: 200 }, (_, index) => `City-${index}`),
  lasts = ids.map(rubbleLasts);

expect(
  "every city's rubble lasts between the fewest and most turns",
  lasts.every(
    (turns) =>
      Number.isInteger(turns) &&
      turns >= RUBBLE_TURNS_LEAST &&
      turns <= RUBBLE_TURNS_MOST
  ),
  true
);
expect(
  "not all at once: cities' rubble lasts for turns of their own",
  new Set(lasts).size > 5,
  true
);
expect(
  'the same city, the same each time',
  rubbleLasts('City-7'),
  rubbleLasts('City-7')
);

// 2.
const square = tileAt(4, 6),
  ruined = cityOn('City-7', square, true),
  turns = rubbleLasts('City-7'),
  rubble = new Rubble();

rubble.record(ruined, 30);

const on = (turn: number, cities = registryOf(ruined)) =>
  rubble.on(square, turn, cities);

expect("fresh on the turn its city went, its founder's", on(30), {
  player: founder,
  broken: 0,
});
expect(
  'broken down further each turn',
  [31, 32].map((turn) => on(turn)?.broken),
  [1 / turns, 2 / turns]
);
expect('still there the turn before it goes', on(29 + turns) !== null, true);
expect('gone at its last', on(30 + turns), null);
expect('none before it went', on(29), null);
expect(
  'none on another square',
  rubble.on(tileAt(4, 7), 31, registryOf(ruined)),
  null
);

// 3.
expect(
  'none where a city stands again',
  on(31, registryOf(ruined, cityOn('City-8', square, false))),
  null
);
{
  const built = new Rubble();

  built.record(ruined, 30);
  built.on(square, 31, registryOf(ruined, cityOn('City-8', square, false)));

  expect(
    'built over: still sent again, so every player who saw it is told it’s gone',
    built.changing(32),
    [[4, 6]]
  );
}
expect(
  "its founder unknown where the city isn't in the registry",
  on(31, registryOf())?.player,
  null
);

// 4.
const other = new Rubble();

other.record(ruined, 30);
other.record(cityOn('City-9', tileAt(1, 2), true), 33);

expect('nothing changes on the turn a city goes', other.changing(30), []);
expect('each turn after, until it goes', other.changing(31), [[4, 6]]);
expect('two at once', other.changing(34).sort(), [
  [1, 2],
  [4, 6],
]);
expect(
  'sent again on the turn it goes',
  other.changing(30 + turns).length > 0,
  true
);
expect(
  'and not after',
  other.changing(31 + turns).some(([x, y]) => x === 4 && y === 6),
  false
);

{
  const forgetting = new Rubble();

  forgetting.record(ruined, 30);
  forgetting.changing(30 + turns);

  expect(
    'kept on the turn it goes, to be sent as gone',
    Object.keys(forgetting.toJSON()),
    ['4,6']
  );

  forgetting.changing(31 + turns);

  expect('forgotten after', forgetting.toJSON(), {});

  forgetting.record(ruined, 30);

  expect(
    'and not saved once gone',
    [forgetting.toJSON(30 + turns), forgetting.toJSON(31 + turns)].map(
      (saved) => Object.keys(saved)
    ),
    [['4,6'], []]
  );
}

// 5.
const saved = JSON.parse(JSON.stringify(other.toJSON())),
  loaded = new Rubble();

loaded.restore(saved);

expect('a save keeps it', loaded.toJSON(), other.toJSON());

loaded.restore(undefined);

expect('a save with none has none', loaded.toJSON(), {});

loaded.restore({
  '4,6': { city: 'City-7', turn: 30 },
  nowhere: { city: 'City-8', turn: 30 },
  '1,2': { city: 9, turn: 30 },
  '3,3': { city: 'City-10', turn: 'soon' },
});

expect("only what's sound is kept", loaded.toJSON(), {
  '4,6': { city: 'City-7', turn: 30 },
});

loaded.clear();

expect('none, for a new game', loaded.toJSON(), {});

// 6.
const current = new Rubble();

current.record(ruined, 30);

const turn = new Turn(),
  data = rubbleData(
    current,
    registryOf(ruined) as unknown as CityRegistry,
    turn
  );

turn.set(31);

expect("the tile's data is its rubble this turn", data.key(), 'rubble');
expect(
  'read on the current turn',
  (data.data(square) as { broken: number } | null)?.broken,
  (turn.value() - 30) / turns
);
expect(
  "a tile the player hasn't discovered says nothing of the rubble on it",
  data.data(
    Object.create(UndiscoveredTile.prototype, {
      x: { value: () => square.x() },
      y: { value: () => square.y() },
    })
  ),
  null
);

// 7.
{
  const registry = new AdditionalDataRegistry();

  registry.register(rubbleData());

  const known = new PlayerTile(square, founder, registry),
    keys = [...known.keys()] as string[],
    // As a save has them.
    loadedWith = (saved: string[]): string[] => {
      (known as unknown as { _keys: string[] })._keys = saved;
      known.onHydrated();

      return [...known.keys()] as string[];
    };

  expect(
    'a tile a player knows says its rubble',
    keys.includes('rubble'),
    true
  );
  expect(
    'one known in an older save is given the key; one with it, or with it many times over, has it once',
    [
      loadedWith(keys.filter((key) => key !== 'rubble')),
      loadedWith([...keys]),
      loadedWith([...keys, 'rubble', 'rubble']),
    ].map((loaded) => [...loaded].sort()),
    [keys, keys, keys].map((all) => [...all].sort())
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL rubble (${failures.length} of ${checks} checks)\n  ${failures.join(
      '\n  '
    )}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS rubble (${checks} checks)\n`);
