import HexOddRTopology from '@civ-clone/core-world/HexOddRTopology';
import SquareTopology from '@civ-clone/core-world/SquareTopology';
import StaggeredIsoTopology from '@civ-clone/core-world/StaggeredIsoTopology';
import { ITopology } from '@civ-clone/core-world/Topology';
import { createTopology } from '@civ-clone/core-world/topologies';
import { Direction } from '@civ-clone/ui-protocol/topology';

// The shape of the world's grid, for the UI: which tile neighbours which, and which ways there are (#88). It is the
//  engine's own implementation, and the only thing the UI takes from the engine: `createTopology` and the topologies
//  it builds import nothing but each other, so they bring no rules or state with them.
//
// The world says which grid it is on (#89), and a world that does not (one sent by an older engine, or a save made
//  before the grid was recorded) is square. Only worlds on a grid with an installed tileset can be started or
//  loaded (see `supportedTopologies` and `drawnTopologies`): square, isometric and hex, each with the pixel art that
//  ships (#1063), or Civ1's or Civ2's art where it has been imported (#97).

export type Topology = ITopology<Direction>;

export type {
  Direction,
  EdgeDirection,
  TopologyId,
} from '@civ-clone/ui-protocol/topology';

/** The grids there are, for what the UI keeps per grid (the keys that move a unit). */
export type TopologyName = 'square' | 'staggered-iso' | 'hex-odd-r';

/** Which grid `topology` is, or `null` for one the UI has nothing for. */
export const topologyName = (topology: Topology): TopologyName | null =>
  topology instanceof SquareTopology
    ? 'square'
    : (topology as unknown) instanceof StaggeredIsoTopology
    ? 'staggered-iso'
    : (topology as unknown) instanceof HexOddRTopology
    ? 'hex-odd-r'
    : null;

/**
 * The topology of a world on the `topologyId` grid (square if it does not say), `width` tiles across and `height` down,
 * as the engine builds it. `wrapsX` and `wrapsY` say whether the world goes round east to west and north to south
 * (#2354): a world that does not say (one sent by an older engine, or a save made before a world could have edges)
 * wraps both ways, as every world did. The staggered and hexagonal grids need an even height to wrap north to south.
 * Throws for a grid it does not know, or a size that grid cannot be.
 */
export const topologyFor = ({
  height,
  topologyId = 'square',
  width,
  wrapsX,
  wrapsY,
}: {
  height: number;
  topologyId?: string;
  width: number;
  wrapsX?: boolean;
  wrapsY?: boolean;
}): Topology =>
  createTopology(topologyId, width, height, {
    x: wrapsX ?? true,
    y: wrapsY ?? true,
  }) as unknown as Topology;

export default topologyFor;
