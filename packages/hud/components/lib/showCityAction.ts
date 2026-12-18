import { City as CityData } from '@civ-clone/ui-protocol/types';
import { Opened } from '@civ-clone/ui-platform/lib/opened';
import MapPortal from '@civ-clone/ui-map/MapPortal';
import Transport from '@civ-clone/ui-client/Transport';
import { t } from 'i18next';

export const showCityAction = (
  city: CityData,
  portal: MapPortal,
  transport: Transport
) => ({
  label: t('Actions.ShowCity.label', {
    city,
  }),
  action(selectionWindow: Pick<Opened, 'close'>) {
    selectionWindow.close();

    portal.openCity(city);
  },
});

export default showCityAction;
