import Action from '@civ-clone/core-unit/Action';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import Bombard from '@civ-clone/civ3/bombard/Bombard';
import NuclearAttack from '@civ-clone/base-unit-action-nuclear-attack/NuclearAttack';
import Rebase from '@civ-clone/civ3/bombard/Rebase';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import { basesFor } from '@civ-clone/civ3/bombard/lib/bases';
import { bombardTargets } from '@civ-clone/civ3/bombard/lib/targets';
import { nuclearTargets } from '@civ-clone/civ3/bombard/lib/nuclear';
import { defaultGame } from '@civ-clone/core-game/defaultGame';

/** The tiles among `candidates` the engine offers `unit` an `ActionType` for. */
const offered = (
  unit: Unit,
  candidates: Tile[],
  ActionType: typeof Action
): Tile[] =>
  candidates.filter((tile) =>
    unit.actions(tile).some((action: Action) => action instanceof ActionType)
  );

/** What `unit` can bombard, as far as its player can see. */
const bombardable = (unit: Unit): Tile[] =>
  offered(unit, bombardTargets(unit, defaultGame), Bombard);

/**
 * Where `unit` can be told to fire, and where it can be based (Civ2's paradrop is sent the same way), by the action's
 *  name, or `null` for a unit with nowhere to do either.
 */
export const actionTargets = (): AdditionalData =>
  new AdditionalData(
    Unit,
    'actionTargets',
    (unit: Unit): { [action: string]: Tile[] } | null => {
      const targets = Object.fromEntries(
        (
          [
            ['Bombard', bombardable(unit)],
            [
              'NuclearAttack',
              offered(unit, nuclearTargets(unit, defaultGame), NuclearAttack),
            ],
            ['Rebase', offered(unit, basesFor(unit, defaultGame), Rebase)],
          ] as [string, Tile[]][]
        ).filter(([, tiles]) => tiles.length > 0)
      );

      return Object.keys(targets).length > 0 ? targets : null;
    }
  );

export default actionTargets;
