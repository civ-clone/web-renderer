// What Civilization IV's set (#2604) brings into a game besides its own rules, as `civ3Set` checks of Civilization III's:
//  the packages of the advances it shares with the other games register their advance as they're loaded, so one it
//  doesn't use would put that game's advance among its own.

import { advanceTable } from '@civ-clone/civ4/science/advanceTable';
import Attack from '@civ-clone/base-unit-action-attack/Attack';
import { Attack as RulesAttack } from '@civ-clone/civ4/unit/Actions';
import { Aztec, Roman } from '@civ-clone/civ4/civilizations/Civilizations';
import { Forum, Marketplace } from '@civ-clone/civ4/buildings/Buildings';
import {
  JaguarWarrior,
  Praetorian,
  Swordman,
  Warrior,
} from '@civ-clone/civ4/unit/Units';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { civ4Rules } from '@civ-clone/ui-rules-civ4';
import { pluginSets } from '../../src/js/pluginSets';

const failures: string[] = [];
let checks = 0,
  finished = false;

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL civ4Set: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

const expect = (what: string, actual: unknown, expected: unknown): void => {
    const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

    checks++;

    if (a !== e) {
      failures.push(`${what}\n    expected: ${e}\n    actual:   ${a}`);
    }
  },
  set = pluginSets.sets.find(({ id }) => id === 'civ4'),
  prefix = '@civ-clone/base-science-advance-',
  known = advanceTable.map(({ advance: { name } }) =>
    name.replace(/Advance$/, '').toLowerCase()
  ),
  advances = (set?.plugins ?? [])
    .filter((name) => name.startsWith(prefix))
    .map((name) => name.slice(prefix.length));

expect('it has advances of the other games’', advances.length > 0, true);
expect(
  'and only those it has an entry for',
  advances.filter(
    (name) => !known.includes(name) && name !== 'future-technology'
  ),
  []
);
// Only `?civ4=1` lists it (`civ4Asked`), and Civilizations and Deals are the add-ons fitted to these rules yet.
expect('New Game doesn’t offer it unasked', set?.offered, false);
expect('it’s played on the 3D map unless another is chosen', set?.map, '3d');
expect(
  'Civilizations and Deals are the add-ons that can be ticked with it',
  pluginSets.addOns
    .filter(({ sets }) => sets.includes('civ4'))
    .map(({ id }) => id),
  ['civilizations', 'deals']
);
expect(
  'and Deals is, for a new game, as nobody could make peace without it',
  set?.defaultAddOns,
  ['deals']
);
// One copy of each engine package, or the rules of one are never asked for by the other.
expect(
  'its battles are fought by the attack its rules know',
  Attack === RulesAttack,
  true
);
expect(
  'its level is Noble, the fourth, until another is chosen',
  civ4Rules.difficultyLevel?.({ get: () => null } as never),
  3
);

{
  const by = (Civilization: new () => unknown) =>
      ({ civilization: () => new Civilization() } as never),
    may = (player: never, ...items: unknown[]): boolean[] =>
      items.map((item) => civ4Rules.buildableBy!(item as never, player));

  expect(
    'each civilization has its own units and buildings, in place of everybody’s, and nobody else’s',
    [
      may(
        by(Roman),
        Praetorian,
        Swordman,
        JaguarWarrior,
        Warrior,
        Forum,
        Marketplace
      ),
      may(
        by(Aztec),
        Praetorian,
        Swordman,
        JaguarWarrior,
        Warrior,
        Forum,
        Marketplace
      ),
    ],
    [
      [true, false, false, true, true, false],
      [false, false, true, true, false, true],
    ]
  );
}

{
  // Five people, two of them specialists, and a third specialist who's none of them.
  const city = {
      ruleRegistry: () => ({ process: () => [1] }),
      yields: () => [],
    },
    growth = { city: () => city, size: () => 5 };

  defaultGame.cityGrowth.getByCity = () => growth as never;
  expect(
    'whoever a city has besides its own people takes nobody from those content',
    civ4Rules.citizenMoods(
      growth as never,
      {
        getByCity: () => [{}, {}, {}],
      } as never
    ),
    [0, 3, 0]
  );
}

finished = true;

if (failures.length > 0) {
  process.stderr.write(
    `FAIL civ4Set (${failures.length} of ${checks})\n${failures.join('\n')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS civ4Set (${checks} checks)\n`);
