import i18next from 'i18next';
import yieldMark from '@civ-clone/ui-protocol/yieldMark';

// A nation by the plural of its civilization, `player` being where it's found in what the text is given.
const nation = (path: string): string =>
    `$t(Generic.civilization-name.plural, { "civilization": "{{${path}.civilization._}}", "ns": "default" })`,
  religion = '$t(default:Religion.name.{{religion}})',
  done = '$t(city:Improvement.{{project}}.name)';

// What Civilization IV has that no game here had before it, by class name.

// Units, what only they can be told to do, what they’re doing then, and their promotions.
i18next.addResources('en', 'unit', {
  'Airship.name': 'Airship',
  'AntiTank.name': 'Anti-Tank',
  'AttackSubmarine.name': 'Attack Submarine',
  'Axeman.name': 'Axeman',
  'BallistaElephant.name': 'Ballista Elephant',
  'Bear.name': 'Bear',
  'Berserker.name': 'Berserker',
  'BuddhistMissionary.name': 'Buddhist Missionary',
  'CamelArcher.name': 'Camel Archer',
  'Cataphract.name': 'Cataphract',
  'ChoKoNu.name': 'Cho-Ko-Nu',
  'ChristianMissionary.name': 'Christian Missionary',
  'ConfucianMissionary.name': 'Confucian Missionary',
  'Cuirassier.name': 'Cuirassier',
  'DogSoldier.name': 'Dog Soldier',
  'EastIndiaman.name': 'East Indiaman',
  'FastWorker.name': 'Fast Workers',
  'GreatSpy.name': 'Great Spy',
  'Grenadier.name': 'Grenadier',
  'Gunship.name': 'Gunship',
  'HinduMissionary.name': 'Hindu Missionary',
  'Holkan.name': 'Holkan',
  'HorseArcher.name': 'Horse Archer',
  'IslamicMissionary.name': 'Islamic Missionary',
  'Janissary.name': 'Janissary',
  'JewishMissionary.name': 'Jewish Missionary',
  'Landsknecht.name': 'Landsknecht',
  'Lion.name': 'Lion',
  'Maceman.name': 'Maceman',
  'MachineGun.name': 'Machine Gun',
  'MobileArtillery.name': 'Mobile Artillery',
  'NavySEAL.name': 'Navy SEAL',
  'NumidianCavalry.name': 'Numidian Cavalry',
  'OromoWarrior.name': 'Oromo Warrior',
  'Panther.name': 'Panther',
  'Phalanx.name': 'Phalanx',
  'Praetorian.name': 'Praetorian',
  'Quechua.name': 'Quechua',
  'Redcoat.name': 'Redcoat',
  'SAMInfantry.name': 'SAM Infantry',
  'ShipOfTheLine.name': 'Ship of the Line',
  'Skirmisher.name': 'Skirmisher',
  'StealthDestroyer.name': 'Stealth Destroyer',
  'TaoistMissionary.name': 'Taoist Missionary',
  'Vulture.name': 'Vulture',
  'Wolf.name': 'Wolf',
  'WorkBoat.name': 'Work Boat',
  'Action.BoardShip.name': 'Board a ship',
  'Action.BombardCity.name': 'Bombard the walls',
  'Action.BuildCottage.name': 'Build a cottage',
  'Action.BuildFarm.name': 'Build a farm',
  'Action.BuildFishingBoats.name': 'Work the fishing grounds',
  'Action.BuildForestPreserve.name': 'Make a forest preserve',
  'Action.BuildFort.name': 'Build a fort',
  'Action.BuildLumbermill.name': 'Build a lumbermill',
  'Action.BuildOffshorePlatform.name': 'Build an offshore platform',
  'Action.BuildPasture.name': 'Build a pasture',
  'Action.BuildPlantation.name': 'Build a plantation',
  'Action.BuildQuarry.name': 'Build a quarry',
  'Action.BuildWatermill.name': 'Build a watermill',
  'Action.BuildWell.name': 'Build a well',
  'Action.BuildWhalingBoats.name': 'Work the whaling grounds',
  'Action.BuildWindmill.name': 'Build a windmill',
  'Action.BuildWinery.name': 'Build a winery',
  'Action.BuildWorkshop.name': 'Build a workshop',
  'Action.ConstructBuilding.name': 'Construct a building',
  'Action.DiscoverAdvance.name': 'Discover an advance',
  'Action.DiscoverAdvance.label':
    'Discover $t({{action.advance._}}.name, { "defaultValue": "{{action.advance._}}", "ns": "science" })',
  'Action.LeadUnit.name': 'Lead a unit',
  'Action.RemoveForest.name': 'Chop down the forest',
  'Action.RemoveJungle.name': 'Clear the jungle',
  'Action.ScrubFallout.name': 'Scrub the fallout',
  'Improvement.AccuracyPromotion.name': 'Accuracy',
  'Improvement.AmbushPromotion.name': 'Ambush',
  'Improvement.AmphibiousPromotion.name': 'Amphibious',
  'Improvement.BarrageIIIPromotion.name': 'Barrage III',
  'Improvement.BarrageIIPromotion.name': 'Barrage II',
  'Improvement.BarrageIPromotion.name': 'Barrage I',
  'Improvement.BlitzPromotion.name': 'Blitz',
  'Improvement.ChargePromotion.name': 'Charge',
  'Improvement.CityGarrisonIIIPromotion.name': 'City Garrison III',
  'Improvement.CityGarrisonIIPromotion.name': 'City Garrison II',
  'Improvement.CityGarrisonIPromotion.name': 'City Garrison I',
  'Improvement.CityRaiderIIIPromotion.name': 'City Raider III',
  'Improvement.CityRaiderIIPromotion.name': 'City Raider II',
  'Improvement.CityRaiderIPromotion.name': 'City Raider I',
  'Improvement.CombatIVPromotion.name': 'Combat IV',
  'Improvement.CombatVIPromotion.name': 'Combat VI',
  'Improvement.CombatVPromotion.name': 'Combat V',
  'Improvement.CommandoPromotion.name': 'Commando',
  'Improvement.CoverPromotion.name': 'Cover',
  'Improvement.DrillIIIPromotion.name': 'Drill III',
  'Improvement.DrillIIPromotion.name': 'Drill II',
  'Improvement.DrillIPromotion.name': 'Drill I',
  'Improvement.DrillIVPromotion.name': 'Drill IV',
  'Improvement.FlankingIIPromotion.name': 'Flanking II',
  'Improvement.FlankingIPromotion.name': 'Flanking I',
  'Improvement.FormationPromotion.name': 'Formation',
  'Improvement.GuerillaIIIPromotion.name': 'Guerrilla III',
  'Improvement.GuerillaIIPromotion.name': 'Guerrilla II',
  'Improvement.GuerillaIPromotion.name': 'Guerrilla I',
  'Improvement.InterceptionIIPromotion.name': 'Interception II',
  'Improvement.InterceptionIPromotion.name': 'Interception I',
  'Improvement.LeadByWarlordPromotion.name': 'Led by a Warlord',
  'Improvement.LeadershipPromotion.name': 'Leadership',
  'Improvement.MarchPromotion.name': 'March',
  'Improvement.MedicIIIPromotion.name': 'Medic III',
  'Improvement.MedicIIPromotion.name': 'Medic II',
  'Improvement.MedicIPromotion.name': 'Medic I',
  'Improvement.MoralePromotion.name': 'Morale',
  'Improvement.NavigationIIPromotion.name': 'Navigation II',
  'Improvement.NavigationIPromotion.name': 'Navigation I',
  'Improvement.PinchPromotion.name': 'Pinch',
  'Improvement.RangeIIPromotion.name': 'Range II',
  'Improvement.RangeIPromotion.name': 'Range I',
  'Improvement.ShockPromotion.name': 'Shock',
  'Improvement.TacticsPromotion.name': 'Tactics',
  'Improvement.WoodsmanIIIPromotion.name': 'Woodsman III',
  'Improvement.WoodsmanIIPromotion.name': 'Woodsman II',
  'Improvement.WoodsmanIPromotion.name': 'Woodsman I',
  'Busy.BuildingCamp.name': 'Building a camp',
  'Busy.BuildingCamp.icon': 'C',
  'Busy.BuildingCottage.name': 'Building a cottage',
  'Busy.BuildingCottage.icon': 'C',
  'Busy.BuildingFarm.name': 'Building a farm',
  'Busy.BuildingFarm.icon': 'I',
  'Busy.BuildingFishingBoats.name': 'Working the fishing grounds',
  'Busy.BuildingFishingBoats.icon': 'F',
  'Busy.BuildingForestPreserve.name': 'Making a forest preserve',
  'Busy.BuildingForestPreserve.icon': 'P',
  'Busy.BuildingFort.name': 'Building a fort',
  'Busy.BuildingFort.icon': 'F',
  'Busy.BuildingLumbermill.name': 'Building a lumbermill',
  'Busy.BuildingLumbermill.icon': 'L',
  'Busy.BuildingOffshorePlatform.name': 'Building an offshore platform',
  'Busy.BuildingOffshorePlatform.icon': 'O',
  'Busy.BuildingPasture.name': 'Building a pasture',
  'Busy.BuildingPasture.icon': 'P',
  'Busy.BuildingPlantation.name': 'Building a plantation',
  'Busy.BuildingPlantation.icon': 'P',
  'Busy.BuildingQuarry.name': 'Building a quarry',
  'Busy.BuildingQuarry.icon': 'Q',
  'Busy.BuildingWatermill.name': 'Building a watermill',
  'Busy.BuildingWatermill.icon': 'W',
  'Busy.BuildingWell.name': 'Building a well',
  'Busy.BuildingWell.icon': 'W',
  'Busy.BuildingWhalingBoats.name': 'Working the whaling grounds',
  'Busy.BuildingWhalingBoats.icon': 'F',
  'Busy.BuildingWindmill.name': 'Building a windmill',
  'Busy.BuildingWindmill.icon': 'W',
  'Busy.BuildingWinery.name': 'Building a winery',
  'Busy.BuildingWinery.icon': 'W',
  'Busy.BuildingWorkshop.name': 'Building a workshop',
  'Busy.BuildingWorkshop.icon': 'K',
  'Busy.RemovingForest.name': 'Chopping down the forest',
  'Busy.RemovingForest.icon': 'C',
  'Busy.RemovingJungle.name': 'Clearing the jungle',
  'Busy.RemovingJungle.icon': 'C',
  'Busy.ScrubbingFallout.name': 'Scrubbing the fallout',
  'Busy.ScrubbingFallout.icon': 'S',
});

// Advances.
i18next.addResources('en', 'science', {
  'Aesthetics.name': 'Aesthetics',
  'Agriculture.name': 'Agriculture',
  'AnimalHusbandry.name': 'Animal Husbandry',
  'Archery.name': 'Archery',
  'Artillery.name': 'Artillery',
  'AssemblyLine.name': 'Assembly Line',
  'Biology.name': 'Biology',
  'Calendar.name': 'Calendar',
  'CivilService.name': 'Civil Service',
  'Compass.name': 'Compass',
  'Composites.name': 'Composites',
  'Constitution.name': 'Constitution',
  'DivineRight.name': 'Divine Right',
  'Drama.name': 'Drama',
  'FiberOptics.name': 'Fiber Optics',
  'Fishing.name': 'Fishing',
  'Fusion.name': 'Fusion',
  'Guilds.name': 'Guilds',
  'Hunting.name': 'Hunting',
  'Industrialism.name': 'Industrialism',
  'Liberalism.name': 'Liberalism',
  'Machinery.name': 'Machinery',
  'MassMedia.name': 'Mass Media',
  'Meditation.name': 'Meditation',
  'MetalCasting.name': 'Metal Casting',
  'MilitaryScience.name': 'Military Science',
  'Mining.name': 'Mining',
  'Music.name': 'Music',
  'Optics.name': 'Optics',
  'Paper.name': 'Paper',
  'Priesthood.name': 'Priesthood',
  'Rifling.name': 'Rifling',
  'Sailing.name': 'Sailing',
  'Superconductors.name': 'Superconductors',
});

// Buildings, the national Wonders among them, which the game counts as buildings too.
i18next.addResources('en', 'city', {
  'Improvement.Academy.name': 'Academy',
  'Improvement.Apothecary.name': 'Apothecary',
  'Improvement.AssemblyPlant.name': 'Assembly Plant',
  'Improvement.BallCourt.name': 'Ball Court',
  'Improvement.Baray.name': 'Baray',
  'Improvement.BombShelters.name': 'Bomb Shelters',
  'Improvement.BroadcastTower.name': 'Broadcast Tower',
  'Improvement.BuddhistMonastery.name': 'Buddhist Monastery',
  'Improvement.BuddhistStupa.name': 'Buddhist Stupa',
  'Improvement.BuddhistTemple.name': 'Buddhist Temple',
  'Improvement.Bunker.name': 'Bunker',
  'Improvement.Castle.name': 'Castle',
  'Improvement.ChristianCathedral.name': 'Christian Cathedral',
  'Improvement.ChristianMonastery.name': 'Christian Monastery',
  'Improvement.ChristianTemple.name': 'Christian Temple',
  'Improvement.Citadel.name': 'Citadel',
  'Improvement.ConfucianAcademy.name': 'Confucian Academy',
  'Improvement.ConfucianMonastery.name': 'Confucian Monastery',
  'Improvement.ConfucianTemple.name': 'Confucian Temple',
  'Improvement.Cothon.name': 'Cothon',
  'Improvement.CultureProcess.name': 'Culture',
  'Improvement.CustomsHouse.name': 'Customs House',
  'Improvement.Dike.name': 'Dike',
  'Improvement.Drydock.name': 'Drydock',
  'Improvement.Dun.name': 'Dun',
  'Improvement.Feitoria.name': 'Feitoria',
  'Improvement.Forge.name': 'Forge',
  'Improvement.Forum.name': 'Forum',
  'Improvement.Garden.name': 'Garden',
  'Improvement.Ger.name': 'Ger',
  'Improvement.GlobeTheatre.name': 'Globe Theatre',
  'Improvement.Grocer.name': 'Grocer',
  'Improvement.Hammam.name': 'Hammam',
  'Improvement.Hermitage.name': 'Hermitage',
  'Improvement.HinduMandir.name': 'Hindu Mandir',
  'Improvement.HinduMonastery.name': 'Hindu Monastery',
  'Improvement.HinduTemple.name': 'Hindu Temple',
  'Improvement.Hippodrome.name': 'Hippodrome',
  'Improvement.Ikhanda.name': 'Ikhanda',
  'Improvement.IndustrialPark.name': 'Industrial Park',
  // A project, as the Apollo Programme is, which Civilization III has a building for.
  'Improvement.Internet.name': 'The Internet',
  // Other games have it too, as a wonder: the same words, as these come first.
  'Improvement.ManhattanProject.name': 'Manhattan Project',
  'Improvement.StrategicDefenceInitiative.name': 'SDI',
  'Improvement.Ironworks.name': 'Ironworks',
  'Improvement.IslamicMonastery.name': 'Islamic Monastery',
  'Improvement.IslamicMosque.name': 'Islamic Mosque',
  'Improvement.IslamicTemple.name': 'Islamic Temple',
  'Improvement.Jail.name': 'Jail',
  'Improvement.JewishMonastery.name': 'Jewish Monastery',
  'Improvement.JewishSynagogue.name': 'Jewish Synagogue',
  'Improvement.JewishTemple.name': 'Jewish Temple',
  'Improvement.Laboratory.name': 'Laboratory',
  'Improvement.Levee.name': 'Levee',
  'Improvement.Lighthouse.name': 'Lighthouse',
  'Improvement.Madrassa.name': 'Madrassa',
  'Improvement.Mall.name': 'Mall',
  'Improvement.Mausoleum.name': 'Mausoleum',
  'Improvement.Mint.name': 'Mint',
  'Improvement.MoaiStatues.name': 'Moai Statues',
  'Improvement.MtRushmore.name': 'Mt. Rushmore',
  'Improvement.NationalEpic.name': 'National Epic',
  'Improvement.NationalPark.name': 'National Park',
  'Improvement.Obelisk.name': 'Obelisk',
  'Improvement.Observatory.name': 'Observatory',
  'Improvement.Odeon.name': 'Odeon',
  'Improvement.OxfordUniversity.name': 'Oxford University',
  'Improvement.Pavilion.name': 'Pavilion',
  'Improvement.Rathaus.name': 'Rathaus',
  'Improvement.RedCross.name': 'Red Cross',
  'Improvement.ResearchInstitute.name': 'Research Institute',
  'Improvement.ResearchProcess.name': 'Research',
  'Improvement.SacrificialAltar.name': 'Sacrificial Altar',
  'Improvement.Salon.name': 'Salon',
  'Improvement.ScotlandYard.name': 'Scotland Yard',
  'Improvement.SecurityBureau.name': 'Security Bureau',
  'Improvement.Seowon.name': 'Seowon',
  'Improvement.ShalePlant.name': 'Shale Plant',
  'Improvement.Stable.name': 'Stable',
  'Improvement.Stele.name': 'Stele',
  'Improvement.TaoistMonastery.name': 'Taoist Monastery',
  'Improvement.TaoistPagoda.name': 'Taoist Pagoda',
  'Improvement.TaoistTemple.name': 'Taoist Temple',
  'Improvement.Terrace.name': 'Terrace',
  'Improvement.Theatre.name': 'Theater',
  'Improvement.TotemPole.name': 'Totem Pole',
  'Improvement.TradingPost.name': 'Trading Post',
  'Improvement.WestPoint.name': 'West Point',
  'Improvement.Ziggurat.name': 'Ziggurat',
});

// Wonders, and the national ones, which a notice may ask for by this.
i18next.addResources('en', 'wonder', {
  'AluminumCo.name': 'Aluminum Co.',
  'AngkorWat.name': 'Angkor Wat',
  'ApostolicPalace.name': 'Apostolic Palace',
  'Broadway.name': 'Broadway',
  'CerealMills.name': 'Cereal Mills',
  'ChichenItza.name': 'Chichen Itza',
  'ChurchOfTheNativity.name': 'Church of the Nativity',
  'CivilizedJewelersInc.name': 'Civilized Jewelers, Inc.',
  'CreativeConstructions.name': 'Creative Constructions',
  'CristoRedentor.name': 'Cristo Redentor',
  'DaiMiao.name': 'Dai Miao',
  'GlobeTheatre.name': 'Globe Theatre',
  'GreatLighthouse.name': 'Great Lighthouse',
  'Hermitage.name': 'Hermitage',
  'Hollywood.name': 'Hollywood',
  'Ironworks.name': 'Ironworks',
  'KashiVishwanath.name': 'Kashi Vishwanath',
  'KongMiao.name': 'Kong Miao',
  'Kremlin.name': 'Kremlin',
  'Mahabodhi.name': 'Mahabodhi',
  'MasjidAlHaram.name': 'Masjid al-Haram',
  'MausoleumOfMaussollos.name': 'Mausoleum of Maussollos',
  'MiningInc.name': 'Mining, Inc.',
  'MoaiStatues.name': 'Moai Statues',
  'MtRushmore.name': 'Mt. Rushmore',
  'NationalEpic.name': 'National Epic',
  'NationalPark.name': 'National Park',
  'NotreDame.name': 'Notre Dame',
  'OxfordUniversity.name': 'Oxford University',
  'Parthenon.name': 'Parthenon',
  'RedCross.name': 'Red Cross',
  'RockNRoll.name': 'Rock ’n’ Roll',
  'ShwedagonPaya.name': 'Shwedagon Paya',
  'SidsSushiCo.name': 'Sid’s Sushi Co.',
  'SpaceElevator.name': 'Space Elevator',
  'SpiralMinaret.name': 'Spiral Minaret',
  'StandardEthanol.name': 'Standard Ethanol',
  'TajMahal.name': 'Taj Mahal',
  'TempleOfSolomon.name': 'Temple of Solomon',
  'ThreeGorgesDam.name': 'Three Gorges Dam',
  'UniversityOfSankore.name': 'University of Sankore',
  'Versailles.name': 'Versailles',
  'WestPoint.name': 'West Point',
});

// Levels.
i18next.addResources('en', 'difficulty', {
  'Immortal.name': 'Immortal',
  'Noble.name': 'Noble',
  'Settler.name': 'Settler',
});

// Terrain, resources and what Workers build.
i18next.addResources('en', 'world', {
  'Ice.name': 'Ice',
  'Feature.Banana.name': 'Bananas',
  'Feature.Clam.name': 'Clams',
  'Feature.Copper.name': 'Copper',
  'Feature.Corn.name': 'Corn',
  'Feature.Crab.name': 'Crabs',
  'Feature.Deer.name': 'Deer',
  'Feature.Fallout.name': 'Fallout',
  'Feature.FloodPlains.name': 'Flood Plains',
  'Feature.Forest.name': 'Forest',
  'Feature.Hill.name': 'Hills',
  'Feature.HitMovies.name': 'Hit Movies',
  'Feature.HitMusicals.name': 'Hit Musicals',
  'Feature.HitSingles.name': 'Hit Singles',
  'Feature.Jungle.name': 'Jungle',
  'Feature.Marble.name': 'Marble',
  'Feature.Pig.name': 'Pigs',
  'Feature.Rice.name': 'Rice',
  'Feature.SeaIce.name': 'Ice',
  'Feature.Sheep.name': 'Sheep',
  'Feature.Silver.name': 'Silver',
  'Feature.Stone.name': 'Stone',
  'Improvement.Cottage.name': 'Cottage',
  'Improvement.Farm.name': 'Farm',
  'Improvement.FishingBoats.name': 'Fishing Boats',
  'Improvement.ForestPreserve.name': 'Forest Preserve',
  'Improvement.Fort.name': 'Fort',
  'Improvement.Hamlet.name': 'Hamlet',
  'Improvement.Lumbermill.name': 'Lumbermill',
  'Improvement.OffshorePlatform.name': 'Offshore Platform',
  'Improvement.Pasture.name': 'Pasture',
  'Improvement.Plantation.name': 'Plantation',
  'Improvement.Quarry.name': 'Quarry',
  'Improvement.Town.name': 'Town',
  'Improvement.Village.name': 'Village',
  'Improvement.Watermill.name': 'Watermill',
  'Improvement.Well.name': 'Well',
  'Improvement.WhalingBoats.name': 'Whaling Boats',
  'Improvement.Windmill.name': 'Windmill',
  'Improvement.Winery.name': 'Winery',
  'Improvement.Workshop.name': 'Workshop',
});

i18next.addResources('en', 'yield', {
  'Espionage.name': 'Espionage',
});

i18next.addResources('en', 'default', {
  // What a city makes into something else for as long as it's left to it.
  'City.Build.Held.waiting.civ4-processes.city.hold.capitalization':
    'For as long as you like',
  'City.Build.Held.cannot-complete.civ4-processes.city.hold.capitalization':
    'Never completes: it goes on for as long as you like',
  'City.Build.Held.purchase.civ4-processes.city.hold.capitalization':
    '{{- item}} never completes, so it can’t be bought.',
  // How a leader feels about the player.
  'Attitude.Friendly': 'Friendly',
  'Attitude.Pleased': 'Pleased',
  'Attitude.Cautious': 'Cautious',
  'Attitude.Annoyed': 'Annoyed',
  'Attitude.Furious': 'Furious',
  // Its citizens who work at something no other game's do.
  'City.Specialist.Artist': 'Artist',
  'City.Specialist.Citizen': 'Citizen',
  'City.Specialist.Engineer': 'Engineer',
  'City.Specialist.Merchant': 'Merchant',
  'City.Specialist.Priest': 'Priest',
  'City.Specialist.SpySpecialist': 'Spy',
});

// What each part of the score counts, under its rules (`scoreContext`), each named before that as `page-civ3`'s are.
i18next.addResources('en', 'default', {
  'CivilizationScoreReport.term.citizens': 'Citizens',
  'CivilizationScoreReport.term.citizens.detail_civ4':
    'Your share of all the people the world could feed: 5,000 for the whole of it',
  'CivilizationScoreReport.term.land': 'Land',
  'CivilizationScoreReport.term.land.detail_civ4':
    'Your share of all the land there is: 2,000 for the whole of it',
  'CivilizationScoreReport.term.advances': 'Advances',
  'CivilizationScoreReport.term.advances.detail_civ4':
    'Your share of all there is to learn, later advances counting for more: 2,000 for the whole of it',
  'CivilizationScoreReport.term.wonders': 'Wonders',
  'CivilizationScoreReport.term.wonders.detail_civ4':
    'Your share of every Wonder there is, national ones included: 1,000 for them all',
});

// How a player governs: the Civics and State religion windows, and the orders a city's people are given.
i18next.addResources('en', 'default', {
  'Actions.AdoptCivics.title': 'Change civics',
  'Civ4.lead.title': 'Lead which unit?',
  // What a leader comes to us with, each by the rules' own name for it.
  'Civ4.approach.AskForHelp': 'The {{nation}} ask us to give them {{wants}}',
  'Civ4.approach.CivicPressure': 'The {{nation}} ask us to adopt {{wants}}',
  'Civ4.approach.DemandTribute': 'The {{nation}} demand {{wants}} from us',
  'Civ4.approach.GiveHelp':
    'The {{nation}} would give us {{gives}}, for nothing in return',
  'Civ4.approach.JoinWar':
    'The {{nation}} ask us to join their war against the {{wants}}',
  'Civ4.approach.OpenBorders':
    'The {{nation}} offer to open their borders to us, if we open ours to them',
  'Civ4.approach.ReligionPressure':
    'The {{nation}} ask us to make {{wants}} our state religion',
  'Civ4.approach.StopTrading':
    'The {{nation}} ask us to call off all our agreements with the {{wants}}',
  'Civ4.approach.TradeMap': 'The {{nation}} offer us {{gives}} for {{wants}}',
  'Civ4.approach.TradeTech': 'The {{nation}} offer us {{gives}} for {{wants}}',
  'Civ4.approach.item.MapsTerm': 'a map of all they know',
  'Civ4.approach.item.MapsTerm_ours': 'a map of all we know',
  'Civ4.approach.item.gold_one': '{{count, number}} gold',
  'Civ4.approach.item.gold_other': '{{count, number}} gold',
  'Civ4.approach.anarchy_one':
    'It would bring us {{count, number}} turn of Anarchy.',
  'Civ4.approach.anarchy_other':
    'It would bring us {{count, number}} turns of Anarchy.',
  'Civ4.approach.give-in': 'Give in',
  'Civ4.approach.heading': 'A visit from the {{nation}}',
  'Civ4.approach.may-be-war': 'If we refuse, it may come to war.',
  'Civ4.approach.refuse': 'Refuse',
  'Civ4.approach.silence-refuses':
    'If we say nothing by the end of our turn, they’ll take it for a refusal.',
  'Civ4.lead.hurt': '{{unit}}, at {{left}} of its strength',
  'Civics.title': 'Civics',
  'Civics.civic': 'Civic',
  'Civics.does': 'What it does',
  'Civics.upkeep': 'Upkeep',
  'Civics.gold': '{{count, number}} gold',
  'Civics.standing': 'Standing',
  'Civics.now': 'In force',
  'Civics.chosen': 'Chosen',
  'Civics.going': 'Would end',
  'Civics.needs': 'Needs {{advance}}',
  'Civics.about':
    'Choose a civic to take up in place of the one in force. Several changed at once make one revolution.',
  'Civics.total': 'Upkeep each turn',
  'Civics.nothing': 'Nothing in particular',
  'Civics.not-now': 'This can only be changed on our own turn.',
  'Civics.anarchy_one':
    'Our people are in Anarchy for {{count, number}} more turn.',
  'Civics.anarchy_other':
    'Our people are in Anarchy for {{count, number}} more turns.',
  'Civics.settling_one': 'We can change this again next turn.',
  'Civics.settling_other':
    'We can change this again in {{count, number}} turns.',
  'Civics.revolt': 'Start a revolution',
  'Civics.revolt-title': 'Start a revolution?',
  'Civics.revolt-body_zero': 'We take up {{civics}}, with no Anarchy.',
  'Civics.revolt-body_one':
    'We take up {{civics}}. There will be {{count, number}} turn of Anarchy, when our cities make nothing.',
  'Civics.revolt-body_other':
    'We take up {{civics}}. There will be {{count, number}} turns of Anarchy, when our cities make nothing.',
  'Civics.changed': 'What we could choose has changed since. Choose again.',
  'Civics.kind.Government': 'Government',
  'Civics.kind.Legal': 'Legal',
  'Civics.kind.Labor': 'Labor',
  'Civics.kind.Economy': 'Economy',
  'Civics.kind.Religion': 'Religion',
  'Civics.name.Despotism': 'Despotism',
  'Civics.name.HereditaryRule': 'Hereditary Rule',
  'Civics.name.Representation': 'Representation',
  'Civics.name.PoliceState': 'Police State',
  'Civics.name.UniversalSuffrage': 'Universal Suffrage',
  'Civics.name.Barbarism': 'Barbarism',
  'Civics.name.Vassalage': 'Vassalage',
  'Civics.name.Bureaucracy': 'Bureaucracy',
  'Civics.name.Nationhood': 'Nationhood',
  'Civics.name.FreeSpeech': 'Free Speech',
  'Civics.name.Tribalism': 'Tribalism',
  'Civics.name.Slavery': 'Slavery',
  'Civics.name.Serfdom': 'Serfdom',
  'Civics.name.CasteSystem': 'Caste System',
  'Civics.name.Emancipation': 'Emancipation',
  'Civics.name.Decentralization': 'Decentralization',
  'Civics.name.Mercantilism': 'Mercantilism',
  'Civics.name.FreeMarket': 'Free Market',
  'Civics.name.StateProperty': 'State Property',
  'Civics.name.Environmentalism': 'Environmentalism',
  'Civics.name.Paganism': 'Paganism',
  'Civics.name.OrganizedReligion': 'Organized Religion',
  'Civics.name.Theocracy': 'Theocracy',
  'Civics.name.Pacifism': 'Pacifism',
  'Civics.name.FreeReligion': 'Free Religion',
  // Each thing a civic does, by the tables' name for it.
  'Civics.effect.happyPerMilitaryUnit':
    '+{{amount}} happiness for each military unit in a city',
  'Civics.effect.largestCityHappiness':
    '+{{amount}} happiness in our largest cities',
  'Civics.effect.specialistExtraCommerces.research':
    '+{{amount}} research from each specialist',
  'Civics.effect.militaryProductionModifier':
    '{{amount}}% faster military units',
  'Civics.effect.warWearinessModifier': '{{amount}}% war weariness',
  'Civics.effect.hurrys.Gold': 'Builds can be finished with gold',
  'Civics.effect.hurrys.Population': 'Builds can be finished with citizens',
  'Civics.effect.improvementYieldChanges.Town.production':
    '+{{amount}} production from each Town',
  'Civics.effect.improvementYieldChanges.Town.commerce':
    '+{{amount}} commerce from each Town',
  'Civics.effect.improvementYieldChanges.Workshop.production':
    '+{{amount}} production from each Workshop',
  'Civics.effect.improvementYieldChanges.Workshop.food':
    '+{{amount}} food from each Workshop',
  'Civics.effect.improvementYieldChanges.Watermill.food':
    '+{{amount}} food from each Watermill',
  'Civics.effect.improvementYieldChanges.ForestPreserve.commerce':
    '+{{amount}} commerce from each Forest Preserve',
  'Civics.effect.improvementYieldChanges.Windmill.commerce':
    '+{{amount}} commerce from each Windmill',
  'Civics.effect.freeExperience': 'New units start with {{amount}} experience',
  'Civics.effect.baseFreeUnits': '{{amount}} more units free of upkeep',
  'Civics.effect.freeUnitsPopulationPercent':
    'And {{amount}} more for every 100 citizens',
  'Civics.effect.capitalYieldModifiers.production':
    '+{{amount}}% production in the capital',
  'Civics.effect.capitalYieldModifiers.commerce':
    '+{{amount}}% commerce in the capital',
  'Civics.effect.maxConscript': 'Up to {{amount}} citizens drafted each turn',
  'Civics.effect.commerceModifiers.espionage': '+{{amount}}% espionage',
  'Civics.effect.commerceModifiers.culture': '+{{amount}}% culture',
  'Civics.effect.commerceModifiers.research': '+{{amount}}% research',
  'Civics.effect.buildingHappinessChanges.Barracks':
    '+{{amount}} happiness from Barracks',
  'Civics.effect.workerSpeedModifier': 'Workers build {{amount}}% faster',
  'Civics.effect.specialistValids.Artist': 'Any number of Artists',
  'Civics.effect.specialistValids.Scientist': 'Any number of Scientists',
  'Civics.effect.specialistValids.Merchant': 'Any number of Merchants',
  'Civics.effect.improvementUpgradeRateModifier':
    'Cottages, Hamlets and Villages grow {{amount}}% faster',
  'Civics.effect.civicPercentAnger':
    'People of civilizations without it are unhappy',
  'Civics.effect.freeSpecialist': '{{amount}} free specialist in each city',
  'Civics.effect.noForeignTrade': 'No trade routes with other civilizations',
  'Civics.effect.tradeRoutes': '+{{amount}} trade route in each city',
  'Civics.effect.distanceMaintenanceModifier':
    '{{amount}}% maintenance for distance from the capital',
  'Civics.effect.yieldModifiers.production': '+{{amount}}% production',
  'Civics.effect.extraHealth': '+{{amount}} health in each city',
  'Civics.effect.buildingHealthChanges.PublicTransportation':
    '+{{amount}} health from Public Transportation',
  'Civics.effect.stateReligion': 'Has a state religion',
  'Civics.effect.stateReligionBuildingProductionModifier':
    'Buildings {{amount}}% faster in cities with the state religion',
  'Civics.effect.specialBuildingNotRequireds.Monastery':
    'Missionaries can be trained without a Monastery',
  'Civics.effect.noNonStateReligionSpread':
    'No religion but the state’s spreads in our cities',
  'Civics.effect.stateReligionFreeExperience':
    'New units start with {{amount}} experience in cities with the state religion',
  'Civics.effect.stateReligionGreatPeopleRateModifier':
    'Great people {{amount}}% sooner in cities with the state religion',
  'Civics.effect.goldPerMilitaryUnit':
    '{{amount}} gold of upkeep for each military unit',
  'Civics.effect.nonStateReligionHappiness':
    '+{{amount}} happiness for each religion in a city',
  // The state's religion.
  'StateReligion.title': 'State religion',
  'StateReligion.religion': 'Religion',
  'StateReligion.cities': 'Our cities with it',
  'StateReligion.state': 'Our state’s religion',
  'StateReligion.none': 'None',
  'StateReligion.about':
    'A city with our state’s religion is happier. Leaders think better of those who share theirs, and worse of those who don’t.',
  'StateReligion.not-allowed': 'Our civics have no state religion.',
  'StateReligion.nowhere': 'There is no religion in any of our cities yet.',
  'StateReligion.drop': 'Have no state religion',
  'StateReligion.confirm': 'Change it',
  'StateReligion.adopt-title': 'Take up {{religion}}?',
  'StateReligion.drop-title': 'Have no state religion?',
  'StateReligion.change-body_zero': 'There will be no Anarchy.',
  'StateReligion.change-body_one':
    'There will be {{count, number}} turn of Anarchy, when our cities make nothing.',
  'StateReligion.change-body_other':
    'There will be {{count, number}} turns of Anarchy, when our cities make nothing.',
  'City.people.hurry-body_civ4_one':
    'A citizen will be lost for good, and another will be unhappy about it for about 10 turns. Finish the build?',
  'City.people.hurry-body_civ4_other':
    '{{count, number}} citizens will be lost for good, and another will be unhappy about it for about 10 turns. Finish the build?',
  'City.people.draft-body_civ4':
    'The city loses people to make a {{unit}}, and some of the rest will be unhappy about it for about 10 turns. Draft one?',
});

// What its rules tell a player (`rules-civ4`'s notifications).
i18next.addResources('en', 'notification', {
  'Civ4.anarchy-over.title': 'Anarchy over',
  'Civ4.anarchy-over.body': 'Our people are governed again.',
  'Civ4.council.head.chosen.ours.title':
    '$t(default:Civ4.council.name.{{council}})',
  'Civ4.council.head.chosen.ours.body': `We’re elected to head it, with {{count, number}} votes: we’ll choose what’s put to the vote.`,
  'Civ4.council.head.chosen.ours.body_one': `We’re elected to head it, with {{count, number}} vote: we’ll choose what’s put to the vote.`,
  'Civ4.council.head.chosen.title': '$t(default:Civ4.council.name.{{council}})',
  'Civ4.council.head.chosen.body': `The ${nation(
    'player'
  )} are elected to head it, with {{count, number}} votes: they’ll choose what’s put to the vote.`,
  'Civ4.council.head.chosen.body_one': `The ${nation(
    'player'
  )} are elected to head it, with {{count, number}} vote: they’ll choose what’s put to the vote.`,
  'Civ4.council.head.short.ours.title':
    '$t(default:Civ4.council.name.{{council}})',
  'Civ4.council.head.short.ours.body': `Nobody is elected to head it. We came first, with {{count, number}} votes, when it takes {{needed, number}}.`,
  'Civ4.council.head.short.ours.body_one': `Nobody is elected to head it. We came first, with {{count, number}} vote, when it takes {{needed, number}}.`,
  'Civ4.council.head.short.title': '$t(default:Civ4.council.name.{{council}})',
  'Civ4.council.head.short.body': `Nobody is elected to head it. The ${nation(
    'player'
  )} came first, with {{count, number}} votes, when it takes {{needed, number}}.`,
  'Civ4.council.head.short.body_one': `Nobody is elected to head it. The ${nation(
    'player'
  )} came first, with {{count, number}} vote, when it takes {{needed, number}}.`,
  'Civ4.council.head.nobody.title': '$t(default:Civ4.council.name.{{council}})',
  'Civ4.council.head.nobody.body': `Nobody is elected to head it, as nobody has any votes.`,
  'Civ4.council.leader.chosen.ours.title':
    '$t(default:Civ4.council.name.{{council}})',
  'Civ4.council.leader.chosen.ours.body': `We’re elected to lead the world, with {{count, number}} votes.`,
  'Civ4.council.leader.chosen.ours.body_one': `We’re elected to lead the world, with {{count, number}} vote.`,
  'Civ4.council.leader.chosen.title':
    '$t(default:Civ4.council.name.{{council}})',
  'Civ4.council.leader.chosen.body': `The ${nation(
    'player'
  )} are elected to lead the world, with {{count, number}} votes.`,
  'Civ4.council.leader.chosen.body_one': `The ${nation(
    'player'
  )} are elected to lead the world, with {{count, number}} vote.`,
  'Civ4.council.leader.short.ours.title':
    '$t(default:Civ4.council.name.{{council}})',
  'Civ4.council.leader.short.ours.body': `Nobody is elected to lead the world. We came first, with {{count, number}} votes, when it takes {{needed, number}}.`,
  'Civ4.council.leader.short.ours.body_one': `Nobody is elected to lead the world. We came first, with {{count, number}} vote, when it takes {{needed, number}}.`,
  'Civ4.council.leader.short.title':
    '$t(default:Civ4.council.name.{{council}})',
  'Civ4.council.leader.short.body': `Nobody is elected to lead the world. The ${nation(
    'player'
  )} came first, with {{count, number}} votes, when it takes {{needed, number}}.`,
  'Civ4.council.leader.short.body_one': `Nobody is elected to lead the world. The ${nation(
    'player'
  )} came first, with {{count, number}} vote, when it takes {{needed, number}}.`,
  'Civ4.council.leader.nobody.title':
    '$t(default:Civ4.council.name.{{council}})',
  'Civ4.council.leader.nobody.body': `Nobody is elected to lead the world, as nobody has any votes.`,
  'Civ4.council.carried.title': '$t(default:Civ4.council.name.{{council}})',
  'Civ4.council.carried.body': `Carried, with {{count, number}} votes. {{- motion, councilMotion}}.`,
  'Civ4.council.carried.body_one': `Carried, with {{count, number}} vote. {{- motion, councilMotion}}.`,
  'Civ4.council.lost.title': '$t(default:Civ4.council.name.{{council}})',
  'Civ4.council.lost.body': `Lost, with {{count, number}} votes, when it takes {{needed, number}}. {{- motion, councilMotion}}.`,
  'Civ4.council.lost.body_one': `Lost, with {{count, number}} vote, when it takes {{needed, number}}. {{- motion, councilMotion}}.`,
  'Civ4.council.defied.title': '$t(default:Civ4.council.name.{{council}})',
  'Civ4.council.defied.body': `The {{- by, councilNations}} defy it, so it fails. {{- motion, councilMotion}}.`,
  'Civ4.council.defied.ours.title': '$t(default:Civ4.council.name.{{council}})',
  'Civ4.council.defied.ours.body': `We defied it, so it fails, and our cities are unhappy. {{- motion, councilMotion}}.`,
  'Civ4.council.cancelled.title': '$t(default:Civ4.council.name.{{council}})',
  'Civ4.council.cancelled.body': `There’s no longer anything to vote on. {{- motion, councilMotion}}.`,
  'Civ4.council.cancelled.unmet.title':
    '$t(default:Civ4.council.name.{{council}})',
  'Civ4.council.cancelled.unmet.body': `There’s no longer anything to vote on.`,
  'Civ4.religion-founded.ours.title': 'Religion founded',
  'Civ4.religion-founded.ours.body': `${religion} is founded in {{- city, cityName}}, now its holy city.`,
  'Civ4.religion-founded.theirs.title': 'Religion founded',
  'Civ4.religion-founded.theirs.body': `The ${nation(
    'player'
  )} found ${religion}.`,
  'Civ4.religion-founded.unmet.title': 'Religion founded',
  'Civ4.religion-founded.unmet.body': `${religion} is founded in a distant land.`,
  'Civ4.religion-spread.title': 'Religion spreads',
  'Civ4.religion-spread.body': `${religion} spreads to {{- city, cityName}}.`,
  'Civ4.religion-changed.title': 'State religion',
  'Civ4.religion-changed.body': `The ${nation(
    'player'
  )} take up ${religion} as their state religion.`,
  'Civ4.religion-changed.none.title': 'State religion',
  'Civ4.religion-changed.none.body': `The ${nation(
    'player'
  )} no longer have a state religion.`,
  'Civ4.pillaged.title': 'Plunder',
  'Civ4.pillaged.body': `Our {{unit, unitName}} has found {{gold, number}} ${yieldMark(
    'Gold'
  )}gold in what it pillaged.`,
  'Civ4.culture-grown.title': 'Borders grow',
  'Civ4.culture-grown.body':
    'The culture of {{- city, cityName}} has grown, and its borders with it.',
  'Civ4.unrest.title': 'Unrest',
  'Civ4.unrest.body': `The people of {{- city, cityName}} are in unrest: they would sooner belong to the ${nation(
    'player'
  )}.`,
  'Civ4.unrest.unmet.title': 'Unrest',
  'Civ4.unrest.unmet.body':
    'The people of {{- city, cityName}} are in unrest: they would sooner belong to others.',
  'Civ4.unrest.theirs.title': 'Unrest',
  'Civ4.unrest.theirs.body': `The people of {{- city, cityName}} are in unrest against the ${nation(
    'player'
  )}: they would sooner belong to us.`,
  'Civ4.mission.done.title': 'Religion spreads',
  'Civ4.mission.done.body': `Our missionaries have brought ${religion} to {{- city, cityName}}.`,
  'Civ4.mission.failed.title': 'Nobody listens',
  'Civ4.mission.failed.body': `Our missionaries could not bring ${religion} to {{- city, cityName}}.`,
  'Civ4.great-work.title': 'A Great Work',
  'Civ4.great-work.body':
    'A Great Work has been created in {{- city, cityName}}, for its culture and all about it.',
  'Civ4.bombarded.ours.title': '{{- city, cityName}}',
  'Civ4.bombarded.ours.body':
    "{{unit, unitName}} fire is wearing down {{- city, cityName}}'s defences.",
  'Civ4.bombarded.theirs.title': '{{- city, cityName}}',
  'Civ4.bombarded.theirs.body':
    "Our {{unit, unitName}} has worn down {{- city, cityName}}'s defences: what's left adds {{left}}% to whoever holds it.",
  'Civ4.constructed.title': '{{- city, cityName}}',
  'Civ4.constructed.body':
    '$t(Improvement.{{building}}.name, { "defaultValue": "{{building}}", "ns": "city" }) has been built in {{- city, cityName}} by a great person.',
  'Civ4.constructed.wonder.title': '{{- city, cityName}}',
  'Civ4.constructed.wonder.body':
    '$t({{building}}.name, { "defaultValue": "{{building}}", "ns": "wonder" }) has been built in {{- city, cityName}} by a great person.',
  'Civ4.discovered.title': 'Research',
  'Civ4.discovered.body':
    'A great person has helped us towards $t({{advance}}.name, { "defaultValue": "{{advance}}", "ns": "science" }).',
  'Civ4.led.title': 'A Great General',
  'Civ4.led.body': 'A Great General now leads our {{unit, unitName}}.',
  'Unit.nuclear-attack.unmet.title': 'Nuclear attack!',
  'Unit.nuclear-attack.unmet.body':
    'Nuclear weapons have been used by a civilization we have never met!',
  'Unit.nuclear-stopped.sdi.title': 'Nuclear attack stopped',
  'Unit.nuclear-stopped.sdi.body': `A nuclear attack by the ${nation(
    'player'
  )} was stopped by SDI.`,
  'Unit.nuclear-stopped.sdi.unmet.title': 'Nuclear attack stopped',
  'Unit.nuclear-stopped.sdi.unmet.body':
    'A nuclear attack by a civilization we have never met was stopped by SDI.',
  'Unit.nuclear-stopped.sdi.ours.title': 'Nuclear attack stopped',
  'Unit.nuclear-stopped.sdi.ours.body':
    'Our {{unit, unitName}} was stopped by SDI and lost.',
  'World.global-warming.ours.title': 'Global warming',
  'World.global-warming.ours.body_one':
    'The world is growing warmer: a tile of our land has lost what grew on it, or turned to desert.',
  'World.global-warming.ours.body_other':
    'The world is growing warmer: {{count, number}} tiles of our land have lost what grew on them, or turned to desert.',
  'City.nuclear-meltdown.accident.title': 'Nuclear meltdown!',
  'City.nuclear-meltdown.accident.body':
    'The Nuclear Plant in {{- city, cityName}} has melted down! The city and the land around it are laid waste.',
  'Civ4.project-completed.title': 'A great undertaking',
  'Civ4.project-completed.body': `${done} is the work of the ${nation(
    'player'
  )}, in {{- city, cityName}}.`,
  'Civ4.project-completed.unseen.title': 'A great undertaking',
  'Civ4.project-completed.unseen.body': `${done} is the work of the ${nation(
    'player'
  )}.`,
  'Civ4.project-completed.unmet.title': 'A great undertaking',
  'Civ4.project-completed.unmet.body': `A civilization we have never met has completed ${done}.`,
  'Civ4.spaceship-launched.ours.title': 'Our spaceship has left',
  'Civ4.spaceship-launched.ours.body_one':
    'Our spaceship is on its way to Alpha Centauri, and arrives in {{count, number}} turn, in {{year, number(useGrouping: false)}}. It’s lost if our capital is.',
  'Civ4.spaceship-launched.ours.body_other':
    'Our spaceship is on its way to Alpha Centauri, and arrives in {{count, number}} turns, in {{year, number(useGrouping: false)}}. It’s lost if our capital is.',
  'Civ4.spaceship-launched.title': 'A spaceship has left',
  'Civ4.spaceship-launched.body_one': `The spaceship of the ${nation(
    'player'
  )} is due at Alpha Centauri in {{count, number}} turn, in {{year, number(useGrouping: false)}}. Taking their capital would stop it.`,
  'Civ4.spaceship-launched.body_other': `The spaceship of the ${nation(
    'player'
  )} is due at Alpha Centauri in {{count, number}} turns, in {{year, number(useGrouping: false)}}. Taking their capital would stop it.`,
  'Civ4.spaceship-launched.unmet.title': 'A spaceship has left',
  'Civ4.spaceship-launched.unmet.body_one':
    'The spaceship of a civilization we have never met is due at Alpha Centauri in {{count, number}} turn, in {{year, number(useGrouping: false)}}.',
  'Civ4.spaceship-launched.unmet.body_other':
    'The spaceship of a civilization we have never met is due at Alpha Centauri in {{count, number}} turns, in {{year, number(useGrouping: false)}}.',
  'Civ4.spaceship-lost.unmet.title': 'A spaceship is lost',
  'Civ4.spaceship-lost.unmet.body':
    'The spaceship of a civilization we have never met will not reach Alpha Centauri.',
  'Civ4.first-to-learn.title': 'First in the world',
  'Civ4.first-to-learn.body':
    'We are the first in the world to learn $t({{advance}}.name, { "defaultValue": "{{advance}}", "ns": "science" }).',
  'Civ4.golden-age.started.title': 'A golden age',
  'Civ4.golden-age.started.body_one': `Our golden age begins. For a turn, every tile we work that makes ${yieldMark(
    'Production'
  )}production or ${yieldMark('Trade')}commerce makes one more.`,
  'Civ4.golden-age.started.body_other': `Our golden age begins. For {{count, number}} turns, every tile we work that makes ${yieldMark(
    'Production'
  )}production or ${yieldMark('Trade')}commerce makes one more.`,
  'Civ4.golden-age.extended.title': 'A golden age',
  'Civ4.golden-age.extended.body_one': 'Our golden age lasts another turn.',
  'Civ4.golden-age.extended.body_other':
    'Our golden age lasts another {{count, number}} turns.',
  'Civ4.golden-age.theirs.title': 'A golden age',
  'Civ4.golden-age.theirs.body': `A golden age begins for the ${nation(
    'player'
  )}.`,
  'Civ4.golden-age.ended.title': 'A golden age',
  'Civ4.golden-age.ended.body': 'Our golden age is over.',
});

// The United Nations and the Apostolic Palace (`councils.ts`).
i18next.addResources('en', 'default', {
  'Civ4.council.name.Un': 'United Nations',
  'Civ4.council.name.Pope': 'Apostolic Palace',
  'Civ4.council.motion.SecretaryGeneral': 'Elect a Secretary-General',
  'Civ4.council.motion.Pope': 'Elect who heads the Apostolic Palace',
  'Civ4.council.motion.Victory': 'Elect a leader of the world',
  'Civ4.council.motion.ReligiousVictory': 'Elect a leader of the faithful',
  'Civ4.council.motion.SingleCurrency':
    'A single currency: one more trade route for every city',
  'Civ4.council.motion.FreeTrade':
    'Free trade: trade routes with everybody at peace, borders open or not',
  'Civ4.council.motion.NoNukes': 'No new nuclear weapons, for anybody',
  'Civ4.council.motion.civic': '{{- civic}}, for everybody',
  'Civ4.council.motion.DefensivePact': 'A defensive pact between all members',
  'Civ4.council.motion.OpenBorders': 'Open borders between all members',
  'Civ4.council.motion.ForcePeace': 'Peace with the {{- nation}}',
  'Civ4.council.motion.ForceNoTrade': 'No trade with the {{- nation}}',
  'Civ4.council.motion.ForceWar': 'War on the {{- nation}}',
  'Civ4.council.motion.AssignCity':
    '{{- city}} to go from the {{- nation}} to the {{- other}}',
  'Civ4.council.vote.motion': 'This is put to the vote: {{- motion}}.',
  'Civ4.council.vote.SecretaryGeneral':
    'The United Nations elects a Secretary-General, who’ll choose what’s put to the vote. Whom do we vote for?',
  'Civ4.council.vote.Pope':
    'The Apostolic Palace elects who heads it, and they’ll choose what’s put to the vote. Whom do we vote for?',
  'Civ4.council.vote.Victory':
    'Whoever is elected leader of the world wins the game. Whom do we vote for?',
  'Civ4.council.vote.ReligiousVictory':
    'Whoever is elected leader of the faithful wins the game. Whom do we vote for?',
  'Civ4.council.vote.count_one':
    'We have {{count, number}} vote of {{possible, number}}, and it takes {{needed, number}}.',
  'Civ4.council.vote.count_other':
    'We have {{count, number}} votes of {{possible, number}}, and it takes {{needed, number}}.',
  'Civ4.council.choice.nation': 'The {{- nation}}',
  'Civ4.council.choice.yes': 'Yes',
  'Civ4.council.choice.no': 'No',
  'Civ4.council.choice.never':
    'Never: if it has the votes, it fails, and our cities are unhappy for a while',
  'Civ4.council.choice.abstain': 'Abstain',
  'Civ4.council.cast.nation': 'Vote for the {{- nation}}',
  'Civ4.council.cast.yes': 'Vote yes',
  'Civ4.council.cast.no': 'Vote no',
  'Civ4.council.cast.never': 'Defy it',
  'Civ4.council.cast.abstain': 'Abstain',
  'Civ4.council.propose.body':
    'We head the {{- council}}. What do we put to the vote? We vote for whatever we put.',
  'Civ4.council.propose.in-force':
    'What’s already in force ends if it’s voted on again and lost.',
  'Civ4.council.propose.choice': '{{- motion}}',
  'Civ4.council.propose.choice_again': '{{- motion}} (already in force)',
  'Civ4.council.propose.nothing': 'Nothing this time',
  'Civ4.council.propose.put': 'Put it to the vote',
  'Civ4.council.propose.put-nothing': 'Put nothing',
});

// How a game of it ends. The United Nations' choice has Civilization III's words, which say the same.
i18next.addResources('en', 'default', {
  'GameOver.faith.title': 'A leader of the faithful',
  'GameOver.faith.body_you':
    'The Apostolic Palace elects {{leader}} of the {{nation}} to lead the faithful, in {{year}}.',
  'GameOver.faith.body_known':
    'The Apostolic Palace elects the leader of the {{winner}} to lead the faithful, in {{year}}.',
  'GameOver.faith.body_unknown':
    'The Apostolic Palace elects a leader you never met to lead the faithful, in {{year}}.',
});
