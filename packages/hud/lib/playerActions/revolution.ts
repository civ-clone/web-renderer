import { Opened } from '@civ-clone/ui-platform/lib/opened';
import { PlayerGovernment } from '@civ-clone/ui-protocol/types';
import Transport from '@civ-clone/ui-client/Transport';
import { ask } from '@civ-clone/ui-client/lib/messages';
import plainText from '@civ-clone/ui-platform/lib/plainText';

/**
 * Asks before starting a revolution, and sends it once confirmed: for the button and the top bar's government alike
 *  (#698).
 */
export const confirmRevolution = (
  government: PlayerGovernment,
  transport: Transport,
  onConfirm: () => void = () => {}
): Opened =>
  ask({
    title: plainText('Actions.Revolution.title'),
    // In the turn a government was chosen, under rules that allow it, choosing again costs no Anarchy (M2d).
    text: plainText(
      government.rechoose
        ? 'Actions.Revolution.rechoose'
        : 'Actions.Revolution.body'
    ),
    onYes: () => {
      transport.send('action', {
        name: 'Revolution',
        id: government.id,
      });

      onConfirm();
    },
    yes: plainText(
      government.rechoose
        ? 'Actions.Revolution.rechoose-confirm'
        : 'Actions.Revolution.confirm'
    ),
  });

export default confirmRevolution;
