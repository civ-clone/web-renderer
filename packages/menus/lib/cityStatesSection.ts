// How many city states a new game has (#2299), and which: a number of its own beside the civilizations' seats, and, folded
//  beneath it, a row for each, all left to chance until one is chosen. Both interfaces' game setups draw it, each with its
//  own buttons.

import GameSetup, {
  RANDOM,
  SeatState,
} from '@civ-clone/ui-client/lib/gameSetup';
import {
  cell,
  civilizationOptions,
  leaderName,
  option,
  select,
} from './setupControls';
import { cityStateTypeName } from '@civ-clone/ui-client/lib/names';
import { t } from 'i18next';

export type CityStatesSection = {
  element: HTMLElement;
  /** Draws it again, once the setup has changed. */
  render: () => void;
};

export type CityStatesLook = {
  /** A button to have one more or fewer, showing `sign`, which `title` says in words. */
  stepButton: (sign: string, title: string) => HTMLButtonElement;
  /** The table's class, and a row's button to remove it. */
  tableClass: string;
  removeButton: (title: string) => HTMLButtonElement;
  /** What a row's choice of civilization is shown in. */
  civilization?: (
    setup: GameSetup,
    seat: SeatState,
    choice: HTMLSelectElement
  ) => HTMLElement;
};

/**
 * The section for `setup`'s city states, or null for rules that have none. `changed` is told when anything in it is
 *  changed that the other seats, or this section, show: it renders them.
 */
export const cityStatesSection = (
  setup: GameSetup,
  look: CityStatesLook,
  changed: () => void
): CityStatesSection | null => {
  if (!setup.offersCityStates()) {
    return null;
  }

  const make = <K extends keyof HTMLElementTagNameMap>(
      name: K,
      className: string,
      ...children: (Node | string)[]
    ): HTMLElementTagNameMap[K] => {
      const element = document.createElement(name);

      element.className = className;
      element.append(...children);

      return element;
    },
    step = (sign: string, key: string, by: number): HTMLButtonElement => {
      const element = look.stepButton(sign, t(key));

      // The sign alone isn't a name.
      element.setAttribute('aria-label', t(key));

      element.addEventListener('click', () => {
        setup.chooseCityStates(setup.cityStates().length + by);
        changed();
      });

      return element;
    },
    fewer = step('−', 'GameSetup.fewer-city-states', -1),
    more = step('+', 'GameSetup.more-city-states', 1),
    // Said aloud as it changes: an `<output>` is a live region.
    count = make('output', 'game-setup-count'),
    body = document.createElement('tbody'),
    hasTypes = setup.cityStateTypes().length > 0,
    hasAIs = setup.data.aiClients.length > 1,
    headings = make(
      'tr',
      '',
      ...[
        '',
        ...(hasTypes ? ['GameSetup.city-state-type'] : []),
        'GameSetup.civilization',
        'GameSetup.leader',
        ...(hasAIs ? ['GameSetup.ai'] : []),
        '',
      ].map((key) => {
        const heading = document.createElement('th');

        heading.scope = 'col';
        heading.textContent = key ? t(key) : '';

        return heading;
      })
    ),
    head = document.createElement('thead'),
    table = make('table', look.tableClass, head, body),
    details = make(
      'details',
      'game-setup-choose-city-states',
      make('summary', '', t('GameSetup.choose-city-states')),
      make('div', 'game-setup-city-states-table', table)
    ),
    stepper = make('div', 'game-setup-stepper', fewer, count, more),
    element = make(
      'section',
      'game-setup-city-states',
      make(
        'div',
        'game-setup-city-states-heading',
        make('h4', '', t('GameSetup.city-states')),
        stepper
      ),
      details
    );

  head.append(headings);
  stepper.setAttribute('role', 'group');
  stepper.setAttribute('aria-label', t('GameSetup.city-states'));

  const row = (seat: SeatState, index: number): HTMLTableRowElement => {
      const number = index + 1,
        civilization = setup.civilization(seat),
        leaders = civilization?.leaders ?? [],
        type = select('cityStateType', [
          option(RANDOM, t('GameSetup.city-state-type-random')),
          ...setup
            .cityStateTypes()
            .map((name) => option(name, cityStateTypeName(name))),
        ]),
        nation = select('civilization', civilizationOptions(setup, seat)),
        leader = select('leader', [
          option(RANDOM, t('GameSetup.random'), {
            selected: seat.leader === RANDOM,
          }),
          ...leaders.map((name) =>
            option(name, leaderName(name), { selected: seat.leader === name })
          ),
        ]),
        ai = select(
          'ai',
          setup.data.aiClients.map((name) =>
            option(name, name, { selected: seat.ai === name })
          )
        ),
        remove = look.removeButton(t('GameSetup.remove-city-state')),
        heading = document.createElement('th'),
        line = document.createElement('tr');

      type.value = seat.cityStateType ?? RANDOM;
      leader.hidden = civilization === null;
      // Named, as the row's other controls are, for the focus to come back to it once the rows are drawn again.
      remove.name = 'remove';

      (
        [
          [type, 'GameSetup.city-state-type'],
          [nation, 'GameSetup.civilization'],
          [leader, 'GameSetup.leader'],
          [ai, 'GameSetup.ai'],
          [remove, 'GameSetup.remove-city-state'],
        ] as [HTMLElement, string][]
      ).forEach(([control, key]) =>
        control.setAttribute(
          'aria-label',
          t('GameSetup.city-state-control', { control: t(key), number })
        )
      );

      type.addEventListener('change', () => {
        seat.cityStateType = type.value;
      });
      nation.addEventListener('change', () => {
        setup.setCivilization(seat, nation.value);
        changed();
      });
      leader.addEventListener('change', () => {
        seat.leader = leader.value;
      });
      ai.addEventListener('change', () => {
        seat.ai = ai.value;
      });
      remove.addEventListener('click', () => {
        setup.removeSeat(setup.seats.indexOf(seat));
        changed();
      });

      heading.scope = 'row';
      heading.textContent = String(number);
      line.append(
        heading,
        ...(hasTypes ? [cell(type)] : []),
        cell(look.civilization?.(setup, seat, nation) ?? nation),
        cell(leader),
        ...(hasAIs ? [cell(ai)] : []),
        cell(remove)
      );

      return line;
    },
    render = (): void => {
      const seats = setup.cityStates(),
        active = document.activeElement,
        focused =
          active !== null && body.contains(active)
            ? {
                index: Array.from(body.children).indexOf(active.closest('tr')!),
                name: active.getAttribute('name'),
              }
            : null;

      count.textContent = String(seats.length);
      fewer.disabled = seats.length === 0;
      more.disabled = seats.length >= setup.maxCityStates();

      // The keyboard isn't left on one that has just been disabled.
      if (active === fewer && fewer.disabled) {
        more.focus();
      } else if (active === more && more.disabled) {
        fewer.focus();
      }

      // Which they are is asked only of a game made here (#165).
      details.hidden = seats.length === 0 || setup.madeElsewhere();

      // Only what's shown: there can be two dozen, each with every civilization to choose from.
      body.replaceChildren(...(details.open ? seats.map(row) : []));

      // The rows are new, so the focus goes back to the same control in the same row, or in the last.
      if (focused !== null) {
        const again =
          body.children[Math.min(focused.index, body.children.length - 1)];

        (
          again?.querySelector<HTMLElement>(`[name="${focused.name}"]`) ?? more
        ).focus();
      }
    };

  details.addEventListener('toggle', render);

  return { element, render };
};

export default cityStatesSection;
