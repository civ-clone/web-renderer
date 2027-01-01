// Which of a tileset's pictures a tile is drawn with on the 2D map, and where, in the order they're drawn (#2182): the
//  land and its coast, the terrain, what's built there, its specials and its hut. It only chooses them. `Landscape` and
//  `Fog` draw what it gives, and a test can read it with no canvas.

import {
  CoastCorner,
  SpriteFamily,
  TerrainPictures,
  TilesetDescriptor,
  expandName,
} from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import { NeighbourDirection, Tile } from '@civ-clone/ui-protocol/types';
import {
  hasImprovement,
  hasTerrainFeature,
  isSea,
  isSeen,
  routesOn,
} from '@civ-clone/ui-client/lib/tileFacts';
import cornerGround, { GroundCorner, landGround } from './cornerGround';
import { TileMarksDrawn } from './tileMarksDrawn';
import naturalWonderLooks from './naturalWonderLooks';
import squareHash from './squareHash';

/** A sprite, by its name in the tileset, `x`, `y` of the tileset's own px from the tile's corner. */
export type SpriteArt = { sprite: string; x: number; y: number };

/** A dot of colour, `size` of the tileset's own px across, in the middle of the tile. */
export type DotArt = { dot: string; size: number };

/** A coast cut from one strip (Civ1's), by which of its neighbours are land, a bit each in the tileset's order. */
export type CoastStripArt = { strip: number };

/** A coast of named quarters (Civ2's): each one's sprite, and which of the neighbours it touches are land. */
export type CoastQuarter = {
  at: CoastCorner['at'];
  sprite: string;
  bits: string;
};

export type CoastQuartersArt = { quarters: CoastQuarter[] };

/**
 * The ground of a tileset that draws it by corners (Civ3's): the pictures that meet on the tile, cut to the shape of
 *  `ground`, the tile's whole one, which is under them.
 */
export type GroundCornersArt = { ground: string; corners: GroundCorner[] };

export type TileArt =
  | SpriteArt
  | DotArt
  | CoastStripArt
  | CoastQuartersArt
  | GroundCornersArt;

/** What a tile's pictures are chosen by, beside the tile itself. */
export type TileArtView = {
  tileset: TilesetDescriptor;
  /** The ways to a tile's neighbours, as the world's topology names them: all of them, and those across an edge. */
  directions: readonly NeighbourDirection[];
  edgeDirections: readonly NeighbourDirection[];
  neighbour(direction: NeighbourDirection): Tile;
  /** Whether the tileset's art has the sprite. */
  hasSprite(name: string): boolean;
  /** The one of the tile's marks drawn over it with a sprite (`tileMarksDrawn`), or null. */
  mark(): TileMarksDrawn['sprite'];
};

// The improvements the map draws by its tileset's own families: any other is drawn from its pack's sprite, where it has
//  one.
const MAP_IMPROVEMENTS: ReadonlySet<string> = new Set([
  'Airbase',
  'Farmland',
  'Fortress',
  'Irrigation',
  'Mine',
  'Pollution',
  'Railroad',
  'Road',
]);

const spriteAt = (sprite: string, x = 0, y = 0): SpriteArt => ({
  sprite,
  x,
  y,
});

/** The ways `family` looks: those across an edge, or all of them. */
const waysOf = (
  { neighbours }: SpriteFamily,
  { directions, edgeDirections }: TileArtView
): readonly NeighbourDirection[] =>
  neighbours === 'all' ? directions : edgeDirections;

/**
 * `family`'s pictures for a tile whose neighbours in the `matched` directions match, as the tileset puts it together
 *  (#92): one sprite named for all of them (`bitmask`), one for each (`edges`), or just the sprite (no method).
 *  `values` fill the sprite name's other placeholders. When a family that joins its neighbours has none matched, its
 *  `isolated` sprite or dot is there instead, unless `isolated` is false. `anchor` names its entry in the family's
 *  `anchors`, for one that isn't the tile's size.
 */
export const familyArt = (
  family: SpriteFamily,
  matched: readonly NeighbourDirection[] = [],
  values: { [placeholder: string]: string } = {},
  { anchor, isolated = true }: { anchor?: string; isolated?: boolean } = {}
): (SpriteArt | DotArt)[] => {
  const { x, y } = (anchor === undefined
      ? undefined
      : family.anchors?.[anchor]) ?? {
      x: 0,
      y: 0,
    },
    named = (name: string, more: { [placeholder: string]: string } = {}) =>
      spriteAt(expandName(name, { ...values, ...more }), x, y);

  if (family.method === undefined) {
    return [named(family.sprite)];
  }

  if (matched.length > 0) {
    return family.method === 'edges'
      ? matched.map((dir) => named(family.sprite, { dir }))
      : [named(family.sprite, { dirs: matched.join(family.join ?? '') })];
  }

  if (!isolated || !family.isolated) {
    return [];
  }

  return [
    typeof family.isolated === 'string'
      ? named(family.isolated)
      : family.isolated,
  ];
};

/**
 * Whether `tile` is `name` to the terrain family: its terrain, or one of `features`, those the tileset draws as a
 *  terrain (Civ2's River). Civ1's tileset draws no feature that way, so to it this is the terrain alone.
 */
const isTerrain = (
  tile: Tile,
  name: string,
  features: readonly string[] | undefined
): boolean =>
  tile.terrain._ === name ||
  (features?.includes(name) === true && hasTerrainFeature(tile, name));

/** The coast round a coast tile, or nothing where the player has seen no land beside it. */
const coastArt = ({ tileset, neighbour }: TileArtView): TileArt[] => {
  // A tileset without one draws its ground by corners, the coast with it: `readDescriptor` says so.
  const { strip, order, sprite, corners } = tileset.families.coast!,
    isLand = (direction: string): boolean =>
      neighbour(direction as NeighbourDirection).isLand;

  // A strip has its order, and named quarters their corners: `readDescriptor` says so.
  if (strip !== undefined) {
    // formula from: http://forums.civfanatics.com/showpost.php?p=13507808&postcount=40
    // A bit for each of the 8 tiles round it that is land, in the order the tileset gives, least significant first.
    //  Civ1's starts with the tile to the left and goes clockwise, as its coast sprite is laid out.
    const bits = order!.reduce(
      (bits, direction, bit) => (isLand(direction) ? bits | (1 << bit) : bits),
      0
    );

    return bits > 0 ? [{ strip: bits }] : [];
  }

  const quarters = Object.entries(corners!);

  // A coast tile has land beside it, but the map may not have seen it (an unseen tile is not land to the map), or it may
  //  be where no quarter looks: then there is no coast to draw, only the ocean's base.
  if (!quarters.some(([, { neighbours }]) => neighbours.some(isLand))) {
    return [];
  }

  // Each quarter's sprite is named for the neighbours it touches, `1` for land, in its own order. One with no land
  //  beside it (Civ2's `n-000`) is drawn too, as Civ1's coast tile has its open-water quarters: a coast quarter's water
  //  is not the open ocean's, so a coast tile is all coast water. Only a coast tile has them; the open ocean is its base
  //  alone.
  return [
    {
      quarters: quarters.map(([corner, { at, neighbours }]): CoastQuarter => {
        const bits = neighbours
          .map((direction) => (isLand(direction) ? '1' : '0'))
          .join('');

        return { at, bits, sprite: expandName(sprite!, { corner, bits }) };
      }),
    },
  ];
};

/** The land or the ocean under everything else, with its coast and the mouths of the rivers beside it. */
const baseArt = (tile: Tile, view: TileArtView): TileArt[] => {
  const { tileset, neighbour } = view,
    { base, riverMouth, terrain } = tileset.families,
    // The tile's own ground, or the pictures of it and its neighbours' that meet on it.
    ground = (sprite: string): TileArt =>
      base.corners === undefined
        ? spriteAt(sprite)
        : {
            ground: sprite,
            corners: cornerGround(tile, tileset, base.corners, neighbour),
          };

  if (tile.isLand) {
    // A sprite per terrain (Civ2's), or one under all land (Civ1's, whose name has no `{terrain}`). A terrain drawn over
    //  another's base, as Civ1's River is over Grassland's, is drawn on that one's.
    return [
      ground(expandName(base.land, { terrain: landGround(tile, tileset) })),
    ];
  }

  if (!isSea(tile)) {
    return [];
  }

  return [
    ground(base.ocean),
    ...(tile.isCoast
      ? [
          ...(base.corners === undefined ? coastArt(view) : []),
          // By the edges with a river beside them: Civ1's River terrain, or Civ2's River feature on any land.
          ...familyArt(
            riverMouth,
            waysOf(riverMouth, view).filter((way) =>
              isTerrain(neighbour(way), 'River', terrain.features)
            )
          ),
        ]
      : []),
  ];
};

const irrigationArt = (tile: Tile, { tileset }: TileArtView): TileArt[] => {
  const { farmland, irrigation } = tileset.families;

  if (!hasImprovement(tile, 'Irrigation')) {
    return [];
  }

  // Farmland in place of the irrigation it's built on, for a tileset that draws it (Civ2's, #1243).
  return farmland !== undefined && hasImprovement(tile, 'Farmland')
    ? familyArt(farmland, [], {}, { anchor: 'Farmland' })
    : familyArt(irrigation);
};

/**
 * Which of `pictures` a fully joined tile of the terrain `name` is drawn with, by a stable hash of its position (`seed`
 *  apart for each kind): 1 to their count, or 0 for none, as when the set has none for it. With `usual`, the family's own
 *  sprite is one of the choices (0), as for `variants`; without, one of them is always picked.
 */
const pictureOf = (
  [x, y]: readonly [number, number],
  name: string,
  pictures: TerrainPictures | undefined,
  seed: number,
  usual: boolean = true
): number => {
  const count = pictures?.counts[name] ?? 0;

  if (count < 1) {
    return 0;
  }

  const pick = Math.floor(squareHash(x, y, seed) * (usual ? count + 1 : count));

  return usual ? pick : pick + 1;
};

/** The terrain family's pictures for `name` on `tile`, joined to the neighbours that match it. */
const terrainNamedArt = (
  tile: Tile,
  name: string,
  view: TileArtView
): TileArt[] => {
  const {
      families: { terrain },
      names,
    } = view.tileset,
    // What joins up with this terrain: the same terrain, unless the tileset says otherwise (`@water` is any water).
    matches = terrain.matches?.[name] ?? [name],
    ways = waysOf(terrain, view),
    matched = ways.filter((way) => {
      const beside = view.neighbour(way);

      return matches.some((match) =>
        match === '@water'
          ? isSea(beside)
          : isTerrain(beside, match, terrain.features) &&
            // There's nothing to join up with where a wonder is drawn in its place.
            !wonderHides(beside, match, view)
      );
    }),
    values = { terrain: names.terrain[name] ?? name.toLowerCase() },
    // Where it is in the world, for picking its pictures: the world's position of a city map's copy of it.
    { x, y } = tile.worldPosition ?? tile,
    at = [x, y] as const,
    // Fully joined, a terrain may have other pictures (a set's `variants` and `flavour`), picked by the tile's position,
    //  so a stretch of it isn't one tile over and over.
    joined = matched.length === ways.length,
    variant = joined ? pictureOf(at, name, terrain.variants, 1) : 0,
    // A variant the art hasn't got (a sheet without it, or a count too high) leaves the usual sprite in its place.
    variantSprite =
      variant > 0
        ? expandName(terrain.variants!.sprite, {
            ...values,
            variant: String(variant),
          })
        : null,
    // One that doesn't join is one of its own pictures, wherever it is.
    scattered = pictureOf(at, name, terrain.scattered, 5, false),
    // Where its picture goes, for one that isn't the tile's size.
    { x: across, y: down } = terrain.anchors?.[name] ?? { x: 0, y: 0 },
    // Flavour is left off a tile with a special, a hut or a plugin's mark, which are what a player looks for there.
    flavour =
      joined &&
      terrain.flavour !== undefined &&
      tile.goodyHut === null &&
      (tile.terrain.features ?? []).every(({ _ }) =>
        terrain.features?.includes(_)
      ) &&
      squareHash(x, y, 3) < terrain.flavour.chance &&
      view.mark() === null
        ? pictureOf(at, name, terrain.flavour, 4, false)
        : 0;

  return [
    ...(scattered > 0
      ? [
          spriteAt(
            expandName(terrain.scattered!.sprite, {
              ...values,
              variant: String(scattered),
            }),
            across,
            down
          ),
        ]
      : variantSprite !== null && view.hasSprite(variantSprite)
      ? [spriteAt(variantSprite, across, down)]
      : familyArt(terrain, matched, values, { anchor: name })),
    ...(flavour > 0
      ? [
          spriteAt(
            expandName(terrain.flavour!.sprite, {
              ...values,
              variant: String(flavour),
            })
          ),
        ]
      : []),
  ];
};

/**
 * Civ1 gives Forest and Tundra the same special, Game, but draws it as a doe on Forest and an antlered beast on Tundra
 *  (#69): the tileset names the ones not named after the feature, by `Terrain:Feature`.
 */
const specialValues = (
  tile: Tile,
  feature: string,
  names: TileArtView['tileset']['names']
): { special: string } => ({
  special:
    names.special[`${tile.terrain._}:${feature}`] ?? feature.toLowerCase(),
});

/** The sprite a tileset names a special on `tile` by. */
const specialSprite = (
  tile: Tile,
  feature: string,
  { names, families: { special } }: TileArtView['tileset']
): string => expandName(special.sprite, specialValues(tile, feature, names));

/**
 * Whether a game's plugin's natural wonder is drawn on `tile` in place of its terrain's own picture: where that rises above
 *  the tile (Civ3's Mountains), it would stand out behind the wonder, which fills the tile and no more.
 */
const wonderHides = (tile: Tile, name: string, view: TileArtView): boolean =>
  (view.tileset.families.terrain.anchors?.[name]?.y ?? 0) < 0 &&
  tile.terrain.features.some(
    ({ _: feature }) =>
      naturalWonderLooks.has(feature) &&
      view.hasSprite(specialSprite(tile, feature, view.tileset))
  );

const terrainArt = (tile: Tile, view: TileArtView): TileArt[] => {
  const { terrain } = view.tileset.families,
    { skip = [] } = terrain,
    name = tile.terrain._,
    skipped = (kind: string): boolean => skip.includes(kind);

  return [
    // The terrains the base and the coast already draw (Civ1's Ocean): drawn again here, they would hide the coastline.
    //  Where that's the sea, it's all of it, whatever the rules call it (Civ3's Coast and Sea).
    ...(skipped(name) ||
    (isSea(tile) && skipped('Ocean')) ||
    wonderHides(tile, name, view)
      ? []
      : [name]),
    // Then the features the tileset draws as terrain of their own, over the tile's (Civ2's River, a feature on any land:
    //  over its forest, hills or mountains, as Civ2 draws it).
    ...(terrain.features ?? []).filter((feature) =>
      hasTerrainFeature(tile, feature)
    ),
  ].flatMap((name) => terrainNamedArt(tile, name, view));
};

/** A mine, pollution, and the road and railroad, each looking the ways its family says (#88). */
const improvementsArt = (tile: Tile, view: TileArtView): TileArt[] => {
  const { mine, pollution, road, railroad } = view.tileset.families,
    routes = routesOn(tile, (kind) =>
      waysOf(kind === 'road' ? road : railroad, view).map((way) => ({
        way,
        tile: view.neighbour(way),
      }))
    );

  return [
    ...(hasImprovement(tile, 'Mine')
      ? familyArt(mine, [], {}, { anchor: 'Mine' })
      : []),
    ...(hasImprovement(tile, 'Pollution') ? familyArt(pollution) : []),
    ...(routes.road === null
      ? []
      : familyArt(
          road,
          routes.road.joins,
          {},
          { isolated: routes.road.alone }
        )),
    ...(routes.railroad === null
      ? []
      : familyArt(
          railroad,
          routes.railroad.joins,
          {},
          { isolated: routes.railroad.alone }
        )),
  ];
};

/** The specials, and what a game's plugins mark the tile with that the pack has a sprite for. */
const featuresArt = (tile: Tile, view: TileArtView): TileArt[] => {
  const {
      families: { special, terrain },
      names,
    } = view.tileset,
    // In place of any special it stands in for; other marks are badges over the land (`TileMarks`).
    mark = view.mark();

  return [
    ...tile.terrain.features.flatMap(({ _: feature }) => {
      // A feature drawn as terrain (Civ2's River) is not a special.
      if (
        terrain.features?.includes(feature) ||
        mark?.insteadOf?.includes(feature)
      ) {
        return [];
      }

      const values = specialValues(tile, feature, names);

      // A game's plugin's natural wonder (`naturalWonderLooks`) is drawn as a special is, from its pack's sprite by the
      //  same name (`terrain/mountfuji` on Civ1's and Civ2's), which the plugin brings for the packs it suits
      //  (`pluginArt`): nothing, and nothing said, on a pack without one.
      return naturalWonderLooks.has(feature) &&
        !view.hasSprite(specialSprite(tile, feature, view.tileset))
        ? []
        : familyArt(special, [], values, { anchor: feature });
    }),
    ...(mark === null ? [] : [spriteAt(mark.name)]),
  ];
};

/** A Fortress or an Airbase, for a tileset that draws them (#388, #1243), and a game's plugin's improvements. */
const structuresArt = (
  tile: Tile,
  { tileset, hasSprite }: TileArtView
): TileArt[] => {
  const { airbase, fortress } = tileset.families;

  return [
    ...(
      [
        [fortress, 'Fortress'],
        [airbase, 'Airbase'],
      ] as [SpriteFamily | undefined, string][]
    ).flatMap(([family, anchor]) =>
      family !== undefined && hasImprovement(tile, anchor)
        ? familyArt(family, [], {}, { anchor })
        : []
    ),
    // An improvement the map doesn't draw itself, a game's plugin's (#1822) such as Religion's Holy Site: the pack's
    //  sprite `improvements/<name>`, which the plugin brings for the packs it suits (`pluginArt`), over the tile as a
    //  mine is, or its own for the age of the player it's of (`improvements/colony-modern`), where the pack has one.
    //  Nothing on a pack without either.
    ...tile.improvements
      .filter(({ _ }) => !MAP_IMPROVEMENTS.has(_))
      .flatMap(({ _, player }) => {
        const sprite = `improvements/${_.toLowerCase()}`,
          name = [
            ...(player?.era ? [`${sprite}-${player.era}`] : []),
            sprite,
          ].find((each) => hasSprite(each));

        return name === undefined ? [] : [spriteAt(name)];
      }),
  ];
};

/** Everything drawn on `tile` but its edge with what hasn't been seen, in order: nothing for one never seen. */
export const tileArt = (tile: Tile, view: TileArtView): TileArt[] => {
  if (!isSeen(tile)) {
    return [];
  }

  const { hut, irrigation } = view.tileset.families,
    // Under the terrain, as Civ1's terrain leaves most of the land showing, unless the tileset's terrain covers it.
    overTerrain = irrigation.overTerrain === true,
    watered = irrigationArt(tile, view);

  return [
    ...baseArt(tile, view),
    ...(overTerrain ? [] : watered),
    ...terrainArt(tile, view),
    ...(overTerrain ? watered : []),
    ...improvementsArt(tile, view),
    ...featuresArt(tile, view),
    ...structuresArt(tile, view),
    ...(tile.goodyHut === null ? [] : familyArt(hut)),
  ];
};

/** The edge of what the player has seen, on a seen tile beside one that isn't. */
export const fogArt = (tile: Tile, view: TileArtView): TileArt[] => {
  const { fog } = view.tileset.families;

  // A tileset with no fog sprites draws the edge of what a player has seen without one: Civ2's, whose map shows a hard
  //  edge (M1's decision D7).
  if (fog === undefined) {
    return [];
  }

  // What reaches into an unseen tile from the land beside it is covered, for a tileset that has a picture to do it.
  if (!isSeen(tile)) {
    return fog.unseen !== undefined &&
      view.directions.some((way) => isSeen(view.neighbour(way)))
      ? [spriteAt(fog.unseen)]
      : [];
  }

  return familyArt(
    fog,
    waysOf(fog, view).filter((way) => !isSeen(view.neighbour(way)))
  );
};

export default tileArt;
