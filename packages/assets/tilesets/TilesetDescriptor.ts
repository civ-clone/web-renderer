import {
  TopologyId,
  createTopology,
  topologyIds,
} from '@civ-clone/core-world/topologies';
import firstFailure, { pathName } from '../lib/jsonSchema';
import { interfaceNames, requiredInterfaceNames } from '../lib/interfaceNames';
import schema from './tileset.schema.json';

// What a tileset says about itself (#56, #92): the grid it is drawn for, its native tile size, the map scales it can be
//  shown at, the sprites it has, how the sprites for each kind of thing are named and put together, and how player
//  colours go onto units and cities. Every pack has one, so the renderer can draw a pack it has never seen without code
//  changes. It is plain JSON, so a pack that arrives at runtime can bring its own.
//
// Sprite names leave out the store's prefix and extension (`terrain/hills_nes`, not `./assets/terrain/hills_nes.png`),
//  as the renderer asks for them. Sizes and offsets are in the pack's native pixels; the renderer multiplies them by
//  the map scale.
//
// `tileset.schema.json` describes the JSON, field by field, for pack authors and their editors as well as for
//  `readDescriptor`, which checks it first and then what a schema cannot say. The format says more than the map draws
//  yet (a box city's flag, #152): `validateDescriptor` refuses that, saying so.

/**
 * The one descriptor format this renderer reads, the schema's `schema` too. Any other number is refused, so a newer
 * pack is not half-drawn.
 */
export const TILESET_SCHEMA = 1;

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/**
 * Where something goes: a point in native px, or the name of an anchor the pack's sprite metadata gives each sprite
 * (`SpriteAnchors`), such as `"shield"` for the shield on each of Civ2's units, which sits somewhere different on each.
 */
export type Anchor = Point | string;

/**
 * The anchors a pack's sprites carry, by sprite name and then anchor name: `{ "units/settlers": { "shield": { x: 12,
 * y: 12 } } }`. They come with the pack's sprites (the Civ2 extractor's `metadata.json`, read from marker pixels in the
 * player's own copy), not with its descriptor, which names them only.
 */
export interface SpriteAnchors {
  [sprite: string]: { [anchor: string]: Point };
}

export interface TilesetGeometry {
  /** How far apart, in native px, neighbouring columns and rows of tiles are. */
  columnStep: number;
  rowStep: number;
  /** How far odd rows are pushed across, for staggered and hex grids. */
  oddRowShift: number;
  /** Where a tile-sized sprite's top-left corner goes in the tile. */
  anchor: Point;
  /** How far tall sprites reach out of their tile, for the layers to leave room for (#91). */
  overhang: { top: number; right: number; bottom: number; left: number };
}

/**
 * Which neighbours a family looks at: `edges` are the ones sharing an edge, `all` every neighbour. The direction
 * names come from the world's topology (#92).
 */
export type Neighbours = 'edges' | 'all';

/**
 * How a family's sprites are put together:
 * - `bitmask`: one whole-tile sprite per combination of matching neighbours (Civ1's `hills_nes`);
 * - `corners`: four quarter-tile sprites, each picked by the neighbours touching that corner (coasts);
 * - `edges`: one overlay per matching neighbour (roads, river mouths, fog);
 * - `dither`: blended through a mask.
 */
export type TransitionMethod = 'bitmask' | 'corners' | 'edges' | 'dither';

/** A family drawn from one sprite, or one per neighbour or combination of neighbours. */
export interface SpriteFamily {
  method?: TransitionMethod;
  neighbours?: Neighbours;
  /** The sprite's name, with `{placeholders}` filled from engine names and directions. */
  sprite: string;
  /** What is drawn with no matching neighbour: a sprite, or a square of colour `size` px across in the middle. */
  isolated?: string | { dot: string; size: number };
  /** How the directions in `{dirs}` are written together: `""` gives `nes`, `"-"` gives `ne-sw`. */
  join?: string;
  /**
   * For the fog family: what covers a tile the player hasn't seen beside one they have, for a set whose pictures reach
   *  above their tiles into it (Civ3's mountains and forests).
   */
  unseen?: string;
  /** Terrain this family is not drawn on. */
  skip?: string[];
  /** For each terrain, what counts as a match beside it when not the same terrain; `@water` is any water. */
  matches?: { [terrain: string]: string[] };
  /**
   * For the terrain family: terrain features drawn as a terrain of their own, over the square's terrain and joined as
   *  that terrain would be (Civ2's River, a feature on any land, where Civ1's is a terrain). A square has one when its
   *  terrain or one of its features has the name.
   */
  features?: string[];
  /**
   * For the terrain family: other pictures of a terrain fully joined (every neighbour the family looks at joins it: the
   *  same terrain, or one `matches` names), so a stretch of it isn't one tile over and over. A square picks one of them, or the usual sprite, by a
   *  stable hash of its position (`squareHash`).
   */
  variants?: TerrainPictures;
  /**
   * For the terrain family: pictures of a terrain that doesn't join its neighbours (Civ3's forests), in place of the
   *  family's own sprite. Every tile picks one by a stable hash of its position.
   */
  scattered?: TerrainPictures;
  /**
   * For the terrain family: small pictures drawn over a terrain fully joined, on about `chance` of such squares, one
   *  of them picked by a stable hash of the square's position: flavour that only turns up in larger stretches. Never on a
   *  square with a special or a hut, which are what a player looks for there.
   */
  flavour?: TerrainPictures & { chance: number };
  /**
   * Where a sprite goes in the tile, by engine name: one smaller than the tile within it, and one taller than it (Civ2's
   *  Fortress and Airbase) above it, as far as `geometry.overhang` leaves room for.
   */
  anchors?: { [name: string]: Point };
  /** Drawn over the terrain instead of under it: irrigation, for a tileset whose terrain covers the land. */
  overTerrain?: boolean;
}

/**
 * Extra pictures of a terrain (`SpriteFamily.variants`, `flavour`): `counts[terrain]` of them, by the terrain's engine
 *  name, `sprite` filled with `{terrain}`, as the family's own, and `{variant}`, 1 to the count.
 */
export interface TerrainPictures {
  sprite: string;
  counts: { [terrain: string]: number };
}

/** Civ1's coast: one strip of `cell`-wide columns, each two `quarter`-sized corners across and down. */
export interface CoastStrip {
  sprite: string;
  cell: number;
  quarter: number;
}

/**
 * One of a coast's quarter sprites, for a pack that has them by name: where its top-left corner goes in the tile, and
 * the neighbours it is picked by, in the order its name gives them.
 */
export interface CoastCorner {
  at: Point;
  neighbours: string[];
}

/**
 * A coast, in quarters each picked by the neighbours touching it: cut from one `strip` with the neighbours in `order`
 * (Civ1's), or named quarter sprites, `sprite` filled with each of `corners`' names as `{corner}` and one digit per
 * neighbour as `{bits}`, `1` for land, in the corner's order (Civ2's top quarter is named for the three it touches as NE,
 * N and NW, so `terrain/coast/n-011` has land to the N and NW). A coast has one or the other.
 */
export interface CornersFamily {
  method: 'corners';
  neighbours: Neighbours;
  strip?: CoastStrip;
  /** The order of a strip's neighbours in the bitmask, least significant first. */
  order?: string[];
  sprite?: string;
  corners?: { [corner: string]: CoastCorner };
}

/**
 * The sprites under everything. `land` may have `{terrain}`, for a sprite per terrain (Civ2's) rather than one under
 * all land (Civ1's); `under` then says, for a terrain drawn over another one's base, whose: Civ2 draws its forest,
 * hills and mountains over grassland, and has no river terrain, only the river over grassland.
 */
export interface BaseFamily {
  land: string;
  ocean: string;
  under?: { [terrain: string]: string };
  corners?: GroundCorners;
}

/**
 * A ground drawn by corners (Civ3's), on the staggered isometric grid: every picture is a tile's size and shape, but its
 *  four corners are the middles of four tiles, and it's picked by the ground of each. The coast is part of it, so the
 *  tileset has no `coast`. `land` and `ocean` are still each terrain's whole tile, shown where a tile is on its own (an
 *  order's icon), and under a picture that isn't there.
 *
 * A ground is a word of the tileset's: a land terrain's as in `{terrain}` (`names.terrain`, `under`), or one of `water`. It has no
 *  `-` in it.
 */
export interface GroundCorners {
  /**
   * A picture's name, with its `{sheet}`, and `{digits}` for the grounds to its north, west, east and south, each a
   *  place in the sheet's list: `terrain/corners/{sheet}/{digits}`.
   */
  sprite: string;
  /**
   * Each sheet's grounds, by the digit that stands for them. It has a picture of every way they can meet. One with a
   *  ground twice (Civ3's grassland, whose two kinds have their shores in different places) is only drawn from as a
   *  `uniform` one.
   */
  sheets: { [sheet: string]: string[] };
  /** The one sheet a ground is drawn from where it's at all four corners, for one that keeps to a sheet. */
  uniform?: { [ground: string]: string };
  /**
   * The name of a picture put together, as the set is imported, for grounds that no sheet has together: `{grounds}` is
   *  the four of them, in the same order, with `-` between.
   */
  composed: string;
  /** The grounds of water that touches land, at a corner or an edge, and of the rest. */
  water: {
    coast: string;
    open: string;
    /** By terrain, the ground of open water of more than one kind (Civ3's Coast, Sea and Ocean), where it isn't `open`. */
    named?: { [terrain: string]: string };
  };
}

export interface TilesetFamilies {
  base: BaseFamily;
  terrain: SpriteFamily;
  /** Left out only where the ground is drawn by corners (`base.corners`), the coast with it. */
  coast?: CornersFamily;
  riverMouth: SpriteFamily;
  irrigation: SpriteFamily;
  mine: SpriteFamily;
  pollution: SpriteFamily;
  road: SpriteFamily;
  railroad: SpriteFamily;
  /** Left out, the edge of what a player has seen is drawn without one (Civ2 has none). */
  fog?: SpriteFamily;
  special: SpriteFamily;
  hut: SpriteFamily;
  /**
   * The tile improvements only some rules have (#1243): drawn when a square has one, each one sprite, at its `anchors`
   *  entry by engine name (`Farmland`, `Fortress`, `Airbase`). Left out, a square with one is drawn as if it had none.
   *  Farmland is drawn in place of the square's irrigation, as Civ2 draws it.
   */
  farmland?: SpriteFamily;
  fortress?: SpriteFamily;
  airbase?: SpriteFamily;
}

/**
 * How player colours go on: Civ1 swaps the sprite's `keys` colours for the player's (`colours` says which of the
 * player's colours replaces each key, by index: 0, 1, … in order unless it says otherwise); other packs draw a
 * separate sprite over it, its own `keys` swapped the same way, with its top-left corner at `anchor` on the sprite
 * (`overlay`: Civ2's shield). A unit in a stack has `stack.sprite` drawn behind that, `stack.offset` from it.
 */
export type Colouring =
  | {
      mode: 'replaceColours';
      keys: string[];
      colours?: number[];
      /**
       * For a sprite shaded in its player's colours (Civ3's), how light each key is beside the colour that replaces it:
       *  from -1, black, through 0, that colour, to 1, white.
       */
      shades?: number[];
    }
  | {
      mode: 'overlay';
      sprite: string;
      keys: string[];
      colours?: number[];
      anchor: Anchor;
      stack?: { sprite: string; offset: Point };
    };

/**
 * A label written over a tile: across at `x` of the tile, on a baseline at `baseline` of it, `fontSize` native px. The
 * `x` is a part of the tile's width and `baseline` a part of its height (#97).
 */
export interface Label {
  x: number;
  baseline: number;
  fontSize: number;
}

export interface TilesetUnits {
  sprite: string;
  colouring: Colouring;
  /** Drawn over a fortified unit, whose F says so alone where it's left out. */
  fortified?: string;
  /**
   * Where a unit's sprite (and `fortified`) has its top-left corner, from the tile's: above it for a sprite taller than
   * the tile (Civ2's 64 × 48 on 64 × 32). `{ x: 0, y: 0 }` when left out.
   */
  anchor?: Point;
  /**
   * Where the copy that shows a stack is drawn, from the unit (Civ1's). Left out, a stack is shown by the colouring's
   * `stack` alone.
   */
  stackOffset?: Point;
  /**
   * For a pack whose sprites leave much of themselves empty (Civ3's), the box a window shows a unit in: what's drawn of
   *  it, made smaller where it doesn't fit. Left out, a window shows the sprite as the map does, on a tile.
   */
  window?: Size;
  /** The busy unit's letter. */
  status: Label;
}

/**
 * A sprite per style, size and walls, for `styles` cities: `{style}` is the city's civilization's style, `{size}` its
 * size's bucket (0, 1, …), `{walls}` the word for with or without walls.
 */
export interface CityStyles {
  /** The words `{style}` can be. */
  names: string[];
  /** The style of a civilization `civilizations` leaves out. */
  default: string;
  /** By civilization, as the engine names it. */
  civilizations: { [civilization: string]: string };
  /**
   * The city size each bucket starts at, in order: a city is in the last bucket whose size it has reached, the first
   * when it has reached none. `[1, 4, 8, 12]` gives sizes 1-3 bucket 0 and 12 and over bucket 3.
   */
  sizes: number[];
  walls: { plain: string; walled: string };
  /**
   * The style a city of a later era is drawn in, whatever its civilization's, by the era the engine sends (Civ2's
   * `industrial` and `modern`, M2c). A city of an era left out, or under rules that send none, is drawn in its
   * civilization's.
   */
  eras?: { [era: string]: string };
  /**
   * The word `{era}` is filled with, by the era the engine sends, for a pack whose every style has a picture for each
   *  era (Civ3's). A city sent without an era, or with one left out here, has the first of them.
   */
  eraWords?: { [era: string]: string };
  /** A style's own size buckets, where they differ from `sizes` (Civ2's industrial and modern rows). */
  sizesByStyle?: { [style: string]: number[] };
}

/**
 * The pack's own citizens (Civ2's people, M2c), in place of the interface's `city/people_<mood>_<f|m>`, for a city whose
 * rules send its citizens' era: `sprite` with `{era}` and `{face}`, and `small` with `{face}` for a pack whose era rows
 * aren't imported. `{face}` is `<mood>-<male|female>` for a working citizen (happy, content, unhappy, angry), and
 * `entertainer`, `tax-collector` or `scientist` for a specialist. A face that isn't imported is drawn with the
 * interface's.
 */
export interface TilesetPeople {
  sprite: string;
  small?: string;
  /** A worker's face, with `{culture}` too, for a city whose rules send its citizens'. One that isn't there is `sprite`'s. */
  culture?: string;
  /** A specialist's face where she is a woman, for a pack with both. One that isn't there is `sprite`'s. */
  woman?: string;
}

export interface TilesetCities {
  /**
   * `box`: Civ1's sprite in a box of the player's first colour, `inset` px in from the tile, on a box of `occupied`
   * when the city has units in it, its `colouring` swapped for the player's; `styles`: a sprite per style, size and
   * walls (`styles`), with the player's flag drawn over it by an `overlay` colouring (Civ2's `city/flag`, its keys
   * swapped for the player's colours, at each city sprite's own `flag` anchor).
   */
  mode: 'box' | 'styles';
  sprite: string;
  /** For `box` cities. */
  inset?: number;
  /** The box's colour when the city has units in it, for `box` cities. */
  occupied?: string;
  /** Any for `box` cities; an `overlay`, the flag, for `styles` cities. */
  colouring: Colouring;
  /** For `styles` cities. */
  styles?: CityStyles;
  /** Where the sprite has its top-left corner, from the tile's, as for units. `{ x: 0, y: 0 }` when left out. */
  anchor?: Point;
  /**
   * Drawn over a walled city (#688), for a pack whose city sprites don't show walls themselves: Civ1 draws the fortified
   * unit's frame over a walled city (v474.05's `MAP.C`, image 29, at the box's corner plus 1, 1). `at` is where its
   * top-left corner goes from the tile's, in native px, within the tile, `{ x: 0, y: 0 }` when left out. What reaches
   * past the tile is cut off. Not for a pack whose city sprite
   * has `{walls}`. Left out, a walled city is drawn as any other.
   */
  walls?: { sprite: string; at?: Point };
  /**
   * Where a city's size and name go: across at `x` of the tile (within it), on baselines at those parts of it, and the
   * unhappy citizen in place of the size at `disorderIcon` native px from its corner (within it). A sprite whose size
   * goes somewhere of its own has `size`, which the size is written at in place of `x` and `sizeBaseline`.
   */
  labels: {
    x: number;
    sizeBaseline: number;
    nameBaseline: number;
    fontSize: number;
    disorderIcon: Point;
    size?: Anchor;
  };
}

/**
 * The sizes the interface shows the tileset's sprites at outside the map, in CSS px (#729): a yield's icon, a citizen
 * (`step` apart, so they overlap where `step` is less than `width`) and the cursor. Each sprite is enlarged a whole
 * number of times to at least this width, then CSS shows it at this size; except the cursor, which CSS cannot resize, so
 * is shown at the enlarged size (Civ1's 13px torch at 26).
 */
export interface TilesetUi {
  icon: number;
  citizen: { width: number; step: number };
  cursor: number;
}

/**
 * A part of the tile, as parts of its width and height from its top-left corner: `{ x: 0, y: 0, width: 1, height: 1 }`
 * is the whole tile.
 */
export interface TileArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The pack's own icons for a worked square's yields on the map (#999), in place of the interface's `city/<yield>`:
 * `sprite` with `{yield}` filled from `names`, by yield as the engine names it (`Food`, `Production`, `Trade`). A yield
 * `names` leaves out, or whose icon isn't imported, is drawn with the interface's. The icons are laid out in `area`,
 * centred, closer together the more there are; the whole tile when it is left out.
 */
export interface TilesetYields {
  sprite: string;
  names: { [yieldName: string]: string };
  area?: TileArea;
}

/** Civ1's sizes, its 7px icons, 8px citizens and 13px torch doubled: what a tileset without `ui` is shown at. */
export const defaultUi: TilesetUi = {
  icon: 14,
  citizen: { width: 16, step: 12 },
  cursor: 26,
};

/**
 * Where a set comes from, as the library says (#1063): `hosted`, built into the site and fetched; `imported`, read from
 * the player's own copy of the game it comes from.
 */
export type SetSource = 'hosted' | 'imported';

/** A set's licence, shown on its entry in the library (#1063): a name, a link, and the attribution it asks for. */
export interface SetLicence {
  name: string;
  url: string;
  attribution?: string;
}

export interface TilesetDescriptor {
  schema: typeof TILESET_SCHEMA;
  kind: 'tileset';
  id: string;
  name: string;
  /** Where it comes from (#1063). */
  source?: SetSource;
  /** Its licence, for a set that has one of ours to show: an imported set's art is the player's own copy. */
  licence?: SetLicence;
  /** The grid it is drawn for, as the engine names it: a game on any other grid cannot use it. */
  grid: TopologyId;
  /** One tile's footprint, in native px. */
  tile: Size;
  geometry: TilesetGeometry;
  /**
   * The map scales it can be shown at, and the one windows show its art at. The map zooms from the smallest of them to
   *  the largest, in tenths (#1063).
   */
  scales: number[];
  defaultScale: number;
  /** The zoom a player starts on, from the smallest scale to the largest, in tenths: `defaultScale` where not given. */
  defaultZoom?: number;
  /** Where its sprites are kept: see `spriteKey`. */
  storage: { prefix: string; ext: string };
  /**
   * The tileset, by id, that the sprites this one leaves out come from: those under `assets.ui` prefixes it does not
   * have (a map pack with no interface art of its own), and missing optional ones. Not its own id. Nothing looks
   * sprites up there yet.
   */
  fallback: string | null;
  assets: {
    /** Without every one of these it is not installed. */
    required: string[];
    /** Drawn when there, skipped (or taken from `fallback`) when not. */
    optional: string[];
    /** Name prefixes that are the interface's art rather than the map's. */
    ui: string[];
  };
  /** Engine names to the words in sprite names, where they are not just the lower-cased name. */
  names: {
    terrain: { [name: string]: string };
    special: { [terrainAndFeature: string]: string };
    unit: { [name: string]: string };
    /**
     * civ.one's interface names (`interfaceNames`) to this tileset's own sprite names, where they differ (#1063):
     *  `{ "city/bulb": "icons/science" }`. A name left out is the tileset's own too (`interfaceSpriteName`).
     */
    ui?: { [interfaceName: string]: string };
  };
  families: TilesetFamilies;
  units: TilesetUnits;
  cities: TilesetCities;
  /**
   * The pack's own yield icons for the map. Left out, the map draws the interface's (`city/<yield>`) from the top-left
   * corner of the tile's box, as Civ1's always has.
   */
  yields?: TilesetYields;
  /** The pack's own citizens, for the city screen (M2c). Left out, the interface's are drawn. */
  people?: TilesetPeople;
  /** Optional in the JSON: `validateDescriptor` fills in Civ1's sizes for any it leaves out. */
  ui: TilesetUi;
}

// The placeholders the map fills in each map family's names besides the directions (`{dir}` for `edges`, `{dirs}` for
//  `bitmask`): the families it draws with `familyArt`, besides the base and the coast.
const familyValues: { [key in keyof TilesetFamilies]?: string[] } = {
  terrain: ['terrain'],
  riverMouth: [],
  road: [],
  railroad: [],
  fog: [],
  irrigation: [],
  mine: [],
  pollution: [],
  special: ['special'],
  hut: [],
  farmland: [],
  fortress: [],
  airbase: [],
};

/** The placeholders in a sprite name: `terrain/{terrain}_{dirs}` has `terrain` and `dirs`. */
const placeholders = (template: string): string[] =>
  // The one group always matches.
  Array.from(template.matchAll(/\{([a-z]+)\}/gi), ([, name]) => name!);

const listed = (names: string[]): string =>
  names.length > 0 ? `{${names.join('}, {')}}` : 'none';

// What `refuse` says a descriptor is called: its id, when it has one.
const descriptorName = (json: unknown): string => {
  const id = (json as { id?: unknown }).id;

  return typeof id === 'string' && id !== '' ? `"${id}"` : 'descriptor';
};

/**
 * `json` as a tileset descriptor, in the format this renderer reads, whether or not it can draw all of it yet (see
 * `validateDescriptor`): one `tileset.schema.json` accepts (the schema it reads, whole-pixel sizes, the lists of sprites
 * it has, families the map can put together), whose grid the engine knows, whose names have only the placeholders the
 * map fills, and whose sizes agree. Throws an `Error` saying what is wrong otherwise.
 */
export const readDescriptor = (json: unknown): TilesetDescriptor => {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    throw new Error('A tileset descriptor must be an object.');
  }

  const name = descriptorName(json),
    refuse = (problem: string): never => {
      throw new Error(`Tileset ${name}: ${problem}`);
    },
    // The topology's names for a square tile's eight neighbours, as a coast strip's bitmask has them.
    // Only its names are read, which are the same whether or not the world has edges: it is told outright all the same.
    squareDirections = createTopology('square', 2, 2, {
      x: true,
      y: true,
    }).directions(),
    failure = firstFailure(schema, json);

  // What a schema can say, in its own words: see `x-message` in the schema.
  if (failure !== null) {
    const { path, value, keyword, message } = failure,
      quarter = (json as { families?: { coast?: { strip?: CoastStrip } } })
        .families?.coast?.strip?.quarter,
      tokens: { [token: string]: string } = {
        path: pathName(path),
        parent: pathName(path.slice(0, -1)),
        value: `${JSON.stringify(value)}`,
        grids: topologyIds.join(', '),
        directions: squareDirections.join(', '),
        // The coast strip's cell, as wide as two of its quarters.
        twoQuarters: Number.isInteger(quarter)
          ? `${(quarter as number) * 2} px`
          : 'a whole number of px',
        keyword,
      };

    refuse(
      (
        message ?? '{path} is not what a tileset has there ({keyword}).'
      ).replace(
        /\{(path|parent|value|grids|directions|twoQuarters|keyword)\}/g,
        // Only the tokens named in the pattern, each of which `tokens` has.
        (_, token: string) => tokens[token]!
      )
    );
  }

  // And what it can't: the engine's names, the placeholders the map fills, and sizes that agree with each other.
  const descriptor = json as TilesetDescriptor,
    {
      id,
      grid,
      scales,
      defaultScale,
      defaultZoom,
      fallback,
      assets,
      families,
      units,
      cities,
      tile,
      geometry,
    } = descriptor;

  if (!(topologyIds as readonly string[]).includes(grid)) {
    refuse(
      `grid ${JSON.stringify(grid)} is not one of ${topologyIds.join(', ')}.`
    );
  }

  // Each neighbour's name on the descriptor's own grid, now that the engine knows it.
  const gridDirections = createTopology(grid, 2, 2, {
    x: true,
    y: true,
  }).directions();

  if (!scales.includes(defaultScale)) {
    refuse(`defaultScale ${defaultScale} is not in scales.`);
  }

  if (
    defaultZoom !== undefined &&
    (defaultZoom < Math.min(...scales) ||
      defaultZoom > Math.max(...scales) ||
      Math.abs(defaultZoom * 10 - Math.round(defaultZoom * 10)) > 1e-9)
  ) {
    refuse(
      `defaultZoom ${defaultZoom} is not a tenth from the smallest of scales to the largest.`
    );
  }

  if (fallback === id) {
    refuse(`fallback names the tileset itself: another tileset's id, or null.`);
  }

  const seen = new Set<string>();

  [...assets.required, ...assets.optional].forEach((sprite) => {
    if (seen.has(sprite)) {
      refuse(`assets lists "${sprite}" more than once.`);
    }

    seen.add(sprite);
  });

  // A sprite drawn above or left of its tile reaches out of it, as far as the layers leave room for.
  (['units', 'cities'] as const).forEach((section) => {
    const { x, y } = descriptor[section].anchor ?? { x: 0, y: 0 },
      { top, left } = geometry.overhang;

    if (-y > top || -x > left) {
      refuse(
        `${section}.anchor reaches ${Math.max(
          -y,
          0
        )} px above the tile and ${Math.max(
          -x,
          0
        )} px left of it, but geometry.overhang leaves room for ${top} above and ${left} left.`
      );
    }
  });

  // So does a tile improvement's sprite lifted above its tile (Civ2's Fortress and Airbase, #1243).
  (
    ['terrain', 'mine', 'special', 'farmland', 'fortress', 'airbase'] as const
  ).forEach((key) =>
    Object.entries(descriptor.families[key]?.anchors ?? {}).forEach(
      ([name, { x, y }]) => {
        const { top, left } = geometry.overhang;

        if (-y > top || -x > left) {
          refuse(
            `families.${key}.anchors.${name} reaches ${Math.max(
              -y,
              0
            )} px above the tile and ${Math.max(
              -x,
              0
            )} px left of it, but geometry.overhang leaves room for ${top} above and ${left} left.`
          );
        }
      }
    )
  );

  // The map fills only the placeholders it has for a name, so a name with any other is refused here rather than
  //  failing on every tile.
  const fills = (where: string, template: string, given: string[]): void => {
    const unknown = placeholders(template).filter(
      (placeholder) => !given.includes(placeholder)
    );

    if (unknown.length > 0) {
      refuse(
        `${where} has ${listed(unknown)}, but the map fills ${
          given.length > 0 ? `only ${listed(given)}` : 'none'
        } here.`
      );
    }
  };

  const { base, coast } = families;

  fills('families.base.land', base.land, ['terrain']);
  fills('families.base.ocean', base.ocean, []);

  // A terrain's other pictures (`variants`, `scattered`, `flavour`) are named with {terrain} and {variant}, which the map fills; a
  //  name without {variant} would be the same sprite for every one of them.
  (['variants', 'scattered', 'flavour'] as const).forEach((field) => {
    const pictures = families.terrain[field];

    if (pictures === undefined) {
      return;
    }

    fills(`families.terrain.${field}.sprite`, pictures.sprite, [
      'terrain',
      'variant',
    ]);

    if (!placeholders(pictures.sprite).includes('variant')) {
      refuse(
        `families.terrain.${field}.sprite must have {variant}, so that each of its pictures has a sprite of its own.`
      );
    }
  });

  if (base.under !== undefined) {
    if (!placeholders(base.land).includes('terrain')) {
      refuse(
        'families.base.under needs {terrain} in families.base.land: with one land sprite, every terrain is over the same one.'
      );
    }

    // Each terrain is over one with a base of its own: not itself, and not one that is over another in turn.
    Object.entries(base.under).forEach(([terrain, under]) => {
      if (Object.prototype.hasOwnProperty.call(base.under, under)) {
        refuse(
          `families.base.under.${terrain} is ${JSON.stringify(
            under
          )}, which is drawn over another terrain's base itself: name a terrain with a base of its own.`
        );
      }
    });
  }

  // A coast is cut from a strip, or named quarter sprites: one or the other.
  const checkCoast = (coast: CornersFamily): void => {
    const { strip, order, corners } = coast;

    if (
      strip !== undefined &&
      (corners !== undefined || coast.sprite !== undefined)
    ) {
      refuse(
        `families.coast has a strip and ${
          corners !== undefined ? 'named corners' : 'a quarter sprite'
        }: it must have one or the other.`
      );
    }

    if (strip !== undefined) {
      // A coast tile is two quarters across, and the strip's columns are tiles side by side.
      if (strip.cell !== strip.quarter * 2) {
        refuse(
          `families.coast.strip.cell must be two quarters, ${
            strip.quarter * 2
          } px, not ${JSON.stringify(strip.cell)}.`
        );
      }

      // The coast's bitmask has one bit per neighbour, and a strip's columns are cut for a square tile's eight (Civ1's),
      //  so the order names each of those once.
      if (
        order === undefined ||
        order.length !== squareDirections.length ||
        !squareDirections.every((direction) => order.includes(direction))
      ) {
        refuse(
          `families.coast.order must list each of a square tile's eight neighbours (${squareDirections.join(
            ', '
          )}) once, as a coast strip is cut for them.`
        );
      }
    } else {
      if (coast.sprite === undefined || corners === undefined) {
        refuse(
          'families.coast must have a strip, or a sprite and the corners it is named for.'
        );
      }

      if (order !== undefined) {
        refuse(
          "families.coast.order is for a strip: named corners give each quarter's own neighbours."
        );
      }

      const sprite = coast.sprite!;

      fills('families.coast.sprite', sprite, ['corner', 'bits']);

      if (
        !['corner', 'bits'].every((placeholder) =>
          placeholders(sprite).includes(placeholder)
        )
      ) {
        refuse(
          'families.coast.sprite must have {corner} and {bits}, so that each quarter and each mix of its neighbours has a sprite of its own.'
        );
      }

      if (Object.keys(corners!).length === 0) {
        refuse('families.coast.corners must name at least one corner.');
      }

      Object.entries(corners!).forEach(([corner, { at, neighbours }]) => {
        const where = `families.coast.corners.${corner}`;

        // The corner's neighbours are the descriptor's own grid's, not the square's.
        if (
          neighbours.some((direction) => !gridDirections.includes(direction)) ||
          new Set(neighbours).size !== neighbours.length
        ) {
          refuse(
            `${where}.neighbours must list neighbours on the ${grid} grid (${gridDirections.join(
              ', '
            )}), each once.`
          );
        }

        if (at.x < 0 || at.y < 0 || at.x >= tile.width || at.y >= tile.height) {
          refuse(`${where}.at must be within the tile.`);
        }
      });
    }
  };

  // The coast is a family of its own, or part of a ground drawn by corners.
  if (base.corners !== undefined && coast !== undefined) {
    refuse(
      'families.coast is for a ground that has no corners: families.base.corners draws the coast with it.'
    );
  }

  if (base.corners !== undefined) {
    const { sprite, sheets, uniform, composed, water } = base.corners,
      where = 'families.base.corners';

    // Only there do tiles meet four to a corner, half a tile across and down from their middles.
    if (grid !== 'staggered-iso') {
      refuse(`${where} is for the staggered-iso grid, not ${grid}.`);
    }

    if (tile.width % 2 !== 0 || tile.height % 2 !== 0) {
      refuse(`${where} needs a tile an even number of px across and down.`);
    }

    (
      [
        ['sprite', sprite, ['sheet', 'digits']],
        ['composed', composed, ['grounds']],
      ] as const
    ).forEach(([field, template, given]) => {
      fills(`${where}.${field}`, template, [...given]);

      if (!given.every((name) => placeholders(template).includes(name))) {
        refuse(
          `${where}.${field} must have ${given
            .map((name) => `{${name}}`)
            .join(
              ' and '
            )}, so that each of its pictures has a sprite of its own.`
        );
      }
    });

    // Each ground is one digit of a picture's name.
    Object.entries(sheets).forEach(([sheet, has]) => {
      if (has.length > 10) {
        refuse(`${where}.sheets.${sheet} must have 10 grounds at most.`);
      }

      // `{grounds}` has it between them, so with one in a ground two pictures could have one name.
      const dashed = has.find((ground) => ground.includes('-'));

      if (dashed !== undefined) {
        refuse(
          `${where}.sheets.${sheet} has ${JSON.stringify(
            dashed
          )}, but a ground must have no "-" in it.`
        );
      }
    });

    Object.entries(uniform ?? {}).forEach(([ground, sheet]) => {
      if (
        !Object.prototype.hasOwnProperty.call(sheets, sheet) ||
        !sheets[sheet]!.includes(ground)
      ) {
        refuse(
          `${where}.uniform.${ground} is ${JSON.stringify(
            sheet
          )}, which is not one of its sheets with that ground.`
        );
      }
    });

    const { named = {}, ...kinds } = water;

    Object.entries({
      ...kinds,
      ...Object.fromEntries(
        Object.entries(named).map(([terrain, ground]) => [
          `named.${terrain}`,
          ground,
        ])
      ),
    }).forEach(([kind, ground]) => {
      if (!Object.values(sheets).some((has) => has.includes(ground))) {
        refuse(
          `${where}.water.${kind} is ${JSON.stringify(
            ground
          )}, which none of its sheets has.`
        );
      }
    });

    // Nor is one a land terrain's own (`landGround`): one drawn over another's has that one's.
    Object.entries(descriptor.names.terrain).forEach(([terrain, ground]) => {
      if (
        ground.includes('-') &&
        (!Object.prototype.hasOwnProperty.call(base.under ?? {}, terrain) ||
          Object.values(base.under ?? {}).includes(terrain))
      ) {
        refuse(
          `names.terrain.${terrain} is ${JSON.stringify(
            ground
          )}, but the ground of ${where} must have no "-" in it.`
        );
      }
    });
  } else if (coast === undefined) {
    refuse(
      'families.coast must be a corners family, or the ground drawn by corners with the coast in it (families.base.corners).'
    );
  } else {
    checkCoast(coast);
  }

  (Object.entries(familyValues) as [keyof TilesetFamilies, string[]][]).forEach(
    ([key, values]) => {
      const family = families[key] as SpriteFamily | undefined;

      // Only fog and the tile improvements only some rules have may be left out: the schema requires the others.
      if (family === undefined) {
        return;
      }

      const { method, sprite, isolated } = family;

      fills(`families.${key}.sprite`, sprite, [
        ...values,
        ...(method === 'bitmask'
          ? ['dirs']
          : method === 'edges'
          ? ['dir']
          : []),
      ]);

      if (
        typeof isolated === 'string' &&
        placeholders(isolated).some(
          (placeholder) => !values.includes(placeholder)
        )
      ) {
        refuse(
          `families.${key}.isolated must name a sprite with no placeholders but ${listed(
            values
          )}.`
        );
      }
    }
  );

  fills('units.sprite', units.sprite, ['unit']);
  if (units.fortified !== undefined) {
    fills('units.fortified', units.fortified, []);
  }

  // How player colours go on: an overlay's sprites are drawn as they are named.
  const checkColouring = (section: string, colouring: Colouring): void => {
    const { keys, colours } = colouring;

    if (colours !== undefined && colours.length !== keys.length) {
      refuse(
        `${section}.colouring.colours must give a player's colour, by whole index, for each key.`
      );
    }

    if (
      colouring.mode === 'replaceColours' &&
      colouring.shades !== undefined &&
      colouring.shades.length !== keys.length
    ) {
      refuse(`${section}.colouring.shades must give a shade for each key.`);
    }

    if (colouring.mode === 'overlay') {
      if (colouring.sprite === undefined || colouring.anchor === undefined) {
        refuse(
          `${section}.colouring must name the sprite an overlay draws, and its anchor.`
        );
      }

      fills(`${section}.colouring.sprite`, colouring.sprite, []);

      if (colouring.stack !== undefined) {
        fills(`${section}.colouring.stack.sprite`, colouring.stack.sprite, []);
      }

      return;
    }

    (['sprite', 'anchor', 'stack'] as const).forEach((field) => {
      if ((colouring as { [field: string]: unknown })[field] !== undefined) {
        refuse(
          `${section}.colouring.${field} is for an overlay: replaceColours recolours the sprite itself.`
        );
      }
    });
  };

  checkColouring('units', units.colouring);

  // Something shows that a unit is one of a stack: Civ1's copy of it, or Civ2's back-shield.
  if (
    units.stackOffset === undefined &&
    (units.colouring.mode !== 'overlay' || units.colouring.stack === undefined)
  ) {
    refuse(
      "units must show a stack: a stackOffset for a copy of the unit, or an overlay colouring's stack."
    );
  }

  if (
    cities.colouring.mode === 'overlay' &&
    cities.colouring.stack !== undefined
  ) {
    refuse(
      'cities.colouring.stack is for units: a city is never one of a stack.'
    );
  }

  checkColouring('cities', cities.colouring);

  // A city is in a box (Civ1's) or drawn by style (Civ2's): each has its own fields, and not the other's.
  if (cities.mode === 'box') {
    if (cities.inset === undefined) {
      refuse('cities.inset must be a whole number of px, 0 or more.');
    }

    if (cities.occupied === undefined) {
      refuse('cities.occupied must be a colour.');
    }

    if (cities.styles !== undefined) {
      refuse(
        "cities.styles is for styles cities: a box city has one sprite, in its player's colour."
      );
    }

    fills('cities.sprite', cities.sprite, []);
  } else {
    (['inset', 'occupied'] as const).forEach((field) => {
      if (cities[field] !== undefined) {
        refuse(
          `cities.${field} is for box cities: a styles city shows its player by its flag.`
        );
      }
    });

    if (cities.styles === undefined) {
      refuse(
        'cities.styles must say which sprite each civilization, size and walls have.'
      );
    }

    if (cities.colouring.mode !== 'overlay') {
      refuse(
        "cities.colouring must be an overlay for styles cities: the flag, drawn over the city in its player's colours."
      );
    }

    const styles = cities.styles!;

    fills('cities.sprite', cities.sprite, [
      'style',
      'size',
      'walls',
      ...(styles.eraWords === undefined ? [] : ['era']),
    ]);

    if (Object.keys(styles.eraWords ?? { era: '' }).length === 0) {
      refuse('cities.styles.eraWords must have a word for at least one era.');
    }

    // Each placeholder that tells two sprites apart is in the name, or they would all be the one sprite.
    (
      [
        ['style', styles.names.length > 1, 'there is more than one style'],
        ['size', styles.sizes.length > 1, 'there is more than one size bucket'],
        [
          'walls',
          styles.walls.plain !== styles.walls.walled,
          'walled cities have a word of their own',
        ],
      ] as const
    ).forEach(([placeholder, needed, why]) => {
      if (needed && !placeholders(cities.sprite).includes(placeholder)) {
        refuse(`cities.sprite must have {${placeholder}}, as ${why}.`);
      }
    });

    if (new Set(styles.names).size !== styles.names.length) {
      refuse('cities.styles.names must list each style once.');
    }

    [
      ['cities.styles.default', styles.default],
      ...Object.entries(styles.civilizations).map(([civilization, style]) => [
        `cities.styles.civilizations.${civilization}`,
        style,
      ]),
    ].forEach(([where, style]) => {
      if (!styles.names.includes(style!)) {
        refuse(
          `${where} ${JSON.stringify(style)} is not one of cities.styles.names.`
        );
      }
    });

    const ascending = (sizes: number[]): boolean =>
      !sizes.some((size, index) => index > 0 && size <= sizes[index - 1]!);

    if (!ascending(styles.sizes)) {
      refuse(
        'cities.styles.sizes must list the size each bucket starts at, smallest first, each once.'
      );
    }

    Object.entries(styles.eras ?? {}).forEach(([era, style]) => {
      if (!styles.names.includes(style)) {
        refuse(
          `cities.styles.eras.${era} ${JSON.stringify(
            style
          )} is not one of cities.styles.names.`
        );
      }
    });

    Object.entries(styles.sizesByStyle ?? {}).forEach(([style, sizes]) => {
      if (!styles.names.includes(style)) {
        refuse(
          `cities.styles.sizesByStyle names ${JSON.stringify(
            style
          )}, which is not one of cities.styles.names.`
        );
      }

      if (sizes.length !== styles.sizes.length || !ascending(sizes)) {
        refuse(
          `cities.styles.sizesByStyle.${style} must list as many buckets as cities.styles.sizes, smallest first, each once.`
        );
      }
    });
  }

  if (cities.walls !== undefined) {
    const { sprite, at = { x: 0, y: 0 } } = cities.walls;

    fills('cities.walls.sprite', sprite, []);

    if (placeholders(cities.sprite).includes('walls')) {
      refuse(
        'cities.walls is for city sprites that show no walls: cities.sprite has {walls}, which shows them.'
      );
    }

    if (at.x < 0 || at.y < 0 || at.x >= tile.width || at.y >= tile.height) {
      refuse(
        'cities.walls.at must have a whole x and y in px, within the tile.'
      );
    }
  }

  const icon = cities.labels.disorderIcon;

  if (icon.x >= tile.width || icon.y >= tile.height) {
    refuse(
      'cities.labels.disorderIcon must have a whole x and y in px, within the tile.'
    );
  }

  // The pack's own yield icons: one per yield, each a sprite it lists, laid out within the tile.
  if (descriptor.yields !== undefined) {
    const { sprite, names: yieldNames, area } = descriptor.yields;

    fills('yields.sprite', sprite, ['yield']);

    if (!placeholders(sprite).includes('yield')) {
      refuse(
        'yields.sprite must have {yield}, so that each yield has an icon of its own.'
      );
    }

    Object.values(yieldNames).forEach((word) => {
      const icon = expandName(sprite, { yield: word });

      if (!seen.has(icon)) {
        refuse(
          `yields names the icon "${icon}", which is not in assets.required or assets.optional.`
        );
      }
    });

    if (
      area !== undefined &&
      // A little leeway for parts of the tile that don't add up exactly in floating point.
      (area.x + area.width > 1 + 1e-9 || area.y + area.height > 1 + 1e-9)
    ) {
      refuse('yields.area must be within the tile.');
    }
  }

  // Its own names for the interface's sprites (#1063): each one of the interface's names, called by a sprite it lists.
  const uiNames = descriptor.names.ui ?? {};

  Object.entries(uiNames).forEach(([name, own]) => {
    if (!interfaceNames.some((listed) => listed.name === name)) {
      refuse(
        `names.ui maps "${name}", which is not one of the interface's names.`
      );
    }

    if (!seen.has(own)) {
      refuse(
        `names.ui calls "${name}" "${own}", which is not in assets.required or assets.optional.`
      );
    }
  });

  // A set with interface art has every sprite the interface can't do without, by its own name for it.
  if (assets.ui.length > 0) {
    requiredInterfaceNames.forEach((name) => {
      const own = Object.prototype.hasOwnProperty.call(uiNames, name)
        ? uiNames[name]!
        : name;

      if (!assets.required.includes(own)) {
        refuse(
          `assets.ui says it has interface art, but assets.required doesn't list the interface's "${name}"${
            own === name ? '' : ` (its "${own}")`
          }.`
        );
      }
    });
  }

  // The pack's own citizens: each face it can be, a sprite it lists.
  if (descriptor.people !== undefined) {
    const { culture, sprite, small, woman } = descriptor.people;

    fills('people.sprite', sprite, ['era', 'face']);

    if (small !== undefined) {
      fills('people.small', small, ['face']);
    }

    if (culture !== undefined) {
      fills('people.culture', culture, ['era', 'culture', 'face']);
    }

    if (woman !== undefined) {
      fills('people.woman', woman, ['era', 'face']);
    }
  }

  // Civ1's size for each one `ui` leaves out, all of them when there is none. A new object each time, so no two
  //  tilesets share one.
  const ui: Partial<Omit<TilesetUi, 'citizen'>> & {
    citizen?: Partial<TilesetUi['citizen']>;
  } = descriptor.ui ?? {};

  return {
    ...descriptor,
    ui: {
      icon: ui.icon ?? defaultUi.icon,
      citizen: {
        width: ui.citizen?.width ?? defaultUi.citizen.width,
        step: ui.citizen?.step ?? defaultUi.citizen.step,
      },
      cursor: ui.cursor ?? defaultUi.cursor,
    },
  };
};

/**
 * What in `descriptor` the map cannot draw yet, said as `validateDescriptor` refuses it, or `null` when it can draw it
 * all. The format says more than the map draws (#152): a box city's flag, and a box city's anchor. Each goes from
 * this list as the map learns to draw it (Civ2's base per terrain, named coast quarters, shields, city styles and tall
 * sprites have).
 */
export const notDrawnYet = ({ cities }: TilesetDescriptor): string | null => {
  if (cities.mode === 'box' && cities.colouring.mode !== 'replaceColours') {
    return `cities.colouring.mode "${cities.colouring.mode}" cannot be drawn yet for box cities: only replaceColours.`;
  }

  // A box city's sprite goes `inset` in from the tile's corner: only a styles city is drawn at its anchor.
  if (
    cities.mode === 'box' &&
    cities.anchor !== undefined &&
    (cities.anchor.x !== 0 || cities.anchor.y !== 0)
  ) {
    return "cities.anchor cannot be drawn yet for box cities: only a sprite at the tile's corner, inset as they say.";
  }

  return null;
};

/**
 * `json` as a tileset descriptor, once it is one this renderer can draw from: one `readDescriptor` reads, with nothing
 * `notDrawnYet` names. Throws an `Error` saying what is wrong otherwise. The map, and every layer that casts a box
 * city's colouring to `replaceColours`, can rely on that. Whether the map can draw its grid and
 * its tile size is not checked here: that is for the map as it takes the tileset (`nativeTileSize` in
 * `lib/tilesets.ts`, and the grid's projection, `registerGrid`).
 */
export const validateDescriptor = (json: unknown): TilesetDescriptor => {
  const descriptor = readDescriptor(json),
    problem = notDrawnYet(descriptor);

  if (problem !== null) {
    throw new Error(`Tileset ${descriptorName(json)}: ${problem}`);
  }

  return descriptor;
};

// Each template split once into its text and its placeholders, `['terrain/', 'terrain', '_', 'dirs', '']`: the map
//  names a sprite this way for every one it draws, and a regular expression each time cost several times the draw.
//  Keyed by the descriptors' own templates, a few dozen of them, so it stays small: never pass it a name built at
//  draw time.
const templateParts = new Map<string, string[]>();

/**
 * `template` with each `{placeholder}` replaced from `values`: `expandName('terrain/{terrain}_{dirs}', { terrain:
 * 'hills', dirs: 'nes' })` is `terrain/hills_nes`. Throws for a placeholder with no value, so a family whose names
 * cannot be made is found rather than drawn as a hole.
 */
export const expandName = (
  template: string,
  values: { [placeholder: string]: string }
): string => {
  let parts = templateParts.get(template);

  if (parts === undefined) {
    parts = template.split(/\{([a-z]+)\}/i);
    templateParts.set(template, parts);
  }

  // A split always gives a first part, and a name after each placeholder: the parts are odd in number.
  let name = parts[0]!;

  for (let i = 1; i < parts.length; i += 2) {
    const placeholder = parts[i]!;

    if (!Object.prototype.hasOwnProperty.call(values, placeholder)) {
      throw new Error(`No value for {${placeholder}} in "${template}".`);
    }

    name += values[placeholder]! + parts[i + 1]!;
  }

  return name;
};

/**
 * Where `tileset` keeps the sprite it calls `name`: `prefix + name + ext`, the record's `name` in the asset store and
 * the `data-path` of its image in the preload container. Civ1's `terrain/land` is `./assets/terrain/land.png`, as the
 * import has always stored it, so nobody imports again. Another pack keeps its sprites under a prefix of its own,
 * `./assets/<id>/`, so the same name in two packs is two keys. Sprites are only ever looked up by this whole key.
 */
export const spriteKey = (
  { storage: { prefix, ext } }: Pick<TilesetDescriptor, 'storage'>,
  name: string
): string => `${prefix}${name}${ext}`;

export default validateDescriptor;
