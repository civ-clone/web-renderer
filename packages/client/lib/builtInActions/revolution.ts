import { Opened } from '@civ-clone/ui-platform/lib/opened';
import { PlayerGovernment } from '@civ-clone/ui-protocol/types';
import Transport from '../../Transport';
import { ask } from '../messages';
import { wonderName } from '../names';
import plainText from '@civ-clone/ui-platform/lib/plainText';

// What a revolution costs, and what the Wonder that shortens its Anarchy, if the rules in play have one, does or would do
//  about it (#2439).
const question = ({ rechoose, shorterAnarchy }: PlayerGovernment): string => {
  // In the turn a government was chosen, under rules that allow it, choosing again costs no Anarchy (M2d).
  if (rechoose) {
    return plainText('Actions.Revolution.rechoose');
  }

  if (!shorterAnarchy) {
    return plainText('Actions.Revolution.body');
  }

  const { active, turns, wonder } = shorterAnarchy,
    effect = plainText(
      `Actions.Revolution.${active ? 'active' : 'wonder'}-${
        turns === 0 ? 'none' : 'turns'
      }`,
      { count: turns, wonder: wonderName(wonder) }
    );

  return active ? effect : `${plainText('Actions.Revolution.body')} ${effect}`;
};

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
    text: question(government),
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
