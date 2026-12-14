// A Civ2 save made before the rules kept a `TemporaryEmbassy` with each civilization for the owner of Marco Polo's
//  Embassy or the United Nations gets them as it loads (`WorkerRules.repairTemporaryEmbassies`, #2050): from a Wonder's
//  owner to every other player, one way, never for the barbarians, and only once however often it is loaded. And the
//  `Sighting`s civ2-wonder 0.1.10 kept instead (#2042), which outlived the Wonder, go. Unlike Civ1's (#955,
//  `civ1Loaded`), nothing for a city seen: in Civ2, seeing a city isn't meeting its owner (#1067), so the cities here,
//  seen as in civ1Loaded, give none.

import Barbarian from '@civ-clone/base-civilization-barbarian/Barbarian';
import City from '@civ-clone/core-city/City';
import { Game } from '@civ-clone/core-game/Game';
import InteractionRegistry from '@civ-clone/core-diplomacy/InteractionRegistry';
import Player from '@civ-clone/core-player/Player';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import RuleRegistry from '@civ-clone/core-rule/RuleRegistry';
import Sighting from '@civ-clone/base-diplomacy-interaction-contact/Sighting';
import TemporaryEmbassy from '@civ-clone/base-diplomacy/TemporaryEmbassy';
import Tile from '@civ-clone/core-world/Tile';
import Turn from '@civ-clone/core-turn-based-game/Turn';
import { MarcoPolosEmbassy } from '@civ-clone/civ2-wonder/Wonders';
import Wonder from '@civ-clone/core-wonder/Wonder';
import { civ2Rules } from '@civ-clone/ui-rules-civ2';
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
    process.stderr.write('FAIL civ2Loaded: stopped before the checks ran\n');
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
  owner = new Player(ruleRegistry),
  barbarians = new Player(ruleRegistry),
  names = new Map<Player, string>([
    [reader, 'reader'],
    [holder, 'holder'],
    [founder, 'founder'],
    [hidden, 'hidden'],
    [owner, 'owner'],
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
    // `owner` holds Marco Polo's Embassy, standing and not obsolete, and so knows of every other player.
    players: {
      entries: () => [reader, holder, founder, hidden, owner, barbarians],
    },
    playerResearch: { some: () => false },
    requirements: { for: () => [] },
    wonders: {
      getByPlayer: (player: Player): Wonder[] =>
        player === owner
          ? [
              Object.assign(Object.create(MarcoPolosEmbassy.prototype), {
                city: () => ({ destroyed: () => false }),
              }),
            ]
          : [],
    },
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

const sightings = (): number =>
    interactions
      .entries()
      .filter((interaction) => interaction instanceof Sighting).length,
  embassies = (): string[] =>
    interactions
      .entries()
      .filter(
        (interaction): interaction is TemporaryEmbassy =>
          interaction instanceof TemporaryEmbassy
      )
      .map(
        (embassy) =>
          `${names.get(embassy.holder())}>${names.get(
            embassy.host()
          )}:${embassy.provider()}`
      )
      .sort();

expect(
  'Civ2’s rules give a fixed game its temporary embassies',
  typeof civ2Rules.repairTemporaryEmbassies,
  'function'
);

// Which saves are fixed so: those made with `civ2-wonder` before 0.1.11 (`saveRepairs.ts`), 0.1.10's Sightings too.
const madeWith = (version: string) =>
  repairsNeeded({
    engine: { plugins: { '@civ-clone/civ2-wonder': version } },
  }).includes('civ2-temporary-embassies');

expect(
  'a save made with civ2-wonder 0.1.9 or 0.1.10 needs its temporary embassies, and one made with 0.1.11 or later doesn’t',
  ['0.1.9', '0.1.10', '0.1.11', '0.2.0'].map(madeWith),
  [true, true, false, false]
);

// Made without asking (`quiet`), as it's minor and heals: saved again, the file names the `civ2-wonder` this version has,
//  which needs no more, so the next load makes none.
const installed = JSON.parse(
  readFileSync('node_modules/@civ-clone/civ2-wonder/package.json', 'utf8')
).version;

expect(
  'it is made without asking, and a save made by this version, as one it was made on is saved again, needs no more',
  [needsAsking(['civ2-temporary-embassies']), installed, madeWith(installed)],
  [[], installed, false]
);

// A save made with 0.1.10: the owner's Sightings of everyone.
[reader, holder, founder, hidden].forEach((other) =>
  interactions.register(new Sighting(owner, other, ruleRegistry, turn))
);

// As loading a save makes the repair.
const repair = () =>
  gameRepairImplementations['civ2-temporary-embassies'](game, civ2Rules);

const expected = ['founder', 'hidden', 'holder', 'reader'].map(
  (host) => `owner>${host}:civ2-wonder:marco-polos-embassy`
);

repair();

expect(
  'the Wonder’s owner has an embassy with everyone, one way, never the barbarians nor itself; a city seen gives none; the Sightings go',
  [embassies(), sightings()],
  [expected, 0]
);

repair();

expect('fixing again adds none', embassies(), expected);

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL civ2Loaded (${
      failures.length
    } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS civ2Loaded (${checks} checks)\n`);
