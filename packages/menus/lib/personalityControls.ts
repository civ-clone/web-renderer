// A computer seat's personality in the game setup (civ-clone/web-renderer#2361): its dials, the points they cost, those
//  kept in this browser, and its code. Only the setups load it, as it asks in a window of its own, which needs a page.

import { elementId } from '@civ-clone/ui-widgets/lib/html';
import GameSetup, { SeatState } from '@civ-clone/ui-client/lib/gameSetup';
import { glyph } from '@civ-clone/ui-platform/lib/glyphs';
import {
  personalityCode,
  personalityFromCode,
  sameCode,
} from '@civ-clone/ui-client/lib/personalityCode';
import {
  cleanPersonalityName,
  forgetPersonality,
  freePersonalityName,
  keepPersonality,
  keptPersonalities,
  personalityFromLink,
  personalityLink,
  personalityNameLength,
} from '@civ-clone/ui-client/lib/keptPersonalities';
import {
  affordableSteps,
  limitPoints,
  personalityBudget,
  personalityCost,
  personalityStepCosts,
  placeCost,
  pointsLimited,
} from '@civ-clone/ui-client/lib/personalityPoints';
import { ConfirmationWindow } from '@civ-clone/ui-component-window/ConfirmationWindow';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { s } from '@dom111/element';
import { t } from 'i18next';
import { option, select } from './setupControls';

// The seats whose dials are open, which stay open while the seats are drawn again.
const personalityOpen = new WeakSet<SeatState>();

// Where each was last said to stand left alone, for its dials to be drawn there at once when they're drawn again.
const lastStanding = new WeakMap<SeatState, { [scale: string]: number }>();

/** Whether `seat`'s dials are open: what it stands on left alone is asked again when its leader changes. */
export const showsPersonality = (setup: GameSetup, seat: SeatState): boolean =>
  personalityOpen.has(seat) && setup.hasPersonality(seat);

// A dial has a step either side of the middle for each that can be bought, and a place is a whole number of them.
const STEPS = personalityStepCosts.length;

// Whether the dials are held to the points there are, which is for every seat: as this browser keeps it, and where it
//  keeps nothing, for as long as the page is open.
let limited: boolean | null = null;

const isLimited = (): boolean => (limited ??= pointsLimited());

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

// The name in each seat's field, which stays while the seats are drawn again.
const personalityNames = new WeakMap<SeatState, string>();

// The seat whose personality has just been kept, which its row says once it's drawn again.
let justKept: SeatState | null = null;

/**
 * The personalities kept in this browser (civ-clone/web-renderer#2361), for the dials of `seat`, number `number`: one to choose, what
 *  keeps the seat's own or passes it on, and what deletes one. Each row says which is chosen from what the seat stands
 *  at, so `redraw` is all another seat's needs to know of one kept or deleted. `same` is whether two codes say the same.
 */
const keptControls = (
  seat: SeatState,
  number: number,
  redraw: () => void,
  same: (a: string, b: string) => boolean
): {
  element: HTMLElement;
  /** Shows the seat as standing at `code`: which of those kept that is, and whether there's anything to keep. */
  show: (code: string) => void;
  /** Puts `name` in the field, for one that came with a name. */
  name: (name: string) => void;
  /** Has `take` put the code of one chosen on the seat, and say whether it could. */
  onChoose: (take: (code: string) => boolean) => void;
} => {
  const NONE = '',
    chooser = select('personality-kept', []),
    nameInput = s<HTMLInputElement>(
      `<input type="text" name="personality-name" maxlength="${personalityNameLength}" autocomplete="off">`
    ),
    action = (
      name: string,
      key: string,
      variant: string = 'quiet'
    ): HTMLButtonElement => {
      const element = s<HTMLButtonElement>(
        `<button type="button" name="personality-${name}" class="btn-${variant}"></button>`
      );

      element.textContent = plainText(key);
      element.setAttribute('aria-label', `${plainText(key)} ${number}`);

      return element;
    },
    keep = action('keep', 'GameSetup.personality-keep'),
    copy = action('copy', 'GameSetup.personality-copy'),
    remove = action('delete', 'GameSetup.personality-delete', 'danger'),
    status = s('<span role="status"></span>'),
    // The link, to copy by hand where the page can't.
    linkInput = s<HTMLInputElement>(
      '<input type="text" name="personality-link" readonly hidden>'
    ),
    labelled = (
      key: string,
      control: HTMLInputElement | HTMLSelectElement
    ): HTMLLabelElement => {
      const label = s<HTMLLabelElement>(
        `<label for="${elementId(control)}"></label>`
      );

      label.textContent = plainText(key);
      // Which seat's, as its other controls say.
      control.setAttribute('aria-label', `${plainText(key)} ${number}`);

      return label;
    },
    rename = (name: string): void => {
      nameInput.value = name;
      personalityNames.set(seat, name);
      buttons();
    };

  let current = '',
    take: (code: string) => boolean = () => false;

  const buttons = (): void => {
      keep.disabled =
        current === '' || cleanPersonalityName(nameInput.value) === '';
      copy.disabled = current === '';
      remove.disabled = chooser.value === NONE;
    },
    show = (code: string): void => {
      const all = keptPersonalities(),
        // The one named, of two kept alike.
        is =
          all.find(
            (one) => same(one.code, code) && one.name === nameInput.value
          ) ?? all.find((one) => same(one.code, code));

      current = code;
      status.textContent = '';
      linkInput.hidden = true;
      chooser.replaceChildren(
        option(NONE, plainText('GameSetup.personality-kept-choose'), {
          selected: is === undefined,
        }),
        ...all.map(({ name }) =>
          option(name, name, { selected: name === is?.name })
        )
      );
      chooser.value = is?.name ?? NONE;
      chooser.disabled = all.length === 0;

      // A name already there is left: it may be what this is to be kept as.
      if (is !== undefined && nameInput.value === '') {
        rename(is.name);
      }

      buttons();
    },
    keepIt = (): void => {
      if (keep.disabled) {
        return;
      }

      if (keepPersonality(nameInput.value, current)) {
        justKept = seat;
        redraw();
      } else {
        status.textContent = plainText('GameSetup.personality-not-kept');
      }
    };

  nameInput.value = personalityNames.get(seat) ?? '';
  linkInput.setAttribute(
    'aria-label',
    `${plainText('GameSetup.personality-link')} ${number}`
  );

  if (justKept === seat) {
    justKept = null;
    // Once it's in the page, where a screen reader hears of it.
    queueMicrotask(() => {
      status.textContent = plainText('GameSetup.personality-was-kept');
    });
  }

  // Enter in the link does nothing: in a setup it would start the game.
  linkInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
    }
  });
  nameInput.addEventListener('input', () => rename(nameInput.value));
  // Enter keeps it, and goes no further: in a setup it would otherwise start the game.
  nameInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    keepIt();
  });
  keep.addEventListener('click', keepIt);
  chooser.addEventListener('change', () => {
    const chosen = keptPersonalities().find(
      ({ name }) => name === chooser.value
    );

    const before = nameInput.value;

    if (chosen !== undefined) {
      rename(chosen.name);

      if (take(chosen.code)) {
        return;
      }

      rename(before);
    }

    // Left where it stands: the list says so again.
    show(current);
  });
  copy.addEventListener('click', () => {
    const link = personalityLink(window.location.href, {
        name: cleanPersonalityName(nameInput.value),
        code: current,
      }),
      byHand = (): void => {
        status.textContent = plainText('GameSetup.personality-copy-by-hand');
        linkInput.value = link;
        linkInput.hidden = false;
        linkInput.focus();
        linkInput.select?.();
      };

    if (navigator.clipboard === undefined) {
      byHand();

      return;
    }

    navigator.clipboard.writeText(link).then(() => {
      linkInput.hidden = true;
      status.textContent = plainText('GameSetup.personality-copied');
    }, byHand);
  });
  remove.addEventListener('click', () => {
    const name = chooser.value;

    new ConfirmationWindow(
      t('GameSetup.personality-delete'),
      t('GameSetup.personality-delete-confirm', { name }),
      () => {
        if (!forgetPersonality(name)) {
          status.textContent = plainText('GameSetup.personality-not-deleted');

          return;
        }

        // The seat stands where it did: only the name for it is gone, and one being typed stays. Once this window is shut, as nothing behind it
        //  takes the focus until then, and the button would go with the focus on it.
        if (nameInput.value === name) {
          personalityNames.delete(seat);
        }

        queueMicrotask(() => {
          nameInput.focus();
          redraw();
        });
      },
      // Over the setup, which is modal itself.
      { modal: true }
    );
  });

  return {
    element: s(
      '<div class="setup-personality-kept"></div>',
      s(
        '<span class="setup-personality-field"></span>',
        labelled('GameSetup.personality-kept', chooser),
        chooser
      ),
      remove,
      s(
        '<span class="setup-personality-field"></span>',
        labelled('GameSetup.personality-name', nameInput),
        nameInput
      ),
      keep,
      copy,
      status,
      linkInput
    ),
    show,
    name: rename,
    onChoose: (taker) => {
      take = taker;
    },
  };
};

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
    personalityNames.delete(seat);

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
    // The seat's places as a code (#2361): kept to what the dials say.
    code = s<HTMLInputElement>(
      '<input type="text" name="personality-code" spellcheck="false" autocomplete="off">'
    ),
    same = (a: string, b: string): boolean =>
      sameCode(a, b, setup.leaderScales(), STEPS),
    codeProblem = s('<span class="problem" role="status"></span>'),
    // Those kept, told what the seat's is.
    kept = keptControls(seat, number, redraw, same),
    limit = s<HTMLInputElement>(
      `<input type="checkbox" name="personality-limit"${
        isLimited() ? ' checked' : ''
      }>`
    ),
    spent = s('<span class="spent"></span>'),
    // Said when a dial stops short, and only then: what a dial costs is said on it as it moves.
    stopped = s('<span class="problem" role="status"></span>'),
    // What's spent, of what there is where it's held to that.
    spentWords = (): string => {
      const cost = personalityCost(setup.personality(seat));

      return !isLimited()
        ? plainText('GameSetup.personality-points', { cost })
        : plainText(
            cost > personalityBudget
              ? 'GameSetup.personality-points-over'
              : 'GameSetup.personality-points-of',
            {
              cost,
              budget: personalityBudget,
              over: cost - personalityBudget,
            }
          );
    },
    // Marked while the seat stands anywhere of its own.
    mark = (): void => {
      toggle.toggleAttribute(
        'data-set',
        Object.keys(setup.personality(seat)).length > 0
      );

      code.value = personalityCode(
        setup.personality(seat),
        setup.leaderScales(),
        STEPS
      );
      code.removeAttribute('aria-invalid');
      codeProblem.textContent = '';
      kept.show(code.value);
      spent.textContent = spentWords();
      spent.toggleAttribute(
        'data-over',
        isLimited() &&
          personalityCost(setup.personality(seat)) > personalityBudget
      );
      stopped.textContent = '';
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
              ? `${towards(steps)}. ${t('GameSetup.personality-points', {
                  cost: placeCost(steps),
                })}`
              : `${t('GameSetup.personality-left')}: ${towards(steps)}`
          );
          element.toggleAttribute('data-unset', !own);
          reset.disabled = !own;
        };

      label.textContent = name;
      input.setAttribute('aria-describedby', elementId(spent));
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
        const wanted = Math.round(Number(input.value)),
          own = setup.personality(seat)[scale],
          from = own === undefined ? left() : Math.round(own * STEPS),
          steps = isLimited()
            ? affordableSteps(setup.personality(seat), scale, wanted)
            : wanted;

        // Short of where it was asked to go, it goes as far that way as the points reach. One left to its leader stands
        //  where it does for nothing, so it may not reach any further: then it stays so, rather than going back.
        if (steps === wanted || (steps - from) * (wanted - from) > 0) {
          // A whole number of steps over the steps there are, so a place is exact.
          setup.setPlace(seat, scale, steps / STEPS);
        }

        mark();
        refresh();

        if (steps !== wanted) {
          stopped.textContent = plainText('GameSetup.personality-points-short');
        }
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

  // A code put in: the seat stands as it says, unless part of it names no scale here. Whether it does.
  const applyCode = (): boolean => {
    // A whole link to one is read too.
    const linked = personalityFromLink(code.value),
      { places, unknown } = personalityFromCode(
        linked?.code ?? code.value,
        setup.leaderScales(),
        STEPS
      );

    if (unknown.length > 0) {
      code.setAttribute('aria-invalid', 'true');
      codeProblem.textContent = plainText(
        'GameSetup.personality-code-unknown',
        { parts: unknown.join(' ') }
      );

      return false;
    }

    const cost = personalityCost(places);

    if (isLimited() && cost > personalityBudget) {
      code.setAttribute('aria-invalid', 'true');
      codeProblem.textContent = plainText('GameSetup.personality-code-over', {
        cost,
        budget: personalityBudget,
      });

      return false;
    }

    setup.setPersonality(seat, places);
    dials.forEach(({ refresh }) => refresh());
    mark();
    follow();

    // By a name that isn't one of your own's, unless it's the same one.
    if (linked !== null && linked.name !== '') {
      kept.name(
        keptPersonalities().some(
          (one) => one.name === linked.name && same(one.code, linked.code)
        )
          ? linked.name
          : freePersonalityName(linked.name)
      );
      // Of two kept alike, the list says the one of that name.
      kept.show(code.value);
    }

    return true;
  };

  kept.onChoose((chosen) => {
    code.value = chosen;

    if (applyCode()) {
      return true;
    }

    // The seat's own again, with why it couldn't be said under it.
    code.value = personalityCode(
      setup.personality(seat),
      setup.leaderScales(),
      STEPS
    );
    code.removeAttribute('aria-invalid');

    return false;
  });

  code.addEventListener('change', () => applyCode());
  // Enter puts the code in, and goes no further: in a setup it would otherwise start the game, the code unread.
  code.addEventListener('keydown', (event) => {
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

  const codeLabel = s<HTMLLabelElement>(
    `<label for="${elementId(code)}"></label>`
  );

  codeLabel.textContent = plainText('GameSetup.personality-code');
  code.title = plainText('GameSetup.personality-code-hint');
  // Which seat's, as its other controls say.
  code.setAttribute(
    'aria-label',
    `${plainText('GameSetup.personality-code')} ${number}`
  );
  code.setAttribute('aria-describedby', elementId(codeProblem));

  const limitLabel = s<HTMLLabelElement>(
      `<label for="${elementId(limit)}"></label>`
    ),
    costs = s('<span class="costs"></span>');

  limitLabel.textContent = plainText('GameSetup.personality-limit', {
    budget: personalityBudget,
  });
  costs.textContent = plainText('GameSetup.personality-points-hint', {
    costs: personalityStepCosts.join(', '),
  });
  limit.setAttribute(
    'aria-describedby',
    `${elementId(spent)} ${elementId(costs)}`
  );
  limit.addEventListener('change', () => {
    limited = limit.checked;
    limitPoints(limited);

    // A code put in that cost too much, which the seat can have now: it would go as the seats are drawn again.
    if (!limited && code.hasAttribute('aria-invalid')) {
      applyCode();
    }

    // Every seat's dials are held to it, or none are.
    redraw();
  });

  cellElement.append(
    s(
      '<div class="setup-personality-points"></div>',
      spent,
      s('<span class="limit"></span>', limit, limitLabel),
      costs,
      stopped
    ),
    kept.element,
    s(
      '<div class="setup-personality-code"></div>',
      codeLabel,
      code,
      codeProblem
    )
  );

  row.className = 'setup-personality-row';
  row.append(cellElement);

  return { toggle, row };
};
