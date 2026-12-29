// The controls the game setup (#605) and the resume window (#608) share: a civilization or leader named for the
//  page, a select made of options whose text is set as text, so a name with a quote or a bracket is safe (#3), and
//  holding the setup while it switches games (#668).

import { elementId } from '@civ-clone/ui-widgets/lib/html';
import GameSetup, {
  RANDOM,
  SeatState,
} from '@civ-clone/ui-client/lib/gameSetup';
import { civilizationName } from '@civ-clone/ui-client/lib/names';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';
import {
  personalityCode,
  personalityFromCode,
} from '@civ-clone/ui-client/lib/personalityCode';
import plainText from '@civ-clone/ui-platform/lib/plainText';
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
 * A select for each choice the rules offer about the world, chance first, with its label, for a setup to lay out. None
 *  for rules that leave the land to the page.
 */
export const worldChoiceSelects = (
  setup: GameSetup
): { label: string; control: HTMLSelectElement }[] =>
  setup.worldChoices().map(({ key, values }) => {
    const label = (name: string): string =>
        t(`WorldChoice.${key}.${name}`, { defaultValue: name, ns: 'world' }),
      picked = setup.worldChoicesPicked[key] ?? RANDOM,
      control = select(key, [
        option(RANDOM, t('GameSetup.random'), { selected: picked === RANDOM }),
        ...values.map((value) =>
          option(value.key, label(value.key), {
            selected: picked === value.key,
          })
        ),
      ]);

    control.addEventListener('change', () =>
      setup.pickWorldChoice(key, control.value)
    );

    return {
      label: t(`WorldChoice.${key}.name`, { defaultValue: key, ns: 'world' }),
      control,
    };
  });

/**
 * Holds `control`, a select of the world's, while the map settles it, described by `why`, or lets it go again. It's
 *  disabled, as the grid is, since a select has no way to be only read.
 */
export const holdSelect = (
  control: HTMLSelectElement,
  held: boolean,
  why: HTMLElement
): void => {
  control.disabled = held;

  if (held) {
    control.setAttribute('aria-describedby', elementId(why));
  } else {
    control.removeAttribute('aria-describedby');
  }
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

// The seats whose dials are open, which stay open while the seats are drawn again.
const personalityOpen = new WeakSet<SeatState>();

// Where each was last said to stand left alone, for its dials to be drawn there at once when they're drawn again.
const lastStanding = new WeakMap<SeatState, { [scale: string]: number }>();

/** Whether `seat`'s dials are open: what it stands on left alone is asked again when its leader changes. */
export const showsPersonality = (setup: GameSetup, seat: SeatState): boolean =>
  personalityOpen.has(seat) && setup.hasPersonality(seat);

// A dial has five steps either side of the middle, and a place is a whole number of them.
const STEPS = 5;

// A scale's name, and what each of its ends is called: its own words where it has them, and otherwise less and more
//  of what it's named for.
const scaleLabels = (
  scale: string
): { name: string; low: string; high: string } => ({
  name: t(`Personality.${scale}`, {
    defaultValue: scale.replace(/Scale$/, ''),
  }),
  low: t(`Personality.${scale}-low`, { defaultValue: t('Personality.less') }),
  high: t(`Personality.${scale}-high`, {
    defaultValue: t('Personality.more'),
  }),
});

/**
 * A computer seat's personality (civ-clone/web-renderer#2361): the button that opens its dials, for the seat's row,
 *  and the row of dials under it while they're open. Neither, for a seat that can't have one.
 *
 * A dial left alone isn't the same as one set where it would stand anyway, so each is one or the other: left alone, it
 *  shows where the seat would stand, as the worker says, and moving it sets it. `redraw` draws the seats again.
 */
export const personalityControls = (
  setup: GameSetup,
  transport: Parameters<GameSetup['standing']>[0],
  seat: SeatState,
  number: number,
  columns: number,
  redraw: () => void
): { toggle: HTMLButtonElement | null; row: HTMLTableRowElement | null } => {
  if (!setup.hasPersonality(seat)) {
    // Closed with it: a seat that can have one again starts with its dials shut.
    personalityOpen.delete(seat);
    lastStanding.delete(seat);

    return { toggle: null, row: null };
  }

  const open = personalityOpen.has(seat),
    toggle = s<HTMLButtonElement>(
      `<button type="button" name="personality" class="btn-icon setup-personality-toggle" title="${t(
        'GameSetup.personality'
      )}" aria-label="${t(
        'GameSetup.personality'
      )} ${number}" aria-expanded="${open}">${glyph('dials')}</button>`
    ),
    // The seat's places as a code (#2361), where that's shown: kept to what the dials say.
    code = setup.personalityCodes()
      ? s<HTMLInputElement>(
          '<input type="text" name="personality-code" spellcheck="false" autocomplete="off">'
        )
      : null,
    codeProblem = s('<span class="problem" role="status"></span>'),
    // Marked while the seat stands anywhere of its own.
    mark = (): void => {
      toggle.toggleAttribute(
        'data-set',
        Object.keys(setup.personality(seat)).length > 0
      );

      if (code !== null) {
        code.value = personalityCode(
          setup.personality(seat),
          setup.leaderScales(),
          STEPS
        );
        code.removeAttribute('aria-invalid');
        codeProblem.textContent = '';
      }
    };

  mark();

  toggle.addEventListener('click', () => {
    if (open) {
      personalityOpen.delete(seat);
    } else {
      personalityOpen.add(seat);
    }

    redraw();
  });

  if (!open) {
    return { toggle, row: null };
  }

  const groups = setup.leaderScaleGroups(),
    dials = groups.flat().map((scale) => {
      const { name, low, high } = scaleLabels(scale),
        input = s<HTMLInputElement>(
          `<input type="range" name="place-${scale}" min="${-STEPS}" max="${STEPS}" step="1">`
        ),
        reset = s<HTMLButtonElement>(
          `<button type="button" name="reset-${scale}" class="btn-icon setup-personality-reset" title="${t(
            'GameSetup.personality-leave'
          )}">${glyph('undo')}</button>`
        ),
        label = s<HTMLLabelElement>(
          `<label for="${elementId(input)}"></label>`
        ),
        lowEnd = s('<span class="low"></span>'),
        highEnd = s('<span class="high"></span>'),
        element = s(
          `<div class="setup-personality-dial" data-scale="${scale}"></div>`,
          label,
          lowEnd,
          input,
          highEnd,
          reset
        ),
        // How far from the middle, and towards which end, in words.
        towards = (steps: number): string =>
          steps === 0
            ? t('GameSetup.personality-middle')
            : t('GameSetup.personality-towards', {
                steps: Math.abs(steps),
                of: STEPS,
                end: steps < 0 ? low : high,
              }),
        // Where it stands left alone, as last said, in steps.
        left = (): number =>
          Math.round((lastStanding.get(seat)?.[scale] ?? 0) * STEPS),
        // Shown as set or left alone, at `steps` from the middle.
        show = (steps: number, own: boolean): void => {
          input.value = String(steps);
          // The attribute too: linkedom reads a range's value from it.
          input.setAttribute('value', String(steps));
          // How far along it is, which the theme draws the track from.
          input.style.setProperty(
            '--fill',
            String((steps + STEPS) / (2 * STEPS))
          );
          input.setAttribute(
            'aria-valuetext',
            own
              ? towards(steps)
              : `${t('GameSetup.personality-left')}: ${towards(steps)}`
          );
          element.toggleAttribute('data-unset', !own);
          reset.disabled = !own;
        };

      label.textContent = name;
      lowEnd.textContent = low;
      highEnd.textContent = high;
      reset.setAttribute(
        'aria-label',
        `${t('GameSetup.personality-leave')}: ${name} ${number}`
      );

      // Shown as the seat stands now: at its own place, or where it would be left alone.
      const refresh = (): void => {
        const own = setup.personality(seat)[scale];

        show(
          own === undefined ? left() : Math.round(own * STEPS),
          own !== undefined
        );
      };

      refresh();

      input.addEventListener('input', () => {
        const steps = Math.round(Number(input.value));

        // A whole number of steps over the steps there are, so a place is exact.
        setup.setPlace(seat, scale, steps / STEPS);
        show(steps, true);
        mark();
      });
      input.addEventListener('change', () => follow());
      reset.addEventListener('click', () => {
        setup.setPlace(seat, scale, null);
        show(left(), false);
        mark();
        follow();
        input.focus();
      });

      // One listed under the scale it follows while it's left alone.
      if (groups.some(([first]) => first === scale) === false) {
        element.setAttribute('data-follows', '');
      }

      return { scale, show, refresh, element };
    }),
    cellElement = document.createElement('td'),
    row = document.createElement('tr');

  // The latest asked: an answer to an earlier one is passed over.
  let asked = 0;

  // The dials left alone go where the seat would stand, once the worker says: where it last said until then.
  const follow = (): void => {
    const asking = ++asked;

    setup
      .standing(transport, seat)
      .then((unset) => {
        if (asking !== asked) {
          return;
        }

        const own = setup.personality(seat);

        lastStanding.set(seat, unset ?? {});

        dials.forEach(({ scale, show }) => {
          if (own[scale] === undefined) {
            show(Math.round((unset?.[scale] ?? 0) * STEPS), false);
          }
        });
      })
      // Not answered: they stay in the middle.
      .catch(() => {});
  };

  follow();

  // A code put in: the seat stands as it says, unless part of it names no scale here.
  const applyCode = (): void => {
    if (code === null) {
      return;
    }

    const { places, unknown } = personalityFromCode(
      code.value,
      setup.leaderScales(),
      STEPS
    );

    if (unknown.length > 0) {
      code.setAttribute('aria-invalid', 'true');
      codeProblem.textContent = plainText(
        'GameSetup.personality-code-unknown',
        { parts: unknown.join(' ') }
      );

      return;
    }

    setup.setPersonality(seat, places);
    dials.forEach(({ refresh }) => refresh());
    mark();
    follow();
  };

  code?.addEventListener('change', () => applyCode());
  // Enter puts the code in, and goes no further: in a setup it would otherwise start the game, the code unread.
  code?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    applyCode();
  });

  cellElement.colSpan = columns;
  cellElement.setAttribute('colspan', String(columns));
  cellElement.append(
    s(
      `<div class="setup-personality" role="group" aria-label="${t(
        'GameSetup.personality'
      )} ${number}"></div>`,
      // A group for each scale that leads one, with those that follow it under it.
      ...groups.map((group) => {
        const members = group.map(
            (scale) => dials.find((dial) => dial.scale === scale)!.element
          ),
          element = s(
            '<div class="setup-personality-group"></div>',
            ...members
          );

        // Told as a group under the name of the scale that leads it, where any follow it.
        if (members.length > 1) {
          element.setAttribute('role', 'group');
          element.setAttribute(
            'aria-labelledby',
            elementId(members[0]!.querySelector('label')!)
          );
        }

        return element;
      })
    )
  );

  if (code !== null) {
    const label = s<HTMLLabelElement>(
      `<label for="${elementId(code)}"></label>`
    );

    label.textContent = plainText('GameSetup.personality-code');
    code.title = plainText('GameSetup.personality-code-hint');
    // Which seat's, as its other controls say.
    code.setAttribute(
      'aria-label',
      `${plainText('GameSetup.personality-code')} ${number}`
    );
    code.setAttribute('aria-describedby', elementId(codeProblem));
    cellElement.append(
      s('<div class="setup-personality-code"></div>', label, code, codeProblem)
    );
  }
  row.className = 'setup-personality-row';
  row.append(cellElement);

  return { toggle, row };
};
