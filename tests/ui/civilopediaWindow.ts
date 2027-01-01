// The Civilopedia window (#183) draws what the engine sends: an index by section, and an entry's page with its
//  requirements in words, each class a link. Following "Needs Gunpowder" from Musketmen shows Gunpowder, Back returns,
//  and an entry on a base class (`Naval`) or a condition reads as words. The build list's Can't build window words each
//  refusing rule from its requirement entry, says "not available" for a rule without one, and links each item. An
//  entry whose relation and range would misstate its rule has wording of its own, keyed by its id: the Hoover Dam's,
//  which rule a plant out only in its owner's cities on its continent (#965), in `en` and `en-GB`.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import { document } from './lib/dom';
import plainJson from './lib/plainJson';
import './lib/interfaces';
import './lib/artPacks';

import Civilopedia, {
  drawYieldIcons,
  entryHtml,
  indexHtml,
} from '@civ-clone/ui-reports/components/Civilopedia';
import {
  CivilopediaData,
  entryNamed,
  forgetCivilopedia,
  loadCivilopedia,
} from '@civ-clone/ui-client/lib/civilopedia';
import { currentInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import CivilopediaModel from '@civ-clone/ui-client/game/CivilopediaModel';
import { civilopedia, reports } from '@civ-clone/ui-client/lib/reports';
import Transport from '@civ-clone/ui-client/Transport';
import entryLink from '@civ-clone/ui-reports/components/lib/entryLink';
import { effectLine } from '@civ-clone/ui-reports/components/lib/effects';
import CityBuildUnavailableWindow, {
  openCityBuildUnavailable,
  reasons,
} from '@civ-clone/ui-reports/components/CityBuildUnavailableWindow';
import { CivilopediaEntry } from '@civ-clone/ui-protocol/civilopedia';
import { Condition } from '@civ-clone/core-requirement/Requirement';
import * as Civ1CityImprovementRequirements from '@civ-clone/civ1-city-improvement/Requirements';
import * as Civ1EnhancedRequirements from '@civ-clone/civ1-enhanced/Requirements';
import * as Civ1SpaceshipRequirements from '@civ-clone/civ1-spaceship/Requirements';
import * as Civ1UnitRequirements from '@civ-clone/civ1-unit/Requirements';
import * as Civ2CityImprovementRequirements from '@civ-clone/civ2-city-improvement/Requirements';
import * as Civ2WorldRequirements from '@civ-clone/civ2-world/Requirements';
import { conditionText } from '@civ-clone/ui-reports/components/lib/requirements';
import { HOOVER_DAM_PLANT_RULE_PREFIX } from '@civ-clone/civ1-wonder/RuleIds';
import { RequirementData } from '@civ-clone/ui-protocol/requirements';
import i18next from 'i18next';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import civilopediaKinds, {
  kindsInOrder,
} from '@civ-clone/ui-client/lib/civilopediaKinds';
import yieldKinds from '@civ-clone/ui-assets/lib/yieldKinds';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (plainJson(actual) !== plainJson(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${plainJson(actual)}`
    );
  }
};

// A suite that stops before its checks would otherwise pass in silence (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(
      `FAIL civilopedia-window: stopped after ${checks} checks\n`
    );
    process.exitCode = 1;
  }
});

const entry = (
    key: string,
    kind: CivilopediaEntry['kind'],
    values: Partial<CivilopediaEntry> = {}
  ): CivilopediaEntry => ({
    key,
    name: key,
    kind,
    requires: [],
    leadsTo: [],
    cost: null,
    stats: null,
    effects: [],
    ...values,
  }),
  requirement = (
    id: string,
    subject: string,
    relation: RequirementData['relation'],
    targets: RequirementData['targets'],
    values: Partial<RequirementData> = {}
  ): RequirementData => ({
    id,
    subject,
    relation,
    targets,
    mode: 'all',
    range: 'player',
    where: null,
    ...values,
  });

const requirements = [
    requirement('musketman/requires', 'Musketman', 'requires', [
      { class: 'Gunpowder' },
    ]),
    requirement('musketman/obsolete', 'Musketman', 'obsoletedBy', [
      { class: 'Conscription' },
    ]),
    requirement('musketman/replaced', 'Musketman', 'replacedBy', [
      { class: 'Rifleman' },
    ]),
    requirement('naval/coast', 'Naval', 'requires', [
      { condition: 'civ1-unit:coastal-city' },
    ]),
    requirement(
      'pyramids/obsolete',
      'Pyramids',
      'obsoletedBy',
      [{ class: 'Electricity' }],
      { range: 'world' }
    ),
    requirement('irrigation/available', 'Irrigation', 'requires', [], {
      range: 'tile',
      where: ['Desert', 'Grassland'],
    }),
    // As civ1-city-improvement and civ1-wonder send them (#965): one plant in a city rules the others out, and the
    //  Hoover Dam rules each out in its owner's cities on its continent, which its range, `player`, can't say.
    requirement(
      'civ1-city-improvement:city/build/excluded-by/PowerPlant',
      'PowerPlant',
      'excludedBy',
      [{ class: 'HydroPlant' }, { class: 'NuclearPlant' }],
      { mode: 'any', range: 'city' }
    ),
    ...['PowerPlant', 'HydroPlant', 'NuclearPlant'].map((plant) =>
      requirement(
        `${HOOVER_DAM_PLANT_RULE_PREFIX}/${plant}`,
        plant,
        'excludedBy',
        [{ class: 'HooverDam' }]
      )
    ),
    // A plugin's own `excludedBy` entry of range `player`, with no wording of its own, reads as the relation does.
    requirement('plugin:excluded', 'Factory', 'excludedBy', [
      { class: 'HooverDam' },
    ]),
  ],
  entries = [
    entry('Musketman', 'unit', {
      requires: [
        'musketman/requires',
        'musketman/obsolete',
        'musketman/replaced',
      ],
      cost: 30,
      stats: { attack: 2, defence: 3, movement: 1, visibility: 1 },
    }),
    entry('Trireme', 'unit', { requires: ['naval/coast'] }),
    // Civ2's, with numbers Civ1's units haven't.
    entry('Bomber', 'unit', {
      stats: {
        attack: 12,
        defence: 1,
        movement: 8,
        visibility: 2,
        hitPoints: 20,
        firepower: 2,
        fuel: 2,
      },
    }),
    entry('Gunpowder', 'advance', { leadsTo: ['musketman/requires'] }),
    entry('Conscription', 'advance', { leadsTo: ['musketman/obsolete'] }),
    entry('Electricity', 'advance', { leadsTo: ['pyramids/obsolete'] }),
    entry('Rifleman', 'unit', { leadsTo: ['musketman/replaced'] }),
    entry('Pyramids', 'wonder', { requires: ['pyramids/obsolete'] }),
    entry('Irrigation', 'tileImprovement', {
      requires: ['irrigation/available'],
    }),
    entry('Desert', 'terrain'),
    entry('Grassland', 'terrain'),
    entry('PowerPlant', 'improvement', {
      requires: [
        'civ1-city-improvement:city/build/excluded-by/PowerPlant',
        `${HOOVER_DAM_PLANT_RULE_PREFIX}/PowerPlant`,
      ],
    }),
    entry('HydroPlant', 'improvement', {
      requires: [`${HOOVER_DAM_PLANT_RULE_PREFIX}/HydroPlant`],
    }),
    entry('NuclearPlant', 'improvement', {
      requires: [`${HOOVER_DAM_PLANT_RULE_PREFIX}/NuclearPlant`],
    }),
    entry('Factory', 'improvement', { requires: ['plugin:excluded'] }),
    entry('HooverDam', 'wonder', {
      leadsTo: [
        `${HOOVER_DAM_PLANT_RULE_PREFIX}/PowerPlant`,
        `${HOOVER_DAM_PLANT_RULE_PREFIX}/HydroPlant`,
        `${HOOVER_DAM_PLANT_RULE_PREFIX}/NuclearPlant`,
      ],
    }),
  ],
  data: CivilopediaData = {
    entries: new Map(entries.map((entry) => [entry.key, entry])),
    requirements: new Map(
      requirements.map((requirement) => [requirement.id, requirement])
    ),
  };

// The page's text, without the markup.
const text = (html: string): string => {
    const element = document.createElement('div');

    element.innerHTML = html;

    return element.textContent ?? '';
  },
  links = (html: string): string[] =>
    Array.from(html.matchAll(/data-key="([^"]+)"/g), ([, key]) => key);

const wait = () => new Promise((resolve) => setTimeout(resolve, 0));

const run = async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');
  await import('../../translations/civ1-city-improvement/en');
  await import('../../translations/civ1-city-improvement/en-GB');
  await import('../../translations/civ1-unit/en');
  await import('../../translations/civ1-science/en');
  await import('../../translations/civ1-wonder/en');
  await import('../../translations/civ1-world/en');
  await import('../../translations/civ1-enhanced/en');

  // Civ2's numbers, which Civ1's units haven't: `entries`' Bomber and Musketman.
  expect(
    "a unit's page gives its hit points, firepower and fuel, where its rules have them",
    ['Bomber', 'Musketman'].map((name) => {
      const unit = entries.find((item) => item.name === name)!,
        page = text(
          entryHtml(unit, {
            entries: new Map([[unit.key, unit]]),
            requirements: new Map(),
          })
        );

      return [
        'Hit points: 20',
        'Firepower: 2',
        'Fuel: 2 turns',
        'Hit points',
        'Fuel',
      ].map((words) => page.includes(words));
    }),
    [
      [true, true, true, true, true],
      [false, false, false, false, false],
    ]
  );

  // Ages (#1076): an advance names its age, an age lists its advances, and the index has the ages in the order a
  //  civilization moves through them, the Industrial Age before the Electric, not by name.
  const ages: CivilopediaData = {
    entries: new Map(
      [
        entry('Railroad', 'advance', { age: 'Industrial' }),
        entry('Electricity', 'advance', { age: 'Electric' }),
        entry('Electric', 'age', { advances: ['Electricity'], order: 5 }),
        entry('Industrial', 'age', { advances: ['Railroad'], order: 4 }),
      ].map((item) => [item.key, item])
    ),
    requirements: new Map(),
  };

  expect(
    "an advance's page names its age, and an age's page its advances, each a link",
    [
      text(entryHtml(ages.entries.get('Railroad')!, ages)),
      links(entryHtml(ages.entries.get('Railroad')!, ages)),
      text(entryHtml(ages.entries.get('Industrial')!, ages)),
      links(entryHtml(ages.entries.get('Industrial')!, ages)),
    ],
    [
      'RailroadCivilization AdvanceAgeIndustrial Age',
      ['Industrial'],
      'Industrial AgeAgeAdvances of this ageRailroad',
      ['Railroad'],
    ]
  );
  expect(
    'the index lists the ages in order, after the advances',
    text(indexHtml(ages)),
    'Civilization AdvancesElectricityRailroadAgesIndustrial AgeElectric Age'
  );

  // A leader's page (#2361): who they lead, and where they stand in the words of each scale's ends.
  i18next.addResourceBundle(
    'en',
    'civilization',
    {
      'Leader.GenghisKhan.name': 'Genghis Khan',
      'Mongol.plural': "Mongols & 'Tatars'",
    },
    true,
    true
  );

  const genghis = entry('Leader-GenghisKhan', 'leader', {
      name: 'GenghisKhan',
      leader: {
        civilization: 'Mongol',
        places: {
          AggressionScale: 1,
          MilitarismScale: -0.4,
          DevelopmentScale: 0,
        },
      },
    }),
    withLeader = {
      ...data,
      entries: new Map([...data.entries, [genghis.key, genghis]]),
    };

  expect(
    "a leader's page: named, who they lead and their personality, at an end, part of the way and at neither",
    text(entryHtml(genghis, withLeader)),
    "Genghis KhanLeaderLeads the Mongols & 'Tatars'.Usual personality as a computer playerAggression: AggressiveMilitarism: somewhat CivilizedDevelopment: neither Perfectionist nor Expansionist"
  );
  expect(
    'a name with a mark in it is escaped once',
    entryHtml(genghis, withLeader).includes(
      'Leads the Mongols &amp; &#39;Tatars&#39;.'
    ) ||
      entryHtml(genghis, withLeader).includes(
        "Leads the Mongols &amp; 'Tatars'."
      ),
    true
  );
  expect(
    'the index lists leaders under their own heading, by name, before the concepts',
    [
      text(indexHtml(withLeader)).includes('LeadersGenghis Khan'),
      kindsInOrder().indexOf('leader') < kindsInOrder().indexOf('concept'),
    ],
    [true, true]
  );

  const musketman = entryHtml(data.entries.get('Musketman')!, data);

  expect(
    "Musketmen's page: numbers, cost, what they need and what replaces them",
    text(musketman),
    'MusketmanUnitAttack: 2 · Defense: 3 · Moves: 1 · Cost: 30RequirementsNeeds GunpowderObsolete with ConscriptionReplaced by Rifleman'
  );
  expect('each class a link to its entry', links(musketman), [
    'Gunpowder',
    'Conscription',
    'Rifleman',
  ]);
  expect(
    'what Gunpowder leads to',
    text(entryHtml(data.entries.get('Gunpowder')!, data)),
    'GunpowderCivilization AdvanceLeads toAllows Musketman'
  );
  expect(
    'a ship needs a coastal city, through an entry on Naval',
    text(entryHtml(data.entries.get('Trireme')!, data)),
    'TriremeUnitRequirementsNeeds a coastal city'
  );
  expect(
    'a world-wide entry says so',
    text(entryHtml(data.entries.get('Pyramids')!, data)).includes(
      'Obsolete with Electricity, once any civilization has it'
    ),
    true
  );
  expect(
    'a tile improvement says where it goes, and a terrain what goes on it',
    [
      text(entryHtml(data.entries.get('Irrigation')!, data)).includes(
        'Can be built on Desert and Grassland'
      ),
      text(entryHtml(data.entries.get('Desert')!, data)).includes(
        'Can be built hereIrrigation'
      ),
    ],
    [true, true]
  );

  // The Hoover Dam's plants, and what it rules out, in each language (#965).
  const hoover = () => ({
    plants: ['PowerPlant', 'HydroPlant', 'NuclearPlant'].map((plant) =>
      text(entryHtml(data.entries.get(plant)!, data))
    ),
    dam: text(entryHtml(data.entries.get('HooverDam')!, data)),
    reasons: reasons(
      {
        key: 'PowerPlant',
        name: 'PowerPlant',
        refusedBy: [`${HOOVER_DAM_PLANT_RULE_PREFIX}/PowerPlant`],
      },
      data
    ).map(text),
    plugin: text(entryHtml(data.entries.get('Factory')!, data)),
  });

  for (const language of ['en', 'en-GB']) {
    await i18next.changeLanguage(language);

    expect(
      `the Hoover Dam's plants and what it rules out, in ${language}`,
      hoover(),
      {
        plants: [
          'Power PlantCity ImprovementRequirementsCan’t be built alongside any of Hydro Plant, Nuclear PlantCan’t be built by the owner of Hoover Dam in a city on its continent',
          'Hydro PlantCity ImprovementRequirementsCan’t be built by the owner of Hoover Dam in a city on its continent',
          'Nuclear PlantCity ImprovementRequirementsCan’t be built by the owner of Hoover Dam in a city on its continent',
        ],
        dam: 'Hoover DamWonder of the WorldLeads toRules out Power Plant in its owner’s cities on its continentRules out Hydro Plant in its owner’s cities on its continentRules out Nuclear Plant in its owner’s cities on its continent',
        reasons: [
          'Can’t be built by the owner of Hoover Dam in a city on its continent',
        ],
        plugin:
          'FactoryCity ImprovementRequirementsCan’t be built alongside Hoover Dam',
      }
    );
  }

  await i18next.changeLanguage('en');

  // The window itself, with a transport that answers from the data above.
  const transport = {
      request: async (request: { channel(): string }) => {
        const channel = request.channel();

        if (channel === 'getCivilopedia') {
          return entries;
        }

        if (channel === 'getRequirements') {
          return requirements;
        }

        if (channel === 'cityBuildUnavailable') {
          return [
            {
              key: 'Musketman',
              name: 'Musketman',
              refusedBy: ['musketman/requires', 'civ1-unit:some-other-rule'],
            },
          ];
        }

        throw new Error(`unexpected request ${channel}`);
      },
    } as any,
    model = new CivilopediaModel(transport),
    window = new Civilopedia(model);

  await wait();

  const body = window.element(),
    click = (selector: string): void =>
      (body.querySelector(selector) as HTMLElement).click();

  expect(
    'the index lists each section that has entries',
    Array.from(
      body.querySelectorAll('.index-section h4'),
      (heading) => heading.textContent
    ),
    [
      'Civilization Advances',
      'City Improvements',
      'Wonders of the World',
      'Units',
      'Tile Improvements',
      'Terrain Types',
    ]
  );

  click('.index a[data-key="Musketman"]');

  expect('a link in the index shows its entry', model.shown(), 'Musketman');

  click('.entry a[data-key="Gunpowder"]');

  expect('a link on a page shows that entry', model.shown(), 'Gunpowder');

  click('.entry button.back');

  expect('Back returns to the entry before', model.shown(), 'Musketman');

  click('.entry button.back');

  expect('and then to the index', model.shown(), null);

  window.close();

  expect(
    'opening at an entry shows it',
    await (async () => {
      const read = new CivilopediaModel(transport, 'Pyramids'),
        opened = new Civilopedia(read);

      await wait();

      const shown = read.shown();

      opened.close();

      return shown;
    })(),
    'Pyramids'
  );

  expect(
    'the Can’t build window words a rule with an entry, and folds one without',
    reasons(
      {
        key: 'Musketman',
        name: 'Musketman',
        refusedBy: ['musketman/requires', 'one', 'two'],
      },
      data
    ).map(text),
    ['Needs Gunpowder']
  );
  expect(
    'and says only "not available" when no rule that refuses it has an entry',
    reasons(
      { key: 'Musketman', name: 'Musketman', refusedBy: ['one'] },
      data
    ).map(text),
    ['Not available in this city']
  );

  let listClosed = (): void => {};

  openCityBuildUnavailable(
    { close: () => {}, on: (_event, listener) => (listClosed = listener) },
    { id: 'city-build-1', city: {} } as any,
    transport
  );

  const shown = document.querySelector('dialog.city-build-unavailable');

  await wait();
  listClosed();
  expect(
    'what a city can’t build closes with the list it was opened from',
    [shown !== null, shown?.isConnected],
    [true, false]
  );

  const unavailable = new CityBuildUnavailableWindow(
    {
      id: 'city-build-1',
      city: {
        name: 'Rome',
        originalPlayer: { civilization: { _: 'Roman' } },
      },
    } as any,
    transport
  );

  await wait();

  expect(
    'and lists each item with its reasons, linked to the Civilopedia',
    [
      unavailable.element().querySelector('.item a')?.getAttribute('data-key'),
      Array.from(
        unavailable.element().querySelectorAll('.reasons li'),
        (reason) => reason.textContent
      ),
    ],
    ['Musketman', ['Needs Gunpowder']]
  );

  (unavailable.element().querySelector('.item a') as HTMLElement).click();

  await wait();

  const opened = Array.from(
    document.querySelectorAll('dialog.window.civilopedia')
  );

  expect(
    'following an item opens the Civilopedia at its entry',
    opened.length > 0 &&
      opened[opened.length - 1]
        .querySelector('.entry')
        ?.getAttribute('data-key'),
    'Musketman'
  );

  // Every condition the rule sets name is worded, Civ2's by the name it shares with Civ1 or its own (#1051), and
  //  Civ1's wording is as it was.
  const conditions = [
    Civ1CityImprovementRequirements,
    Civ1EnhancedRequirements,
    Civ1SpaceshipRequirements,
    Civ1UnitRequirements,
    Civ2CityImprovementRequirements,
    Civ2WorldRequirements,
  ]
    .flatMap((module) => Object.values(module))
    .filter((value): value is Condition => value instanceof Condition)
    .map((condition) => condition.id);

  expect(
    'the conditions are found',
    [
      'civ1-unit:coastal-city',
      'civ2-city-improvement:not-in-city',
      'civ2-world:no-fortress',
    ].every((id) => conditions.includes(id)),
    true
  );
  expect(
    'every condition is worded',
    conditions.filter((id) => conditionText(id) === id),
    []
  );
  expect(
    'Civ2 shares Civ1’s wording',
    [
      conditionText('civ1-city-improvement:not-in-city'),
      conditionText('civ2-city-improvement:not-in-city'),
    ],
    [
      'a city that hasn’t built one already',
      'a city that hasn’t built one already',
    ]
  );
  expect(
    'Civ2’s own',
    conditionText('civ2-world:no-river'),
    'a tile without a River'
  );
  expect(
    'and an unknown one is its id',
    conditionText('civ3-unit:somewhere'),
    'civ3-unit:somewhere'
  );

  // What an entry does (#1196), said by each effect's type, a plugin's unknown type, and a context with no wording, left
  //  out.
  const gold = { class: 'CityImprovementMaintenanceGold', name: 'Gold' },
    effects = entry('Temple', 'improvement', {
      effects: [
        { type: 'upkeep', yield: gold, value: 1 },
        { type: 'content', value: 1 },
        {
          type: 'content',
          value: 1,
          with: [{ class: 'Mysticism', name: 'Mysticism' }],
          step: 'more',
        },
        { type: 'plugin_unknown', value: 3 },
        // No wording for a negative "more", so it's left out, never said as a positive one.
        { type: 'content', value: -1, step: 'more' },
        { type: 'upkeep', yield: gold, value: 0 },
        {
          type: 'yield_percent',
          yield: { class: 'Corruption', name: 'Corruption' },
          value: -0.5,
          of: 'total',
        },
      ],
    });

  expect(
    'an entry says what it does, its upkeep last',
    text(entryHtml(effects, data))
      .split('What it does')[1]
      ?.split('Requirements')[0],
    'Makes 1 unhappy citizen content' +
      'Makes 1 more unhappy citizen content, with Mysticism' +
      '−50% Corruption' +
      'Upkeep: 1 gold a turn' +
      'No upkeep'
  );

  // Each yield an entry names has its group's icon before it (#1936): a city improvement's upkeep in gold, Gold's; a
  //  plugin's yield with no picture, its initial; and one its own text marks. What isn't a yield has none.
  i18next.addResourceBundle(
    'en',
    'default',
    {
      'Civilopedia.text.FixtureShrine':
        'Gives <span class="civilopedia-yield" data-yield-icon="FixtureFaith">faith</span>.',
    },
    true,
    true
  );

  // A plugin's yield, registered with no picture (#1820).
  yieldKinds.register('FixtureFaith', { order: 90, row: false });

  const iconned = document.createElement('div');

  iconned.innerHTML = entryHtml(
    entry('FixtureShrine', 'improvement', {
      effects: [
        { type: 'upkeep', yield: { ...gold, yield: 'Gold' }, value: 1 },
        {
          type: 'yield_percent',
          yield: {
            class: 'FixtureFaith',
            name: 'Faith',
            yield: 'FixtureFaith',
          },
          value: 0.5,
          of: 'total',
        },
        {
          type: 'content',
          value: 1,
          with: [{ class: 'Mysticism', name: 'Mysticism' }],
          step: 'more',
        },
        // A unit's yield, a yield to the engine but none a city has: no icon.
        {
          type: 'yield_percent',
          yield: { class: 'Attack', name: 'Attack', yield: 'Attack' },
          value: 0.5,
          of: 'total',
        },
      ],
    }),
    data
  );
  drawYieldIcons(iconned);

  const named = Array.from(
    iconned.querySelectorAll<HTMLElement>('.civilopedia-yield')
  );

  expect(
    'each yield an entry names has its group’s icon before it, a plugin’s with no picture its initial',
    named.map((yieldNamed) => [
      yieldNamed.dataset.yieldIcon,
      yieldNamed.firstElementChild?.classList.contains('yield-icon'),
      yieldNamed.firstElementChild?.classList.contains('yield-initial'),
      yieldNamed.textContent,
    ]),
    [
      ['FixtureFaith', true, true, 'Ffaith'],
      ['FixtureFaith', true, true, 'FFaith'],
      ['Attack', null, null, 'Attack'],
      ['Gold', true, false, 'gold'],
    ]
  );
  expect(
    'nothing that isn’t a yield a city has is given an icon: an advance, a unit’s Attack',
    [
      iconned.querySelectorAll('.yield-icon').length,
      iconned.querySelector('[data-yield-icon="Attack"] .yield-icon'),
    ],
    [3, null]
  );

  // A name that opens its entry (#1232): a button, without asking for the Civilopedia (a city screen mustn't have the
  //  worker build it); once it's loaded, a button only where there's an entry among the kinds asked for (found by class
  //  name), and the name alone where there's none; and a button clicked that finds none becomes the name alone.
  {
    const asked: string[] = [],
      linkTransport = {
        request: async (request: { channel(): string }) => {
          asked.push(request.channel());

          return request.channel() === 'getCivilopedia'
            ? entries
            : requirements;
        },
      } as any,
      tags = (holder: HTMLElement): string[] =>
        Array.from(holder.children).map((child) => child.tagName),
      before = document.createElement('div');

    before.append(
      entryLink(linkTransport, 'Shrine', ['improvement'], 'Shrine')
    );
    await wait();

    const unasked = [...asked];

    (before.firstElementChild as HTMLElement).click();
    await wait();
    await wait();

    const clicked = tags(before),
      after = document.createElement('div');

    after.append(
      entryLink(linkTransport, 'Musketman', ['unit'], 'Musketman'),
      entryLink(linkTransport, 'Shrine', ['improvement'], 'Shrine')
    );

    // Closing the entry it opened puts focus back on it (#1232).
    const link = after.firstElementChild as HTMLButtonElement;
    let refocused = false;

    // linkedom keeps no focus: what's asked is that it's given back.
    link.focus = () => {
      refocused = true;
    };

    // In the window it's drawn in: the city screen.
    const screen = document.createElement('dialog');

    screen.className = 'window';
    screen.append(after);
    document.body.append(screen);
    link.click();
    await wait();
    await wait();

    const openedWindow = civilopedia.open(linkTransport),
      openedKey = document.querySelector(
        'dialog.civilopedia .entry-name'
      )?.textContent;

    openedWindow.close();
    await wait();

    const refocusedAlone = refocused;

    // Not where a window has opened over its own since (a production choice).
    refocused = false;
    link.click();
    await wait();
    await wait();

    const over = document.createElement('dialog');

    over.className = 'window';
    document.body.append(over);
    civilopedia.open(linkTransport).close();
    await wait();
    over.remove();

    screen.remove();

    expect(
      'a name links to its entry where there is one, and is plain text where there isn’t, without asking for it to draw',
      [unasked, clicked, tags(after), openedKey, refocusedAlone, refocused],
      [[], ['SPAN'], ['BUTTON', 'SPAN'], 'Musketman', true, false]
    );
  }

  // Entries that never come; one asked for that there isn't; and where the page is read from: its top for another entry,
  //  and where it was for more of the same one (#1310).
  {
    const answers = (inForce: unknown) =>
        ({
          request: async (request: { channel(): string }) =>
            request.channel() === 'getCivilopedia'
              ? [...entries, effects]
              : request.channel() === 'getRequirements'
              ? requirements
              : inForce,
        } as any),
      failing = new Civilopedia(
        new CivilopediaModel({
          request: () => Promise.reject(new Error('refused')),
        } as any)
      ),
      unknownModel = new CivilopediaModel(answers(null), 'NoSuchEntry'),
      unknown = new Civilopedia(unknownModel),
      model = new CivilopediaModel(answers([]), 'Temple'),
      shown = new Civilopedia(model),
      page = (): HTMLElement => shown.element().querySelector('.entry')!;

    await wait();
    await wait();

    page().scrollTop = 40;
    model.toggleEveryCase();

    const afterMore = page().scrollTop,
      narrow = shown.element().classList.contains('showing-entry');

    model.show('Musketman');

    const afterAnother = page().scrollTop;

    model.back();
    model.back();

    expect(
      'it says its entries never came, shows the index for one there isn’t, and keeps its place but for another entry',
      [
        failing
          .element()
          .textContent?.includes(i18next.t('Civilopedia.failed') as string),
        unknownModel.shown(),
        unknown.element().querySelector('.entry .choose') !== null,
        afterMore,
        afterAnother,
        narrow,
        shown.element().classList.contains('showing-entry'),
      ],
      [true, null, true, 40, 0, true, false]
    );

    [failing, unknown, shown].forEach((window) => window.close());
  }

  // An interface draws it its own way (#2237), used again while it's open, and told only of what changed.
  {
    const answers = {
        request: async (request: { channel(): string }) =>
          request.channel() === 'getCivilopedia'
            ? entries
            : request.channel() === 'getRequirements'
            ? requirements
            : null,
      } as any,
      drawn: string[] = [],
      windows = (): number =>
        document.querySelectorAll('dialog.civilopedia').length,
      before = windows();
    let closed: (() => void)[] = [];

    const slot = currentInterface().slots.reports!,
      usual = reports.current();

    reports.provide(slot, {
      ...usual,
      civilopedia: (model) => {
        drawn.push(`opened ${model.status()}`);
        model.onChange((what) =>
          drawn.push(`${what} ${model.page()?.entry.key ?? 'index'}`)
        );

        return {
          close: () => closed.splice(0).forEach((listener) => listener()),
          focus: () => drawn.push('focus'),
          on: (_event: 'close', listener: () => void) => closed.push(listener),
        };
      },
    });

    const first = civilopedia.open(answers, 'Musketman');

    await wait();
    await wait();

    const again = civilopedia.open(answers, 'Gunpowder');

    await wait();
    civilopedia.open(answers, 'NoSuchEntry');
    first.close();

    const next = civilopedia.open(answers);

    await wait();
    next.close();
    reports.provide(slot, usual);

    expect(
      'an interface can draw it without the window: one at a time, at the entry asked for',
      [drawn, again === first, next === first, windows() - before],
      [
        [
          'opened loading',
          'loaded Musketman',
          'effects Musketman',
          'entry Gunpowder',
          'focus',
          'effects Gunpowder',
          'focus',
          'opened loading',
          'loaded index',
        ],
        true,
        false,
        0,
      ]
    );
  }

  // In a game, an entry says only what applies to the player now (#1310), asked each time it's shown, with a button for
  //  every case; with no answer (no one playing, or a transport that doesn't know the request) it says every case.
  const asked: string[] = [],
    inForceTransport = {
      request: async (request: { channel(): string; args(): unknown[] }) => {
        const channel = request.channel();

        if (channel === 'getCivilopedia') {
          return [...entries, effects];
        }

        if (channel === 'getRequirements') {
          return requirements;
        }

        if (channel === 'getCivilopediaInForce') {
          asked.push(request.args()[0] as string);

          return request.args()[0] === 'Temple'
            ? {
                effects: [{ type: 'upkeep', yield: gold, value: 1 }],
                leadsTo: [],
              }
            : request.args()[0] === 'Gunpowder'
            ? { effects: [], leadsTo: [] }
            : request.args()[0] === 'Rifleman'
            ? // As a host of an older version answers.
              [{ type: 'upkeep', yield: gold, value: 1 }]
            : null;
        }

        throw new Error(`unexpected request ${channel}`);
      },
    } as any,
    said = (shown: Civilopedia): string =>
      text(
        shown
          .element()
          .querySelector('.entry')!
          .innerHTML.replace(
            /<button class="btn-quiet every-case">.*?<\/button>/,
            ''
          )
      )
        .split('What it does')[1]
        ?.split('Requirements')[0] ?? '',
    inGameModel = new CivilopediaModel(inForceTransport, 'Temple'),
    inGame = new Civilopedia(inGameModel);

  await wait();
  await wait();

  expect(
    'in a game, an entry says what applies now, with a button for every case',
    [
      said(inGame),
      inGame.element().querySelector('.entry button.every-case')?.textContent,
    ],
    ['Upkeep: 1 gold a turn', 'Show every case']
  );

  (
    inGame.element().querySelector('.entry button.every-case') as HTMLElement
  ).click();

  expect(
    'and every case when asked, with a button back',
    [
      said(inGame).startsWith('Makes 1 unhappy citizen content'),
      inGame.element().querySelector('.entry button.every-case')?.textContent,
    ],
    [true, 'Show what applies to you']
  );

  inGameModel.show('Musketman');

  await wait();

  expect(
    'an entry with no answer has no button',
    inGame.element().querySelector('.entry button.every-case'),
    null
  );

  // What an advance leads to is without other civilizations' own units (#2613), as the worker answers.
  const leadsToMusketman = (): boolean =>
    inGame
      .element()
      .querySelector('.entry')!
      .innerHTML.includes('data-key="Musketman"');

  inGameModel.show('Gunpowder');

  const atFirst = leadsToMusketman();

  await wait();

  expect(
    'an entry leads to only what the player could have, once that’s answered',
    [atFirst, leadsToMusketman()],
    [true, false]
  );

  inGameModel.show('Rifleman');

  const fromTheStart = said(inGame);

  await wait();

  expect(
    'an older host’s answer changes nothing',
    [
      said(inGame) === fromTheStart,
      inGame.element().querySelector('.entry button.every-case'),
    ],
    [true, null]
  );

  inGame.close();
  new Civilopedia(new CivilopediaModel(inForceTransport, 'Temple')).close();

  await wait();

  expect('and what applies is asked each time an entry is shown', asked, [
    'Temple',
    'Musketman',
    'Gunpowder',
    'Rifleman',
    'Temple',
  ]);

  // A Wonder’s effects say where they act (#1196): in all its owner’s cities, on its continent, or (no scope) its
  //  own city, said for the types that act on a city (#1318).
  const research = { class: 'Research', name: 'Research' },
    wonder = entry('IsaacNewtonsCollege', 'wonder', {
      effects: [
        {
          type: 'yield_percent',
          yield: research,
          value: 1 / 3,
          of: 'base',
          per: [
            { class: 'Library', name: 'Library' },
            { class: 'University', name: 'University' },
          ],
          scope: 'player',
        },
        { type: 'content', value: 2, scope: 'continent' },
        { type: 'content', amount: 'all' },
        {
          type: 'unit_movement',
          unit: { class: 'Naval', name: 'Naval' },
          value: 1,
          scope: 'player',
        },
        {
          type: 'content',
          value: 2,
          step: 'more',
          inCitiesWith: [{ class: 'Temple', name: 'Temple' }],
          with: [{ class: 'Mysticism', name: 'Mysticism' }],
          scope: 'player',
        },
      ],
    });

  expect(
    'a Wonder says where its effects act',
    text(entryHtml(wonder, data))
      .split('What it does')[1]
      ?.split('Requirements')[0],
    '+33% of the city’s base Science, for each Library and University, in all your cities' +
      'Makes 2 unhappy citizens content, in your cities on the same continent' +
      'Makes every unhappy citizen content, in its city' +
      '+1 move for your ships' +
      'Makes 2 more unhappy citizens content, in all your cities with a Temple, with Mysticism'
  );

  // A promotion's page (a plugin's `promotion` kind, as ui-promotions gives Veteran and the rest) says what
  //  core-unit-promotion's effects do (#2057): a share of the unit's own attack or defence, always or when its clauses
  //  say, and moves that are the unit's own, not "for your" units, as a Wonder's are.
  const attack = { class: 'Attack', name: 'Attack', yield: 'Attack' },
    defence = { class: 'Defence', name: 'Defence', yield: 'Defence' },
    promotion = entry('CombatIPromotion', 'promotion', {
      effects: [
        { type: 'promotion_yield', yield: attack, value: 0.5, of: 'base' },
        {
          type: 'promotion_strength',
          yield: defence,
          value: 0.2,
          of: 'base',
          on: [
            { class: 'Hills', name: 'Hills' },
            { class: 'Forest', name: 'Forest' },
          ],
        },
        {
          type: 'promotion_strength',
          yield: attack,
          value: 0.2,
          of: 'base',
          attackingCity: true,
        },
        {
          type: 'promotion_strength',
          yield: defence,
          value: 0.5,
          of: 'base',
          against: [{ class: 'Naval', name: 'Naval' }],
        },
        {
          type: 'promotion_strength',
          yield: attack,
          value: 0.2,
          of: 'base',
          attackingOnto: [
            { class: 'Grassland', name: 'Grassland' },
            { class: 'Plains', name: 'Plains' },
          ],
        },
        {
          type: 'promotion_strength',
          yield: defence,
          value: 0.25,
          of: 'base',
          inCity: true,
        },
        {
          type: 'promotion_strength',
          yield: defence,
          value: -0.1,
          of: 'base',
          inCity: false,
        },
        { type: 'unit_movement', value: 1 },
        { type: 'unit_movement', value: 2 },
        { type: 'promotion_heal', value: 1 },
        { type: 'promotion_heal', value: 2 },
      ],
    });

  expect(
    'a promotion says what it does for the unit',
    text(entryHtml(promotion, data))
      .split('What it does')[1]
      ?.split('Requirements')[0],
    '+50% Attack' +
      '+20% Defence, on Hills or Forest' +
      '+20% Attack, against a city' +
      '+50% Defence, against ships' +
      '+20% Attack, onto Grassland or Plains' +
      '+25% Defence, in a city' +
      '−10% Defence' +
      '+1 move' +
      '+2 moves' +
      'This unit, and your units on its tile, heal 1 more step a turn' +
      'This unit, and your units on its tile, heal 2 more steps a turn'
  );

  // A kind's own wording that says its scope (`Civilopedia.effect.<kind>.<type>_scope_player`) doesn't have it said
  //  again; and the kind's own wording without it, taken before a plain one that says it, has it said after (#2064).
  {
    i18next.addResourceBundle(
      'en',
      'default',
      {
        'Civilopedia.effect.fixtureKind.fixture_scoped_scope_player':
          'Fixture, for every one of yours',
        'Civilopedia.effect.fixture_scoped': 'Plain fixture',
        'Civilopedia.effect.fixtureOther.fixture_said': 'Other fixture',
        'Civilopedia.effect.fixture_said_scope_player':
          'Plain fixture, for every one of yours',
        'Civilopedia.effect.fixture_dropped': 'Fixture of {{yield}}',
      },
      true,
      true
    );

    const warn = console.warn,
      warned: unknown[] = [],
      none = new Map<string, CivilopediaEntry>(),
      gold = { class: 'Gold', name: 'Gold' },
      dropping = {
        type: 'fixture_dropped',
        yield: gold,
        unsaid: gold,
        subject: gold,
        value: 1,
      };

    console.warn = (...args: unknown[]) => void warned.push(args[0]);

    try {
      expect(
        "a kind's wording says its scope once; a kind's wording without it has it said",
        [
          effectLine(
            { type: 'fixture_scoped', scope: 'player' },
            none,
            'fixtureKind'
          ),
          effectLine(
            { type: 'fixture_said', scope: 'player' },
            none,
            'fixtureOther'
          ),
        ],
        ['Fixture, for every one of yours', 'Other fixture, in all your cities']
      );

      // A field neither the wording nor a clause says (`unsaid`, not `subject` or `value`, which needn't be), once.
      effectLine(dropping, none);
      effectLine(dropping, none);
      // Another effect said with the same wording, with a field of its own: that field is warned of too.
      effectLine({ ...dropping, other: gold }, none);

      expect(
        'a field the wording leaves out is warned of, once for each field',
        warned,
        [
          "Civilopedia: the wording 'Civilopedia.effect.fixture_dropped' doesn't say 'unsaid', which no clause says either.",
          "Civilopedia: the wording 'Civilopedia.effect.fixture_dropped' doesn't say 'other', which no clause says either.",
        ]
      );
    } finally {
      console.warn = warn;
    }
  }

  // A tile improvement says what it does on the squares it's on (#1272), its yields first: each square with an entry
  //  links to it, and a class with none is said as squares ("any land square", where the class says "land units").
  const desert = { class: 'Desert', name: 'Desert', entry: true },
    grassland = { class: 'Grassland', name: 'Grassland', entry: true },
    road = entry('Road', 'tileImprovement', {
      effects: [
        { type: 'route_squares', value: 3 },
        {
          type: 'improvement_turns',
          value: 2,
          unit: { class: 'Settlers', name: 'Settlers' },
          squares: [desert, grassland],
        },
        {
          type: 'improvement_yield',
          yield: { class: 'Trade', name: 'Trade', entry: false },
          value: 1,
          squares: [desert, grassland],
        },
        {
          type: 'improvement_yield_percent',
          yield: { class: 'Food', name: 'Food', entry: false },
          value: 0.5,
          squares: [{ class: 'Land', name: 'Land', entry: false }],
        },
      ],
    }),
    roadHtml = entryHtml(road, data);

  expect(
    'a tile improvement says what it does on its squares, its yields first',
    text(roadHtml).split('What it does')[1]?.split('Requirements')[0],
    '+1 Trade on Desert and Grassland' +
      '+50% Food on any land tile, rounded down' +
      'Land units move 3 tiles along it for each move' +
      '2 turns of Settlers work on Desert and Grassland'
  );
  expect(
    'and its tiles link to their entries',
    roadHtml.includes('data-key="Desert"'),
    true
  );

  // A terrain says what it gives first, then what it costs, then what work makes of it and takes there (#1312), in the
  //  same order whichever game's rules it comes from, each of which has them in an order of its own.
  {
    const named = (name: string) => ({ class: name, name, entry: false }),
      trade = named('Trade'),
      bonus = (improvement: string, yielded = 'Production') => ({
        type: 'improvement_yield',
        yield: named(yielded),
        value: 1,
        improvement: named(improvement),
      }),
      turns = (improvement: string, value: number) => ({
        type: 'improvement_turns',
        improvement: named(improvement),
        value,
        unit: named('Settlers'),
      }),
      irrigated = {
        type: 'converts_to',
        improvement: named('Irrigation'),
        terrain: grassland,
      },
      transformed = {
        type: 'converts_to',
        improvement: named('TransformTerrain'),
        terrain: named('Plains'),
      },
      gives = { type: 'terrain_yield', yield: trade, value: 1 },
      costs = { type: 'movement_cost', value: 2 },
      defends = { type: 'defence_bonus', value: 1.5 },
      page = (effects: CivilopediaEntry['effects']): string | undefined =>
        text(entryHtml(entry('Jungle', 'terrain', { effects }), data))
          .split('What it does')[1]
          ?.split('Requirements')[0],
      whole =
        'Each tile gives 1 Trade' +
        '+1 Food with Irrigation' +
        '+1 Production with Mine' +
        '+1 Trade with Road' +
        'Costs 2 moves to enter' +
        'Units defending here: defense ×1.5' +
        'Irrigation turns it into Grassland' +
        'Transforming the terrain turns it into Plains' +
        'Clearing the jungle by irrigation here: 15 turns of Settlers work' +
        'Road here: 4 turns of Settlers work';

    expect(
      'a terrain says its yields first, then its costs, then the work done there, the same for both games',
      [
        page([
          irrigated,
          costs,
          defends,
          turns('ClearJungle', 15),
          turns('Road', 4),
          bonus('Irrigation', 'Food'),
          bonus('Mine'),
          bonus('Road', 'Trade'),
          gives,
          transformed,
        ]),
        page([
          bonus('Road', 'Trade'),
          bonus('Irrigation', 'Food'),
          bonus('Mine'),
          gives,
          costs,
          turns('Road', 4),
          turns('ClearJungle', 15),
          defends,
          irrigated,
          transformed,
        ]),
      ],
      [whole, whole]
    );
    expect(
      'and water says it costs ships to enter',
      page([{ type: 'movement_cost', value: 1, domain: 'water' }]),
      'Costs ships 1 move to enter'
    );
  }

  // Pollution says what it takes from its square, what causes it and what cleans it up (#621), and a line that needs an
  //  advance says so, each in its own wording.
  const settlers = { class: 'Settlers', name: 'Settlers' },
    pollution = entry('Pollution', 'tileImprovement', {
      effects: [
        { type: 'caused_by', source: 'production' },
        {
          type: 'caused_by',
          source: 'population',
          with: [
            { class: 'Industrialization', name: 'Industrialization' },
            { class: 'Automobile', name: 'Automobile' },
          ],
        },
        { type: 'removal_turns', value: 4, unit: settlers },
        {
          type: 'tile_yield_halved',
          yield: { class: 'Food', name: 'Food', entry: false },
        },
        {
          type: 'improvement_turns',
          value: 2,
          unit: settlers,
          squares: [{ class: 'River', name: 'River', entry: true }],
          with: [{ class: 'BridgeBuilding', name: 'BridgeBuilding' }],
        },
        {
          type: 'converts_to',
          terrain: grassland,
          squares: [{ class: 'Swamp', name: 'Swamp', entry: true }],
        },
        { type: 'route_free' },
      ],
    });

  expect(
    'Pollution says what it does, what causes it and what cleans it up',
    text(entryHtml(pollution, data))
      .split('What it does')[1]
      ?.split('Requirements')[0],
    'Halves the Food of its tile, rounded up' +
      'Cities cause it from their shields' +
      'Cities cause it from their citizens, for each of Industrialization and Automobile you know' +
      'Settlers clean it up in 4 turns' +
      '2 turns of Settlers work on River, with BridgeBuilding' +
      'On Swamp, turns the tile into Grassland instead' +
      'Land units move along it for free'
  );

  // Civilization II's (#1272): a Fortress's defence first, with what it doesn't hold against, an Airbase's turns
  //  said once, and Farmland's food in a city with a Supermarket.
  const air = { class: 'Air', name: 'Air', entry: false },
    fortress = entry('Fortress', 'tileImprovement', {
      effects: [
        { type: 'heals_resting', value: 2 },
        { type: 'build_turns', value: 4, unit: settlers },
        { type: 'refuels', unit: air },
        {
          type: 'square_yield_percent',
          yield: { class: 'Food', name: 'Food', entry: false },
          value: 0.5,
          inCitiesWith: { class: 'Supermarket', name: 'Supermarket' },
        },
        {
          type: 'square_defence_multiplier',
          value: 2,
          unit: { class: 'Land', name: 'Land', entry: false },
          except: [
            air,
            {
              class: 'IgnoresFortifications',
              name: 'IgnoresFortifications',
              entry: false,
            },
          ],
        },
      ],
    });

  // The pages still empty after #1272 (#621), and the rest of a Fortress and an Airbase (#1343).
  const anarchy = entry('Anarchy', 'government', {
    effects: [
      { type: 'anarchy_follows', cause: 'chosen', min: 1, max: 4 },
      { type: 'anarchy_follows', cause: 'civil-disorder', min: 2, max: 8 },
      { type: 'needs_every_other_advance' },
      { type: 'spares_stack' },
      { type: 'no_wear', unit: { class: 'Helicopter', name: 'Helicopter' } },
      {
        type: 'not_away',
        radius: 3,
        unit: { class: 'Land', name: 'Land', entry: false },
      },
      { type: 'pollution_tolerance', value: 20 },
      { type: 'pollution_tolerance_removed', value: 20 },
      { type: 'no_bomber_cover' },
      { type: 'paradrop_from' },
      {
        type: 'pollution_step',
        value: 1,
        source: 'population',
        scope: 'player',
      },
      {
        type: 'improvement_yield_percent',
        yield: { class: 'Food', name: 'Food', entry: false },
        value: 0.5,
        squares: [{ class: 'Water', name: 'Water', entry: false }],
      },
      { type: 'route_free', onto: 'road' },
      {
        type: 'improvement_turns',
        value: 1,
        unit: settlers,
        squares: [{ class: 'Desert', name: 'Desert', entry: true }],
      },
    ],
  });

  expect(
    'Anarchy, Future Technology and the rest say what they do, each in its own words',
    text(entryHtml(anarchy, data))
      .split('What it does')[1]
      ?.split('Requirements')[0],
    '+50% Food on any water tile, rounded down' +
      'Follows a revolution, for 1 to 4 turns' +
      'Follows civil disorder that brings down a Democracy, for 2 to 8 turns' +
      'Can be discovered once every other advance is known, and again and again after that' +
      'When a unit defending here loses, the other units here survive' +
      'A Helicopter here doesn’t wear down' +
      'Your land units on it within 3 tiles of one of your cities don’t count as away, so cause no unhappiness' +
      'A city risks it only when its shields and people together cause more than 20 pollution: the city screen shows only what’s beyond that' +
      'In its city there’s no allowance of 20: any pollution from the city’s people risks Pollution' +
      'A stack with a bomber here loses the cover that keeps all but fighters from attacking it' +
      'Paratroopers can drop from here' +
      'In all your cities, people who cause pollution cause it 1 step lower' +
      'Land units move along it for free, and from it onto a road' +
      '1 turn of Settlers work on Desert'
  );

  expect(
    "Civilization II's tile improvements say what they do",
    text(entryHtml(fortress, data))
      .split('What it does')[1]
      ?.split('Requirements')[0],
    '+50% Food on its tile, rounded down, in cities with a Supermarket' +
      'Defense ×2 for land units here, outside a city, in place of being fortified, except against aircraft and units that ignore City Walls' +
      'Damaged units resting here recover 2 tenths of their hit points a turn, rather than 1' +
      '4 turns of Settlers work' +
      'Refuels aircraft here'
  );

  // Civilization II's (#1196): a wording that says its own scope, and a clause worded for its type.
  const civ2 = entry('SunTzusWarAcademy', 'wonder', {
    effects: [
      {
        type: 'veteran_units',
        unit: { class: 'Land', name: 'Land', entry: false },
        scope: 'player',
      },
      {
        type: 'content_multiplier',
        value: 2,
        inCitiesWith: [{ class: 'Temple', name: 'Temple' }],
        scope: 'player',
      },
      {
        type: 'defence_multiplier',
        value: 2,
        against: { class: 'Naval', name: 'Naval', entry: false },
        notFor: { class: 'Naval', name: 'Naval', entry: false },
      },
    ],
  });

  expect(
    'Civilization II’s effects say their scope once, and clauses worded for their type',
    text(entryHtml(civ2, data))
      .split('What it does')[1]
      ?.split('Requirements')[0],
    'New military land units built in any of your cities are veterans' +
      'Content citizens ×2, from each Temple, in all your cities' +
      'Defense of the units in the city ×2, against ships, except when ships defend'
  );

  // One page plays game after game on one transport (#673): each game's rules are asked for again.
  let askedTimes = 0;
  const games = {
    request: async (request: { channel(): string }) => {
      if (request.channel() === 'getCivilopedia') {
        askedTimes++;
      }

      return [];
    },
  } as unknown as Transport;

  await loadCivilopedia(games);
  await loadCivilopedia(games);

  expect('asked for once in a game', askedTimes, 1);

  forgetCivilopedia(games);
  await loadCivilopedia(games);

  expect('and again for the next game on the page', askedTimes, 2);

  // A game's plugin's pages (#1821): a concept page with its text, linking to one of its units; a kind of its own
  //  under its own heading, in the order it registers; an entry of a kind nobody registered still listed, after them.
  {
    const scope = new GameScope(),
      plugin: CivilopediaData = {
        entries: new Map(
          [
            entry('FixtureFaith', 'concept', { links: ['FixtureMissionary'] }),
            entry('FixtureMissionary', 'unit'),
            entry('FixtureBuddhism', 'fixtureReligion'),
            entry('FixtureOdd', 'fixtureUnknown'),
          ].map((item) => [item.key, item])
        ),
        requirements: new Map(),
      };

    i18next.addResourceBundle(
      'en',
      'default',
      {
        'Civilopedia.text.FixtureFaith':
          'Faith is <b>what</b> a city believes.',
        'Civilopedia.section.fixtureReligion': 'Religions',
        'Civilopedia.kind.fixtureReligion': 'Religion',
        'Civilopedia.name.FixtureFaith': 'Faith',
      },
      true,
      true
    );

    scope.register(civilopediaKinds, 'fixtureReligion', {
      order: 55,
      name: (name) => name.replace('Fixture', ''),
    });

    const page = entryHtml(plugin.entries.get('FixtureFaith')!, plugin);

    expect(
      "a concept's page: its name, its kind, its text, and what it points to, a link",
      [text(page), links(page)],
      [
        'FaithConceptFaith is what a city believes.See alsoFixtureMissionary',
        ['FixtureMissionary'],
      ]
    );
    expect(
      "a plugin's own kind under its heading, in its place; one nobody registered after the rest",
      text(indexHtml(plugin)),
      'UnitsFixtureMissionaryReligionsBuddhismConceptsFaithfixtureUnknownFixtureOdd'
    );

    // A yield within another with no words of its own isn't listed, so nothing points to it by its key (#2009).
    const dangling = entryHtml(
      entry('FixtureTemple', 'improvement', {
        links: ['Yield-Devotion', 'CityImprovement', 'FixtureMissionary'],
      }),
      plugin
    );

    expect(
      'a link to an entry the page doesn’t list is left out, not drawn as its key, and a class with words is said',
      [
        text(dangling).includes('Yield-Devotion'),
        text(dangling).includes('city improvements'),
        links(dangling),
      ],
      [false, true, ['FixtureMissionary']]
    );

    // One with words for its class but none for an entry is said by them, though its link is to the entry (#2344).
    i18next.addResource(
      'en',
      'default',
      'Civilopedia.class.FixtureZeal',
      'Zeal'
    );

    // An advance of the same class name isn't what it points to.
    const zeal = entryHtml(
      entry('FixtureTemple', 'improvement', { links: ['Yield-FixtureZeal'] }),
      {
        ...plugin,
        entries: new Map([
          ...plugin.entries,
          ['FixtureZeal', entry('FixtureZeal', 'advance')],
        ]),
      }
    );

    expect(
      'a yield with words and no entry is said, not linked',
      [text(zeal).includes('Zeal'), text(zeal).includes('Yield-'), links(zeal)],
      [true, false, []]
    );

    let refused = false;

    try {
      scope.register(civilopediaKinds, 'fixture kind', { order: 1 });
    } catch {
      refused = true;
    }

    expect("a kind that can't name a translation is refused", refused, true);

    // Its text says the numbers its plugin gives it, as its rules have them, escaped as any text put in a page is.
    i18next.addResourceBundle(
      'en',
      'default',
      {
        'Civilopedia.text.FixtureTithe':
          'A tithe of {{share, number}} from <b>{{who}}</b>, in {{ns}} by {{context}}.',
      },
      true,
      true
    );

    expect(
      "a plugin's page says the values it's given in its text",
      text(
        entryHtml(
          entry('FixtureTithe', 'concept', {
            // Named as i18next's own options are: only ever words to say.
            values: {
              share: 1500,
              who: '<i>each</i>',
              ns: 'Rome',
              context: 'custom',
            },
          }),
          plugin
        )
      ),
      'FixtureTitheConceptA tithe of 1,500 from <i>each</i>, in Rome by custom.'
    );

    scope.dispose();
  }

  // The yields' entries (#1276): a yield of its own, and one within it with words of its own (Corruption), each linked
  //  from the effects that name it under its own key, never the advance its class name is also (Trade); one within it
  //  with no words (a building's upkeep in gold) is left to its group's, which lists what changes it.
  {
    const upkeep = {
        class: 'CityImprovementMaintenanceGold',
        name: 'CityImprovementMaintenanceGold',
        entry: false,
        yield: 'Gold',
      },
      faith = { class: 'Faith', name: 'Faith', entry: true, yield: 'Faith' },
      yieldEntries = [
        entry('Trade', 'advance'),
        entry('Faith', 'concept', { links: ['Yield-Faith'] }),
        entry('Temple', 'improvement', {
          effects: [
            { type: 'upkeep', yield: upkeep, value: 1 },
            {
              type: 'yield_percent',
              yield: {
                class: 'Corruption',
                name: 'Corruption',
                entry: false,
                yield: 'Trade',
              },
              value: -0.5,
              of: 'total',
            },
          ],
        }),
        entry('Colossus', 'wonder', {
          effects: [
            {
              type: 'yield_percent',
              yield: {
                class: 'Trade',
                name: 'Trade',
                entry: false,
                yield: 'Trade',
              },
              value: 0.5,
              of: 'base',
            },
            { type: 'yield_percent', yield: faith, value: 1, of: 'base' },
            {
              type: 'yield_percent',
              yield: {
                class: 'Devotion',
                name: 'Devotion',
                entry: false,
                yield: 'Faith',
              },
              value: 1,
              of: 'base',
            },
          ],
        }),
        ...[
          ['Gold', 'Gold'],
          ['CityImprovementMaintenanceGold', 'Gold'],
          ['Corruption', 'Trade'],
          ['Trade', 'Trade'],
          ['Faith', 'Faith'],
        ].map(([name, group]) =>
          entry(`Yield-${name}`, 'yield', {
            name,
            yield: group,
            ...(name === 'Faith' ? { links: ['Faith'] } : {}),
          })
        ),
      ],
      loaded = await loadCivilopedia({
        request: async (request: { channel(): string }) =>
          request.channel() === 'getCivilopedia' ? yieldEntries : [],
      } as any),
      page = (key: string): string =>
        entryHtml(loaded.entries.get(key)!, loaded);

    expect(
      'the yields with words of their own have entries, the rest are left to their group’s',
      Array.from(loaded.entries.values())
        .filter(({ kind }) => kind === 'yield')
        .map(({ key }) => key),
      ['Yield-Gold', 'Yield-Corruption', 'Yield-Trade', 'Yield-Faith']
    );
    expect(
      'an effect links each yield to its entry, or its group’s, and Trade to the yield, not the advance',
      [links(page('Temple')), links(page('Colossus'))],
      [
        ['Yield-Corruption', 'Yield-Gold'],
        ['Yield-Trade', 'Yield-Faith', 'Yield-Faith'],
      ]
    );
    expect(
      'and a plugin’s yield with an entry of another kind too is linked to its yield entry once, as a yield within it is',
      page('Colossus').match(/<a /g)?.length,
      3
    );
    expect(
      'that yield’s page lists what changes it and links to its other entry, which links back',
      [
        links(page('Yield-Faith')),
        links(page('Faith')),
        loaded.entries.get('Yield-Faith')?.kind,
      ],
      [['Colossus', 'Faith'], ['Yield-Faith'], 'yield']
    );
    expect(
      'a link to the yield by its name (the city screen’s) finds its yield entry, and one to the concept the concept',
      [
        entryNamed(loaded, 'Faith', ['yield'])?.key,
        entryNamed(loaded, 'Faith', ['concept'])?.key,
      ],
      ['Yield-Faith', 'Faith']
    );
    expect(
      'a yield’s page says what it is, and what changes it, a yield within it with no entry of its own included',
      [
        text(page('Yield-Gold')),
        text(page('Yield-Trade')),
        links(page('Yield-Corruption')),
      ],
      [
        'GoldYieldWhat fills your treasury.Changed byTemple',
        'TradeYieldWhat a city’s tiles bring in, for your rates to split into Gold, Luxuries and Science.Changed byColossus',
        ['Temple'],
      ]
    );
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL civilopedia-window (${
        failures.length
      } of ${checks})\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS civilopedia-window (${checks} checks)\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL civilopedia-window: ${error?.stack ?? error}\n`);
  process.exit(1);
});
