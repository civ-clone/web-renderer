import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { gunzip, gzip } from 'zlib';
import { createHash } from 'crypto';
import { join } from 'path';
import { promisify } from 'util';
import { readFile } from 'fs/promises';

/** What a game is started with. */
export type Setup = {
  /** How many people it is for, and how many computer players there are beside them. */
  people: number;
  computers: number;
  /** How many city states there are beside those: none in a room made before they could be asked for. */
  cityStates?: number;
  /** The rules it is played with, and the add-ons on top of them: civ.one's usual ones where they aren't said. */
  set?: string;
  addOns?: string[];
  /** The engine's own options. */
  options: { [name: string]: boolean | number | string | null };
};

export type RoomRecord = {
  format: 1;
  setup: Setup;
  /** Who has joined, in order, each as the server knows them. */
  members: string[];
  /** Which player in the game is each one's, once it has started. */
  players: { [member: string]: string };
  /** When it was made, and when anybody last did anything in it. */
  made: number;
  touched: number;
  broken?: true;
};

/** What a room's or a player's key is kept and written down as: the key itself is its holder's alone. */
export const nameOf = (...keys: string[]): string =>
  createHash('sha256').update(keys.join('\n')).digest('hex').slice(0, 32);

const pack = promisify(gzip),
  unpack = promisify(gunzip),
  // The latest first.
  SAVES = ['save.gz', 'before.gz'];

/**
 * Rooms on disk: for each a record and its latest save, with the one before it. Each is written beside the last and
 * then put in its place, so that a server that stops half-way leaves the last whole one.
 */
export class Store {
  #directory: string;

  constructor(directory: string) {
    this.#directory = directory;

    mkdirSync(directory, { recursive: true, mode: 0o700 });
  }

  #at(name: string, what: string): string {
    return join(this.#directory, `${name}.${what}`);
  }

  names(): string[] {
    return readdirSync(this.#directory)
      .filter((file) => /^[0-9a-f]{32}\.json$/.test(file))
      .map((file) => file.slice(0, 32));
  }

  read(name: string): RoomRecord | null {
    try {
      const record = JSON.parse(readFileSync(this.#at(name, 'json'), 'utf8'));

      return record?.format === 1 ? record : null;
    } catch {
      return null;
    }
  }

  write(name: string, record: RoomRecord): void {
    const at = this.#at(name, 'json');

    writeFileSync(`${at}.new`, JSON.stringify(record), { mode: 0o600 });
    renameSync(`${at}.new`, at);
  }

  /**
   * Keeps `data` as the room's save, and the last one as the one before: unless the last didn't load, when the one
   * before is the only one known to, and stays (`keepBefore`).
   */
  async save(
    name: string,
    data: string,
    keepBefore: boolean = false
  ): Promise<void> {
    const at = this.#at(name, 'save.gz'),
      packed = await pack(data);

    writeFileSync(`${at}.new`, packed, { mode: 0o600 });

    // One that didn't load is put aside: it may not have been its own fault, and it is the later of the two.
    if (existsSync(at)) {
      renameSync(at, this.#at(name, keepBefore ? 'failed.gz' : 'before.gz'));
    }

    renameSync(`${at}.new`, at);
  }

  /** Whether the room has a save, the latest or from `from` on (1: the one before), whether or not it can be read. */
  saved(name: string, from: number = 0): boolean {
    return SAVES.slice(from).some((what) => existsSync(this.#at(name, what)));
  }

  /**
   * The first of the room's saves from `from` on that can be read, and which it is. One at a time, and not all at once
   * with every other game waiting: late in a game each is 15 to 30 MB.
   */
  async load(
    name: string,
    from: number = 0
  ): Promise<{ data: string; from: number } | null> {
    for (let index = from; index < SAVES.length; index++) {
      try {
        const packed = await readFile(this.#at(name, SAVES[index]!));

        return { data: (await unpack(packed)).toString(), from: index };
      } catch (error) {
        const { code = '' } = error as { code?: string };

        // Not there, or not whole. Anything else, such as too many files open, says nothing of the save.
        if (code !== 'ENOENT' && !code.startsWith('Z_')) {
          throw error;
        }
      }
    }

    return null;
  }

  /** Everything of the room's, with what a write that was stopped half-way left. */
  forget(name: string): void {
    [
      'json',
      'json.new',
      'save.gz',
      'save.gz.new',
      'before.gz',
      'failed.gz',
    ].forEach((what) => rmSync(this.#at(name, what), { force: true }));
  }

  /** Clears away what writes that were stopped half-way left: only before anything is being written. */
  tidy(): void {
    readdirSync(this.#directory)
      .filter((file) => /^[0-9a-f]{32}\.(json|save\.gz)\.new$/.test(file))
      .forEach((file) => rmSync(join(this.#directory, file), { force: true }));
  }
}

export default Store;
