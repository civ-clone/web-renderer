import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { ask } from '@civ-clone/ui-client/lib/messages';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { registerPlayerAction } from '@civ-clone/ui-client/lib/playerActionBehaviours';

/** Mobilising for war, asked about first, as only a peace or the end of an enemy undoes it. */
export const mobilise = (scope: GameScope): void =>
  registerPlayerAction(scope, 'Mobilise', {
    panel: 'secondary',
    picture: { yield: 'Production' },
    // Its value is the player, whom the page isn't sent again inside their own action.
    activate: (_action, { transport, player, complete }) => {
      ask({
        title: plainText('Actions.Mobilise.title'),
        text: plainText('Actions.Mobilise.body'),
        yes: plainText('Actions.Mobilise.confirm'),
        onYes: () => {
          transport.send('action', {
            name: 'Mobilise',
            id: player?.id,
          } as never);
          complete();
        },
      });
    },
  });

export default mobilise;
