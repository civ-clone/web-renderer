// How battles play out on the 3D map (docs/3d-renderer.md §6.4, §8.2, `battles.ts`), by the clock:
//  - the attacker gathers pace to the edge between the squares, where the blow falls; won, it goes back to where it
//    stood, and the loser fades where it stood; lost, it fades at the edge;
//  - each blow is told once, and each battle's end once, the fighters drawn till then;
//  - a battle waits for those whose attacker is one of its units to be over, and starts no sooner than those before it
//    at its square whose blow is still to fall; others are fought at once, several at a square together;
//  - a unit's battles go on till the last it attacks in is over; an attacker's drawn once, in each battle in turn; one
//    walking there is fought once it's there; those waiting for one ended at once start as soon as they can;
//  - the square attacked awaits the first blow still to fall there;
//  - battles ended at once have their blows told, those not told already, and are over;
//  - paced for its fighters' clips (`clipPace`), the attacker that shoots stands, the blow falling as its first shot
//    lands, and is drawn till its clip's over; the loser falls, solid, then fades; each plays its clip, by the clock;
//  - with no clip to fight with, an attacker with guns fires them from where it stands, as one that shoots does.

import Battles, {
  BATTLE_PACE,
  BattleOf,
  BattlePace,
  SHOT_FLIGHT,
  battleAt,
  battleEnds,
  battleLength,
  blowAt,
  clipPace,
  quickerBattle,
} from '@civ-clone/ui-map-3d/battles';
import { RigFacts } from '@civ-clone/ui-map-3d/markers/clips';
import { FLY_OVER, FLY_OVER_LENGTH } from '@civ-clone/ui-map-3d/flyOver';
import { unitFire, unitTable } from '@civ-clone/ui-models-builtin/units';
import {
  FIRE_PACE,
  HIT_PUFF,
  SHOT_LOOKS,
  firesShots,
  shotOver,
} from '@civ-clone/ui-map-3d/shots';

const failures: string[] = [];
let checks = 0;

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

const round = (value: number, places = 3): number =>
  Math.round(value * 10 ** places) / 10 ** places;

const pace: BattlePace = { reach: 200, back: 300, fade: 600 };

// A battle from the square (0, 0) to (1, 0), its attacker standing at (0, 0) a little raised, as in front of a city.
const battleOf = (
  attacker: string,
  defender: string,
  won: boolean,
  from: [number, number] = [0, 0],
  to: [number, number] = [1, 0]
): BattleOf => ({
  attacker,
  defender,
  attackerSquare: { x: from[0], y: from[1] },
  defenderSquare: { x: to[0], y: to[1] },
  won,
  from: { at: [from[0], from[1]], lift: 0.1 },
  edge: [
    from[0] + (to[0] - from[0]) * 0.45,
    from[1] + (to[1] - from[1]) * 0.45,
  ],
  fallsAt: { at: [to[0], to[1]], lift: 0 },
  facing: Math.PI / 2,
  defenderFacing: -Math.PI / 2,
});

{
  const battles = new Battles(),
    won = battles.add(battleOf('a', 'd', true), 1000, pace),
    // How far it's reached, how solid it and the loser are, at each time.
    sample = (at: number) => {
      const { reach, attacker, fallen } = battleAt(won, at);

      return [round(reach), round(attacker), round(fallen)];
    };

  expect(
    'won: it gathers pace to the edge, the blow falls a reach in, then it goes back while the loser fades',
    [
      blowAt(won),
      battleEnds(won),
      sample(1000),
      sample(1100),
      sample(1200),
      sample(1350),
      sample(1500),
      sample(1500 + 300 - 1),
      sample(1800),
    ],
    [
      1200,
      1800,
      [0, 1, 1],
      // Slower to start than at the blow: a quarter of the way at half the time.
      [0.25, 1, 1],
      [1, 1, 1],
      [0.5, 1, 0.75],
      [0, 1, 0.5],
      [0, 1, 0.002],
      [0, 1, 0],
    ]
  );

  const lost = battles.add(battleOf('b', 'e', false, [2, 2], [3, 2]), 1000, {
    ...pace,
  });

  expect(
    'lost: the blow falls as it would, and the attacker fades at the edge, no loser to fade where it stood',
    [
      battleEnds(lost),
      battleAt(lost, 1200),
      battleAt(lost, 1500),
      battleAt(lost, 1800),
    ],
    [
      1800,
      { reach: 1, attacker: 1, fallen: 0 },
      { reach: 1, attacker: 0.5, fallen: 0 },
      { reach: 1, attacker: 0, fallen: 0 },
    ]
  );

  // Won but spent as it strikes, as a missile is: it stays at the edge, fading from the blow, rather than going back,
  //  though its loser falls first; over as soon as a win is. What's drawn of it says it's spent, and which flies.
  const spent = battles.add(
      {
        ...battleOf('m', 'f', true, [4, 4], [5, 4]),
        spent: true,
        flies: { attacker: true, defender: false },
      },
      1000,
      { ...pace }
    ),
    // Its loser falling for 0.9 s first, as a clip would have it: longer than the missile takes to fade.
    spentFalls = battles.add(
      { ...battleOf('n', 'g', true, [6, 4], [7, 4]), spent: true },
      1000,
      { ...pace, falls: 900 }
    );

  expect(
    'won but spent: the blow as it would, then it fades at the edge from the blow, though its loser falls first, not going back; over as a win is; drawn as spent and flying, its loser as neither',
    [
      battleEnds(spent),
      battleAt(spent, 1200),
      battleAt(spent, 1500),
      battleAt(spent, 1800),
      battleAt(spentFalls, 1500),
      battles
        .at(1500)
        .going.filter(({ battle }) => battle === spent.id)
        .map(({ fallen, flies, spent: drawnSpent }) => [
          fallen,
          flies,
          drawnSpent,
        ]),
      // Faded by then, but still drawn, as nothing, while its loser falls.
      battles
        .at(1000 + 200 + 700)
        .going.filter(({ battle }) => battle === spentFalls.id)
        .map(({ fallen, opacity }) => [fallen, opacity]),
    ],
    [
      battleEnds(won),
      { reach: 1, attacker: 1, fallen: 1 },
      { reach: 1, attacker: 0.5, fallen: 0.5 },
      { reach: 1, attacker: 0, fallen: 0 },
      // Gone half a fade after the blow, though its loser's still falling, solid.
      { reach: 1, attacker: 0.5, fallen: 1 },
      [
        [false, true, true],
        [true, false, false],
      ],
      [
        [false, 0],
        [true, 1],
      ],
    ]
  );
}

{
  // What's drawn, frame by frame: the attacker, from where it stands to the edge, coming down off what it stood on; the
  //  loser from the blow, fading where it stood; each blow told once, and each end once.
  const battles = new Battles(),
    battle = battles.add(battleOf('a', 'd', true), 0, pace),
    drawn = (now: number) => {
      const { going, struck, ended } = battles.at(now);

      return {
        going: going.map(({ id, unit, fallen, at, lift, facing, opacity }) => [
          id,
          unit,
          fallen,
          at.map((n) => round(n)),
          round(lift),
          round(facing),
          round(opacity),
        ]),
        struck: struck.map(({ id }) => id),
        ended: ended.map(({ id }) => id),
      };
    };

  expect(
    'the attacker drawn from where it stands to the edge, the loser where it stood from the blow; each blow and end told once',
    [
      [
        battle.id,
        battles.size(),
        battles.attacking('a'),
        battles.attacking('d'),
      ],
      [battles.fighting('a'), battles.fighting('d'), battles.fighting('x')],
      drawn(0),
      drawn(200),
      drawn(500),
      drawn(800),
      drawn(900),
      battles.size(),
      battles.attacking('a'),
    ],
    [
      ['battle-1', 1, true, false],
      [true, true, false],
      {
        going: [['battle-1', 'a', false, [0, 0], 0.1, 1.571, 1]],
        struck: [],
        ended: [],
      },
      {
        going: [
          ['battle-1', 'a', false, [0.45, 0], 0, 1.571, 1],
          ['battle-1-fallen', 'd', true, [1, 0], 0, -1.571, 1],
        ],
        struck: ['battle-1'],
        ended: [],
      },
      {
        going: [
          ['battle-1', 'a', false, [0, 0], 0.1, 1.571, 1],
          ['battle-1-fallen', 'd', true, [1, 0], 0, -1.571, 0.5],
        ],
        struck: [],
        ended: [],
      },
      { going: [], struck: [], ended: ['battle-1'] },
      { going: [], struck: [], ended: [] },
      0,
      false,
    ]
  );

  // Gone too far at once, as in a tab out of sight: its blow and its end told together, nothing drawn.
  battles.add(battleOf('a', 'd', false), 1000, pace);

  expect(
    'a battle long over by the next frame has its blow and its end told together, nothing drawn',
    drawn(5000),
    { going: [], struck: ['battle-2'], ended: ['battle-2'] }
  );
}

{
  // A battle waits for those whose attacker is one of its units: the same attacker again, or one attacking it as it
  //  lunges. Others are fought at once, several at one square together. The square attacked awaits the first blow still
  //  to fall there.
  const battles = new Battles(),
    first = battles.add(battleOf('a', 'd', true, [0, 0], [1, 0]), 0, pace),
    // Another attacker, at the same square and the same defender: together.
    second = battles.add(battleOf('b', 'd', false, [2, 0], [1, 0]), 10, pace),
    // The first's attacker again, at another square: after the first.
    third = battles.add(battleOf('a', 'e', true, [0, 0], [0, 1]), 20, pace),
    // The first's attacker attacked as it lunges: after it's lunged in both its battles.
    counter = battles.add(battleOf('g', 'a', true, [0, 1], [0, 0]), 25, pace),
    // The first's defender attacking: it isn't drawn lunging there, so at once.
    defenderAttacks = battles.add(
      battleOf('d', 'h', true, [1, 0], [2, 1]),
      27,
      pace
    ),
    // Nothing shared: at once.
    apart = battles.add(battleOf('c', 'f', true, [3, 3], [2, 3]), 30, pace);

  expect(
    'a battle waits for those whose attacker is one of its units, and no others: several at a square are fought together',
    [
      first.start,
      second.start,
      third.start,
      counter.start,
      defenderAttacks.start,
      apart.start,
    ],
    [0, 10, battleEnds(first), battleEnds(third), 27, 30]
  );

  // Blows at a square fall in the order the battles came: one that came after another there whose attacker's still
  //  walking to it starts no sooner than that one; once a square's blows have fallen, the next there is fought at once.
  const ordered = new Battles(),
    walkingFirst = ordered.add(battleOf('a', 'd', true), 0, pace, 300),
    straightAfter = ordered.add(
      battleOf('b', 'e', true, [2, 0], [1, 0]),
      10,
      pace
    );

  ordered.at(blowAt(walkingFirst));

  const afterBlows = ordered.add(
    battleOf('c', 'f', true, [1, 1], [1, 0]),
    blowAt(walkingFirst) + 10,
    pace
  );

  expect(
    'blows at a square fall in the order the battles came; once they have, the next there is fought at once',
    [walkingFirst.start, straightAfter.start, afterBlows.start],
    [300, 300, blowAt(walkingFirst) + 10]
  );

  // Whatever their paces, as when the player chooses to walk quickly between two attacks: the blow of one at a quicker
  //  pace falls no sooner than one before it there.
  const paces = new Battles(),
    atNormal = paces.add(battleOf('a', 'd', true), 0, pace),
    atQuick = paces.add(
      battleOf('b', 'e', true, [2, 0], [1, 0]),
      50,
      quickerBattle(pace)
    );

  expect(
    'a battle at a quicker pace at a square strikes no sooner than one before it there',
    [blowAt(atNormal), blowAt(atQuick)],
    [200, 200]
  );

  // Ended at once, a battle takes those before it at its square with it, their blows first, as blows there fall in the
  //  order the battles came; those before it at other squares, and those whose blow's fallen, go on.
  const cutting = new Battles(),
    struckThere = cutting.add(
      battleOf('h', 'i', true, [1, 1], [1, 0]),
      -250,
      pace
    ),
    walkingThere = cutting.add(battleOf('a', 'd', true), 0, pace, 1000),
    elsewhere = cutting.add(
      battleOf('c', 'g', true, [3, 3], [2, 3]),
      0,
      pace,
      1000
    ),
    besideIt = cutting.add(battleOf('b', 'e', true, [2, 0], [1, 0]), 0, pace),
    afterIt = cutting.add(battleOf('f', 'j', true, [1, 1], [1, 0]), 0, pace),
    afterItBefore = afterIt.start;

  cutting.at(5);

  const cut = cutting.endWhere(({ id }) => id === besideIt.id, 10);

  expect(
    'ended at once, a battle takes those before it at its square with it, their blows first; those elsewhere, and one there whose blow’s fallen, go on; one after it there starts at once',
    [
      cut.struck.map(({ id }) => id),
      cut.ended.map(({ id }) => id),
      cutting.size(),
      cutting.attacking(elsewhere.attacker),
      cutting.attacking(struckThere.attacker),
      walkingThere.id,
      [afterItBefore, afterIt.start, elsewhere.start],
    ],
    [
      ['battle-2', 'battle-4'],
      ['battle-2', 'battle-4'],
      3,
      true,
      true,
      'battle-2',
      [1000, 10, 1000],
    ]
  );

  // How long the battles a unit attacks in go on, for the view to bound them.
  expect(
    'a unit’s battles are over when the last it attacks in is; one attacking in none has none',
    [
      battles.busyUntil(['a']),
      battles.busyUntil(['x', 'c']),
      battles.busyUntil(['x']),
    ],
    [battleEnds(third), battleEnds(apart), null]
  );

  const awaiting = (now: number) => {
    battles.at(now);

    return battles.awaitingBlow({ x: 1, y: 0 })?.id ?? null;
  };

  expect(
    'the square attacked awaits the first blow still to fall there, then the next, then none',
    [
      awaiting(0),
      awaiting(blowAt(first)),
      awaiting(blowAt(second)),
      battles.awaitingBlow({ x: 3, y: 3 }),
    ],
    [first.id, second.id, null, null]
  );

  // A second's before its start: its attacker stands where it is, solid.
  const waiting = new Battles();

  waiting.add(battleOf('a', 'd', true), 0, pace);
  waiting.add(battleOf('b', 'a', true, [2, 0], [0, 0]), 0, pace);

  const { going } = waiting.at(100);

  expect(
    'one waiting for its turn is drawn standing where it is',
    going.map(({ unit, at, opacity }) => [
      unit,
      at.map((n) => round(n)),
      opacity,
    ]),
    [
      ['a', [0.113, 0], 1],
      ['b', [2, 0], 1],
    ]
  );

  // One attacker attacking again before its first battle's over: drawn once, lunging in the first; standing in the
  //  second only once the first's over.
  const twice = new Battles(),
    firstOfTwo = twice.add(battleOf('a', 'd', true), 0, pace);

  twice.add(battleOf('a', 'e', true, [0, 0], [0, 1]), 50, pace);

  const drawnTwice = (now: number) =>
    twice
      .at(now)
      .going.filter(({ fallen }) => !fallen)
      .map(({ battle, unit }) => [battle, unit]);

  expect(
    'an attacker attacking again is drawn once, in the battle it’s fighting, then in the next',
    [drawnTwice(100), drawnTwice(battleEnds(firstOfTwo) + 10)],
    [[['battle-1', 'a']], [['battle-2', 'a']]]
  );

  // Walking there: fought no sooner than it's there.
  const walking = new Battles(),
    walkedTo = walking.add(battleOf('a', 'd', true), 0, pace, 300);

  expect(
    'a battle whose attacker’s walking there starts once it’s there',
    [walkedTo.start, walkedTo.notBefore, battleAt(walkedTo, 200).reach],
    [300, 300, 0]
  );
}

{
  // Ended at once: the blows not yet told are told, and the battles are over; the others go on.
  const battles = new Battles(),
    struckAlready = battles.add(battleOf('a', 'd', true), 0, pace),
    another = battles.add(battleOf('b', 'e', true, [2, 2], [3, 2]), 0, pace),
    left = battles.add(battleOf('c', 'f', true, [0, 3], [1, 3]), 0, pace);

  battles.at(250);
  battles.add(battleOf('g', 'h', true, [3, 0], [3, 1]), 240, pace);

  const ended = battles.endWhere(
    ({ attacker }) => ['a', 'g'].includes(attacker),
    250
  );

  expect(
    'ending the battles picked at once tells the blows not told already, and those battles are over; the rest go on',
    [
      ended.struck.map(({ attacker }) => attacker),
      ended.ended.map(({ attacker }) => attacker),
      battles.size(),
      battles.attacking('a'),
      battles.attacking('b'),
      [struckAlready.id, another.id, left.id],
    ],
    [['g'], ['a', 'g'], 2, false, true, ['battle-1', 'battle-2', 'battle-3']]
  );

  const all = battles.endAll(260);

  expect(
    'ending them all at once ends the rest, their blows told already not told again',
    [all.struck.length, all.ended.length, battles.size()],
    [0, 2, 0]
  );

  // Ended at once, those waiting for them start as soon as they can: now, or once another they wait for is over, or once
  //  their attacker's there.
  const queue = new Battles(),
    cut = queue.add(battleOf('a', 'd', true), 0, pace),
    afterCut = queue.add(battleOf('a', 'e', true, [0, 0], [0, 1]), 0, pace),
    afterBoth = queue.add(battleOf('a', 'f', true, [0, 0], [1, 1]), 0, pace),
    walkingTo = queue.add(
      battleOf('e', 'f', true, [3, 3], [2, 3]),
      0,
      pace,
      2000
    ),
    before = [afterCut.start, afterBoth.start];

  queue.endWhere(({ id }) => id === cut.id, 100);

  expect(
    'ended at once, the battles waiting for it start as soon as they can, one after another; one waiting for its attacker still waits',
    [before, [afterCut.start, afterBoth.start, walkingTo.start]],
    [
      [battleEnds(cut), battleEnds(cut) + 800],
      [100, 900, 2000],
    ]
  );
}

expect(
  'a battle twice as quick takes half as long; the blow falls a fifth of a second in',
  [quickerBattle(BATTLE_PACE), BATTLE_PACE.reach],
  [{ reach: 100, back: 150, fade: 300 }, 200]
);

{
  // A squad of three that throws, half a second into its fight, and falls over 1.6 s; and one that fights hand to hand.
  const thrower: RigFacts = {
      figures: 3,
      stagger: 0.13,
      clips: {
        fight: { duration: 1.5, shots: [{ at: 0.5, joint: 'prop' }] },
        die: { duration: 1.6, shots: [] },
      },
    },
    brawler: RigFacts = {
      figures: 1,
      stagger: 0.13,
      clips: { fight: { duration: 1.2, shots: [] } },
    },
    // Its shots listed late first, the last landing after its clip's over.
    lateShooter: RigFacts = {
      figures: 1,
      stagger: 0.13,
      clips: {
        fight: {
          duration: 1,
          shots: [
            { at: 0.9, joint: 'muzzle' },
            { at: 0.2, joint: 'muzzle' },
          ],
        },
      },
    },
    // Rounded, as the stagger's tenths add up in floating point.
    rounded = (paced: BattlePace) =>
      Object.fromEntries(
        Object.entries(paced).map(([key, value]) => [
          key,
          typeof value === 'number' ? round(value) : value,
        ])
      );

  expect(
    'paced for clips: none to play, as it was; a thrower stands, the blow as its throw lands, drawn till its last figure’s throw is over, and a loser that falls is solid till its last figure’s fallen; hand to hand, it lunges, the blow as it would; one that only falls falls; the blow as the first shot lands, whatever order they’re listed in, and drawn till the last has landed and burst',
    [
      clipPace(pace, null, null) === pace,
      clipPace(pace, { ...brawler, clips: {} }, null) === pace,
      rounded(clipPace(pace, thrower, thrower)),
      rounded(clipPace(pace, brawler, null)),
      rounded(clipPace(pace, null, thrower)),
      rounded(clipPace(pace, lateShooter, null)),
    ],
    [
      true,
      true,
      {
        reach: 500 + SHOT_FLIGHT,
        back: 1760 - 850,
        fade: 600,
        lunge: 0,
        falls: 1860,
        clips: { rate: 1, fight: true, die: true, shots: true },
      },
      {
        reach: 200,
        back: 1000,
        fade: 600,
        clips: { rate: 1, fight: true, die: false },
      },
      {
        reach: 200,
        back: 300,
        fade: 600,
        falls: 1860,
        clips: { rate: 1, fight: false, die: true },
      },
      {
        reach: 200 + SHOT_FLIGHT,
        back: 900 + SHOT_FLIGHT + HIT_PUFF - 550,
        fade: 600,
        lunge: 0,
        clips: { rate: 1, fight: true, die: false, shots: true },
      },
    ]
  );

  // Each shot as quick as its kind flies (`SHOT_LOOKS`): a rifleman's bullet lands almost as it leaves; a bullet that
  //  leaves after a bottle can land before it, and the blow falls as the first lands; a battle's drawn till the last
  //  of each shot's own is over, its puff where it landed.
  const rifle: RigFacts = {
      figures: 2,
      stagger: 0.13,
      clips: {
        fight: {
          duration: 1.2,
          shots: [{ at: 0.4, joint: 'muzzle', kind: 'bullet' }],
        },
      },
    },
    mixed: RigFacts = {
      figures: 1,
      stagger: 0.13,
      clips: {
        fight: {
          duration: 1,
          shots: [
            { at: 0.2, joint: 'prop' },
            { at: 0.4, joint: 'muzzle', kind: 'bullet' },
            { at: 0.3, joint: 'barrel', kind: 'shell' },
          ],
        },
      },
    },
    flies = (kind: 'bullet' | 'shell') => SHOT_LOOKS[kind].flight;

  expect(
    'each shot as quick as its kind flies: a bullet lands almost as it leaves, the blow then; a bullet after a bottle lands first, and the blow falls then; drawn till the last of every shot’s own is over',
    [
      rounded(clipPace(pace, rifle, null)),
      rounded(clipPace(pace, mixed, null)),
    ],
    [
      {
        reach: 400 + flies('bullet'),
        back: round(
          Math.max(1200 + 130, 530 + shotOver('bullet')) - 400 - flies('bullet')
        ),
        fade: 600,
        lunge: 0,
        clips: { rate: 1, fight: true, die: false, shots: true },
      },
      {
        reach: 400 + flies('bullet'),
        back: 300 + shotOver('shell') - 400 - flies('bullet'),
        fade: 600,
        lunge: 0,
        clips: { rate: 1, fight: true, die: false, shots: true },
      },
    ]
  );

  // Hand to hand, where its clip says when its blow lands (`strike`), as a torch's thrust half a second in: it lunges,
  //  arriving as the blow lands then, drawn till its clip's over; twice as quick, the blow half as far in, its clip
  //  played twice as quick, so it lands as it's played. Shots, where it has them too, say when it lands.
  const striker: RigFacts = {
      figures: 1,
      stagger: 0.13,
      clips: { fight: { duration: 1.2, shots: [], strike: 0.5 } },
    },
    strikerShooting: RigFacts = {
      ...striker,
      clips: {
        fight: {
          duration: 1.2,
          shots: [{ at: 0.4, joint: 'muzzle', kind: 'bullet' }],
          strike: 0.9,
        },
      },
    },
    // Its strike before its shot lands: still the shot.
    strikingFirst: RigFacts = {
      ...striker,
      clips: {
        fight: {
          duration: 1.2,
          shots: [{ at: 0.4, joint: 'muzzle', kind: 'bullet' }],
          strike: 0.1,
        },
      },
    };

  expect(
    'hand to hand, the blow lands as the clip says, lunging, drawn till its clip’s over; twice as quick, half as far in, the clip twice as quick; shots, where there are, say when',
    [
      rounded(clipPace(pace, striker, null)),
      rounded(quickerBattle(clipPace(pace, striker, null))),
      round(clipPace(pace, strikerShooting, null).reach),
      round(clipPace(pace, strikingFirst, null).reach),
    ],
    [
      {
        reach: 500,
        back: 700,
        fade: 600,
        clips: { rate: 1, fight: true, die: false },
      },
      {
        reach: 250,
        back: 350,
        fade: 300,
        clips: { rate: 2, fight: true, die: false },
      },
      round(400 + flies('bullet')),
      round(400 + flies('bullet')),
    ]
  );

  // With no clip to fight with, a cannon's one gun, and a battleship's three a little after one another, fired from
  //  where it stands (`Fires`): the blow as its first shell lands, a little after it's laid; drawn till the last of its
  //  shells' own is over, the last burst; its loser falling as its clip says. With a fight of its own, its clip, not
  //  its guns; with a rigged copy but no fight, its guns. Won or lost, as long as its shells' bursts or the loser's
  //  fade, the longer: a cannon's fade; a battleship's last shell, though it's lost. A catapult's stone, wound a little
  //  longer, and three archers' arrows, a bow drawn longer still, each paced so; and riflemen's bullets, a shot each,
  //  as their look fires them, a volley a little ragged, every one leaving before the first lands.
  const cannon = firesShots({
      kind: 'shell',
      count: 1,
      from: 'front',
      closes: false,
    })!,
    battleship = firesShots({
      kind: 'shell',
      count: 3,
      from: 'front',
      closes: false,
    })!,
    catapult = firesShots({
      kind: 'stone',
      count: 1,
      from: 'top',
      closes: false,
    })!,
    archers = firesShots({
      kind: 'arrow',
      count: 3,
      from: 'figures',
      closes: false,
    })!,
    riflemen = firesShots(unitFire(unitTable.Rifleman!))!,
    VOLLEY_LAID = FIRE_PACE.bullet.laid,
    VOLLEY_STAGGER = FIRE_PACE.bullet.stagger,
    volleyLands = VOLLEY_LAID * 1000 + SHOT_LOOKS.bullet.flight,
    // A fighter's burst of three, closing in as it fires.
    fighter = firesShots({
      kind: 'bullet',
      count: 1,
      burst: 3,
      from: 'front',
      closes: true,
    })!,
    GUN_LAID = FIRE_PACE.shell.laid,
    GUN_STAGGER = FIRE_PACE.shell.stagger,
    laidAndFlown = GUN_LAID * 1000 + SHOT_LOOKS.shell.flight,
    shellOver = GUN_LAID * 1000 + shotOver('shell'),
    guns = (more: object) => ({
      reach: laidAndFlown,
      back: shellOver - laidAndFlown,
      fade: 600,
      lunge: 0,
      ...more,
    });

  expect(
    'guns with no clip: fired from where it stands, the blow as the first shell lands, drawn till the last has burst; the loser falls as its clip says; a fight clip of its own wins; no guns, none; lost, or won, as long as its last shell’s burst or the loser’s fade, the longer; twice as quick, half as long; a catapult’s stone and archers’ arrows paced as they fly; riflemen standing to fire a shot each, a volley, every one leaving before the first lands; a fighter lunges as it would, its burst’s first landing as it reaches the edge, drawn till the last has',
    [
      rounded(clipPace(pace, null, null, cannon)),
      rounded(clipPace(pace, null, null, battleship)),
      rounded(clipPace(pace, null, thrower, cannon)),
      rounded(clipPace(pace, brawler, null, cannon)),
      rounded(clipPace(pace, { ...brawler, clips: {} }, null, cannon)),
      firesShots({ kind: 'shell', count: 0, from: 'front', closes: false }),
      firesShots(null),
      round(battleLength(clipPace(pace, null, null, cannon), false)),
      round(battleLength(clipPace(pace, null, null, battleship), false)),
      round(battleLength(quickerBattle(clipPace(pace, null, null, cannon)))),
      rounded(clipPace(pace, null, null, catapult)),
      rounded(clipPace(pace, null, null, archers)),
      rounded(clipPace(pace, null, null, riflemen)),
      [
        riflemen.shots.map(({ at }) => round(at)),
        riflemen.figures,
        riflemen.stagger,
        (VOLLEY_LAID + (riflemen.figures - 1) * VOLLEY_STAGGER) * 1000 <
          volleyLands,
        // Twice as quick, half as long.
        round(
          battleLength(quickerBattle(clipPace(pace, null, null, riflemen)))
        ) === round(battleLength(clipPace(pace, null, null, riflemen)) / 2),
      ],
      rounded(clipPace(pace, null, null, fighter)),
      fighter.shots.map(({ at }) => round(at)),
    ],
    [
      guns({ clips: { rate: 1, fight: false, die: false, shots: true } }),
      guns({
        back: round(shellOver + 2 * GUN_STAGGER * 1000 - laidAndFlown),
        clips: { rate: 1, fight: false, die: false, shots: true },
      }),
      guns({
        falls: 1860,
        clips: { rate: 1, fight: false, die: true, shots: true },
      }),
      rounded(clipPace(pace, brawler, null)),
      guns({ clips: { rate: 1, fight: false, die: false, shots: true } }),
      null,
      null,
      laidAndFlown + 600,
      round(shellOver + 2 * GUN_STAGGER * 1000),
      (laidAndFlown + 600) / 2,
      {
        reach: FIRE_PACE.stone.laid * 1000 + SHOT_LOOKS.stone.flight,
        back: round(
          FIRE_PACE.stone.laid * 1000 +
            shotOver('stone') -
            FIRE_PACE.stone.laid * 1000 -
            SHOT_LOOKS.stone.flight
        ),
        fade: 600,
        lunge: 0,
        clips: { rate: 1, fight: false, die: false, shots: true },
      },
      {
        reach: FIRE_PACE.arrow.laid * 1000 + SHOT_LOOKS.arrow.flight,
        back: round(
          (FIRE_PACE.arrow.laid + 2 * FIRE_PACE.arrow.stagger) * 1000 +
            shotOver('arrow') -
            FIRE_PACE.arrow.laid * 1000 -
            SHOT_LOOKS.arrow.flight
        ),
        fade: 600,
        lunge: 0,
        clips: { rate: 1, fight: false, die: false, shots: true },
      },
      // Standing, the blow as the first rifleman's bullet lands; drawn till the third's puff is over.
      {
        reach: volleyLands,
        back: round(
          (VOLLEY_LAID + (riflemen.figures - 1) * VOLLEY_STAGGER) * 1000 +
            shotOver('bullet') -
            volleyLands
        ),
        fade: 600,
        lunge: 0,
        clips: { rate: 1, fight: false, die: false, shots: true },
      },
      // A shot each, a tenth of a second in, from three figures 0.03 s apart (`Fires#stagger`), the third leaving
      //  before the first lands; twice as quick, half as long.
      [[0.1], 3, 0.03, true, true],
      // Its first lands as it reaches the edge, a little under a fifth of a second in, the last leaving before then;
      //  the last lands and puffs as it pulls away, drawn till then.
      {
        reach: 180,
        back: round(100 + 70 + shotOver('bullet') - 180),
        fade: 600,
        clips: { rate: 1, fight: false, die: false, shots: true },
      },
      [0.1, 0.135, 0.17],
    ]
  );

  const paced = clipPace(pace, thrower, thrower),
    quick = quickerBattle(paced),
    battles = new Battles(),
    won = battles.add(battleOf('a', 'd', true), 1000, paced),
    lost = battles.add(battleOf('b', 'e', false, [2, 2], [3, 2]), 1000, paced),
    // What's drawn of each battle at a time: who, where along the way, how solid, and what it plays how far in.
    drawn = (at: number) =>
      battles.at(at).going.map(({ unit, at: [u], opacity, clip }) => [
        unit,
        round(u, 2),
        round(opacity, 2),
        clip === undefined
          ? null
          : [
              clip.role,
              round(clip.seconds),
              // What each of its figures plays till its own time in that comes.
              ...(clip.before === undefined
                ? []
                : [clip.before.role, round(clip.before.seconds)]),
            ],
      ]);

  expect(
    'paced for clips, twice as quick: half as long, falling too, its clips played twice as quick; how long it takes, won or lost',
    [
      rounded(quick),
      round(battleLength(paced)),
      round(battleLength(paced, false)),
      [round(battleEnds(won)), round(battleEnds(lost))],
    ],
    [
      {
        reach: 425,
        back: 455,
        fade: 300,
        lunge: 0,
        falls: 930,
        clips: { rate: 2, fight: true, die: true, shots: true },
      },
      850 + 1860 + 600,
      850 + 1860 + 600,
      [1000 + 3310, 1000 + 3310],
    ]
  );

  expect(
    'paced for clips: the attacker stands where it is, playing its fight from the start; at the blow, the loser plays its fall, solid till it’s fallen, then fades; lost, the attacker falls where it stands, each figure fighting on till its own fall begins, then fades',
    [drawn(1000), drawn(1849), drawn(1850), drawn(3709), drawn(4010)],
    [
      [
        ['a', 0, 1, ['fight', 0]],
        ['b', 2, 1, ['fight', 0]],
      ],
      [
        ['a', 0, 1, ['fight', 0.849]],
        ['b', 2, 1, ['fight', 0.849]],
      ],
      [
        ['a', 0, 1, ['fight', 0.85]],
        ['d', 1, 1, ['die', 0]],
        ['b', 2, 1, ['die', 0, 'fight', 0.85]],
      ],
      [
        ['a', 0, 1, ['fight', 2.709]],
        ['d', 1, 1, ['die', 1.859]],
        ['b', 2, 1, ['die', 1.859, 'fight', 2.709]],
      ],
      [
        ['a', 0, 1, ['fight', 3.01]],
        ['d', 1, 0.5, ['die', 2.16]],
        ['b', 2, 0.5, ['die', 2.16, 'fight', 3.01]],
      ],
    ]
  );
}

{
  // A squad that throws but has no fall, losing: it fades as it would, but its battle goes on, it drawn as nothing,
  //  till its last throw has landed and burst.
  const noFall: RigFacts = {
      figures: 3,
      stagger: 0.13,
      clips: {
        fight: { duration: 1.5, shots: [{ at: 0.5, joint: 'prop' }] },
      },
    },
    paced = clipPace(pace, noFall, noFall),
    battles = new Battles(),
    lost = battles.add(battleOf('b', 'e', false), 0, paced),
    seen = (at: number) =>
      battles
        .at(at)
        .going.map(({ unit, opacity }) => [unit, round(opacity, 2)]);

  expect(
    'a thrower with no fall, losing: it fades as it would, then is drawn as nothing till its last throw has landed and burst',
    [
      round(battleLength(paced, false)),
      // Its last figure's throw leaving 0.76 s in, landing, and its burst over.
      760 + SHOT_FLIGHT + HIT_PUFF <= battleEnds(lost),
      seen(850 + 300),
      seen(850 + 700),
    ],
    [1760, true, [['b', 0.5]], [['b', 0]]]
  );
}

// Moving on from a battle (#1334): once the blow's fallen, an attacker that won moves on, drawn no more there, nothing
//  waiting for it, and the loser falls as it would; hurried on, one that lost frees the ring, falling still; one that
//  won defending goes on as it is. Before the blow, the battle's over at once.
{
  const fighting = new Battles(),
    // What's drawn of the battles at a time: who.
    drawn = (at: number) =>
      fighting
        .at(at)
        .going.map(({ unit, fallen }) => `${unit}${fallen ? ' fallen' : ''}`),
    won = fighting.add(battleOf('a', 'd', true), 0, pace),
    early = fighting.add(battleOf('b', 'e', true, [3, 3], [4, 3]), 0, pace),
    lost = fighting.add(battleOf('c', 'f', false, [6, 6], [7, 6]), 0, pace),
    defended = fighting.add(battleOf('g', 'h', false, [9, 9], [9, 8]), 0, pace),
    names = (battles: { id: string }[]) => battles.map(({ id }) => id),
    // Before the blow, 200 ms in.
    beforeBlow = fighting.moveOn('b', 100);

  fighting.at(250);

  const movedOn = fighting.moveOn('a', 250),
    afterMovedOn = [
      fighting.attacking('a'),
      fighting.holds('a'),
      fighting.released(won.id),
      fighting.busyUntil(['a']),
    ],
    hurried = fighting.moveOn('c', 250, true),
    afterHurried = [fighting.attacking('c'), fighting.holds('c')],
    stepped = fighting.moveOn('h', 250),
    // Attacking again at once: it doesn't wait for the loser's fall.
    again = fighting.add(battleOf('a', 'x', true, [0, 0], [0, 1]), 260, pace);

  expect(
    'won, the attacker moves on, drawn no more there, nothing waiting for it, the loser falling on; before the blow, over at once; lost and hurried, the ring free, it falling still; won defending, it goes on',
    [
      [names(movedOn.released), names(movedOn.ended)],
      [
        names(beforeBlow.released),
        names(beforeBlow.ended),
        names(beforeBlow.struck),
      ],
      afterMovedOn,
      [names(hurried.released), names(hurried.ended)],
      afterHurried,
      [
        names(stepped.released),
        names(stepped.ended),
        fighting.released(defended.id),
      ],
      again.start,
      drawn(300),
      fighting
        .at(battleEnds(won))
        .ended.map(({ id }) => id)
        .includes(won.id),
    ],
    [
      [[won.id], []],
      [[], [early.id], [early.id]],
      [false, false, true, null],
      [[lost.id], []],
      [true, false],
      [[], [], false],
      260,
      ['d fallen', 'c', 'g', 'a'],
      true,
    ]
  );

  expect(
    'once a battle it moved on from is over, nothing’s kept of it',
    fighting.released(won.id),
    false
  );
}

// Moving on as the blow falls by the clock, no frame having told it: moved on from, and the next frame tells the blow.
//  Attacking a square twice, the second waiting, a step just after the first's blow: the first goes on for its loser,
//  the second's over, and the first isn't also ended. A counterattack on the winner, waiting for its battle, starts as
//  soon as the winner's hurried on.
{
  const unseen = new Battles(),
    alone = unseen.add(battleOf('a', 'd', true), 0, pace),
    early = unseen.moveOn('a', 250),
    told = unseen.at(260).struck.map(({ id }) => id),
    twice = new Battles(),
    first = twice.add(battleOf('a', 'd', true), 0, pace),
    second = twice.add(battleOf('a', 'e', true), 0, pace);

  twice.at(100);

  const stepped = twice.moveOn('a', 210),
    // Another's battle at the same square ended at once, after one moved on from whose blow's not yet told: that one's
    //  told its blow first, and goes on.
    others = new Battles(),
    movedFrom = others.add(battleOf('a', 'd', true), 0, pace),
    another = others.add(battleOf('x', 'y', true, [2, 0], [1, 0]), 0, pace),
    ended = (() => {
      others.moveOn('a', 210);

      return others.endWhere(({ id }) => id === another.id, 215);
    })(),
    counter = new Battles(),
    won = counter.add(battleOf('a', 'b', true), 0, pace),
    // C attacking A as A's battle goes on: it waits for it.
    answer = counter.add(battleOf('c', 'a', true, [0, 1], [0, 0]), 100, pace),
    waited = answer.start;

  counter.at(300);
  counter.moveOn('a', 300, true);

  expect(
    'moved on as the blow falls by the clock, the next frame telling it; attacking a square twice, a step after the first blow ends the second alone; a counterattack starts once the winner’s hurried on',
    [
      [early.released.map(({ id }) => id), early.ended.length, told],
      [
        stepped.released.map(({ id }) => id),
        stepped.ended.map(({ id }) => id),
        // Both blows told, in the order the battles came, and not again.
        stepped.struck.map(({ id }) => id),
        twice.at(220).struck.length,
      ],
      [ended.struck.map(({ id }) => id), ended.ended.map(({ id }) => id)],
      [waited, answer.start, counter.released(won.id)],
    ],
    [
      [[alone.id], 0, [alone.id]],
      [[first.id], [second.id], [first.id, second.id], 0],
      [[movedFrom.id, another.id], [another.id]],
      [battleEnds(won), 300, true],
    ]
  );
}

// A bomber flies over what it attacks and home again (`flyOver.ts`): its stick of three bombs let go as it comes in,
//  the first landing, the blow, as it passes over; home once its flight's over, won; lost, its blow the end of it,
//  drawn no longer than its bombs' bursts or its fall; twice as quick, its flight half as long. Drawn on its stand,
//  which stays where it stood, its aircraft over where its flight has it: none from it at the start, over the square it
//  attacks at the blow, home at the end; lost, where it was at the blow from then on.
{
  const bombs = firesShots(unitFire(unitTable.Bomber!))!,
    paced = clipPace(pace, null, null, bombs),
    over = (FLY_OVER.over - SHOT_LOOKS.bomb.flight) / 1000,
    lastBurst = (over + 2 * FIRE_PACE.bomb.gap) * 1000 + shotOver('bomb'),
    flyingOver = (won: boolean) => ({
      ...battleOf('b', 'd', won),
      over: [1, 0] as const,
    }),
    battles = new Battles(),
    won = battles.add(flyingOver(true), 1000, paced),
    lost = battles.add(
      { ...flyingOver(false), attacker: 'c', defender: 'e' },
      1000,
      paced
    ),
    // Twice as quick: its aircraft at the blow, half as soon.
    quickOverhead = () => {
      const quick = new Battles(),
        fast = quick.add(flyingOver(true), 1000, quickerBattle(paced)),
        flying = quick
          .at(blowAt(fast))
          .going.find(({ fallen }) => !fallen)?.overhead;

      return flying === undefined
        ? null
        : [flying.offset.map((value) => round(value)), round(flying.climb)];
    },
    // Its aircraft, from its stand, and where its stand is, at `at`.
    flown = (battle: string, at: number) => {
      const attacker = battles
        .at(at)
        .going.find(({ battle: id, fallen }) => id === battle && !fallen);

      return attacker === undefined
        ? null
        : [
            attacker.at.map((value) => round(value)),
            (attacker.overhead?.offset ?? [0, 0]).map((value) => round(value)),
            round(attacker.overhead?.climb ?? 0),
          ];
    };

  expect(
    'a bomber flies over and home: its bombs let go as it comes in, the first landing as it passes over, the blow; won, home once its flight is over; lost, as long as its bursts or its fall; twice as quick, half as long; its stand where it stood, its aircraft none from it at the start, over the square at the blow, held there lost',
    [
      bombs.shots.map(({ at, kind }) => [round(at), kind]),
      [paced.reach, paced.lunge, paced.flight],
      [
        battleLength(paced),
        battleLength(paced, false),
        quickerBattle(paced).flight,
      ],
      flown(won.id, 1000),
      flown(won.id, 1000 + FLY_OVER.over),
      flown(lost.id, 1000 + FLY_OVER.over + 200),
      flown(won.id, 1000 + FLY_OVER_LENGTH - 1)?.[1],
      // Twice as quick, over the square at its blow, half as soon.
      quickOverhead(),
    ],
    [
      [
        [round(over), 'bomb'],
        [round(over + FIRE_PACE.bomb.gap), 'bomb'],
        [round(over + 2 * FIRE_PACE.bomb.gap), 'bomb'],
      ],
      [FLY_OVER.over, 0, FLY_OVER_LENGTH],
      [
        FLY_OVER_LENGTH,
        round(Math.max(lastBurst, FLY_OVER.over + pace.fade)),
        FLY_OVER_LENGTH / 2,
      ],
      [[0, 0], [0, 0], 0],
      [[0, 0], [1, 0], 1],
      [[0, 0], [1, 0], 1],
      [0, 0],
      [[1, 0], 1],
    ]
  );
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL battles: ${
      failures.length
    } of ${checks} checks failed\n  ${failures.join('\n  ')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS battles (${checks} checks)\n`);
