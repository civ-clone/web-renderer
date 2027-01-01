import Action from '@civ-clone/core-unit/Action';
import ActionRule from '@civ-clone/core-unit/Rules/Action';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import Airlift from '@civ-clone/base-unit-action-airlift/Airlift';
import Bombard from '@civ-clone/civ3/bombard/Bombard';
import NuclearAttack from '@civ-clone/base-unit-action-nuclear-attack/NuclearAttack';
import Paradrop from '@civ-clone/base-unit-action-paradrop/Paradrop';
import Player from '@civ-clone/core-player/Player';
import { canEnter } from '@civ-clone/core-unit/Rules/CanEnter';
import { holderOf } from '@civ-clone/core-territory/TileOwner';
import { inSight } from '@civ-clone/civ3/bombard/lib/sight';
import { isEnemy } from '@civ-clone/civ3/bombard/lib/enemies';
import { paradropped } from '@civ-clone/base-unit-action-paradrop/lib/paradropped';
import Pillage from '@civ-clone/base-unit-action-pillage/Pillage';
import PrecisionStrike from '@civ-clone/civ3/bombard/PrecisionStrike';
import Rebase from '@civ-clone/civ3/bombard/Rebase';
import Tile from '@civ-clone/core-world/Tile';
import type TileImprovement from '@civ-clone/core-tile-improvement/TileImprovement';
import Unit from '@civ-clone/core-unit/Unit';
import { basesFor } from '@civ-clone/civ3/bombard/lib/bases';
import { bombardTargets } from '@civ-clone/civ3/bombard/lib/targets';
import { canReconnoitre } from '@civ-clone/civ3/bombard/lib/reconnaissance';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import {
  canJump,
  helicopterFor,
  ownRange,
} from '@civ-clone/civ3/airborne/lib/drops';
import { isAircraft } from '@civ-clone/civ3/bombard/lib/aircraft';
import { isPrecise } from '@civ-clone/civ3/bombard/lib/precision';
import { mayBePillaged } from '@civ-clone/base-unit-action-pillage/lib/mayBePillaged';
import { nuclearTargets } from '@civ-clone/civ3/bombard/lib/nuclear';
import StealthAttack from '@civ-clone/civ3/bombard/StealthAttack';
import StealthBombard from '@civ-clone/civ3/bombard/StealthBombard';
import { pillageable } from '@civ-clone/civ3/unit/Rules/Unit/action';
import { stealthTargets } from '@civ-clone/civ3/bombard/lib/stealth';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import { unitEntry } from '@civ-clone/civ3/unit/unitTable';

/**
 * The tiles among `candidates` the engine offers `unit` an `ActionType` for, and not one that extends it. Only the rule
 *  named `id` is asked, as asking every order's about hundreds of tiles is slow; all of them are if it isn't there.
 */
const offered = (
  unit: Unit,
  candidates: Tile[],
  ActionType: Function,
  id: string
): Tile[] => {
  const rule = defaultGame.rules.getById(id),
    from = unit.tile();

  return candidates.filter(
    rule instanceof ActionRule
      ? (tile) => rule.validate(unit, tile, from)
      : (tile) =>
          unit
            .actions(tile)
            .some((action: Action) => action.sourceClass() === ActionType)
  );
};

const within = (unit: Unit, range: number): Tile[] =>
  range > 0 ? unit.tile().getSurroundingArea(range).entries() : [];

/** How far `unit` can be dropped: by its own means, or by a Helicopter's where it is. */
const dropRange = (unit: Unit): number => {
  const helicopter = helicopterFor(unit, unit.tile(), 0, defaultGame);

  return Math.max(
    canJump(unit, unit.tile(), 0, defaultGame) ? ownRange(unit) : 0,
    helicopter === null ? 0 : unitEntry(helicopter)?.operationalRange ?? 0
  );
};

/** Where each order goes that a unit can be given for a tile it isn't next to. */
const orders: [
  name: string,
  ActionType: Function,
  id: string,
  candidates: (unit: Unit) => Tile[]
][] = [
  // As far as its player can see.
  [
    'Bombard',
    Bombard,
    'civ3-bombard:unit/action/bombard',
    (unit) => bombardTargets(unit, defaultGame),
  ],
  [
    'StealthBombard',
    StealthBombard,
    'civ3-bombard:unit/action/stealth-bombard',
    (unit) => bombardTargets(unit, defaultGame),
  ],
  [
    'PrecisionStrike',
    PrecisionStrike,
    'civ3-bombard:unit/action/precision-strike',
    (unit) =>
      isPrecise(unit, defaultGame)
        ? defaultGame.cities
            .entries()
            .filter((city) => !city.destroyed())
            .map((city) => city.tile())
        : [],
  ],
  [
    'NuclearAttack',
    NuclearAttack,
    'civ3-bombard:unit/action/nuclear-attack',
    (unit) => nuclearTargets(unit, defaultGame),
  ],
  [
    'Rebase',
    Rebase,
    'civ3-bombard:unit/action/rebase',
    (unit) => basesFor(unit, defaultGame),
  ],
  [
    'Airlift',
    Airlift,
    'civ3-airborne:unit/action/airlift',
    (unit) =>
      defaultGame.cities.getByTile(unit.tile()) === null
        ? []
        : defaultGame.cities
            .getByPlayer(unit.player())
            .filter((city) => !city.destroyed())
            .map((city) => city.tile()),
  ],
];

/** Whether `player` has discovered `tile`. */
const known = (player: Player): ((tile: Tile) => boolean) => {
  try {
    const playerWorld = defaultGame.playerWorlds.getByPlayer(player);

    return (tile: Tile): boolean => playerWorld.getByTile(tile) !== null;
  } catch (error) {
    return (): boolean => false;
  }
};

/**
 * Where `unit` can be dropped. The rules refuse another's unit's tile, so to ask them of one out of sight would tell the
 *  player what is hidden there: that is offered by what they know of the tile, and refused when it's made. Land they
 *  haven't discovered isn't offered.
 */
const dropTargets = (unit: Unit): Tile[] => {
  const player = unit.player(),
    range =
      unit.moves().value() >= unit.movement().value() &&
      !paradropped(unit, defaultGame.unitImprovements)
        ? dropRange(unit)
        : 0;

  if (range === 0) {
    return [];
  }

  const isKnown = known(player),
    seen = inSight(player, defaultGame),
    candidates = within(unit, range).filter(
      (tile) => tile !== unit.tile() && tile.isLand() && isKnown(tile)
    ),
    asked = new Set(
      offered(
        unit,
        candidates.filter((tile) => seen.has(tile)),
        Paradrop,
        'civ3-airborne:unit/action/paradrop'
      )
    ),
    mayJump = (tile: Tile): boolean => {
      const holder = holderOf(tile);

      return (
        defaultGame.cities.getByTile(tile) === null &&
        (holder === null ||
          holder === player ||
          isEnemy(player, holder, defaultGame)) &&
        canEnter(unit, tile, unit.tile(), defaultGame.rules)
      );
    };

  return candidates.filter((tile) =>
    seen.has(tile) ? asked.has(tile) : mayJump(tile)
  );
};

/** Where `unit` can be sent to look, seen before or not: there is nothing more to ask of each tile in its wide range. */
const lookedAt = (unit: Unit): Tile[] =>
  isAircraft(unit) && unit.moves().value() > 0
    ? within(unit, unitEntry(unit)?.operationalRange ?? 0).filter((tile) =>
        canReconnoitre(unit, tile)
      )
    : [];

/**
 * Where `unit` can be told to fire, fly, drop or be based (Civ2's paradrop is sent the same way), by the action's name,
 *  or `null` for a unit with nowhere to do any of them.
 */
export const actionTargets = (): AdditionalData =>
  new AdditionalData(
    Unit,
    'actionTargets',
    (unit: Unit): { [action: string]: Tile[] } | null => {
      if (unit.destroyed()) {
        return null;
      }

      const targets = Object.fromEntries(
        [
          ...orders.map(
            ([name, ActionType, id, candidates]): [string, Tile[]] => [
              name,
              offered(unit, candidates(unit), ActionType, id),
            ]
          ),
          ['Paradrop', dropTargets(unit)] as [string, Tile[]],
          ['Reconnaissance', lookedAt(unit).filter(known(unit.player()))] as [
            string,
            Tile[]
          ],
        ].filter(([, tiles]) => tiles.length > 0)
      );

      return Object.keys(targets).length > 0 ? targets : null;
    }
  );

/**
 * Where `unit` can be sent that its player hasn't discovered, as places, by the action's name, or `null` for nowhere. A
 *  tile sent whole would be hundreds of times the size, and has no id that lasts.
 */
export const undiscoveredTargets = (): AdditionalData =>
  new AdditionalData(
    Unit,
    'undiscoveredTargets',
    (unit: Unit): { [action: string]: [number, number][] } | null => {
      const isKnown = known(unit.player()),
        Reconnaissance = unit.destroyed()
          ? []
          : lookedAt(unit)
              .filter((tile) => !isKnown(tile))
              .map((tile): [number, number] => [tile.x(), tile.y()]);

      return Reconnaissance.length > 0 ? { Reconnaissance } : null;
    }
  );

const typesOf = (units: Unit[]): string[] =>
  units.map((unit) => typeNameOf(unit.sourceClass()));

/** Whom a stealth bombing can pick, by the tile's place, as what the page sends for a distant tile carries no more. */
export const targetChoices = (): AdditionalData =>
  new AdditionalData(
    Unit,
    'targetChoices',
    (
      unit: Unit
    ): { [action: string]: { [place: string]: string[] } } | null => {
      if (
        unit.destroyed() ||
        !unitEntry(unit)?.abilities?.includes('stealthAttack')
      ) {
        return null;
      }

      const choices = bombardTargets(unit, defaultGame)
        .map((tile): [string, string[]] => [
          `${tile.x()},${tile.y()}`,
          typesOf(stealthTargets(unit, tile, defaultGame)),
        ])
        .filter(([, types]) => types.length > 0);

      return choices.length > 0
        ? { StealthBombard: Object.fromEntries(choices) }
        : null;
    }
  );

/** Whom a stealth attack can pick out of the stack it's made on. */
export const stealthChoices = (): AdditionalData[] =>
  [StealthAttack, StealthBombard].map(
    (ActionType) =>
      new AdditionalData(
        ActionType,
        'targets',
        (action: StealthAttack | StealthBombard): string[] =>
          typesOf(action.targets())
      )
  );

/** What a Pillage, or an army's, can take from its tile, so that the player can choose. */
export const pillageTargets = (): AdditionalData =>
  new AdditionalData(Pillage, 'targets', (action: Pillage): string[] =>
    defaultGame.tileImprovements
      .getByTile(action.to())
      .filter(mayBePillaged(defaultGame.rules, pillageable))
      .map((improvement: TileImprovement): string =>
        typeNameOf(improvement.sourceClass())
      )
  );

export default actionTargets;
