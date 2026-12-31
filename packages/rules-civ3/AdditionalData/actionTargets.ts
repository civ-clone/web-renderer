import Action from '@civ-clone/core-unit/Action';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import Airlift from '@civ-clone/base-unit-action-airlift/Airlift';
import Bombard from '@civ-clone/civ3/bombard/Bombard';
import NuclearAttack from '@civ-clone/base-unit-action-nuclear-attack/NuclearAttack';
import Paradrop from '@civ-clone/base-unit-action-paradrop/Paradrop';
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
import { helicopterFor, ownRange } from '@civ-clone/civ3/airborne/lib/drops';
import { isAircraft } from '@civ-clone/civ3/bombard/lib/aircraft';
import { isPrecise } from '@civ-clone/civ3/bombard/lib/precision';
import { mayBePillaged } from '@civ-clone/base-unit-action-pillage/lib/mayBePillaged';
import { nuclearTargets } from '@civ-clone/civ3/bombard/lib/nuclear';
import { pillageable } from '@civ-clone/civ3/unit/Rules/Unit/action';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';
import { unitEntry } from '@civ-clone/civ3/unit/unitTable';

/** The tiles among `candidates` the engine offers `unit` an `ActionType` for, and not one that extends it. */
const offered = (
  unit: Unit,
  candidates: Tile[],
  ActionType: typeof Action
): Tile[] =>
  candidates.filter((tile) =>
    unit
      .actions(tile)
      .some((action: Action) => action.sourceClass() === ActionType)
  );

const within = (unit: Unit, range: number): Tile[] =>
  range > 0 ? unit.tile().getSurroundingArea(range).entries() : [];

/** How far `unit` can be dropped: by its own means, or by a Helicopter's where it is. */
const dropRange = (unit: Unit): number => {
  const helicopter = helicopterFor(unit, unit.tile(), 0, defaultGame);

  return Math.max(
    ownRange(unit),
    helicopter === null ? 0 : unitEntry(helicopter)?.operationalRange ?? 0
  );
};

/** Where each order goes that a unit can be given for a tile it isn't next to. */
const orders: [
  name: string,
  ActionType: typeof Action,
  candidates: (unit: Unit) => Tile[]
][] = [
  // As far as its player can see.
  ['Bombard', Bombard, (unit) => bombardTargets(unit, defaultGame)],
  [
    'PrecisionStrike',
    PrecisionStrike,
    (unit) =>
      isPrecise(unit, defaultGame)
        ? defaultGame.cities
            .entries()
            .filter((city) => !city.destroyed())
            .map((city) => city.tile())
        : [],
  ],
  ['NuclearAttack', NuclearAttack, (unit) => nuclearTargets(unit, defaultGame)],
  ['Rebase', Rebase, (unit) => basesFor(unit, defaultGame)],
  ['Paradrop', Paradrop, (unit) => within(unit, dropRange(unit))],
  [
    'Airlift',
    Airlift,
    (unit) =>
      defaultGame.cities.getByTile(unit.tile()) === null
        ? []
        : defaultGame.cities
            .getByPlayer(unit.player())
            .filter((city) => !city.destroyed())
            .map((city) => city.tile()),
  ],
];

/** Where `unit` can be sent to look: its range is wide, and there is nothing more to ask of each tile in it. */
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
      const targets = Object.fromEntries(
        [
          ...orders.map(([name, ActionType, candidates]): [string, Tile[]] => [
            name,
            offered(unit, candidates(unit), ActionType),
          ]),
          ['Reconnaissance', lookedAt(unit)] as [string, Tile[]],
        ].filter(([, tiles]) => tiles.length > 0)
      );

      return Object.keys(targets).length > 0 ? targets : null;
    }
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
