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

/** What a notice kept in an older save is called now: these were Civilization III's alone. */
const keyNow = (key: string): string =>
  key
    .replace(/^Civ3\.(captured|overrun|unpaid)(?=$|\.)/, 'Units.$1')
    .replace(/^Civ3\.trespass\.we-left$/, 'Units.withdrawn');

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
    ? { bubble: bubble === true, data: data ?? null, key: keyNow(key) }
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

/**
 * One time the game was passed on (#2128), or the computer was given a person's seat: at which turn, whose seat it was,
 *  by player id (who passed it on, or whose the computer took), and their name as the game has it. Its id is its own,
 *  drawn as it happens, so two that happened apart are never the same one. And whose turn it was passed on for (`to`),
 *  by player id: with others playing from somewhere else (#162), one person can pass it on twice in a turn.
 */
export type Handover = {
  id: string;
  turn: number;
  seat: string;
  name?: string;
  computer?: true;
  to?: string;
};

/** The most of them a file is read for: far more than a game has. */
export const MOST_HANDOVERS = 10000;

/** The longest name one is read with. */
export const LONGEST_HANDOVER_NAME = 100;

/** `value` as one, or null where it isn't: only what one has, read as a file anybody can have written. */
export const handover = (value: unknown): Handover | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }

  const { id, turn, seat, name, computer, to } = value as {
    [key: string]: unknown;
  };

  if (
    typeof id !== 'string' ||
    !/^[a-z0-9-]{1,64}$/.test(id) ||
    typeof turn !== 'number' ||
    !Number.isSafeInteger(turn) ||
    turn < 0 ||
    typeof seat !== 'string' ||
    !/^[\w-]{1,64}$/.test(seat)
  ) {
    return null;
  }

  return {
    id,
    turn,
    seat,
    ...(typeof name === 'string' &&
    name !== '' &&
    name.length <= LONGEST_HANDOVER_NAME
      ? { name }
      : {}),
    ...(computer === true ? { computer: true } : {}),
    ...(typeof to === 'string' && /^[\w-]{1,64}$/.test(to) ? { to } : {}),
  };
};

/**
 * A game's history of them, in order, as a file has it: as far as it reads as one. Whatever follows an entry that isn't
 *  one is left out, as each entry's place in the list is what says where two histories part.
 */
export const handovers = (value: unknown): Handover[] => {
  if (!Array.isArray(value)) {
    return [];
  }

  const read: Handover[] = [];

  for (const entry of value.slice(0, MOST_HANDOVERS)) {
    const one = handover(entry);

    if (one === null) {
      break;
    }

    read.push(one);
  }

  return read;
};

/** What a browser remembers of a game's history: how long it was, and the last of it. */
export type RememberedHandovers = { count: number; latest: Handover[] };

/** How many of the last of them are remembered. */
export const HANDOVERS_REMEMBERED = 30;

export const rememberHandovers = (
  history: Handover[]
): RememberedHandovers => ({
  count: history.length,
  latest: history.slice(-HANDOVERS_REMEMBERED),
});

/** `value` as what a browser remembers, or null where it isn't that. */
export const rememberedHandovers = (
  value: unknown
): RememberedHandovers | null => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }

  const { count, latest } = value as { [key: string]: unknown },
    read = handovers(latest);

  return typeof count === 'number' &&
    Number.isSafeInteger(count) &&
    Array.isArray(latest) &&
    read.length === latest.length &&
    read.length === Math.min(count, HANDOVERS_REMEMBERED)
    ? { count, latest: read }
    : null;
};

/**
 * How a file's history stands beside the one remembered: the `same`; `newer`, which continues it; `older`, which it
 *  continues; or `split`, where each has an entry the other doesn't in the same place, which are given: `mine` the one
 *  remembered, and `theirs` the file's. Only the last of what is remembered can be compared, so a file that parted
 *  from it before that reads as older, and never as a split that can't be shown.
 */
export type HandoversCompared =
  | { is: 'same' | 'newer' | 'older' }
  | { is: 'split'; mine: Handover; theirs: Handover };

export const compareHandovers = (
  { count, latest }: RememberedHandovers,
  file: Handover[]
): HandoversCompared => {
  const start = count - latest.length;

  for (let index = start; index < Math.min(count, file.length); index++) {
    const mine = latest[index - start]!,
      theirs = file[index]!;

    if (mine.id !== theirs.id) {
      return { is: 'split', mine, theirs };
    }
  }

  return {
    is:
      file.length === count ? 'same' : file.length > count ? 'newer' : 'older',
  };
};

/** How the others stand on the computer's playing for somebody who isn't there: how many agree, of how many needed. */
export type Agreement = { agreed: number; needed: number };

/** The most people one game's votes are read for, and the most who are read as having voted on each. */
export const MOST_VOTERS = 64;

/**
 * Who has agreed that the computer should play for whom (#2128), by player id, as a file has it: as far as it reads
 * as that. What they are worth is the worker's to say, of the people the game then has.
 */
export const votes = (value: unknown): Map<string, Set<string>> => {
  const read = new Map<string, Set<string>>();

  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return read;
  }

  Object.entries(value)
    .slice(0, MOST_VOTERS)
    .forEach(([absent, voters]): void => {
      if (!Array.isArray(voters)) {
        return;
      }

      const named = voters
        .slice(0, MOST_VOTERS)
        .filter((voter): voter is string => typeof voter === 'string');

      if (named.length > 0) {
        read.set(absent, new Set(named));
      }
    });

  return read;
};

/**
 * Whom the computer plays for as the others agreed (#2128), by player id, as a file has it: as far as it reads as
 * that.
 */
export const playedFor = (value: unknown): Set<string> =>
  new Set(
    Array.isArray(value)
      ? value
          .slice(0, MOST_VOTERS)
          .filter((id): id is string => typeof id === 'string')
      : []
  );
