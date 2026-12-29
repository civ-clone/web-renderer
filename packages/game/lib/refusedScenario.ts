import { GameOverDetails } from '@civ-clone/ui-protocol/reports';
import { SCENARIO_REFUSED } from '@civ-clone/ui-protocol/lib/scenario';

// A scenario whose opening was refused (#2370), as the page hears of it: `gameOver` for that reason, before any game
//  to draw. The player is told once, whatever was being waited for is no longer, and no game is drawn behind it,
//  should one be sent after all. Kept apart from the page's start (`bootstrap.ts`) so it can be tested on its own.

export type RefusedScenario = {
  /** Hears a `gameOver`: whether it was a refusal, which is dealt with here, and not an ending to show. */
  heard(details: GameOverDetails): boolean;
  /** Whether the game was refused: there is none to draw. */
  refused(): boolean;
};

export const refusedScenario = ({
  tell,
  stopWaiting,
}: {
  /** Says so to the player, with the way back to the menu. */
  tell: (details: GameOverDetails) => void;
  /** Ends whatever the page said it was waiting for: the world isn't coming. */
  stopWaiting: () => void;
}): RefusedScenario => {
  let refused = false;

  return {
    heard: (details): boolean => {
      if (details.reason !== SCENARIO_REFUSED) {
        // Any other ending of a game that was refused is not one to show over the refusal.
        return refused;
      }

      if (!refused) {
        refused = true;
        stopWaiting();
        tell(details);
      }

      return true;
    },
    refused: (): boolean => refused,
  };
};

export default refusedScenario;
