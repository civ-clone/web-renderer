// Computer players the rules take for people (civ-clone/web-renderer#1133): Civ2 prices research against the leading
//  person and has its space race answer one, which a game of computer players alone never shows. The client still
//  plays the seat as a computer player does; only `instanceof AIClient`, which is how the rules tell a person
//  (base-difficulty's `isHuman`), answers no for it.

import AIClient from '@civ-clone/core-ai-client/AIClient';

const people = new WeakSet<object>();

/** From here on the rules take `client`'s player for a person. */
export const seatAsPerson = <Client extends AIClient>(
  client: Client
): Client => {
  if (!Object.prototype.hasOwnProperty.call(AIClient, Symbol.hasInstance)) {
    Object.defineProperty(AIClient, Symbol.hasInstance, {
      configurable: true,
      // A subclass has this too: asked of one, it answers as it always has.
      value: function (this: Function, value: object): boolean {
        return (
          Function.prototype[Symbol.hasInstance].call(this, value) &&
          !(this === AIClient && people.has(value))
        );
      },
    });
  }

  people.add(client);

  return client;
};

export default seatAsPerson;
