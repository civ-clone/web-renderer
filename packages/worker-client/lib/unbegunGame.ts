// A game that ended before it began (#2370): over before its first turn started, as one whose scenario refused its
//  opening is. The rule set starts the first turn all the same, so the worker stops it there: nobody is given a turn
//  to take, a person or a computer player (`holdUnbegun`), and with no turn ever finished, no other starts. There is
//  nothing in it to score, and nothing to go on with.

import Client from '@civ-clone/core-client/Client';

type Events = {
  on(event: string, listener: (...args: any[]) => void): unknown;
};

let begun = false,
  unbegun = false;

/** Whether the game here ended before its first turn started. */
export const gameNeverBegan = (): boolean => unbegun;

/** Watches `engine` for a game that ends before its first turn, or is loaded, which has had one. Once, as it starts. */
export const watchForUnbegunGame = (engine: Events): void => {
  engine.on('game:over', (): void => {
    if (!begun) {
      unbegun = true;
    }
  });
  engine.on('turn:start', (): void => {
    begun = true;
  });
  engine.on('game:loaded', (): void => {
    begun = true;
    unbegun = false;
  });
};

/** Has `client` take no turn in a game that never began: asked, it waits for good, and so does the turn. */
export const holdUnbegun = <C extends Client>(client: C): C => {
  const takeTurn = client.takeTurn.bind(client);

  client.takeTurn = (): Promise<any> =>
    unbegun ? new Promise((): void => {}) : takeTurn();

  return client;
};
