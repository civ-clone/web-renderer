// What a list the engine asks the player to choose from says and offers (#2183), for any interface to show: a step of the
//  talks, or a plain list, with Random among the civilizations (#15) and the difficulty levels labelled and preselected
//  (#173). No page is needed, and nothing is sent: `ChoiceHandler` shows it and sends the answer.

import {
  Interactions,
  Negotiation,
  Player,
} from '@civ-clone/ui-protocol/types';
import {
  chooseFromListBody,
  chooseFromListChoice,
  chooseFromListTitle,
} from './chooseFromList';
import {
  difficultyLabels,
  difficultyName,
  preselectedDifficulty,
} from './difficulty';
import { sayingFor } from './choiceSayings';
import { speakerOf } from './interactionLabels';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';

/** A list as the engine sends it. */
export type ChoiceRequest = {
  key: string;
  data?: unknown;
  choices: readonly { id: string; value: unknown }[];
};

/** One of a list's rows: what it's called, what choosing it gives back, and what the button says with it chosen. */
export type ChoiceModelRow = { label: string; value: string; primary: string };

/** A step of the talks: what's been said, and the player whose answers these are, where they're all one player's. */
export type TalksModel = {
  kind: 'talks';
  title: string;
  negotiation: Negotiation | null;
  us: Player | null;
};

export type ListModel = {
  kind: 'list';
  title: string;
  body: string;
  rows: ChoiceModelRow[];
  /** The row chosen as it opens, or null for the first. */
  preselected: string | null;
  /** Whether its rows are advances, which can be described as the Civilopedia does, and which one a row is. */
  offersAdvances: boolean;
  advanceOf(value: string): string | null;
  /** The difficulty level a row is, by its value, to be remembered for the next game: null for any other. */
  difficultyOf(value: string): string | null;
  /** The choice to send for a row: its own, or one of those offered for Random. */
  answer(value: string): string;
};

export type ChoiceModel = TalksModel | ListModel;

const TALKS = 'negotiation.next-step',
  // Picked on the page, among the choices offered (#15). Not a valid choice id, so it can't collide with one.
  RANDOM = '@random',
  // The lists whose choices are advances.
  ADVANCES = [
    'capture-city.steal-advance',
    'diplomacy.exchange-knowledge',
    'research.free-advance',
  ],
  nameOf = (value: unknown): string => (value as { _: string })._;

/** Whether the list `key` is part of the talks: a step, or a choice made along the way (an advance to exchange). */
export const isTalks = (key: string): boolean =>
  key === TALKS || key.startsWith('diplomacy.');

// They are whoever their answers are by. A step whose answers aren't all by one player can't say which is theirs, so it
//  names everyone (#751).
const usIn = (choices: ChoiceRequest['choices']): Player | null => {
  const speakers = choices.map(({ value }) => speakerOf(value as Interactions)),
    [first] = speakers;

  return first?.id !== undefined &&
    speakers.every((speaker) => speaker?.id === first.id)
    ? first
    : null;
};

/** What to show for a list. `random` gives a number from 0 up to 1, as `Math.random` does. */
export const choiceModel = (
  { choices, data, key }: ChoiceRequest,
  random: () => number = () => Math.random()
): ChoiceModel => {
  const title = chooseFromListTitle(key, data);

  if (key === TALKS) {
    return {
      kind: 'talks',
      title,
      negotiation: (data ?? null) as Negotiation | null,
      us: usIn(choices),
    };
  }

  const offersAdvances = ADVANCES.includes(key),
    offerRandom = key === 'choose-civilization' && choices.length > 1,
    // A save from before there were levels (#173), being fixed: labelled and preselected as the new game menu does it.
    //  The engine sends the levels easiest first.
    levels =
      key === 'choose-difficulty'
        ? choices.map(({ value }, level) => ({ name: nameOf(value), level }))
        : null,
    levelLabels = levels && difficultyLabels(levels),
    preselected = levels && preselectedDifficulty(levels),
    valueOf = (id: string): unknown =>
      choices.find((choice) => choice.id === id)?.value ?? null,
    nameFor = (id: string): string | null => {
      const value = valueOf(id);

      return value === null ? null : nameOf(value);
    };

  return {
    kind: 'list',
    title,
    body: chooseFromListBody(key, data),
    rows: [
      ...(offerRandom
        ? [
            {
              label: t(`ChooseFromList.${key}.random`),
              value: RANDOM,
              primary: t(`ChoiceWindow.ChooseFromList.${key}.random`),
            },
          ]
        : []),
      ...choices.map(({ id, value }, index) => {
        const label =
          levelLabels?.[index]?.label ?? chooseFromListChoice(key, value, data);

        return {
          label,
          value: id,
          primary: sayingFor(
            key,
            (saying) => saying.primary?.(value, data),
            () =>
              plainText(`ChoiceWindow.ChooseFromList.${key}.primary`, {
                // "Play at Prince level", "Play as the Romans".
                choice: levels
                  ? difficultyName(nameOf(value))
                  : key === 'choose-civilization'
                  ? t('Generic.civilization-name.plural', {
                      civilization: nameOf(value),
                    })
                  : label,
                defaultValue: t('ChoiceWindow.choose'),
              })
          ),
        };
      }),
    ],
    preselected:
      levels === null
        ? null
        : choices.find(({ value }) => nameOf(value) === preselected)?.id ??
          null,
    offersAdvances,
    advanceOf: (id) => (offersAdvances ? nameFor(id) : null),
    difficultyOf: (id) => (levels === null ? null : nameFor(id)),
    answer: (id) =>
      offerRandom && id === RANDOM
        ? choices[Math.floor(random() * choices.length)]!.id
        : id,
  };
};

export default choiceModel;
