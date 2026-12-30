/** What was used the latest, by key, `limit` of them at most: the one left unused the longest makes way for another. */
export class LatestUsed<T> {
  // In the order they were used, the latest last, as a `Map` keeps the order they were put in.
  #kept = new Map<string, T>();
  #limit: number;

  constructor(limit: number) {
    this.#limit = limit;
  }

  clear(): void {
    this.#kept.clear();
  }

  get(key: string): T | undefined {
    const value = this.#kept.get(key);

    if (value !== undefined) {
      this.#kept.delete(key);
      this.#kept.set(key, value);
    }

    return value;
  }

  set(key: string, value: T): void {
    this.#kept.delete(key);
    this.#kept.set(key, value);

    if (this.#kept.size > this.#limit) {
      const [oldest] = this.#kept.keys();

      this.#kept.delete(oldest!);
    }
  }
}

export default LatestUsed;
