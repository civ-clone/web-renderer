// Which game this is, among all those played: written into its saves beside the game (`Game#saveReceived`), so every save
//  of one game says the same, however often it's loaded, and the page can tell which of those it keeps are of a game
//  that has ended (#1180). A save made before there was one is given one as it loads.

// Not from `Math.random`, which the game itself draws from: a seeded one would play out differently for being named. Nor
//  `randomUUID`, which only a page served securely has.
const newId = (): string =>
  `${Date.now().toString(36)}-${Array.from(
    crypto.getRandomValues(new Uint32Array(2)),
    (part) => part.toString(36)
  ).join('')}`;

export class GameId {
  #value: string = newId();

  value(): string {
    return this.#value;
  }

  /** Another game's: the one `saved` says, from its save, or a new one. */
  restore(saved?: unknown): void {
    this.#value = typeof saved === 'string' && saved !== '' ? saved : newId();
  }
}

export const instance: GameId = new GameId();
