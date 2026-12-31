// About how many turns a GoTo would take (#2290), for the unit menu's Go to row. The route is the one `GoTo.perform`
//  would follow: the first registered path finder's, from the unit's tile. Each step is priced as that search priced it
//  (`stepMovementCost`, simple-world-path), and the steps are walked as `moveAlongPath` walks them, through the rules,
//  so nothing of a rule set's is written here.

import CaptureCity from '@civ-clone/base-unit-action-capture-city/CaptureCity';
import Move from '@civ-clone/base-unit-action-move/Move';
import ShortStepChance from '@civ-clone/core-world-path/Rules/ShortStepChance';
import { PathFinderRegistry } from '@civ-clone/core-world-path/PathFinderRegistry';
import { RuleRegistry } from '@civ-clone/core-rule/RuleRegistry';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';

// A unit on a GoTo moves on while it has more than this left (`moveAlongPath`, base-unit-action-goto). The Moved rules
//  end a unit's moves when a step leaves it under 0.3 (`end-moves-when-exhausted`), which only differs from this for
//  a step that doesn't cost a whole number of thirds: none does yet.
export const stopsAt = 0.25;

// Moves compared to a millionth, as routes are (`toCostKey`, simple-world-path): three road steps of a third each spend
//  a whole move.
const epsilon = 1e-6;

// A path finder that can say what each step of its route costs (simple-world-path's `BasePathFinder`).
interface StepPricing {
  stepMovementCost(from: Tile, to: Tile): number;
}

const pricesSteps = (pathFinder: object): pathFinder is StepPricing =>
  typeof (pathFinder as Partial<StepPricing>).stepMovementCost === 'function';

// Whether a GoTo stops `unit` on `from`, a tile short of `last`, the end of its route: there's more to do there than move
//  (something to attack, a city to take), which `moveOneStep` (base-unit-action-goto) leaves the player to choose. Asked
//  as of a unit with moves, as it'll have when it's there: one with none is offered nothing.
const stopsShort = (unit: Unit, last: Tile, from: Tile): boolean => {
  const moves = unit.moves(),
    left = moves.value();

  moves.set(unit.movement().value());

  try {
    return unit
      .actions(last, from)
      .some(
        (action) => !(action instanceof Move) || action instanceof CaptureCity
      );
  } finally {
    moves.set(left);
  }
};

/**
 * The turns `unit` would move on to reach `to` on a GoTo, counting this one when it has moves left: 1 when it gets there
 *  this turn, or next turn when it has none left now. `null` when there's no route; `undefined` when there's a route but no way to price its steps.
 *
 * Where it would stop a tile short of `to` (`stopsShort`), the turns are those to that tile. Not for what the player can't
 *  see there (`unseenOn`, a submarine): turns that came out shorter would say that it's there.
 *
 * A step costing no more than the moves left spends them. A step it's short of moves for is tried with what's left,
 *  which ends its turn: it gets there with the chance the `ShortStepChance` rules give (certain with no rule, as the
 *  path finder assumes a step costs a turn). It's counted as entered when that's more likely than not. Otherwise it's
 *  tried again next turn, and a step still unlikely with a whole turn's moves adds the turns it takes on average.
 */
export const goToTurns = (
  unit: Unit,
  to: Tile,
  pathFinders: Pick<PathFinderRegistry, 'entries'>,
  rules: Pick<RuleRegistry, 'process'>,
  unseenOn: (tile: Tile) => boolean = () => false
): number | null | undefined => {
  const [PathFinder] = pathFinders.entries();

  if (!PathFinder || to === unit.tile()) {
    return null;
  }

  const pathFinder = new PathFinder(unit, unit.tile(), to),
    path = pathFinder.generate();

  if (!path) {
    return null;
  }

  if (!pricesSteps(pathFinder)) {
    return undefined;
  }

  const tiles: Tile[] = path.entries(),
    movement = unit.movement().value(),
    // The chance of getting onto a step costing `cost` with `left` moves.
    chance = (cost: number, left: number): number => {
      const [likely] = rules.process(
        ShortStepChance,
        unit,
        left,
        movement,
        cost
      );

      // Certain with no rule, as the path finder assumes; an answer that isn't a number would never settle the walk.
      return likely !== undefined && Number.isFinite(likely)
        ? Math.min(1, Math.max(0, likely))
        : 1;
    };

  if (movement <= stopsAt) {
    return undefined;
  }

  if (
    tiles.length > 1 &&
    !unseenOn(tiles[tiles.length - 1]!) &&
    stopsShort(unit, tiles[tiles.length - 1]!, tiles[tiles.length - 2]!)
  ) {
    tiles.pop();
  }

  // A unit with no moves left this turn counts from the next.
  let turns = 1,
    left = unit.moves().value() > stopsAt ? unit.moves().value() : movement;

  for (let index = 1; index < tiles.length; index++) {
    const cost = pathFinder.stepMovementCost(tiles[index - 1]!, tiles[index]!);

    for (;;) {
      if (left <= stopsAt) {
        turns++;
        left = movement;
      }

      if (cost <= left + epsilon) {
        left = Math.max(0, left - cost);

        break;
      }

      const likely = chance(cost, left);

      // A whole turn's moves and still unlikely: the turns it takes on average, the last of them spent getting there.
      if (left >= movement - epsilon && likely < 0.5) {
        turns += Math.max(0, Math.round(1 / Math.max(likely, epsilon)) - 1);
        left = 0;

        break;
      }

      // Tried with what's left, which ends the turn either way.
      left = 0;

      if (likely >= 0.5) {
        break;
      }
    }
  }

  return turns;
};

export default goToTurns;
