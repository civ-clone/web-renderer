// Whether the player has met another civilization decides whether a notification or a report names it (#59). This
//  checks, with plain data, each way of having met: an interaction between the two (a negotiation or a declaration),
//  having seen a city they hold, or having seen a city they founded (a defeated player holds none); and that a city
//  of theirs we haven't seen, or nothing at all, isn't meeting them.

import {
  HasMetDependencies,
  hasMet,
} from '@civ-clone/ui-worker-client/lib/hasMet';
import City from '@civ-clone/core-city/City';
import InteractionRegistry from '@civ-clone/core-diplomacy/InteractionRegistry';
import { Peace } from '@civ-clone/library-diplomacy/Declarations';
import Player from '@civ-clone/core-player/Player';
import RuleRegistry from '@civ-clone/core-rule/RuleRegistry';
import Tile from '@civ-clone/core-world/Tile';
import AttitudeRecord from '@civ-clone/core-diplomacy/Records/AttitudeRecord';
import Effect from '@civ-clone/core-rule/Effect';
import HasEmbassy from '@civ-clone/base-diplomacy/Rules/HasEmbassy';
import Sighting from '@civ-clone/base-diplomacy-interaction-contact/Sighting';
import TemporaryEmbassy from '@civ-clone/base-diplomacy/TemporaryEmbassy';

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
    process.stderr.write('FAIL hasMet: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const ruleRegistry = new RuleRegistry(),
  interactions = new InteractionRegistry(),
  reader = new Player(ruleRegistry),
  atPeace = new Player(ruleRegistry),
  holder = new Player(ruleRegistry),
  founder = new Player(ruleRegistry),
  hidden = new Player(ruleRegistry),
  stranger = new Player(ruleRegistry);

interactions.register(new Peace(reader, atPeace, ruleRegistry) as never);

// A city is read only for who holds it, who founded it and where it is, and the player's world only for whether it
//  has seen that tile, so plain stand-ins will do.
const tile = (): Tile => ({} as Tile),
  seenTile = tile(),
  capturedTile = tile(),
  hiddenTile = tile(),
  city = (owner: Player, original: Player, at: Tile): City =>
    ({
      player: () => owner,
      originalPlayer: () => original,
      tile: () => at,
    } as unknown as City),
  seen = new Set<Tile>([seenTile, capturedTile]),
  dependencies = {
    interactions,
    cities: {
      entries: () => [
        city(holder, holder, seenTile),
        // Founded by `founder`, since taken by `holder`: `founder` holds no cities.
        city(holder, founder, capturedTile),
        city(hidden, hidden, hiddenTile),
      ],
    },
    playerWorlds: {
      getByPlayer: (player: Player) => {
        if (player !== reader) {
          throw new Error("only the reader's world is read");
        }

        return {
          getByTile: (at: Tile) => (seen.has(at) ? at : null),
        };
      },
    },
  } as unknown as HasMetDependencies;

expect(
  'a player has always met itself',
  hasMet(reader, reader, dependencies),
  true
);

expect(
  'an interaction between the two is meeting them',
  hasMet(reader, atPeace, dependencies),
  true
);

expect(
  'having seen a city they hold is meeting them',
  hasMet(reader, holder, dependencies),
  true
);

expect(
  'having seen a city they founded is meeting them, though they no longer hold it',
  hasMet(reader, founder, dependencies),
  true
);

expect(
  "a city of theirs we haven't seen isn't meeting them",
  hasMet(reader, hidden, dependencies),
  false
);

expect(
  'no interaction and no city seen is not having met them',
  hasMet(reader, stranger, dependencies),
  false
);

// Civ2's rules (M2d, #1007): the Apollo Program shows every city, and seeing one isn't meeting its owner; nor is a
//  record the rules keep about a pair (an attitude, kept before talks), while an embassy a Wonder gives everyone is.
const civ2 = { ...dependencies, seenCityMeets: false } as HasMetDependencies;

expect(
  'under rules where seeing a city isn’t meeting its owner (Civ2’s, after the Apollo Program), a city they hold seen is not meeting them',
  hasMet(reader, holder, civ2),
  false
);
expect('nor one they founded', hasMet(reader, founder, civ2), false);
expect(
  'but an interaction between the two still is',
  hasMet(reader, atPeace, civ2),
  true
);

const felt = new Player(ruleRegistry),
  wonderEmbassy = new Player(ruleRegistry);

interactions.register(
  new AttitudeRecord(felt, reader, 50, ruleRegistry) as never,
  new AttitudeRecord(reader, felt, 50, ruleRegistry) as never
);

expect(
  'a record the rules keep about the pair, such as how one feels toward the other, is not meeting them (#1067)',
  hasMet(reader, felt, civ2),
  false
);

const withRules = {
  ...civ2,
  rules: new RuleRegistry(),
} as HasMetDependencies;

withRules.rules!.register(
  new HasEmbassy(
    new Effect((player: Player, other: Player) => other === wonderEmbassy)
  )
);

expect(
  'an embassy a rule gives (Marco Polo’s Embassy) is meeting them',
  [
    hasMet(reader, wonderEmbassy, withRules),
    hasMet(reader, wonderEmbassy, civ2),
  ],
  [true, false]
);

// A `Sighting` (Civ1's rules keep one of a city seen, #955) is one way: the seer has met the seen, not the other way.
const sighted = new Player(ruleRegistry),
  sightedBy = new Player(ruleRegistry);

interactions.register(
  new Sighting(reader, sighted, ruleRegistry) as never,
  new Sighting(sightedBy, reader, ruleRegistry) as never
);

expect(
  'a Sighting of them is meeting them, even under rules where seeing a city is not (#955)',
  [hasMet(reader, sighted, dependencies), hasMet(reader, sighted, civ2)],
  [true, true]
);
expect(
  'their Sighting of us is not our meeting them (#955)',
  [hasMet(reader, sightedBy, dependencies), hasMet(sightedBy, reader, civ2)],
  [false, true]
);

// A `TemporaryEmbassy` (Civ2's rules give one with everyone to the owner of Marco Polo's Embassy or the United Nations,
//  while it owns it, #2050) is one way too: its holder has met its host, and the host hasn't met the holder.
const hosting = new Player(ruleRegistry),
  holding = new Player(ruleRegistry);

interactions.register(
  new TemporaryEmbassy(
    reader,
    hosting,
    'civ2-wonder:marco-polos-embassy',
    ruleRegistry
  ) as never,
  new TemporaryEmbassy(
    holding,
    reader,
    'civ2-wonder:united-nations',
    ruleRegistry
  ) as never
);

expect(
  'our temporary embassy with them is meeting them, with or without the rules (#2050)',
  [hasMet(reader, hosting, dependencies), hasMet(reader, hosting, civ2)],
  [true, true]
);
expect(
  'their temporary embassy with us is not our meeting them (#2050)',
  [hasMet(reader, holding, dependencies), hasMet(reader, holding, civ2)],
  [false, false]
);

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL hasMet (${failures.length} of ${checks} checks)\n  ${failures.join(
      '\n  '
    )}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS hasMet (${checks} checks)\n`);
