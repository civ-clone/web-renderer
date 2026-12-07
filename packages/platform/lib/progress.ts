// What the page is waiting for, for a loading bar to show (#1715): whatever fetches art or readies a game says so here,
//  and what draws the bar listens. Nothing is drawn here, so anything can say what it's doing, wherever it runs.

/** What's being waited for: `stage` a translation key, and how far it has come, where that can be counted. */
export interface ProgressState {
  stage: string;
  // Both null where it can't be counted: the bar then only shows that something is happening.
  done: number | null;
  total: number | null;
}

/** One thing being waited for, as whatever began it holds it. */
export interface ProgressTask {
  /** How far it has come, of how much: an uncountable `total` (0, NaN) leaves it uncounted. */
  update(done: number, total: number): void;
  /** It's over, however it went. Safe to call again. */
  end(): void;
}

type Listener = (state: ProgressState | null) => void;

const tasks: ProgressState[] = [],
  listeners = new Set<Listener>();

// How many things are being shown that the bar would be in the way of (`holdProgress`).
let held = 0;

// The last begun of those still going is the one shown, unless something has asked it to stand aside.
const shown = (): ProgressState | null => {
  const current = held > 0 ? null : tasks[tasks.length - 1] ?? null;

  return current && { ...current };
};

const tell = (): void => {
  const current = shown();

  listeners.forEach((listener) => listener(current && { ...current }));
};

/** Says `stage` has begun. Whatever calls it ends it (`end`), in a `finally` where it awaits something. */
export const beginProgress = (stage: string): ProgressTask => {
  const state: ProgressState = { stage, done: null, total: null };

  tasks.push(state);
  tell();

  return {
    update(done: number, total: number): void {
      if (!tasks.includes(state)) {
        return;
      }

      const counted = Number.isFinite(total) && total > 0;

      state.total = counted ? total : null;
      state.done = counted
        ? Math.max(0, Math.min(Number.isFinite(done) ? done : 0, total))
        : null;

      tell();
    },
    end(): void {
      const at = tasks.indexOf(state);

      if (at === -1) {
        return;
      }

      tasks.splice(at, 1);
      tell();
    },
  };
};

/**
 * Nothing is waited for any more: the game has been drawn, has failed, or has been left. For a wait that ends somewhere
 *  other than where it began (a new game's, begun by the menu and over when the map is first drawn).
 */
export const endAllProgress = (): void => {
  if (tasks.length === 0) {
    return;
  }

  tasks.length = 0;
  tell();
};

/** What's waited for now, as the bar shows it, or null for nothing. */
export const currentProgress = (): ProgressState | null => shown();

/**
 * Has the bar stand aside for something shown while a wait is going on, which the player has to see or answer (a game
 *  still starting asks which civilization to play; a notice says its art fell back): the wait goes on, unsaid, until
 *  what this returns is called, when whatever is still waited for is said again. Null, and nothing held, when nothing
 *  is waited for: what's shown is then under no bar, and one that comes later is over it, as it should be.
 */
export const holdProgress = (): (() => void) | null => {
  if (tasks.length === 0) {
    return null;
  }

  let holding = true;

  held++;
  tell();

  return (): void => {
    if (!holding) {
      return;
    }

    holding = false;
    held--;
    tell();
  };
};

/** Calls `listener` with what's waited for now, and each time it changes (null for nothing). Returns the way to stop. */
export const onProgress = (listener: Listener): (() => void) => {
  listeners.add(listener);
  listener(shown());

  return (): void => void listeners.delete(listener);
};
