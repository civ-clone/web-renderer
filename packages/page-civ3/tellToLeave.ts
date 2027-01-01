import { Player, PlayerAction } from '@civ-clone/ui-protocol/types';
import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { ask } from '@civ-clone/ui-client/lib/messages';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { registerPlayerAction } from '@civ-clone/ui-client/lib/playerActionBehaviours';

// Whom it's said to, and whether as an order: one each for everybody with units on our land.
type Telling = PlayerAction & {
  value: Player;
  telling: { id: string; isOrder: boolean };
};

const words = (action: PlayerAction, part = ''): string => {
  const {
    value: player,
    telling: { isOrder },
  } = action as Telling;

  return plainText(`Actions.TellToLeave.${isOrder ? 'order' : 'ask'}${part}`, {
    player,
  });
};

/** Telling another civilization to take its units off our land, asked about first, as they think less of us for it. */
export const tellToLeave = (scope: GameScope): void =>
  registerPlayerAction(scope, 'TellToLeave', {
    panel: 'secondary',
    picture: { sprite: 'actions/tell_to_leave' },
    title: (action) => words(action),
    activate: (action, { transport, complete }) => {
      ask({
        title: words(action),
        text: words(action, '-body'),
        yes: words(action, '-confirm'),
        onYes: () => {
          transport.send('action', {
            name: 'TellToLeave',
            id: (action as Telling).telling.id,
          } as never);
          complete();
        },
      });
    },
  });

export default tellToLeave;
