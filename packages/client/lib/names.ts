// What the game's things are called, from the class names the engine sends (#2181): as text, not HTML, for the reports and
//  anything else that's sent a name rather than the thing. One with no translation is called what the engine calls it.

import { cityNameText } from '../components/lib/city';
import { t } from 'i18next';

const named = (key: string, name: string, ns: string): string =>
  t(key, { defaultValue: name, ns });

/** A type of unit: `Musketman`. */
export const unitTypeName = (unit: string): string =>
  named(`${unit}.name`, unit, 'unit');

/** A Wonder: `Pyramids`. */
export const wonderName = (wonder: string): string =>
  named(`${wonder}.name`, wonder, 'wonder');

/** A civilization, as an adjective or one of its people: `Roman`. */
export const civilizationName = (civilization: string): string =>
  named(`${civilization}.name`, civilization, 'civilization');

/** A type of city state, by what it gives its friends: `Science`. */
export const cityStateTypeName = (type: string): string =>
  named(`CityStateType.${type}.name`, type, 'civilization');

/** A civilization's people: `Romans`. */
export const civilizationPlural = (civilization: string): string =>
  named(`${civilization}.plural`, civilization, 'civilization');

/** A leader, without a title (`titledLeader` adds one): `Caesar`. */
export const leaderName = (leader: string): string =>
  named(`Leader.${leader}.name`, leader, 'civilization');

/** A city in a report's row, by its name and its founder's civilization, or `null` for one the player hasn't seen. */
export const reportCityName = (
  city: { name: string; civilization: string } | null
): string =>
  city === null
    ? t('TopCitiesReport.unknown-city')
    : cityNameText({
        name: city.name,
        originalPlayer: { civilization: { _: city.civilization } },
      });

/** Whose a report's row is, as a people, or `null` for a civilization the player hasn't met. */
export const reportOwnerName = (
  owner: { civilization: string } | null
): string =>
  owner === null
    ? t('Generic.unknown-civilization')
    : civilizationPlural(owner.civilization);
