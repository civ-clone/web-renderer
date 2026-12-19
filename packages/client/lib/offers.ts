import { IntelligenceRow } from '@civ-clone/ui-protocol/reports';
import { PutOffer, offerText, offeredText } from './offerText';
import Transport from '../Transport';
import { civilizationPlural } from './names';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
import { tell } from './messages';

// Offers between people (#1835), as the page shows them and answers them: said as data, for each interface to draw its
//  own way.

/** Asks the player what they say to an offer. Leaving it for later sends nothing, and it lapses as their turn ends. */
export const answerOffer = (
  offer: PutOffer,
  transport: Pick<Transport, 'send'>,
  answered: () => void = () => {}
): void => {
  const answer = (accept: boolean) => (): void => {
    transport.send('action', { name: 'AnswerOffer', id: offer.id, accept });
    answered();
  };

  tell({
    title: t('Offers.title'),
    text: [`${offerText(offer)}.`, t('Offers.lapses')],
    answers: [
      { label: t('Offers.accept'), does: answer(true) },
      { label: t('Offers.decline'), does: answer(false) },
      { label: t('Offers.later'), cancel: true },
    ],
  });
};

/** Something that stands between the player and another person, or can be done about it: words, and a button's. */
export type OfferLine = {
  text: string | null;
  label: string;
  does: () => void;
};

/**
 * What the Intelligence Report says and does of offers with one civilization: theirs to answer, the player's own to take
 *  back, and what may be offered. None where a person doesn't play them.
 */
export const offerLines = (
  { civilization, offers }: IntelligenceRow,
  transport: Pick<Transport, 'send'>,
  // Once something's been done that the report doesn't show yet.
  changed: () => void
): OfferLine[] => {
  if (!offers) {
    return [];
  }

  const { made, may, put } = offers,
    nation = civilizationPlural(civilization),
    act = (action: Parameters<typeof transport.send>[1]) => (): void => {
      transport.send('action', action as never);
      changed();
    };

  return [
    ...(put === null
      ? []
      : [
          {
            text: `${offerText({ ...put, civilization })}.`,
            label: t('Offers.answer'),
            does: (): void =>
              answerOffer({ ...put, civilization }, transport, changed),
          },
        ]),
    ...(made === null
      ? []
      : [
          {
            text: plainText('Offers.made', {
              nation,
              offered: offeredText(made.kinds),
            }),
            label: t('Offers.withdraw'),
            does: act({ name: 'WithdrawOffer', id: made.id }),
          },
        ]),
    // Offering what stands already would only put the same in its place.
    ...may
      .filter((kind) => made === null || !made.kinds.includes(kind))
      .map((kind) => ({
        text: null,
        label: plainText('Offers.make', { offered: offeredText([kind]) }),
        does: act({ name: 'MakeOffer', civilization, kind }),
      })),
  ];
};
