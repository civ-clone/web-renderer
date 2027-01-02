// What Civilization III's set (#2548) brings into a game besides its own rules. The packages of the
//  advances it shares with the other games register their advance as they're loaded, so one it doesn't use would put
//  that game's advance among Civilization III's: one nobody needs, at the price of one it has no entry for.

import { advanceTable } from '@civ-clone/civ3/science/advanceTable';
import Attack from '@civ-clone/base-unit-action-attack/Attack';
import { Attack as RulesAttack } from '@civ-clone/civ3/unit/Actions';
import City from '@civ-clone/core-city/City';
import { CityNewsCollector } from '@civ-clone/ui-worker-client/Client/cityNews';
import Notification from '@civ-clone/ui-protocol/Notification';
import { NotificationContext } from '@civ-clone/ui-worker-client/workerRules';
import { Peace } from '@civ-clone/civ3/diplomacy/Declarations';
import { Outpost } from '@civ-clone/civ3/structures/Structures';
import Player from '@civ-clone/core-player/Player';
import { Revolt } from '@civ-clone/base-territory/Revolt';
import { profiles } from '@civ-clone/civilizations-civ3/profiles';
import { civilizationTable } from '@civ-clone/civ3/civilization/civilizationTable';
import civ3Tileset from '@civ-clone/ui-tileset-civ3/civ3.json';
import { civ3Rules } from '@civ-clone/ui-rules-civ3';
import notifications from '@civ-clone/ui-rules-civ3/notifications';
import { pluginSets } from '../../src/js/pluginSets';
import { turnsAt } from '@civ-clone/ui-client/lib/cityTurns';

const failures: string[] = [];
let checks = 0,
  finished = false;

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL civ3Set: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const set = pluginSets.sets.find(({ id }) => id === 'civ3'),
  names = (classes: { name: string }[]): string[] =>
    classes.map(({ name }) => name.replace(/Advance$/, '').toLowerCase()),
  brings = (prefix: string, known: string[], others: string[] = []): void => {
    const packages = (set?.plugins ?? [])
      .filter((name) => name.startsWith(prefix))
      .map((name) => name.slice(prefix.length));

    checks++;

    if (packages.length === 0) {
      failures.push(`${prefix}*: none found in the set`);
    }

    packages
      .filter((name) => !known.includes(name) && !others.includes(name))
      .forEach((name) =>
        failures.push(`${prefix}${name} is in the set, and Civ3 has no such`)
      );
  };

brings(
  '@civ-clone/base-science-advance-',
  names(advanceTable.map(({ advance }) => advance)),
  ['future-technology']
);
// An advance takes from 4 to 50 turns, which the turns shown for it keep to.
(
  [
    [120, 0, 1, 50],
    [120, 0, 40, 4],
    [120, 0, 10, 12],
    [120, 0, 0, 0],
    [120, 120, 5, 4],
  ] as const
).forEach(([cost, progress, perTurn, expected]) => {
  const turns = turnsAt(
    {
      cost: { value: cost },
      progress: { value: progress },
      turnLimits: { least: 4, most: 50 },
    },
    perTurn
  );

  checks++;

  if (turns !== expected) {
    failures.push(
      `${progress} of ${cost} at ${perTurn} a turn: ${turns} turns, not ${expected}`
    );
  }
});

// Only `?civ3=1` lists it (`civ3Asked`). City states, Civilizations, Deals, Natural Wonders and Religion are the add-ons fitted to these rules yet, and Deals is
//  on unless it's unticked: it is where the treaties are made. Culture's own rules are theirs too, and can't be loaded beside them.
checks += 3;

if (set?.offered !== false) {
  failures.push('New Game offers the set to everybody');
}

const tickable = pluginSets.addOns
  .filter(({ sets }) => sets.includes('civ3'))
  .map(({ id }) => id);

if (
  tickable.join() !== 'city-states,civilizations,deals,natural-wonders,religion'
) {
  failures.push(`add-ons can be ticked with it: ${tickable.join(', ')}`);
}

if (set?.defaultAddOns.join() !== 'deals') {
  failures.push(`add-ons ticked to begin with: ${set?.defaultAddOns}`);
}

// Every civilization that can be played, the Civilizations add-on's too, has its cities drawn in its own culture group's pictures.
checks++;

const wrongStyle = [
  ...civilizationTable.map(
    ({ civilization, cultureGroup }) => [civilization, cultureGroup] as const
  ),
  ...profiles.map((profile) => [profile[0], profile[4]] as const),
].filter(
  ([{ name }, group]) =>
    (civ3Tileset.cities.styles.civilizations as { [name: string]: string })[
      name
    ] !== group
);

if (wrongStyle.length > 0) {
  failures.push(
    `drawn in another culture's city pictures: ${wrongStyle.map(
      ([{ name }]) => name
    )}`
  );
}

// A city of ours gone over to another culture is told once, as that, and one taken by force once, as a capture.
const told = async (cause: unknown): Promise<string[]> => {
  const [us, rival] = [{}, {}] as unknown as Player[],
    city = { player: () => rival } as unknown as City,
    keys: string[] = [],
    notify = (notification: Notification): void => {
      keys.push(notification.key());
    },
    cityNews = new CityNewsCollector(() => us, notify),
    [, captured] = notifications.find(([event]) => event === 'city:captured')!,
    notice = (
      captured as (...args: unknown[]) => Notification | Notification[] | null
    )(
      {
        cityNews,
        view: { owns: (player: Player) => player === us },
      } as unknown as NotificationContext,
      city,
      rival,
      us,
      cause
    );

  if (notice !== null) {
    [notice].flat().forEach(notify);
  }

  // As `city:lost` is heard, after the capture's own event and in the same call.
  cityNews.of(city).lost = { from: us, by: rival, destroyed: false };
  await Promise.resolve();

  return keys;
};

(async () => {
  for (const [cause, expected] of [
    [new Revolt(), 'Civ3.left-us'],
    [undefined, 'City.captured-from-us'],
  ] as const) {
    const keys = await told(cause);

    checks++;

    if (keys.join() !== expected) {
      failures.push(
        `a city lost is told as ${keys.join(', ')}, not ${expected}`
      );
    }
  }

  // A colony given up, by whose borders reached it, if anybody's: one we haven't met is not named.
  const us = {} as Player,
    met = {} as Player,
    [, givenUp] = notifications.find(([event]) => event === 'colony:given-up')!;

  [null, us, met, {} as Player].forEach((holder, i) => {
    const notice = (givenUp as (...args: unknown[]) => Notification | null)(
        {
          hasMet: (player: Player) => player === met,
          view: { owns: (player: Player) => player === us },
        },
        { player: () => us, tile: () => ({ x: () => 1, y: () => 1 }) },
        holder
      ),
      named = (notice?.data() as { player?: Player } | undefined)?.player,
      key = `${notice?.key()} ${named === undefined ? 'unnamed' : 'named'}`,
      expected = `Civ3.colony.${
        ['spent unnamed', 'ours named', 'theirs named', 'unmet unnamed'][i]
      }`;

    checks++;

    if (key !== expected) {
      failures.push(`a colony given up is told as ${key}, not ${expected}`);
    }
  });

  // One that got away is told of where it went, by what the rules say of it: the unit, who it fought, and the tile.
  const [, retreated] = notifications.find(
      ([event]) => event === 'unit:retreated'
    )!,
    went = { x: () => 3, y: () => 4 },
    rival = { player: () => met, sourceClass: () => ({ name: 'Cavalry' }) },
    awayFrom = (opponent: Player) =>
      (retreated as (...args: unknown[]) => Notification | null)(
        {
          hasSeen: (tile: unknown) => tile === went,
          cityNews: { toldGone: () => {} },
          view: { owns: (player: Player) => player === us },
        },
        rival,
        { player: () => opponent },
        went
      ),
    away = awayFrom(us);

  checks++;

  if (
    JSON.stringify([away?.key(), away?.data(), awayFrom({} as Player)]) !==
    JSON.stringify([
      'Civ3.retreated.theirs',
      { unit: { _: 'Cavalry' }, at: { x: 3, y: 4 } },
      null,
    ])
  ) {
    failures.push(
      'a rival’s unit that got away isn’t told of where it went, or two others’ battle is'
    );
  }

  // What Workers put up belongs to whoever put it up, on whosever land it stands, and is told of as theirs.
  const hear = (event: string, ...args: unknown[]): string => {
      const [, tell] = notifications.find(([name]) => name === event)!,
        notice = (tell as (...args: unknown[]) => Notification | null)(
          {
            hasMet: (player: Player) => player === met,
            hasSeen: () => true,
            cityNews: { toldGone: () => {} },
            view: { owns: (player: Player) => player === us },
          },
          ...args
        );

      return notice === null
        ? 'nothing'
        : [notice]
            .flat()
            .map((notice) =>
              [
                notice.key(),
                ...('player' in (notice.data() as object) ? ['named'] : []),
              ].join(' ')
            )
            .join(', ');
    },
    unmet = {} as Player,
    tile = { x: () => 5, y: () => 5 },
    outpostOf = (player: Player): Outpost =>
      Object.assign(Object.create(Outpost.prototype), {
        player: () => player,
        tile: () => tile,
        sourceClass: () => Outpost,
      }),
    unitOf = (player: Player, destroyed = false) => ({
      destroyed: () => destroyed,
      player: () => player,
      sourceClass: () => ({ name: 'Bomber' }),
    }),
    ransack = (player: Player, gold: number, shields: number) => [
      { player: () => player },
      unmet,
      { gold, shields },
    ],
    hits = (player: Player) => [
      { kind: 'improvement', improvement: outpostOf(player) },
    ];

  const between = (type: { prototype: object }, ...players: Player[]) =>
    Object.assign(Object.create(type.prototype), { players: () => players });

  (
    [
      ['city:zone-shot', [{}, unitOf(us)], 'Civ3.zone-shot.city'],
      // By whoever ran into it: whose it is finds out nothing.
      ['unit:found', [unitOf(met), unitOf(us)], 'Civ3.found named'],
      ['unit:found', [unitOf(unmet), unitOf(us)], 'Civ3.found.unmet'],
      ['unit:found', [unitOf(us), unitOf(met)], 'nothing'],
      ['city:zone-shot', [{}, unitOf(met)], 'nothing'],
      ['player:demobilised', [us], 'Civ3.demobilised'],
      ['player:demobilised', [met], 'nothing'],
      ['palace:moved', [us, {}, {}], 'Civ3.palace-moved'],
      ['palace:moved', [met, {}, {}], 'nothing'],
      ['player:resettled', [us], 'Civ3.resettled'],
      ['player:resettled', [met], 'nothing'],
      ['city:razed', [{}, us, met, 2], 'Civ3.razed.workers'],
      ['city:razed', [{}, us, met, 0], 'Civ3.razed'],
      // Told as destroyed by them, as it was taken.
      ['city:razed', [{}, met, us, 2], 'nothing'],
      ['city:deserted', [{}, us], 'Civ3.abandoned'],
      ['city:deserted', [{}, met], 'nothing'],
      ...(
        [
          [us, met, ['Workers'], [], 'Units.captured'],
          [us, met, ['Workers', 'Workers'], [], 'Units.captured.many'],
          [
            us,
            met,
            ['Workers', 'Workers'],
            ['Catapult'],
            'Units.captured.many, Units.overrun',
          ],
          [met, us, ['Workers'], [], 'Units.captured.theirs'],
          [met, us, ['Workers', 'Scout'], [], 'Units.captured.theirs.many'],
          [us, met, [], ['Catapult'], 'Units.overrun'],
          [us, met, [], ['Catapult', 'Cannon'], 'Units.overrun.many'],
          [met, us, [], ['Catapult'], 'Units.overrun.theirs'],
          [met, us, [], ['Catapult', 'Cannon'], 'Units.overrun.theirs.many'],
          [met, unmet, ['Workers'], [], 'nothing'],
        ] as [Player, Player, string[], string[], string][]
      ).map(([taker, from, captured, destroyed, key]): any => [
        'units:captured',
        [unitOf(taker), { from, captured, destroyed }],
        key,
      ]),
      ['player:told-to-leave', [us, met, false], 'Civ3.trespass.asked named'],
      // They are asked about an order as their turn starts.
      ['player:told-to-leave', [us, met, true], 'nothing'],
      ['player:told-to-leave', [met, us, false], 'nothing'],
      ['units:withdrawn', [met, us], 'Civ3.trespass.left named'],
      ['units:withdrawn', [us, met], 'Units.withdrawn named'],
      ['units:withdrawn', [met, unmet], 'nothing'],
      [
        'player:declaration-expired',
        [us, between(Peace, met, us), us],
        'Civ3.peace-ended.ours',
      ],
      [
        'player:declaration-expired',
        [us, between(Peace, met, us), met],
        'Civ3.peace-ended.theirs',
      ],
      [
        'player:declaration-expired',
        [met, between(Peace, met, us), us],
        'nothing',
      ],
      // Ended by a pact kept, which is told of for itself.
      [
        'player:declaration-expired',
        [us, between(Peace, met, us), null],
        'nothing',
      ],
      // Any other, as an add-on may have, is told as every game tells it.
      [
        'player:declaration-expired',
        [us, between(Object, met, us), met],
        'Player.declaration-expired named',
      ],
      ['structure:lost', [outpostOf(us), null], 'Civ3.structure.lost.unmet'],
      ['structure:lost', [outpostOf(us), met], 'Civ3.structure.lost named'],
      ['structure:lost', [outpostOf(us), unmet], 'Civ3.structure.lost.unmet'],
      ['structure:lost', [outpostOf(met), us], 'nothing'],
      ['structure:taken', [outpostOf(met), us], 'Civ3.structure.lost named'],
      ['structure:taken', [outpostOf(us), met], 'Civ3.structure.gained named'],
      ['structure:taken', [outpostOf(met), unmet], 'nothing'],
      ['unit:reconnoitred', [unitOf(us), tile, true], 'nothing'],
      ['unit:reconnoitred', [unitOf(us), tile, false], 'Civ3.scout.back'],
      ['unit:reconnoitred', [unitOf(us, true), tile, false], 'Civ3.scout.lost'],
      ['unit:reconnoitred', [unitOf(met, true), tile, false], 'nothing'],
      ['unit:disease', [unitOf(us), tile], 'Civ3.unit-disease'],
      ['city:ransacked', ransack(us, 12, 0), 'Civ3.ransacked.gold'],
      ['city:ransacked', ransack(us, 0, 12), 'Civ3.ransacked.shields'],
      ['city:ransacked', ransack(us, 0, 0), 'Civ3.ransacked'],
      ['city:ransacked', ransack(met, 12, 0), 'nothing'],
      ['unit:disease', [unitOf(met), tile], 'nothing'],
      ['player:came-to-aid', [us, met, unmet], 'Civ3.aid.ours'],
      ['player:came-to-aid', [met, us, met], 'Civ3.aid.for-us'],
      ['player:came-to-aid', [met, us, unmet], 'Civ3.aid.for-us.unmet'],
      ['player:came-to-aid', [unmet, met, us], 'Civ3.aid.against-us'],
      ['player:came-to-aid', [met, unmet, us], 'Civ3.aid.against-us.unmet'],
      ['player:came-to-aid', [met, met, met], 'Civ3.aid.theirs'],
      ['player:came-to-aid', [met, met, unmet], 'nothing'],
      ['player:came-to-aid', [unmet, met, met], 'nothing'],
      ['player:allied-against', [met, met, us], 'Civ3.alliance.against-us'],
      ['player:allied-against', [met, met, met], 'Civ3.alliance.theirs'],
      ['player:allied-against', [met, us, met], 'nothing'],
      ['player:allied-against', [met, unmet, us], 'nothing'],
      ['player:allied-against', [met, met, unmet], 'nothing'],
      ['player:embargoed', [met, met, us], 'Civ3.embargo.against-us'],
      ['player:embargoed', [met, met, met], 'Civ3.embargo.theirs'],
      [
        'united-nations:inconclusive',
        [
          [us, met],
          [us, met, null],
        ],
        'Civ3.vote.inconclusive.ours',
      ],
      [
        'united-nations:inconclusive',
        [
          [met, unmet],
          [met, met, unmet, null],
        ],
        'Civ3.vote.inconclusive.most named',
      ],
      [
        'united-nations:inconclusive',
        [
          [met, unmet],
          [met, unmet, null],
        ],
        'Civ3.vote.inconclusive',
      ],
      [
        'united-nations:inconclusive',
        [
          [met, unmet],
          [met, unmet, unmet, null],
        ],
        'Civ3.vote.inconclusive',
      ],
      [
        'unit:bombarded',
        [unitOf(met), tile, tile, hits(us)],
        'Civ3.bombarded.improvement',
      ],
      ['unit:bombarded', [unitOf(met), tile, tile, hits(unmet)], 'nothing'],
    ] as [string, unknown[], string][]
  ).forEach(([event, args, expected]) => {
    const heard = hear(event, ...args);

    checks++;

    if (heard !== expected) {
      failures.push(`${event} is told as ${heard}, not ${expected}`);
    }
  });

  // Who each notice names in which part, and whether it stops play: only a war that's ours does.
  const [one, two, three] = ['one', 'two', 'three'].map(
      (name) => ({ name } as unknown as Player)
    ),
    partsIn = (owner: Player, event: string, ...players: Player[]): string => {
      const [, tell] = notifications.find(([name]) => name === event)!,
        notice = (tell as (...args: unknown[]) => Notification)(
          { hasMet: () => true, view: { owns: (it: Player) => it === owner } },
          ...players
        );

      return [
        ...Object.entries(
          notice.data() as { [part: string]: { name: string } }
        ).map(([part, { name }]) => `${part} ${name}`),
        notice.bubble() ? 'quietly' : 'in a window',
      ].join(', ');
    },
    pact = 'protector one, victim two, attacker three',
    signed = 'one one, two two, enemy three';

  (
    [
      ['player:came-to-aid', one, `${pact}, in a window`],
      ['player:came-to-aid', two, `${pact}, quietly`],
      ['player:came-to-aid', three, `${pact}, in a window`],
      ['player:came-to-aid', us, `${pact}, quietly`],
      ['player:allied-against', three, `${signed}, in a window`],
      ['player:allied-against', us, `${signed}, quietly`],
      ['player:embargoed', three, `${signed}, quietly`],
      ['player:embargoed', us, `${signed}, quietly`],
    ] as [string, Player, string][]
  ).forEach(([event, owner, expected]) => {
    const heard = partsIn(owner, event, one, two, three);

    checks++;

    if (heard !== expected) {
      failures.push(`${event} is told of ${heard}, not ${expected}`);
    }
  });
  checks++;

  if (civ3Rules.cityBuildYields !== true) {
    failures.push(
      'a mobilized city’s figures stay as they were as its build changes'
    );
  }

  checks++;

  if (civ3Rules.cityStyle === undefined) {
    failures.push('a rival’s city is drawn without its era');
  }

  // One copy of each engine package, or the rules of one are never asked for by the other.
  checks++;

  if (Attack !== RulesAttack) {
    failures.push('its battles aren’t fought by the attack its rules know');
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL civ3Set (${failures.length} of ${checks})\n${failures.join('\n')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civ3Set (${checks} checks)\n`);
})();
