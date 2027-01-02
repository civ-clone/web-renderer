import {
  aliasesFor,
  groundAliasesFor,
} from '@civ-clone/ui-assets/lib/aliasRows';
import { SpriteAliases } from '@civ-clone/ui-assets/lib/pluginArt';

// What stands in for the units, resources and ground of Civilization IV that a pack has no picture of, until its own
//  art is imported: the nearest there is, by class name, each `[theirs, ...ours]`.
const units: [string, ...string[]][] = [
    ['engineer', 'Workers', 'FastWorker', 'GreatEngineer'],
    ['explorer', 'Scout', 'GreatArtist', 'GreatScientist'],
    [
      'diplomat',
      'BuddhistMissionary',
      'ChristianMissionary',
      'ConfucianMissionary',
      'HinduMissionary',
      'IslamicMissionary',
      'JewishMissionary',
      'TaoistMissionary',
      'GreatProphet',
      'GreatSpy',
    ],
    ['caravan', 'GreatMerchant'],
    ['warrior', 'Axeman', 'JaguarWarrior', 'Quechua', 'DogSoldier'],
    ['spearman', 'Holkan', 'Impi', 'Phalanx', 'Skirmisher', 'NumidianCavalry'],
    ['archer', 'Bowman', 'Longbowman', 'Crossbowman', 'ChoKoNu'],
    [
      'swordman',
      'Berserker',
      'GallicSwordsman',
      'Maceman',
      'Praetorian',
      'Samurai',
      'Vulture',
    ],
    ['pikeman', 'Landsknecht'],
    ['horseman', 'HorseArcher'],
    ['chariot', 'Immortals', 'WarChariot'],
    [
      'knight',
      'CamelArcher',
      'Cataphract',
      'Conquistador',
      'Cuirassier',
      'GreatGeneral',
      'Keshik',
    ],
    ['elephant', 'BallistaElephant', 'WarElephant'],
    ['cavalry', 'Cossack'],
    ['catapult', 'Trebuchet'],
    ['cannon', 'Hwacha'],
    ['artillery', 'MachineGun'],
    ['howitzer', 'MobileArtillery', 'MobileSam'],
    ['musketman', 'Grenadier', 'Janissary', 'Musketeer', 'OromoWarrior'],
    ['rifleman', 'Infantry', 'Redcoat'],
    ['alpinetrooper', 'AntiTank', 'SAMInfantry'],
    ['marine', 'NavySEAL'],
    ['tank', 'ModernArmor', 'Panzer'],
    ['helicopter', 'Gunship'],
    ['fighter', 'JetFighter'],
    ['bomber', 'Airship'],
    ['nuclear', 'TacticalNuclear'],
    ['trireme', 'Galley', 'WorkBoat'],
    ['sail', 'Caravel', 'Carrack'],
    ['galleon', 'EastIndiaman'],
    ['frigate', 'Privateer', 'ShipOfTheLine'],
    ['destroyer', 'StealthDestroyer'],
    ['submarine', 'AttackSubmarine'],
  ],
  terrain: [string, ...string[]][] = [
    ['iron', 'Aluminium', 'Copper', 'Marble', 'Silver', 'Stone', 'Uranium'],
    ['spice', 'Dyes', 'Incense', 'Sugar'],
    ['fruit', 'Banana'],
    ['wheat', 'Corn', 'Rice'],
    ['buffalo', 'Cattle', 'Pig', 'Sheep'],
    ['game', 'Deer'],
    ['fish', 'Clam', 'Crab'],
  ],
  ground: [string, ...string[]][] = [['arctic', 'Ice']];

export const spriteAliasesOfCiv4: SpriteAliases = {
  ...aliasesFor('units', units),
  ...aliasesFor('terrain', terrain),
  ...groundAliasesFor(ground),
};

export default spriteAliasesOfCiv4;
