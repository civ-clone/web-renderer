import {
  EntityInstance,
  NeighbourDirection,
  Tile,
} from '@civ-clone/ui-protocol/types';
import {
  CoastCorner,
  CoastStrip,
  SpriteFamily,
  TerrainPictures,
  TilesetDescriptor,
  expandName,
} from '@civ-clone/ui-assets/tilesets/TilesetDescriptor';
import TerrainAbstract from './TerrainAbstract';
import squareHash from '../../lib/squareHash';
import tileMarksDrawn from '../../lib/tileMarksDrawn';
import naturalWonderLooks from '../../lib/naturalWonderLooks';
import { isDrawable } from '@civ-clone/ui-assets/lib/imageSize';
import {
  hasPreloadedImage,
  onPreloadedImagesChanged,
} from '@civ-clone/ui-assets/lib/getPreloadedImage';
import { s } from '@dom111/element';

type Improvement = 'Mine' | 'Pollution' | 'Railroad' | 'Road';

type ImprovementLookup = {
  [key in Improvement]: boolean;
};

// The composed coast tile is a pure function of the tileset and the 8-neighbour
// bitmask, and is always built at the sprite's own size, so this tops out at 256
// small canvases a tileset instead of allocating one per coast tile per render.
// A coast of named quarters is cached the same way, by the bits each quarter was
// picked by.
const coastTileCache = new Map<string, HTMLCanvasElement>();

onPreloadedImagesChanged(() => coastTileCache.clear());

// We divide the tile into four quarters (8x8 in Civ1) and for each of these we
// want a 3 bit bitmask of the surrounding tiles. We do this by looking at the 3
// least significant bits for the top left quarter and shift the mask to the right
// as we are going around the tile. This way we are "rotating" our bitmask. The
// result are our column offsets into the strip (ter257.pic in Civ1), each column
// `cell` px wide.
const buildCoastTile = (
  sprite: CanvasImageSource,
  bitmask: number,
  tilesetId: string,
  { cell, quarter }: CoastStrip
): HTMLCanvasElement => {
  const key = `${tilesetId}:${bitmask}`,
    cached = coastTileCache.get(key);

  if (cached) {
    return cached;
  }

  const topLeftSubtileOffset = bitmask & 7,
    topRightSubtileOffset = (bitmask >> 2) & 7,
    bottomRightSubtileOffset = (bitmask >> 4) & 7,
    bottomLeftSubtileOffset = ((bitmask >> 6) & 7) | ((bitmask & 1) << 2),
    image = s<HTMLCanvasElement>(
      `<canvas height="${cell}" width="${cell}"></canvas>`
    ),
    imageContext = image.getContext('2d') as CanvasRenderingContext2D;

  imageContext.drawImage(
    sprite,
    topLeftSubtileOffset * cell,
    0,
    quarter,
    quarter,
    0,
    0,
    quarter,
    quarter
  );
  imageContext.drawImage(
    sprite,
    topRightSubtileOffset * cell + quarter,
    0,
    quarter,
    quarter,
    quarter,
    0,
    quarter,
    quarter
  );
  imageContext.drawImage(
    sprite,
    bottomRightSubtileOffset * cell + quarter,
    quarter,
    quarter,
    quarter,
    quarter,
    quarter,
    quarter,
    quarter
  );
  imageContext.drawImage(
    sprite,
    bottomLeftSubtileOffset * cell,
    quarter,
    quarter,
    quarter,
    0,
    quarter,
    quarter,
    quarter
  );

  coastTileCache.set(key, image);

  return image;
};

/**
 * A coast tile put together from named quarter sprites (Civ2's): each of `quarters`, the sprite its neighbours picked,
 *  at its `at` in a canvas the tile's size. Cached by `key` only when every quarter could be drawn,
 *  so a sprite that is not loaded yet is not left out for the rest of the session.
 */
const buildCornersTile = (
  quarters: { at: CoastCorner['at']; sprite: CanvasImageSource }[],
  key: string,
  { width, height }: TilesetDescriptor['tile']
): HTMLCanvasElement | null => {
  const drawable = quarters.filter(({ sprite }) => isDrawable(sprite));

  if (drawable.length === 0) {
    return null;
  }

  const image = s<HTMLCanvasElement>(
      `<canvas height="${height}" width="${width}"></canvas>`
    ),
    imageContext = image.getContext('2d') as CanvasRenderingContext2D;

  drawable.forEach(({ at: { x, y }, sprite }) =>
    imageContext.drawImage(sprite, x, y)
  );

  if (drawable.length === quarters.length) {
    coastTileCache.set(key, image);
  }

  return image;
};

// The improvements the map draws by its tileset's own families: any other is drawn from its pack's sprite, where it has
//  one (`renderStructures`).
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

/**
 * The tile's own scenery: land/ocean, irrigation, terrain, improvements,
 * terrain features and goody huts.
 *
 * These were six separate world-sized canvases that the portal composited in
 * this order on every render, even though none of them is ever toggled
 * independently and they only change when a tile changes. Drawing them onto one
 * canvas in the same order is the same picture for a sixth of the memory and a
 * sixth of the compositing.
 */
export class Landscape extends TerrainAbstract {
  protected override drawTile(
    tile: Tile,
    offsetX: number,
    offsetY: number
  ): void {
    if (tile.terrain._ === 'Unknown') {
      return;
    }

    [offsetX, offsetY] = this.anchored(offsetX, offsetY);

    // Under the terrain, as Civ1's terrain leaves most of the land showing, unless the tileset's terrain covers it.
    const irrigationOverTerrain =
      this.tileset().families.irrigation.overTerrain === true;

    this.renderLand(tile, offsetX, offsetY);

    if (!irrigationOverTerrain) {
      this.renderIrrigation(tile, offsetX, offsetY);
    }

    this.renderTerrain(tile, offsetX, offsetY);

    if (irrigationOverTerrain) {
      this.renderIrrigation(tile, offsetX, offsetY);
    }

    this.renderImprovements(tile, offsetX, offsetY);
    this.renderFeatures(tile, offsetX, offsetY);
    this.renderStructures(tile, offsetX, offsetY);
    this.renderGoodyHut(tile, offsetX, offsetY);
  }

  protected renderLand(tile: Tile, offsetX: number, offsetY: number): void {
    const tileset = this.tileset(),
      { base, coast, riverMouth } = tileset.families;

    if (tile.isLand) {
      // A sprite per terrain (Civ2's), or one under all land (Civ1's, whose name has no `{terrain}`). A terrain drawn over
      //  another's base, as Civ1's River is over Grassland's, is drawn on that one's.
      const name = base.under?.[tile.terrain._] ?? tile.terrain._;

      this.drawImage(
        expandName(base.land, {
          terrain: tileset.names.terrain[name] ?? name.toLowerCase(),
        }),
        offsetX,
        offsetY
      );

      return;
    }

    if (!tile.isWater) {
      return;
    }

    this.drawImage(base.ocean, offsetX, offsetY);

    if (!tile.isCoast) {
      return;
    }

    // A strip has its order, and named quarters their corners: `readDescriptor` says so.
    if (coast.strip !== undefined) {
      this.renderCoastStrip(tile, coast.strip, coast.order!, offsetX, offsetY);
    } else {
      this.renderCoastCorners(tile, offsetX, offsetY);
    }

    // By the edges with a river beside them: Civ1's River terrain, or Civ2's River feature on any land.
    this.drawFamily(
      riverMouth,
      this.filterNeighbours(
        tile,
        (tile: Tile): boolean =>
          this.isTerrain(tile, 'River', tileset.families.terrain.features),
        this.familyDirections(riverMouth)
      ),
      {},
      offsetX,
      offsetY
    );
  }

  /** Civ1's coast: a coast square cut from one strip, by a bitmask of all eight neighbours in the tileset's order. */
  protected renderCoastStrip(
    tile: Tile,
    strip: CoastStrip,
    order: string[],
    offsetX: number,
    offsetY: number
  ): void {
    const sprite = this.getPreloadedImage(strip.sprite),
      // formula from: http://forums.civfanatics.com/showpost.php?p=13507808&postcount=40
      // Build a bit mask of all 8 surrounding tiles, setting the bit if the tile is not an
      // ocean tile, in the order the tileset gives, least significant first. Civ1's starts
      // with the tile to the left and goes clockwise, as its coast sprite is laid out.
      bitmask = order.reduce(
        (bitmask: number, direction: string, bit: number): number =>
          this.world().getNeighbour(tile, direction as NeighbourDirection)
            .isLand
            ? bitmask | (1 << bit)
            : bitmask,
        0
      );

    // There is at least one surrounding tile that is not ocean, so we need
    // to render coast. The sprite check covers a strip that is missing, which
    // would be an empty coast tile cached for the rest of the session.
    if (bitmask > 0 && isDrawable(sprite)) {
      this.putImage(
        buildCoastTile(sprite, bitmask, this.tileset().id, strip),
        offsetX,
        offsetY
      );
    }
  }

  /**
   * A coast of named quarters (Civ2's): each quarter's sprite named for the neighbours it touches, `1` for land, in its
   *  own order, and drawn at its place in the tile. A quarter with no land beside it (Civ2's `n-000`) is drawn too, as
   *  Civ1's coast square has its open-water quarters: a coast quarter's water is not the open ocean's, so a coast tile
   *  is all coast water. Only a coast tile has them; the open ocean is its base alone.
   */
  protected renderCoastCorners(
    tile: Tile,
    offsetX: number,
    offsetY: number
  ): void {
    const tileset = this.tileset(),
      { sprite, corners } = tileset.families.coast,
      quarters = Object.entries(corners!).map(
        ([corner, { at, neighbours }]) => ({
          corner,
          at,
          bits: neighbours
            .map((direction) =>
              this.world().getNeighbour(tile, direction as NeighbourDirection)
                .isLand
                ? '1'
                : '0'
            )
            .join(''),
        })
      );

    // A coast tile has land beside it, but the map may not have seen it (an unseen tile is not land to the map), or it
    //  may be where no quarter looks: then there is no coast to draw, only the ocean's base.
    if (quarters.every(({ bits }) => !bits.includes('1'))) {
      return;
    }

    // The sprites are only looked up for a tile not already put together.
    const key = `${tileset.id}:${quarters.map(({ bits }) => bits).join(':')}`,
      image =
        coastTileCache.get(key) ??
        buildCornersTile(
          quarters.map(({ corner, at, bits }) => ({
            at,
            sprite: this.getPreloadedImage(
              expandName(sprite!, { corner, bits })
            ),
          })),
          key,
          tileset.tile
        );

    if (image !== null) {
      this.putImage(image, offsetX, offsetY);
    }
  }

  protected renderIrrigation(
    tile: Tile,
    offsetX: number,
    offsetY: number
  ): void {
    const { farmland, irrigation } = this.tileset().families;

    if (!this.hasImprovement(tile, 'Irrigation')) {
      return;
    }

    // Farmland in place of the irrigation it's built on, for a tileset that draws it (Civ2's, #1243).
    if (farmland !== undefined && this.hasImprovement(tile, 'Farmland')) {
      this.drawOptionalFamily(farmland, 'Farmland', offsetX, offsetY);

      return;
    }

    this.drawFamily(irrigation, [], {}, offsetX, offsetY);
  }

  /** Whether `tile` has the tile improvement whose engine name is `name`. */
  protected hasImprovement(tile: Tile, name: string): boolean {
    return tile.improvements.some(
      (improvement: EntityInstance): boolean => improvement._ === name
    );
  }

  /**
   * One of the families only some tilesets have (#1243), at its `anchors` entry for `name` (Civ2's Fortress and
   *  Airbase are taller than the tile, and lifted above it), at this layer's scale.
   */
  protected drawOptionalFamily(
    family: SpriteFamily,
    name: string,
    offsetX: number,
    offsetY: number
  ): void {
    const { x, y } = family.anchors?.[name] ?? { x: 0, y: 0 },
      scale = this.scale();

    this.drawFamily(family, [], {}, offsetX + x * scale, offsetY + y * scale);
  }

  /**
   * A Fortress or an Airbase on the square, over the rest of its scenery, for a tileset that draws them (#388, #1243).
   */
  protected renderStructures(
    tile: Tile,
    offsetX: number,
    offsetY: number
  ): void {
    const { airbase, fortress } = this.tileset().families;

    (
      [
        [fortress, 'Fortress'],
        [airbase, 'Airbase'],
      ] as [SpriteFamily | undefined, string][]
    ).forEach(([family, name]): void => {
      if (family !== undefined && this.hasImprovement(tile, name)) {
        this.drawOptionalFamily(family, name, offsetX, offsetY);
      }
    });

    // An improvement the map doesn't draw itself, a game's plugin's (#1822) such as Religion's Holy Site: the pack's
    //  sprite `improvements/<name>`, which the plugin brings for the packs it suits (`pluginArt`), over the square as a
    //  mine is. Nothing on a pack without one.
    tile.improvements.forEach(({ _: name }): void => {
      if (MAP_IMPROVEMENTS.has(name)) {
        return;
      }

      const path = `improvements/${name.toLowerCase()}`;

      if (hasPreloadedImage(path, this.tileset())) {
        this.drawImage(path, offsetX, offsetY);
      }
    });
  }

  protected renderTerrain(tile: Tile, offsetX: number, offsetY: number): void {
    const { terrain } = this.tileset().families,
      name = tile.terrain._;

    // The terrains the base and the coast already draw (Civ1's Ocean): drawn again here, they would hide the coastline.
    if (!terrain.skip?.includes(name)) {
      this.renderTerrainNamed(tile, name, offsetX, offsetY);
    }

    // Then the features the tileset draws as terrain of their own, over the square's (Civ2's River, a feature on any
    //  land: over its forest, hills or mountains, as Civ2 draws it).
    terrain.features?.forEach((feature) => {
      if (this.hasFeature(tile, feature)) {
        this.renderTerrainNamed(tile, feature, offsetX, offsetY);
      }
    });
  }

  /** The terrain family's sprite for `name` on `tile`, joined to the neighbours that match it. */
  protected renderTerrainNamed(
    tile: Tile,
    name: string,
    offsetX: number,
    offsetY: number
  ): void {
    const {
      families: { terrain },
      names,
    } = this.tileset();

    // What joins up with this terrain: the same terrain, unless the tileset says otherwise (`@water` is any water).
    const matches = terrain.matches?.[name] ?? [name],
      directions = this.familyDirections(terrain),
      matched = this.filterNeighbours(
        tile,
        (adjoiningTile: Tile): boolean =>
          matches.some((match) =>
            match === '@water'
              ? adjoiningTile.isWater
              : this.isTerrain(adjoiningTile, match, terrain.features)
          ),
        directions
      ),
      values = { terrain: names.terrain[name] ?? name.toLowerCase() },
      // Fully joined, a terrain may have other pictures (a set's `variants` and `flavour`), picked by the square's
      //  position, so a stretch of it isn't one tile over and over.
      joined = matched.length === directions.length,
      variant = joined ? this.pictureOf(tile, name, terrain.variants, 1) : 0;

    // A variant the art hasn't got (a sheet without it, or a count too high) leaves the usual sprite in its place.
    const variantSprite =
      variant > 0
        ? expandName(terrain.variants!.sprite, {
            ...values,
            variant: String(variant),
          })
        : null;

    if (
      variantSprite !== null &&
      hasPreloadedImage(variantSprite, this.tileset())
    ) {
      this.drawImage(variantSprite, offsetX, offsetY);
    } else {
      this.drawFamily(terrain, matched, values, offsetX, offsetY);
    }

    // Flavour is left off a tile with a special, a hut or a plugin's mark, which are what a player looks for there.
    const flavour =
      joined &&
      terrain.flavour !== undefined &&
      tile.goodyHut === null &&
      (tile.terrain.features ?? []).every(({ _ }) =>
        terrain.features?.includes(_)
      ) &&
      squareHash(...this.positionOf(tile), 3) < terrain.flavour.chance &&
      tileMarksDrawn(tile, this.tileset()).sprite === null
        ? this.pictureOf(tile, name, terrain.flavour, 4, false)
        : 0;

    if (flavour > 0) {
      this.drawImage(
        expandName(terrain.flavour!.sprite, {
          ...values,
          variant: String(flavour),
        }),
        offsetX,
        offsetY
      );
    }
  }

  /** Where `tile` is in the world, for picking its pictures: the world's position of a city map's copy of it. */
  protected positionOf(tile: Tile): [number, number] {
    const { x, y } = tile.worldPosition ?? tile;

    return [x, y];
  }

  /**
   * Which of `pictures` a fully joined square of the terrain `name` is drawn with, by a stable hash of its position
   *  (`seed` apart for each kind): 1 to their count, or 0 for none, as when the set has none for it. With `usual`, the
   *  family's own sprite is one of the choices (0), as for `variants`; without, one of them is always picked.
   */
  protected pictureOf(
    tile: Tile,
    name: string,
    pictures: TerrainPictures | undefined,
    seed: number,
    usual: boolean = true
  ): number {
    const count = pictures?.counts[name] ?? 0;

    if (count < 1) {
      return 0;
    }

    const pick = Math.floor(
      squareHash(...this.positionOf(tile), seed) * (usual ? count + 1 : count)
    );

    return usual ? pick : pick + 1;
  }

  /** Whether `tile` has the terrain feature `name`. */
  protected hasFeature(tile: Tile, name: string): boolean {
    return (tile.terrain.features ?? []).some(({ _ }) => _ === name);
  }

  /**
   * Whether `tile` is `name` to the terrain family: its terrain, or one of `features`, those the tileset draws as a
   *  terrain (Civ2's River). Civ1's tileset draws no feature that way, so to it this is the terrain alone.
   */
  protected isTerrain(
    tile: Tile,
    name: string,
    features: readonly string[] | undefined
  ): boolean {
    return (
      tile.terrain._ === name ||
      (features?.includes(name) === true && this.hasFeature(tile, name))
    );
  }

  protected renderImprovements(
    tile: Tile,
    offsetX: number,
    offsetY: number
  ): void {
    const improvements = tile.improvements.reduce(
      (
        state: ImprovementLookup,
        improvement: EntityInstance
      ): ImprovementLookup => {
        const improvementType = improvement._ as Improvement;

        if (!(improvementType in state)) {
          return state;
        }

        state[improvementType] = true;

        return state;
      },
      {
        Mine: false,
        Road: false,
        Railroad: false,
        Pollution: false,
      }
    );

    const { mine, pollution, road, railroad } = this.tileset().families;

    if (improvements.Mine) {
      this.drawFamily(mine, [], {}, offsetX, offsetY);
    }

    if (improvements.Pollution) {
      this.drawFamily(pollution, [], {}, offsetX, offsetY);
    }

    // Can't have Railroad without Road!
    if (!improvements.Road) {
      return;
    }

    // A road or railroad joins its neighbours every way the tileset says, as the world's topology names them (#88).
    const neighbouringRoad = this.filterNeighbours(
        tile,
        (adjoiningTile: Tile): boolean =>
          adjoiningTile.improvements.some(
            (improvement: EntityInstance): boolean => improvement._ === 'Road'
          ),
        this.familyDirections(road)
      ),
      // Looked for on a road too: a road beside a railroad or a city is not on its own.
      neighbouringRailroad = this.filterNeighbours(
        tile,
        (adjoiningTile: Tile): boolean =>
          !!adjoiningTile.city ||
          adjoiningTile.improvements.some(
            (improvement: EntityInstance): boolean =>
              improvement._ === 'Railroad'
          ),
        this.familyDirections(railroad)
      );

    // No road is drawn under a railroad going the same way.
    this.drawFamily(
      road,
      neighbouringRoad.filter(
        (direction: NeighbourDirection): boolean =>
          !improvements.Railroad || !neighbouringRailroad.includes(direction)
      ),
      {},
      offsetX,
      offsetY,
      false
    );

    if (improvements.Railroad) {
      this.drawFamily(
        railroad,
        neighbouringRailroad,
        {},
        offsetX,
        offsetY,
        false
      );
    }

    // A road or railroad that joins nothing is drawn on its own.
    if (neighbouringRoad.length > 0 || neighbouringRailroad.length > 0) {
      return;
    }

    this.drawFamily(
      improvements.Railroad ? railroad : road,
      [],
      {},
      offsetX,
      offsetY
    );
  }

  protected renderFeatures(tile: Tile, offsetX: number, offsetY: number): void {
    const {
      families: { special, terrain },
      names,
    } = this.tileset();

    // What a game's plugins mark the tile with that the pack has a sprite for, in place of any special it stands in for;
    //  other marks are badges over the land (`TileMarks`).
    const { sprite: mark } = tileMarksDrawn(tile, this.tileset());

    tile.terrain.features.forEach((feature) => {
      // A feature drawn as terrain (Civ2's River) is not a special.
      if (
        terrain.features?.includes(feature._) ||
        mark?.insteadOf?.includes(feature._)
      ) {
        return;
      }

      // Civ1 gives Forest and Tundra the same special, Game, but draws it as a doe on Forest and an antlered beast on
      //  Tundra (#69): the tileset names the ones not named after the feature, by `Terrain:Feature`.
      const anchor = special.anchors?.[feature._],
        values = {
          special:
            names.special[`${tile.terrain._}:${feature._}`] ??
            feature._.toLowerCase(),
        };

      // A game's plugin's natural wonder (`naturalWonderLooks`) is drawn as a special is, from its pack's sprite by the
      //  same name (`terrain/mountfuji` on Civ1's and Civ2's), which the plugin brings for the packs it suits
      //  (`pluginArt`): nothing, and nothing said, on a pack without one.
      if (
        naturalWonderLooks.has(feature._) &&
        !hasPreloadedImage(expandName(special.sprite, values), this.tileset())
      ) {
        return;
      }

      this.drawFamily(
        special,
        [],
        values,
        offsetX + (anchor?.x ?? 0) * this.scale(),
        offsetY + (anchor?.y ?? 0) * this.scale()
      );
    });

    if (mark !== null) {
      this.drawImage(mark.name, offsetX, offsetY);
    }
  }

  protected renderGoodyHut(tile: Tile, offsetX: number, offsetY: number): void {
    if (tile.goodyHut === null) {
      return;
    }

    this.drawFamily(this.tileset().families.hut, [], {}, offsetX, offsetY);
  }
}

export default Landscape;
