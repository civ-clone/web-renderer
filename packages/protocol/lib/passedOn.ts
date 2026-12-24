// What a save keeps for a game passed between people (#2128), read by the worker as it loads and by the page before
//  it does. A save is a file anybody can have written, so both are read as what they are, and never trusted.

/**
 * Who the file opens as, of `people`, by player id: whoever it says it is for (the next player's, where it was passed
 *  on, and otherwise whoever was at the page that saved it), then whoever's turn it was saved at, in a file from before
 *  it said, then the first of them.
 */
export const opensAs = (
  file: { opensAs?: unknown; registries?: { currentPlayers?: unknown } },
  people: string[]
): string | undefined => {
  const current = file.registries?.currentPlayers,
    named = [file.opensAs, Array.isArray(current) ? current[0] : undefined];

  return (
    named.find(
      (playerId): playerId is string =>
        typeof playerId === 'string' && people.includes(playerId)
    ) ?? people[0]
  );
};

/** A notice as the page reads one: what it is about, by key, and what its text is filled in with. */
export type KeptNotice = { bubble: boolean; data: unknown; key: string };

/**
 * `value` as a notice, or null where it isn't one: only what a notice has, so nothing else a file or another page put
 *  beside it goes any further.
 */
export const keptNotice = (value: unknown): KeptNotice | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }

  const { bubble, data, key } = value as { [name: string]: unknown };

  // A key as the worker's are, words joined by dots: one that named a namespace of its own (`other:Key`) would have
  //  its text from anywhere in the page's strings.
  return typeof key === 'string' && /^[\w.-]+$/.test(key)
    ? { bubble: bubble === true, data: data ?? null, key }
    : null;
};

const inherited = new Set(['__proto__', 'constructor', 'prototype']);

/** A notice as the worker sends one and a save keeps it: an object's data, flattened (`toPlainObject`). */
export type SentNotice = { hierarchy: object; objects: object };

/**
 * `value` as a notice the worker can send, or null where it isn't the shape of one. What it says is read by the page
 *  once it is put back together (`keptNotice`).
 */
export const sentNotice = (value: unknown): SentNotice | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }

  const { hierarchy, objects } = value as { [name: string]: unknown },
    isObject = (part: unknown): part is object =>
      typeof part === 'object' && part !== null && !Array.isArray(part);

  if (!isObject(hierarchy) || !isObject(objects)) {
    return null;
  }

  // Put back together, a reference is looked up by its name among the objects: one named for what every object has
  //  (`__proto__`) would hand the page that in place of the notice's own data.
  const named = (part: unknown): boolean =>
    typeof part === 'object' && part !== null
      ? Object.entries(part).some(
          ([name, value]) =>
            inherited.has(name) ||
            (name === '#ref' && inherited.has(String(value))) ||
            named(value)
        )
      : false;

  return named(hierarchy) || named(objects) ? null : { hierarchy, objects };
};
