import ChoiceWindow from '@civ-clone/ui-component-choice-window/ChoiceWindow';
import { OpenChoice } from '@civ-clone/ui-hud/components/choiceList';
import entryDetails from './choiceDetails';
import listLines from '@civ-clone/ui-hud/components/lib/listLines';
import { s } from '@dom111/element';
import { yieldIcon } from '@civ-clone/ui-city/components/lib/cityYields';

const paragraph = (text: string): HTMLElement => {
  const element = s('<p></p>');

  element.textContent = text;

  return element;
};

/** A list of plain rows in the choice window (#745): its pictures and the pane beside it drawn from what the list says. */
export const choiceWindowList: OpenChoice = (
  title,
  rows,
  onChoose,
  {
    intro = null,
    chosen = null,
    canClose = true,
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
      intro:
        intro === null || intro === ''
          ? null
          : typeof intro === 'string'
          ? paragraph(intro)
          : listLines(intro),
    }
  );

export default choiceWindowList;
