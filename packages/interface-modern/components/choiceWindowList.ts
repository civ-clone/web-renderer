import ChoiceWindow from '@civ-clone/ui-component-choice-window/ChoiceWindow';
import { OpenChoice } from '@civ-clone/ui-client/lib/choiceList';
import entryDetails from './choiceDetails';
import { listIntro } from '@civ-clone/ui-hud/components/lib/listLines';
import { yieldIcon } from '@civ-clone/ui-city/components/lib/cityYields';

/** A list of plain rows in the choice window (#745): its pictures and the pane beside it drawn from what the list says. */
export const choiceWindowList: OpenChoice = (
  title,
  rows,
  onChoose,
  {
    intro = null,
    chosen = null,
    canClose = true,
    autoChooseSingle = true,
    modal = false,
    classes = [],
    entries = null,
  } = {}
) =>
  new ChoiceWindow(
    title,
    rows.map(({ facts = [], ...row }) => ({
      ...row,
      facts: facts.map(({ yield: amountOf, ...fact }) => ({
        ...fact,
        ...(amountOf === undefined ? {} : { icon: () => yieldIcon(amountOf) }),
      })),
    })),
    onChoose,
    {
      canClose,
      autoChooseSingle,
      modal,
      chosen,
      classes,
      describe:
        entries === null
          ? null
          : ({ value }) => {
              const { transport, kinds, nameOf } = entries,
                name = nameOf ? nameOf(value) : value;

              return name === null
                ? null
                : entryDetails(transport, name, kinds);
            },
      intro: intro === null || intro === '' ? null : listIntro(intro),
    }
  );

export default choiceWindowList;
