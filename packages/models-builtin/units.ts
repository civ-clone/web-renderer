// The built-in set's units (docs/3d-renderer.md §6.1, §10, plan 2.1): what each unit type is drawn as, until a hosted
//  set brings models of its own (D3). Made by code, by the 3D map's generators: a figure on foot or mounted, siege
//  engines, vehicles, ships and aircraft, each in its era's kit, and how many figures stand for a unit (D6).
//
// Keyed by the engine's names for unit types, Civ1's and Civ2's, as the client gets them (`unit._`). A type the table
//  doesn't know is drawn by its kind, which the engine sends too (`unit.__`): a ship, an aircraft, or a figure on foot.
//  This is art, not rules: it says nothing of what a unit can do.

/** What a unit is drawn as. */
export type UnitShape =
  // People on foot, with what they carry.
  | 'foot'
  // A rider on a horse, or on an elephant.
  | 'mounted'
  | 'elephant'
  // A catapult, a cannon on wheels, or a tracked or wheeled gun.
  | 'siege'
  // A tank, a troop carrier, a truck.
  | 'vehicle'
  // A cart and its oxen: settlers, caravans and freight.
  | 'cart'
  | 'ship'
  | 'aircraft'
  | 'helicopter'
  | 'missile';

/** How old a unit's kit is: its weapons, armour, hulls and engines. */
export type UnitEra =
  | 'ancient'
  | 'medieval'
  | 'renaissance'
  | 'industrial'
  | 'modern';

/** What a figure on foot or mounted carries: a diplomat's case, and an explorer's pack and staff, among them. */
export type UnitGear =
  | 'club'
  | 'spear'
  | 'sword'
  | 'bow'
  | 'pike'
  | 'lance'
  | 'musket'
  | 'rifle'
  | 'case'
  | 'pack'
  | 'none';

/** How a figure on foot is dressed, where it isn't its era's uniform: for snow, as irregulars, or with a parachute. */
export type UnitDress = 'snow' | 'irregular' | 'parachute';

/** What a cart is: settlers' covered wagon, a caravan's goods, or a war chariot. */
export type CartKind = 'wagon' | 'goods' | 'chariot';

/** What ships look like: oars, sails, funnels, a flat deck, or under the water. */
export type HullKind = 'oars' | 'sail' | 'steam' | 'carrier' | 'submarine';

export type UnitLook = {
  shape: UnitShape;
  era: UnitEra;
  // For figures.
  gear?: UnitGear;
  dress?: UnitDress;
  // For carts.
  cart?: CartKind;
  // For ships: the hull, and the guns on it (turrets on a steel hull, a row of ports on a sailing ship), or missiles.
  hull?: HullKind;
  guns?: number;
  missiles?: boolean;
  // For aircraft: dark and flat, made not to be seen.
  stealth?: boolean;
  // How many figures stand for one unit (D6): a squad for soldiers, one for most else.
  squad: number;
  // Bigger than its shape's usual: a battleship, a bomber, a howitzer.
  large?: boolean;
};

const foot = (era: UnitEra, gear: UnitGear, squad: number = 3): UnitLook => ({
    shape: 'foot',
    era,
    gear,
    squad,
  }),
  mounted = (era: UnitEra, gear: UnitGear, squad: number = 2): UnitLook => ({
    shape: 'mounted',
    era,
    gear,
    squad,
  }),
  ship = (
    era: UnitEra,
    hull: HullKind,
    large = false,
    guns = 0,
    missiles = false
  ): UnitLook => ({
    shape: 'ship',
    era,
    hull,
    squad: 1,
    large,
    guns,
    missiles,
  }),
  aircraft = (era: UnitEra, large = false, stealth = false): UnitLook => ({
    shape: 'aircraft',
    era,
    squad: 1,
    large,
    stealth,
  }),
  cart = (era: UnitEra, kind: CartKind): UnitLook => ({
    shape: 'cart',
    era,
    cart: kind,
    squad: 1,
  });

export const unitTable: { readonly [type: string]: UnitLook } = {
  // Ancient.
  Warrior: foot('ancient', 'club'),
  Spearman: foot('ancient', 'spear'),
  Swordman: foot('ancient', 'sword'),
  Archer: foot('ancient', 'bow'),
  Horseman: mounted('ancient', 'spear'),
  Chariot: cart('ancient', 'chariot'),
  Elephant: { shape: 'elephant', era: 'ancient', squad: 1 },
  Catapult: { shape: 'siege', era: 'ancient', squad: 1 },
  Trireme: ship('ancient', 'oars'),
  Settlers: cart('ancient', 'wagon'),
  Diplomat: foot('ancient', 'case', 1),
  Caravan: cart('ancient', 'goods'),
  Explorer: foot('ancient', 'pack', 1),
  // Medieval.
  Pikeman: foot('medieval', 'pike'),
  Knight: mounted('medieval', 'lance'),
  Crusader: mounted('medieval', 'sword'),
  Fanatic: foot('medieval', 'sword'),
  Sail: ship('medieval', 'sail'),
  // Renaissance.
  Musketman: foot('renaissance', 'musket'),
  Dragoon: mounted('renaissance', 'musket'),
  Cannon: { shape: 'siege', era: 'renaissance', squad: 1 },
  Frigate: ship('renaissance', 'sail', true, 1),
  Galleon: ship('renaissance', 'sail', true),
  // Industrial.
  Rifleman: foot('industrial', 'rifle'),
  AlpineTrooper: { ...foot('industrial', 'rifle'), dress: 'snow' },
  Partisan: { ...foot('industrial', 'rifle'), dress: 'irregular' },
  Cavalry: mounted('industrial', 'rifle'),
  Artillery: { shape: 'siege', era: 'industrial', squad: 1 },
  Engineer: foot('industrial', 'none', 2),
  Ironclad: ship('industrial', 'steam', false, 1),
  Transport: ship('industrial', 'steam', true),
  Freight: { shape: 'vehicle', era: 'industrial', squad: 1 },
  Spy: foot('industrial', 'none', 1),
  // Modern.
  MechanizedInfantry: { shape: 'vehicle', era: 'modern', squad: 1 },
  Marine: foot('modern', 'rifle'),
  // One, not a squad (D6): a model draws a parachutist under his canopy, and three canopies would cut through each
  //  other. The built-in figure, with only his pack, is one too, to look the same whichever draws him.
  Paratrooper: { ...foot('modern', 'rifle', 1), dress: 'parachute' },
  Tank: { shape: 'vehicle', era: 'modern', squad: 1, large: true },
  Howitzer: { shape: 'siege', era: 'modern', squad: 1, large: true },
  Destroyer: ship('modern', 'steam', false, 1),
  Cruiser: ship('modern', 'steam', true, 2),
  MissileCruiser: ship('modern', 'steam', true, 1, true),
  Battleship: ship('modern', 'steam', true, 3),
  Submarine: ship('modern', 'submarine'),
  Carrier: ship('modern', 'carrier', true),
  Fighter: aircraft('modern'),
  StealthFighter: aircraft('modern', false, true),
  Bomber: aircraft('modern', true),
  StealthBomber: aircraft('modern', true, true),
  Helicopter: { shape: 'helicopter', era: 'modern', squad: 1 },
  CruiseMissile: { shape: 'missile', era: 'modern', squad: 1 },
  Nuclear: { shape: 'missile', era: 'modern', squad: 1, large: true },
};

const shapes: UnitShape[] = [
    'foot',
    'mounted',
    'elephant',
    'siege',
    'vehicle',
    'cart',
    'ship',
    'aircraft',
    'helicopter',
    'missile',
  ],
  eras: UnitEra[] = [
    'ancient',
    'medieval',
    'renaissance',
    'industrial',
    'modern',
  ];

/**
 * Refuses, saying why, a look a game's plugin gives its unit `type` (#1822) that the map can't draw, or one for a type
 *  the table has already. The page keeps those it takes (`unitLooks` in `@civ-clone/ui-map`).
 */
export const checkUnitLook = (look: unknown, type: string): void => {
  const { shape, era, squad } = (look ?? {}) as Partial<UnitLook>;

  if (Object.prototype.hasOwnProperty.call(unitTable, type)) {
    throw new TypeError(`${type} has a look already.`);
  }

  if (!shapes.includes(shape as UnitShape) || !eras.includes(era as UnitEra)) {
    throw new TypeError(
      `${type}'s look needs a shape and an era the map draws.`
    );
  }

  if (!Number.isInteger(squad) || squad! < 1) {
    throw new TypeError(`${type}'s look needs a squad of one or more.`);
  }
};

/** The looks of a game's plugins' units, by type: the page's, handed to the 3D map (`MapView3DDeps.unitLooks`). */
export type PluginUnitLooks = (type: string) => UnitLook | undefined;

const noPluginLooks: PluginUnitLooks = () => undefined;

let pluginLooks: PluginUnitLooks = noPluginLooks;

/** Where `unitLook` finds a game's plugins' units' looks from now on: the 3D map sets it from the page as it's made. */
export const lookUpPluginUnits = (looks: PluginUnitLooks): (() => void) => {
  // A function of this call's own, so what stops it can't stop a later one's.
  const installed: PluginUnitLooks = (type) => looks(type);

  pluginLooks = installed;

  return (): void => {
    if (pluginLooks === installed) {
      pluginLooks = noPluginLooks;
    }
  };
};

/**
 * What a unit of `type` is drawn as: the table's entry, a game's plugin's look for it (`lookUpPluginUnits`), or for a type
 *  neither knows, by its kind, as the engine's class names (`unit.__`) say: a ship, an aircraft, or soldiers on foot.
 */
export const unitLook = (
  type: string,
  kinds: readonly string[] = []
): UnitLook =>
  (Object.prototype.hasOwnProperty.call(unitTable, type)
    ? unitTable[type]
    : undefined) ??
  pluginLooks(type) ??
  (kinds.includes('Naval') || kinds.includes('NavalTransport')
    ? ship('industrial', 'steam')
    : kinds.includes('Air')
    ? aircraft('modern')
    : foot('ancient', 'spear'));

/** Whether a unit that looks like `look` is drawn in the air, flying as it moves: aircraft, helicopters and missiles. */
export const airborne = (look: UnitLook): boolean =>
  look.shape === 'aircraft' ||
  look.shape === 'helicopter' ||
  look.shape === 'missile';

/**
 * What a unit that looks like `look` fires as it attacks: a gun's shell, a catapult's stone, an archer's arrow, a
 *  bullet, a soldier's musket or rifle's or an aircraft's, or a bomber's bomb; how many, one for each of a warship's
 *  guns or each of a squad's soldiers; how many each fires one after another (`burst`), an aircraft's three or a
 *  bomber's stick of three, or one where it's not said; where from on what's drawn, the front of its barrel or nose, a
 *  warship's guns along its hull (`front`), a helicopter's nose, short of its rotor (`nose`), the top of a catapult's
 *  arm (`top`), in front of each figure at the shoulder, where a bow's drawn (`figures`), each figure's musket or
 *  rifle, up by its head as it's held (`muskets`), or a bomber's belly (`belly`); and whether it closes in as it fires,
 *  as an aircraft diving at what it attacks does (`closes`), flies over it and home again, as a bomber does
 *  (`overflies`), or stands. None for one that closes in with nothing to fire. How its attack is drawn, not what it can
 *  do.
 */
export type UnitFire = {
  kind: 'shell' | 'stone' | 'arrow' | 'bullet' | 'bomb';
  count: number;
  burst?: number;
  from: 'front' | 'nose' | 'top' | 'figures' | 'muskets' | 'belly';
  closes: boolean;
  overflies?: boolean;
};

/**
 * Whether a unit that looks like `look` is spent as it strikes, gone with its blow though it wins: a missile. How it's
 *  drawn, not what it does.
 */
export const spentStriking = (look: UnitLook): boolean =>
  look.shape === 'missile';

/**
 * What a unit that looks like `look` fires as it attacks (`UnitFire`), or nothing, for one that closes in. Soldiers on
 *  foot with muskets or rifles fire a volley, a shot each, as archers loose theirs; mounted, they charge, as the
 *  built-in set draws them, its riders not where a squad's shots leave from (`firePoints`). A bomber, a large aircraft,
 *  flies over what it attacks, bombing it, and home again; other aircraft dive at it, firing.
 */
export const unitFire = (look: UnitLook): UnitFire | null =>
  look.shape === 'ship'
    ? (look.guns ?? 0) > 0
      ? { kind: 'shell', count: look.guns!, from: 'front', closes: false }
      : null
    : look.shape === 'siege'
    ? // An ancient or medieval siege engine is drawn as a catapult.
      look.era === 'ancient' || look.era === 'medieval'
      ? { kind: 'stone', count: 1, from: 'top', closes: false }
      : { kind: 'shell', count: 1, from: 'front', closes: false }
    : look.shape === 'vehicle' && look.large === true
    ? { kind: 'shell', count: 1, from: 'front', closes: false }
    : look.shape === 'foot' && look.gear === 'bow'
    ? { kind: 'arrow', count: look.squad, from: 'figures', closes: false }
    : look.shape === 'foot' && (look.gear === 'musket' || look.gear === 'rifle')
    ? { kind: 'bullet', count: look.squad, from: 'muskets', closes: false }
    : look.shape === 'aircraft' && look.large === true
    ? {
        kind: 'bomb',
        count: 1,
        burst: 3,
        from: 'belly',
        closes: false,
        overflies: true,
      }
    : look.shape === 'aircraft'
    ? { kind: 'bullet', count: 1, burst: 3, from: 'front', closes: true }
    : look.shape === 'helicopter'
    ? { kind: 'bullet', count: 1, burst: 3, from: 'nose', closes: true }
    : null;

export default unitTable;
