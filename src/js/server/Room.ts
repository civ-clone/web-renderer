import { ChildProcess, fork } from 'child_process';
import { HostedGuests, hostGames } from '@civ-clone/ui-network/hostGames';
import ChoosePluginSet from '@civ-clone/ui-protocol/Requests/ChoosePluginSet';
import Store, { RoomRecord } from './Store';
import { NetworkPipe } from '@civ-clone/ui-network/types';
import { REMOTE_SEATS } from '@civ-clone/ui-protocol/lib/remote';
import type { Refusal } from '@civ-clone/ui-network/lib/refusals';
import RemoteSeatTransport from '@civ-clone/ui-worker-client/RemoteSeatTransport';
import Transport from '@civ-clone/ui-client/Transport';
import { join } from 'path';
import { playerOf } from '@civ-clone/ui-network/lib/topologyOf';

/** A player's page, connected. `refuse` closes it, saying why. */
export type RoomPipe = NetworkPipe & { refuse(why: Refusal): void };

export type RoomTimes = {
  emptyFor: number;
  idleFor: number;
  stuckFor: number;
  /** How long after something is done the game is saved, in ms. */
  saveAfter?: number;
  /** How long somebody who leaves before the start keeps their place, in ms. */
  placeKept?: number;
  /** How long a game nobody has had a turn in goes on with nobody there, in ms. */
  choosingKept?: number;
};

// How long a game has to start or to be put back, and to give its save when asked for one, in ms.
const AWAY = '',
  STARTS_WITHIN = 120000,
  SAVES_WITHIN = 30000,
  SAVE_AFTER = 20000,
  // A game that stops this soon after it was started again is broken, and not only unlucky.
  STOPPED_TWICE_WITHIN = 5 * 60 * 1000,
  // How long somebody who leaves before the game has started keeps their place in it.
  PLACE_KEPT = 30000,
  // Sooner than the computer plays for somebody who has gone (`hostGames`): with nobody to stop at, it would play on.
  CHOOSING_KEPT = 5000,
  // How long until a process is tried for again, once one couldn't be made.
  NO_PROCESS_FOR = 3000,
  // How long the computer's turns are waited for as a game is put away: at leisure, or as the server stops.
  PLAYED_OUT_WITHIN = 20000,
  PLAYED_OUT_AT_THE_END = 60000,
  // How long until a game that couldn't be put away is tried again.
  TRIED_AGAIN_AFTER = 30000;

/** A game being played: its process, and the host's part of it, which is what a host's page does with its worker. */
type Live = {
  child: ChildProcess;
  transport: RemoteSeatTransport;
  hosted: HostedGuests;
  /** Hands a connection to the host's part. */
  join: (pipe: NetworkPipe) => void;
  timers: ReturnType<typeof setInterval>[];
  /** Whether the game is under way, new or put back. */
  started: boolean;
  /** Whether it is being put back from a save, which has a time it must be done in. */
  returning: boolean;
  /** Whose turn the game waits at, `AWAY` for somebody who isn't here, or null while the computer plays. */
  waitsFor: string | null;
  /** Who has been shown the game's ending. */
  over: Set<string>;
  /** Who isn't in the save it was put back from: their civilization had been destroyed. */
  out: Set<string>;
  /** When its turns last went on, and whether something in it has failed since. */
  progressed: number;
  failed: boolean;
  /** Whether anything has been done since it was last saved. */
  changed: boolean;
  stopping: boolean;
  /** Once its process has ended, and the room has seen to that. */
  gone: Promise<void>;
};

/**
 * One game on a server (#165) and everybody in it. It outlives the process it is played in: with nobody there the game
 * is saved and its process ended, and it is started again from the save when somebody opens the link.
 *
 * What a host's page does for its guests is done by the same code (`hostGames`): who is here, who has gone, how much
 * each may send. This adds what a page has somebody for: starting the game once everybody has joined, saying whose seat
 * is whose when it is put back, and saving it.
 */
export class Room {
  readonly name: string;
  #record: RoomRecord;
  #store: Store;
  #times: RoomTimes;
  #start: () => ChildProcess;
  #live: Live | null = null;
  #waking: Promise<Live | null> | null = null;
  #pipes: Map<string, RoomPipe> = new Map();
  #acted: number = Date.now();
  #emptySince: number = Date.now();
  #stopped: number = 0;
  #saving: Promise<boolean> = Promise.resolve(true);
  #saved: ((data: string | null) => void)[] = [];
  // Which of its saves is put back: the one before the last, once the last has turned out not to load.
  #from: number = 0;
  // How many times in a row its process has ended as it was put back.
  #failedReturns: number = 0;
  #askedToSave: number = 0;
  #notBefore: number = 0;
  #noProcessUntil: number = 0;
  #closed: boolean = false;
  // Whether who plays it is settled, which is from when it starts and not from when they are sent their game: they
  //  choose their civilizations between the two.
  #settled: boolean = false;
  #goingAway: boolean = false;
  #leaving: Map<string, ReturnType<typeof setTimeout>> = new Map();
  #saveLater: ReturnType<typeof setTimeout> | null = null;
  // From when the last of them left, while they choose who to play as.
  #emptied: ReturnType<typeof setTimeout> | undefined;

  constructor(
    name: string,
    record: RoomRecord,
    store: Store,
    times: RoomTimes,
    start: () => ChildProcess
  ) {
    this.name = name;
    this.#record = record;
    this.#store = store;
    this.#times = times;
    this.#start = start;

    // Nobody has a place in a game that never got as far as a save, once the server has started again.
    if (this.#kept()) {
      this.#settled = true;
    } else {
      this.#record.members = [];
      this.#record.players = {};
    }
  }

  // The game stopped before there was a save to put back: it is as if it had never started, and starts once everybody
  //  is here. Those who were in it have as long to come back as anybody who leaves before a start.
  #startOver(): void {
    this.#settled = false;
    this.#record.players = {};
    this.#touch();
    this.#pipes.forEach((pipe) => pipe.send({ host: 'gathering' }));
    this.#record.members.forEach((member) => this.#leaveLater(member));
  }

  // Whether there is a game to put back, and it is known whose is whose in it.
  #kept(): boolean {
    return this.#hasPlayers() && this.#store.saved(this.name);
  }

  #hasPlayers(): boolean {
    return Object.keys(this.#record.players).length > 0;
  }

  /** Whether it has a process, or is about to. */
  get live(): boolean {
    return this.#live !== null || this.#waking !== null;
  }

  /** Whether a process for it couldn't be made a moment ago, and it is too soon to try again. */
  get resting(): boolean {
    return !this.live && Date.now() < this.#noProcessUntil;
  }

  get broken(): boolean {
    return this.#record.broken === true;
  }

  get touched(): number {
    return this.#record.touched;
  }

  /** How many are here, of how many. */
  get here(): number {
    return this.#pipes.size;
  }

  get people(): number {
    return this.#record.setup.people;
  }

  /** The memory its process takes, by its id, for whoever runs the server. */
  get pid(): number | null {
    return this.#live?.child.pid ?? null;
  }

  /** Whether `member` may come in: they have a seat, or there is one left. */
  admits(member: string): boolean {
    return (
      this.#record.members.includes(member) ||
      (!this.#settled && this.#record.members.length < this.people)
    );
  }

  /** `member`'s page has connected. In place of any other of theirs. */
  enter(member: string, pipe: RoomPipe): void {
    if (!this.#record.members.includes(member)) {
      this.#record.members.push(member);
    }

    if (!this.#touch()) {
      // Not written down, so their seat would be nobody's after a restart.
      pipe.refuse('busy');
      this.#leave(member);

      return;
    }

    this.#pipes.get(member)?.refuse('elsewhere');
    this.#pipes.set(member, pipe);
    clearTimeout(this.#emptied);
    clearTimeout(this.#leaving.get(member));
    this.#leaving.delete(member);
    this.#acted = Date.now();

    pipe.onMessage((): void => {
      this.#acted = Date.now();

      if (this.#live !== null) {
        this.#live.changed = true;
        this.#saveSoon();
      }
    });
    pipe.onClose((): void => {
      if (this.#pipes.get(member) !== pipe) {
        return;
      }

      this.#pipes.delete(member);
      this.#emptySince = Date.now();
      this.#leaveLater(member);

      if (this.#pipes.size === 0) {
        clearTimeout(this.#emptied);
        this.#emptied = setTimeout(
          () => this.#stopChoosing(),
          this.#times.choosingKept ?? CHOOSING_KEPT
        ).unref();
      }
    });

    // The game is kept here, and nobody is sent a copy of it.
    pipe.send({ host: 'kept' });

    if (!this.#hasPlayers()) {
      pipe.send({ host: 'gathering' });
    }

    void this.#wake().then((live): void => {
      if (this.#pipes.get(member) !== pipe) {
        return;
      }

      if (live?.out.has(member)) {
        pipe.refuse('out');
      } else if (live !== null) {
        live.join(pipe);
      } else if (this.broken) {
        pipe.refuse('broken');
      } else {
        // Their page tries again by itself.
        pipe.close();
      }
    });
  }

  // Everybody has gone while they chose who to play as: it starts over when they are back.
  #stopChoosing(): void {
    const live = this.#live;

    if (
      this.#pipes.size === 0 &&
      this.#settled &&
      live !== null &&
      !live.started &&
      !live.returning &&
      !live.stopping
    ) {
      live.stopping = true;
      live.child.kill('SIGKILL');
    }
  }

  // From when they were last here, whatever they left before that.
  #leaveLater(member: string): void {
    clearTimeout(this.#leaving.get(member));
    this.#leaving.set(
      member,
      setTimeout((): void => {
        this.#leaving.delete(member);
        this.#leave(member);
      }, this.#times.placeKept ?? PLACE_KEPT).unref()
    );
  }

  // Somebody who has gone before the game started gives their place up, for somebody else to take.
  #leave(member: string): void {
    if (!this.#settled && !this.#pipes.has(member)) {
      this.#record.members = this.#record.members.filter(
        (other) => other !== member
      );
    }
  }

  // Writes down how the room stands. Whether it could: a full disk is no reason for every other game to stop.
  #touch(): boolean {
    this.#record.touched = Date.now();

    try {
      this.#store.write(this.name, this.#record);

      return true;
    } catch (error) {
      console.error(`${this.name}: could not be written down`, error);

      return false;
    }
  }

  // The game's process, once it can be joined: whoever comes while it is starting waits for that too.
  #wake(): Promise<Live | null> {
    if (this.broken || this.#closed) {
      return Promise.resolve(null);
    }

    if (this.#waking !== null) {
      return this.#waking;
    }

    if (this.#live !== null && !this.#live.stopping) {
      return Promise.resolve(this.#live);
    }

    // One at a time: the last one has ended, and what it left is written down, before it is asked what there is to start.
    return (this.#waking = (this.#live?.gone ?? Promise.resolve())
      .then(() => this.#saving)
      .then(() => this.#begin())
      .catch((error: unknown): null => {
        console.error(`${this.name}: could not be started`, error);

        return null;
      })
      .finally((): void => {
        this.#waking = null;
      }));
  }

  // A process for the game, with the host's part beside it: a new game once everybody is here, or the one there is.
  async #begin(): Promise<Live> {
    if (this.#closed) {
      throw new Error('the server is stopping');
    }

    const child = this.#start(),
      transport = new RemoteSeatTransport((message): void => {
        if (child.connected) {
          child.send(message);
        }
      });

    let join: (pipe: NetworkPipe) => void = () => {},
      heard = Date.now(),
      ready: () => void = () => {},
      hasGone: () => void = () => {};

    const isReady = new Promise<void>((resolve) => {
        ready = resolve;
      }),
      hosted = await hostGames(transport as unknown as Transport, '', {
        hasSeat: (member) => member in this.#record.players,
        connecting: {
          host: async ({ onGuest }) => {
            join = onGuest;

            return { link: '', close: (): void => {} };
          },
        },
      }),
      live: Live = {
        child,
        transport,
        hosted,
        join,
        timers: [],
        started: false,
        returning: false,
        waitsFor: null,
        over: new Set(),
        out: new Set(),
        progressed: Date.now(),
        failed: false,
        changed: false,
        stopping: false,
        gone: new Promise((resolve) => {
          hasGone = resolve;
        }),
      };

    child.on('message', (message: { pong?: unknown; channel?: unknown }) => {
      heard = Date.now();

      if (message?.pong === undefined) {
        this.#heard(live, message);
        transport.deliver(message);
      }

      if (message?.channel === 'ready') {
        ready();
      }
    });
    child.on('error', (error): void => {
      console.error(`${this.name}:`, error);

      // It was never started, so it won't be said to have ended.
      if (child.pid === undefined) {
        live.stopping = true;
        this.#noProcessUntil = Date.now() + NO_PROCESS_FOR;
        ready();
        this.#gone(live, 'not started');
        hasGone();
      }
    });
    child.on('exit', (code, signal): void => {
      ready();
      this.#gone(live, signal ?? code);
      hasGone();
    });

    this.#live = live;

    const late = setTimeout(() => child.kill('SIGKILL'), STARTS_WITHIN);

    await isReady;
    clearTimeout(late);

    if (this.#live !== live || ended(child)) {
      throw new Error('its process ended as it started');
    }

    const began = Date.now(),
      askedEvery = Math.min(5000, this.#times.stuckFor / 2);
    let asked = Date.now();

    live.timers.push(
      setInterval((): void => {
        // The server itself was stopped for a while, as a machine that sleeps is: what the game said is yet to be read.
        if (Date.now() - asked > askedEvery * 2) {
          heard = Date.now();
          live.progressed = Date.now();
        }

        asked = Date.now();

        if (child.connected) {
          child.send({ ping: Date.now() });
        }

        // Stuck in a turn that never ends, or never started: ended, and put back from its save.
        if (Date.now() - heard > this.#times.stuckFor) {
          console.error(`${this.name}: stopped answering`);
          child.kill('SIGKILL');
        } else if (live.returning && Date.now() - began > STARTS_WITHIN) {
          console.error(`${this.name}: never came back`);
          child.kill('SIGKILL');
        } else if (this.#hung(live)) {
          console.error(`${this.name}: its turns have stopped`);
          child.kill('SIGKILL');
        }
      }, askedEvery)
    );

    if (this.#settled) {
      await this.#putBack(live);

      if (this.#live !== live || ended(child)) {
        throw new Error('its process ended as it was put back');
      }
    } else {
      let asked = false;

      // Once everybody the game is for is here.
      const stop = hosted.onChange((): void => {
        if (asked || here(hosted).length < this.people) {
          return;
        }

        asked = true;
        stop();
        void this.#startNew(live).catch((error: unknown): void => {
          // One whose process has ended is no worse than any other that has (`#gone`).
          if (this.#live === live && !live.stopping && !ended(live.child)) {
            console.error(`${this.name}: could not start a game`, error);
            this.#break();
          }
        });
      });
    }

    return live;
  }

  async #startNew({ transport, hosted }: Live): Promise<void> {
    const {
        set,
        addOns,
        options,
        computers,
        cityStates = 0,
      } = this.#record.setup,
      say = (name: string, value: unknown): void =>
        transport.send('setOption' as any, { name, value } as any);

    // Only who is here as it starts is in it: anybody who joined and has since gone gave their seat up.
    this.#record.members = here(hosted).slice(0, this.people);
    this.#settled = true;

    if (set !== undefined) {
      await transport.request(new ChoosePluginSet(set, addOns));
    }

    Object.entries(options).forEach(([name, value]) => say(name, value));
    say('seats', [
      ...this.#record.members.map((remote) => ({ kind: 'human', remote })),
      ...new Array(computers).fill(0).map(() => ({ kind: 'computer' })),
      ...new Array(cityStates)
        .fill(0)
        .map(() => ({ kind: 'computer', cityState: true })),
    ]);
    transport.send('start' as any, null as any);
  }

  // The game as it was last saved, or as it was before that where the last can't be read. Everybody in it is said to be
  //  here as it is loaded, so that each is given their own seat, and then only those who are: the game waits for the
  //  rest at their turns, and they take their seats as they come.
  async #putBack(live: Live): Promise<void> {
    live.returning = true;

    let found: { data: string; from: number } | null;

    try {
      found = await this.#store.load(this.name, this.#from);
    } catch (error) {
      // Nothing wrong with the save, as far as is known: tried again in a moment, as their pages come back.
      console.error(`${this.name}: its save can't be read just now`, error);
      this.#noProcessUntil = Date.now() + NO_PROCESS_FOR;
      live.stopping = true;
      live.child.kill('SIGKILL');

      return;
    }

    if (this.#live !== live || live.stopping) {
      return;
    }

    if (found === null) {
      console.error(`${this.name}: has no save that can be read`);
      this.#break();

      return;
    }

    this.#from = found.from;

    const { data } = found;
    let file: Saved;

    try {
      file = JSON.parse(data);
    } catch (error) {
      console.error(`${this.name}: its save makes no sense`, error);
      this.#cannotLoad(live);

      return;
    }

    const { transport } = live,
      names = namesIn(file),
      playing = file.registries?.players,
      mine = Object.entries(this.#record.players);

    // Whose civilization had been destroyed: nothing would ever be sent to them.
    live.out = new Set(
      mine.flatMap(([remote, player]) =>
        playing === undefined || playing.includes(player) ? [] : [remote]
      )
    );

    // Nobody has anything to come back to: they are told so, and there is nothing to play.
    if (live.out.size === mine.length) {
      live.stopping = true;
      live.child.kill('SIGKILL');

      return;
    }

    const inIt = mine.filter(([remote]) => !live.out.has(remote)),
      seats = Object.fromEntries(
        inIt.map(([remote, player]) => [player, { kind: 'human', remote }])
      ),
      say = (value: string[]): void =>
        transport.send(
          'setOption' as any,
          { name: REMOTE_SEATS, value } as any
        );

    say(inIt.map(([remote]) => remote));
    transport.send(
      'load' as any,
      {
        data,
        seats: Object.fromEntries(
          Object.entries(seats).map(([player, seat]) => [
            player,
            names[player] === undefined
              ? seat
              : { ...seat, name: names[player] },
          ])
        ),
      } as any
    );
    say([]);
  }

  // What the game says that matters to the room, beside what it says to each player.
  #heard(live: Live, message: unknown): void {
    // The last of one that another has taken the place of.
    if (this.#live !== live) {
      return;
    }

    const { channel, data } = (message ?? {}) as {
      channel?: string;
      data?: any;
    };

    switch (channel) {
      case 'saveGame':
        // One asked for so long ago that it has been given up on is older than what has been done since.
        if (data?.name !== `A game ${this.#askedToSave}`) {
          return;
        }

        this.#saved.splice(0).forEach((done) => done(data.data));

        return;

      case 'saveFailed':
        console.error(`${this.name}: ${channel}: ${data?.message}`);
        this.#saved.splice(0).forEach((done) => done(null));

        return;

      case 'loadFailed':
        console.error(`${this.name}: ${channel}: ${data?.message}`);
        this.#cannotLoad(live);

        return;

      case 'workerError':
        console.error(`${this.name}: ${channel}: ${data?.message}`);

        live.failed = true;

        // Before there is a game, there won't be one.
        if (!live.started) {
          this.#break();
        }

        return;

      case 'notification':
        // All the worker says of a load that went well, and it says it when the game waits for nobody too, having ended.
        if (
          live.returning &&
          typeof data === 'string' &&
          data.startsWith('loaded ')
        ) {
          this.#started(live);
        }

        return;

      // As each player's turn starts.
      case 'alive':
        this.#goesOn(live);

        return;

      case 'passOn':
        this.#waits(live, AWAY);

        return;

      case 'passOnOver':
        if (live.waitsFor === AWAY) {
          live.waitsFor = null;
          live.progressed = Date.now();
        }

        return;

      case 'remote':
        this.#toSeat(live, data?.seat, data?.message);
    }
  }

  // What is said to one player. Whoever arrives at a turn that isn't theirs is told theirs has ended: that says nothing
  //  of whose it is.
  #toSeat(
    live: Live,
    seat: string,
    said: { channel?: string; data?: unknown } | undefined
  ): void {
    switch (said?.channel) {
      case 'gameData': {
        const player =
          seat in this.#record.players ? null : playerOf(said.data);

        if (player !== null) {
          this.#record.players[seat] = player;
          this.#touch();
        }

        return;
      }

      case 'turnStarted':
        live.over.clear();
        this.#waits(live, seat);

        return;

      case 'turnEnded':
        if (live.waitsFor === seat) {
          live.waitsFor = null;
          live.progressed = Date.now();
        }

        return;

      case 'gameOver':
        // One player's civilization is destroyed, and the others play on: they are told of the game's own ending too.
        if ((said.data as { goesOn?: boolean } | undefined)?.goesOn === true) {
          return;
        }

        live.over.add(seat);

        // Its ending is worth keeping as a turn is, once everybody here has it.
        if (this.#ended(live)) {
          live.changed = true;
          void this.save();
        }
    }
  }

  #ended(live: Live): boolean {
    return (
      live.over.size > 0 &&
      [...this.#pipes.keys()].every((member) => live.over.has(member))
    );
  }

  // Whether the game stands still, so that a save of it is one of a moment somebody can take up.
  #still(live: Live): boolean {
    return live.waitsFor !== null || this.#ended(live);
  }

  #goesOn(live: Live): void {
    live.progressed = Date.now();
    live.failed = false;
  }

  // Whether its turns have stopped for good, though its process still answers: something failed between one player's
  //  turn and the next. With nobody here to see it, nothing need have been said to fail. While somebody is, the
  //  computer's turn may only be waiting for what they answer, and may have been until they left.
  #hung(live: Live): boolean {
    const long = (since: number): boolean =>
      Date.now() - since > this.#times.stuckFor;

    return (
      live.started &&
      !live.stopping &&
      !this.#still(live) &&
      long(live.progressed) &&
      (live.failed ||
        (live.changed && this.#pipes.size === 0 && long(this.#emptySince)))
    );
  }

  #started(live: Live): void {
    live.started = true;
    live.returning = false;
    this.#failedReturns = 0;
    this.#goesOn(live);
  }

  // The game waits for a person: as it stands now is worth keeping.
  #waits(live: Live, whom: string): void {
    this.#started(live);
    live.waitsFor = whom;
    live.changed = true;
    void this.save();
  }

  // Its last save can't be loaded: the one before it is tried, in a process that hasn't half a game in it.
  #cannotLoad(live: Live): void {
    if (!this.#store.saved(this.name, this.#from + 1)) {
      this.#break();

      return;
    }

    this.#from++;
    live.stopping = true;
    live.child.kill('SIGKILL');
  }

  #saveSoon(): void {
    this.#saveLater ??= setTimeout((): void => {
      this.#saveLater = null;
      void this.save();
    }, this.#times.saveAfter ?? SAVE_AFTER);
  }

  /**
   * Saves the game as it stands, where it has changed. Whether what there is to keep is kept: not while the computer
   * plays, when only the last turn's start is.
   */
  save(): Promise<boolean> {
    return (this.#saving = this.#saving
      .then(() => this.#saveNow())
      .catch((error: unknown): boolean => {
        if (this.#live !== null) {
          this.#live.changed = true;
        }

        console.error(`${this.name}: could not be saved`, error);

        return false;
      }));
  }

  async #saveNow(): Promise<boolean> {
    const live = this.#live;

    // No game yet, or nobody's: a save of it couldn't be given back to anybody.
    if (live === null || !live.started || !this.#hasPlayers()) {
      return true;
    }

    if (!live.changed) {
      return true;
    }

    if (!this.#still(live) || !live.child.connected) {
      return false;
    }

    live.changed = false;

    const data = await new Promise<string | null>((resolve) => {
      const done = (saved: string | null): void => {
          clearTimeout(late);
          live.child.off('exit', gone);
          this.#saved = this.#saved.filter((waiting) => waiting !== done);
          resolve(saved);
        },
        gone = (): void => done(null),
        late = setTimeout((): void => done(null), SAVES_WITHIN);

      this.#saved.push(done);
      live.child.once('exit', gone);
      live.transport.send(
        'save' as any,
        {
          name: `A game ${++this.#askedToSave}`,
        } as any
      );
    });

    if (data === null) {
      live.changed = true;

      return false;
    }

    // Somebody whose first turn hasn't come may not have been sent their game yet, which is what says whose is whose: the
    //  people are in the save in the order they were seated.
    if (this.#record.members.some((id) => !(id in this.#record.players))) {
      const people = (JSON.parse(data) as Saved).clients?.filter(
        ({ kind }) => kind === 'human'
      );

      this.#record.members.forEach((id, index): void => {
        const player = people?.[index]?.playerId;

        if (
          !(id in this.#record.players) &&
          player !== undefined &&
          !Object.values(this.#record.players).includes(player)
        ) {
          this.#record.players[id] = player;
        }
      });
    }

    // Whose is whose first: a save put back without it would leave somebody in it with no seat.
    if (!this.#touch()) {
      live.changed = true;

      return false;
    }

    await this.#store.save(this.name, data, this.#from > 0);
    this.#from = 0;

    return true;
  }

  /** Puts the game away if nobody needs it: called every so often. `now`, the time. */
  tend(now: number = Date.now()): void {
    if (
      this.#live === null ||
      this.#live.stopping ||
      this.#waking !== null ||
      now < this.#notBefore
    ) {
      return;
    }

    if (this.#pipes.size === 0) {
      if (now - this.#emptySince > this.#times.emptyFor) {
        void this.putAway();
      }

      return;
    }

    if (now - this.#acted > this.#times.idleFor) {
      // Put away once they have gone.
      this.#pipes.forEach((pipe) => pipe.refuse('idle'));
    }
  }

  /** Whether it could be put away at once, to make room for another: nobody is in it. */
  get spare(): boolean {
    return (
      this.#live !== null &&
      this.#waking === null &&
      this.#pipes.size === 0 &&
      !this.goingAway &&
      // It couldn't be a moment ago.
      Date.now() >= this.#notBefore
    );
  }

  /** Whether it is being put away, and there may soon be room for another. */
  get goingAway(): boolean {
    return this.#goingAway || this.#live?.stopping === true;
  }

  /**
   * Saves the game and ends its process. It goes on if somebody comes meanwhile, or it can't be saved, and is tried
   * again later: but not where the server is `stopping`, when it ends whatever has been kept.
   */
  async putAway(stopping: boolean = false): Promise<void> {
    this.#closed ||= stopping;
    this.#goingAway = true;

    try {
      await this.#putAway(stopping);
      // However its process ended, the last of what it said may still be on its way to the disk, and the server goes next.
      await this.#saving;
    } finally {
      this.#goingAway = false;
    }
  }

  async #putAway(stopping: boolean): Promise<void> {
    const live = this.#live;

    if (live === null) {
      return;
    }

    if (!live.stopping) {
      this.#notBefore = Date.now() + TRIED_AGAIN_AFTER;

      // The computer's turns are played out first, to where the game waits for somebody.
      const until =
        Date.now() + (stopping ? PLAYED_OUT_AT_THE_END : PLAYED_OUT_WITHIN);

      while (live.started && !this.#still(live) && Date.now() < until) {
        if (ended(live.child)) {
          return;
        }

        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      const kept = await this.save();

      if (!stopping && (!kept || this.#pipes.size > 0)) {
        return;
      }

      if (!kept) {
        console.error(
          `${this.name}: ended without what was done since its save`
        );
      }
    }

    live.stopping = true;

    if (ended(live.child)) {
      return;
    }

    const gone = new Promise((resolve) => live.child.once('exit', resolve));

    live.child.kill('SIGKILL');
    await gone;
  }

  // The process has ended. Unasked, with people here, the game is put back from its save: once, and if it then stops
  //  again soon, it isn't tried any more.
  #gone(live: Live, how: unknown): void {
    live.timers.forEach((timer) => clearInterval(timer));
    live.hosted.close();
    live.transport.dispose();

    // Unless another has taken its place already: whoever is here is in that one. Otherwise their pages connect again by
    //  themselves, and are sent the game as it stands.
    if (this.#live === live) {
      this.#live = null;

      // Its first save may still be on its way to the disk.
      this.#saving = this.#saving.then((kept) => {
        if (this.#settled && !this.#kept()) {
          this.#startOver();
        }

        return kept;
      });

      [...this.#pipes.values()].forEach((pipe) => pipe.close());
    }

    if (live.stopping) {
      return;
    }

    console.error(`${this.name}: its process ended (${how})`);

    if (this.#closed) {
      return;
    }

    // As it was put back, with nothing said of why. Once is unlucky; twice, and it may be what the save does, so the one
    //  before is tried.
    if (live.returning) {
      if (++this.#failedReturns > 1) {
        this.#failedReturns = 0;

        if (this.#store.saved(this.name, this.#from + 1)) {
          this.#from++;
        } else {
          this.#break();
        }
      }

      return;
    }

    if (Date.now() - this.#stopped < STOPPED_TWICE_WITHIN) {
      this.#break();
    }

    this.#stopped = Date.now();
  }

  // Not to be played until whoever runs the server has looked at it: its saves are kept.
  #break(): void {
    this.#record.broken = true;
    this.#touch();
    this.#pipes.forEach((pipe) => pipe.refuse('broken'));

    if (this.#live !== null) {
      this.#live.stopping = true;
      this.#live.child.kill('SIGKILL');
    }
  }
}

// Those whose page is here now, without anybody who has just gone and may be back.
const here = (hosted: HostedGuests): string[] =>
  hosted
    .guests()
    .filter(({ state }) => state === 'connected')
    .map(({ id }) => id);

const ended = ({ exitCode, signalCode }: ChildProcess): boolean =>
  exitCode !== null || signalCode !== null;

/** What the room reads of a save. */
type Saved = {
  clients?: { playerId: string; kind?: string; name?: string }[];
  registries?: { players?: string[] };
};

const namesIn = ({ clients }: Saved): { [player: string]: string } =>
  Object.fromEntries(
    (clients ?? []).flatMap(({ playerId, name }) =>
      name === undefined ? [] : [[playerId, name]]
    )
  );

// The most a game may write to the server's log in a minute, in bytes: what a player's page sends can make it warn.
const MOST_LOGGED = 16 * 1024;

/** Starts a game's process, with no more memory than it is given. */
export const gameProcess = (heap: number): ChildProcess => {
  const child = fork(join(__dirname, 'game.js'), [], {
    // The game's data has what JSON drops: `undefined`, the infinities.
    serialization: 'advanced',
    execArgv: [
      `--max-old-space-size=${heap}`,
      '--max-semi-space-size=8',
      '--enable-source-maps',
    ],
    // Nothing of the server's own is the game's to know: its key to make rooms with, for one.
    env: { NODE_ENV: 'production' },
    stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
  });

  let since = Date.now(),
    logged = 0;

  child.stderr?.on('data', (said: Buffer): void => {
    if (Date.now() - since > 60000) {
      since = Date.now();
      logged = 0;
    }

    if (logged < MOST_LOGGED) {
      process.stderr.write(said.subarray(0, MOST_LOGGED - logged));
    }

    logged += said.length;
  });

  return child;
};

export default Room;
