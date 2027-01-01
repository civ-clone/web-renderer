// Whose game the client sends (#613): which players are "own", whose units, cities and `Player` go out in full, and what
//  is known of each square. A client is for one player, so its view is `playerView`; an observer's can be of several
//  civilisations at once, or of the whole map.

import { InteractionRegistry } from '@civ-clone/core-diplomacy/InteractionRegistry';
import Player from '@civ-clone/core-player/Player';
import PlayerTile from '@civ-clone/core-player-world/PlayerTile';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import hasMet, { HasMetDependencies } from '../lib/hasMet';
import { hasEmbassy } from '@civ-clone/base-diplomacy/lib/embassy';
import {
  hidesUnits,
  isSeenBy,
  mayGoUnseen,
} from '@civ-clone/base-unit-seen/lib/seen';
import playerWithoutActions from '../lib/playerWithoutActions';

export type View = {
  // The players whose units, cities and `Player` go out in full; everyone else's become the `Unknown*` stand-ins.
  owners(): Player[];
  owns(player: Player): boolean;
  // The player the payload is shaped as (its research, treasury, government, actions): the first owner, or the viewed
  //  player today.
  primary(): Player;
  // What the view knows of a square: a `PlayerTile`, or `null` for one undiscovered.
  tile(tile: Tile): PlayerTile | null;
  // The `PlayerWorld` the view's squares come from, for `seenTile`'s index and the payload's `world`.
  world(): PlayerWorld;
  // The object the payload's `player` is serialised from: the primary player itself, or a stand-in for it whose
  //  `world` is the view's. Without its actions when they go on their own (`PlayerPatches.wholePlayer`).
  payload(omitActions: boolean): Player;
  // The object an owner other than the primary is serialised from, where it is reached: itself, or a stand-in whose
  //  `world` is the view's rather than its own (#328).
  member(player: Player): Player;
  hasSeen(tile: Tile): boolean;
  hasMet(other: Player): boolean;
  // Whether an embassy with them, held by whoever the view is of, brings news from inside their civilization (#1840).
  hasEmbassy(other: Player): boolean;
  // Whether `unit`, on a tile the view knows, is seen there now: always, but where the rules hide some units from
  //  others (`Seen`: Civilization III's submarines). Or whether it was on `from`, which it has just left.
  sees(unit: Unit, from?: Tile): boolean;
  // Whether `unit`, as it is now, is one that can be hidden from the view, seen or not: to look at again when what the
  //  view's own units have in sight changes.
  mayMiss(unit: Unit): boolean;
};

export type ViewDependencies = HasMetDependencies;

// What `owners` see of others' units between them: any of them seeing one is enough. The first test is all it costs
//  where the rules hide nothing.
export const sightOf = (
  owners: () => Player[],
  { rules }: ViewDependencies
): Pick<View, 'sees' | 'mayMiss'> => ({
  sees: (unit, from) =>
    rules === undefined ||
    !hidesUnits(rules) ||
    owners().some((owner) => isSeenBy(unit, owner, rules, from)),
  mayMiss: (unit) =>
    rules !== undefined &&
    hidesUnits(rules) &&
    owners().every((owner) => mayGoUnseen(unit, owner, rules)),
});

// Whether one player has an embassy with another: one established, or one the rules give (`HasEmbassy`).
export const embassyWith = (
  holder: Player,
  host: Player,
  { interactions, rules }: ViewDependencies
): boolean =>
  hasEmbassy(
    {
      interactionRegistry: interactions as InteractionRegistry,
      ruleRegistry: rules,
    },
    holder,
    host
  );

// The view of a single player, as the client has always had it. The player is asked for on every use, as the client's
//  player is read wherever it is used.
export const playerView = (
  player: () => Player,
  dependencies: ViewDependencies
): View => {
  const { playerWorlds } = dependencies,
    world = (): PlayerWorld => playerWorlds.getByPlayer(player()),
    tile = (tile: Tile): PlayerTile | null => world().getByTile(tile);

  return {
    owners: () => [player()],
    owns: (other) => other === player(),
    primary: () => player(),
    tile,
    world,
    payload: (omitActions) =>
      omitActions ? playerWithoutActions(player()) : player(),
    member: (other) => other,
    hasSeen: (seen) => Boolean(tile(seen)),
    hasMet: (other) => hasMet(player(), other, dependencies),
    hasEmbassy: (other) => embassyWith(player(), other, dependencies),
    ...sightOf(() => [player()], dependencies),
  };
};

export default playerView;
