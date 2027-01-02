// The built-in set's terrain table (docs/3d-renderer.md §4.1, §4.3, §10): each terrain's relief, which the land's height
//  is blended from, the colour it's drawn in, and the material whose detail is drawn over that colour close to (§4.3).
//  Keyed by the engine's names for terrains, Civ1's and Civ2's, as the client gets them (`tile.terrain._`).
//
// Heights are in world units, a square being about 1 across (§3): exaggerated, so relief reads from above (D2). The
//  palette is natural and muted.

/** How a terrain's height varies across it. */
export type ReliefShape =
  // Level: no noise.
  | 'flat'
  // Gentle swells.
  | 'rolling'
  // Sharp crests where the noise turns.
  | 'ridged'
  // A peak at the square's middle that stays inside the square (§4.1), with ridges on it.
  | 'peaked'
  // A few rounded hills of their own sizes on each square, each inside it, over gentle swells (#1511).
  | 'knolls'
  // Dunes: long crests across the wind, gentle on its side and steep on the other, running on across squares (#1366).
  | 'dunes'
  // Level, but for shallow pools dipping under the water here and there, away from its edges and its middle (#1366).
  | 'pools'
  // An ice sheet: gentle swells, raised as a sheet over the land round it, broken off in cliffs where it meets the
  //  water (#1366).
  | 'ice';

export type Relief = {
  // The height the terrain sits at.
  base: number;
  // How far the noise takes it above or below that.
  roughness: number;
  shape: ReliefShape;
};

/**
 * The surfaces the land's drawn with (§4.3), each a material whose detail (its grain, its bumps, how it shines) is
 *  drawn over the land's colour: in this order, which the land's mesh and the textures made for them share.
 */
export const SURFACES = [
  'grass',
  'plains',
  'sand',
  'rock',
  'snow',
  'forest',
  'mud',
  'tundra',
] as const;

export type Surface = (typeof SURFACES)[number];

export type TerrainEntry = {
  relief: Relief;
  // A CSS hex colour.
  colour: string;
  // The material its ground is.
  surface: Surface;
};

/**
 * The sea's floor (§4.1): shallow at the shore, falling away to `deep` within `reach` squares of land, by how far the
 *  square is from land.
 */
export const seaFloor = { shore: -0.03, deep: -0.15, reach: 3 } as const;

/**
 * A square the player has never seen (`Unknown`): no relief of its own, under cloud (§4.5); the land seen beside it
 *  carries on into it a little way (`UNDER_CLOUD` in the 3D map's `terrain/relief.ts`). Its colour is a light
 *  grey, near the cloud's, as it shows past the cloud's edge from the side, where anything dark is a strip along the
 *  land seen (#1416).
 */
export const unknownTerrain: TerrainEntry = {
  relief: { base: 0, roughness: 0, shape: 'flat' },
  colour: '#a9b3c2',
  // Never drawn: a square never seen has no surface of its own, and lends none to its neighbours.
  surface: 'grass',
};

// What a terrain the table doesn't know is drawn as.
const grassland: TerrainEntry = {
  relief: { base: 0.03, roughness: 0.015, shape: 'rolling' },
  colour: '#6b8746',
  surface: 'grass',
};

export const terrainTable: { readonly [terrain: string]: TerrainEntry } = {
  // The sea's floor is `seaFloor`'s, by distance from land: this is its deepest.
  Ocean: {
    // A calm floor: the sea's surface (slice 1.4) lies over it.
    relief: { base: seaFloor.deep, roughness: 0.003, shape: 'rolling' },
    colour: '#33505f',
    surface: 'sand',
  },
  // Shallower water, where a game has terrains of its own for it: its floor is by distance from land all the same.
  Sea: {
    relief: { base: seaFloor.deep, roughness: 0.003, shape: 'rolling' },
    colour: '#3a5a69',
    surface: 'sand',
  },
  Coast: {
    relief: { base: seaFloor.deep, roughness: 0.003, shape: 'rolling' },
    colour: '#426674',
    surface: 'sand',
  },
  Grassland: grassland,
  Plains: {
    relief: { base: 0.025, roughness: 0.01, shape: 'rolling' },
    colour: '#99935a',
    surface: 'plains',
  },
  Desert: {
    relief: { base: 0.025, roughness: 0.12, shape: 'dunes' },
    colour: '#c4ab78',
    surface: 'sand',
  },
  Tundra: {
    relief: { base: 0.035, roughness: 0.015, shape: 'rolling' },
    colour: '#8a8d78',
    surface: 'tundra',
  },
  Arctic: {
    relief: { base: 0.05, roughness: 0.02, shape: 'ice' },
    colour: '#dfe6ea',
    surface: 'snow',
  },
  Glacier: {
    relief: { base: 0.08, roughness: 0.03, shape: 'ice' },
    colour: '#e7eff3',
    surface: 'snow',
  },
  Forest: {
    relief: { base: 0.04, roughness: 0.02, shape: 'rolling' },
    colour: '#40583a',
    surface: 'forest',
  },
  Jungle: {
    relief: { base: 0.03, roughness: 0.02, shape: 'rolling' },
    colour: '#355a36',
    surface: 'forest',
  },
  // A low, wet hollow, close to the water.
  Swamp: {
    relief: { base: 0.005, roughness: 0.004, shape: 'pools' },
    colour: '#4f5b3d',
    surface: 'mud',
  },
  // Civ1's river is a terrain of its own: a low valley.
  River: {
    relief: { base: 0.012, roughness: 0.006, shape: 'rolling' },
    colour: '#5d7c4f',
    surface: 'grass',
  },
  Hills: {
    // Swells as high as a ridged hill's were, so rivers come down off them fast (#1391), and the knolls and ridges on
    //  them round a shelf where a unit stands (`KNOLLS`, `HILL_RIDGES`, `HILL_SHELF` in the 3D map's `terrain/relief.ts`).
    relief: { base: 0.16, roughness: 0.03, shape: 'knolls' },
    colour: '#7b7650',
    surface: 'plains',
  },
  Mountains: {
    relief: { base: 0.75, roughness: 0.15, shape: 'peaked' },
    colour: '#77726a',
    surface: 'rock',
  },
};

/**
 * The table's entry for a terrain, `Unknown`'s for one never seen, and `Grassland`'s for one it doesn't know. One with a
 *  cover of its own, `Hills+Forest`, has the first's relief and the second's colour and surface.
 */
export const terrainEntry = (terrain: string): TerrainEntry => {
  const [ground, cover] = terrain.split('+') as [string, string | undefined];

  return cover === undefined
    ? entryFor(ground)
    : { ...entryFor(cover), relief: entryFor(ground).relief };
};

const entryFor = (terrain: string): TerrainEntry =>
  terrain === 'Unknown'
    ? unknownTerrain
    : (Object.prototype.hasOwnProperty.call(terrainTable, terrain)
        ? terrainTable[terrain]
        : undefined) ?? grassland;
