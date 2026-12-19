import { GameScope, Registry } from '@civ-clone/ui-platform/lib/registry';
import { Negotiation, Player } from '@civ-clone/ui-protocol/types';
import { Opened } from '@civ-clone/ui-platform/lib/opened';
import Transport from '../Transport';

// A choice in the talks that a plugin shows in a window of its own (#2133), as a deal is put together on a table before
//  it is put: by the choice's class, for every interface. The talks' step is shown as it always is, and choosing it
//  opens the window in place of answering. Closed without an answer, the step is shown again.

/** What a choice's window is given. */
export type TalksChoiceContext = {
  /** The choice it's for. */
  choice: { id: string; value: unknown };
  /** Every answer on offer at this step, that one among them. */
  choices: { id: string; value: unknown }[];
  negotiation: Negotiation | null;
  us: Player | null;
  transport: Transport;
  /**
   * Answers the talks with one of `choices`, once; any other id throws. The window is closed, if it hasn't just closed
   *  itself: closing, it has until the end of that task's microtasks to answer.
   */
  answer: (choiceId: string) => void;
};

export type TalksChoice = {
  /** Opens its window. `show` brings it to the front, for the Next Turn button, which can't wait on one without it. */
  open: (context: TalksChoiceContext) => Opened & { show?: () => void };
  /**
   * Whether its window opens at once, rather than the step: where the talks are already about it, and the other player
   *  has answered a deal, say. Closing it still gets the player the step.
   */
  opensFirst?: (context: TalksChoiceContext) => boolean;
};

export const talksChoices = new Registry<TalksChoice>(
  'talks choice',
  ({ open, opensFirst }, name): void => {
    if (
      typeof open !== 'function' ||
      (opensFirst !== undefined && typeof opensFirst !== 'function')
    ) {
      throw new TypeError(`${name} must have a window to open in the talks.`);
    }
  }
);

/** Adds the window of a choice in the talks for a game, by the choice's class. Gone when the game is left. */
export const registerTalksChoice = (
  scope: GameScope,
  name: string,
  choice: TalksChoice
): void => {
  scope.register(talksChoices, name, choice);
};

export default talksChoices;
