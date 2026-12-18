import { City as CityData } from '@civ-clone/ui-protocol/types';
import { Opened } from '@civ-clone/ui-platform/lib/opened';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import { cityName } from '@civ-clone/ui-client/components/lib/city';
import { t } from 'i18next';

export const showCityOnMapAction = (city: CityData, portal: MapPortal) => ({
  label: t('Actions.ShowOnMap.label', {
    cityName: cityName(city),
  }),
  action(selectionWindow: Pick<Opened, 'close'>) {
    selectionWindow.close();

    portal.setCenter(city.tile.x, city.tile.y);
  },
});

export default showCityOnMapAction;
