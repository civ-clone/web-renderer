import { City as CityData } from '@civ-clone/ui-protocol/types';
import { Opened } from '@civ-clone/ui-platform/lib/opened';
import GameMap from './GameMap';
import { cityName } from '../components/lib/city';
import { t } from 'i18next';

export const showCityOnMapAction = (city: CityData, portal: GameMap) => ({
  label: t('Actions.ShowOnMap.label', {
    cityName: cityName(city),
  }),
  action(selectionWindow: Pick<Opened, 'close'>) {
    selectionWindow.close();

    portal.setCenter(city.tile.x, city.tile.y);
  },
});

export default showCityOnMapAction;
