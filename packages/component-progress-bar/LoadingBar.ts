/** How far along to show: both null to show only that something is happening. */
export interface LoadingProgress {
  done: number | null;
  total: number | null;
}

export interface LoadingBar {
  element: HTMLDialogElement;
  /** Shows the bar, or changes what it says: `label` as text, and how far along, where that's known. */
  show(label: string, progress?: LoadingProgress): void;
  /** Puts it away. Safe when it isn't showing. */
  hide(): void;
}

/**
 * The bar shown while the page waits for a game or its art (#1715): what's being waited for, and how far along it is,
 *  or, where that can't be counted, a bar that only moves. A `<dialog>`, shown as a modal where the browser can, so it
 *  is over the page and nothing under it can be used until it's put away; nothing closes it but `hide`. It knows
 *  nothing of what's loading: its text is given to it, and set as text. Drawn by `_loading-bar.scss`.
 */
// How many have been made, for each one's label to have an id of its own.
let made = 0;

export const loadingBar = (): LoadingBar => {
  const element = document.createElement('dialog'),
    label = document.createElement('p'),
    bar = document.createElement('div'),
    fill = document.createElement('span');

  element.className = 'loading';
  label.id = `loading-label-${++made}`;
  element.setAttribute('aria-labelledby', label.id);
  bar.setAttribute('aria-labelledby', label.id);
  bar.className = 'loading-bar';
  bar.setAttribute('role', 'progressbar');
  fill.className = 'fill';

  bar.append(fill);
  element.append(label, bar);

  // Whether it's meant to be showing: only `hide` puts it away.
  let wanted = false;

  const open = (): void => {
    try {
      element.showModal();
    } catch {
      // No modal to be had (an older browser, or it isn't on the page): shown where it is.
      element.setAttribute('open', '');
    }
  };

  // Escape doesn't put it away, and no key pressed while it shows reaches the game's or a window's shortcuts.
  element.addEventListener('cancel', (event) => event.preventDefault());
  element.addEventListener('keydown', (event) => {
    event.stopPropagation();

    if (event.key === 'Escape') {
      event.preventDefault();
    }
  });
  // Chromium closes a dialog at a second Escape in a row whatever `cancel` was told (as `Window` finds, #351): shown
  //  again, as what it says is still being waited for.
  element.addEventListener('close', () => {
    if (wanted && element.isConnected) {
      open();
    }
  });

  return {
    element,
    show(
      text: string,
      { done, total }: LoadingProgress = { done: null, total: null }
    ): void {
      const counted = done !== null && total !== null && total > 0,
        part = counted ? Math.max(0, Math.min(done / total, 1)) : null;

      // The line above the bar names the dialog and the bar both.
      label.textContent = text;
      bar.classList.toggle('indeterminate', part === null);

      if (part === null) {
        // Without a value, it is said as going on with no end known.
        bar.removeAttribute('aria-valuenow');
        bar.removeAttribute('aria-valuemin');
        bar.removeAttribute('aria-valuemax');
        fill.style.removeProperty('transform');
      } else {
        bar.setAttribute('aria-valuemin', '0');
        bar.setAttribute('aria-valuemax', '100');
        bar.setAttribute('aria-valuenow', String(Math.round(part * 100)));
        // Scaled rather than widened, so it moves without the page being laid out again.
        fill.style.transform = `scaleX(${part})`;
      }

      wanted = true;

      if (!element.hasAttribute('open')) {
        open();
      }
    },
    hide(): void {
      wanted = false;

      if (!element.hasAttribute('open')) {
        return;
      }

      try {
        element.close();
      } catch {
        // Nothing to close it with.
      }

      element.removeAttribute('open');
    },
  };
};

export default loadingBar;
