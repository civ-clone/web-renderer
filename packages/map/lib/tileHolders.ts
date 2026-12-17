import { City, Coordinate, World } from '@civ-clone/ui-protocol/types';
import { Territories } from './territory';
import topologyFor from '@civ-clone/ui-client/lib/topologyFor';

// Apart from `territory.ts`, which the 3D map loads: this reads a world's data, which needs the topologies' own code.

/**
 * Who holds each of `tiles` in the world as `world`'s data has it, a player's own view (`City.player.world`, #1976):
 *  by the tile's key (`x,y`), the city whose `territory` takes it in. A tile no one holds isn't listed, nor one whose
 *  city the player doesn't know of (`Tile.holder` is all there is to say of it).
 */
export const tileHolders = (
  world: World,
  tiles: readonly Coordinate[]
): Map<string, City> => {
  const byKey = new Map(
      world.tiles.map((tile) => [`${tile.x},${tile.y}`, tile])
    ),
    topology = topologyFor(world),
    territories = new Territories({
      get: (x, y) => {
        const tile = byKey.get(`${x},${y}`);

        return { city: tile?.city ?? null, holder: tile?.holder };
      },
      height: () => world.height,
      tiles: () =>
        world.tiles.filter(
          ({ city, holder }) => city !== null || holder !== undefined
        ),
      topology: () => topology,
      width: () => world.width,
    }),
    holders = new Map<string, City>();

  territories.update([]);

  tiles.forEach(({ x, y }) => {
    const tile = territories.holderOf(x, y),
      city =
        tile === null ? null : byKey.get(`${tile.x},${tile.y}`)?.city ?? null;

    if (city !== null) {
      holders.set(`${x},${y}`, city);
    }
  });

  return holders;
};

export default tileHolders;
