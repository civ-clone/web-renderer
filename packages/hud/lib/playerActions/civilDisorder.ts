import { City, PlayerAction } from '@civ-clone/ui-protocol/types';
import ActionWindow from '@civ-clone/ui-component-window/ActionWindow';
import { PlayerActionBehaviourContext } from '../playerActionBehaviours';
import showCityAction from '../../components/lib/showCityAction';
import showCityOnMapAction from '../../components/lib/showCityOnMap';
import { t } from 'i18next';

/** Says a city is in disorder, with ways to it. */
export const civilDisorder = (
  { value }: PlayerAction,
  { portal, transport }: PlayerActionBehaviourContext
): void => {
  const city = value as City;

  new ActionWindow(
    t('Actions.CivilDisorder.title', { city }),
    t('Actions.CivilDisorder.body', { city })!,
    {
      actions: {
        showCity: showCityAction(city, portal, transport),
        showCityOnMap: showCityOnMapAction(city, portal),
      },
    }
  );
};

export default civilDisorder;
