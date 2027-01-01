import { City, Tile, Unit, UnitAction } from '@civ-clone/ui-protocol/types';

// What `ActiveUnitController` and the unit keys have a UI ask the player (#2178), however it draws it: a window, a
//  list, or a tile chosen on the map. Each that's given a `perform` calls it with the action to send once the player
//  has agreed to it, and not at all if they give up. But for one thing: turning back from a treaty partner's land is
//  an order too, `AbortMove`, performed as they do where it's among what's offered, as it costs the move. It's never
//  a choice of its own.
//
// An action asked for in `choose`, `chooseDistant`, `chooseNeighbour` or `offerArrival` may need agreeing to as well, as `confirm` has
//  it: an attack can break a treaty. The UI asks that itself before it calls `perform`.
//
// An answer may come to nothing, and nothing says so: things may have moved on since it was asked for. What's chosen for
//  `chooseDistant` and `chooseNeighbour`, and the answer to a notice's order (`ActiveUnitController#order`), are checked
//  again as they come back, and dropped where they no longer fit: another unit is active, say, or it's no longer
//  offered. An answer to any other is sent as it comes, for the unit it was asked about, and it's for the game to refuse
//  what can't be done any more, or to miss it while the turn is ending.

type Perform = (action: UnitAction) => void;

export type UnitOrderPrompts = {
  /** Whether something is open that has to be answered first: an order that waits for its turn isn't given over it. */
  mustAnswerFirst(): boolean;
  /** Whether a key typed now is for something open rather than for the unit: keys kept while it moved are dropped. */
  keysTaken(): boolean;
  /**
   * Asks whatever `action` needs agreed first, or calls `perform` at once where it needs nothing. `offered` are all
   *  the unit's actions for the same tile. What may need asking: breaking a treaty (one with an `enemy`), being
   *  overruled (`Overruled`, which carries the action asked for), a price (`cost`), planting a nuclear device, an
   *  attack with part of a move left, which of its `targets`, given back as the action's `choice`, and whatever a
   *  plugin's own action needs.
   */
  confirm(
    unit: Unit,
    action: UnitAction,
    offered: UnitAction[],
    perform: Perform
  ): void;
  /**
   * Moving towards a tile that offers `offered`: asks which, where that's a choice (a Caravan entering a city, a
   *  Diplomat arriving at one), and otherwise does the first, which is what moving does.
   */
  choose(unit: Unit, offered: UnitAction[], perform: Perform): void;
  /**
   * Asks where the long-range order `name` goes (M2b). Only the tiles it reaches are taken: for one of `tiles`, the
   *  world's, the action to perform is the one of `targetedActions(unit, tile)` named `name`, where there is one.
   *  Never performed before this returns.
   */
  chooseDistant(
    unit: Unit,
    name: string,
    tiles: Tile[],
    perform: Perform
  ): void;
  /**
   * Gives the order `name` for a tile beside the unit: the one it's offered for, or the one the player chooses where
   *  there are more. They're the `neighbourOrderActions(unit)` whose `nameOf` is `name`.
   */
  chooseNeighbour(unit: Unit, name: string, perform: Perform): void;
  /** Gives up the tile being chosen on the map, if one is. */
  endChoosing(): void;
  /**
   * Offers a unit whose GoTo stopped beside a choice (#357) what it can do there. `false`, offering nothing, where
   *  there isn't a choice; otherwise `closed` is called once the player has chosen or given up, and not before this
   *  returns.
   */
  offerArrival(
    unit: Unit,
    offered: UnitAction[],
    perform: Perform,
    closed: () => void
  ): boolean;
  /**
   * Says why the unit can't join `city`, the one it's in, so that the key doesn't do nothing. The rules name the
   *  `reason`, which may be one the UI has no words for, beside what it says of itself: `too-large`, with the `size`.
   */
  joinRefused(
    refusal: NonNullable<Unit['joinCityRefusal']>,
    city: City | null
  ): void;
};

export default UnitOrderPrompts;
