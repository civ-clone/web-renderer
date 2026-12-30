import Room, { RoomPipe, RoomTimes, gameProcess } from './Room';
import Store, { Setup, nameOf } from './Store';
import type { Asked } from './setup';
import { ChildProcess } from 'child_process';
import askGame, { NoAnswer } from './askGame';
import type { Refusal } from '@civ-clone/ui-network/lib/refusals';
import { randomBytes } from 'crypto';
import settleSetup from './settleSetup';

// How long a game has to say whether it can be what was asked for: less than a request may stand still.
const SETTLES_WITHIN = 25000;

export type RoomsOptions = RoomTimes & {
  heap: number;
  games: number;
  rooms: number;
  forgetAfter: number;
  /** What starts a game's process, for the suites to put another in its place. */
  start?: () => ChildProcess;
  /** What says how a game asked for is started, for the suites too. */
  settle?: (asked: Asked) => Promise<Setup>;
};

/** More rooms asked for than are kept. */
export class NoRoomLeft extends Error {}

/** Something that can be asked for again in a moment. */
export class NotNow extends Error {}

/**
 * Every room on this server (#165), and how many of them are being played: the one place that says whether another
 * process may be started, so that the machine is never given more games than it has the memory for.
 */
export class Rooms {
  #store: Store;
  #options: RoomsOptions;
  #rooms: Map<string, Room> = new Map();
  #tending: ReturnType<typeof setInterval>;
  #closed: boolean = false;
  #settling: boolean = false;

  constructor(store: Store, options: RoomsOptions) {
    this.#store = store;
    this.#options = options;

    store.tidy();
    store.names().forEach((name) => this.#open(name));
    this.#tending = setInterval(
      (): void => this.tend(),
      Math.min(10000, options.emptyFor / 2 || 10000)
    );
  }

  #start = (): ChildProcess =>
    (
      this.#options.start ??
      ((): ChildProcess => gameProcess(this.#options.heap))
    )();

  #open(name: string): Room | null {
    const record = this.#store.read(name);

    if (record === null) {
      return null;
    }

    const room = new Room(
      name,
      record,
      this.#store,
      this.#options,
      this.#start
    );

    this.#rooms.set(name, room);

    return room;
  }

  /**
   * How the game `asked` for will be started, or an error that says why there can't be one. A process answers it, beside
   * those of the games being played: only ever one, for the machine's memory.
   */
  async settle(asked: Asked): Promise<Setup> {
    if (this.#rooms.size >= this.#options.rooms) {
      throw new NoRoomLeft('There are as many games here as are kept.');
    }

    if (this.#settling || this.#closed) {
      throw new NotNow(
        'Another game is being made here. Try again in a moment.'
      );
    }

    this.#settling = true;

    try {
      return await (this.#options.settle?.(asked) ??
        askGame(
          this.#start,
          (transport) => settleSetup(asked, transport),
          SETTLES_WITHIN
        ));
    } catch (error) {
      throw error instanceof NoAnswer ? new NotNow(error.message) : error;
    } finally {
      this.#settling = false;
    }
  }

  /** Makes a room, and gives the key to it, which is kept nowhere here. */
  make(setup: Setup): string {
    if (this.#rooms.size >= this.#options.rooms) {
      throw new NoRoomLeft('There are as many games here as are kept.');
    }

    const key = randomBytes(24).toString('base64url'),
      name = nameOf(key),
      now = Date.now();

    this.#store.write(name, {
      format: 1,
      setup,
      members: [],
      players: {},
      made: now,
      touched: now,
    });
    this.#open(name);

    return key;
  }

  /**
   * Lets the holder of `key` into the room `room` opens, or says why not: `again` where a place is being made for it, and
   * their page should try again in a moment.
   */
  enter(
    room: string,
    key: string,
    connect: (member: string) => RoomPipe
  ): Refusal | 'again' | null {
    const found = this.#rooms.get(nameOf(room));

    if (found === undefined) {
      return 'no-room';
    }

    // Who they are to this room alone: the key they hold is never written down.
    const member = nameOf(room, key);

    if (found.broken) {
      return 'broken';
    }

    if (!found.admits(member)) {
      return 'full';
    }

    if (found.resting) {
      return 'again';
    }

    if (!found.live && !this.#roomForAnother()) {
      return this.#makeRoom() ? 'again' : 'busy';
    }

    found.enter(member, connect(member));

    return null;
  }

  // Whether another game's process may be started.
  #roomForAnother(): boolean {
    return (
      !this.#closed &&
      [...this.#rooms.values()].filter((room) => room.live).length <
        this.#options.games
    );
  }

  // Has a game nobody is in put away, where there is one, and one isn't being already.
  #makeRoom(): boolean {
    const rooms = [...this.#rooms.values()];

    if (rooms.some((room) => room.goingAway)) {
      return true;
    }

    const spare = rooms.find((room) => room.spare);

    void spare?.putAway();

    return spare !== undefined;
  }

  tend(now: number = Date.now()): void {
    this.#rooms.forEach((room, name): void => {
      room.tend(now);

      if (!room.live && now - room.touched > this.#options.forgetAfter) {
        this.#rooms.delete(name);

        // A file that can't be removed is no reason for every game to stop: it is tried again once the server restarts.
        try {
          this.#store.forget(name);
        } catch (error) {
          console.error(`${name}: could not be forgotten`, error);
        }
      }
    });
  }

  /** How things stand, for whoever runs the server: nothing of who anybody is. */
  status(): object {
    const rooms = [...this.#rooms.values()];

    return {
      rooms: rooms.length,
      playing: rooms.filter((room) => room.live).length,
      most: this.#options.games,
      here: rooms.reduce((all, { here }) => all + here, 0),
      broken: rooms.filter((room) => room.broken).length,
    };
  }

  /** Saves every game and ends its process. */
  async close(): Promise<void> {
    this.#closed = true;
    clearInterval(this.#tending);

    await Promise.all(
      [...this.#rooms.values()].map((room) => room.putAway(true))
    );
  }
}

export default Rooms;
