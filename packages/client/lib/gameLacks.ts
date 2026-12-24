import GameLacks from '@civ-clone/ui-protocol/Requests/GameLacks';
import Transport from '../Transport';

// What the game being played has none of (#2353), as its worker says (`GameLacks`): asked once as a game starts, and
//  forgotten as it's left. Until it's answered, and from a worker that can't say, the game lacks nothing, as an
//  ordinary game does.

let lacks = new Set<string>(),
  asked: Transport | null = null;

/**
 * Asks `transport`'s worker what its game lacks, for `gameLacks` to say from then on. Settles with whether it lacks
 *  anything, for what was drawn meanwhile to be drawn again.
 */
export const loadGameLacks = (transport: Transport): Promise<boolean> => {
  asked = transport;

  return transport
    .request(new GameLacks())
    .then((answer): boolean => {
      // The game may have been left, and another begun, while it was asked.
      if (asked === transport && Array.isArray(answer)) {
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
  asked = null;
};

/** Whether the game has none of `what` (`wonders`). */
export const gameLacks = (what: string | undefined): boolean =>
  what !== undefined && lacks.has(what);

/** Says what the game lacks, for a page or a test that knows without asking. */
export const setGameLacks = (names: string[]): void => {
  lacks = new Set(names);
};
