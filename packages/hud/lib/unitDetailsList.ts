import { ShownUnitDetail } from '@civ-clone/ui-client/lib/unitDetailRows';

/**
 * A unit's lines (`unitDetailsFor`) as a list of terms and their figures (`<dl>`), with `className` on it and on each line (`-row` after
 *  it), or `null` when it has none.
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
    figure.textContent = value;
    row.append(term, figure);
    list.append(row);
  });

  return list;
};

export default unitDetailsList;
