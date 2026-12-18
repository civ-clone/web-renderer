import { s } from '@dom111/element';

/** A civilization in a report's table: a swatch of its colours, plain where they aren't known, then its name. */
export const nationCell = (
  colors: readonly string[] | null | undefined,
  name: string,
  ...after: HTMLElement[]
): HTMLElement => {
  const swatch = s('<span class="ui-report-swatch" aria-hidden="true"></span>');

  if (colors) {
    const [primary, secondary] = colors;

    swatch.style.setProperty('--owner-primary', primary!);
    swatch.style.setProperty('--owner-secondary', secondary!);
  }

  return s('<span class="ui-report-nation"></span>', swatch, name, ...after);
};

export default nationCell;
