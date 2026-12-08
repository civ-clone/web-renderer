import i18next, { t } from 'i18next';
import { ProgressState, onProgress } from '@civ-clone/ui-platform/lib/progress';
import loadingBar from '@civ-clone/ui-component-progress-bar/LoadingBar';

// Said in English when something is waited for before the game's text has loaded, or for a stage it has no words for.
const FALLBACK = 'Loading…';

/** How long something is waited for, in ms, before the bar is shown: anything quicker would only flash. */
export const LOADING_DELAY = 250;

/**
 * Shows the loading bar (#1715) while the page waits for something (`beginProgress`): a saved game being loaded, a
 *  world being built, the art either is drawn with being fetched. Put on `parent` once and left there, hidden when
 *  nothing is waited for; shown only once a wait has lasted `delay` ms, and put away as soon as it's over. Returns the
 *  way to stop and take it off the page.
 */
export const showLoading = (
  parent: HTMLElement = document.body,
  delay: number = LOADING_DELAY
): (() => void) => {
  const bar = loadingBar();
  let timer: ReturnType<typeof setTimeout> | undefined,
    shown = false,
    latest: ProgressState | null = null;

  const draw = (): void => {
    if (latest === null) {
      return;
    }

    bar.show(
      // In the game's words once it has them, the stage's own where it has any.
      i18next.isInitialized
        ? t([latest.stage, 'Loading.loading'], { defaultValue: FALLBACK })
        : FALLBACK,
      latest
    );
  };

  parent.append(bar.element);

  const stop = onProgress((state): void => {
    latest = state;

    if (state === null) {
      clearTimeout(timer);

      timer = undefined;
      shown = false;
      bar.hide();

      return;
    }

    if (shown) {
      draw();

      return;
    }

    timer ??= setTimeout((): void => {
      timer = undefined;
      shown = true;

      draw();
    }, delay);
  });

  return (): void => {
    stop();
    clearTimeout(timer);
    bar.hide();
    bar.element.remove();
  };
};

export default showLoading;
