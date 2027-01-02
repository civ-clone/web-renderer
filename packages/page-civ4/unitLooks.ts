import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { UnitLook } from '@civ-clone/ui-models-builtin/units';
import unitLooks from '@civ-clone/ui-map/lib/unitLooks';

const foot = (
    era: UnitLook['era'],
    gear: UnitLook['gear'],
    squad = 3
  ): UnitLook => ({ shape: 'foot', era, gear, squad }),
  mounted = (era: UnitLook['era'], gear: UnitLook['gear']): UnitLook => ({
    shape: 'mounted',
    era,
    gear,
    squad: 2,
  }),
  siege = (era: UnitLook['era'], large = false): UnitLook => ({
    shape: 'siege',
    era,
    squad: 1,
    large,
  }),
  vehicle = (large = false): UnitLook => ({
    shape: 'vehicle',
    era: 'modern',
    squad: 1,
    large,
  }),
  ship = (
    era: UnitLook['era'],
    hull: UnitLook['hull'],
    { guns = 0, large = false, missiles = false } = {}
  ): UnitLook => ({
    shape: 'ship',
    era,
    hull,
    squad: 1,
    large,
    guns,
    missiles,
  }),
  one = (shape: UnitLook['shape'], era: UnitLook['era']): UnitLook => ({
    shape,
    era,
    squad: 1,
  });

/**
 * What the 3D map draws Civilization IV's own units as, by class name, built from the parts it makes figures of: the
 *  rest it has already, from the other games.
 */
export const unitLooksOfCiv4: [UnitLook, ...string[]][] = [
  // Who works, goes out to look, and takes word of a faith; and the great people, each alone.
  [foot('ancient', 'none', 2), 'Workers', 'FastWorker'],
  [foot('ancient', 'pack', 1), 'Scout'],
  [
    foot('medieval', 'case', 1),
    'BuddhistMissionary',
    'ChristianMissionary',
    'ConfucianMissionary',
    'HinduMissionary',
    'IslamicMissionary',
    'JewishMissionary',
    'TaoistMissionary',
  ],
  [
    foot('renaissance', 'none', 1),
    'GreatArtist',
    'GreatEngineer',
    'GreatMerchant',
    'GreatProphet',
    'GreatScientist',
    'GreatSpy',
  ],
  [{ ...foot('renaissance', 'sword', 1), shape: 'mounted' }, 'GreatGeneral'],
  // On foot.
  [
    foot('ancient', 'club'),
    'Axeman',
    'DogSoldier',
    'JaguarWarrior',
    'Quechua',
    'Vulture',
  ],
  [foot('ancient', 'spear'), 'Holkan', 'Impi', 'Phalanx', 'Skirmisher'],
  [foot('ancient', 'bow'), 'Bowman'],
  [foot('ancient', 'sword'), 'GallicSwordsman', 'Praetorian'],
  [foot('medieval', 'bow'), 'ChoKoNu', 'Crossbowman', 'Longbowman'],
  [foot('medieval', 'sword'), 'Berserker', 'Maceman', 'Samurai'],
  [foot('medieval', 'pike'), 'Landsknecht'],
  [
    foot('renaissance', 'musket'),
    'Grenadier',
    'Janissary',
    'Musketeer',
    'OromoWarrior',
  ],
  [foot('industrial', 'rifle'), 'Infantry', 'MachineGun', 'Redcoat'],
  [foot('modern', 'rifle'), 'AntiTank', 'NavySEAL', 'SAMInfantry'],
  // Mounted, or drawn.
  [mounted('ancient', 'bow'), 'HorseArcher'],
  [mounted('ancient', 'spear'), 'NumidianCavalry'],
  [mounted('medieval', 'bow'), 'CamelArcher', 'Keshik'],
  [mounted('medieval', 'lance'), 'Cataphract'],
  [mounted('renaissance', 'sword'), 'Conquistador', 'Cuirassier'],
  [mounted('industrial', 'rifle'), 'Cossack'],
  [{ ...one('cart', 'ancient'), cart: 'chariot' }, 'Immortals', 'WarChariot'],
  [one('elephant', 'ancient'), 'BallistaElephant', 'WarElephant'],
  // Guns and vehicles.
  [siege('medieval'), 'Trebuchet'],
  [siege('renaissance'), 'Hwacha'],
  [siege('modern', true), 'MobileArtillery'],
  [vehicle(), 'MobileSam'],
  [vehicle(true), 'ModernArmor', 'Panzer'],
  // At sea.
  [ship('ancient', 'oars'), 'Galley', 'WorkBoat'],
  [ship('medieval', 'sail'), 'Caravel', 'Carrack'],
  [ship('renaissance', 'sail', { large: true }), 'EastIndiaman'],
  [
    ship('renaissance', 'sail', { guns: 1, large: true }),
    'Privateer',
    'ShipOfTheLine',
  ],
  [ship('modern', 'steam', { guns: 1 }), 'StealthDestroyer'],
  [ship('modern', 'submarine'), 'AttackSubmarine'],
  // In the air.
  [one('helicopter', 'modern'), 'Gunship'],
  [one('aircraft', 'modern'), 'JetFighter'],
  [{ ...one('aircraft', 'industrial'), large: true }, 'Airship'],
  [one('missile', 'modern'), 'TacticalNuclear'],
];

export default (scope: GameScope): void =>
  unitLooksOfCiv4.forEach(([look, ...names]) =>
    names.forEach((name) => scope.register(unitLooks, name, look))
  );
