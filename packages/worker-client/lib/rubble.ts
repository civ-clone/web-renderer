import City from '@civ-clone/core-city/City';
import CityRegistry from '@civ-clone/core-city/CityRegistry';
import Player from '@civ-clone/core-player/Player';
import Tile from '@civ-clone/core-world/Tile';

// The rubble a destroyed city leaves on its square, for the 3D map to draw as it breaks down. The engine keeps a
//  destroyed city, but not the turn it went, so that's kept here, by its square, and written into a save beside the
//  game (`Game#saveReceived`). A save made before there was rubble has none.

/** The fewest turns a city's rubble lasts. */
export const RUBBLE_TURNS_LEAST = 10;

/** The most turns a city's rubble lasts: each city's its own, between the two, so they don't all go at once. */
export const RUBBLE_TURNS_MOST = 20;

/** What's kept of a city destroyed: which it was, and the turn it went. */
export type RubbleRecord = { city: string; turn: number };

/** The rubble on a square, as the map's sent it: who built the city, and how far it's broken down, from 0 to 1. */
export type RubbleOn = { player: Player | null; broken: number };

const keyOf = (x: number, y: number): string => `${x},${y}`;

// How many turns the rubble of the city `id` lasts: from its id, so the same each time it's asked, in a save too.
export const rubbleLasts = (id: string): number => {
  let hash = 0;

  for (let at = 0; at < id.length; at++) {
    hash = (Math.imul(hash, 31) + id.charCodeAt(at)) >>> 0;
  }

  return (
    RUBBLE_TURNS_LEAST + (hash % (RUBBLE_TURNS_MOST - RUBBLE_TURNS_LEAST + 1))
  );
};

const isRecord = (value: unknown): value is RubbleRecord =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as RubbleRecord).city === 'string' &&
  Number.isInteger((value as RubbleRecord).turn);

export class Rubble {
  #by = new Map<string, RubbleRecord>();

  /** The city `city` destroyed on `turn`: its square's rubble, in place of any before it. */
  record(city: City, turn: number): void {
    const tile = city.tile();

    this.#by.set(keyOf(tile.x(), tile.y()), { city: city.id(), turn });
  }

  /** None, for a new game. */
  clear(): void {
    this.#by.clear();
  }

  /** As a save keeps it, by square: only what's still there on `turn`, if given. */
  toJSON(turn?: number): Record<string, RubbleRecord> {
    if (turn !== undefined) {
      this.#prune(turn);
    }

    return Object.fromEntries(this.#by);
  }

  // What's broken down altogether by `turn`, and sent as gone, forgotten.
  #prune(turn: number): void {
    this.#by.forEach((record, key) => {
      if (turn - record.turn > rubbleLasts(record.city)) {
        this.#by.delete(key);
      }
    });
  }

  /** As a save kept it: anything that isn't a record is left out, and a save with none has none. */
  restore(saved: unknown): void {
    this.#by.clear();

    if (typeof saved !== 'object' || saved === null) {
      return;
    }

    Object.entries(saved).forEach(([key, record]) => {
      if (/^\d+,\d+$/.test(key) && isRecord(record)) {
        this.#by.set(key, { city: record.city, turn: record.turn });
      }
    });
  }

  /**
   * The rubble on `tile` on `turn`, of a city of `cities` destroyed there: none where there's none, where a city stands
   *  now, or where it's broken down altogether.
   */
  on(
    tile: Tile,
    turn: number,
    cities: Pick<CityRegistry, 'entries' | 'getByTile'>
  ): RubbleOn | null {
    const record = this.#by.get(keyOf(tile.x(), tile.y()));

    if (record === undefined) {
      return null;
    }

    const broken = (turn - record.turn) / rubbleLasts(record.city);

    // None where it's gone, or a city's been founded on it since: still sent again each turn till it would have gone,
    //  so every player who saw it is told it's gone, whoever's map sent the square when the city was founded.
    if (broken >= 1 || broken < 0 || cities.getByTile(tile) !== null) {
      return null;
    }

    const city = cities.entries().find((each) => each.id() === record.city);

    return {
      player: city?.originalPlayer() ?? null,
      broken,
    };
  }

  /**
   * The squares whose rubble changes on `turn`, as it breaks down a little more each turn, or goes: to be sent again.
   */
  changing(turn: number): [number, number][] {
    this.#prune(turn);

    return [...this.#by.entries()]
      .filter(
        ([, record]) =>
          turn > record.turn && turn - record.turn <= rubbleLasts(record.city)
      )
      .map(([key]) => key.split(',').map(Number) as [number, number]);
  }
}

export const instance = new Rubble();

export default Rubble;
