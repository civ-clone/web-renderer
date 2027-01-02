import {
  aliasesFor,
  groundAliasesFor,
} from '@civ-clone/ui-assets/lib/aliasRows';
import { SpriteAliases } from '@civ-clone/ui-assets/lib/pluginArt';

// What stands in for the units and resources of Civilization III that a pack has no picture of, until its own art is
//  imported: the nearest there is, by class name, each `[theirs, ...ours]`. The packs drawn for the game (`pixelart`)
//  have most of the resources; a pack from another game may have none.
const units: [string, ...string[]][] = [
    ['engineer', 'Workers'],
    ['explorer', 'Scout', 'ChasquiScout'],
    ['paratrooper', 'ModernParatrooper'],
    ['archer', 'Longbowman', 'Bowman', 'JavelinThrower'],
    ['rifleman', 'Infantry'],
    ['alpinetrooper', 'TowInfantry'],
    ['partisan', 'Guerrilla'],
    ['tank', 'ModernArmor', 'Panzer'],
    ['artillery', 'Flak'],
    ['howitzer', 'RadarArtillery', 'MobileSam'],
    ['nuclear', 'TacticalNuclear'],
    ['trireme', 'Galley', 'Curragh', 'Dromon'],
    ['sail', 'Caravel', 'Carrack'],
    ['frigate', 'Privateer', 'ManOWar'],
    ['submarine', 'NuclearSubmarine'],
    ['fighter', 'JetFighter', 'F15'],
    ['crusader', 'ArmyUnit'],
    [
      'swordman',
      'MedievalInfantry',
      'Legionary',
      'Immortals',
      'Berserk',
      'GallicSwordsman',
    ],
    ['catapult', 'Trebuchet'],
    ['cannon', 'Hwacha'],
    ['warrior', 'JaguarWarrior', 'EnkiduWarrior'],
    ['spearman', 'Hoplite', 'Impi', 'NumidianMercenary'],
    ['pikeman', 'SwissMercenary'],
    ['chariot', 'WarChariot', 'ThreeManChariot'],
    ['diplomat', 'ScientificLeader'],
    [
      'knight',
      'MilitaryLeader',
      'Rider',
      'Samurai',
      'Keshik',
      'AnsarWarrior',
      'AncientCavalry',
    ],
    ['horseman', 'MountedWarrior', 'Conquistador'],
    ['musketman', 'Musketeer'],
    ['elephant', 'WarElephant'],
    ['cavalry', 'Cossack', 'Sipahi'],
  ],
  terrain: [string, ...string[]][] = [
    ['coal', 'Saltpeter'],
    ['oil', 'Rubber'],
    ['iron', 'Aluminium', 'Uranium'],
    ['spice', 'Dyes', 'Incense', 'Sugar', 'Tobacco'],
    ['fruit', 'TropicalFruit'],
    ['buffalo', 'Cattle'],
  ],
  // What joins to more of itself on any of its edges, so has a picture for each way of joining, by the edges each grid's
  //  packs name, in their order.
  ground: [string, ...string[]][] = [
    ['desert', 'FloodPlain'],
    ['mountains', 'Volcano'],
  ];

export const spriteAliasesOfCiv3: SpriteAliases = {
  ...aliasesFor('units', units),
  ...aliasesFor('terrain', terrain),
  ...groundAliasesFor(ground),
  // The barbarians' camp, as a village's hut.
  'improvements/barbariancamp': 'map/hut',
  // So is a colony, until a pack has one.
  'improvements/colony': 'map/hut',
  // A crater, which Workers clear as they do pollution.
  'improvements/crater': 'improvements/pollution',
  // And what Workers put up, in a player's own copy that has no picture of it: other packs have ours (`structures.ts`).
  'improvements/airfield': 'improvements/fortress',
  'improvements/barricade': 'improvements/fortress',
  'improvements/outpost': 'improvements/fortress',
  'improvements/radartower': 'improvements/fortress',
};

export default spriteAliasesOfCiv3;
