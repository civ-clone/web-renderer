// What a player has of each luxury and strategic resource (Civilization III's `resources`), as their window is told it.

import Player from '@civ-clone/core-player/Player';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import holdingsOf from '@civ-clone/civ3/resources/lib/holdings';

/** A resource the player knows of. */
export type ToldResource = {
  /** Its class's name. */
  name: string;
  kind: 'luxury' | 'strategic';
  /** How many sources their capital has, without what they lend and with what they borrow. */
  held: number;
  lent: number;
  borrowed: number;
  /** How many they have in their land or a colony with nothing joining them to their capital. */
  unjoined: number;
  /** How many deposits of theirs have run out. */
  ranOut: number;
};

export type ToldResources = { resources: ToldResource[] };

export const resourcesTold = (player: Player): ToldResources => ({
  resources: holdingsOf(player, defaultGame).map(
    ({ borrowed, held, kind, lent, ranOut, resource, unjoined }) => ({
      name: resource,
      kind: kind as ToldResource['kind'],
      held,
      lent,
      borrowed,
      unjoined: unjoined.length,
      ranOut: ranOut.length,
    })
  ),
});

export default resourcesTold;
