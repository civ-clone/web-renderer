// A row of Options for each kind of option (`gameOptions`), with its control: the option is kept as the control changes.

import {
  ChoiceOption,
  FlagOption,
  GameOptionId,
  NumberOption,
  gameOptions,
  optionValue,
  optionValueFor,
} from '@civ-clone/ui-client/lib/gameOptions';
import { h } from '@civ-clone/ui-widgets/lib/html';
import { instance as options } from '@civ-clone/ui-platform/GameOptionsRegistry';
import { s } from '@dom111/element';
import { t } from 'i18next';

/** The names of the options of one kind. */
type IdOf<Kind> = {
  [Id in GameOptionId]: (typeof gameOptions)[Id] extends Kind ? Id : never;
}[GameOptionId];

/** Takes what stops a row listening, for when its window closes. */
export type StopOnClose = (stop: () => void) => void;

const labelled = (label: string, ...control: HTMLElement[]): HTMLElement =>
  s(`<label>${t(`GameOptions.${label}`)}</label>`, ...control);

/**
 * A tick. It follows the option where it's changed elsewhere, as `g` and `v` on the map do with Options still open.
 *  `changed` is told what the player chose, once it's kept.
 */
export const flagRow = (
  id: IdOf<FlagOption>,
  stopOnClose: StopOnClose,
  changed: (on: boolean) => void = () => {}
): HTMLElement => {
  const input = s<HTMLInputElement>(
    `<input type="checkbox"${optionValue(id) ? ' checked' : ''}>`
  );

  stopOnClose(
    options.onChange((key): void => {
      if (key === id) {
        input.checked = optionValue(id);
      }
    })
  );

  return labelled(
    gameOptions[id].label,
    h(input, {
      change: () => {
        const on = input.checked;

        options.set(id, on);
        changed(on);
      },
    })
  );
};

/** A list to choose from. */
export const choiceRow = (
  id: IdOf<ChoiceOption>,
  changed: (choice: string) => void = () => {}
): HTMLElement => {
  const option = gameOptions[id],
    current = optionValue(id),
    select = s<HTMLSelectElement>(
      `<select>${option.choices
        .map(
          (choice) =>
            `<option value="${choice}"${
              choice === current ? ' selected' : ''
            }>${t(`GameOptions.${option.choiceLabels}.${choice}`)}</option>`
        )
        .join('')}</select>`
    );

  return labelled(
    option.label,
    h(select, {
      change: () => {
        const choice = optionValueFor(option, select.value);

        options.set(id, choice);
        changed(choice);
      },
    })
  );
};

/** A field to type a whole number into. Emptied, it's the least it can be. */
const numberRow = (id: IdOf<NumberOption>): HTMLElement => {
  const option = gameOptions[id],
    { label, max, min, step } = option,
    input = s<HTMLInputElement>(
      `<input type="number" min="${min}" max="${max}" step="${step}" value="${optionValue(
        id
      )}">`
    );

  return labelled(
    label,
    h(input, {
      change: () => {
        const value = parseInt(input.value, 10);

        options.set(
          id,
          optionValueFor(option, Number.isNaN(value) ? min : value)
        );
      },
    })
  );
};

/**
 * A slider, and what it's at beside it, as `shownAs` says it. Kept once it's let go, or at each step on the keyboard, as
 *  what it changes can be slow to draw.
 */
const sliderRow = (
  id: IdOf<NumberOption>,
  shownAs: (value: number) => string
): HTMLElement => {
  const option = gameOptions[id],
    { label, max, min, step } = option,
    slider = s<HTMLInputElement>(
      `<input type="range" min="${min}" max="${max}" step="${step}">`
    ),
    // Hidden from a screen reader, which hears the slider's own `aria-valuetext`: inside the label, it would be part of
    //  the slider's name.
    shown = s<HTMLOutputElement>('<output aria-hidden="true"></output>'),
    // How far along the track the thumb is, 0 to 1, for the theme to fill it to (#739), and the value it's at.
    show = (value: number): void => {
      slider.style.setProperty('--fill', String((value - min) / (max - min)));
      shown.textContent = shownAs(value);
      slider.setAttribute('aria-valuetext', shown.textContent);
    },
    at = (): number => optionValueFor(option, Number(slider.value)),
    current = optionValue(id);

  slider.setAttribute('value', String(current));
  slider.value = String(current);
  show(current);

  return labelled(
    label,
    h(slider, {
      input: () => show(at()),
      change: () => {
        const value = at();

        show(value);
        options.set(id, value);
      },
    }),
    shown
  );
};

// How a number shown as a slider says what it's at. Any other is typed into a field.
const sliders: { [id: string]: (value: number) => string } = {
  map3dUnitSize: (size) =>
    t('GameOptions.unit-size-value', { size: String(size) }),
};

/** The row for an option, or none where it isn't offered as things stand. */
export const optionRows = (
  id: GameOptionId,
  stopOnClose: StopOnClose
): HTMLElement[] => {
  const { kind, offered } = gameOptions[id];

  if (!offered()) {
    return [];
  }

  switch (kind) {
    case 'flag':
      return [flagRow(id as IdOf<FlagOption>, stopOnClose)];

    case 'choice':
      return [choiceRow(id as IdOf<ChoiceOption>)];

    case 'number': {
      const shownAs = sliders[id];

      return [
        shownAs === undefined
          ? numberRow(id as IdOf<NumberOption>)
          : sliderRow(id as IdOf<NumberOption>, shownAs),
      ];
    }
  }
};

export default optionRows;
