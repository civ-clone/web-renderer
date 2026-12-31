import { SpriteAliases } from '@civ-clone/ui-assets/lib/pluginArt';

// What stands in for the units and resources of Civilization III that no pack has a picture of, until its own art is
//  imported: the nearest there is, by class name, each `[theirs, ...ours]`.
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
    ['knight', 'Rider', 'Samurai', 'Keshik', 'AnsarWarrior', 'AncientCavalry'],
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
  ];

const aliasesFor = (
  directory: string,
  rows: [string, ...string[]][]
): SpriteAliases =>
  Object.fromEntries(
    rows.flatMap(([target, ...names]) =>
      names.map((name) => [
        `${directory}/${name.toLowerCase()}`,
        `${directory}/${target}`,
      ])
    )
  );

export const spriteAliasesOfCiv3: SpriteAliases = {
  ...aliasesFor('units', units),
  ...aliasesFor('terrain', terrain),
};

export default spriteAliasesOfCiv3;
