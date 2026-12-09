// The page's registries (#166): lists a part of the page reads, which what is built in and what a plugin brings add to
//  in the same way, rather than by editing the part. Two lifetimes: what is built in registers as the page loads and
//  stays; what a game's plugins register goes through that game's `GameScope`, and goes when the page leaves the game,
//  by whatever route.

export type Unregister = () => void;

/** Throws, saying what is wrong, for an entry that isn't one: called before anything is added. */
export type EntryCheck<Entry> = (entry: Entry, name: string) => void;

export class Registry<Entry> {
  // Each with the registration that added it, so an old registration's unregister can't take out a new one under the
  //  same name, even with the same entry, as a plugin's is in each game.
  readonly #entries = new Map<string, { entry: Entry; added: object }>();
  readonly #what: string;
  readonly #check: EntryCheck<Entry>;
  readonly #listeners = new Set<() => void>();

  /** `what` is what an entry is, for the page's own messages: "player action". */
  constructor(what: string, check: EntryCheck<Entry> = (): void => {}) {
    this.#what = what;
    this.#check = check;
  }

  /**
   * Adds `entry` under `name`. Refused, adding nothing: a name there already, as the second would never be read, or the
   *  first not, and an entry the registry's check refuses.
   */
  register(name: string, entry: Entry): Unregister {
    this.check(name, entry);

    const added = {};

    this.#entries.set(name, { entry, added });
    this.#changed();

    return (): void => {
      if (this.#entries.get(name)?.added === added) {
        this.#entries.delete(name);
        this.#changed();
      }
    };
  }

  /**
   * Calls `listener` after each entry is added or taken out, for what has to act on a change rather than read the list
   *  when it's next needed (a plugin's sprites to load, #1822). Returns what stops it.
   */
  onChange(listener: () => void): Unregister {
    this.#listeners.add(listener);

    return (): void => {
      this.#listeners.delete(listener);
    };
  }

  // A listener that fails is said, and the rest still told.
  #changed(): void {
    this.#listeners.forEach((listener) => {
      try {
        listener();
      } catch (error) {
        console.error(`A ${this.#what} listener failed:`, error);
      }
    });
  }

  /** Throws what `register` would refuse `entry` under `name` for, adding nothing. */
  check(name: string, entry: Entry): void {
    if (this.#entries.has(name)) {
      throw new TypeError(`There is a ${this.#what} '${name}' already.`);
    }

    this.#check(entry, name);
  }

  get(name: string): Entry | undefined {
    return this.#entries.get(name)?.entry;
  }

  has(name: string): boolean {
    return this.#entries.has(name);
  }

  /** Every entry, in the order they were registered. */
  entries(): [string, Entry][] {
    return [...this.#entries].map(([name, { entry }]) => [name, entry]);
  }
}

/**
 * What a game adds to the page's registries: its plugins register through it, and all of it goes when the game is
 *  left (`dispose`). Registering through one that has been disposed is refused, so a plugin still finishing for a game
 *  left adds nothing to the next.
 */
export class GameScope {
  readonly #unregisters: Unregister[] = [];
  #disposed = false;

  register<Entry>(
    registry: Registry<Entry>,
    name: string,
    // Typed by the registry, so a literal such as `above: 'yields'` is checked against it, not widened to a string.
    entry: NoInfer<Entry>
  ): Unregister {
    if (this.#disposed) {
      throw new TypeError(
        `'${name}' can't be registered: its game has been left.`
      );
    }

    const unregister = registry.register(name, entry);

    this.#unregisters.push(unregister);

    return unregister;
  }

  disposed(): boolean {
    return this.#disposed;
  }

  /** Takes out everything registered through it, newest first. */
  dispose(): void {
    this.#disposed = true;
    this.#unregisters
      .splice(0)
      .reverse()
      .forEach((unregister) => unregister());
  }
}

export default Registry;
