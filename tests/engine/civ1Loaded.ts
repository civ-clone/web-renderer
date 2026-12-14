// A Civ1 save made before the rules kept a `Sighting` of each civilization a player has seen a city of gets them as
//  it loads (`WorkerRules.repairSightings`, #955): one for each player that has discovered a city's tile, of its holder and
//  its founder, one way, never for the barbarians, and only once however often it is loaded.

import Barbarian from '@civ-clone/base-civilization-barbarian/Barbarian';
import City from '@civ-clone/core-city/City';
import { Game } from '@civ-clone/core-game/Game';
import InteractionRegistry from '@civ-clone/core-diplomacy/InteractionRegistry';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import RuleRegistry from '@civ-clone/core-rule/RuleRegistry';
import Sighting from '@civ-clone/base-diplomacy-interaction-contact/Sighting';
import Tile from '@civ-clone/core-world/Tile';
import Turn from '@civ-clone/core-turn-based-game/Turn';
import { civ1Rules } from '@civ-clone/ui-rules-civ1';
import { gameRepairImplementations } from '@civ-clone/ui-worker-client/saveRepair';
import { readFileSync } from 'fs';
import {
  needsAsking,
  repairsNeeded,
} from '@civ-clone/ui-protocol/lib/saveRepairs';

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
    process.stderr.write('FAIL civ1Loaded: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const ruleRegistry = new RuleRegistry(),
  interactions = new InteractionRegistry(),
  turn = new Turn(),
  reader = new Player(ruleRegistry),
  holder = new Player(ruleRegistry),
  founder = new Player(ruleRegistry),
  hidden = new Player(ruleRegistry),
  barbarians = new Player(ruleRegistry),
  names = new Map<Player, string>([
    [reader, 'reader'],
    [holder, 'holder'],
    [founder, 'founder'],
    [hidden, 'hidden'],
    [barbarians, 'barbarians'],
  ]);

barbarians.setCivilization(new Barbarian());

// Cities and worlds are read only for who holds and founded a city, where it is, and whether a player has discovered
//  that tile, so plain stand-ins will do.
const tile = (): Tile => ({} as Tile),
  seenTile = tile(),
  capturedTile = tile(),
  barbarianTile = tile(),
  hiddenTile = tile(),
  razedTile = tile(),
  city = (owner: Player, original: Player, at: Tile, destroyed = false): City =>
    ({
      player: () => owner,
      originalPlayer: () => original,
      tile: () => at,
      destroyed: () => destroyed,
    } as unknown as City),
  world = (player: Player, tiles: Tile[]): PlayerWorld =>
    ({
      player: () => player,
      includes: (at: Tile) => tiles.includes(at),
    } as unknown as PlayerWorld),
  game = {
    cities: {
      entries: () => [
        city(holder, holder, seenTile),
        // Founded by `founder`, since taken by `holder`: `founder` holds no cities.
        city(holder, founder, capturedTile),
        city(barbarians, barbarians, barbarianTile),
        city(hidden, hidden, hiddenTile),
        // Razed, and still in the registry: seen by `reader`, but never sighted, as the live rules find a city by its
        //  tile.
        city(hidden, hidden, razedTile, true),
      ],
    },
    interactions,
    playerWorlds: {
      entries: () => [
        world(reader, [seenTile, capturedTile, barbarianTile, razedTile]),
        // The holder has seen its own cities, so it sees their founder; the barbarians have seen one, and keep none.
        world(holder, [seenTile, capturedTile]),
        world(barbarians, [seenTile]),
      ],
    },
    rules: ruleRegistry,
    turn,
  } as unknown as Game;

const sighted = (): string[] =>
  interactions
    .entries()
    .filter(
      (interaction): interaction is Sighting => interaction instanceof Sighting
    )
    .map(
      (sighting) =>
        `${names.get(sighting.seer())}>${names.get(sighting.seen())}`
    )
    .sort();

expect(
  'Civ1’s rules give a fixed game its sightings',
  typeof civ1Rules.repairSightings,
  'function'
);

// Which saves are fixed so: those made with `civ1-diplomacy` before 0.1.23 (`saveRepairs.ts`): 0.1.22
//  had the rule, but didn't register it.
const madeWith = (version: string) =>
  repairsNeeded({
    engine: { plugins: { '@civ-clone/civ1-diplomacy': version } },
  }).includes('civ1-sightings');

expect(
  'a save made with civ1-diplomacy 0.1.22 needs its sightings, and one made with 0.1.23 or later doesn’t',
  ['0.1.22', '0.1.23', '0.2.0'].map(madeWith),
  [true, false, false]
);

// Made without asking (`quiet`), as it's minor and heals: saved again, the file names the `civ1-diplomacy` this version has,
//  which needs no more, so the next load makes none.
const installed = JSON.parse(
  readFileSync('node_modules/@civ-clone/civ1-diplomacy/package.json', 'utf8')
).version;

expect(
  'it is made without asking, and a save made by this version, as one it was made on is saved again, needs no more',
  [needsAsking(['civ1-sightings']), installed, madeWith(installed)],
  [[], installed, false]
);

// As loading a save makes the repair.
const repair = () =>
  gameRepairImplementations['civ1-sightings'](game, civ1Rules);

repair();

expect(
  'each player that has discovered a city’s tile sees its holder and founder, one way, never the barbarians nor itself',
  sighted(),
  ['holder>founder', 'reader>founder', 'reader>holder']
);

repair();

expect('fixing again adds none', sighted(), [
  'holder>founder',
  'reader>founder',
  'reader>holder',
]);

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL civ1Loaded (${
      failures.length
    } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS civ1Loaded (${checks} checks)\n`);
