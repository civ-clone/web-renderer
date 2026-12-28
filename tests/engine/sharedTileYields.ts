// What a city's tiles yield it (`squareYields`) under rules that don't send it themselves (Civ1's): nothing until the
//  game has a `CityTileYield` rule, so a Civ1 game's cities go as they always have; from when a plugin brings one (a
//  golden age's, say, or a belief's, mid-game), each city sends it, as Civ2's do, so the city screen and the map show
//  each tile's yields as the city gets them. Under rules that send their own (Civ2's), nothing is added. The first
//  flush after it comes sends each of the player's cities again, once, unless the player's first data had them with it.

import AdditionalDataRegistry from '@civ-clone/core-data-object/AdditionalDataRegistry';
import ActionsState from '@civ-clone/ui-worker-client/Client/ActionsState';
import City from '@civ-clone/core-city/City';
import CityTileYield from '@civ-clone/core-city/Rules/CityTileYield';
import { DataFilter } from '@civ-clone/ui-worker-client/Client/visibilityFilter';
import Player from '@civ-clone/core-player/Player';
import PlayerPatches from '@civ-clone/ui-worker-client/Client/PlayerPatches';
import { RuleRegistry } from '@civ-clone/core-rule/RuleRegistry';
import Yield from '@civ-clone/core-yield/Yield';
import { setWorkerRules } from '@civ-clone/ui-worker-client/workerRules';
import {
  sendsTileYields,
  shareTileYields,
} from '@civ-clone/ui-worker-client/AdditionalData/cityTileYields';
import { stubView } from './lib/view';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

  if (a !== e) {
    failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
  }
};

// The patches of a view of `owners`, one player's unless said, with how many times cities were all sent again, and whose.
const patchesFor = (owners: Player[] = [{} as Player]) => {
  const view = {
      ...stubView(() => owners[0]!),
      owners: () => owners,
      owns: (player: Player) => owners.includes(player),
    },
    patches = new PlayerPatches(
      { send: () => {} } as any,
      (() => (object: any) => object) as unknown as DataFilter,
      new ActionsState(),
      () => view
    ),
    sent = { cities: 0, whose: [] as number[] };

  patches.cities = (player?: Player): void => {
    sent.cities++;
    sent.whose.push(owners.indexOf(player!));
  };

  return { patches, sent };
};

const keysFor = (registry: AdditionalDataRegistry): string[] =>
  registry.getByType(City).map((data) => data.key());

// Civ1's: no `citySquareYields` of their own.
setWorkerRules({} as any);

// Before any rule: the game's own registries, which have none here. A player whose first data has gone.
const before = patchesFor(),
  // And a view of two (#1860), as an observer's can be.
  beforeOfTwo = patchesFor([{} as Player, {} as Player]);

beforeOfTwo.patches.citiesSent();
beforeOfTwo.patches.flush();

{
  const { patches, sent } = before;

  patches.citiesSent();
  patches.flush();

  expect(
    'with no rule, the cities are not sent again',
    [sent.cities, sendsTileYields()],
    [0, false]
  );
}

const rules = new RuleRegistry(),
  additionalData = new AdditionalDataRegistry();

expect(
  "with no rule, nothing's added to a city",
  [shareTileYields(rules, additionalData), keysFor(additionalData)],
  [false, []]
);

rules.register(new CityTileYield('plugin:golden-age'));

// Under rules that send their own (Civ2's), which have registered it.
setWorkerRules({ citySquareYields: true } as any);

expect(
  'under rules that send it themselves, nothing more is added',
  [
    shareTileYields(rules, additionalData),
    keysFor(additionalData),
    sendsTileYields(),
  ],
  [false, [], true]
);

setWorkerRules({} as any);

expect(
  'with a rule, each city sends what its tiles yield it',
  [
    sendsTileYields(),
    shareTileYields(rules, additionalData),
    keysFor(additionalData),
    sendsTileYields(),
  ],
  [false, true, ['squareYields'], true]
);
expect(
  'and only once',
  [shareTileYields(rules, additionalData), keysFor(additionalData)],
  [true, ['squareYields']]
);

// What it sends: each tile in the city's radius with what the city's rules make of it.
{
  class Food extends Yield {}

  const [provider] = additionalData.getByType(City),
    tile = { x: () => 3, y: () => 4 },
    asked: unknown[] = [],
    city = {
      tileYieldRules: () => rules.get(CityTileYield),
      tiles: () => ({ entries: () => [tile] }),
      tileYields: (given: unknown, rulesGiven: unknown[]) => {
        asked.push([given === tile, rulesGiven.length]);

        return [new Food(3)];
      },
    };

  expect("each tile's yields, as the city gets them", provider!.data(city), [
    { x: 3, y: 4, yields: [{ _: 'Food', value: 3 }] },
  ]);
  expect(
    "the city's rules are asked for once, and given for each tile",
    asked,
    [[true, 1]]
  );
}

{
  const { patches, sent } = before;

  patches.flush();
  patches.flush();

  expect(
    "once a rule comes, the player's cities go again, once",
    sent.cities,
    1
  );
}

{
  const { patches, sent } = beforeOfTwo;

  patches.flush();
  patches.flush();

  expect("and in a view of several, each one's, once", sent.whose, [0, 1]);
}

{
  const { patches, sent } = patchesFor();

  patches.flush();

  expect('not before the first data, which has them', sent.cities, 0);
}

{
  const { patches, sent } = patchesFor();

  patches.citiesSent();
  patches.flush();

  expect('not where the first data had them with it', sent.cities, 0);
}

if (failures.length > 0) {
  process.stderr.write(
    `FAIL sharedTileYields (${failures.length} of ${checks} checks)\n${failures
      .map((failure) => `  ${failure}`)
      .join('\n')}\n`
  );
  process.exit(1);
}

process.stdout.write(`PASS sharedTileYields (${checks} checks)\n`);
