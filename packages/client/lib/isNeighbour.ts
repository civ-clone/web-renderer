import { Coordinate, World } from '@civ-clone/ui-protocol/types';
import topologyFor from './topologyFor';

/** Whether `a` and `b` are beside each other on `world`'s grid, over its edges too where it wraps. */
export const isNeighbour = (
  world: Pick<World, 'height' | 'topologyId' | 'width' | 'wrapsX' | 'wrapsY'>,
  a: Coordinate,
  b: Coordinate
): boolean => {
  const topology = topologyFor(world);

  return topology.directions().some((direction): boolean => {
    const [x, y] = topology.neighbour(a.x, a.y, direction) ?? [];

    return x === b.x && y === b.y;
  });
};

export default isNeighbour;
