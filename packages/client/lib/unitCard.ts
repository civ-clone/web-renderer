import { Tile, Unit, UnitAction } from '@civ-clone/ui-protocol/types';
import {
  actionLabel,
  buttonActions,
  distantOrders,
  isNeighbourOrder,
  nameOf,
  unitActions,
} from './unitActions';
import { unitDetailsFor, unitDetailsSignature } from './unitDetailRows';
import { keyForAction } from './unitActionKeys';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { unitStateTextsFor } from './unitLabel';

// What the active unit's card says (#2181), as plain data, for an interface to draw: the classic one's sidebar section
//  and strip of buttons, and the modern one's card, both do. Every string is text, not HTML.

/**
 * The unit's moves as pips, one a whole move: how much of each is lit, from 0 to 1, as a fraction of a move (a road's
 *  third) lights part of one. None for a unit that can't move.
 */
export const movePips = ({ moves, movement }: Unit): number[] =>
  Array.from({ length: Math.max(Math.ceil(movement.value), 0) }, (_, index) =>
    Math.min(Math.max(moves.value - index, 0), 1)
  );

/** One of a unit's figures beyond attack, defence, moves and visibility: what's left of it, of the most it can have. */
export type CombatFigure = {
  id: 'capacity' | 'hit-points' | 'firepower' | 'fuel';
  /** What it's called, as the `unit` namespace's `Yield.<name>.name` has it. */
  name: 'Capacity' | 'HitPoints' | 'Firepower' | 'Fuel';
  value: number;
  /** The most it can be. Capacity and firepower have none. */
  max?: number;
};

/**
 * What a transport can carry, then hit points, firepower and fuel (M2b), for the rules that send them: Civ1's send none.
 */
export const combatFigures = ({
  capacity,
  hitPoints,
  firepower,
  fuel,
}: Unit): CombatFigure[] => [
  ...(capacity
    ? [
        {
          id: 'capacity' as const,
          name: 'Capacity' as const,
          value: capacity,
        },
      ]
    : []),
  ...(hitPoints
    ? [
        {
          id: 'hit-points' as const,
          name: 'HitPoints' as const,
          value: hitPoints.current,
          max: hitPoints.max,
        },
      ]
    : []),
  ...(typeof firepower === 'number'
    ? [
        {
          id: 'firepower' as const,
          name: 'Firepower' as const,
          value: firepower,
        },
      ]
    : []),
  ...(fuel
    ? [
        {
          id: 'fuel' as const,
          name: 'Fuel' as const,
          value: fuel.turnsLeft,
          max: fuel.range,
        },
      ]
    : []),
];

/** What's on a tile, by name: its terrain, then its features, then its improvements. */
export const tileParts = ({ terrain, improvements }: Tile): string[] => {
  const name = (key: string, fallback: string): string =>
    plainText(`${key}.name`, {
      defaultValue: fallback,
      ns: 'world',
    });

  return [
    name(terrain._, terrain._),
    ...terrain.features.map(({ _ }) => name(`Feature.${_}`, _)),
    ...improvements.map(({ _ }) => name(`Improvement.${_}`, _)),
  ];
};

/** The unit's player's units on its tile, itself included: the stack its card opens. */
export const ownStack = (unit: Unit): Unit[] =>
  unit.tile.units.filter((other) => other.player?.id === unit.player?.id);

/** The others of them, which the card shows. */
export const othersInStack = (unit: Unit): Unit[] =>
  ownStack(unit).filter((other) => other.id !== unit.id);

/**
 * Text that changes when what a card shows of `unit` does, so that a render that changes none of it can leave the card,
 *  and the focus in it, alone. An interface adds what only it shows (the defence bonus, say) and what it draws with: the
 *  tileset, the sprites loaded. It needs a page only where a plugin's line is a node.
 */
export const unitCardSignature = (unit: Unit): string =>
  JSON.stringify([
    unit.id,
    unit._,
    // Its own name (#2301), which a rename changes.
    unit.name ?? null,
    unit.busy?._,
    unit.improvements.map(({ _ }) => _),
    // What a rule set or an add-on says of it besides, which can change as others come and go (`unitStateTexts`).
    unitStateTextsFor(unit),
    unit.moves.value,
    unit.movement.value,
    unit.attack.value,
    unit.defence.value,
    unit.capacity ?? null,
    unit.hitPoints ?? null,
    unit.firepower ?? null,
    unit.fuel ?? null,
    // What it carries (Civ2's Caravans, #1087).
    unit.goods ?? null,
    unit.visibility.value,
    unit.city?.id,
    unit.city?.name,
    unit.tile.x,
    unit.tile.y,
    unit.tile.terrain._,
    unit.tile.terrain.features.map(({ _ }) => _),
    unit.tile.improvements.map(({ _ }) => _),
    // A plugin's line can be a node, which `JSON.stringify` would make `{}` of.
    unitDetailsSignature(unitDetailsFor(unit)),
    // Another player's unit has no `busy` or `improvements` (#1233): it's a stand-in.
    unit.tile.units.map((other) => [
      other.id,
      other._,
      other.name ?? null,
      other.busy?._,
      (other.improvements ?? []).map(({ _ }) => _),
      unitStateTextsFor(other),
    ]),
  ]);

export type UnitButtonGroup = 'orders' | 'terrain' | 'special';

/** The groups, in the order they're listed. */
export const unitButtonGroups: UnitButtonGroup[] = [
  'orders',
  'terrain',
  'special',
];

/** Where an action is listed on the card. */
export type UnitActionGroup = { group: UnitButtonGroup };

/**
 * Where each action is listed, by action name (#2140): what the unit is told to do, what it does to the land, and the
 *  rest (founding a city, a caravan's or a diplomat's errands). A game's plugin says where its order goes by registering
 *  it (`scope.register(unitActionGroups, name, { group })`). An action not named here is special.
 */
export const unitActionGroups = new Registry<UnitActionGroup>(
  'unit action group',
  (entry, name): void => {
    const group = (entry as Partial<UnitActionGroup> | null)?.group;

    if (!unitButtonGroups.includes(group as UnitButtonGroup)) {
      throw new TypeError(
        `${name}'s group must be one of ${unitButtonGroups.join(', ')}.`
      );
    }
  }
);

(
  [
    [
      'orders',
      [
        'Activate',
        'Airlift',
        'Automate',
        'Disband',
        'Disembark',
        'Embark',
        'Explore',
        'Fortify',
        'HealUnit',
        'NoOrders',
        'Paradrop',
        'SetHomeCity',
        'Sleep',
        'Unload',
      ],
    ],
    [
      'terrain',
      [
        'BuildAirbase',
        'BuildFarmland',
        'BuildFortress',
        'BuildIrrigation',
        'BuildMine',
        'BuildRailroad',
        'BuildRoad',
        'CleanPollution',
        'ClearForest',
        'ClearJungle',
        'ClearSwamp',
        'Pillage',
        'PlantForest',
        'SneakPillage',
        'TransformTerrain',
      ],
    ],
  ] as [UnitButtonGroup, string[]][]
).forEach(([group, names]) =>
  names.forEach((name) => unitActionGroups.register(name, { group }))
);

/** One of the active unit's buttons. */
export type UnitButton = {
  action: UnitAction;
  /** The order it gives: for one a Senate overrules, the one asked for (`nameOf`). */
  name: string;
  label: string;
  /** The key that does the same, as it's typed, or `null`: `keyName` is how it's written. */
  key: string | null;
  group: UnitButtonGroup;
  /**
   * An order for a tile beside the unit, or a long-range one (a paradrop): asked for by name alone, as which tile is still to
   *  be chosen, and whatever it needs agreed is asked once it is.
   */
  asksWhere: boolean;
};

/** The active unit's buttons: its own actions as the engine orders them, then those far off, then those beside it. */
export const unitButtons = (unit: Unit | null): UnitButton[] =>
  unit === null
    ? []
    : buttonActions(unit).map((action) => {
        const name = nameOf(action);

        return {
          action,
          name,
          label: actionLabel(action),
          key: keyForAction(name),
          group: unitActionGroups.get(name)?.group ?? 'special',
          asksWhere:
            isNeighbourOrder(unit, action) ||
            (distantOrders(unit).includes(name) &&
              !unitActions(unit).includes(action)),
        };
      });

/**
 * Text that changes when the buttons do, as `unitCardSignature` is for the card. What their pictures are drawn with is
 *  the interface's own to add.
 */
export const unitButtonsSignature = (
  unit: Unit | null,
  buttons: UnitButton[]
): string =>
  JSON.stringify([
    unit?.id,
    unit?.player?.civilization?._,
    // The target too: a unit that moved keeps the same actions, aimed at its new tile.
    // And what each offers to choose from (M2b): a pillage's improvements change with the tile.
    // And its label: an action can say what it costs, or what it makes of the unit (`actionLabel`).
    // And its key, which a plugin's order has only once the plugin has registered it.
    // And its group, as its key.
    buttons.map(({ action, key, label, group }) => [
      action._,
      action.to?.id,
      action.targets,
      label,
      key,
      group,
    ]),
  ]);
