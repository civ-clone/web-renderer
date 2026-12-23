// linkedom's `<select>` has no `value` setter, so assigning it throws, and its getter finds nothing where no option is
//  marked as selected. A browser selects the option with that value, and starts on the first. Import it for its effect,
//  after `./dom`.

import './dom';

const options = (select: HTMLSelectElement): HTMLOptionElement[] =>
  Array.from(select.querySelectorAll('option'));

Object.defineProperty(
  Object.getPrototypeOf(document.createElement('select')),
  'value',
  {
    configurable: true,
    get(this: HTMLSelectElement): string {
      const all = options(this);

      return (
        (all.find((option) => option.hasAttribute('selected')) ?? all[0])
          ?.value ?? ''
      );
    },
    set(this: HTMLSelectElement, value: string) {
      for (const option of options(this)) {
        // By the attribute: linkedom's `selected` setter, given `false`, deselects whichever option is selected.
        if (option.value === value) {
          option.setAttribute('selected', '');
        } else {
          option.removeAttribute('selected');
        }
      }
    },
  }
);
