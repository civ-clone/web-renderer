import { PlayerAction, PlayerResearch } from '@civ-clone/ui-protocol/types';
import { ChoiceRow } from '@civ-clone/ui-component-choice-window/ChoiceWindow';
import { PlayerActionBehaviourContext } from '../playerActionBehaviours';
import {
  advanceName,
  held,
  researchClearedLabel,
} from '@civ-clone/ui-client/lib/advances';
import entryDetails from '../../components/lib/choiceDetails';
import { instance as localeProvider } from '@civ-clone/ui-platform/LocaleProvider';
import { openChoice } from '../../components/choiceList';
import { researchPerTurn } from '@civ-clone/ui-client/lib/playerYields';
import { s } from '@dom111/element';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';
import {
  turnsAt,
  yieldIcon,
} from '@civ-clone/ui-city/components/lib/cityYields';

/** Asks which advance to research next, each with the turns it would take `player`, where that's known. */
export const chooseResearch = (
  { value }: PlayerAction,
  { transport, player, complete }: PlayerActionBehaviourContext
): void => {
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
    rows: ChoiceRow[] = (
      playerResearch.offered ?? playerResearch.available
    ).map(({ _: advance }) => {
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
                  icon: () => yieldIcon('Research'),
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
    });

  openChoice(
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

      complete();
    },
    {
      // What was just researched, when that's why it has opened (#726), above the question.
      intro: (() => {
        const body = s('<div></div>'),
          cleared = researchClearedLabel(playerResearch),
          question = s('<p></p>');

        if (cleared !== null) {
          const reason = s('<p class="research-cleared"></p>');

          reason.textContent = cleared;
          body.append(reason);
        }

        question.textContent = t('Actions.ChooseResearch.body');
        body.append(question);

        return body;
      })(),
      classes: ['choose-research'],
      // What the advance needs and leads to (#183).
      describe: ({ value }) => entryDetails(transport, value, ['advance']),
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
};

export default chooseResearch;
