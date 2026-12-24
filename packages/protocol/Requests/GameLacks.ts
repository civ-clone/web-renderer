import Request from '@civ-clone/core-data-client/Request';

/**
 * What the game being played has none of, of the things a game usually has, by name: `wonders` for a game no city can
 *  build a Wonder in (a scenario that took them out, #2353), `governments` for one with no more than one to rule by, and `spaceship`, `pollution`, `future-technology` and `temple` likewise. The page leaves out what is only about those: the
 *  Wonders of the World, with no Wonders; a revolution, with nothing to change to. An ordinary game lacks nothing.
 */
export class GameLacks extends Request<[null], string[]> {
  constructor() {
    super('gameLacks', null);
  }
}

export default GameLacks;
