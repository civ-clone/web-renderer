import { City, PlayerAction } from '@civ-clone/ui-protocol/types';
import { tell } from '@civ-clone/ui-client/lib/messages';
import { PlayerActionBehaviourContext } from '../playerActionBehaviours';
import cityAnswers from './cityAnswers';
import plainText from '@civ-clone/ui-platform/lib/plainText';

/** Says a city is in disorder, with ways to it. */
export const civilDisorder = (
  { value }: PlayerAction,
  { portal }: PlayerActionBehaviourContext
): void => {
  const city = value as City;

  tell({
    title: plainText('Actions.CivilDisorder.title', { city }),
    text: plainText('Actions.CivilDisorder.body', { city }),
    answers: cityAnswers(city, portal),
  });
};

export default civilDisorder;
