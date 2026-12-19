import { PlayerAction, PlayerGovernment } from '@civ-clone/ui-protocol/types';
import { PlayerActionBehaviourContext } from '../playerActionBehaviours';
import { openChoice } from '@civ-clone/ui-client/lib/choiceList';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';

/** Asks which government to adopt. */
export const chooseGovernment = (
  { value }: PlayerAction,
  { transport, complete }: PlayerActionBehaviourContext
): void => {
  const playerGovernment = value as PlayerGovernment;

  openChoice(
    t('Actions.ChooseGovernment.title'),
    playerGovernment.available.map(({ _: government }) => {
      const name = t(`${government}.name`, {
        defaultValue: government,
        ns: 'government',
      });

      return {
        value: government,
        label: name,
        primary: plainText('ChoiceWindow.Government.adopt', {
          government: name,
        }),
      };
    }),
    (selection) => {
      if (!selection) {
        return;
      }

      transport.send('action', {
        name: 'ChooseGovernment',
        id: playerGovernment.id,
        chosen: selection,
      });

      complete();
    },
    {
      intro: t('Actions.ChooseGovernment.body'),
      classes: ['choose-government'],
      // What each government does (#183).
      entries: { transport, kinds: ['government'] },
    }
  );
};

export default chooseGovernment;
