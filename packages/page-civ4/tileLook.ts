import { TileLook } from '@civ-clone/ui-client/lib/drawnTile';

// What each improvement the maps don't know is drawn as, by those they do: fields, a mine, a fort.
const improvementsAs: { [name: string]: string } = {
    Farm: 'Irrigation',
    Plantation: 'Irrigation',
    Winery: 'Irrigation',
    Quarry: 'Mine',
    Fort: 'Fortress',
  },
  terrainsAs: { [name: string]: string } = { Ice: 'Arctic' },
  // What covers the ground, or shapes it, and so isn't drawn on it as a resource is.
  ground = ['Hill', 'Forest', 'Jungle', 'FloodPlains', 'Fallout', 'River'],
  // A river runs along the edge between two tiles, both of which have it: it's drawn through the one to its north or
  //  west alone, or it would be two. But where it turns round a tile's north-west corner, those to its north and west
  //  touch only at that corner, so the tile inside the bend joins them.
  isDrawnThrough = (edges: readonly string[]): boolean =>
    edges.includes('e') ||
    edges.includes('s') ||
    (edges.includes('n') && edges.includes('w'));

/**
 * How Civilization IV's land is drawn: its hills, woods and jungle are features of its terrains, where the maps have a
 *  terrain for each, and its rivers run along tiles' edges, where theirs run through tiles.
 */
export const tileLookOfCiv4: TileLook = ({ terrain, improvements }) => {
  const has = (name: string): boolean =>
      terrain.features.some(({ _ }) => _ === name),
    cover = has('Forest') ? 'Forest' : has('Jungle') ? 'Jungle' : null,
    // A flooded plain is green, in the desert it runs through.
    own = has('FloodPlains') ? 'Grassland' : terrainsAs[terrain._] ?? terrain._;

  return {
    terrain: has('Hill')
      ? cover === null
        ? 'Hills'
        : `Hills+${cover}`
      : cover ?? own,
    features: [
      ...terrain.features
        .map(({ _ }) => _)
        .filter((name) => !ground.includes(name)),
      ...(terrain.features as readonly { _: string; edges?: string[] }[])
        .filter(
          ({ _, edges }) =>
            _ === 'River' && (edges === undefined || isDrawnThrough(edges))
        )
        .map(({ _ }) => _),
    ],
    improvements: [
      ...improvements.map(({ _ }) => improvementsAs[_] ?? _),
      ...(has('Fallout') ? ['Pollution'] : []),
    ],
  };
};

export default tileLookOfCiv4;
