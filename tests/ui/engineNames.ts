// Every class a game can send the page by name has that name in the page's own words, in `en`, under the key and in
//  the namespace the interface looks it up by: those of Civilization, Civilization II (M2a E2, #1008) and Civilization III (#2548): units, advances,
//  improvements, Wonders, governments, civilizations and their leaders, difficulty levels, terrains, terrain features
//  (River among Civ2's) and tile improvements, and the units' actions. A name with no string is shown as its class name
//  ("AlpineTrooper"), which is what this stops. The page loads every package's text whatever the game, as here.
//
// The classes are taken from each rule set's own lists, by their class names, which are what the engine sends (a type
//  tag such as `FundamentalismAdvance` is a save's name for it, not the page's).

import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';

import * as Civ1Advances from '@civ-clone/civ1-science/Advances';
import * as Civ1Civilizations from '@civ-clone/civ1-civilization/Civilizations';
import * as Civ1Difficulties from '@civ-clone/civ1-difficulty/Difficulties';
import * as Civ1Governments from '@civ-clone/civ1-government/Governments';
import * as Civ1Improvements from '@civ-clone/civ1-city-improvement/CityImprovements';
import * as Civ1Leaders from '@civ-clone/civ1-civilization/Leaders';
import * as Civ1TerrainFeatures from '@civ-clone/civ1-world/TerrainFeatures';
import * as Civ1Terrains from '@civ-clone/civ1-world/Terrains';
import * as Civ1TileImprovements from '@civ-clone/civ1-world/TileImprovements';
import * as Civ1UnitActions from '@civ-clone/civ1-unit/Actions';
import * as Civ1Units from '@civ-clone/civ1-unit/Units';
import * as Civ1Wonders from '@civ-clone/civ1-wonder/Wonders';
import * as Civ2Advances from '@civ-clone/civ2-science/Advances';
import * as Civ2Civilizations from '@civ-clone/civ2-civilization/Civilizations';
import * as Civ2Difficulties from '@civ-clone/civ2-difficulty/Difficulties';
import * as Civ2Governments from '@civ-clone/civ2-government/Governments';
import * as Civ2Improvements from '@civ-clone/civ2-city-improvement/CityImprovements';
import * as Civ2Leaders from '@civ-clone/civ2-civilization/Leaders';
import * as Civ2TerrainFeatures from '@civ-clone/civ2-world/TerrainFeatures';
import * as Civ2Terrains from '@civ-clone/civ2-world/Terrains';
import * as Civ2TileImprovements from '@civ-clone/civ2-world/TileImprovements';
import * as Civ2UnitActions from '@civ-clone/civ2-unit/Actions';
import * as Civ2Units from '@civ-clone/civ2-unit/Units';
import * as Civ2Wonders from '@civ-clone/civ2-wonder/Wonders';
import * as Civ3Advances from '@civ-clone/civ3/science/Advances';
import * as Civ3Civilizations from '@civ-clone/civ3/civilization/Civilizations';
import * as Civ3Difficulties from '@civ-clone/civ3/difficulty/Difficulties';
import * as Civ3Governments from '@civ-clone/civ3/government/Governments';
import * as Civ3Improvements from '@civ-clone/civ3/city-improvement/CityImprovements';
import * as Civ3Leaders from '@civ-clone/civ3/civilization/Leaders';
import * as Civ3SpaceshipParts from '@civ-clone/civ3/spaceship/Parts';
import * as Civ3TerrainFeatures from '@civ-clone/civ3/world/TerrainFeatures';
import * as Civ3Terrains from '@civ-clone/civ3/world/Terrains';
import * as Civ3Camps from '@civ-clone/civ3/barbarians/BarbarianCamp';
import * as Civ3TileImprovements from '@civ-clone/civ3/world/TileImprovements';
import * as Civ3UnitImprovements from '@civ-clone/civ3/unit/UnitImprovements';
import * as Civ3UnitActions from '@civ-clone/civ3/unit/Actions';
import * as Civ3Units from '@civ-clone/civ3/unit/Units';
import * as Civ3Wonders from '@civ-clone/civ3/wonder/Wonders';
import * as Civ4Advances from '@civ-clone/civ4/science/Advances';
import * as Civ4Buildings from '@civ-clone/civ4/buildings/Buildings';
import * as Civ4Civilizations from '@civ-clone/civ4/civilizations/Civilizations';
import * as Civ4Difficulties from '@civ-clone/civ4/difficulty/Difficulties';
import * as Civ4GreatPeopleActions from '@civ-clone/civ4/great-people/Actions';
import * as Civ4Leaders from '@civ-clone/civ4/civilizations/Leaders';
import * as Civ4NationalWonders from '@civ-clone/civ4/buildings/NationalWonders';
import * as Civ4Promotions from '@civ-clone/civ4/promotions/Promotions';
import * as Civ4Resources from '@civ-clone/civ4/resources/Resources';
import * as Civ4TerrainFeatures from '@civ-clone/civ4/world/TerrainFeatures';
import * as Civ4Terrains from '@civ-clone/civ4/world/Terrains';
import * as Civ4TileImprovements from '@civ-clone/civ4/improvements/TileImprovements';
import * as Civ4UnitActions from '@civ-clone/civ4/unit/Actions';
import * as Civ4Units from '@civ-clone/civ4/unit/Units';
import * as Civ4UnitsBusy from '@civ-clone/civ4/unit/Busy';
import { TERMS as SCORE_TERMS } from '@civ-clone/civ4/score/lib/score';
import * as Civ4Wonders from '@civ-clone/civ4/buildings/Wonders';
import * as WorldCivilizations from '@civ-clone/civilizations/Civilizations';
import * as WorldLeaders from '@civ-clone/civilizations/Leaders';
import { smallWonderTable } from '@civ-clone/civ3/wonder/smallWonderTable';
import { catalogue } from '@civ-clone/civilizations/catalogue';

let finished = false;

process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL engineNames: stopped before every check ran\n');
    process.exitCode = 1;
  }
});

type Classes = { [name: string]: unknown };

// Everything the Civilizations add-on can bring, base-civilizations' roster and extra leaders among them, which its
//  own classes don't include (#2309).
const addOnCivilizations: Classes = Object.fromEntries(
    catalogue.map(([Civilization]) => [Civilization.name, Civilization])
  ),
  civ3SmallWonders: Classes = Object.fromEntries(
    smallWonderTable.map(({ building }) => [building.name, building])
  ),
  // The class each national Wonder is one of isn't one.
  civ4NationalWonders: Classes = Object.fromEntries(
    Object.entries(Civ4NationalWonders).filter(
      ([name]) => name !== 'NationalWonder'
    )
  ),
  // `Buildings` has the Wonders too, which are named apart.
  civ4Buildings: Classes = Object.fromEntries(
    Object.entries(Civ4Buildings).filter(
      ([name]) => name !== 'NationalWonder' && !(name in Civ4Wonders)
    )
  ),
  addOnLeaders: Classes = Object.fromEntries(
    catalogue.flatMap(([, leaders]) =>
      leaders.map((Leader) => [Leader.name, Leader])
    )
  );

// What the interface looks each kind of class up by: a key made from the class's name, in a namespace.
const kinds: [string, string, (name: string) => string[], Classes[]][] = [
  [
    'spaceship part',
    'spaceship',
    (name) => [`${name}.name`],
    [Civ3SpaceshipParts],
  ],
  [
    'unit',
    'unit',
    (name) => [`${name}.name`],
    [Civ1Units, Civ2Units, Civ3Units, Civ4Units],
  ],
  [
    'unit action',
    'unit',
    (name) => [`Action.${name}.name`],
    [
      Civ1UnitActions,
      Civ2UnitActions,
      Civ3UnitActions,
      Civ4UnitActions,
      Civ4GreatPeopleActions,
    ],
  ],
  [
    'advance',
    'science',
    (name) => [`${name}.name`],
    [Civ1Advances, Civ2Advances, Civ3Advances, Civ4Advances],
  ],
  [
    'improvement',
    'city',
    (name) => [`Improvement.${name}.name`],
    [Civ1Improvements, Civ2Improvements, Civ3Improvements, civ4Buildings],
  ],
  [
    'Wonder',
    'wonder',
    (name) => [`${name}.name`],
    [
      Civ1Wonders,
      Civ2Wonders,
      Civ3Wonders,
      civ3SmallWonders,
      Civ4Wonders,
      civ4NationalWonders,
    ],
  ],
  [
    'government',
    'government',
    (name) => [`${name}.name`],
    [Civ1Governments, Civ2Governments, Civ3Governments],
  ],
  [
    'civilization',
    'civilization',
    (name) => [`${name}.name`, `${name}.nation`, `${name}.plural`],
    [
      Civ1Civilizations,
      WorldCivilizations,
      addOnCivilizations,
      Civ2Civilizations,
      Civ3Civilizations,
      Civ4Civilizations,
    ],
  ],
  [
    'leader',
    'civilization',
    (name) => [`Leader.${name}.name`],
    [
      Civ1Leaders,
      WorldLeaders,
      addOnLeaders,
      Civ2Leaders,
      Civ3Leaders,
      Civ4Leaders,
    ],
  ],
  [
    'difficulty level',
    'difficulty',
    (name) => [`${name}.name`],
    [Civ1Difficulties, Civ2Difficulties, Civ3Difficulties, Civ4Difficulties],
  ],
  [
    'terrain',
    'world',
    (name) => [`${name}.name`],
    [Civ1Terrains, Civ2Terrains, Civ3Terrains, Civ4Terrains],
  ],
  [
    'what a unit is at',
    'unit',
    (name) => [`Busy.${name}.name`],
    [Civ4UnitsBusy],
  ],
  [
    'terrain feature',
    'world',
    (name) => [`Feature.${name}.name`],
    [
      Civ1TerrainFeatures,
      Civ2TerrainFeatures,
      Civ3TerrainFeatures,
      Civ4TerrainFeatures,
      Civ4Resources,
    ],
  ],
  [
    'tile improvement',
    'world',
    (name) => [`Improvement.${name}.name`],
    [
      Civ1TileImprovements,
      Civ2TileImprovements,
      Civ3TileImprovements,
      Civ4TileImprovements,
      Civ3Camps,
    ],
  ],
  [
    'unit improvement',
    'unit',
    (name) => [`Improvement.${name}.name`],
    [Civ3UnitImprovements, Civ4Promotions],
  ],
];

(async () => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  // Every package's text, as the page imports it (`buildTranslationList.js`), once i18next can take it.
  await import('../../src/js/translations');

  const failures: string[] = [];
  let checks = 0;

  kinds.forEach(([kind, ns, keys, lists]) => {
    const names = [
      ...new Set(
        lists.flatMap((classes) =>
          Object.values(classes)
            .filter(
              (value): value is { name: string } => typeof value === 'function'
            )
            .map(({ name }) => name)
        )
      ),
    ].sort();

    if (names.length === 0) {
      failures.push(`${kind}: no classes found`);
    }

    names.forEach((name) =>
      keys(name).forEach((key) => {
        checks++;

        if (!i18next.exists(key, { ns, lng: 'en' })) {
          failures.push(`${kind} ${name}: no ${ns}:${key} in en`);
        }
      })
    );
  });

  // Each part of Civilization III's and IV's scores has a name, and its own account of what it counts.
  (
    [
      ['civ3', ['land', 'citizens', 'future-technology', 'victory']],
      ['civ4', SCORE_TERMS],
    ] as [string, readonly string[]][]
  ).forEach(([set, terms]) =>
    terms.forEach((term) =>
      ['', `.detail_${set}`].forEach((ending) => {
        const key = `CivilizationScoreReport.term.${term}${ending}`;

        checks++;

        if (!i18next.exists(key, { ns: 'default', lng: 'en' })) {
          failures.push(`score's ${term}: no default:${key} in en`);
        }
      })
    )
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL engineNames (${
        failures.length
      } of ${checks} names)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS engineNames (${checks} names)\n`);
  process.exit(0);
})().catch((error) => {
  process.stderr.write(`FAIL engineNames: ${error?.stack ?? error}\n`);
  process.exit(1);
});
