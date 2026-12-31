import i18next from 'i18next';
import yieldMark from '@civ-clone/ui-protocol/yieldMark';

// What Civilization III has that no game here had before it, by class name, in our own words.

// Units.
i18next.addResources('en', 'unit', {
  // How seasoned a unit is, besides Veteran.
  'Improvement.Conscript.name': 'Conscript',
  'Improvement.Elite.name': 'Elite',
  'Improvement.Victorious.name': 'Victorious',
  // What only its units can be told to do, and what they're doing then.
  'Action.Bombard.name': 'Bombard',
  'Action.NuclearAttack.name': 'Nuclear attack',
  'Action.FoundColony.name': 'Found a colony',
  'Action.Rebase.name': 'Move to another base',
  'Action.AirSuperiority.name': 'Air superiority',
  'Action.FormArmy.name': 'Form an army',
  'Action.JoinArmy.name': 'Join the army',
  'Action.FinishBuild.name': 'Finish what the city builds',
  'Action.StartAgeOfScience.name': 'Start an age of science',
  'Action.BuildOutpost.name': 'Build an outpost',
  'Action.BuildRadarTower.name': 'Build a radar tower',
  'Action.BuildAirfield.name': 'Build an airfield',
  'Action.BuildBarricade.name': 'Build a barricade',
  'Action.Reconnaissance.name': 'Fly over and look',
  'Action.PrecisionStrike.name': 'Precision strike',
  'Action.ArmyPillage.name': 'Pillage',
  'Busy.BuildingBarricade.name': 'Building a barricade',
  'Busy.BuildingBarricade.icon': 'F',
  'Busy.Patrolling.name': 'On air superiority',
  'Busy.Patrolling.icon': 'A',
  'Workers.name': 'Workers',
  'Scout.name': 'Scout',
  'ModernParatrooper.name': 'Modern Paratrooper',
  'Longbowman.name': 'Longbowman',
  'Infantry.name': 'Infantry',
  'ModernArmor.name': 'Modern Armor',
  'RadarArtillery.name': 'Radar Artillery',
  'TacticalNuclear.name': 'Tactical Nuke',
  'Galley.name': 'Galley',
  'Caravel.name': 'Caravel',
  'NuclearSubmarine.name': 'Nuclear Submarine',
  'JetFighter.name': 'Jet Fighter',
  'ArmyUnit.name': 'Army',
  'MilitaryLeader.name': 'Military Leader',
  'ScientificLeader.name': 'Scientific Leader',
  'Privateer.name': 'Privateer',
  'MedievalInfantry.name': 'Medieval Infantry',
  'Guerrilla.name': 'Guerrilla',
  'Trebuchet.name': 'Trebuchet',
  'Curragh.name': 'Curragh',
  'TowInfantry.name': 'TOW Infantry',
  'Flak.name': 'Flak',
  'MobileSam.name': 'Mobile SAM',
  'JaguarWarrior.name': 'Jaguar Warrior',
  'Bowman.name': 'Bowman',
  'Hoplite.name': 'Hoplite',
  'Impi.name': 'Impi',
  'Legionary.name': 'Legionary',
  'Immortals.name': 'Immortals',
  'WarChariot.name': 'War Chariot',
  'Rider.name': 'Rider',
  'MountedWarrior.name': 'Mounted Warrior',
  'Musketeer.name': 'Musketeer',
  'Samurai.name': 'Samurai',
  'WarElephant.name': 'War Elephant',
  'Cossack.name': 'Cossack',
  'Panzer.name': 'Panzer',
  'ManOWar.name': 'Man-O-War',
  'F15.name': 'F-15',
  'Keshik.name': 'Keshik',
  'Conquistador.name': 'Conquistador',
  'Berserk.name': 'Berserk',
  'Sipahi.name': 'Sipahi',
  'GallicSwordsman.name': 'Gallic Swordsman',
  'AnsarWarrior.name': 'Ansar Warrior',
  'NumidianMercenary.name': 'Numidian Mercenary',
  'Hwacha.name': 'Hwacha',
  'EnkiduWarrior.name': 'Enkidu Warrior',
  'ThreeManChariot.name': 'Three-Man Chariot',
  'Carrack.name': 'Carrack',
  'SwissMercenary.name': 'Swiss Mercenary',
  'ChasquiScout.name': 'Chasqui Scout',
  'JavelinThrower.name': 'Javelin Thrower',
  'Dromon.name': 'Dromon',
  'AncientCavalry.name': 'Ancient Cavalry',
});

// Advances.
i18next.addResources('en', 'science', {
  'Literature.name': 'Literature',
  'PrintingPress.name': 'Printing Press',
  'MusicTheory.name': 'Music Theory',
  'Education.name': 'Education',
  'FreeArtistry.name': 'Free Artistry',
  'MilitaryTradition.name': 'Military Tradition',
  'Nationalism.name': 'Nationalism',
  'SteamPower.name': 'Steam Power',
  'ScientificMethod.name': 'Scientific Method',
  'ReplaceableParts.name': 'Replaceable Parts',
  'MotorizedTransportation.name': 'Motorized Transportation',
  'Fission.name': 'Fission',
  'Ecology.name': 'Ecology',
  'SyntheticFibers.name': 'Synthetic Fibers',
  'Satellites.name': 'Satellites',
  'Genetics.name': 'Genetics',
  'SmartWeapons.name': 'Smart Weapons',
  'IntegratedDefense.name': 'Integrated Defense',
  'Ironclads.name': 'Ironclads',
  'Fascism.name': 'Fascism',
});

// Buildings.
i18next.addResources('en', 'city', {
  'Improvement.CoalPlant.name': 'Coal Plant',
  'Improvement.Hospital.name': 'Hospital',
  'Improvement.CivilDefence.name': 'Civil Defense',
  'Improvement.CommercialDock.name': 'Commercial Dock',
});

// Great Wonders, and the small ones each civilization can build.
i18next.addResources('en', 'wonder', {
  'SistineChapel.name': 'Sistine Chapel',
  'UniversalSuffrage.name': 'Universal Suffrage',
  'TheoryOfEvolution.name': 'Theory of Evolution',
  'Longevity.name': 'Longevity',
  'Internet.name': 'The Internet',
  'TempleOfArtemis.name': 'Temple of Artemis',
  'StatueOfZeus.name': 'Statue of Zeus',
  'MausoleumOfMausollos.name': 'Mausoleum of Mausollos',
  'KnightsTemplar.name': 'Knights Templar',
  'HeroicEpic.name': 'Heroic Epic',
  'IronWorks.name': 'Iron Works',
  'ForbiddenPalace.name': 'Forbidden Palace',
  'MilitaryAcademy.name': 'Military Academy',
  'Pentagon.name': 'Pentagon',
  'WallStreet.name': 'Wall Street',
  'ApolloProgramme.name': 'Apollo Program',
  'StrategicMissileDefence.name': 'Strategic Missile Defense',
  'IntelligenceAgency.name': 'Intelligence Agency',
  'BattlefieldMedicine.name': 'Battlefield Medicine',
  'SecretPoliceHq.name': 'Secret Police HQ',
});

// Governments.
i18next.addResources('en', 'government', {
  'Fascism.name': 'Fascism',
  'Feudalism.name': 'Feudalism',
  // As a report has them, by the name each saves under: an advance has the plain one.
  'FascismGovernment.name': 'Fascism',
  'FeudalismGovernment.name': 'Feudalism',
});

// Levels.
i18next.addResources('en', 'difficulty', {
  'Regent.name': 'Regent',
  'Monarch.name': 'Monarch',
  'Demigod.name': 'Demigod',
  'Sid.name': 'Sid',
});

// Parts of the spaceship.
i18next.addResources('en', 'spaceship', {
  'SpaceshipThrusters.name': 'SS Thrusters',
  'SpaceshipEngine.name': 'SS Engine',
  'SpaceshipDockingBay.name': 'SS Docking Bay',
  'SpaceshipCockpit.name': 'SS Cockpit',
  'SpaceshipFuelCells.name': 'SS Fuel Cells',
  'SpaceshipLifeSupport.name': 'SS Life Support',
  'SpaceshipStasisChamber.name': 'SS Stasis Chamber',
  'SpaceshipStorage.name': 'SS Storage',
  'SpaceshipPartyLounge.name': 'SS Party Lounge',
  'SpaceshipCasing.name': 'SS Casing',
});

// Terrain and resources.
i18next.addResources('en', 'world', {
  'FloodPlain.name': 'Flood Plain',
  'Volcano.name': 'Volcano',
  'Coast.name': 'Coast',
  'Sea.name': 'Sea',
  'Feature.Saltpeter.name': 'Saltpeter',
  'Feature.Rubber.name': 'Rubber',
  'Feature.Aluminium.name': 'Aluminum',
  'Feature.Uranium.name': 'Uranium',
  'Feature.Dyes.name': 'Dyes',
  'Feature.Incense.name': 'Incense',
  'Feature.Cattle.name': 'Cattle',
  'Feature.Sugar.name': 'Sugar',
  'Feature.TropicalFruit.name': 'Tropical Fruit',
  'Feature.Tobacco.name': 'Tobacco',
  'Improvement.BarbarianCamp.name': 'Barbarian Camp',
  'Improvement.Colony.name': 'Colony',
  'Improvement.Barricade.name': 'Barricade',
  'Improvement.Outpost.name': 'Outpost',
  'Improvement.RadarTower.name': 'Radar Tower',
  'Improvement.Airfield.name': 'Airfield',
});

// Civilizations, and their leaders.
i18next.addResources('en', 'civilization', {
  'Japanese.name': 'Japanese',
  'Japanese.nation': 'Japan',
  'Japanese.plural': 'Japanese',
  'Iroquois.name': 'Iroquois',
  'Iroquois.nation': 'the Iroquois',
  'Iroquois.plural': 'Iroquois',
  'Viking.name': 'Viking',
  'Viking.nation': 'Scandinavia',
  'Viking.plural': 'Vikings',
  'Ottoman.name': 'Ottoman',
  'Ottoman.nation': 'the Ottoman Empire',
  'Ottoman.plural': 'Ottomans',
  'Arabian.name': 'Arabian',
  'Arabian.nation': 'Arabia',
  'Arabian.plural': 'Arabs',
  'Korean.name': 'Korean',
  'Korean.nation': 'Korea',
  'Korean.plural': 'Koreans',
  'Sumerian.name': 'Sumerian',
  'Sumerian.nation': 'Sumer',
  'Sumerian.plural': 'Sumerians',
  'Hittite.name': 'Hittite',
  'Hittite.nation': 'Hatti',
  'Hittite.plural': 'Hittites',
  'Dutch.name': 'Dutch',
  'Dutch.nation': 'the Netherlands',
  'Dutch.plural': 'Dutch',
  'Portuguese.name': 'Portuguese',
  'Portuguese.nation': 'Portugal',
  'Portuguese.plural': 'Portuguese',
  'Byzantine.name': 'Byzantine',
  'Byzantine.nation': 'the Byzantine Empire',
  'Byzantine.plural': 'Byzantines',
  'Inca.name': 'Inca',
  'Inca.nation': 'the Inca Empire',
  'Inca.plural': 'Incas',
  'Mayan.name': 'Mayan',
  'Mayan.nation': 'the Maya',
  'Mayan.plural': 'Maya',
  'Leader.Cleopatra.name': 'Cleopatra',
  'Leader.OttoVonBismarck.name': 'Otto von Bismarck',
  'Leader.TokugawaIeyasu.name': 'Tokugawa Ieyasu',
  'Leader.JoanOfArc.name': 'Joan of Arc',
  'Leader.Hiawatha.name': 'Hiawatha',
  'Leader.RagnarLodbrok.name': 'Ragnar Lodbrok',
  'Leader.OsmanI.name': 'Osman I',
  'Leader.HarunAlRashid.name': 'Harun al-Rashid',
  'Leader.TaejoWangGeon.name': 'Taejo Wang Geon',
  'Leader.Gilgamesh.name': 'Gilgamesh',
  'Leader.MursiliI.name': 'Mursili I',
  'Leader.WilliamOfOrange.name': 'William of Orange',
  'Leader.HenryTheNavigator.name': 'Henry the Navigator',
  'Leader.Theodora.name': 'Theodora',
  'Leader.Pachacuti.name': 'Pachacuti',
  'Leader.SmokeJaguar.name': 'Smoke Jaguar',
});

i18next.addResources('en', 'yield', {
  'WarHappiness.name': 'Rallied to the war',
  'WarUnhappiness.name': 'War weariness',
});

i18next.addResources('en', 'default', {
  // How a leader feels toward us, the warmest first.
  'Attitude.gracious': 'Gracious',
  'Attitude.polite': 'Polite',
  'Attitude.cautious': 'Cautious',
  'Attitude.annoyed': 'Annoyed',
  'Attitude.furious': 'Furious',
  // Its citizens who work at something no other game's do.
  'City.Specialist.Policeman': 'Policeman',
  'City.Specialist.CivilEngineer': 'Civil engineer',
  // The city screen's Culture section.
  'City.heritage.title': 'Culture',
  'City.heritage.gathered': `{{gathered, number}} ${yieldMark(
    'Culture'
  )}culture gathered`,
  'City.heritage.next': `{{gathered, number}} ${yieldMark(
    'Culture'
  )}culture gathered: borders grow at {{next, number}}`,
  'City.heritage.foreigners_one': '{{count, number}} citizen of the {{nation}}',
  'City.heritage.foreigners_other':
    '{{count, number}} citizens of the {{nation}}',
  'City.heritage.foreigners_resisting_one':
    '{{count, number}} citizen of the {{nation}}, resisting',
  'City.heritage.foreigners_resisting_other':
    '{{count, number}} citizens of the {{nation}}, {{resisting, number}} resisting',
  // What each part of the score counts, under its rules (`scoreContext`). Each is named before that, those every game
  //  has too: the reports' own text comes after this, and naming a part then would replace what's kept below its name.
  'CivilizationScoreReport.term.land': 'Land',
  'CivilizationScoreReport.term.land.detail_civ3':
    '1 for each tile of land within your borders, times the difficulty level, averaged over the turns so far',
  'CivilizationScoreReport.term.citizens': 'Citizens',
  'CivilizationScoreReport.term.citizens.detail_civ3':
    '2 for each happy citizen, 1 for each content one or specialist, times the difficulty level, averaged over the turns so far',
  'CivilizationScoreReport.term.future-technology': 'Future Technology',
  'CivilizationScoreReport.term.future-technology.detail_civ3':
    '1 for each Future Technology, times the difficulty level, averaged over the turns so far',
  'CivilizationScoreReport.term.victory': 'Victory',
  'CivilizationScoreReport.term.victory.detail_civ3':
    'For winning: more the sooner it comes, and the higher the difficulty level',
  // The Upgrades add-on has an entry by this name, for other rules.
  'Civilopedia.text.UpgradeUnit_civ3':
    'A unit with moves left can be upgraded in a city of yours that has the building for its kind: a Barracks for land units, a Harbor for ships, an Airport for aircraft. It becomes the best of its line that the city could build, for 3 gold for each shield between the two, or half that for whoever has Leonardo’s Workshop. An Elite unit becomes a Veteran one.',
  // What a city's people can be ordered to do.
  'City.people.title': 'People',
  'City.people.hurry_one': 'Finish this build with a citizen',
  'City.people.hurry_other':
    'Finish this build with {{count, number}} citizens',
  'City.people.hurry-title': 'Spend citizens',
  'City.people.hurry-body_one':
    'A citizen will be lost for good, and another will be unhappy about it for 20 turns. Finish the build?',
  'City.people.hurry-body_other':
    '{{count, number}} citizens will be lost for good, and as many of the rest will be unhappy about it, one fewer every 20 turns. Finish the build?',
  'City.people.draft': 'Draft a citizen ({{unit}})',
  'City.people.draft-title': 'Draft a citizen',
  'City.people.draft-body':
    'A citizen becomes a {{unit}}, with fewer hit points than one the city builds, and another will be unhappy about it for 20 turns. Draft one?',
  // How the game ends that no other game here does.
  'GameOver.culture.title': 'A culture without equal',
  'GameOver.culture.body_you':
    'The whole world looks to the {{nation}}. {{leader}} wins by culture, in {{year}}.',
  'GameOver.culture.body_known':
    'The whole world looks to the {{winner}}, who win by culture in {{year}}.',
  'GameOver.culture.body_unknown':
    'A civilization you never met has won by culture, in {{year}}.',
  'GameOver.domination.title': 'Domination',
  'GameOver.domination.body_you':
    'Two thirds of the world’s land and of its people are yours. {{leader}} of the {{nation}} wins by domination, in {{year}}.',
  'GameOver.domination.body_known':
    'Two thirds of the world’s land and of its people belong to the {{winner}}, who win by domination in {{year}}.',
  'GameOver.domination.body_unknown':
    'A civilization you never met holds two thirds of the world, and wins by domination in {{year}}.',
  'GameOver.diplomacy.title': 'The United Nations vote',
  'GameOver.diplomacy.body_you':
    'The nations of the world elect {{leader}} of the {{nation}} to lead them, in {{year}}.',
  'GameOver.diplomacy.body_known':
    'The nations of the world elect the leader of the {{winner}}, in {{year}}.',
  'GameOver.diplomacy.body_unknown':
    'The nations of the world elect a leader you never met, in {{year}}.',
});

const nation = (path: string): string =>
  `$t(Generic.civilization-name.plural, { "civilization": "{{${path}.civilization._}}", "ns": "default" })`;

// The name of the kind of thing at `path`, in the namespace it's named in.
const named = (path: string, ns: string, prefix = ''): string =>
    `$t(${prefix}{{${path}._}}.name, { "defaultValue": "{{${path}._}}", "ns": "${ns}" })`,
  by = named('by', 'unit'),
  structure = named('hit', 'world', 'Improvement.');

// What a person is told of that only these rules have.
i18next.addResources('en', 'notification', {
  ...Object.fromEntries(
    [
      ['bombard.missed', 'Bombardment', `Our ${by} hit nothing.`],
      [
        'bombard.shot-down',
        'Aircraft lost',
        `Our ${by} was shot down before it could drop anything.`,
      ],
      [
        'scout.lost',
        'Aircraft lost',
        `Our ${by} was shot down before it could look.`,
      ],
      [
        'scout.back',
        'Reconnaissance',
        `Our ${by} was met on its way to look, and turned back.`,
      ],
      [
        'bombard.driven-off',
        'Bombardment',
        `Our ${by} had to fight off the enemy’s fighters, and dropped nothing.`,
      ],
      [
        'bombard.building',
        'Bombardment',
        `Our ${by} destroyed a building in {{- city, cityName}}: ${named(
          'hit',
          'city',
          'Improvement.'
        )}.`,
      ],
      [
        'bombard.citizen',
        'Bombardment',
        `Our ${by} killed citizens of {{- city, cityName}}.`,
      ],
      [
        'bombard.improvement',
        'Bombardment',
        `Our ${by} destroyed what was built there: ${named(
          'hit',
          'world',
          'Improvement.'
        )}.`,
      ],
      [
        'bombard.unit',
        'Bombardment',
        `Our ${by} hit the enemy’s ${named('hit', 'unit')}.`,
      ],
      [
        'bombarded.building',
        'Bombarded',
        `The enemy’s ${by} destroyed a building in {{- city, cityName}}: ${named(
          'hit',
          'city',
          'Improvement.'
        )}.`,
      ],
      [
        'bombarded.citizen',
        'Bombarded',
        `The enemy’s ${by} killed citizens of {{- city, cityName}}.`,
      ],
      [
        'bombarded.improvement',
        'Bombarded',
        `The enemy’s ${by} destroyed what we had built: ${named(
          'hit',
          'world',
          'Improvement.'
        )}.`,
      ],
      [
        'bombarded.unit',
        'Bombarded',
        `The enemy’s ${by} hit our ${named('hit', 'unit')}.`,
      ],
      [
        'zone-shot',
        'Fired upon',
        `An enemy ${by} fired on our {{unit, unitName}} as it passed.`,
      ],
      [
        'retreated',
        'Retreat',
        'Our {{unit, unitName}} got away from the battle.',
      ],
      [
        'retreated.theirs',
        'Retreat',
        `The enemy’s ${named('unit', 'unit')} got away from the battle.`,
      ],
      [
        'enslaved',
        'Taken in battle',
        `From the enemy’s ${named(
          'loser',
          'unit'
        )}, we have taken a unit to serve us: {{unit, unitName}}.`,
      ],
      [
        'leader.military',
        'A great leader',
        `Our ${by} has won a battle that people will tell of, and a Military Leader comes forward: they can form an army in one of our cities, or finish what it builds.`,
      ],
      [
        'leader.scientific',
        'A great leader',
        'We were the first in the world to learn this, and a Scientific Leader comes forward: they can finish what one of our cities builds, or start an age of science.',
      ],
    ].flatMap(([key, title, body]) => [
      [`Civ3.${key}.title`, title],
      [`Civ3.${key}.body`, body],
    ])
  ),
  'Civ3.disease.title': 'Disease',
  'Civ3.disease.body_one':
    'Disease from the land around it has killed a citizen of {{- city, cityName}}.',
  'Civ3.disease.body_other':
    'Disease from the land around it has killed {{count, number}} citizens of {{- city, cityName}}.',
  'Civ3.ran-out.title': 'A resource runs out',
  'Civ3.ran-out.body': `There is none left here: ${named(
    'resource',
    'world',
    'Feature.'
  )}. More has been found somewhere else in the world.`,
  'Civ3.ran-out.gone.title': 'A resource runs out',
  'Civ3.ran-out.gone.body': `There is none left here: ${named(
    'resource',
    'world',
    'Feature.'
  )}.`,
  'Civ3.volcano.smoking.title': 'A volcano smokes',
  'Civ3.volcano.smoking.body':
    'A volcano has begun to smoke, and will soon erupt. Units next to it will be lost.',
  'Civ3.volcano.erupted.title': 'A volcano erupts',
  'Civ3.volcano.erupted.body':
    'A volcano has erupted, and laid waste to land around it.',
  'Civ3.unit-disease.title': 'Disease',
  'Civ3.unit-disease.body': `Our ${by} has been lost to disease from the land it was dug in on.`,
  ...Object.fromEntries(
    [
      [
        'structure.lost',
        'Lost to another’s borders',
        `The borders of the ${nation(
          'player'
        )} have reached this ${structure} of ours, and we have lost it.`,
      ],
      ['structure.lost.unmet', 'Lost', `We hold this ${structure} no longer.`],
      [
        'structure.gained',
        'Ours now',
        `Our borders have reached this ${structure}, which the ${nation(
          'player'
        )} held, and it is ours.`,
      ],
      [
        'structure.gained.unmet',
        'Ours now',
        `Our borders have reached this ${structure}, and it is ours.`,
      ],
    ].flatMap(([key, title, body]) => [
      [`Civ3.${key}.title`, title],
      [`Civ3.${key}.body`, body],
    ])
  ),
  'Civ3.colony.ours.title': 'A colony given up',
  'Civ3.colony.ours.body':
    'Our borders have reached one of our colonies, and it isn’t needed any more.',
  'Civ3.colony.theirs.title': 'A colony lost',
  'Civ3.colony.theirs.body': `The borders of the ${nation(
    'player'
  )} have reached one of our colonies, and it is lost.`,
  'Civ3.colony.unmet.title': 'A colony lost',
  'Civ3.colony.unmet.body':
    'The borders of a civilization we haven’t met have reached one of our colonies, and it is lost.',
  'Civ3.colony.spent.title': 'A colony given up',
  'Civ3.colony.spent.body':
    'There is nothing left to work at one of our colonies, and it isn’t needed any more.',
  'Unit.nuclear-stopped.missile-defence.title': 'Nuclear attack stopped',
  'Unit.nuclear-stopped.missile-defence.ours.title': 'Nuclear attack stopped',
  'Unit.nuclear-stopped.missile-defence.body': `A nuclear attack by the ${nation(
    'player'
  )} was stopped by the Strategic Missile Defense.`,
  'Unit.nuclear-stopped.missile-defence.ours.body':
    'Our {{unit, unitName}} was stopped by the Strategic Missile Defense and lost.',
  'Civ3.ransacked.title': 'City ransacked',
  'Civ3.ransacked.body':
    'Barbarians have ransacked {{- city, cityName}}, and found nothing worth taking.',
  'Civ3.ransacked.gold.title': 'City ransacked',
  'Civ3.ransacked.gold.body': `Barbarians have ransacked {{- city, cityName}}, and carried off {{gold, number}} ${yieldMark(
    'Gold'
  )}gold.`,
  'Civ3.ransacked.shields.title': 'City ransacked',
  'Civ3.ransacked.shields.body': `Barbarians have ransacked {{- city, cityName}}, and wrecked {{shields, number}} ${yieldMark(
    'Production'
  )}shields of what it was building.`,
  'Civ3.unpaid.title': 'Unit disbanded',
  'Civ3.unpaid.body':
    'We could not pay for all of our units, and have lost one: {{gone, unitName}}.',
  'Civ3.camp-scattered.title': 'Barbarian camp',
  'Civ3.camp-scattered.body': `We have scattered a barbarian camp, and found {{gold, number}} ${yieldMark(
    'Gold'
  )}gold there.`,
  'Civ3.golden-age.title': 'A golden age',
  'Civ3.golden-age.body': `Our golden age begins. For 20 turns, every tile we work that makes ${yieldMark(
    'Production'
  )}shields or ${yieldMark('Trade')}trade makes one more.`,
  'Civ3.golden-age.theirs.title': 'A golden age',
  'Civ3.golden-age.theirs.body': `A golden age begins for the ${nation(
    'player'
  )}.`,
  'Civ3.resistance.title': 'Resistance',
  'Civ3.resistance.body_one':
    'One citizen of {{- city, cityName}} resists our rule. More units there will calm the city sooner.',
  'Civ3.resistance.body_other':
    '{{count, number}} citizens of {{- city, cityName}} resist our rule. More units there will calm the city sooner.',
  'Civ3.resistance-ended.title': 'Resistance ends',
  'Civ3.resistance-ended.body':
    'Nobody in {{- city, cityName}} resists our rule any more.',
  'Civ3.joined-us.title': 'A city joins us',
  'Civ3.joined-us.body': `The people of {{- city, cityName}} admire our culture, and leave the ${nation(
    'originalPlayer'
  )} to join us.`,
  'Civ3.left-us.title': 'A city leaves us',
  'Civ3.left-us.body': `The people of {{- city, cityName}} admire the culture of the ${nation(
    'capturingPlayer'
  )}, and leave us to join them.`,
  'Civ3.uprising.title': 'Barbarian uprising',
  'Civ3.uprising.body':
    'Barbarians on horseback are riding out of every camp in the world.',
  'Civ3.aid.ours.title': 'We are at war',
  'Civ3.aid.ours.body': `The ${nation('attacker')} have attacked the ${nation(
    'victim'
  )}. By our mutual protection pact, we are now at war with them.`,
  'Civ3.aid.against-us.title': 'We are at war',
  'Civ3.aid.against-us.body': `The ${nation(
    'protector'
  )} have a mutual protection pact with the ${nation(
    'victim'
  )}, and are now at war with us.`,
  'Civ3.aid.against-us.unmet.title': 'We are at war',
  'Civ3.aid.against-us.unmet.body': `The ${nation(
    'protector'
  )} have a mutual protection pact with those we attacked, and are now at war with us.`,
  'Civ3.aid.for-us.title': 'Help in our war',
  'Civ3.aid.for-us.body': `By our mutual protection pact, the ${nation(
    'protector'
  )} are now at war with the ${nation('attacker')}, who attacked us.`,
  // By somebody unmet: a Privateer, say, that shows no flag.
  'Civ3.aid.for-us.unmet.title': 'Help in our war',
  'Civ3.aid.for-us.unmet.body': `By our mutual protection pact, the ${nation(
    'protector'
  )} are now at war with those who attacked us.`,
  'Civ3.aid.theirs.title': 'War',
  'Civ3.aid.theirs.body': `The ${nation('attacker')} have attacked the ${nation(
    'victim'
  )}. By a mutual protection pact, the ${nation(
    'protector'
  )} are now at war with the ${nation('attacker')}.`,
  'Civ3.alliance.against-us.title': 'An alliance against us',
  'Civ3.alliance.against-us.body': `The ${nation('one')} and the ${nation(
    'two'
  )} have made a military alliance against us, and are both at war with us.`,
  'Civ3.alliance.theirs.title': 'A military alliance',
  'Civ3.alliance.theirs.body': `The ${nation('one')} and the ${nation(
    'two'
  )} have made a military alliance against the ${nation(
    'enemy'
  )}, and are both at war with them.`,
  'Civ3.peace-ended.ours.title': 'War',
  'Civ3.peace-ended.ours.body': `We have ended our peace with the ${nation(
    'enemy'
  )}.`,
  'Civ3.peace-ended.theirs.title': 'War',
  'Civ3.peace-ended.theirs.body': `The ${nation(
    'enemy'
  )} have ended our peace, and are at war with us!`,
  'Civ3.embargo.against-us.title': 'An embargo on us',
  'Civ3.embargo.against-us.body': `The ${nation('one')} and the ${nation(
    'two'
  )} have agreed to make no new trades in luxuries or strategic resources with us.`,
  'Civ3.embargo.theirs.title': 'A trade embargo',
  'Civ3.embargo.theirs.body': `The ${nation('one')} and the ${nation(
    'two'
  )} have agreed to make no new trades in luxuries or strategic resources with the ${nation(
    'enemy'
  )}.`,
  'Civ3.war-weary.title': 'The government falls',
  'Civ3.war-weary.body':
    'Our people are weary of war, and have brought the government down.',
  'GoodyHut.action-performed.AbandonedVillage.title': 'Exploration',
  'GoodyHut.action-performed.AbandonedVillage.body':
    'The village has been empty for a long time.',
  'GoodyHut.action-performed.RegionMap.title': 'Exploration',
  'GoodyHut.action-performed.RegionMap.body':
    'The villagers have shown us a map of the land around.',
});

// What a person is asked.
i18next.addResources('en', 'default', {
  'ChooseFromList.research.free-advance.title': 'A free advance',
  'ChooseFromList.research.free-advance.body':
    'Our wise ones can teach us one advance at once. Which shall it be?',
  'ChooseFromList.research.free-advance.choice':
    '$t({{value._}}.name, { "defaultValue": "{{value._}}", "ns": "science" })',
  'ChoiceWindow.ChooseFromList.research.free-advance.primary':
    'Learn {{- choice}}',
  'ChooseFromList.united-nations.hold-election.title':
    'Call a United Nations vote?',
  'ChooseFromList.united-nations.hold-election.body':
    'It’s for us to call a vote in the United Nations. The world’s leaders vote next turn, and whoever more than half of them choose wins the game, which may not be us. If we don’t call it now, we can in 20 turns.',
  'ChooseFromList.united-nations.hold-election.choice.true': 'Call the vote',
  'ChooseFromList.united-nations.hold-election.choice.false': 'Not now',
  'ChoiceWindow.ChooseFromList.united-nations.hold-election.primary':
    '{{- choice}}',
  'ChooseFromList.united-nations.vote.title': 'The United Nations vote',
  'ChooseFromList.united-nations.vote.body':
    'Whoever more than half of the world’s leaders vote for wins the game. Whom do we vote for?',
  'ChooseFromList.united-nations.vote.choice':
    'The $t(Generic.civilization-name.plural, { "civilization": "{{value.civilization._}}", "ns": "default" })',
  'ChooseFromList.united-nations.vote.none': 'Nobody',
  'ChoiceWindow.ChooseFromList.united-nations.vote.primary': 'Cast our vote',
});
