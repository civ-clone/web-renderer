import CityFounders from '@civ-clone/ui-protocol/Requests/CityFounders';
import GameLacks from '@civ-clone/ui-protocol/Requests/GameLacks';
import Transport from '../Transport';
import setCityFounder from './cityFounder';

// What the game being played has none of (#2353), as its worker says (`GameLacks`): asked once as a game starts, and
//  forgotten as it's left. Until it's answered, and from a worker that can't say, the game lacks nothing, as an
//  ordinary game does.

let lacks = new Set<string>(),
  // Which asking is the latest: one more each time a game asks or is left. A transport outlives its games, so an
  //  answer is told by this, and one that comes after its game was left says nothing of the next.
  asking = 0;

/**
 * Asks `transport`'s worker what its game lacks, for `gameLacks` to say from then on. Settles with whether it lacks
 *  anything, for what was drawn meanwhile to be drawn again.
 */
export const loadGameLacks = (transport: Transport): Promise<boolean> => {
  const mine = ++asking;

  // What founds cities in it, for the help to name: asked beside it, and passed over as it is.
  void transport
    .request(new CityFounders())
    .then((founders): void => {
      if (asking === mine && Array.isArray(founders)) {
        setCityFounder(typeof founders[0] === 'string' ? founders[0] : null);
      }
    })
    .catch((): void => {});

  return transport
    .request(new GameLacks())
    .then((answer): boolean => {
      // The game may have been left, and another begun, while it was asked.
      if (asking === mine && Array.isArray(answer)) {
        lacks = new Set(
          answer.filter((name): name is string => typeof name === 'string')
        );

        return lacks.size > 0;
      }

      return false;
    })
    .catch((): boolean => false);
};

/** Forgets what the game lacked: it has gone, and the next may be played by other rules. */
export const forgetGameLacks = (): void => {
  lacks = new Set();
  asking++;
  setCityFounder(null);
};

/** Whether the game has none of `what` (`wonders`). */
export const gameLacks = (what: string | undefined): boolean =>
  what !== undefined && lacks.has(what);

/** Says what the game lacks, for a page or a test that knows without asking. */
export const setGameLacks = (names: string[]): void => {
  lacks = new Set(names);
};
