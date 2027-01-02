import { IntelligenceRow } from '@civ-clone/ui-protocol/reports';
import { PutOffer, offerText, offeredText } from './offerText';
import { closeWithView } from './reports';
import {
  Opened,
  OpenedWith,
  closesWithGame,
} from '@civ-clone/ui-platform/lib/opened';
import { offerDeals } from './offerDeals';
import { sayingOf } from './offerSayings';
import Transport from '../Transport';
import { civilizationPlural } from './names';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
import { tell } from './messages';

// Offers between people (#1835), as the page shows them and answers them: said as data, for each interface to draw its
//  own way.

// What's open on an offer, which goes as the turn ends (#2253): the offer lapses then, and nothing is listening for an
//  answer, or for one of the player's own.
const withTurn = new OpenedWith();

export const closeOfferWindows = (): void => withTurn.close();

// Whether the player's turn has ended and the next hasn't started, when nothing is listening for an offer, nor for
//  anything else sent from a report (#2344).
let turnOver = false;

export const betweenTurns = (): boolean => turnOver;

// The reports open that can send something, with what draws each again.
const reports = new Map<Opened, () => void>();

/**
 * Has `report` drawn again as the player's turn ends, without what can't be sent till the next (`betweenTurns`), and as
 *  the next starts, with what can be sent then.
 */
export const redrawWithTurn = (report: Opened, redraw: () => void): void => {
  report.on('close', () => reports.delete(report));
  reports.set(report, redraw);
};

const setTurnOver = (over: boolean): void => {
  if (turnOver === over) {
    return;
  }

  turnOver = over;

  [...reports.values()].forEach((redraw) => {
    // One that fails mustn't leave the rest as they were, nor stop the turn.
    try {
      redraw();
    } catch (error) {
      console.error("A report couldn't be drawn again:", error);
    }
  });
};

/** The player's turn has ended: what's open on an offer closes, and the reports say no more than they can do. */
export const offersTurnEnded = (): void => {
  closeOfferWindows();
  setTurnOver(true);
};

export const offersTurnStarted = (): void => setTurnOver(false);

// Whether an offer put to the player still stands, as the game being played says (`GameFeed`): a report left open goes on
//  showing one that has lapsed, whose button then does nothing (#2253).
let stands: (id: string) => boolean = () => true;

export const offersStandWhile = (check: (id: string) => boolean): void => {
  stands = check;
};

/**
 * Opens the plugin's window for a deal with `civilization`, with `offer` in it where it's theirs, to be answered. Answers
 *  whether there was one to open.
 */
const openDeal = (
  civilization: string,
  offer: PutOffer | null,
  transport: Transport,
  done: () => void
): boolean => {
  const answer = (accept: boolean): void => {
    if (offer !== null) {
      transport.send('action', { name: 'AnswerOffer', id: offer.id, accept });
    }
  };

  try {
    const opened = offerDeals.entries()[0]?.[1].open({
      civilization,
      offer,
      transport,
      send: (put) => {
        // One of their own in its place is a no to theirs, but only once it's been sent.
        transport.send('action', {
          name: 'MakeOffer',
          civilization,
          put,
          ...(offer === null ? {} : { instead: offer.id }),
        });
        done();
      },
      answer: (accept) => {
        answer(accept);
        done();
      },
    });

    if (opened === undefined) {
      return false;
    }

    closesWithGame(opened);
    closeWithView(opened);
    withTurn.keep(opened);

    return true;
  } catch (error) {
    console.error("A plugin's window for a deal couldn't be opened:", error);

    return false;
  }
};

// Asks the player what they say to an offer, in so many words. Leaving it for later sends nothing.
const askAbout = (
  offer: PutOffer,
  transport: Pick<Transport, 'send'>,
  answered: () => void = () => {}
): Opened => {
  const saying = sayingOf(offer),
    answer = (accept: boolean) => (): void => {
      transport.send('action', { name: 'AnswerOffer', id: offer.id, accept });
      answered();
    },
    opened = tell({
      title: saying?.heading ?? t('Offers.title'),
      text: saying?.text ?? [`${offerText(offer)}.`, t('Offers.lapses')],
      answers: [
        {
          label: saying?.accept ?? t('Offers.accept'),
          does: answer(true),
          // What a leader asks may cost the player something, and is put to them unasked: an Enter meant for something
          //  else mustn't grant it.
          onlyChosen: saying !== null,
        },
        { label: saying?.decline ?? t('Offers.decline'), does: answer(false) },
        { label: t('Offers.later'), cancel: true },
      ],
    });

  withTurn.keep(opened);

  return opened;
};

/**
 * Asks the player what they say to an offer, in its plugin's window where it's a whole deal, or in the game's own words
 *  where it has something to say of it. Leaving it for later sends nothing, and it lapses as their turn ends.
 */
export const answerOffer = (
  offer: PutOffer,
  transport: Transport,
  answered: () => void = () => {}
): void => {
  if (
    // A leader has said what it wants, and hears nothing but yes or no.
    sayingOf(offer) === null &&
    offer.deal !== null &&
    offer.deal !== undefined &&
    openDeal(offer.civilization, offer, transport, answered)
  ) {
    return;
  }

  askAbout(offer, transport, answered);
};

/**
 * Puts what leaders have come to the player with to them, one at a time, as their turn starts. Any they leave for later is
 *  among their actions until the turn ends. What another person offers waits there to be looked at.
 */
export const openSaidOffers = (
  offers: PutOffer[],
  transport: Pick<Transport, 'send'>
): void => {
  const [next, ...rest] = offers.filter(
    (offer) => stands(offer.id) && sayingOf(offer) !== null
  );

  if (next !== undefined) {
    askAbout(next, transport).on('close', () =>
      openSaidOffers(rest, transport)
    );
  }
};

/** Something that stands between the player and another civilization, or can be done about it: words, and a button's. */
export type OfferLine = {
  text: string | null;
  label: string;
  does: () => void;
};

// War on `civilization`, where the rules have it declared from the report. Asked about first, as there's no taking it back.
const warLine = (
  civilization: string,
  transport: Transport,
  changed: () => void
): OfferLine => ({
  text: null,
  label: t('DeclareWar.label'),
  does: () =>
    withTurn.keep(
      tell({
        title: t('DeclareWar.title'),
        text: plainText('DeclareWar.text', {
          nation: civilizationPlural(civilization),
        }),
        answers: [
          {
            label: t('DeclareWar.label'),
            does: (): void => {
              transport.send('action', { name: 'DeclareWar', civilization });
              changed();
            },
            // Not what the Enter that asked for it does, pressed again.
            onlyChosen: true,
          },
          { label: t('Offers.cancel'), cancel: true },
        ],
      })
    ),
});

/**
 * What the Intelligence Report says and does of offers with one civilization: theirs to answer, the player's own to take
 *  back, and what may be offered, where a person plays them; and war, where the rules have it declared there, whoever
 *  does. Nothing between the player's turns.
 */
export const offerLines = (
  { civilization, mayDeclareWar, offers }: IntelligenceRow,
  transport: Transport,
  // Once something's been done that the report doesn't show yet.
  changed: () => void
): OfferLine[] => {
  if (turnOver) {
    return [];
  }

  const war = mayDeclareWar ? [warLine(civilization, transport, changed)] : [];

  if (!offers) {
    return war;
  }

  const { breaks = {}, made, may, put } = offers,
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
            does: (): void => {
              if (stands(put.id)) {
                answerOffer({ ...put, civilization }, transport, changed);
              }
            },
          },
        ]),
    ...(made === null
      ? []
      : [
          {
            text: plainText('Offers.made', {
              nation,
              offered: offeredText(made),
            }),
            label: t('Offers.withdraw'),
            does: act({ name: 'WithdrawOffer', id: made.id }),
          },
        ]),
    // Offering what stands already would only put the same in its place.
    ...may
      .filter(
        (kind) =>
          made === null || made.kinds.some((another) => another !== kind)
      )
      .map((kind) => ({
        text: null,
        label: plainText('Offers.make', {
          offered: offeredText({ kinds: [kind] }),
        }),
        does: (): void => {
          const send = act({ name: 'MakeOffer', civilization, kind }),
            broken = breaks[kind] ?? [];

          if (broken.length === 0) {
            send();

            return;
          }

          withTurn.keep(
            tell({
              title: t('Offers.title'),
              text: plainText('Offers.breaks', {
                count: broken.length,
                nation,
                nations: localeProvider.list(broken.map(civilizationPlural)),
                offered: offeredText({ kinds: [kind] }),
              }),
              answers: [
                // Not what the Enter that asked for it does, pressed again.
                { label: t('Offers.send'), does: send, onlyChosen: true },
                { label: t('Offers.cancel'), cancel: true },
              ],
            })
          );
        },
      })),
    ...(offers.deals === true && offerDeals.entries().length > 0
      ? [
          {
            text: null,
            label: t(made === null ? 'Offers.make-deal' : 'Offers.change-deal'),
            does: (): void =>
              void openDeal(civilization, null, transport, changed),
          },
        ]
      : []),
    ...war,
  ];
};
