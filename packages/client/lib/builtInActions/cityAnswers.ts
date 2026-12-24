import { City } from '@civ-clone/ui-protocol/types';
import GameMap from '../GameMap';
import { NoticeAnswer } from '../messages';
import { cityName } from '../../components/lib/city';
import plainText from '@civ-clone/ui-platform/lib/plainText';

/** What can be done about a notice: nothing, and where it's about a city, opening it or finding it on the map. */
export const cityAnswers = (
  city: City | null | undefined,
  portal: Pick<GameMap, 'openCity' | 'emit'>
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
          does: () => portal.emit('show-place', city.tile.x, city.tile.y),
        },
      ]
    : []),
];

/** Where a notice happened (#2283), as the worker gives it: a tile the player has seen. */
export interface NoticePlace {
  x: number;
  y: number;
}

/** A notice's place, from its data, where it has one. */
export const noticePlace = (data: unknown): NoticePlace | null => {
  const at = (data as { at?: Partial<NoticePlace> } | null)?.at;

  return typeof at?.x === 'number' && typeof at.y === 'number'
    ? { x: at.x, y: at.y }
    : null;
};

/**
 * What can be done about a notice (#2283): as `cityAnswers` for one about a city of ours, and otherwise, where it
 *  happened somewhere the player has seen (a city lost, a battle), finding that on the map.
 */
export const noticeAnswers = (
  city: City | null | undefined,
  place: NoticePlace | null,
  portal: Pick<GameMap, 'openCity' | 'emit'>
): NoticeAnswer[] =>
  city || place === null
    ? cityAnswers(city, portal)
    : [
        { label: plainText('Generic.ok') },
        {
          label: plainText('Actions.ShowOnMap.label'),
          does: () => portal.emit('show-place', place.x, place.y),
        },
      ];

export default cityAnswers;
