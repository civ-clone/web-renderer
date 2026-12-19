import { City } from '@civ-clone/ui-protocol/types';
import GameMap from '../GameMap';
import { NoticeAnswer } from '../messages';
import { cityName } from '../../components/lib/city';
import plainText from '@civ-clone/ui-platform/lib/plainText';

/** What can be done about a notice: nothing, and where it's about a city, opening it or finding it on the map. */
export const cityAnswers = (
  city: City | null | undefined,
  portal: GameMap
): NoticeAnswer[] => [
  { label: plainText('Generic.ok') },
  ...(city
    ? [
        {
          label: plainText('Actions.ShowCity.label', { city }),
          does: () => void portal.openCity(city),
        },
        {
          label: plainText('Actions.ShowOnMap.label', {
            cityName: cityName(city),
          }),
          does: () => portal.setCenter(city.tile.x, city.tile.y),
        },
      ]
    : []),
];

export default cityAnswers;
