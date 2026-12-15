import {
  ShownUnitDetail,
  UnitDetailIcon,
  UnitDetailValue,
  unitDetailFailed,
} from '@civ-clone/ui-client/lib/unitDetailRows';
import { spriteIcon } from '@civ-clone/ui-city/components/lib/cityYields';

// One icon of a line's row of them: the interface's sprite, or its initial where the art has none, named by its tooltip
//  and, for a screen reader, in words beside it, as the picture is decorative.
const detailIcon = ({
  sprite,
  label,
  initial,
}: UnitDetailIcon): HTMLElement => {
  const icon = document.createElement('span'),
    name = document.createElement('span');

  icon.className = 'unit-detail-icon';
  icon.title = label;
  name.className = 'visually-hidden';
  name.textContent = label;
  icon.append(
    spriteIcon(
      sprite,
      initial ?? (Array.from(label)[0]?.toLocaleUpperCase() || '?')
    ),
    name
  );

  return icon;
};

// A line's figure in `figure`: its words, the plugin's own node, or its row of icons.
const showValue = (figure: HTMLElement, value: UnitDetailValue): void => {
  if (typeof value === 'string') {
    figure.textContent = value;

    return;
  }

  if (Array.isArray(value)) {
    figure.classList.add('unit-detail-icons');
    // Each name said apart from the next, for a screen reader, which reads the hidden names as one run of text.
    figure.append(
      ...value.flatMap((icon, index) =>
        index === 0
          ? [detailIcon(icon)]
          : [document.createTextNode(' '), detailIcon(icon)]
      )
    );

    return;
  }

  figure.append(value);
};

/**
 * A unit's lines (`unitDetailsFor`) as a list of terms and their figures (`<dl>`), with `className` on it and on each
 *  line (`-row` after it), or `null` when it has none. A figure is the line's words, the node it gave, or its icons in a
 *  row (`unit-detail-icons`), each with its name as its tooltip.
 */
export const unitDetailsList = (
  details: ShownUnitDetail[],
  className: string
): HTMLElement | null => {
  if (details.length === 0) {
    return null;
  }

  const list = document.createElement('dl');

  list.className = className;

  details.forEach(({ id, label, value }) => {
    const row = document.createElement('div'),
      term = document.createElement('dt'),
      figure = document.createElement('dd');

    row.className = `${className}-row`;
    row.dataset.detail = id;
    term.textContent = label;
    // A plugin's node that can't be put in a list fails alone, as a line that throws does, and is logged once.
    try {
      showValue(figure, value);
    } catch (error) {
      unitDetailFailed(`${id}:shown`, error, `${id}'s line couldn't be shown:`);

      return;
    }

    row.append(term, figure);
    list.append(row);
  });

  return list;
};

export default unitDetailsList;
