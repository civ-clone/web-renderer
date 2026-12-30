import { createHash, timingSafeEqual } from 'crypto';
import type { IncomingMessage } from 'http';

/**
 * Whether whoever sent `request` may make a game on this server (#165). This is the whole of what the server knows about
 * who somebody is: another way to say so (accounts, say) is another of these, given to `serve` in place of the key's.
 */
export type MayMake = (request: IncomingMessage) => boolean | Promise<boolean>;

const same = (one: string, other: string): boolean => {
  const hash = (text: string): Buffer =>
    createHash('sha256').update(text).digest();

  return timingSafeEqual(hash(one), hash(other));
};

/**
 * Whoever has the server's one key, sent with each request. Without a key set, nobody: a server open to anybody is
 * something to choose, and isn't offered.
 */
export const withKey =
  (key: string): MayMake =>
  ({ headers }) => {
    const [, sent = ''] =
      (headers.authorization ?? '').match(/^Bearer (.+)$/) ?? [];

    return key !== '' && same(sent, key);
  };

// How many addresses are remembered at once, the oldest going first.
const MOST_KEPT = 10000;

/**
 * How many times each address may be wrong within `within` ms. A try is counted as it begins, so that many sent at
 * once are all counted, and `right` takes it back.
 */
export class Tries {
  #most: number;
  #within: number;
  #by: Map<string, { count: number; since: number }> = new Map();

  constructor(most: number, within: number) {
    this.#most = most;
    this.#within = within;
  }

  /** Counts a try from `address`: false where it has had all it may for now. */
  begin(address: string, now: number = Date.now()): boolean {
    const known = this.#by.get(address),
      tries =
        known !== undefined && now - known.since < this.#within
          ? known
          : { count: 0, since: now };

    if (tries.count >= this.#most) {
      return false;
    }

    tries.count++;
    this.#by.delete(address);
    this.#by.set(address, tries);

    if (this.#by.size > MOST_KEPT) {
      this.#by.delete(this.#by.keys().next().value!);
    }

    return true;
  }

  right(address: string): void {
    const tries = this.#by.get(address);

    if (tries !== undefined && --tries.count <= 0) {
      this.#by.delete(address);
    }
  }
}

export default withKey;
