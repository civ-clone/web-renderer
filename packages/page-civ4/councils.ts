import { City, Player } from '@civ-clone/ui-protocol/types';
import { cityNameText } from '@civ-clone/ui-client/components/lib/city';
import { civilizationPlural } from '@civ-clone/ui-client/lib/names';
import type { GameScope } from '@civ-clone/ui-platform/lib/registry';
import i18next from 'i18next';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { registerChoiceSaying } from '@civ-clone/ui-client/lib/choiceSayings';

// What the United Nations and the Apostolic Palace ask of a person: what they say to a motion, and, heading one, what's
//  to be put to it.

/** A motion as it's sent: what there is to vote on, and whom or what it's about. */
export type SentMotion = {
  kind: string;
  council: string;
  player: Player | null;
  other: Player | null;
  city: City | null;
};

/** What a council that's asking for a vote says of it. */
type Asked = {
  council: string;
  motion: SentMotion;
  needed: number;
  possible: number;
  votes: number;
};

const nation = (player: Player | null): string =>
    player === null ? '' : civilizationPlural(player.civilization._),
  isPlayer = (value: unknown): value is Player =>
    typeof value === 'object' && value !== null && 'civilization' in value;

/** The same thing has a name of its own in each council: what it is goes by what they have in common. */
const kindOf = (kind: string): string => kind.replace(/^Un(?=[A-Z])/, '');

/** `motion` in a few words: "War on the Aztecs". */
export const motionText = ({ city, kind, other, player }: SentMotion): string =>
  plainText(`Civ4.council.motion.${kindOf(kind)}`, {
    // What everybody would govern by.
    defaultValue: plainText('Civ4.council.motion.civic', {
      civic: plainText(`Civics.name.${kind}`, { defaultValue: kind }),
    }),
    city: city === null ? '' : cityNameText(city),
    nation: nation(player),
    other: nation(other),
  });

export const councilName = (council: string): string =>
  plainText(`Civ4.council.name.${council}`, { defaultValue: council });

const voteSaying = {
    title: (data: unknown): string => councilName((data as Asked).council),
    body: (data: unknown): string => {
      const { motion, needed, possible, votes } = data as Asked;

      return [
        plainText(`Civ4.council.vote.${kindOf(motion.kind)}`, {
          defaultValue: plainText('Civ4.council.vote.motion', {
            motion: motionText(motion),
          }),
        }),
        plainText('Civ4.council.vote.count', {
          count: votes,
          needed,
          possible,
        }),
      ].join(' ');
    },
    choice: (value: unknown): string =>
      isPlayer(value)
        ? plainText('Civ4.council.choice.nation', { nation: nation(value) })
        : plainText(`Civ4.council.choice.${String(value)}`),
    primary: (value: unknown): string =>
      isPlayer(value)
        ? plainText('Civ4.council.cast.nation', { nation: nation(value) })
        : plainText(`Civ4.council.cast.${String(value)}`),
  },
  proposeSaying = {
    title: (data: unknown): string =>
      councilName((data as { council: string }).council),
    body: (data: unknown): string => {
      const { council, inForce } = data as {
        council: string;
        inForce: string[];
      };

      return [
        plainText('Civ4.council.propose.body', {
          council: councilName(council),
        }),
        // Voted on again and lost, what's in force is at an end.
        ...(inForce.length > 0
          ? [plainText('Civ4.council.propose.in-force')]
          : []),
      ].join(' ');
    },
    choice: (value: unknown, data: unknown): string =>
      value === null
        ? plainText('Civ4.council.propose.nothing')
        : plainText('Civ4.council.propose.choice', {
            context: (data as { inForce: string[] }).inForce.includes(
              (value as SentMotion).kind
            )
              ? 'again'
              : undefined,
            motion: motionText(value as SentMotion),
          }),
    primary: (value: unknown): string =>
      plainText(
        `Civ4.council.propose.${value === null ? 'put-nothing' : 'put'}`
      ),
  };

export const councils = (scope: GameScope): void => {
  // For the notices of what came of it: `{{- motion, councilMotion}}`.
  i18next.services.formatter?.add('councilMotion', motionText);
  i18next.services.formatter?.add(
    'councilNations',
    (players: Player[]): string => localeProvider.list(players.map(nation))
  );
  registerChoiceSaying(scope, 'council.vote', voteSaying);
  registerChoiceSaying(scope, 'council.propose', proposeSaying);
};

export default councils;
