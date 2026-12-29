import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { gunzipSync, gzip } from 'zlib';
import { createHash } from 'crypto';
import { join } from 'path';
import { promisify } from 'util';

/** What a game is started with. */
export type Setup = {
  /** How many people it is for, and how many computer players there are beside them. */
  people: number;
  computers: number;
  /** The rules it is played with, and the add-ons on top of them: civ.one's usual ones where they aren't said. */
  set?: string;
  addOns?: string[];
  /** The engine's own options. */
  options: { [name: string]: string | number };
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

const pack = promisify(gzip);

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

  /** Keeps `data` as the room's save, and the last one as the one before. */
  async save(name: string, data: string): Promise<void> {
    const at = this.#at(name, 'save.gz'),
      packed = await pack(data);

    writeFileSync(`${at}.new`, packed, { mode: 0o600 });

    if (existsSync(at)) {
      renameSync(at, this.#at(name, 'before.gz'));
    }

    renameSync(`${at}.new`, at);
  }

  /** Whether the room has ever been saved, whether or not what was can be read. */
  saved(name: string): boolean {
    return ['save.gz', 'before.gz'].some((what) =>
      existsSync(this.#at(name, what))
    );
  }

  /** The room's saves, the latest first: a file that can't be read is left out. */
  saves(name: string): string[] {
    return ['save.gz', 'before.gz'].flatMap((what): string[] => {
      try {
        return [gunzipSync(readFileSync(this.#at(name, what))).toString()];
      } catch {
        return [];
      }
    });
  }

  /** Everything of the room's, with what a write that was stopped half-way left. */
  forget(name: string): void {
    ['json', 'json.new', 'save.gz', 'save.gz.new', 'before.gz'].forEach(
      (what) => rmSync(this.#at(name, what), { force: true })
    );
  }

  /** Clears away what writes that were stopped half-way left: only before anything is being written. */
  tidy(): void {
    readdirSync(this.#directory)
      .filter((file) => /^[0-9a-f]{32}\.(json|save\.gz)\.new$/.test(file))
      .forEach((file) => rmSync(join(this.#directory, file), { force: true }));
  }
}

export default Store;
