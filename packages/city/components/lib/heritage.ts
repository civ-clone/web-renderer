import { CitySection } from './citySections';
import { Player } from '@civ-clone/ui-protocol/types';
import { civilizationPlural } from '@civ-clone/ui-client/lib/names';
import { t } from 'i18next';

// As the rules that have culture send it with each of the player's cities (`heritage`).
type Heritage = {
  gathered: number;
  next: number | null;
  foreigners: { player: Player; citizens: number; resisting: number }[];
  /** What others have gathered there, as a share of it all, in percent. */
  shares?: { player: Player; percent: number }[];
  /** The turns left until it does as it's told. */
  unrest?: number;
};

const heritageOf = (city: object): Heritage | null => {
  const heritage = (city as { heritage?: Partial<Heritage> | null }).heritage;

  return typeof heritage?.gathered === 'number' &&
    Array.isArray(heritage.foreigners)
    ? (heritage as Heritage)
    : null;
};

/**
 * The city screen's Culture section: what the city has gathered, when its borders grow, who of another people lives there
 *  and what others have of it, and how long it's yet in unrest.
 */
export const cityHeritageSection: CitySection = {
  column: 'yields',
  order: 72,
  title: () => t('City.heritage.title'),
  render: (city) => {
    const heritage = heritageOf(city);

    if (heritage === null) {
      return null;
    }

    const section = document.createElement('div'),
      line = (text: string): void => {
        const paragraph = document.createElement('p');

        paragraph.textContent = text;
        section.append(paragraph);
      };

    section.className = 'city-culture';
    line(
      heritage.next === null
        ? t('City.heritage.gathered', { gathered: heritage.gathered })
        : t('City.heritage.next', {
            gathered: heritage.gathered,
            next: heritage.next,
          })
    );

    // Set as text, so i18next's HTML escaping would show a name with `'` in it escaped.
    heritage.foreigners.forEach(({ citizens, player, resisting }) =>
      line(
        t('City.heritage.foreigners', {
          count: citizens,
          nation: civilizationPlural(player.civilization._),
          resisting,
          context: resisting > 0 ? 'resisting' : undefined,
          interpolation: { escapeValue: false },
        })
      )
    );

    heritage.shares?.forEach(({ percent, player }) =>
      line(
        t('City.heritage.share', {
          nation: civilizationPlural(player.civilization._),
          percent,
          interpolation: { escapeValue: false },
        })
      )
    );

    if (heritage.unrest) {
      line(t('City.heritage.unrest', { count: heritage.unrest }));
    }

    return section;
  },
};

export default cityHeritageSection;
