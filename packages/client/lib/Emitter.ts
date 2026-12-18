// Something to listen for, with no page: each listener is told of everything emitted after it began, until it stops.

export class Emitter<T = void> {
  #listeners = new Set<(value: T) => void>();

  /** Tells `listener` from here on. Returns what stops it. */
  on(listener: (value: T) => void): () => void {
    this.#listeners.add(listener);

    return (): void => void this.#listeners.delete(listener);
  }

  /**
   * Tells each listener, in the order they began: not one that begins or stops meanwhile. One that fails doesn't keep
   *  it from the rest, or stop whoever is telling them.
   */
  emit(value: T): void {
    [...this.#listeners].forEach((listener) => {
      if (!this.#listeners.has(listener)) {
        return;
      }

      try {
        listener(value);
      } catch (error) {
        console.error(error);
      }
    });
  }
}

export default Emitter;
