import { Tile } from '@civ-clone/ui-protocol/types';

/**
 * The tiles a map has still to draw (#2185), for any map to keep: each waits until the world has it, as a tile is drawn
 *  from the world and would be drawn as it was before then, which can be a frame or more while waiting for the turn. A
 *  tile sent several times before it's drawn is drawn once, as it was last sent.
 */
export class TileQueue {
  // By where each is.
  #incoming = new Map<string, Tile>();
  #released = new Map<string, Tile>();

  /** Adds a tile a patch has changed, and gives back its key, `x,y`. */
  queue(tile: Tile): string {
    const key = `${tile.x},${tile.y}`;

    this.#incoming.set(key, tile);

    return key;
  }

  /** How many tiles wait for the world to have them. */
  incoming(): number {
    return this.#incoming.size;
  }

  /** How many tiles the world has that wait to be drawn. */
  pending(): number {
    return this.#released.size;
  }

  /** The world has the tiles queued, so they can be drawn: the keys of those released now. */
  release(): string[] {
    const keys = [...this.#incoming.keys()];

    this.#incoming.forEach((tile, key) => this.#released.set(key, tile));
    this.#incoming.clear();

    return keys;
  }

  /** The tiles released and not yet drawn, taken: whoever takes them draws them. */
  take(): Tile[] {
    const tiles = [...this.#released.values()];

    this.#released.clear();

    return tiles;
  }
}

export default TileQueue;
