import type {
  ApproachItem,
  ApproachTold,
} from '@civ-clone/ui-protocol/approaches';
import type { GameScope } from '@civ-clone/ui-platform/lib/registry';
import type { OfferSaying } from '@civ-clone/ui-client/lib/offerSayings';
import type { PutOffer } from '@civ-clone/ui-client/lib/offerText';
import { advanceName } from '@civ-clone/ui-client/lib/advances';
import { civilizationPlural } from '@civ-clone/ui-client/lib/names';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { registerOfferSaying } from '@civ-clone/ui-client/lib/offerSayings';

// What leaders of Civilization IV come to the player with, in words: what they ask, and what comes of a refusal.

const nameOf: { [kind: string]: (name: string) => string } = {
  advance: advanceName,
  against: civilizationPlural,
  civic: (name) => plainText(`Civics.name.${name}`, { defaultValue: name }),
  religion: (name) =>
    plainText(`Religion.name.${name}`, { defaultValue: name }),
};

const itemText = (
  { amount, kind, name = '' }: ApproachItem,
  context?: 'ours'
): string =>
  plainText(`Civ4.approach.item.${kind}`, {
    defaultValue: nameOf[kind]?.(name) ?? kind,
    context,
    count: amount,
    name: nameOf[kind]?.(name) ?? name,
  });

const listOf = (items: ApproachItem[], context?: 'ours'): string =>
  localeProvider.list(items.map((item) => itemText(item, context)));

/** What a leader minds being refused, and so takes saying nothing for. */
const MINDED = [
  'AskForHelp',
  'CivicPressure',
  'DemandTribute',
  'JoinWar',
  'ReligionPressure',
  'StopTrading',
];

export const approachSaying = (offer: PutOffer): OfferSaying => {
  const { gives, wants, why } = offer.said as ApproachTold,
    anarchy = [...gives, ...wants].reduce(
      (most, item) => Math.max(most, item.anarchy ?? 0),
      0
    ),
    title = plainText(`Civ4.approach.${why}`, {
      nation: civilizationPlural(offer.civilization),
      gives: listOf(gives),
      wants: listOf(wants, 'ours'),
    }),
    isDemand = why === 'DemandTribute';

  return {
    heading: plainText('Civ4.approach.heading', {
      nation: civilizationPlural(offer.civilization),
    }),
    title,
    text: [
      `${title}.`,
      ...(anarchy > 0
        ? [plainText('Civ4.approach.anarchy', { count: anarchy })]
        : []),
      ...(isDemand ? [plainText('Civ4.approach.may-be-war')] : []),
      plainText(
        MINDED.includes(why) ? 'Civ4.approach.silence-refuses' : 'Offers.lapses'
      ),
    ],
    accept: plainText(isDemand ? 'Civ4.approach.give-in' : 'Offers.accept'),
    decline: plainText(
      MINDED.includes(why) ? 'Civ4.approach.refuse' : 'Offers.decline'
    ),
  };
};

export default (scope: GameScope): void =>
  registerOfferSaying(scope, 'civ4', approachSaying);
