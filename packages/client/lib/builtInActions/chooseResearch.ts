import { PlayerAction, PlayerResearch } from '@civ-clone/ui-protocol/types';
import { PlayerActionBehaviourContext } from '.';
import { advanceName, held, researchClearedLabel } from '../advances';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { ChoiceList, ListRow, openChoice } from '../choiceList';
import { researchPerTurn } from '../playerYields';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
import { turnsAt } from '../cityTurns';

// The research choice open now, if any.
let open: { list: ChoiceList | null } | null = null;

/**
 * Asks which advance to research next, each with the turns it would take `player`, where that's known. Asked again
 *  while it's open, it closes the one open first, unanswered, so there's only ever one, which answers whoever asked
 *  last.
 */
export const chooseResearch = (
  { value }: PlayerAction,
  { transport, player, complete }: PlayerActionBehaviourContext
): void => {
  open?.list?.close();

  // Until it's answered or closed. One that fails to open has no list to close.
  const asking: { list: ChoiceList | null } = { list: null },
    closed = (): void => {
      if (open === asking) {
        open = null;
      }
    };

  open = asking;

  const playerResearch = value as PlayerResearch,
    // Each at its own rate, as research can count for more toward some advances than others (#174).
    turns = (advance: string): number | null => {
      const cost = playerResearch.costs?.[advance];

      if (player === undefined || cost === undefined) {
        return null;
      }

      return turnsAt(
        {
          ...playerResearch,
          cost: {
            ...playerResearch.cost,
            value: cost,
          },
        },
        researchPerTurn(player.cities, playerResearch, advance)
      );
    },
    cleared = researchClearedLabel(playerResearch),
    rows: ListRow[] = (playerResearch.offered ?? playerResearch.available).map(
      ({ _: advance }) => {
        const name = advanceName(advance, held(playerResearch, advance) + 1),
          cost = playerResearch.costs?.[advance],
          left = turns(advance);

        return {
          value: advance,
          label: name,
          facts: [
            ...(cost === undefined
              ? []
              : [
                  {
                    yield: 'Research',
                    label: t('ChoiceWindow.Research.cost'),
                    value: localeProvider.number(cost),
                  },
                ]),
            ...(left === null
              ? []
              : [
                  {
                    label: t('ChoiceWindow.turns'),
                    value: t('Progress.turns', { count: left }),
                  },
                ]),
          ],
          primary: plainText('ChoiceWindow.Research.research', {
            advance: name,
          }),
        };
      }
    );

  const list = openChoice(
    t('Actions.ChooseResearch.title'),
    rows,
    (selection) => {
      if (!selection) {
        return;
      }

      transport.send('action', {
        name: 'ChooseResearch',
        id: playerResearch.id,
        chosen: selection,
      });

      closed();
      complete();
    },
    {
      // What was just researched, when that's why it has opened (#726), above the question.
      intro: [
        ...(cleared === null ? [] : [{ text: cleared }]),
        { text: t('Actions.ChooseResearch.body') },
      ],
      classes: ['choose-research'],
      // What the advance needs and leads to (#183).
      entries: { transport, kinds: ['advance'] },
      plainLabel: ({ value, label }) => {
        const left = turns(value);

        return left === null
          ? label
          : t('Actions.ChooseResearch.choice', {
              advance: label,
              turns: left,
            });
      },
    }
  );

  asking.list = list;

  // Answered as it opened, having one row, or once it's closed: another can open.
  if (list.autoChosen()) {
    closed();

    return;
  }

  list.on('close', closed);
};

export default chooseResearch;
