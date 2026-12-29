// What grows on a square's fields (docs/3d-renderer.md §5.4): irrigation and farmland are sown with a crop that suits
//  the land and the climate, rice in the tropics and wheat towards the poles, olives on warm hills and apples on cool
//  ones, date palms in the desert. Crops grow in patches a square or two across, as woods' stands do (`standAt`), each
//  patch's crop chosen as often as its weight at the patch's latitude says, so the same land at the same latitude grows
//  much the same, and a square's crop comes from where it is on the world: the same whatever its neighbours, and the
//  same laid again. Farmland is sown with two, in alternate rows: its crop and a companion that grows where it does,
//  mostly gold with green, as the 2D map's farmland is striped. Pure: `overlayMesh.ts` lays them.

import { PlantKind } from '@civ-clone/ui-models-builtin/vegetation';
import { standAt } from './stands';

/** A crop a field's sown with: a kind of plant, as a set of models draws it, or the built-in set's shape. */
export type CropKind = Extract<
  PlantKind,
  | 'wheat'
  | 'barley'
  | 'millet'
  | 'rice'
  | 'vegetables'
  | 'vines'
  | 'olive'
  | 'apple'
  | 'palm'
>;

/**
 * How a crop's sown: its rows' colour on the ground, which shows however few of its plants are drawn; how far apart
 *  its plants stand along and across a row, in their own heights; its built-in shape's colours (its ears or leaves,
 *  and a tree's trunk); the crop sown with it on farmland, in alternate rows, one that grows where it does; and whether
 *  it's a tree, an orchard's or a grove's, which doesn't stand on the unit's stand.
 */
export type Crop = {
  ground: string;
  spacing: number;
  colour: string;
  detail: string;
  companion: CropKind;
  tree?: true;
};

export const CROPS: { readonly [kind in CropKind]: Crop } = {
  // Grain, gold, pale gold and an olive green.
  wheat: {
    ground: '#b89a52',
    spacing: 2.6,
    colour: '#c9a95a',
    detail: '#8a7a3a',
    companion: 'vegetables',
  },
  barley: {
    ground: '#c2b27a',
    spacing: 2.6,
    colour: '#d2c28a',
    detail: '#9a8a5a',
    companion: 'vegetables',
  },
  millet: {
    ground: '#6f7a3a',
    spacing: 2.6,
    colour: '#7a6a3a',
    detail: '#5a6a2e',
    companion: 'wheat',
  },
  // Rice shoots in a paddy, and on farmland vegetables between, as rice grows where wheat and barley don't.
  rice: {
    ground: '#5f8a3c',
    spacing: 2.4,
    colour: '#7aa34a',
    detail: '#5a7a34',
    companion: 'vegetables',
  },
  vegetables: {
    ground: '#4f7a2e',
    spacing: 2.2,
    colour: '#5f9a3a',
    detail: '#3f6a26',
    companion: 'wheat',
  },
  vines: {
    ground: '#5a6e32',
    spacing: 1.8,
    colour: '#4f6e2a',
    detail: '#5a4a32',
    companion: 'wheat',
  },
  // Trees in rows, an orchard or a grove, on grass; olives with grain between, as they're grown.
  olive: {
    ground: '#7d8a4a',
    spacing: 2.4,
    colour: '#6f7f4f',
    detail: '#6a5a48',
    companion: 'wheat',
    tree: true,
  },
  apple: {
    ground: '#6a8f3a',
    spacing: 2.4,
    colour: '#4f8a34',
    detail: '#5a4632',
    companion: 'barley',
    tree: true,
  },
  palm: {
    ground: '#9c9a5a',
    spacing: 2.2,
    colour: '#527a36',
    detail: '#76583c',
    companion: 'vegetables',
    tree: true,
  },
};

/** Every crop's rows' colour, as they're drawn on the ground. */
export const CROP_GROUNDS: readonly string[] = Object.values(CROPS).map(
  ({ ground }) => ground
);

/** Every crop's built-in shape's colours, standing on its rows. */
export const CROP_SHAPE_COLOURS: readonly string[] = Object.values(
  CROPS
).flatMap(({ colour, detail }) => [colour, detail]);

/**
 * The crops each terrain's fields are sown with, each with its weight at the equator and at the poles, as woods'
 *  stands have theirs: between them, as far from one to the other as the patch is, and none where it's under nothing
 *  (so a weight below none at one end grows the crop only on the other side of where it crosses none). Keyed by the
 *  engine's names for terrains; on any other, Grassland's.
 */
export const CROP_TABLE: {
  readonly [terrain: string]: readonly (readonly [
    CropKind,
    readonly [equator: number, poles: number]
  ])[];
} = {
  // Rice in the tropics, wheat towards the poles, and an orchard now and then.
  Grassland: [
    ['rice', [1.2, -1.2]],
    ['wheat', [0, 1.2]],
    ['apple', [0.1, 0.4]],
  ],
  // Drier: millet in the heat, barley in the cold, wheat between.
  Plains: [
    ['millet', [1.2, -1]],
    ['wheat', [0.3, 0.6]],
    ['barley', [-0.4, 1.4]],
  ],
  // Date palms by the water, and vegetables in their shade.
  Desert: [
    ['palm', [1, 0.3]],
    ['vegetables', [0.3, 0.6]],
  ],
  // Rice terraces in the tropics, olives on warm hills, vines on temperate ones, and apples on cool ones.
  Hills: [
    ['rice', [1.2, -1.2]],
    ['olive', [0.6, -0.4]],
    ['vines', [0.2, 0.6]],
    ['apple', [-0.3, 1.2]],
  ],
  // Civ1's River, its flood plain: rice where it's warm, vegetables where it's not.
  River: [
    ['rice', [1.2, -0.6]],
    ['vegetables', [0.2, 1]],
  ],
  Tundra: [['barley', [1, 1]]],
};

/**
 * The crop sown at (`u`, `v`), a square's middle, on `terrain`, on a world whose period is `period` (`v` null where it
 *  doesn't wrap down), `latitudeAt(v)` the latitude at `v` (0 at the equator, 1 at the poles): its patch's.
 */
export const cropAt = (
  terrain: string,
  u: number,
  v: number,
  period: { u: number | null; v: number | null },
  latitudeAt: (v: number) => number
): CropKind => {
  // The terrain's own crops, not a property every object inherits: a terrain named `toString` grows Grassland's too,
  //  as `growthOf` checks.
  const crops = Object.prototype.hasOwnProperty.call(CROP_TABLE, terrain)
    ? CROP_TABLE[terrain]!
    : CROP_TABLE.Grassland!;

  return crops[
    standAt({
      u,
      v,
      // The square's middle: the whole square's in its patch.
      own: 0.5,
      period,
      latitudeAt,
      weights: (latitude) =>
        crops.map(
          ([, [equator, poles]]) => equator + (poles - equator) * latitude
        ),
    })
  ]![0];
};

/** The crops a field's rows are sown with, in turn: `crop`'s alone, or on farmland, its and its companion's. */
export const sownWith = (
  crop: CropKind,
  farmland: boolean
): readonly CropKind[] => (farmland ? [crop, CROPS[crop].companion] : [crop]);
