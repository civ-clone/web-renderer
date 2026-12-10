// The land on the 3D map (docs/3d-renderer.md §4): the world's layout, its relief, and its chunks, built a few at a
//  time and handed to the stage that draws them. The nearest to where the map is centred are built first, so the land
//  under the camera is there at once and the rest follows over the next frames.
//
// A tile patch reads the world's terrain again, and builds again only the chunks round the squares whose land it
//  changed (those whose terrain it changed, and the mountains a range joins to them): as far as the kernel reaches
//  from each, along a range's ridge, and from each square of sea whose floor it moved. Most patches (a unit moving, a
//  city growing) change no terrain, and build nothing.
//
// What's laid on the land (`overlay/`: roads, fields, mines, specials, huts, your cities' Wonders) is a mesh for each
//  chunk of the squares whose middles are in it. It's made again when its chunk's land is, or when a square in it or
//  beside it is released, as roads join their neighbours, or where a Wonder's moved to or from: far cheaper than the
//  land, so a road built rebuilds no land. And when the towns are hidden or shown (`t`, `showTowns`): those with a city
//  or a Wonder on or beside them. Each chunk's mesh is kept, one with the towns shown and one with them hidden (one for
//  both, where no town or Wonder is on or beside its squares), and taken again while its squares would be laid as they
//  were, so pressing `t` again only swaps them; until the land changes near enough to it to move the heights it's laid
//  on.

import groundLayoutFor, { GroundLayout } from './layouts';
import { REACH } from './terrain/kernel';
import createRelief, { BEND, ReliefMap, WANDER } from './terrain/relief';
import { ChunkGrid, chunkGrid, chunkSteps, chunksNear } from './terrain/chunks';
import { Stage } from './stage';
import { Ground } from './water';
import type { Ground as Draping } from './terrain/ribbons';
import World from '@civ-clone/ui-map/components/World';
import { Tile } from '@civ-clone/ui-protocol/types';
import { seaFloor } from '@civ-clone/ui-models-builtin/terrain';
import { PLANT_BASE, PlantKind } from '@civ-clone/ui-models-builtin/vegetation';
import { naturalWonderLookOf } from '@civ-clone/ui-models-builtin/naturalWonders';
import overlayFor, {
  CLEARED,
  NOT_SPECIALS,
  OverlayNeighbour,
  SEA,
  STEEP,
  SquareOverlay,
  UNBUILT,
  WallOn,
  AqueductOn,
  has,
  pluginImprovementsOf,
  naturalWonderOf,
  takenBy,
  takersOf,
  townSeedOf,
} from './overlay/overlayFor';
import overlayMesh, {
  NORMAL_STEP,
  channelsOf,
  OverlayMesh,
  SMOG_REACH,
  OverlayPlace,
  Soup,
  PondModel,
  SpecialModels,
  WonderModel,
  layOverlay,
  meshOf,
  soup,
  junctionOn,
  roadHalf,
  routeWays,
} from './overlay/overlayMesh';
import { Pier, PierBeside, PierSide, pierOf, pierReach } from './overlay/docks';
import { junctionOf } from './overlay/junctions';
import { BankPlace, bankEnd, bankJunction } from './overlay/banks';
import {
  RouteLink,
  drawnLinks,
  linkCost,
  linkFraction,
  linkKey,
  onTrunk,
} from './overlay/routeLinks';
import { FAR_SUBURBS_FROM, Site, quayOf } from './overlay/sprawl';
import { AqueductPiece, aqueductRuns } from './overlay/aqueducts';
import wonderSites, {
  WallPiece,
  WonderCity,
  WonderGround,
  WonderPlace,
  wallRuns,
} from './overlay/wonders';

// A chunk's overlay being made a square at a time: which chunk, its squares, how many are made, what's laid so far,
//  what was laid on each square made (as `overlayFor` said), the land's heights read for it, and whether it's to be
//  kept once it's made: not if the land's changed since it was begun.
type Making = {
  key: string;
  squares: [number, number][];
  done: number;
  laid: Soup;
  signatures: string[];
  heights: Map<number, number>;
  keep: boolean;
};

// A chunk's overlay as it was made: what was laid on each of its squares, in turn, and its mesh, or nothing.
type Made = {
  signatures: string[];
  mesh: OverlayMesh | null;
};

// A number of the square at (`x`, `y`)'s own, for where things stand on it and which way its roads bend.
const squareSeed = (x: number, y: number): number =>
  Math.imul(x, 73856093) ^ Math.imul(y, 19349663);

/**
 * How far the model a set draws `kind` with on `terrain` reaches round its origin, for each of its height (`reaches`,
 *  by the model's id): the model `plantModelOf` gives, a base kind's where the set has none of the kind's own, so a fir
 *  drawn with a pine keeps the pine's room; or nothing, where none draws it or its reach isn't known.
 */
export const plantReachFor = (
  models: ReadonlyMap<string, string>,
  reaches: ReadonlyMap<string, number>,
  terrain: string,
  kind: PlantKind
): number | null => {
  const model = plantModelOf(models, terrain, kind);

  return model === null ? null : reaches.get(model) ?? null;
};

/**
 * The model a set draws `kind` with on `terrain`, of `models` (by the plant as a set names it, as `conifer` or
 *  `Jungle:broadleaf`): the kind on the terrain, then the kind, then, where a set has neither, its base kind on the
 *  terrain and its base kind (`PLANT_BASE`), so a set with pines and no firs draws its pines for both; or none.
 */
export const plantModelOf = (
  models: ReadonlyMap<string, string>,
  terrain: string,
  kind: PlantKind
): string | null => {
  const base = PLANT_BASE[kind];

  return (
    models.get(`${terrain}:${kind}`) ??
    models.get(kind) ??
    (base === undefined
      ? undefined
      : models.get(`${terrain}:${base}`) ?? models.get(base)) ??
    null
  );
};

// A city's pier, or none, and its quay (`quayOf`), as `Land` keeps them.
type Docked = {
  pier: Pier | null;
  quay: readonly [number, number] | undefined;
};

class Land {
  readonly layout: GroundLayout;
  #relief: ReliefMap;
  // The rivers that flow (`flowing`), till the relief's read again.
  #flowing: Map<string, [number, number]> | null = null;
  // The sea's squares (`seas`), gathered when next asked after the land's read again.
  #seas: Map<string, [number, number]> | null = null;
  #grid: ChunkGrid;
  // The chunks still to build, by `i,j`, in the order they're wanted.
  #queue: string[] = [];
  // The chunk part-made (`chunkSteps`), where a frame's time ran out before it was all read: gone on with in the next.
  #building: { key: string; steps: ReturnType<typeof chunkSteps> } | null =
    null;
  // The highest point of the land built so far (`tallest`).
  #tallest = 0;
  // How far a change to a square reaches, in world units.
  #reach: number;
  // How far past its chunk what's laid on a chunk reads the land's heights: its squares' outlines reach a corner past
  //  their middles, a point's normal reads the land either side of it, and a point's height is read from the land's
  //  points round it.
  #overhang: number;
  #world: World;
  // The chunks whose overlays are to be made again, and which squares' middles each has, worked out once.
  #overlaysDue = new Set<string>();
  // The chunk whose overlay's being made, a few squares a frame: which, its squares, how many are laid, and what so far.
  #making: Making | null = null;
  #squaresByChunk: Map<string, [number, number][]> | null = null;
  // What was last laid on each square, by `x,y`, as `overlayFor` said: a chunk's made again only when one changes.
  #laid = new Map<string, string>();
  // The squares whose city has had houses laid along the roads two out from it (`#furtherCities`), as they're laid
  //  again when it's gone, even before its own square ever is.
  #farFrom = new Set<string>();
  // The site each Wonder (on land or at sea) was last laid on, by its square's `x,y` (`layOverlay`).
  #wonderFootings = new Map<string, Site>();
  // Each chunk's overlay as it was last made, by `i,j`, with the towns shown and with them hidden: taken again rather
  //  than made again while its squares would be laid as they were then. Let go when the land it's laid on may move.
  #made = new Map<string, { shown?: Made; hidden?: Made }>();
  // Where each square's roads and railroads meet (`junctionOf`), by square, with the ways out of it that it was worked
  //  out for: worked out again once the land near it has changed (`#junctionsReshaped`).
  #junctions = new Map<
    string,
    { ways: string; junction: readonly [number, number] }
  >();
  // Each city's pier, as `#pierFrom` lays it, by the city's square, `x,y`, with the plan it was laid from (its seed and
  //  the sea beside it, as JSON): side and all, or none, and its quay's offset. Let go when the land moves.
  #piers = new Map<
    string,
    {
      plan: string;
      pier: Pier | null;
      quay: readonly [number, number] | undefined;
    }
  >();
  // Where each of your cities' Wonders stands (`wonderSites`), by its square, `x,y`: worked out from the world alone,
  //  again once what they hang on has changed. With them, what each square they hang on said then (`#printOf`), by
  //  its square: each Wonder city's own, its area's, those beside its area's, for the shore, and those beside a city
  //  beside its sea, whose quay hangs on its own sea.
  #wonders: Map<string, WonderPlace> | null = null;
  // The Great Wall's runs (`wallRuns`), worked out with the Wonders' squares.
  #walls: Map<string, WallPiece> = new Map();
  // Your cities' aqueducts' runs (`overlay/aqueducts.ts`), worked out with the Wonders' squares and the walls' runs.
  #aqueducts: Map<string, AqueductPiece> = new Map();
  #wonderPrints = new Map<string, string>();
  // The links between squares with roads or railroads drawn (`drawnLinks`), by `linkKey`: worked out from the world
  //  alone, again once a square's road, railroad or city has changed, as `changed` is told of every square that has
  //  (each of its bits read again only then, so a square it isn't told of keeps what it said). With them, what each
  //  square said then (`#routeFlagsOf`), by its number (`y` rows of the world's width, and `x`), and each square's
  //  neighbours, by their numbers, the way to each and how far (`#routeTable`), worked out once.
  #links: Set<number> | null = null;
  #routeFlags: Uint8Array | null = null;
  #routeTable: {
    ways: number;
    neighbours: Int32Array;
    offsets: Int8Array;
    distances: Float32Array;
  } | null = null;
  // The city shown on a square, where it's shown otherwise than the world has it (`keepCities`).
  #keptCity: (x: number, y: number) => Tile['city'] | undefined = () =>
    undefined;
  // Whether the towns are laid: hidden (`t`), every square's laid as though no city stood on it, but for the spot in
  //  front of where a city's buildings are, kept clear for its unit (`front`).
  #townsShown = true;
  // Where the map was last centred, for what's laid to be made nearest it first.
  #focus: [number, number] = [0, 0];
  // The models sets draw plants with, by the plant as a set names it (`conifer`, or `Jungle:broadleaf` for a kind on a
  //  terrain of its own), each the model's id among every set's.
  #plantModels: ReadonlyMap<string, string> = new Map();
  // How far each of those models reaches round its origin, for each of its height, by its id: the room it takes.
  #plantReaches: ReadonlyMap<string, number> = new Map();
  // The models sets draw specials with, by the special as a set names it (`Horse`, or `Tundra:Game` for a feature on a
  //  terrain of its own).
  #specialModels: ReadonlyMap<string, SpecialModels> = new Map();
  // The model a set draws each Wonder with, by the engine's name for it: the built-in set's look for the rest.
  #wonderModels: ReadonlyMap<string, WonderModel> = new Map();
  // The models sets draw what lives on a pond with (`duck`), by its kind.
  #pondModels: ReadonlyMap<string, PondModel> = new Map();
  // The models the sets draw a game's plugin's tile improvements with, by the engine's name for each.
  #improvementModels: ReadonlyMap<string, WonderModel> = new Map();
  // The models the sets draw a game's plugin's natural wonders with, by the engine's name for each one's feature.
  #naturalWonderModels: ReadonlyMap<string, WonderModel> = new Map();
  // How far a square reaches from its middle every way, its outline's nearest edge; and half the biggest square, with
  //  sides along the ground's axes, that fits inside it.
  #radius: number;
  #inner: number;

  constructor(world: World) {
    this.#world = world;

    const topology = world.topology(),
      width = world.width(),
      height = world.height(),
      wrapsY = topology.wrapsY();

    this.layout = groundLayoutFor({
      width,
      height,
      topologyId: world.topologyId(),
      wrapsY,
    });
    this.#relief = createRelief({
      layout: this.layout,
      source: {
        width,
        height,
        wrapsY,
        terrainAt: (x, y) => world.get(x, y).terrain._,
        waterAt: (x, y) => world.get(x, y).isWater,
        neighbours: (x, y) =>
          topology
            .directions()
            .map((direction) => topology.neighbour(x, y, direction))
            .filter((square): square is [number, number] => square !== null),
        // Civ1's River terrain, or Civ2's River feature on any land, as the 2D map tells them (`Landscape#isTerrain`).
        riverAt: (x, y) => {
          const { terrain } = world.get(x, y);

          return (
            terrain._ === 'River' ||
            (terrain.features ?? []).some(({ _ }) => _ === 'River')
          );
        },
        edgeNeighbours: (x, y) =>
          topology
            .edgeDirections()
            .map((direction) => topology.neighbour(x, y, direction))
            .filter((square): square is [number, number] => square !== null),
        // A city on it, or its rubble, hidden with the towns or not, as the land's the same either way; ground it's
        //  cleared or holds (fields, a fort, a mine: `CLEARED`, `UNBUILT`, or a game's plugin's); a game's plugin's natural
        //  wonder; a goody hut: a river on its own there's a pool, not a pond, so none of them stands in its water. A special stays beside a pond, if smaller: Civ1 puts
        //  a shield on half its rivers. Its city as it's kept from before a battle (`keepCities`), as it's laid, so the
        //  land under one the world's dropped already stays as it was till its blow falls (#1522).
        builtAt: (x, y) => {
          const tile = world.get(x, y);

          return (
            Boolean(this.#cityAt(x, y)) ||
            Boolean(tile.rubble) ||
            Boolean(tile.goodyHut) ||
            [...CLEARED, ...UNBUILT].some((name) => has(tile, name)) ||
            // A game's plugin's improvement the map draws, which stands there as a mine does.
            pluginImprovementsOf(tile).length > 0 ||
            // A game's plugin's natural wonder, which fills its square.
            naturalWonderOf(tile) !== null
          );
        },
        // A game's plugin's natural wonder's land, levelled, so what fills it, its look or a set's model of it, isn't
        //  buried in a mountain's peak or a hill's knolls.
        levelledAt: (x, y) => naturalWonderOf(world.get(x, y)) !== null,
        // Where a city's quay is, as its docks find it (`quayOf`, from the sea squares beside it), where its harbour's
        //  cut into the land (#1467), across an edge: any coastal city's, with a Harbour or not, hidden with the towns
        //  or not, as the land's the same either way and gives none of that away; kept from before a battle or the
        //  world's, as for `builtAt`.
        quayAt: (x, y) => {
          if (!this.#cityAt(x, y)) {
            return null;
          }

          const sea = topology.directions().flatMap((direction) => {
              const at = topology.neighbour(x, y, direction);

              return at !== null &&
                SEA.includes(world.get(at[0], at[1]).terrain?._ ?? '')
                ? [topology.offset(direction, x, y)]
                : [];
            }),
            [quay] = quayOf(
              {
                centre: this.layout.centre(x, y),
                toward: ([dx, dy]) => this.layout.centre(x + dx, y + dy),
                owns: () => false,
              },
              sea
            );

          // Across an edge alone: a quay on a corner has room for its docks as it is, and a cut toward it would leave
          //  the land on the squares beside that corner standing between it and the sea.
          return quay !== undefined &&
            topology.edgeDirections().some((direction) => {
              const [dx, dy] = topology.offset(direction, x, y);

              return dx === quay[0] && dy === quay[1];
            })
            ? quay
            : null;
        },
      },
    });
    this.#grid = chunkGrid(this.layout, height);

    // A square's furthest corner, and the furthest a neighbour's middle is: the kernel reaches a square's middle from
    //  past its corner, and a square that becomes land or sea moves the sea's floor a step short of as far out as the
    //  walk goes, a neighbour at a time: the floor that far out and beyond is as deep either way.
    const [cu, cv] = this.layout.centre(0, 0),
      corner = Math.max(
        ...this.layout.outline(0, 0).map(([u, v]) => Math.hypot(u - cu, v - cv))
      ),
      step = Math.max(
        ...topology
          .directions()
          .map((direction) => topology.offset(direction, 0, 0))
          .map(([dx, dy]) => {
            const [u, v] = this.layout.centre(dx, dy);

            return Math.hypot(u - cu, v - cv);
          })
      );

    // And as far again as a peak or a colour wanders from its square's middle. A range's ridge runs from a square's
    //  peak to its neighbour's, and both are among the squares whose land a change reshapes (`ReliefMap#refresh`): so
    //  from one or the other, as far again as halfway between their peaks and the ridge's bend.
    this.#reach =
      REACH +
      corner +
      WANDER * Math.SQRT2 +
      Math.max(
        (seaFloor.reach - 1) * step,
        step / 2 + WANDER * Math.SQRT2 + BEND
      );

    // Each edge of a square's outline: how far it is from the middle, and which way it faces.
    const outline = this.layout.outline(0, 0),
      edges = outline.flatMap(([au, av], index) => {
        const [bu, bv] = outline[(index + 1) % outline.length]!,
          length = Math.hypot(bu - au, bv - av);

        return length === 0
          ? []
          : [
              {
                away:
                  Math.abs((bu - au) * (cv - av) - (bv - av) * (cu - au)) /
                  length,
                normal: [(bv - av) / length, (au - bu) / length],
              },
            ];
      });

    this.#radius = Math.min(...edges.map(({ away }) => away));
    // As far past a square as what's laid on it reads the land: its corners, its smog where that reaches further, or a
    //  city's pier out toward a neighbour, whose middle is no further than its corner and the neighbour's beyond it.
    this.#overhang =
      Math.max(corner, SMOG_REACH * this.#radius, pierReach(corner * 2)) +
      NORMAL_STEP +
      Math.max(this.#grid.spacingU, this.#grid.spacingV);
    // A square of half-side h fits inside an edge `away` from the middle while |nu|·h + |nv|·h ≤ away.
    this.#inner = Math.min(
      ...edges.map(
        ({ away, normal: [nu, nv] }) => away / (Math.abs(nu!) + Math.abs(nv!))
      )
    );
  }

  /**
   * The land's height at a point as it's drawn: flat triangles between the chunks' points, which on a hill can stand a
   *  little above or below the true relief. What's laid on the land follows this, so it's never under it.
   */
  surfaceAt(u: number, v: number, heights = new Map<number, number>()): number {
    const { spacingU, spacingV } = this.#grid,
      a = Math.floor(u / spacingU),
      b = Math.floor(v / spacingV),
      fu = u / spacingU - a,
      fv = v / spacingV - b,
      topLeft = this.#pointHeight(a, b, heights),
      topRight = this.#pointHeight(a + 1, b, heights),
      bottomLeft = this.#pointHeight(a, b + 1, heights);

    // As the chunks split each cell: the triangle by its top-left corner, or the one by its bottom-right.
    if (fu + fv <= 1) {
      return topLeft + (topRight - topLeft) * fu + (bottomLeft - topLeft) * fv;
    }

    const bottomRight = this.#pointHeight(a + 1, b + 1, heights);

    return (
      bottomRight +
      (bottomLeft - bottomRight) * (1 - fu) +
      (topRight - bottomRight) * (1 - fv)
    );
  }

  /**
   * The land's height at a point as the water reads it (`water.ts`): from the same points as `surfaceAt`, each a texel
   *  of its texture, but blended between the four round it, as the texture's filtered, rather than cut into triangles.
   *  The water's surface is drawn only where this is under 0, and nowhere any of the four is on a square never seen
   *  (its `UNSEEN`, filtered with the rest): there this is 0, the sea's level, so nothing's taken to float (#1583).
   */
  waterHeightAt(
    u: number,
    v: number,
    heights = new Map<number, number>(),
    unseen = new Map<number, boolean>()
  ): number {
    const { spacingU, spacingV } = this.#grid,
      a = Math.floor(u / spacingU),
      b = Math.floor(v / spacingV),
      fu = u / spacingU - a,
      fv = v / spacingV - b,
      top =
        this.#pointHeight(a, b, heights) * (1 - fu) +
        this.#pointHeight(a + 1, b, heights) * fu,
      bottom =
        this.#pointHeight(a, b + 1, heights) * (1 - fu) +
        this.#pointHeight(a + 1, b + 1, heights) * fu,
      height = top * (1 - fv) + bottom * fv;

    // Only where it would be under water: each of the four read for whether it's been seen, once into `unseen`, as a
    //  square's pads ask of the same few points thousands of times.
    return height < 0 &&
      (this.#pointUnseen(a, b, unseen) ||
        this.#pointUnseen(a + 1, b, unseen) ||
        this.#pointUnseen(a, b + 1, unseen) ||
        this.#pointUnseen(a + 1, b + 1, unseen))
      ? 0
      : height;
  }

  // Whether the chunks' point `pa` across and `pb` down is on a square never seen, as its mesh and the water's texture
  //  have it (`ReliefMap#sample`), read once into `unseen` for each, by the number `#pointHeight` keeps it by.
  #pointUnseen(pa: number, pb: number, unseen: Map<number, boolean>): boolean {
    const key = pa * 1048576 + pb;
    let dark = unseen.get(key);

    if (dark === undefined) {
      dark = this.#relief.sample(
        pa * this.#grid.spacingU,
        pb * this.#grid.spacingV
      ).unseen;
      unseen.set(key, dark);
    }

    return dark;
  }

  // Which of the land's points are on squares never seen, kept with the heights read with them (`#square`).
  #unseenWith = new WeakMap<Map<number, number>, Map<number, boolean>>();

  // How high the land is at the chunks' point `pa` across and `pb` down, read once into `heights` for each: by a number
  //  of its own, whole numbers far either side of the world's few thousand points across and down. A method, and its
  //  key a number, as it's read for every point of everything laid on the land.
  #pointHeight(pa: number, pb: number, heights: Map<number, number>): number {
    const key = pa * 1048576 + pb;
    let height = heights.get(key);

    if (height === undefined) {
      height = this.#relief.height(
        pa * this.#grid.spacingU,
        pb * this.#grid.spacingV
      );
      heights.set(key, height);
    }

    return height;
  }

  /**
   * The land as it's drawn, to lay something flat on it, cut along its cells as its mesh is (`lay`): its height at a
   *  point (`surfaceAt`, each of its points read once), and how far apart its points are. Kept for long, as the
   *  banners' is (#1662), it keeps about `most` points at most: once it has more, they're forgotten before the next
   *  is read, and read again as they're asked for.
   */
  surface(most = Infinity): Draping {
    const heights = new Map<number, number>();

    return {
      at: (u, v) => {
        if (heights.size > most) {
          heights.clear();
        }

        return this.surfaceAt(u, v, heights);
      },
      spacingU: this.#grid.spacingU,
      spacingV: this.#grid.spacingV,
    };
  }

  /** How the land's points lie on the ground, for the sea's surface to read their heights (`water.ts`). */
  ground(): Ground {
    const { chunksU, chunksV, stepsU, stepsV, spacingU, spacingV } = this.#grid;

    return {
      columns: chunksU * stepsU,
      rows: chunksV * stepsV,
      spacingU,
      spacingV,
      wrapsV: this.layout.period().v !== null,
    };
  }

  /** How far the ground runs down: its period where it wraps over the poles, or to its last row's bottom. */
  extentV(): number {
    return this.#grid.chunksV * this.#grid.stepsV * this.#grid.spacingV;
  }

  /**
   * The highest the land's been drawn, of the chunks built so far: what's behind it can't be hidden by the land higher
   *  than this. It's never lowered as land's built again, as a little too high only costs a look or two further.
   */
  tallest(): number {
    return this.#tallest;
  }

  /** The land's height at a point on the ground. */
  heightAt(u: number, v: number): number {
    return this.#relief.height(u, v);
  }

  /** Every chunk to build again, the nearest to (`u`, `v`) first. */
  queueAll(u: number, v: number): void {
    const { chunksU, chunksV } = this.#grid,
      all: string[] = [];

    for (let j = 0; j < chunksV; j++) {
      for (let i = 0; i < chunksU; i++) {
        all.push(`${i},${j}`);
      }
    }

    this.#queue = this.#nearestFirst(all, u, v);
    this.#building = null;
    this.#focus = [u, v];
    all.forEach((key) => this.#overlaysDue.add(key));
    this.#landChanged();
  }

  /**
   * The world's tiles at `squares` have changed: its terrain read again, and the chunks round any whose land has
   *  changed queued with those waiting, the nearest to (`u`, `v`) first. With none, it's read again only if `always`.
   *  Returns the squares whose land has changed, if any: those whose terrain has, and the mountains a range joins to
   *  them, or did.
   */
  changed(
    squares: [number, number][],
    u: number,
    v: number,
    always = false
  ): [number, number][] {
    if (squares.length === 0 && !always) {
      return [];
    }

    this.#focus = [u, v];

    // The land read again first, the squares released alone, unless the world itself may have been replaced: which
    //  squares are ponds (`#pondAt`), where no Wonder stands, follows from it.
    const terrain = this.#relief.refresh(always ? undefined : squares);

    // The rivers that flow, and the sea's squares, gathered again when next asked.
    this.#flowing = null;
    this.#seas = null;

    // Where your cities' Wonders stand, worked out again where a Wonder's built, sold or lost, or a city or the land's
    //  changed near one: that may move one, two squares from its city, so the squares any's moved from or to are laid
    //  again too. Not for a change nowhere near one, as reading the world takes milliseconds.
    const before = this.#wonders,
      wallsBefore = this.#walls,
      aqueductsBefore = this.#aqueducts,
      stale = squares.length === 0 || always || this.#wondersStale(squares);

    if (stale) {
      this.#wonders = null;
    }

    const moved =
        before === null || !stale
          ? []
          : this.#wondersMoved(before, wallsBefore, aqueductsBefore),
      // And which links between squares with roads are drawn, where a road, railroad or city's changed: that may
      //  change which are drawn far off, so the squares at the ends of any drawn or no longer are laid again too.
      relinked = this.#relinked(squares.length === 0 || always, squares);

    // A world replaced has every square laid again, so which cities have had houses laid two out is found again too.
    if (squares.length === 0) {
      this.#farFrom.clear();
    }

    // A pier reads the land where it meets the sea, so where that's changed, each is found again before what's laid is
    //  compared with what was, so the piers of the cities laid after one beside it are seen to move (#1468).
    if (terrain.length > 0) {
      this.#piers.clear();
    }

    // What's laid on them and beside them, as roads join their neighbours, where it's changed: every square's, for a
    //  world replaced with none released. And the cities with docks laid after any beside them, or beside where the
    //  land's changed, whose piers may move with that one's.
    this.#layAgain(
      squares.length === 0
        ? [...this.#chunksOfSquares().values()].flat()
        : [
            ...this.#besides([
              ...squares,
              ...moved,
              ...relinked,
              ...this.#piersAfter(this.#besides([...squares, ...terrain])),
            ]),
            ...this.#outFromCities(squares),
          ]
    );

    if (terrain.length === 0) {
      return terrain;
    }

    // Where the land meets the sea may have moved, and the rivers with it; and where a square's roads meet, round a
    //  mountain's peak, on the squares its land's reshaped on, as far as `#reach` from their middles, and a square's
    //  furthest corner more.
    this.#piers.clear();
    this.#junctionsReshaped(terrain);

    const near = chunksNear(this.#grid, this.layout, terrain, this.#reach).map(
      ([i, j]) => `${i},${j}`
    );

    // What's laid on those, and on any whose squares reach into the land they're on.
    this.#landChanged(
      chunksNear(
        this.#grid,
        this.layout,
        terrain,
        this.#reach + this.#overhang
      ).map(([i, j]) => `${i},${j}`)
    );

    this.#queue = this.#nearestFirst(
      [...new Set([...this.#queue, ...near])],
      u,
      v
    );

    // One part-made from the land as it was: begun again, in its turn.
    if (this.#building !== null && near.includes(this.#building.key)) {
      this.#building = null;
    }

    return terrain;
  }

  /**
   * Shows the towns, or hides them (`t`): hidden, every square's laid as though no city stood on it, so the land shows as
   *  it is, without a city's buildings or the houses round it, and with the woods and fields they took whole again, but
   *  for the spot a city's unit stands on, in front of where its buildings are, which what grows keeps clear of, and
   *  without your cities' Wonders or aqueducts. The squares cities, Wonders and aqueducts stand on, and those beside
   *  them, are laid again, the nearest to (`u`, `v`) first.
   */
  showTowns(shown: boolean, u: number, v: number): void {
    if (shown === this.#townsShown) {
      return;
    }

    const towns = [...this.#chunksOfSquares().values()]
      .flat()
      .filter(([x, y]) => this.#townAt(x, y));

    this.#townsShown = shown;
    this.#focus = [u, v];
    // The links drawn, as roads into a city are, with the towns shown and not.
    this.#layAgain([
      ...this.#besides([...towns, ...this.#relinked(true, [])]),
      // And their houses along the roads two out.
      ...this.#outFromCities(towns),
    ]);
  }

  /**
   * The plants sets of models draw, and with which models (`models`, by the plant as a set names it, as `conifer` or
   *  `Jungle:broadleaf`): every chunk's overlay laid again with them, the nearest to (`u`, `v`) first. A kind on a
   *  terrain of its own is drawn with its own model before the kind's. Each keeps the room its model takes, by how far
   *  the model reaches round its origin for each of its height (`reaches`, by the model's id), where that's known. And
   *  the specials they draw, likewise, with which models (`specials`, by the special as a set names it, as `Horse` or
   *  `Tundra:Game`): a feature on a terrain of its own with its own models before the feature's; the Wonders they draw
   *  (`wonders`, by the engine's name for each, as `Pyramids`); and what lives on a pond (`ponds`, by its kind, as
   *  `duck`); a game's plugin's tile improvements (`improvements`, by the engine's name for each, as `HolySite`); and
   *  its natural wonders (`naturalWonders`, by the engine's name for each one's feature, as `MountFuji`). Those they
   *  drew before, where none's given.
   */
  growWith(
    models: ReadonlyMap<string, string>,
    u: number,
    v: number,
    reaches: ReadonlyMap<string, number> = new Map(),
    specials: ReadonlyMap<string, SpecialModels> = this.#specialModels,
    wonders: ReadonlyMap<string, WonderModel> = this.#wonderModels,
    ponds: ReadonlyMap<string, PondModel> = this.#pondModels,
    improvements: ReadonlyMap<string, WonderModel> = this.#improvementModels,
    naturalWonders: ReadonlyMap<string, WonderModel> = this.#naturalWonderModels
  ): void {
    this.#plantModels = new Map(models);
    this.#plantReaches = new Map(reaches);
    this.#specialModels = new Map(specials);
    this.#wonderModels = new Map(wonders);
    this.#pondModels = new Map(ponds);
    this.#improvementModels = new Map(improvements);
    this.#naturalWonderModels = new Map(naturalWonders);
    this.#focus = [u, v];
    // What was laid before, with the plants as they were drawn then, is let go.
    this.#landChanged();
    [...this.#chunksOfSquares().keys()].forEach((key) =>
      this.#overlaysDue.add(key)
    );
  }

  // The chunks with any of `squares` on them whose overlays are to be made again: those where what's laid on one has
  //  changed.
  #layAgain(squares: [number, number][]): void {
    squares.forEach(([x, y]) => {
      const chunk = this.#chunkOf(x, y);

      // Its chunk's to be made again anyway, or it's being made and hasn't reached this square, which it'll read as it
      //  is now: no need to look.
      if (
        this.#overlaysDue.has(chunk) ||
        (this.#making?.key === chunk && !this.#reached(this.#making, x, y))
      ) {
        return;
      }

      const signature = JSON.stringify(this.#overlayAt(x, y));

      if (signature !== (this.#laid.get(`${x},${y}`) ?? 'null')) {
        this.#overlaysDue.add(chunk);
      }
    });
  }

  // Whether a city stands on the square at (`x`, `y`), as the world has it or as one's kept from before a battle, or
  //  the rubble of one, or one of its Wonders does, or a piece of the Great Wall's run or of an aqueduct's: hidden with
  //  the towns (`t`).
  #townAt(x: number, y: number): boolean {
    return (
      Boolean(this.#world.get(x, y).city) ||
      Boolean(this.#world.get(x, y).rubble) ||
      Boolean(this.#keptCity(x, y)) ||
      this.wonderSites().has(`${x},${y}`) ||
      this.wallPieces().has(`${x},${y}`) ||
      this.aqueductPieces().has(`${x},${y}`)
    );
  }

  // The squares where a Wonder stood, or a piece of a wall's run, as `before` and `wallsBefore` had them, or stands now,
  //  other than as it was.
  #wondersMoved(
    before: ReadonlyMap<string, WonderPlace>,
    wallsBefore: ReadonlyMap<string, WallPiece>,
    aqueductsBefore: ReadonlyMap<string, AqueductPiece>
  ): [number, number][] {
    const after = this.wonderSites(),
      wallsAfter = this.#walls,
      aqueductsAfter = this.#aqueducts,
      differ = <T>(
        was: ReadonlyMap<string, T>,
        is: ReadonlyMap<string, T>
      ): string[] =>
        [...new Set([...was.keys(), ...is.keys()])].filter(
          (key) =>
            JSON.stringify(was.get(key) ?? null) !==
            JSON.stringify(is.get(key) ?? null)
        );

    return [
      ...new Set([
        ...differ(before, after),
        ...differ(wallsBefore, wallsAfter),
        ...differ(aqueductsBefore, aqueductsAfter),
      ]),
    ].map((key) => key.split(',').map(Number) as [number, number]);
  }

  /**
   * The rivers that flow (`terrain/flow.ts`), each by where the middle of the square that makes a course of it is, on
   *  the world's first copy, by a key of its own: none still, as a pool or a pond is.
   */
  flowing(): ReadonlyMap<string, [number, number]> {
    if (this.#flowing === null) {
      this.#flowing = new Map(
        this.#relief
          .courses()
          .filter(({ flow }) => flow !== 0)
          .map(({ u, v }): [string, [number, number]] => [`${u},${v}`, [u, v]])
      );
    }

    return this.#flowing;
  }

  /**
   * The squares of the sea and lakes, each by where its middle is, on the world's first copy, by `x,y`: for its waves
   *  to move while any's near the camera (`MapView3D#waves`).
   */
  seas(): ReadonlyMap<string, [number, number]> {
    if (this.#seas === null) {
      const seas = new Map<string, [number, number]>(),
        width = this.#world.width(),
        height = this.#world.height();

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (this.#world.get(x, y).isWater === true) {
            const [u, v] = this.layout.centre(x, y);

            seas.set(`${x},${y}`, [u, v]);
          }
        }
      }

      this.#seas = seas;
    }

    return this.#seas;
  }

  /**
   * The Great Wall's runs (`overlay/wonders.ts`'s `wallRuns`), by square, `x,y`: worked out with your cities' Wonders'
   *  squares (`wonderSites`), none where a run is only the Wonder's own square.
   */
  wallPieces(): ReadonlyMap<string, WallPiece> {
    this.wonderSites();

    return this.#walls;
  }

  /**
   * Your cities' aqueducts' runs (`overlay/aqueducts.ts`'s `aqueductRuns`), by square, `x,y`: worked out with your
   *  cities' Wonders' squares (`wonderSites`) and the Great Wall's runs, which they keep off.
   */
  aqueductPieces(): ReadonlyMap<string, AqueductPiece> {
    this.wonderSites();

    return this.#aqueducts;
  }

  // The land's changed under the chunks `near` (every one, if none's given), or under what's laid on them: what's laid
  //  on them, as it was made, is let go, as it read the land's heights, and so is the chunk being made among them, once
  //  it's made.
  #landChanged(near?: string[]): void {
    const changed = near === undefined ? null : new Set(near);

    if (changed === null) {
      this.#made.clear();
    } else {
      changed.forEach((key) => this.#made.delete(key));
    }

    if (
      this.#making !== null &&
      (changed === null || changed.has(this.#making.key))
    ) {
      this.#making.keep = false;
    }
  }

  /** The chunks waiting, put in order again, the nearest to (`u`, `v`) first: the map has been centred elsewhere. */
  refocus(u: number, v: number): void {
    this.#queue = this.#nearestFirst(this.#queue, u, v);
    this.#focus = [u, v];
  }

  /** How many chunks wait to be built. */
  pending(): number {
    return this.#queue.length + (this.#building === null ? 0 : 1);
  }

  /** How many chunks wait to have what's laid on them made again, one being made among them. */
  overlaysPending(): number {
    return (
      this.#overlaysDue.size +
      (this.#making === null || this.#overlaysDue.has(this.#making.key) ? 0 : 1)
    );
  }

  // Whether the chunk being made has made the square at (`x`, `y`) yet.
  #reached(making: Making, x: number, y: number): boolean {
    return making.squares
      .slice(0, making.done)
      .some(([sx, sy]) => sx === x && sy === y);
  }

  /**
   * Builds chunks from the queue for `stage`, then what's laid on them, until `budget` ms have gone, or every one where
   *  there's no budget.
   */
  build(stage: Stage, budget: number | null): void {
    const started = performance.now(),
      spent = (): boolean =>
        budget !== null && performance.now() - started >= budget;

    while (this.#building !== null || this.#queue.length > 0) {
      if (spent()) {
        return;
      }

      if (this.#building === null) {
        const next = this.#queue.shift()!,
          [bi, bj] = next.split(',').map(Number) as [number, number];

        this.#building = {
          key: next,
          steps: chunkSteps(this.#grid, this.#relief, bi, bj),
        };
      }

      // A row of its points at least, where there's any time at all, and as many as the time left allows: a chunk's
      //  the work of a frame or two by itself, so it's made over as many as it takes rather than holding one up.
      const { key, steps } = this.#building;
      let step: ReturnType<typeof steps.next>;

      try {
        step = steps.next();

        while (step.done !== true && !spent()) {
          step = steps.next();
        }
      } catch (error) {
        // Not gone on with, and left unmade: its steps are over, and the next frame would ask them for a chunk
        //  they'll never give.
        this.#building = null;

        throw error;
      }

      if (step.done !== true) {
        return;
      }

      this.#building = null;

      const [i, j] = key.split(',').map(Number) as [number, number],
        chunk = step.value;

      for (let at = 1; at < chunk.positions.length; at += 3) {
        this.#tallest = Math.max(this.#tallest, chunk.positions[at]!);
      }

      stage.setChunk(i, j, chunk);
      this.#overlaysDue.add(key);
    }

    // What's laid on the chunks, the nearest first, a square at a time, so a busy chunk is made over a few frames
    //  rather than holding one up. One that's changed again while it's being made is begun again.
    // Whether a chunk's been handed to the stage this frame: past the budget, no other's begun.
    let handed = false;

    while (this.#overlaysDue.size > 0 || this.#making !== null) {
      if (this.#making !== null && this.#overlaysDue.has(this.#making.key)) {
        this.#making = null;
      }

      if (this.#making === null) {
        if (handed && spent()) {
          return;
        }

        const key = this.#nearestFirst(
            [...this.#overlaysDue],
            ...this.#focus
          )[0]!,
          squares = this.#chunksOfSquares().get(key) ?? [],
          made = this.#madeAs(key, squares);

        this.#overlaysDue.delete(key);

        // As it was made before, as `t` hides the towns and shows them again: taken again, and nothing to make.
        if (made !== null) {
          const [i, j] = key.split(',').map(Number) as [number, number];

          squares.forEach(([x, y], index) =>
            this.#laid.set(`${x},${y}`, made.signatures[index]!)
          );
          stage.setOverlay(i, j, made.mesh);
          handed = true;

          continue;
        }

        this.#making = {
          key,
          squares,
          done: 0,
          laid: soup(),
          signatures: [],
          heights: new Map(),
          keep: true,
        };
      }

      const making = this.#making;

      // A square at least, every time, so even the smallest budget gets it made.
      while (making.done < making.squares.length) {
        const [x, y] = making.squares[making.done]!,
          square = this.#square(x, y, making.heights);

        making.signatures.push(this.#laid.get(`${x},${y}`)!);
        making.done++;

        if (square === null) {
          this.#wonderFootings.delete(`${x},${y}`);
        } else {
          const { wonder } = layOverlay(
            square.overlay,
            square.place,
            making.laid
          );

          if (wonder === undefined) {
            this.#wonderFootings.delete(`${x},${y}`);
          } else {
            this.#wonderFootings.set(`${x},${y}`, wonder);
          }
        }

        if (making.done < making.squares.length && spent()) {
          return;
        }
      }

      const [i, j] = making.key.split(',').map(Number) as [number, number],
        { stepsU, stepsV, spacingU, spacingV } = this.#grid,
        mesh =
          making.laid.positions.length === 0 &&
          making.laid.haze.positions.length === 0 &&
          making.laid.glow.positions.length === 0 &&
          making.laid.smoke.positions.length === 0 &&
          making.laid.fire.positions.length === 0 &&
          making.laid.plants.size === 0
            ? null
            : meshOf(i * stepsU * spacingU, j * stepsV * spacingV, making.laid);

      this.#making = null;

      // Kept as it's laid with the towns as they are now, for `t` to take again: one with no town on or beside its
      //  squares, nor two out from a road on them (`SuburbPlan#far`), is laid the same either way, so it's kept for
      //  both, and no other kept for it lingers.
      if (making.keep) {
        const made = { signatures: making.signatures, mesh };

        this.#made.set(
          making.key,
          this.#besides(making.squares).some(([x, y]) => this.#townAt(x, y)) ||
            making.squares.some(
              ([x, y]) =>
                has(this.#world.get(x, y), 'Road') &&
                this.#twoOut(x, y).some(({ at: [ax, ay] }) =>
                  this.#townAt(ax, ay)
                )
            )
            ? {
                ...this.#made.get(making.key),
                [this.#townsShown ? 'shown' : 'hidden']: made,
              }
            : { shown: made, hidden: made }
        );
      }

      stage.setOverlay(i, j, mesh);
      handed = true;
    }
  }

  // The chunk `key`'s overlay as it was made before, with the towns shown or hidden, if its `squares` would be laid as
  //  they were then; or nothing.
  #madeAs(key: string, squares: [number, number][]): Made | null {
    const made = this.#made.get(key);

    if (made === undefined) {
      return null;
    }

    const signatures = squares.map(([x, y]) =>
      JSON.stringify(this.#overlayAt(x, y))
    );

    return (
      [made.shown, made.hidden].find(
        (kept): kept is Made =>
          kept !== undefined &&
          kept.signatures.length === signatures.length &&
          kept.signatures.every(
            (signature, index) => signature === signatures[index]
          )
      ) ?? null
    );
  }

  /**
   * Lays on each square the city `keptAt` says, where it says one (or `null`, none), rather than the world's: a city as
   *  it was before a battle there whose blow hasn't fallen, as its marker shows it. A square it no longer says one for
   *  is to be told `changed`, to be laid as the world has it; and one it says one for, once it does, as the world may
   *  have dropped the city already, and it been laid without it, its Wonders and the links it's a hub of too.
   */
  keepCities(keptAt: (x: number, y: number) => Tile['city'] | undefined): void {
    this.#keptCity = keptAt;
  }

  // The tile at (`x`, `y`) as it's shown: its city kept as it was (`keepCities`), if one is; none, nor any rubble of
  //  one (`Tile#rubble`), the towns hidden.
  #shownAt(x: number, y: number): Tile {
    const tile = this.#world.get(x, y);

    if (!this.#townsShown) {
      return { ...tile, city: null, rubble: null };
    }

    const city = this.#keptCity(x, y);

    return city === undefined ? tile : { ...tile, city };
  }

  // Whether the square at (`x`, `y`) has a pond of its own (`terrain/rivers.ts`): its river's on its own.
  #pondAt(x: number, y: number): boolean {
    const [cu, cv] = this.layout.centre(x, y);

    return this.#relief
      .coursesAt(x, y)
      .some(
        ({ points, pond }) =>
          pond !== null &&
          pond !== undefined &&
          points.every(
            ([u, v]) => Math.abs(u - cu) < 1e-6 && Math.abs(v - cv) < 1e-6
          )
      );
  }

  // What's laid on the square at (`x`, `y`), as its tile and its neighbours' say; off a city's square, with where the
  //  pier of each city beside it with docks is.
  #overlayAt(x: number, y: number): SquareOverlay | null {
    const topology = this.#world.topology(),
      tile = this.#shownAt(x, y),
      // A Wonder there, or beside it, hidden with the towns.
      wonderAt = (wx: number, wy: number): WonderPlace | null =>
        this.#townsShown ? this.wonderSites().get(`${wx},${wy}`) ?? null : null,
      wonder = wonderAt(x, y),
      piece = this.#townsShown ? this.wallPieces().get(`${x},${y}`) : undefined,
      aqueduct = this.#townsShown
        ? this.aqueductPieces().get(`${x},${y}`)
        : undefined,
      neighbours = topology.directions().flatMap((direction) => {
        const at = topology.neighbour(x, y, direction);

        if (at === null) {
          return [];
        }

        const neighbour = this.#shownAt(at[0], at[1]);

        return [
          {
            offset: topology.offset(direction, x, y),
            tile: neighbour,
            ...(wonderAt(at[0], at[1]) === null ? {} : { wonder: true }),
            // A city's pier, where it may reach this square: at sea, or on the land beside a corner its quay's on,
            //  which a pier crosses (#1469). Not on another city's square, whose lot takes no notice of a pier, and
            //  whose own pier the city beside it would ask for in turn, without end.
            ...(!tile.city && neighbour.city && has(neighbour.city, 'Harbour')
              ? { pier: this.#pierFrom(x, y, at[0], at[1]) }
              : {}),
            // On a city's square, the pier of a city with docks beside it that's laid first, by row and then across
            //  it, which its own keeps clear of (#1468). Laid first, that one asks only for those laid before it.
            ...(tile.city &&
            has(tile.city, 'Harbour') &&
            neighbour.city &&
            has(neighbour.city, 'Harbour') &&
            Land.#before(at[0], at[1], x, y)
              ? this.#pierBeside(at[0], at[1])
              : {}),
          } as OverlayNeighbour,
        ];
      }),
      overlay = overlayFor(
        tile,
        neighbours,
        wonder === null ? null : { name: wonder.wonder, kind: wonder.kind },
        piece === undefined ? null : this.#wallOn(x, y, piece),
        this.#pondAt(x, y),
        aqueduct === undefined ? null : this.#aqueductOn(x, y, aqueduct),
        // Only a road's houses are two out from their city (`SuburbPlan#far`), and only with none on it or beside it.
        has(tile, 'Road') &&
          !tile.city &&
          !neighbours.some(({ tile: { city } }) => city)
          ? this.#furtherCities(x, y)
          : []
      ),
      kept = this.#keptCity(x, y),
      // The ways out of it whose links are drawn (`#drawnLinks`): its road and railroad join only those.
      ways = this.#drawnWays(x, y),
      linked = (route: SquareOverlay['road']): SquareOverlay['road'] =>
        route === null
          ? null
          : {
              ...route,
              joins: route.joins.filter(([du, dv]) =>
                ways.some(([wu, wv]) => wu === du && wv === dv)
              ),
            },
      linkedOverlay: SquareOverlay | null =
        overlay === null
          ? null
          : {
              ...overlay,
              road: linked(overlay.road),
              railroad: linked(overlay.railroad),
              // The roads past its corners that are drawn: what stands on it keeps clear of those alone.
              ...(overlay.paths.length > 1
                ? { pathLinks: this.#drawnPast(x, y, overlay.paths) }
                : {}),
            };

    // Where its roads and railroads meet, off its middle: on a mountain, beside its peak.
    const junction =
        linkedOverlay === null ? null : this.#junctionFor(x, y, linkedOverlay),
      routed =
        linkedOverlay === null || junction === null
          ? linkedOverlay
          : { ...linkedOverlay, junction };

    // A city whose town is hidden: a unit there still stands in front of where its buildings are.
    return routed !== null &&
      !this.#townsShown &&
      Boolean(kept === undefined ? this.#world.get(x, y).city : kept)
      ? { ...routed, front: true }
      : routed;
  }

  // Where the roads meet let go of on the squares whose land may have changed with `reshaped`'s (`#reach` from their
  //  middles, and a square's furthest corner more), measured round the world's period: all, for many.
  #junctionsReshaped(reshaped: readonly (readonly [number, number])[]): void {
    if (this.#junctions.size === 0) {
      return;
    }

    if (reshaped.length > 64) {
      this.#junctions.clear();

      return;
    }

    const { u: periodU, v: periodV } = this.layout.period(),
      apart = (delta: number, period: number | null) =>
        period === null
          ? Math.abs(delta)
          : Math.abs(delta - period * Math.round(delta / period)),
      [cu, cv] = this.layout.centre(0, 0),
      corner = Math.max(
        ...this.layout.outline(0, 0).map(([u, v]) => Math.hypot(u - cu, v - cv))
      ),
      within = this.#reach + corner,
      middles = reshaped.map(([x, y]) => this.layout.centre(x, y));

    [...this.#junctions.keys()].forEach((key) => {
      const [x, y] = key.split(',').map(Number) as [number, number],
        [u, v] = this.layout.centre(x, y);

      if (
        middles.some(
          ([mu, mv]) =>
            Math.hypot(apart(u - mu, periodU), apart(v - mv, periodV)) <= within
        )
      ) {
        this.#junctions.delete(key);
      }
    });
  }

  // Where the roads and railroads on the square at (`x`, `y`) meet, as `overlay` lays them, as an offset from its
  //  middle (`junctionOf`), or nothing, at its middle: not on a city's lot, whose streets meet at its middle, or an
  //  airbase. Worked out once for the ways they leave it, till the land changes.
  #junctionFor(
    x: number,
    y: number,
    overlay: SquareOverlay
  ): readonly [number, number] | null {
    const ways = routeWays(overlay);

    if (overlay.city !== null || overlay.airbase || ways.length === 0) {
      return null;
    }

    const key = `${x},${y}`,
      signature = ways.map((way) => way.join()).join(' '),
      kept = this.#junctions.get(key);
    let junction = kept?.ways === signature ? kept.junction : undefined;

    if (junction === undefined) {
      const [cu, cv] = this.layout.centre(x, y),
        place = this.#bankPlace(x, y);

      junction = junctionOf(
        [cu, cv],
        ways.map(([du, dv]) => {
          const [nu, nv] = this.layout.centre(x + du, y + dv);

          return [(cu + nu) / 2, (cv + nv) / 2];
        }),
        (u, v) => this.heightAt(u, v)
      );

      // Off the middle beside the rivers through it, where one runs through it: on a bank.
      if (junction[0] === 0 && junction[1] === 0) {
        junction = bankJunction(place, ways) ?? junction;
      }

      this.#junctions.set(key, { ways: signature, junction });
    }

    return junction[0] === 0 && junction[1] === 0 ? null : junction;
  }

  // The square at (`x`, `y`) as its routes keep to a river's bank on it (`overlay/banks.ts`): its middle, its
  //  neighbours', its outline and the rivers through it.
  #bankPlace(x: number, y: number): BankPlace & { seed: number } {
    return {
      centre: this.layout.centre(x, y),
      toward: ([du, dv]) => this.layout.centre(x + du, y + dv),
      outline: this.layout.outline(x, y),
      rivers: this.#relief.coursesAt(x, y),
      seed: squareSeed(x, y),
    };
  }

  /**
   * Where the roads and railroads on the square at (`x`, `y`) meet, as an offset from its middle, where that's off it
   *  (`SquareOverlay#junction`: on a mountain, beside its peak), or nothing: a unit passing through the square goes by
   *  there.
   */
  junctionAt(x: number, y: number): readonly [number, number] | null {
    return this.#overlayAt(x, y)?.junction ?? null;
  }

  // A piece of a wall's run on the square at (`x`, `y`), as its overlay takes it: the squares it joins, by offset, and
  //  the way to its city's middle from its own, at the nearest copy of the world.
  #wallOn(x: number, y: number, { city, joins, gate }: WallPiece): WallOn {
    const topology = this.#world.topology(),
      [cx, cy] = city.split(',').map(Number) as [number, number],
      [u, v] = this.layout.centre(x, y),
      [cu, cv] = this.layout.centre(cx, cy),
      { u: periodU, v: periodV } = this.layout.period(),
      round = (delta: number, period: number | null): number =>
        period === null ? delta : delta - period * Math.round(delta / period);

    return {
      joins: topology
        .edgeDirections()
        .filter((direction) => {
          const next = topology.neighbour(x, y, direction);

          return next !== null && joins.includes(`${next[0]},${next[1]}`);
        })
        .map((direction) => topology.offset(direction, x, y)),
      city: [round(cu - u, periodU), round(cv - v, periodV)],
      gate,
    };
  }

  // A piece of an aqueduct's run on the square at (`x`, `y`), as its overlay takes it: the squares it joins, by
  //  offset, the way to its city's middle from its own, at the nearest copy of the world, and where its water comes
  //  from.
  #aqueductOn(
    x: number,
    y: number,
    { city, joins, source }: AqueductPiece
  ): AqueductOn {
    const topology = this.#world.topology(),
      [cx, cy] = city.split(',').map(Number) as [number, number],
      [u, v] = this.layout.centre(x, y),
      [cu, cv] = this.layout.centre(cx, cy),
      { u: periodU, v: periodV } = this.layout.period(),
      round = (delta: number, period: number | null): number =>
        period === null ? delta : delta - period * Math.round(delta / period),
      across = (keys: readonly string[]) =>
        topology
          .edgeDirections()
          .filter((direction) => {
            const next = topology.neighbour(x, y, direction);

            return next !== null && keys.includes(`${next[0]},${next[1]}`);
          })
          .map((direction) => topology.offset(direction, x, y));

    return {
      joins: across(joins),
      city: [round(cu - u, periodU), round(cv - v, periodV)],
      ...(source === undefined ? {} : { source }),
    };
  }

  /**
   * The site each Wonder was last laid on, by its square's `x,y`: where it stands on it, and how wide and deep. For
   *  tests: a chunk taken again from those already made (towns hidden and shown again) isn't laid, so isn't recorded.
   */
  wonderFootings(): ReadonlyMap<string, Site> {
    return this.#wonderFootings;
  }

  /**
   * Where each of your cities' Wonders stands (`overlay/wonders.ts`), by its square, `x,y`: its city's square, the
   *  Wonder and the ground it found. Your own cities' only, as a rival's buildings aren't sent; a city kept as it was
   *  before a battle (`keepCities`) with those it had then.
   */
  wonderSites(): ReadonlyMap<string, WonderPlace> {
    if (this.#wonders === null) {
      const topology = this.#world.topology(),
        cities = this.#wonderCities(),
        beside = (key: string): string[] => {
          const [x, y] = key.split(',').map(Number) as [number, number];

          return topology
            .directions()
            .map((direction) => topology.neighbour(x, y, direction))
            .filter((next): next is [number, number] => next !== null)
            .map(([nx, ny]) => `${nx},${ny}`);
        },
        reach = new Set<string>();

      cities.forEach(({ at, ground }) => {
        reach.add(at);
        ground.forEach(({ at: key, sea }) => {
          reach.add(key);
          beside(key).forEach((next) => {
            const [nx, ny] = next.split(',').map(Number) as [number, number];

            reach.add(next);

            // A city beside its sea: its quay hangs on all its own sea.
            if (sea && this.#cityAt(nx, ny)) {
              beside(next).forEach((far) => reach.add(far));
            }
          });
        });
      });

      this.#wonders = wonderSites(cities);
      this.#walls = wallRuns(cities, this.#wonders, (key) => {
        const [x, y] = key.split(',').map(Number) as [number, number];

        return topology
          .edgeDirections()
          .map((direction) => topology.neighbour(x, y, direction))
          .filter((next): next is [number, number] => next !== null)
          .map(([nx, ny]) => `${nx},${ny}`);
      });
      this.#aqueducts = aqueductRuns(
        cities,
        this.#wonders,
        this.#walls,
        (key) => {
          const [x, y] = key.split(',').map(Number) as [number, number];

          return topology
            .edgeDirections()
            .map((direction) => topology.neighbour(x, y, direction))
            .filter((next): next is [number, number] => next !== null)
            .map(([nx, ny]) => `${nx},${ny}`);
        }
      );
      this.#wonderPrints = new Map(
        [...reach].map((key) => {
          const [x, y] = key.split(',').map(Number) as [number, number];

          return [key, this.#printOf(x, y)];
        })
      );
    }

    return this.#wonders;
  }

  // What the Wonders read of the square at (`x`, `y`), as a string to compare: its terrain and features, whether it's
  //  water, what takes its ground, a hut, and a city there, with its Wonders and its area. Not its roads, fields or
  //  units, nor the rest of a city, which never move a Wonder.
  #printOf(x: number, y: number): string {
    const tile = this.#world.get(x, y),
      city = this.#cityAt(x, y);

    return JSON.stringify([
      tile.terrain?._ ?? 'Unknown',
      (tile.terrain?.features ?? []).map(({ _ }) => _),
      tile.isWater === true,
      takersOf(tile),
      tile.goodyHut !== null && tile.goodyHut !== undefined,
      // A pond there, where no Wonder stands: fields built or pillaged, a fort, a hut, a city, or a square beside it
      //  seen, may make or take one.
      this.#pondAt(x, y),
      city === null
        ? null
        : [
            this.#wondersIn(city),
            has(city, 'Aqueduct'),
            (city.tiles ?? []).map(({ x: tx, y: ty }) => `${tx},${ty}`),
          ],
    ]);
  }

  // Whether a change to `squares` could move a Wonder: what one the Wonders hang on says has changed (`#printOf`), or
  //  a city elsewhere has Wonders, its first. Always, where they've not been worked out since the last change.
  #wondersStale(squares: readonly [number, number][]): boolean {
    return (
      this.#wonders === null ||
      squares.some(([x, y]) => {
        const print = this.#wonderPrints.get(`${x},${y}`);

        return print === undefined
          ? this.#hasRuns(this.#cityAt(x, y))
          : print !== this.#printOf(x, y);
      })
    );
  }

  // What a square says that the links drawn hang on, as it's shown (`#shownAt`): whether it has a road (1), a railroad
  //  (2), a city (4).
  #routeFlagsOf(x: number, y: number): number {
    const tile = this.#shownAt(x, y);

    return (
      (has(tile, 'Road') ? 1 : 0) |
      (has(tile, 'Railroad') ? 2 : 0) |
      (tile.city ? 4 : 0)
    );
  }

  // Each square's neighbours, by their numbers (-1 where there's none), the way to each, and how far its middle is, as
  //  a share of the nearest's, every way the world's grid has, worked out once.
  #routeTableOf(): {
    ways: number;
    neighbours: Int32Array;
    offsets: Int8Array;
    distances: Float32Array;
  } {
    if (this.#routeTable === null) {
      const topology = this.#world.topology(),
        width = this.#world.width(),
        height = this.#world.height(),
        directions = topology.directions(),
        ways = directions.length,
        neighbours = new Int32Array(width * height * ways).fill(-1),
        offsets = new Int8Array(width * height * ways * 2),
        distances = new Float32Array(width * height * ways);

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const [u, v] = this.layout.centre(x, y),
            apart = directions.map((direction) => {
              const [du, dv] = topology.offset(direction, x, y),
                [nu, nv] = this.layout.centre(x + du, y + dv);

              return Math.hypot(nu - u, nv - v);
            }),
            nearest = Math.min(...apart) || 1;

          directions.forEach((direction, way) => {
            const at = topology.neighbour(x, y, direction),
              slot = (y * width + x) * ways + way,
              [du, dv] = topology.offset(direction, x, y);

            offsets[slot * 2] = du;
            offsets[slot * 2 + 1] = dv;
            distances[slot] = apart[way]! / nearest;

            if (at !== null) {
              neighbours[slot] = at[1] * width + at[0];
            }
          });
        }
      }

      this.#routeTable = { ways, neighbours, offsets, distances };
    }

    return this.#routeTable;
  }

  /**
   * The links between squares with roads or railroads that are drawn (`drawnLinks`), by `linkKey`: of those the rules
   *  have, each square with a road joined to each neighbour with one, or a railroad's to a city beside it, enough
   *  that each square is reached, long straight roads first (`linkCost`), and each into a city. As the squares are
   *  shown (`#shownAt`): with the towns hidden, as though no city stood on them.
   */
  #drawnLinks(): Set<number> {
    if (this.#links === null) {
      const width = this.#world.width(),
        count = width * this.#world.height(),
        { ways, neighbours, offsets, distances } = this.#routeTableOf(),
        onSquares = this.#world.topologyId() === 'square',
        links: RouteLink[] = [];

      if (this.#routeFlags === null || this.#routeFlags.length !== count) {
        this.#routeFlags = new Uint8Array(count);

        for (let square = 0; square < count; square++) {
          this.#routeFlags[square] = this.#routeFlagsOf(
            square % width,
            Math.floor(square / width)
          );
        }
      }

      const flags = this.#routeFlags;

      for (let square = 0; square < count; square++) {
        const own = flags[square]!;

        // No road, railroad or city.
        if (own === 0) {
          continue;
        }

        for (let way = 0; way < ways; way++) {
          const other = neighbours[square * ways + way]!;

          // Each once, from the first of its squares.
          if (other <= square) {
            continue;
          }

          const theirs = flags[other]!,
            // A road to a road, a city's or not; or a railroad to a city.
            joined =
              (own & theirs & 1) !== 0 ||
              ((own & 2) !== 0 && (theirs & 4) !== 0) ||
              ((own & 4) !== 0 && (theirs & 2) !== 0);

          if (!joined) {
            continue;
          }

          const slot = square * ways + way;

          links.push({
            a: square,
            b: other,
            cost: linkCost(
              distances[slot]!,
              onTrunk(
                square % width,
                Math.floor(square / width),
                [offsets[slot * 2]!, offsets[slot * 2 + 1]!],
                onSquares,
                [width, this.#world.height()]
              ),
              (own & theirs & 2) !== 0,
              linkFraction(linkKey(square, other, count))
            ),
            always: ((own | theirs) & 4) !== 0,
          });
        }
      }

      this.#links = drawnLinks(links, count);
    }

    return this.#links;
  }

  // The ways out of the square at (`x`, `y`) whose links are drawn (`#drawnLinks`), by offset.
  #drawnWays(x: number, y: number): [number, number][] {
    const drawn = this.#drawnLinks(),
      width = this.#world.width(),
      count = width * this.#world.height(),
      { ways, neighbours, offsets } = this.#routeTableOf(),
      square = y * width + x,
      found: [number, number][] = [];

    for (let way = 0; way < ways; way++) {
      const other = neighbours[square * ways + way]!,
        slot = (square * ways + way) * 2;

      if (other >= 0 && drawn.has(linkKey(square, other, count))) {
        found.push([offsets[slot]!, offsets[slot + 1]!]);
      }
    }

    return found;
  }

  // Of the links drawn past the square at (`x`, `y`)'s corners (`pathLinks`, by its neighbours' offsets), those beside
  //  a river, where either end keeps to its bank (`bankEnd`), as they're drawn (`roadPath`): as points relative to its
  //  middle. The bank may take one past the corner into the square, off the line between their middles.
  #pastRoutes(
    x: number,
    y: number,
    pathLinks: readonly (readonly [
      readonly [number, number],
      readonly [number, number]
    ])[]
  ): [number, number][][] {
    const topology = this.#world.topology(),
      [cu, cv] = this.layout.centre(x, y),
      // The neighbour `offset` away.
      at = (offset: readonly [number, number]): [number, number] | null => {
        const direction = topology.directions().find((way) => {
          const [du, dv] = topology.offset(way, x, y);

          return du === offset[0] && dv === offset[1];
        });

        return direction === undefined
          ? null
          : topology.neighbour(x, y, direction);
      };

    return pathLinks.flatMap(([one, other]) => {
      const a = at(one),
        b = at(other),
        there = a === null || b === null ? null : this.#offsetTo(...a, ...b),
        back = a === null || b === null ? null : this.#offsetTo(...b, ...a);

      if (
        a === null ||
        b === null ||
        there === null ||
        back === null ||
        (bankEnd(this.#bankPlace(...a), there) === null &&
          bankEnd(this.#bankPlace(...b), back) === null)
      ) {
        return [];
      }

      const path = this.roadPath(...a, ...b),
        [tu, tv] = this.layout.centre(x + other[0], y + other[1]);

      return path === null
        ? []
        : [
            path.map(([pu, pv]): [number, number] => [
              tu + pu - cu,
              tv + pv - cv,
            ]),
          ];
    });
  }

  // Of the square at (`x`, `y`)'s neighbours `paths` (by offset), each two with a link between them drawn
  //  (`#drawnLinks`): a road past its corner.
  #drawnPast(
    x: number,
    y: number,
    paths: readonly (readonly [number, number])[]
  ): [readonly [number, number], readonly [number, number]][] {
    const drawn = this.#drawnLinks(),
      width = this.#world.width(),
      count = width * this.#world.height(),
      { ways, neighbours, offsets } = this.#routeTableOf(),
      square = y * width + x,
      // Each of `paths` by its square's number.
      along = paths.flatMap((offset) => {
        for (let way = 0; way < ways; way++) {
          const slot = (square * ways + way) * 2;

          if (
            offsets[slot] === offset[0] &&
            offsets[slot + 1] === offset[1] &&
            neighbours[square * ways + way]! >= 0
          ) {
            return [{ offset, other: neighbours[square * ways + way]! }];
          }
        }

        return [];
      });

    return along.flatMap(({ offset, other }, index) =>
      along
        .slice(index + 1)
        .filter((next) => drawn.has(linkKey(other, next.other, count)))
        .map((next): [readonly [number, number], readonly [number, number]] => [
          offset,
          next.offset,
        ])
    );
  }

  // Where any of `squares`' roads, railroads or cities has changed (any, where `all`), the links drawn worked out again:
  //  the squares at either end of each drawn now and not before, or before and not now.
  #relinked(
    all: boolean,
    squares: readonly [number, number][]
  ): [number, number][] {
    if (this.#links === null) {
      return [];
    }

    const width = this.#world.width(),
      count = width * this.#world.height(),
      flags = this.#routeFlags;

    if (all || flags === null) {
      // Every square read again. Its neighbours stay as they were: a Land's world, and so its grid, is its own.
      this.#routeFlags = null;
    } else {
      const changed = squares.filter(([x, y]) => {
        const now = this.#routeFlagsOf(x, y),
          square = y * width + x;

        if (flags[square] === now) {
          return false;
        }

        flags[square] = now;

        return true;
      });

      if (changed.length === 0) {
        return [];
      }
    }

    const before = this.#links;

    this.#links = null;

    const after = this.#drawnLinks(),
      ends = (key: number): [number, number][] =>
        [Math.floor(key / count), key % count].map((square) => [
          square % width,
          Math.floor(square / width),
        ]);

    return [
      ...[...before].filter((key) => !after.has(key)).flatMap(ends),
      ...[...after].filter((key) => !before.has(key)).flatMap(ends),
    ];
  }

  // The city on the square at (`x`, `y`), as the world has it or as it's kept from before a battle.
  #cityAt(x: number, y: number): Tile['city'] | null {
    const kept = this.#keptCity(x, y);

    return (kept === undefined ? this.#world.get(x, y).city : kept) ?? null;
  }

  // Your cities with Wonders, by type name, each with the squares it may build on, but its own, as its Wonders' sites.
  #wonderCities(): WonderCity[] {
    const cities: WonderCity[] = [];

    for (let y = 0; y < this.#world.height(); y++) {
      for (let x = 0; x < this.#world.width(); x++) {
        const city = this.#cityAt(x, y),
          wonders = this.#wondersIn(city);

        if (city && this.#hasRuns(city)) {
          cities.push({
            at: `${x},${y}`,
            seed: townSeedOf({ x, y }, city),
            wonders,
            ground: this.#groundOf(x, y, city.tiles),
            ...(has(city, 'Aqueduct') ? { aqueduct: true } : {}),
          });
        }
      }
    }

    return cities;
  }

  // Whether `city` has what's laid across its squares: a Wonder, or an aqueduct.
  #hasRuns(city: Tile['city'] | null): boolean {
    return (
      this.#wondersIn(city).length > 0 ||
      (city !== null && city !== undefined && has(city, 'Aqueduct'))
    );
  }

  // The Wonders in `city`, by type name: those of its improvements whose type list names `Wonder`.
  #wondersIn(city: Tile['city'] | null): string[] {
    return (city?.improvements ?? [])
      .filter(({ __ }) => (__ ?? []).includes('Wonder'))
      .map(({ _ }) => _);
  }

  // The squares of the city at (`x`, `y`), but its own, as a Wonder's site sees them: those it's sent (`tiles`, the
  //  rules' area), or those within two steps where none are; each with how many steps from it it is.
  #groundOf(
    x: number,
    y: number,
    tiles: readonly { x: number; y: number }[] | undefined
  ): WonderGround[] {
    const topology = this.#world.topology(),
      area =
        tiles === undefined || tiles.length === 0
          ? null
          : new Set(tiles.map(({ x: tx, y: ty }) => `${tx},${ty}`)),
      rings = new Map<string, number>([[`${x},${y}`, 0]]);
    let edge: [number, number][] = [[x, y]];

    // Out a step at a time, as far as its area reaches: two steps, or as far as is needed to reach every square sent.
    for (
      let ring = 1;
      edge.length > 0 &&
      (area === null
        ? ring <= 2
        : [...area].some((key) => !rings.has(key)) && ring <= 4);
      ring++
    ) {
      const next: [number, number][] = [];

      edge.forEach(([ex, ey]) =>
        topology.directions().forEach((direction) => {
          const at = topology.neighbour(ex, ey, direction);

          if (at !== null && !rings.has(`${at[0]},${at[1]}`)) {
            rings.set(`${at[0]},${at[1]}`, ring);
            next.push(at);
          }
        })
      );
      edge = next;
    }

    const seaAt = (tile: Tile): boolean =>
        tile.isWater === true || SEA.includes(tile.terrain?._ ?? ''),
      seenAt = (tile: Tile): boolean =>
        (tile.terrain?._ ?? 'Unknown') !== 'Unknown',
      // The quays of the cities beside its sea, its own and any other's.
      quays = new Set(
        [...rings.keys()].flatMap((key) => {
          const [sx, sy] = key.split(',').map(Number) as [number, number];

          return seaAt(this.#world.get(sx, sy))
            ? topology
                .directions()
                .map((direction) => topology.neighbour(sx, sy, direction))
                .filter(
                  (next): next is [number, number] =>
                    next !== null && Boolean(this.#cityAt(next[0], next[1]))
                )
                .map(([cx, cy]) => this.#quayOf(cx, cy))
            : [];
        })
      );

    return [...rings]
      .filter(([key, ring]) => ring > 0 && (area === null || area.has(key)))
      .map(([key, ring]): WonderGround => {
        const [sx, sy] = key.split(',').map(Number) as [number, number],
          tile = this.#world.get(sx, sy),
          terrain = tile.terrain?._ ?? 'Unknown',
          seen = seenAt(tile),
          sea = seen && seaAt(tile),
          land = seen && !sea,
          around = topology
            .directions()
            .map((direction) => topology.neighbour(sx, sy, direction))
            .filter((at): at is [number, number] => at !== null)
            .map(([nx, ny]) => this.#world.get(nx, ny)),
          features = (tile.terrain?.features ?? []).map(({ _ }) => _);

        return {
          at: key,
          ring,
          land,
          sea,
          steep: STEEP.includes(terrain),
          // A pond's water, too (`#pondAt`), where there's no room for one; and a natural wonder, which fills it.
          taken:
            Boolean(this.#cityAt(sx, sy)) ||
            takenBy(tile) ||
            naturalWonderOf(tile) !== null ||
            (tile.goodyHut !== null && tile.goodyHut !== undefined) ||
            this.#pondAt(sx, sy),
          shore: land
            ? around.some(seaAt)
            : sea
            ? around.some((neighbour) => seenAt(neighbour) && !seaAt(neighbour))
            : false,
          quay: quays.has(key),
          hill: terrain === 'Hills',
          river: terrain === 'River' || features.includes('River'),
          // Not a natural wonder, which isn't drawn as a special: it takes the square.
          special: features.some(
            (feature) =>
              !NOT_SPECIALS.includes(feature) &&
              naturalWonderLookOf(feature) === undefined
          ),
        };
      });
  }

  // The square, `x,y`, a city on the square at (`cx`, `cy`) has its quay's street run down to (`quayOf`), as its plan
  //  has its sea (`overlayFor`'s): none, by no key, where it has no sea beside it.
  #quayOf(cx: number, cy: number): string {
    const topology = this.#world.topology(),
      ways = topology.directions().filter((direction) => {
        const at = topology.neighbour(cx, cy, direction);

        return (
          at !== null &&
          SEA.includes(this.#world.get(at[0], at[1]).terrain?._ ?? '')
        );
      }),
      [quay] = quayOf(
        {
          centre: this.layout.centre(cx, cy),
          toward: ([dx, dy]) => this.layout.centre(cx + dx, cy + dy),
          owns: () => false,
        },
        ways.map((direction) => topology.offset(direction, cx, cy))
      ),
      way =
        quay === undefined
          ? undefined
          : ways.find((direction) => {
              const [dx, dy] = topology.offset(direction, cx, cy);

              return dx === quay[0] && dy === quay[1];
            }),
      at = way === undefined ? null : topology.neighbour(cx, cy, way);

    return at === null ? '' : `${at[0]},${at[1]}`;
  }

  // The pier of the city at (`cx`, `cy`), where it has one (`pierOf`, as `overlayMesh.ts`'s `docks` lays it): the
  //  square its quay's street runs down to (`quayOf`), by its offset from the square at (`x`, `y`), [0, 0] for that
  //  one, or one of its neighbours', and the side of the street it's on. None where it's neither, or it has none.
  #pierFrom(
    x: number,
    y: number,
    cx: number,
    cy: number
  ): { quay: readonly [number, number]; side: PierSide } | null {
    const docked = this.#docksAt(cx, cy);

    if (docked === null) {
      return null;
    }

    const topology = this.#world.topology(),
      { pier, quay } = docked,
      way =
        quay === undefined || pier === null
          ? undefined
          : topology.directions().find((direction) => {
              const [dx, dy] = topology.offset(direction, cx, cy);

              return dx === quay[0] && dy === quay[1];
            }),
      at = way === undefined ? null : topology.neighbour(cx, cy, way),
      offset =
        at === null
          ? null
          : at[0] === x && at[1] === y
          ? ([0, 0] as const)
          : this.#offsetTo(x, y, at[0], at[1]);

    return offset === null || pier === null
      ? null
      : { quay: offset, side: pier.side };
  }

  // The pier of the city with docks at (`cx`, `cy`), from its middle, for a city beside it whose own keeps clear of it
  //  (`OverlayNeighbour#pierBeside`): none where it has none.
  #pierBeside(cx: number, cy: number): Pick<OverlayNeighbour, 'pierBeside'> {
    const pier = this.#docksAt(cx, cy)?.pier ?? null,
      [mu, mv] = this.layout.centre(cx, cy);

    return pier === null
      ? {}
      : {
          pierBeside: {
            from: [pier.from[0] - mu, pier.from[1] - mv],
            to: [pier.to[0] - mu, pier.to[1] - mv],
          },
        };
  }

  // Whether the city with docks at (`cx`, `cy`) laid first comes before the one at (`x`, `y`): by row, then across it.
  static #before(cx: number, cy: number, x: number, y: number): boolean {
    return cy < y || (cy === y && cx < x);
  }

  // The pier of the city at (`cx`, `cy`) and its quay, as its plan lays it (`overlayFor`'s, `CityPlan#docks`, `#sea`,
  //  `#seed` and `#piersBeside`), worked out from its square and its neighbours alone, not the whole of what's laid
  //  there; or none where it has no docks. The piers of the cities beside it laid first are found once each, in
  //  `found`, however many of the cities after them ask (#1468).
  #docksAt(
    cx: number,
    cy: number,
    found = new Map<string, Docked | null>()
  ): Docked | null {
    const key = `${cx},${cy}`,
      known = found.get(key);

    if (known !== undefined) {
      return known;
    }

    const topology = this.#world.topology(),
      city = this.#shownAt(cx, cy).city,
      around = city
        ? topology.directions().flatMap((direction) => {
            const at = topology.neighbour(cx, cy, direction);

            return at === null
              ? []
              : [
                  {
                    at,
                    offset: topology.offset(direction, cx, cy),
                    tile: this.#shownAt(at[0], at[1]),
                  },
                ];
          })
        : [],
      sea = around
        .filter(({ tile }) => SEA.includes(tile.terrain?._ ?? ''))
        .map(({ offset }) => offset);
    let docked: Docked | null = null;

    if (city && has(city, 'Harbour') && sea.length > 0) {
      const beside = around.flatMap(({ at, offset, tile }): PierBeside[] => {
        if (
          !tile.city ||
          !has(tile.city, 'Harbour') ||
          !Land.#before(at[0], at[1], cx, cy)
        ) {
          return [];
        }

        const pier = this.#docksAt(at[0], at[1], found)?.pier ?? null,
          [mu, mv] = this.layout.centre(at[0], at[1]);

        return pier === null
          ? []
          : [
              {
                city: offset,
                from: [pier.from[0] - mu, pier.from[1] - mv],
                to: [pier.to[0] - mu, pier.to[1] - mv],
              },
            ];
      });

      docked = this.#pierOf(
        cx,
        cy,
        townSeedOf({ x: cx, y: cy }, city),
        sea,
        beside
      );
    }

    found.set(key, docked);

    return docked;
  }

  // The pier of the city at (`cx`, `cy`), seeded `seed`, with the sea at `sea` beside it and the piers it keeps clear
  //  of `beside`, as `docks` lays it, or none, and its quay (`quayOf`): as it was laid last, where its plan's as it was
  //  then and the land's not moved since.
  #pierOf(
    cx: number,
    cy: number,
    seed: number,
    sea: readonly (readonly [number, number])[],
    beside: readonly PierBeside[]
  ): Docked {
    const key = `${cx},${cy}`,
      plan = JSON.stringify([seed, sea, beside]),
      kept = this.#piers.get(key);

    if (kept !== undefined && kept.plan === plan) {
      return kept;
    }

    const topology = this.#world.topology(),
      place = {
        centre: this.layout.centre(cx, cy),
        toward: ([dx, dy]: readonly [number, number]) =>
          this.layout.centre(cx + dx, cy + dy),
        owns: (pu: number, pv: number) => {
          const [tx, ty] = this.layout.tileAt(pu, pv);

          return tx === cx && ty === cy;
        },
        heightAt: (pu: number, pv: number) => this.surfaceAt(pu, pv),
        // As `#square` gives its neighbours.
        around: topology
          .directions()
          .filter((direction) => topology.neighbour(cx, cy, direction) !== null)
          .map((direction) => topology.offset(direction, cx, cy)),
      },
      [quay] = quayOf(place, sea),
      pier =
        quay === undefined
          ? null
          : pierOf(place, quay, seed, {
              channels: channelsOf(this.#relief.coursesAt(cx, cy)),
              sea,
              beside,
            });

    this.#piers.set(key, { plan, pier, quay });

    return { pier, quay };
  }

  // The offset from the square at (`x`, `y`) to its neighbour at (`nx`, `ny`), or none where they aren't neighbours.
  #offsetTo(
    x: number,
    y: number,
    nx: number,
    ny: number
  ): readonly [number, number] | null {
    const topology = this.#world.topology(),
      direction = topology.directions().find((way) => {
        const at = topology.neighbour(x, y, way);

        return at !== null && at[0] === nx && at[1] === ny;
      });

    return direction === undefined ? null : topology.offset(direction, x, y);
  }

  /**
   * The way a unit walks from the square at (`x`, `y`) to its neighbour at (`nx`, `ny`) along the road between them, as
   *  it's drawn: the half each draws (`roadHalf`), from the middle of one to the edge they share and on to the middle of
   *  the other, as points relative to the middle of the square it's going to, the railroad's where one takes the way:
   *  by where a square's routes meet, where that's off its middle (`SquareOverlay#junction`), but from one middle and
   *  to the other, always.
   *  Where only one draws a half (the other a city, say), straight from or to the edge on the other's side. Nothing
   *  where neither does, or they aren't neighbours.
   */
  roadPath(
    x: number,
    y: number,
    nx: number,
    ny: number
  ): [number, number][] | null {
    const out = this.#offsetTo(x, y, nx, ny),
      back = this.#offsetTo(nx, ny, x, y);

    if (out === null || back === null) {
      return null;
    }

    // The half the square at (`ax`, `ay`) draws `offset` away, from its middle to the edge, in its own frame: its
    //  road's or railroad's, as it bends with the square's other ways (`roadHalf`); or nothing, where it draws none that
    //  way.
    const half = (
        ax: number,
        ay: number,
        offset: readonly [number, number]
      ): [number, number][] | null => {
        const overlay = this.#overlayAt(ax, ay),
          joins = (route: { joins: (readonly [number, number])[] } | null) =>
            route !== null &&
            route.joins.some(
              ([du, dv]) => du === offset[0] && dv === offset[1]
            );

        if (
          overlay === null ||
          overlay === undefined ||
          (!joins(overlay.road) && !joins(overlay.railroad))
        ) {
          return null;
        }

        return roadHalf(
          this.#bankPlace(ax, ay),
          offset,
          routeWays(overlay),
          junctionOn(overlay)
        ).points;
      },
      leaving = half(x, y, out),
      coming = half(nx, ny, back);

    if (leaving === null && coming === null) {
      return null;
    }

    // The edge they share, in each one's frame: the copies the two halves are drawn at.
    const here = this.layout.centre(x, y),
      there = this.layout.centre(nx, ny),
      edgeHere = this.layout.centre(x + out[0], y + out[1]),
      edgeThere = this.layout.centre(nx + back[0], ny + back[1]),
      fromEdge: [number, number] = [
        (here[0] + edgeHere[0]) / 2,
        (here[1] + edgeHere[1]) / 2,
      ],
      toEdge: [number, number] = [
        (there[0] + edgeThere[0]) / 2,
        (there[1] + edgeThere[1]) / 2,
      ],
      // From the leaving square's frame to the arriving one's.
      shift = [toEdge[0] - fromEdge[0], toEdge[1] - fromEdge[1]],
      // Where a square that draws no half (a city, whose streets reach its edge) meets the edge: on the bank, where a
      //  river runs through to the other square, as its streets do (`sprawl`); otherwise halfway.
      reach = (
        ax: number,
        ay: number,
        offset: readonly [number, number],
        halfway: [number, number]
      ): [number, number] => {
        const end = bankEnd(this.#bankPlace(ax, ay), offset)?.point;

        return end === undefined ? halfway : [end[0], end[1]];
      },
      // From the middle of one, where a half may not start (where a square's routes meet beside a mountain's peak,
      //  `SquareOverlay#junction`), to the middle of the other, as a unit stands at each.
      path = [
        ...[here, ...(leaving ?? [here, reach(x, y, out, fromEdge)])].map(
          ([u, v]): [number, number] => [u + shift[0]!, v + shift[1]!]
        ),
        ...(coming ?? [there, reach(nx, ny, back, toEdge)])
          .slice(0, -1)
          .reverse(),
        there,
      ].filter(
        ([u, v], at, all) =>
          at === 0 || u !== all[at - 1]![0] || v !== all[at - 1]![1]
      );

    return path.map(([u, v]) => [u - there[0], v - there[1]]);
  }

  /** What's laid on the land of chunk `i` across and `j` down: its squares' roads, fields and the rest, or nothing. */
  overlayOf(i: number, j: number): OverlayMesh | null {
    const { stepsU, stepsV, spacingU, spacingV } = this.#grid,
      // The land's heights at its points, each read once for the chunk.
      heights = new Map<number, number>(),
      laid = (this.#chunksOfSquares().get(`${i},${j}`) ?? []).flatMap(
        ([x, y]) => this.#square(x, y, heights) ?? []
      );

    return laid.length === 0
      ? null
      : overlayMesh(i * stepsU * spacingU, j * stepsV * spacingV, laid);
  }

  // What's laid on the square at (`x`, `y`), and where, or nothing; kept as what was last laid there.
  #square(
    x: number,
    y: number,
    heights: Map<number, number>
  ): { overlay: SquareOverlay; place: OverlayPlace } | null {
    const laid = this.#overlayAt(x, y),
      // Whether each of the land's points is on a square never seen, where the water's asked (`waterHeightAt`): read
      //  once for as long as its heights are, a chunk's making.
      unseen = this.#unseenWith.get(heights) ?? new Map<number, boolean>();

    this.#unseenWith.set(heights, unseen);

    this.#laid.set(`${x},${y}`, JSON.stringify(laid));

    if (laid === null) {
      return null;
    }

    // The roads past its corners beside a river, as they're drawn: kept clear of too.
    const pastRoutes =
        laid.pathLinks === undefined
          ? []
          : this.#pastRoutes(x, y, laid.pathLinks),
      overlay: SquareOverlay =
        pastRoutes.length === 0 ? laid : { ...laid, pastRoutes };

    // Where it is, as its marker is, even where that's at the world's edge (an odd row's last square, the last row of
    //  a world that wraps over the poles): the chunk's drawn at every copy of the world, so its overlay lies where it
    //  is in each, a chunk's corner or not. Its neighbours as the nearest copy of each.
    const [u, v] = this.layout.centre(x, y);
    const topology = this.#world.topology();

    return {
      overlay,
      place: {
        centre: [u, v],
        toward: ([dx, dy]) => this.layout.centre(x + dx, y + dy),
        home: ([dx, dy]) => {
          const direction = topology.directions().find((way) => {
              const [ox, oy] = topology.offset(way, x, y);

              return ox === dx && oy === dy;
            }),
            at =
              direction === undefined
                ? null
                : topology.neighbour(x, y, direction);

          return at === null
            ? this.layout.centre(x + dx, y + dy)
            : this.layout.centre(at[0], at[1]);
        },
        radius: this.#radius,
        inner: this.#inner,
        heightAt: (pu, pv) => this.surfaceAt(pu, pv, heights),
        waterHeightAt: (pu, pv) => this.waterHeightAt(pu, pv, heights, unseen),
        poolsAt: (pu, pv) => this.#relief.poolsAt(pu, pv),
        seed: squareSeed(x, y),
        latitude: Math.min(1, Math.abs((2 * v) / this.extentV() - 1)),
        latitudeAt: (pv) =>
          Math.min(1, Math.abs((2 * pv) / this.extentV() - 1)),
        outline: this.layout.outline(x, y),
        owns: (pu, pv) => {
          const [tx, ty] = this.layout.tileAt(pu, pv);

          return tx === x && ty === y;
        },
        plantModel: (kind) =>
          plantModelOf(this.#plantModels, overlay.terrain, kind),
        plantReach: (kind) =>
          plantReachFor(
            this.#plantModels,
            this.#plantReaches,
            overlay.terrain,
            kind
          ),
        specialModel: (terrain, feature) =>
          this.#specialModels.get(`${terrain}:${feature}`) ??
          this.#specialModels.get(feature) ??
          null,
        wonderModel: (wonder) => this.#wonderModels.get(wonder) ?? null,
        pondModel: (kind) => this.#pondModels.get(kind) ?? null,
        improvementModel: (improvement) =>
          this.#improvementModels.get(improvement) ?? null,
        naturalWonderModel: (naturalWonder) =>
          this.#naturalWonderModels.get(naturalWonder) ?? null,
        around: topology
          .directions()
          .filter((direction) => topology.neighbour(x, y, direction) !== null)
          .map((direction) => topology.offset(direction, x, y)),
        period: this.layout.period(),
        rivers: this.#relief.coursesAt(x, y),
        spacing: [this.#grid.spacingU, this.#grid.spacingV],
      },
    };
  }

  /** The chunk whose overlay has the square at (`x`, `y`), by `i,j`: the one its middle is in. */
  overlayKeyOf(x: number, y: number): string {
    return this.#chunkOf(x, y);
  }

  // The chunk the square at (`x`, `y`) has its middle in, by `i,j`: one whose middle is on the world's edge (an odd
  //  row's last square, the last row of a world that wraps over the poles) in the chunk beside it, not the first.
  #chunkOf(x: number, y: number): string {
    const { chunksU, chunksV, stepsU, stepsV, spacingU, spacingV } = this.#grid,
      [u, v] = this.layout.centre(x, y),
      i = Math.floor(u / (stepsU * spacingU)),
      j = Math.floor(v / (stepsV * spacingV));

    return `${Math.min(chunksU - 1, Math.max(0, i))},${Math.min(
      chunksV - 1,
      Math.max(0, j)
    )}`;
  }

  // Each chunk's squares, by the chunk their middles are in: worked out once, as squares don't move.
  #chunksOfSquares(): Map<string, [number, number][]> {
    if (this.#squaresByChunk === null) {
      const byChunk = new Map<string, [number, number][]>();

      for (let y = 0; y < this.#world.height(); y++) {
        for (let x = 0; x < this.#world.width(); x++) {
          const key = this.#chunkOf(x, y);

          byChunk.set(key, [...(byChunk.get(key) ?? []), [x, y]]);
        }
      }

      this.#squaresByChunk = byChunk;
    }

    return this.#squaresByChunk;
  }

  /**
   * The squares two out from (`x`, `y`), each once, by where it is and its offset. On a grid with diagonals, only
   *  those two steps away by more than one way, as the city's radius is on Civ1's square grid, which leaves out its
   *  corners, two steps away by one; on a hex grid, the whole ring, as a city's radius there is.
   */
  #twoOut(
    x: number,
    y: number
  ): { at: [number, number]; offset: [number, number] }[] {
    const topology = this.#world.topology(),
      near = new Set([`${x},${y}`]),
      found = new Map<
        string,
        { at: [number, number]; offset: [number, number]; ways: number }
      >(),
      steps = topology.directions().flatMap((direction) => {
        const at = topology.neighbour(x, y, direction);

        if (at === null) {
          return [];
        }

        near.add(at.join());

        return [{ at, offset: topology.offset(direction, x, y) }];
      });

    steps.forEach(({ at: [nx, ny], offset: [ox, oy] }) =>
      topology.directions().forEach((direction) => {
        const at = topology.neighbour(nx, ny, direction);

        if (at === null || near.has(at.join())) {
          return;
        }

        const [dx, dy] = topology.offset(direction, nx, ny),
          key = at.join(),
          was = found.get(key);

        found.set(key, {
          at,
          offset: [ox + dx, oy + dy],
          ways: (was?.ways ?? 0) + 1,
        });
      })
    );

    const diagonals = topology.directions().length === 8;

    return [...found.values()]
      .filter(({ ways }) => !diagonals || ways > 1)
      .map(({ at, offset }) => ({ at, offset }));
  }

  // The squares with a road two out from those of `squares` with a city on them, as shown, or whose houses have lined
  //  them before (`SuburbPlan#far`): as it grows or goes, they're laid again too.
  #outFromCities(
    squares: readonly (readonly [number, number])[]
  ): [number, number][] {
    return squares.flatMap(([x, y]) =>
      this.#shownAt(x, y).city || this.#farFrom.has(`${x},${y}`)
        ? this.#twoOut(x, y)
            .map(({ at }) => at)
            .filter(([ax, ay]) => has(this.#shownAt(ax, ay), 'Road'))
        : []
    );
  }

  // The cities two out from (`x`, `y`) that may line its roads with their houses, as they're shown: of
  //  `FAR_SUBURBS_FROM` or more.
  #furtherCities(x: number, y: number): OverlayNeighbour[] {
    return this.#twoOut(x, y).flatMap(({ at, offset }) => {
      const tile = this.#shownAt(at[0], at[1]);

      if ((tile.city?.growth?.size ?? 0) < FAR_SUBURBS_FROM) {
        return [];
      }

      this.#farFrom.add(at.join());

      return [{ offset, tile } as OverlayNeighbour];
    });
  }

  // The cities with docks whose piers may have moved with a change on `squares`: those laid after a city with docks
  //  beside one of them, which keep clear of its pier, and so on after those (#1468). Each is laid again with the
  //  squares beside it, which keep clear of its pier in turn.
  #piersAfter(squares: [number, number][]): [number, number][] {
    const topology = this.#world.topology(),
      found = new Map<string, [number, number]>(),
      next = [...squares];

    for (let square = next.pop(); square !== undefined; square = next.pop()) {
      const [x, y] = square;

      topology.directions().forEach((direction) => {
        const at = topology.neighbour(x, y, direction),
          city = at === null ? null : this.#shownAt(at[0], at[1]).city;

        if (
          at !== null &&
          city &&
          has(city, 'Harbour') &&
          Land.#before(x, y, at[0], at[1]) &&
          !found.has(at.join())
        ) {
          found.set(at.join(), at);
          next.push(at);
        }
      });
    }

    return [...found.values()];
  }

  // `squares`, and the squares beside each.
  #besides(squares: [number, number][]): [number, number][] {
    const topology = this.#world.topology(),
      found = new Map<string, [number, number]>();

    squares.forEach(([x, y]) =>
      [
        [x, y] as [number, number],
        ...topology
          .directions()
          .map((direction) => topology.neighbour(x, y, direction))
          .filter((at): at is [number, number] => at !== null),
      ].forEach((square) => found.set(square.join(), square))
    );

    return [...found.values()];
  }

  // The chunks, nearest to (`u`, `v`) first, measuring round the world's period.
  #nearestFirst(keys: string[], u: number, v: number): string[] {
    const { stepsU, stepsV, spacingU, spacingV } = this.#grid,
      chunkU = stepsU * spacingU,
      chunkV = stepsV * spacingV,
      { u: periodU, v: periodV } = this.layout.period(),
      round = (delta: number, period: number | null): number =>
        period === null
          ? Math.abs(delta)
          : Math.abs(delta - period * Math.round(delta / period)),
      distance = (key: string): number => {
        const [i, j] = key.split(',').map(Number) as [number, number];

        return Math.hypot(
          round((i + 0.5) * chunkU - u, periodU),
          round((j + 0.5) * chunkV - v, periodV)
        );
      };

    return [...keys].sort((a, b) => distance(a) - distance(b));
  }
}

export default Land;
