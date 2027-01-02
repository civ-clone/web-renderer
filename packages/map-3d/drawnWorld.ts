import { Tile } from '@civ-clone/ui-protocol/types';
import type World from '@civ-clone/ui-client/lib/World';

/** What the land's drawn from: a world, or one whose tiles are as they're drawn. */
export type LandWorld = Pick<
  World,
  'get' | 'height' | 'topology' | 'topologyId' | 'width'
>;

/** `world`, each of its tiles as `drawn` has it. */
export const drawnWorld = (
  world: LandWorld,
  drawn: (tile: Tile) => Tile
): LandWorld => ({
  get: (x, y) => drawn(world.get(x, y)),
  height: () => world.height(),
  topology: () => world.topology(),
  topologyId: () => world.topologyId(),
  width: () => world.width(),
});

export default drawnWorld;
