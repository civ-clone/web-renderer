import './effects';
import i18next from 'i18next';
import yieldMark from '@civ-clone/ui-protocol/yieldMark';

// What Civilization III has that no game here had before it, by class name, in our own words.

const nation = (path: string): string =>
  `$t(Generic.civilization-name.plural, { "civilization": "{{${path}.civilization._}}", "ns": "default" })`;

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
  'Action.StealthAttack.name': 'Stealth attack',
  'Action.StealthBombard.name': 'Stealth bombing',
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

// Great Wonders.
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
});

// The small Wonders each civilization can build: buildings to the game, and named as those are where it lists them, but
//  as a Wonder too, where an add-on or a notice asks for one by that.
(
  [
    ['HeroicEpic', 'Heroic Epic'],
    ['IronWorks', 'Iron Works'],
    ['ForbiddenPalace', 'Forbidden Palace'],
    ['MilitaryAcademy', 'Military Academy'],
    ['Pentagon', 'Pentagon'],
    ['WallStreet', 'Wall Street'],
    ['ApolloProgramme', 'Apollo Program'],
    ['StrategicMissileDefence', 'Strategic Missile Defense'],
    ['IntelligenceAgency', 'Intelligence Agency'],
    ['BattlefieldMedicine', 'Battlefield Medicine'],
    ['SecretPoliceHq', 'Secret Police HQ'],
  ] as const
).forEach(([name, text]) => {
  i18next.addResource('en', 'city', `Improvement.${name}.name`, text);
  i18next.addResource('en', 'wonder', `${name}.name`, text);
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
  'Improvement.Crater.name': 'Crater',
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
  // Our answer to a leader's peace, where it goes back on an alliance or a pact against them.
  'Civ3.peace-breaks_one':
    'Accept, and break our agreement with the {{nations}}',
  'Civ3.peace-breaks_other':
    'Accept, and break our agreements with the {{nations}}',
  // The same, where what we agree to is a leader's call for help in its war.
  'Civ3.peace-breaks.JoinWar_one':
    'Declare war, and break our agreement with the {{nations}}',
  'Civ3.peace-breaks.JoinWar_other':
    'Declare war, and break our agreements with the {{nations}}',
  'Civ3.peace-breaks.JoinWarWithGift_one':
    'Take the gold, declare war, and break our agreement with the {{nations}}',
  'Civ3.peace-breaks.JoinWarWithGift_other':
    'Take the gold, declare war, and break our agreements with the {{nations}}',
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
  // What a building or a small Wonder needs that only these rules ask for.
  'Civilopedia.condition.river-city': 'a city by a River',
  'Civilopedia.condition.waterside-city': 'a city on the coast or by a River',
  'Civilopedia.condition.civ3-spaceship.missing-part':
    'a spaceship still without this part',
  'Civilopedia.condition.civ3-wonder.armies-3': '3 armies',
  'Civilopedia.condition.civ3-wonder.many-cities':
    '7 to 18 cities, by the size of the world (10 on a Standard one)',
  'Civilopedia.condition.civ3-wonder.victorious-army':
    'an army that has won a battle',
  ...Object.fromEntries(
    ['WallStreet', 'StrategicMissileDefence', 'BattlefieldMedicine'].map(
      (wonder) => [
        `Civilopedia.rule.civ3-wonder.city.build.several.${wonder}.subject`,
        'Needs {{targets}} in 5 cities',
      ]
    )
  ),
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
  'Actions.Mobilise.title': 'Mobilize for war',
  'Actions.Mobilise.body':
    'Turn everything to making war? While a city builds a unit that fights, each tile it works that makes shields makes one more. But our cities can start only units and military buildings, and make half the culture. It lasts until we end a war with a peace, or an enemy of ours is destroyed. Mobilize?',
  'Actions.Mobilise.confirm': 'Mobilize',
  // Telling another civilization to get its units off our land.
  'Actions.TellToLeave.ask': `Ask the ${nation('player')} to leave our land`,
  'Actions.TellToLeave.ask-body': `The ${nation(
    'player'
  )} have units on our land. Ask them to leave? They’ll think a little less of us, and may not do it. If armed units of theirs are still here next turn, we can order them to go.`,
  'Actions.TellToLeave.ask-confirm': 'Ask them to leave',
  'Actions.TellToLeave.order': `Order the ${nation('player')} off our land`,
  'Actions.TellToLeave.order-body': `We have asked the ${nation(
    'player'
  )} to leave, and they still have armed units on our land. Order them off? They must leave or go to war with us, and they’ll think less of us for it.`,
  'Actions.TellToLeave.order-confirm': 'Order them off',
  'City.people.raze': 'Raze the city',
  'City.people.raze-body':
    'The city will be gone for good, and any Wonders in it with it. Half its people, rounded down, become captured Workers, and every civilization that knows us will think less of us. It can be razed only on the turn it was taken. Raze it?',
  'City.people.abandon': 'Abandon the city',
  'City.people.abandon-body':
    'Everybody will leave, and the city will be gone for good, with all that is built in it. Abandon it?',
  // The Resources report.
  'Resources.title': 'Resources',
  'Resources.about':
    'Each source our capital is joined to, by road, Harbor or Airport, supplies every city joined to it. One is enough to build with.',
  'Resources.none': 'We know of no resources yet.',
  'Resources.strategic': 'Strategic resources',
  'Resources.luxury': 'Luxuries',
  'Resources.resource': 'Resource',
  'Resources.sources': 'Sources',
  'Resources.remarks': 'Notes',
  'Resources.ranOut_one': '{{count, number}} deposit has run out',
  'Resources.ranOut_other': '{{count, number}} deposits have run out',
  'Resources.unjoined_one': '{{count, number}} not joined to our capital',
  'Resources.unjoined_other': '{{count, number}} not joined to our capital',
  'Resources.lent': '{{count, number}} lent',
  'Resources.borrowed': '{{count, number}} borrowed',
  // The Embassies and spies report.
  'Agents.title': 'Embassies and spies',
  'Agents.not-now': 'Agents can only be sent on our own turn.',
  'Agents.changed':
    'Things have changed since, so our agent has waited for another word from us.',
  'Agents.treasury': 'Treasury',
  'Agents.gold': '{{gold, number}} gold',
  'Agents.civilization': 'Civilization',
  'Agents.agent': 'Our agent there',
  'Agents.agent-none': 'None',
  'Agents.agent-diplomat': 'Diplomat',
  'Agents.agent-spy': 'Spy',
  'Agents.watching':
    'They caught our last spy, and are still on the lookout for another.',
  'Agents.cities': 'In their cities',
  'Agents.city': 'City',
  'Agents.city-missions': 'What can be done there',
  'Agents.nobody':
    'There is nobody we can send an agent to now. Establishing an embassy takes Writing, gold, and somebody we have met and are at peace with.',
  'Agents.option-sure': '{{- does}} for {{gold, number}} gold',
  'Agents.option-chance':
    '{{- does}} for {{gold, number}} gold ({{chance, number}}% chance)',
  'Agents.option-careful':
    '{{- caution}}: {{gold, number}} gold, {{chance, number}}% chance',
  'Agents.caution.immediately': 'At once',
  'Agents.caution.carefully': 'With care',
  'Agents.caution.safely': 'With great care',
  'Agents.mission.embassy.title': 'Establish an embassy',
  'Agents.mission.embassy.does': 'Establish it',
  'Agents.mission.embassy.about':
    'We see who leads them, what they know and whom they’re at peace with, and a diplomat can be sent on missions.',
  'Agents.mission.investigate.title': 'Investigate the city',
  'Agents.mission.investigate.does': 'Investigate',
  'Agents.mission.investigate.about': 'We see all of the city, as they do.',
  'Agents.mission.steal-technology.title': 'Steal an advance',
  'Agents.mission.steal-technology.does': 'Steal',
  'Agents.mission.steal-technology.about':
    'We learn something they know and we don’t. An agent who is caught may bring war.',
  'Agents.mission.steal-map.title': 'Steal their map',
  'Agents.mission.steal-map.does': 'Steal',
  'Agents.mission.steal-map.about':
    'We see all of the world that they have. An agent who is caught may bring war.',
  'Agents.mission.plant-spy.title': 'Plant a spy',
  'Agents.mission.plant-spy.does': 'Plant one',
  'Agents.mission.plant-spy.about':
    'A spy can do more than a diplomat, and stays there in a war. One who is caught may bring war.',
  'Agents.mission.steal-plans.title': 'Steal their plans',
  'Agents.mission.steal-plans.does': 'Steal',
  'Agents.mission.steal-plans.about':
    'We know where all of their units are, until this turn ends. An agent who is caught may bring war.',
  'Agents.mission.propaganda.title': 'Spread propaganda',
  'Agents.mission.propaganda.does': 'Spread it',
  'Agents.mission.propaganda.about':
    'The city may leave them and join us. It’s likelier the more its people think of our culture, and the less they do of their own government.',
  'Agents.mission.sabotage.title': 'Sabotage what it builds',
  'Agents.mission.sabotage.does': 'Sabotage',
  'Agents.mission.sabotage.about':
    'Half of the work done on what the city builds is lost. An agent who is caught may bring war.',
  'Agents.mission.expose-spy.title': 'Look for a spy of theirs',
  'Agents.mission.expose-spy.does': 'Look',
  'Agents.mission.expose-spy.about':
    'If they have a spy with us, we find out and send them home. An agent who is caught may bring war.',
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

// The name of the kind of thing at `path`, in the namespace it's named in.
const named = (path: string, ns: string, prefix = ''): string =>
    `$t(${prefix}{{${path}._}}.name, { "defaultValue": "{{${path}._}}", "ns": "${ns}" })`,
  by = named('by', 'unit'),
  structure = named('hit', 'world', 'Improvement.'),
  resource = named('resource', 'world', 'Feature.');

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
        'found',
        'Something in the way',
        `Our {{unit, unitName}} ran into a ${named(
          'found',
          'unit'
        )} of the ${nation('player')}, and stopped.`,
      ],
      [
        'found.unmet',
        'Something in the way',
        `Our {{unit, unitName}} ran into an unknown ${named(
          'found',
          'unit'
        )}, and stopped.`,
      ],
      [
        'zone-shot',
        'Fired upon',
        `An enemy ${by} fired on our {{unit, unitName}} as it passed.`,
      ],
      [
        'zone-shot.city',
        'Fired upon',
        'The coastal guns of {{- city, cityName}} fired on our {{unit, unitName}} as it passed.',
      ],
      [
        'resettled',
        'Forced resettlement',
        'As the new government begins, many of our people are moved out of our cities.',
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
      ['razed', 'City razed', '{{- city, cityName}} is no more.'],
      [
        'razed.workers',
        'City razed',
        '{{- city, cityName}} is no more. Workers taken from its people: {{count, number}}.',
      ],
      [
        'razed.theirs',
        'City razed',
        `The ${nation(
          'player'
        )} have razed {{- city, cityName}}, which they took from us.`,
      ],
      [
        'abandoned',
        'City abandoned',
        'Everybody has left {{- city, cityName}}.',
      ],
      [
        'captured',
        'Captured',
        'With nobody to defend them, we have captured the enemy’s {{unit, unitName}}.',
      ],
      [
        'captured.many',
        'Captured',
        'With nobody to defend them, we have captured {{count, number}} enemy units.',
      ],
      [
        'captured.theirs',
        'Captured',
        `An enemy ${by} has captured our {{unit, unitName}}, who had nobody to defend them.`,
      ],
      [
        'captured.theirs.many',
        'Captured',
        `With nobody to defend them, {{count, number}} of our units have been captured by an enemy ${by}.`,
      ],
      [
        'overrun',
        'Destroyed',
        'With nobody to defend it, we have destroyed the enemy’s {{unit, unitName}}.',
      ],
      [
        'overrun.many',
        'Destroyed',
        'With nobody to defend them, we have destroyed {{count, number}} enemy units.',
      ],
      [
        'overrun.theirs',
        'Destroyed',
        `An enemy ${by} has destroyed our {{unit, unitName}}, which had nobody to defend it.`,
      ],
      [
        'overrun.theirs.many',
        'Destroyed',
        `With nobody to defend them, {{count, number}} of our units have been destroyed by an enemy ${by}.`,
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
  'Civ3.ran-out.title': 'A resource of ours has run out',
  'Civ3.ran-out.body': `Our deposit of ${resource} here is used up, so it no longer supplies our cities. More has been found somewhere else in the world.`,
  'Civ3.ran-out.gone.title': 'A resource of ours has run out',
  'Civ3.ran-out.gone.body': `Our deposit of ${resource} here is used up, so it no longer supplies our cities.`,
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
  // How a mission of a diplomat's or a spy's went.
  'Civ3.agent.ours.not-sent.title': 'No agent was sent',
  'Civ3.agent.ours.not-sent.body': `Things have changed since we asked for one to go to the ${nation(
    'rival'
  )}. Nothing was spent.`,
  'Civ3.agent.ours.embassy.title': 'An embassy established',
  'Civ3.agent.ours.embassy.body': `We now have an embassy with the ${nation(
    'rival'
  )}.`,
  'Civ3.agent.ours.steal-technology.title': 'An advance stolen',
  'Civ3.agent.ours.steal-technology.body': `Our agent has stolen the secret of ${named(
    'advance',
    'science'
  )} from the ${nation('rival')}.`,
  'Civ3.agent.ours.steal-map.title': 'A map stolen',
  'Civ3.agent.ours.steal-map.body': `Our spy has sent us the map of the ${nation(
    'rival'
  )}.`,
  'Civ3.agent.ours.plant-spy.title': 'A spy planted',
  'Civ3.agent.ours.plant-spy.body': `We now have a spy with the ${nation(
    'rival'
  )}.`,
  'Civ3.agent.ours.steal-plans.title': 'Plans stolen',
  'Civ3.agent.ours.steal-plans.body': `Our spy has sent us the plans of the ${nation(
    'rival'
  )}: we know where all of their units are, until this turn ends.`,
  'Civ3.agent.ours.sabotage.title': 'Work sabotaged',
  'Civ3.agent.ours.sabotage.body': `Half of the work done on what {{- city, cityName}} builds is lost.`,
  'Civ3.agent.ours.expose-spy.title': 'A spy found',
  'Civ3.agent.ours.expose-spy.body': `The ${nation(
    'rival'
  )} had a spy with us. No longer.`,
  'Civ3.agent.ours.failed.title': 'Nothing came of it',
  'Civ3.agent.ours.failed.body': `Our agent with the ${nation(
    'rival'
  )} wasn’t caught, but came away with nothing.`,
  'Civ3.agent.ours.propaganda-failed.title': 'Nothing came of it',
  'Civ3.agent.ours.propaganda-failed.body': `The people of {{- city, cityName}} weren’t won over.`,
  'Civ3.agent.ours.expose-spy-failed.title': 'No spy found',
  'Civ3.agent.ours.expose-spy-failed.body': `We have found no spy of the ${nation(
    'rival'
  )}.`,
  'Civ3.agent.ours.caught.title': 'Our agent was caught',
  'Civ3.agent.ours.caught.body': `The ${nation(
    'rival'
  )} have caught our agent, and will remember it.`,
  'Civ3.agent.ours.plant-spy-caught.title': 'Our spy was caught',
  'Civ3.agent.ours.plant-spy-caught.body': `The ${nation(
    'rival'
  )} caught our spy on the way in, and are on the lookout for another.`,
  'Civ3.agent.theirs.caught.title': 'An agent caught',
  'Civ3.agent.theirs.caught.body': `We have caught an agent of the ${nation(
    'rival'
  )}.`,
  'Civ3.agent.theirs.embassy.title': 'A new embassy',
  'Civ3.agent.theirs.embassy.body': `The ${nation(
    'rival'
  )} have established an embassy with us.`,
  'Civ3.agent.theirs.expose-spy.title': 'Our spy was found',
  'Civ3.agent.theirs.expose-spy.body': `The ${nation(
    'rival'
  )} have found our spy, and sent them home.`,
  'Civ3.trespass.asked.title': 'Asked to leave',
  'Civ3.trespass.asked.body': `The ${nation(
    'player'
  )} ask us to take our units off their land. If armed units of ours stay, they may order them off.`,
  'Civ3.trespass.left.title': 'They have done as we asked',
  'Civ3.trespass.left.body': `The ${nation(
    'player'
  )} have taken every unit that could leave off our land.`,
  'Civ3.trespass.we-left.title': 'Our units have left',
  'Civ3.trespass.we-left.body': `Our units have left the land of the ${nation(
    'player'
  )}.`,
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
  'Civ3.demobilised.title': 'Mobilization over',
  'Civ3.demobilised.body':
    'We are mobilized for war no longer. Our cities can build anything again.',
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
  'Civ3.palace-moved.title': 'A new capital',
  'Civ3.palace-moved.body':
    '{{- from, cityName}} is no longer ours, so {{- city, cityName}} becomes our capital, with a Palace of its own.',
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
  'Civ3.vote.inconclusive.title': 'The United Nations vote',
  'Civ3.vote.inconclusive.body':
    'Nobody was elected: it takes more than half of the {{all, number}} votes.',
  'Civ3.vote.inconclusive.ours.title': 'The United Nations vote',
  'Civ3.vote.inconclusive.ours.body':
    'Nobody was elected: it takes more than half of the {{all, number}} votes, and we had {{won, number}}.',
  'Civ3.vote.inconclusive.most.title': 'The United Nations vote',
  'Civ3.vote.inconclusive.most.body': `Nobody was elected: it takes more than half of the {{all, number}} votes. The ${nation(
    'player'
  )} came closest, with {{won, number}}.`,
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
  'ChooseFromList.trespass.leave-or-fight.title': 'Ordered to leave',
  'ChooseFromList.trespass.leave-or-fight.body': `The ${nation(
    'data.player'
  )} order our units off their land. Do we take them off it, or go to war?`,
  'ChooseFromList.trespass.leave-or-fight.choice.false': 'Leave their land',
  'ChooseFromList.trespass.leave-or-fight.choice.true': 'Go to war',
  'ChoiceWindow.ChooseFromList.trespass.leave-or-fight.primary': '{{- choice}}',
  'ChooseFromList.research.free-advance.title': 'A free advance',
  'ChooseFromList.research.free-advance.body':
    'Our wise ones can teach us one advance at once. Which shall it be?',
  'ChooseFromList.research.free-advance.choice':
    '$t({{value._}}.name, { "defaultValue": "{{value._}}", "ns": "science" })',
  'ChoiceWindow.ChooseFromList.research.free-advance.primary':
    'Learn {{- choice}}',
  'ChooseFromList.city.raze.title': 'City captured',
  'ChooseFromList.city.raze.body':
    'We have captured {{- data.city, cityName}}. Do we keep it, or raze it? It can be razed until this turn ends, from its city screen.',
  'ChooseFromList.city.raze.choice.false': 'Keep the city',
  'ChooseFromList.city.raze.choice.true': 'Raze it',
  'ChoiceWindow.ChooseFromList.city.raze.primary': '{{- choice}}',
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
