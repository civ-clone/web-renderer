import { civilizationPlural } from './names';
import { offerDeals } from './offerDeals';
import { sayingOf } from './offerSayings';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import type { OfferTold } from '@civ-clone/ui-protocol/reports';
import { t } from 'i18next';

// What another person offers the player (#1835), in words. As text, not HTML.

/** An offer put to the player: who it's from, and what's on it. */
export type PutOffer = OfferTold & { civilization: string };

/**
 * What's offered: "peace", or a whole deal in its plugin's words. A kind the page has no words for is called by its name.
 */
export const offeredText = ({
  deal,
  kinds,
}: Pick<OfferTold, 'deal' | 'kinds'>): string => {
  const words = deal === null || deal === undefined ? null : dealWords(deal);

  return (
    words ??
    kinds
      .map((kind) => t(`Offers.kind.${kind}`, { defaultValue: kind }))
      .join(', ')
  );
};

const dealWords = (deal: unknown): string | null => {
  try {
    return offerDeals.entries()[0]?.[1].words(deal) ?? null;
  } catch (error) {
    console.error("A plugin couldn't word its offer:", error);

    return null;
  }
};

/** What a notice of an offer is worded with besides what it was sent: what was offered. Nothing for any other notice. */
export const offeredNoticeData = (notification: {
  key: string;
  data?: { deal?: unknown; kinds?: unknown };
}): { offered?: string } =>
  notification.key.startsWith('Offers.') &&
  Array.isArray(notification.data?.kinds)
    ? { offered: offeredText(notification.data as OfferTold) }
    : {};

/** "The Romans offer us peace", or what the game has to say of it. */
export const offerText = ({ civilization, ...offer }: PutOffer): string =>
  sayingOf({ civilization, ...offer })?.title ??
  plainText('Offers.put', {
    nation: civilizationPlural(civilization),
    offered: offeredText(offer),
  });
