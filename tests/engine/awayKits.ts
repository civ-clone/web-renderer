// Away kits (#2298): no two players in a game look alike. This checks the colour distance against the analysis it
//  was ported from (`fixtures/awayKitsDeltaE.json`, from `docs/civilizations-roster/colours.py`), then that a player
//  wears its own colours when they're clear, its alternatives or its colours reversed when they're not, a fill made
//  up for it when none of those will do, that the barbarians keep theirs, and that a later player changes no one's.

import {
  Colours,
  KIT_CLASH,
  awayKits,
  furthest,
  deltaE,
  kitDistance,
  kitsClash,
} from '@civ-clone/ui-worker-client/lib/awayKits';
import Attribute from '@civ-clone/core-civilization/Attribute';
import AttributeRegistry from '@civ-clone/core-civilization/AttributeRegistry';
import Barbarian from '@civ-clone/base-civilization-barbarian/Barbarian';
import Civilization from '@civ-clone/core-civilization/Civilization';
import Player from '@civ-clone/core-player/Player';
import RuleRegistry from '@civ-clone/core-rule/RuleRegistry';
import measured from './fixtures/awayKitsDeltaE.json';
import Kits from '@civ-clone/ui-worker-client/lib/wearKits';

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
    process.stderr.write('FAIL awayKits: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

expect(
  'measures as the analysis did, to within a millionth, every pair it measured',
  (measured as [string, string, number][])
    .filter(([a, b, distance]) => Math.abs(deltaE(a, b) - distance) > 1e-5)
    .map(([a, b, distance]) => [a, b, distance, deltaE(a, b)]),
  []
);

expect(
  'measures the same either way round, and nothing between a colour and itself',
  [
    Math.abs(deltaE('#8E2420', '#AA151B') - deltaE('#AA151B', '#8E2420')) <
      1e-9,
    deltaE('#123456', '#123456'),
  ],
  [true, 0]
);

expect(
  "can't measure what isn't a hex colour, so never calls it a clash",
  [deltaE('red', '#FF0000'), kitsClash(['red', '#000'], ['red', '#000'])],
  [null, false]
);

const russian: Colours = ['#8E2420', '#FFFFFF'],
  spanish: Colours = ['#AA151B', '#F1BF00'],
  english: Colours = ['#FFFFFF', '#C8102E'],
  danish: Colours = ['#C8102E', '#FFFFFF'],
  american: Colours = ['#0A3161', '#FFFFFF'],
  barbarian: Colours = ['#A00000', '#000000'];

expect(
  'calls the Russians and Spanish too alike, and the Russians and Americans not',
  [kitsClash(russian, spanish), kitsClash(russian, american)],
  [true, false]
);

expect(
  'calls the same two colours the other way round too alike: the English and the Danes',
  [kitsClash(english, danish), kitsClash(danish, english)],
  [true, true]
);

expect(
  'calls greens 15 apart too alike: the Canadians in green beside the Bulgarians',
  kitsClash(['#1F6E43', '#FFFFFF'], ['#00966E', '#FFFFFF']),
  true
);

expect(
  'leaves everyone in their own colours when none look alike',
  awayKits([{ home: russian }, { home: american }]),
  [russian, american]
);

expect(
  'puts the second of two alike in its first alternative that is clear',
  awayKits([
    { home: russian },
    {
      home: spanish,
      away: [
        ['#9E1A1A', '#F1BF00'],
        ['#F1BF00', '#AA151B'],
      ],
    },
  ]),
  [russian, ['#F1BF00', '#AA151B']]
);

expect(
  'reverses its colours when it has no alternative',
  awayKits([{ home: russian }, { home: spanish }]),
  [russian, ['#F1BF00', '#AA151B']]
);

const crowded = awayKits([
  { home: russian },
  { home: ['#F1BF00', '#000000'] },
  { home: spanish },
]);

expect(
  "makes up a fill clear of everyone's, with its own edge where it can, when its own and reversed are both taken",
  [
    crowded[2][1],
    crowded.slice(0, 2).every((other) => !kitsClash(other, crowded[2])),
  ],
  ['#F1BF00', true]
);

expect(
  'keeps the barbarians in theirs, whoever comes first, and moves the other',
  awayKits([{ home: russian }, { home: barbarian, fixed: true }]).map(
    (kit, index) => index === 1 || !kitsClash(kit, barbarian)
  ),
  [true, true]
);

expect(
  "keeps clear of the barbarians' colours before they've joined",
  kitsClash(awayKits([{ home: russian }], [barbarian])[0], barbarian),
  false
);

expect(
  'changes no one already playing when another joins',
  awayKits([{ home: russian }, { home: spanish }, { home: english }]).slice(
    0,
    2
  ),
  awayKits([{ home: russian }, { home: spanish }])
);

const everyone: Colours[] = Array.from({ length: 16 }, () => russian),
  sixteen = awayKits(everyone.map((home) => ({ home })));

// More than there are clear fills for: as many as a Huge world has, with a city state for each civilization, and
//  half as many again. The nearest two in each, which were the same colour before, are still told apart.
const nearestOf = (count: number): number => {
  const kits = awayKits(
    Array.from({ length: count }, () => ({
      home: ['#73730D', '#FFF5C0'] as Colours,
    })),
    [['#8C8C8C', '#4A0000']]
  );

  return Math.min(
    ...kits.flatMap((kit, index) =>
      kits.slice(0, index).map((other) => kitDistance(kit, other))
    )
  );
};

expect(
  'keeps 24 players 18 apart, and 36 players 15, with too few clear fills for them all',
  [nearestOf(24) >= 18, nearestOf(36) >= 15],
  [true, true]
);

// Every fill and edge of a coarse set of colours, against a brute-force look for the largest nearest distance (#2401).
const steps = ['00', '55', 'AA', 'FF'],
  fills = steps.flatMap((red) =>
    steps.flatMap((green) => steps.map((blue) => `#${red}${green}${blue}`))
  ),
  candidates = fills.flatMap((fill): Colours[] => [
    [fill, '#FFFFFF'],
    [fill, '#000000'],
  ]),
  worn4: Colours[] = [
    ['#FFFFFF', '#000000'],
    ['#AA0000', '#FFFFFF'],
    ['#0055AA', '#FFFFFF'],
    ['#55AA00', '#000000'],
  ],
  distances = candidates.map((kit) =>
    Math.min(...worn4.map((other) => kitDistance(kit, other)))
  );

expect(
  'picks the first of the kits whose nearest is furthest away, not only one far enough',
  furthest(candidates[0], candidates.slice(1), worn4),
  candidates[distances.indexOf(Math.max(...distances))]
);

expect(
  "and a player's own with nothing taken, as the first of them",
  furthest(russian, [spanish, english], []),
  russian
);

expect(
  'tells 16 players of the same colours apart',
  sixteen.every((kit, index) =>
    sixteen.slice(0, index).every((other) => !kitsClash(kit, other))
  ),
  true
);

// As the worker puts players in them: on each player's civilization alone, from its class's colours and
//  alternatives, the barbarians in their own.
// The barbarians' own, from base-civilization-barbarian.
const grey: Colours = ['#8C8C8C', '#4A0000'];

class Red extends Civilization {}
class Crimson extends Civilization {}

const attributes = new AttributeRegistry(),
  rules = new RuleRegistry(),
  seated = (CivilizationType: typeof Civilization): Player => {
    const player = new Player(rules);

    player.setCivilization(new CivilizationType(attributes));

    return player;
  },
  worn = (player: Player) =>
    player
      .civilization()
      .attributes()
      .find((attribute) => attribute.name() === 'colors')
      ?.value();

attributes.register(
  new Attribute(Red, 'colors', russian),
  new Attribute(Crimson, 'colors', spanish),
  new Attribute(Crimson, 'awayColors', [['#1B5E20', '#F1BF00'], 'not a kit']),
  new Attribute(Barbarian, 'colors', grey)
);

const red = seated(Red),
  crimson = seated(Crimson),
  barbarians = seated(Barbarian),
  unseated = new Player(rules);

const kits = new Kits();

kits.wear([red, unseated, crimson, barbarians], attributes);

expect(
  'puts the later of two alike in its away kit, on its civilization alone, and the barbarians in theirs',
  [worn(red), worn(crimson), worn(barbarians)],
  [russian, ['#1B5E20', '#F1BF00'], grey]
);

expect(
  "leaves the class's colours as they were, so a load works them out again",
  attributes
    .getByCivilization(Crimson)
    .find((attribute) => attribute.name() === 'colors')
    ?.value(),
  spanish
);

const third = seated(Crimson);

kits.wear([red, crimson, barbarians, third], attributes);

expect(
  'gives the same kits again, and one clear of both to a third alike, when it joins',
  [
    worn(red),
    worn(crimson),
    [russian, ['#1B5E20', '#F1BF00']].every(
      (other) => !kitsClash(worn(third), other as Colours)
    ),
  ],
  [russian, ['#1B5E20', '#F1BF00'], true]
);

// The Russians are destroyed, and another joins.
const thirdBefore = worn(third),
  fourth = seated(Red);

kits.wear([crimson, barbarians, third, fourth], attributes);

expect(
  "changes no one's when a player leaves, and gives a civilization that returns its own colours back",
  [worn(crimson), worn(third), worn(fourth)],
  [['#1B5E20', '#F1BF00'], thirdBefore, russian]
);

// Saved, and loaded into fresh civilizations, which wear their class's colours until they're given their kits.
const saved = JSON.parse(JSON.stringify(kits.toJSON())),
  loaded = new Kits(),
  reloaded = [crimson, barbarians, third, fourth].map((player) => {
    const again = new Player(rules);

    Object.defineProperty(again, 'id', { value: () => player.id() });
    again.setCivilization(
      new (player.civilization().sourceClass<typeof Civilization>())(attributes)
    );

    return again;
  });

loaded.restore(saved);
loaded.wear(reloaded, attributes);

expect(
  'gives each the kit it had when the game was saved, departed and all',
  reloaded.map(worn),
  [crimson, barbarians, third, fourth].map(worn)
);

expect("keeps the departed's kit through a save too", loaded.toJSON(), saved);

const old = new Kits();

old.restore(undefined);
old.restore([
  ['Player-1', ['#000000']],
  ['Player-2', ['url(x)', '#FFFFFF']],
  'nothing',
]);

expect(
  'keeps nothing from a save with no kits, or none it can read, or colours that are not hex',
  old.toJSON(),
  []
);

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL awayKits (${failures.length} of ${checks} checks)\n  ${failures.join(
      '\n  '
    )}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS awayKits (${checks} checks)\n`);
