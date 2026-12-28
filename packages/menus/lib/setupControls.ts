// The controls the game setup (#605) and the resume window (#608) share: a civilization or leader named for the
//  page, a select made of options whose text is set as text, so a name with a quote or a bracket is safe (#3), and
//  holding the setup while it switches games (#668).

import { elementId } from '@civ-clone/ui-widgets/lib/html';
import GameSetup, {
  RANDOM,
  SeatState,
} from '@civ-clone/ui-client/lib/gameSetup';
import { civilizationName } from '@civ-clone/ui-client/lib/names';
import { s } from '@dom111/element';
import { t } from 'i18next';

export { civilizationName, leaderName } from '@civ-clone/ui-client/lib/names';

export const option = (
  value: string,
  label: string,
  { disabled = false, selected = false } = {}
): HTMLOptionElement => {
  const element = document.createElement('option');

  element.value = value;
  element.textContent = label;
  element.disabled = disabled;
  element.selected = selected;

  return element;
};

export const select = (
  name: string,
  options: (HTMLOptionElement | HTMLOptGroupElement)[]
): HTMLSelectElement => {
  const element = s<HTMLSelectElement>(`<select name="${name}"></select>`);

  element.append(...options);

  return element;
};

/**
 * What a seat's civilization is chosen from: chance, then those it can have, one another seat has or the rules keep off
 *  the map shown but not to be picked. A city state's (#2299) are in two groups, those only ever one first.
 */
export const civilizationOptions = (
  setup: GameSetup,
  seat: SeatState
): (HTMLOptionElement | HTMLOptGroupElement)[] => {
  const taken = setup.taken(seat),
    ruledOut = setup.ruledOut(seat),
    options = setup.civilizationsFor(seat).map(({ name, cityStateOnly }) => ({
      cityStateOnly,
      element: option(name, civilizationName(name), {
        selected: seat.civilization === name,
        disabled: taken.has(name) || ruledOut.has(name),
      }),
    })),
    group = (key: string, only: boolean): HTMLOptGroupElement => {
      const element = document.createElement('optgroup');

      element.label = t(key);
      element.append(
        ...options
          .filter(({ cityStateOnly }) => Boolean(cityStateOnly) === only)
          .map(({ element }) => element)
      );

      return element;
    };

  return [
    option(RANDOM, t('GameSetup.random'), {
      selected: seat.civilization === RANDOM,
    }),
    ...(seat.cityState
      ? [
          group('GameSetup.city-states', true),
          group('GameSetup.civilizations', false),
        ]
      : options.map(({ element }) => element)),
  ];
};

// A click on a held checkbox or radio button (`holdInput`): the browser puts back what it had.
const refuse = (event: Event): void => event.preventDefault();

/** A table cell holding `children`, made rather than parsed: `s()` parses inside a `<div>`, which drops table parts. */
export const cell = (...children: Node[]): HTMLTableCellElement => {
  const element = document.createElement('td');

  element.append(...children);

  return element;
};

/**
 * Holds `input` as one that can't be changed as things stand, or lets it go again. It stays in the tab order, which a
 *  `disabled` one doesn't, so a screen reader still comes to it and reads what it's described by (#2043): a checkbox or
 *  a radio button takes no click, nor a key, which comes as one, and any other can only be read. With `why`, the line
 *  that says why it's held, that's what it's described by while it is; the line itself is the caller's to show.
 */
export const holdInput = (
  input: HTMLInputElement,
  held: boolean,
  why: HTMLElement | null = null
): void => {
  if (why !== null) {
    if (held) {
      input.setAttribute('aria-describedby', elementId(why));
    } else {
      input.removeAttribute('aria-describedby');
    }
  }

  if (held) {
    input.setAttribute('aria-disabled', 'true');
  } else {
    input.removeAttribute('aria-disabled');
  }

  if (['checkbox', 'radio'].includes(input.type)) {
    input.removeEventListener('click', refuse);

    if (held) {
      input.addEventListener('click', refuse);
    }

    return;
  }

  input.toggleAttribute('readonly', held);
};

/**
 * Holds every control in `root` but its title bar's (Close) while the setup switches games (#668): nothing it sends
 *  would reach the worker it was made for.
 */
export const holdControls = (root: Element): void =>
  root
    .querySelectorAll<
      | HTMLButtonElement
      | HTMLInputElement
      | HTMLSelectElement
      | HTMLTextAreaElement
    >('button, input, select, textarea')
    .forEach((control) => {
      if (control.closest('header') === null) {
        control.disabled = true;
      }
    });
