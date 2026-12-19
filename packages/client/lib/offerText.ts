import { civilizationPlural } from './names';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';

// What another person offers the player (#1835), in words. As text, not HTML.

/** An offer put to the player: who it's from, and the kinds of term on it, by name (`PeaceTerm`). */
export type PutOffer = { id: string; civilization: string; kinds: string[] };

/** What's offered: "peace". One the page has no words for is called by its name. */
export const offeredText = (kinds: string[]): string =>
  kinds
    .map((kind) => t(`Offers.kind.${kind}`, { defaultValue: kind }))
    .join(', ');

/** "The Romans offer us peace". */
export const offerText = ({ civilization, kinds }: PutOffer): string =>
  plainText('Offers.put', {
    nation: civilizationPlural(civilization),
    offered: offeredText(kinds),
  });
