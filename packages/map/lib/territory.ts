import { City, Coordinate, Player } from '@civ-clone/ui-protocol/types';
import type { Direction, Topology } from '@civ-clone/ui-client/lib/topologyFor';

// Who holds each square, for the borders the 2D and 3D maps draw where one player's land meets another's or no one's.
//  The map draws what it's given: a square is its player's who it says holds it (`Tile.holder`), which shows a rival's
//  borders before their city is found, or, where it doesn't say, whose city lists it (`City.territory`, #1975), and
//  nothing else decides it. A game without territory has no owners, so nothing is drawn.
//
// Read from the cities on the squares the map is told have changed, as the layers redraw them: a city's square is sent
//  whenever the city is (`GameState`), captured, destroyed, or a rival's seen again, so what it claimed before and what
//  it claims now are both known here.

/** What the owners are read from: the map's world (`World`). */
export type TerritoryWorld = {
  get(
    x: number,
    y: number
  ): {
    city: Pick<City, 'player' | 'territory'> | null;
    holder?: Player | null;
  };
  height(): number;
  tiles(): readonly Coordinate[];
  // `wrapsX` and `wrapsY` where the world can say: one that does not goes round both ways, as every world did.
  topology(): Pick<Topology, 'directions' | 'edgeDirections' | 'neighbour'> &
    Partial<Pick<Topology, 'wrapsX' | 'wrapsY'>>;
  width(): number;
};

// What one city claims: its player, and the squares, by key, each once.
type Claim = { player: Player; squares: string[]; signature: string };

/** A point, across and down. */
export type Point = readonly [number, number];

/**
 * How solid the tint over each square a player holds is, in their colour, on both maps: a fifth, so the land shows
 *  through it.
 */
export const TERRITORY_FILL_OPACITY = 0.2;

/**
 * How far in from a border's line its colour fades to the tint (`TERRITORY_FILL_OPACITY`), on both maps, as many times
 *  the line's width: from as solid as the line where they meet, evenly to the tint.
 */
export const TERRITORY_FADE = 1.5;

/** How round a border's corners are, on both maps: the curve's radius, as many times the line's width. */
export const CORNER_RADIUS = 2;

/** How many straight steps a border's rounded corner is drawn in, on both maps. */
export const CORNER_STEPS = 6;

/**
 * How solid a square's colour is `across` its border's fade (`TERRITORY_FADE`), from 0 where it meets the line to 1
 *  where it's the tint: from wholly to `TERRITORY_FILL_OPACITY`, evenly.
 */
export const fadeAt = (across: number): number =>
  1 - (1 - TERRITORY_FILL_OPACITY) * Math.max(0, Math.min(1, across));

/**
 * Which corner of the polygon `corners` points the way from `centre` to `toward`: the one most nearly that way. How a
 *  grid's direction to a square that meets this one only at a corner is matched to that corner.
 */
export const cornerFacing = (
  corners: readonly Point[],
  [cx, cy]: Point,
  [tx, ty]: Point
): number => {
  const toward = Math.hypot(tx - cx, ty - cy) || 1;
  let best = 0,
    bestCosine = -Infinity;

  corners.forEach(([x, y], at) => {
    const cosine =
      ((x - cx) * (tx - cx) + (y - cy) * (ty - cy)) /
      ((Math.hypot(x - cx, y - cy) || 1) * toward);

    if (cosine > bestCosine + 1e-9) {
      best = at;
      bestCosine = cosine;
    }
  });

  return best;
};

/**
 * `colour` (`#rgb` or `#rrggbb`, as a civilization's colours are) as solid as `opacity` says, for a canvas: grey, so
 *  something's seen, for a colour written any other way.
 */
export const withOpacity = (colour: string, opacity: number): string => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(colour.trim())?.[1],
    full =
      hex === undefined
        ? '808080'
        : hex.length === 3
        ? [...hex].map((digit) => digit + digit).join('')
        : hex,
    [r, g, b] = [0, 2, 4].map((at) => parseInt(full.slice(at, at + 2), 16));

  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
};

/**
 * Which side of the polygon `corners` (from corner `i` to the next) faces the way from `centre` to `toward`: the one
 *  whose middle is most nearly that way. How a grid's direction to a neighbour is matched to the side of a square's
 *  outline it shares with it, whatever the grid, as each map lays its squares out.
 */
export const sideFacing = (
  corners: readonly Point[],
  [cx, cy]: Point,
  [tx, ty]: Point
): number => {
  const toward = Math.hypot(tx - cx, ty - cy) || 1;
  let best = 0,
    bestCosine = -Infinity;

  corners.forEach(([ax, ay], at) => {
    const [bx, by] = corners[(at + 1) % corners.length]!,
      mx = (ax + bx) / 2 - cx,
      my = (ay + by) / 2 - cy,
      cosine =
        (mx * (tx - cx) + my * (ty - cy)) /
        ((Math.hypot(mx, my) || 1) * toward);

    if (cosine > bestCosine + 1e-9) {
      best = at;
      bestCosine = cosine;
    }
  });

  return best;
};

export class Territories {
  // By the square of the city claiming them.
  #claims = new Map<string, Claim>();
  // By square: the squares of the cities claiming it, in order, the first of them its holder's. More than one only
  //  where a rival's city, as last seen, claims what another city does now: which is the holder is the game's to put
  //  right, and here only the same whatever order the claims came in, so a square redrawn is drawn as the whole map
  //  would be.
  #claimants = new Map<string, string[]>();
  // By square: the player the square itself says holds it, or `null` for no one, where it says.
  #holders = new Map<string, Player | null>();
  // How many of those squares someone holds.
  #held = 0;
  #seeded = false;
  #world: TerritoryWorld;

  // Whether the world goes round each way: asked of its topology once, as every key needs both.
  #wrapsX: boolean;
  #wrapsY: boolean;

  constructor(world: TerritoryWorld) {
    const topology = world.topology();

    this.#world = world;
    this.#wrapsX = topology.wrapsX?.() ?? true;
    this.#wrapsY = topology.wrapsY?.() ?? true;
  }

  /** Whether any square has an owner. */
  any(): boolean {
    return this.#claimants.size > 0 || this.#held > 0;
  }

  /** Every square someone holds. */
  owned(): Coordinate[] {
    return [...new Set([...this.#claimants.keys(), ...this.#holders.keys()])]
      .filter((key) => this.#ownerAt(key) !== null)
      .map((key) => {
        const [x, y] = key.split(',').map(Number) as [number, number];

        return { x, y };
      });
  }

  /** The player holding the square at `x`, `y`, or none. */
  ownerOf(x: number, y: number): Player | null {
    return this.#ownerAt(this.#key(x, y));
  }

  /** The square of the city holding the square at `x`, `y`, or none, or none known: its player's (`ownerOf`). */
  holderOf(x: number, y: number): Coordinate | null {
    const key = this.#key(x, y),
      owner = this.#ownerAt(key),
      claimant = this.#claimants
        .get(key)
        ?.find((city) => this.#claims.get(city)!.player.id === owner?.id);

    if (claimant === undefined) {
      return null;
    }

    const [cityX, cityY] = claimant.split(',').map(Number) as [number, number];

    return { x: cityX, y: cityY };
  }

  // The player holding the square by its key, or none.
  #ownerAt(key: string): Player | null {
    const holder = this.#holders.get(key);

    if (holder !== undefined) {
      return holder;
    }

    const claimants = this.#claimants.get(key);

    return claimants === undefined
      ? null
      : this.#claims.get(claimants[0]!)!.player;
  }

  /**
   * The ways from the square at `x`, `y` across an edge to a square another player holds, or no one does (off the edge
   *  of a world that doesn't wrap too), in the topology's order: where its border runs. None for a square no one holds.
   */
  borders(x: number, y: number): Direction[] {
    const owner = this.ownerOf(x, y);

    if (owner === null) {
      return [];
    }

    const topology = this.#world.topology();

    return topology.edgeDirections().filter((direction) => {
      const neighbour = topology.neighbour(x, y, direction);

      return (
        neighbour === null ||
        this.ownerOf(neighbour[0], neighbour[1])?.id !== owner.id
      );
    });
  }

  /**
   * The ways from the square at `x`, `y` to the squares that meet it only at a corner (none on the hexagonal grid) that
   *  another player holds, or no one does: where, if the squares either side of that corner are its holder's too, its
   *  border turns an inward corner. None for a square no one holds.
   */
  corners(x: number, y: number): Direction[] {
    const owner = this.ownerOf(x, y);

    if (owner === null) {
      return [];
    }

    const topology = this.#world.topology(),
      edges = topology.edgeDirections();

    return topology.directions().filter((direction) => {
      if (edges.includes(direction)) {
        return false;
      }

      const neighbour = topology.neighbour(x, y, direction);

      return (
        neighbour === null ||
        this.ownerOf(neighbour[0], neighbour[1])?.id !== owner.id
      );
    });
  }

  /**
   * Reads `squares` again, and the cities on them: the squares whose owner changed, among them and what each changed
   *  city claimed before and claims now. The first time, every square in the world is read.
   */
  update(squares: readonly Coordinate[]): Coordinate[] {
    if (!this.#seeded) {
      this.#seeded = true;
      squares = [...this.#world.tiles(), ...squares];
    }

    // Who held each square a changed city claims, before any of the changes: by player, or none.
    const before = new Map<string, string | null>(),
      noting = (squares: readonly string[]): void =>
        squares.forEach((square) => {
          if (!before.has(square)) {
            before.set(square, this.#ownerAt(square)?.id ?? null);
          }
        });

    squares.forEach(({ x, y }) => {
      const key = this.#key(x, y),
        was = this.#claims.get(key),
        { city, holder } = this.#world.get(x, y),
        territory = city?.territory;

      if (holder !== this.#holders.get(key)) {
        noting([key]);
        this.#held += (holder ? 1 : 0) - (this.#holders.get(key) ? 1 : 0);

        if (holder === undefined) {
          this.#holders.delete(key);
        } else {
          this.#holders.set(key, holder);
        }
      }

      // Nothing claimed here, before or now: a game without territory goes no further.
      if (
        was === undefined &&
        (territory === undefined || territory.length === 0)
      ) {
        return;
      }

      const claim =
        city && territory && territory.length > 0
          ? this.#claim(city.player, territory)
          : null;

      if (was !== undefined && was.signature === claim?.signature) {
        return;
      }

      if (was !== undefined) {
        noting(was.squares);
        this.#unstake(key, was);
      }

      if (claim !== null) {
        noting(claim.squares);
        this.#stake(key, claim);
      }
    });

    return [...before]
      .filter(
        ([square, owner]) => (this.#ownerAt(square)?.id ?? null) !== owner
      )
      .map(([key]) => {
        const [x, y] = key.split(',').map(Number) as [number, number];

        return { x, y };
      });
  }

  /**
   * `squares` and those beside each, across an edge or meeting it at a corner, each once: those whose borders, and the
   *  inward corners they turn, a change of owner on them moves.
   */
  around(squares: readonly Coordinate[]): Coordinate[] {
    const topology = this.#world.topology(),
      found = new Map<string, Coordinate>(),
      add = (x: number, y: number): void => {
        const key = this.#key(x, y);

        if (!found.has(key)) {
          const [wx, wy] = key.split(',').map(Number) as [number, number];

          found.set(key, { x: wx, y: wy });
        }
      };

    squares.forEach(({ x, y }) => {
      add(x, y);
      topology.directions().forEach((direction) => {
        const neighbour = topology.neighbour(x, y, direction);

        if (neighbour !== null) {
          add(neighbour[0], neighbour[1]);
        }
      });
    });

    return [...found.values()];
  }

  #claim(player: Player, territory: readonly Coordinate[]): Claim {
    const squares = [...new Set(territory.map(({ x, y }) => this.#key(x, y)))];

    return {
      player,
      squares,
      signature: `${player.id}|${squares.join(' ')}`,
    };
  }

  #stake(city: string, claim: Claim): void {
    this.#claims.set(city, claim);
    claim.squares.forEach((square) => {
      const claimants = this.#claimants.get(square) ?? [];

      claimants.push(city);
      claimants.sort();
      this.#claimants.set(square, claimants);
    });
  }

  #unstake(city: string, claim: Claim): void {
    this.#claims.delete(city);
    claim.squares.forEach((square) => {
      const claimants = (this.#claimants.get(square) ?? []).filter(
        (claimant) => claimant !== city
      );

      if (claimants.length === 0) {
        this.#claimants.delete(square);

        return;
      }

      this.#claimants.set(square, claimants);
    });
  }

  // The tile's key, wrapped into the world on each axis that goes round. Past an edge of one that does not (#2354) the
  //  place keeps its own key, which is no tile's: it is never the tile on the far side.
  #key(x: number, y: number): string {
    const along = (at: number, count: number, wraps: boolean): number =>
      wraps ? ((at % count) + count) % count : at;

    return `${along(x, this.#world.width(), this.#wrapsX)},${along(
      y,
      this.#world.height(),
      this.#wrapsY
    )}`;
  }
}

export default Territories;

/**
 * The city holding the square at `x`, `y` in `world`, or none, or none known: the one whose territory takes it in, read
 *  afresh from every city in the world, for what asks now and then (a square's tooltip, #1992), not for drawing.
 */
export const squareHolder = <Holder extends Pick<City, 'player' | 'territory'>>(
  world: Omit<TerritoryWorld, 'get'> & {
    get(
      x: number,
      y: number
    ): {
      city: Holder | null;
      holder?: Player | null;
    };
  },
  x: number,
  y: number
): Holder | null => {
  const territories = new Territories(world);

  territories.update([]);

  const square = territories.holderOf(x, y);

  return square === null ? null : world.get(square.x, square.y).city;
};
