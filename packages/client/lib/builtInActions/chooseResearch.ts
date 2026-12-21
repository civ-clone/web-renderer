import { PlayerAction, PlayerResearch } from '@civ-clone/ui-protocol/types';
import { PlayerActionBehaviourContext } from '.';
import { advanceName, held, researchClearedLabel } from '../advances';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { ChoiceList, ListRow, openChoice } from '../choiceList';
import { researchPerTurn } from '../playerYields';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
import { turnsAt } from '../cityTurns';

// The research choice open now, and what's to be told once it's answered: each that asked for it while it was open.
let open: { completes: (() => void)[] } | null = null;

/**
 * Asks which advance to research next, each with the turns it would take `player`, where that's known. While it's
 *  open, asking again opens no second one: the one open answers for both.
 */
export const chooseResearch = (
  { value }: PlayerAction,
  { transport, player, complete }: PlayerActionBehaviourContext
): void => {
  if (open !== null) {
    open.completes.push(complete);

    return;
  }

  const asking: { completes: (() => void)[] } = { completes: [complete] },
    closed = (): void => {
      if (open === asking) {
        open = null;
      }
    };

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

  let list: ChoiceList;

  open = asking;

  // One that fails to open leaves none open.
  try {
    list = openChoice(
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
        asking.completes.splice(0).forEach((answered) => answered());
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
  } catch (error) {
    closed();

    throw error;
  }

  // Answered as it opened, having one row, or once it's closed: another can open.
  if (list.autoChosen()) {
    closed();

    return;
  }

  list.on('close', closed);
};

export default chooseResearch;
