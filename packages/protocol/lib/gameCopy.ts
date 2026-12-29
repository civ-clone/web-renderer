// A copy of the whole game, as each player in a game played from more than one page holds one (#2128): the save's own
//  file, kept in parts so that the host can send what changed each round and not the file again, which is far smaller.
//
// The parts are text. A save is a few fields and a long list of entities, each with an id, in an order the host's
//  engine chose. A copy keeps each entity as the text the host wrote, so the file a copy writes out is the host's
//  file to the letter, and a fingerprint of the parts says whether two copies are the same.
//
// The fingerprint is there to catch a copy that has gone wrong, not somebody trying to make it go wrong: it is short,
//  and anybody could make another file with the same one.
//
// Kept free of engine and DOM imports: the worker makes copies, a guest's page keeps one, and the suites run both in
//  Node.

/** The list in a save that a copy keeps apart, one part for each entry. */
const ENTITIES = 'entities';

/** A field a copy doesn't keep: whose the file is to open is the reader's to say, and differs for each. */
export const OPENS_AS = 'opensAs';

export type GameCopy = {
  /** The file's fields in its own order, `entities` among them. */
  keys: string[];
  /** Each field but `entities`, as JSON. */
  fields: Map<string, string>;
  /** The entities' ids, in the file's order. */
  order: string[];
  /** Each entity as JSON, by id. */
  entities: Map<string, string>;
  /** Each entity's own fingerprint, by id: kept so that only what changes is read again. */
  marks: Map<string, string>;
  fingerprint: string;
};

/**
 * What changed between one copy and the next. `from` and `to` are the fingerprints of the two: the changes fit only a
 * copy at `from`, and leave it at `to`.
 */
export type CopyChanges = {
  from: string;
  to: string;
  /** The fields in their new order, where that changed. */
  keys?: string[];
  /** Fields set, as JSON, by name. */
  fields?: [string, string][];
  /** Fields that have gone. */
  gone?: string[];
  /** Entities that changed, by id, as JSON. */
  set?: [string, string][];
  /** New entities in the order they are put in: id, JSON, and the id each goes before, or null for the end. */
  add?: [string, string, string | null][];
  /** Entities that have gone. */
  drop?: string[];
};

// cyrb53: quick over megabytes of text, and 53 bits is plenty to tell a copy that has gone wrong.
const mark = (text: string): string => {
  let a = 0xdeadbeef,
    b = 0x41c6ce57;

  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);

    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }

  a =
    Math.imul(a ^ (a >>> 16), 2246822507) ^
    Math.imul(b ^ (b >>> 13), 3266489909);
  b =
    Math.imul(b ^ (b >>> 16), 2246822507) ^
    Math.imul(a ^ (a >>> 13), 3266489909);

  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
};

const fingerprintOf = ({
  keys,
  fields,
  order,
  marks,
}: Pick<GameCopy, 'keys' | 'fields' | 'order' | 'marks'>): string =>
  mark(
    keys
      .map((key) =>
        key === ENTITIES
          ? `${ENTITIES}[${order
              .map((id) => `${id}=${marks.get(id)}`)
              .join(',')}]`
          : `${JSON.stringify(key)}=${mark(fields.get(key) ?? '')}`
      )
      .join('|')
  );

const isRecord = (value: unknown): value is { [key: string]: unknown } =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const strings = (value: unknown, length: number): value is string[] =>
  Array.isArray(value) &&
  value.length === length &&
  value.every((entry) => typeof entry === 'string');

/**
 * `file` as a copy. With `before`, the copy made of the same game a little earlier, an entity that hasn't changed
 * keeps the fingerprint it had, and isn't read again.
 *
 * Throws where `file` isn't a save: no list of entities, or one without an id, or with an id twice.
 */
export const copyOf = (
  file: unknown,
  before: GameCopy | null = null
): GameCopy => {
  if (!isRecord(file) || !Array.isArray(file[ENTITIES])) {
    throw new TypeError('A copy is made of a saved game, with its entities.');
  }

  const keys = Object.keys(file).filter(
      (key) => key !== OPENS_AS && file[key] !== undefined
    ),
    fields = new Map<string, string>(
      keys
        .filter((key) => key !== ENTITIES)
        .map((key): [string, string] => [key, JSON.stringify(file[key])])
    ),
    order: string[] = [],
    entities = new Map<string, string>(),
    marks = new Map<string, string>();

  (file[ENTITIES] as unknown[]).forEach((entity): void => {
    const id = isRecord(entity) ? entity.id : undefined;

    if (typeof id !== 'string' || entities.has(id)) {
      throw new TypeError(
        'A copy is made of a saved game, each of whose entities has an id of its own.'
      );
    }

    const text = JSON.stringify(entity);

    order.push(id);
    entities.set(id, text);
    marks.set(
      id,
      before?.entities.get(id) === text ? before.marks.get(id)! : mark(text)
    );
  });

  return {
    keys,
    fields,
    order,
    entities,
    marks,
    fingerprint: fingerprintOf({ keys, fields, order, marks }),
  };
};

/**
 * The file `copy` is of, as text: the host's own, to the letter, but for whose it is to open. With `opensAs`, it is
 * that player's.
 */
export const fileOf = (copy: GameCopy, opensAs: string | null = null): string =>
  `{${[
    ...copy.keys.map((key) =>
      key === ENTITIES
        ? `${JSON.stringify(ENTITIES)}:[${copy.order
            .map((id) => copy.entities.get(id))
            .join(',')}]`
        : `${JSON.stringify(key)}:${copy.fields.get(key)}`
    ),
    ...(opensAs === null
      ? []
      : [`${JSON.stringify(OPENS_AS)}:${JSON.stringify(opensAs)}`]),
  ].join(',')}}`;

/** What takes a copy at `before` to `after`. */
export const changesBetween = (
  before: GameCopy,
  after: GameCopy
): CopyChanges => {
  const changes: CopyChanges = {
      from: before.fingerprint,
      to: after.fingerprint,
    },
    fields = [...after.fields].filter(
      ([key, text]) => before.fields.get(key) !== text
    ),
    gone = [...before.fields.keys()].filter((key) => !after.fields.has(key)),
    set: [string, string][] = [],
    add: [string, string, string | null][] = [],
    drop = before.order.filter((id) => !after.entities.has(id));

  // Each new one goes before the next that was there already, or that was put in before it: read from the end, so
  //  that what it goes before is always there by the time it is put in.
  let next: string | null = null;

  for (let index = after.order.length - 1; index >= 0; index--) {
    const id = after.order[index]!,
      text = after.entities.get(id)!,
      had = before.entities.get(id);

    if (had === undefined) {
      add.push([id, text, next]);
    } else if (had !== text) {
      set.push([id, text]);
    }

    next = id;
  }

  if (
    after.keys.length !== before.keys.length ||
    after.keys.some((key, index) => before.keys[index] !== key)
  ) {
    changes.keys = [...after.keys];
  }

  if (fields.length > 0) {
    changes.fields = fields;
  }

  if (gone.length > 0) {
    changes.gone = gone;
  }

  if (set.length > 0) {
    changes.set = set;
  }

  if (add.length > 0) {
    changes.add = add;
  }

  if (drop.length > 0) {
    changes.drop = drop;
  }

  return changes;
};

const pairs = (value: unknown, length: number): value is string[][] =>
  value === undefined ||
  (Array.isArray(value) && value.every((entry) => strings(entry, length)));

/** Whether `value` is changes to a copy, as far as its shape says. */
export const isCopyChanges = (value: unknown): value is CopyChanges =>
  isRecord(value) &&
  typeof value.from === 'string' &&
  typeof value.to === 'string' &&
  (value.keys === undefined ||
    (Array.isArray(value.keys) && strings(value.keys, value.keys.length))) &&
  pairs(value.fields, 2) &&
  (value.gone === undefined ||
    (Array.isArray(value.gone) && strings(value.gone, value.gone.length))) &&
  pairs(value.set, 2) &&
  (value.add === undefined ||
    (Array.isArray(value.add) &&
      value.add.every(
        (entry) =>
          Array.isArray(entry) &&
          entry.length === 3 &&
          typeof entry[0] === 'string' &&
          typeof entry[1] === 'string' &&
          (entry[2] === null || typeof entry[2] === 'string')
      ))) &&
  (value.drop === undefined ||
    (Array.isArray(value.drop) && strings(value.drop, value.drop.length)));

/**
 * `copy` with `changes` made to it, as a new copy: `copy` itself is left as it was. Nothing, where the changes aren't
 * for this copy, don't fit it, or leave it other than they say: whoever holds it then asks for the whole game again.
 */
export const withChanges = (
  copy: GameCopy,
  changes: unknown
): GameCopy | null => {
  if (!isCopyChanges(changes) || changes.from !== copy.fingerprint) {
    return null;
  }

  const fields = new Map(copy.fields),
    entities = new Map(copy.entities),
    marks = new Map(copy.marks);

  (changes.gone ?? []).forEach((key) => fields.delete(key));
  (changes.fields ?? []).forEach(([key, text]) => fields.set(key, text));

  const keys = changes.keys ?? copy.keys;

  // Every field named has its text and every text its name, `entities` apart, which is named once.
  if (
    new Set(keys).size !== keys.length ||
    keys.filter((key) => key === ENTITIES).length !== 1 ||
    keys.length !== fields.size + 1 ||
    keys.some((key) => key !== ENTITIES && !fields.has(key)) ||
    fields.has(ENTITIES) ||
    fields.has(OPENS_AS)
  ) {
    return null;
  }

  for (const [id, text] of changes.set ?? []) {
    if (!entities.has(id)) {
      return null;
    }

    entities.set(id, text);
    marks.set(id, mark(text));
  }

  for (const id of changes.drop ?? []) {
    if (!entities.delete(id)) {
      return null;
    }

    marks.delete(id);
  }

  const dropped = new Set(changes.drop ?? []),
    // What was put in before each id, in the order it was put in: each goes straight before it, after any put in
    //  there earlier.
    ahead = new Map<string | null, string[]>();

  for (const [id, text, before] of changes.add ?? []) {
    if (entities.has(id) || (before !== null && !entities.has(before))) {
      return null;
    }

    entities.set(id, text);
    marks.set(id, mark(text));
    const placed = ahead.get(before);

    if (placed === undefined) {
      ahead.set(before, [id]);
    } else {
      placed.push(id);
    }
  }

  // Each id after what was put in before it, and each of those after what was put in before them. Without calling
  //  itself: a round may put in thousands in a row.
  const order: string[] = [],
    place = (root: string | null): void => {
      const stack: [string | null, number][] = [[root, 0]];

      while (stack.length > 0) {
        const top = stack[stack.length - 1]!,
          before = ahead.get(top[0]) ?? [];

        if (top[1] < before.length) {
          stack.push([before[top[1]++]!, 0]);

          continue;
        }

        stack.pop();

        if (top[0] !== null) {
          order.push(top[0]);
        }
      }
    };

  copy.order.forEach((id) => {
    if (!dropped.has(id)) {
      place(id);
    }
  });
  place(null);

  if (order.length !== entities.size) {
    return null;
  }

  const fingerprint = fingerprintOf({ keys, fields, order, marks });

  return fingerprint === changes.to
    ? { keys: [...keys], fields, order, entities, marks, fingerprint }
    : null;
};

/** How much `changes` holds, in characters of text: for what is said of them, and for the suites. */
export const sizeOfChanges = (changes: CopyChanges): number =>
  JSON.stringify(changes).length;

/**
 * What a player somewhere else is sent of the game for their copy: the whole of it, or what changed, each packed; or
 * only which copy they should be holding (`held`), where they said they hold one and the game was sent to their page
 * again.
 */
export type GameCopySent = {
  /** Which game it is. */
  game: string;
  turn: number;
  /** The player whose copy it is, for the file their copy writes out. */
  opensAs: string;
} & (
  | { whole: string; fingerprint: string }
  | { changes: string }
  | { held: string }
);

/** How long a fingerprint may be, as somebody else says theirs. */
const LONGEST_FINGERPRINT = 32;

/** `value` as a fingerprint somebody says their copy has, or nothing where it couldn't be one. */
export const claimedFingerprint = (value: unknown): string | undefined =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= LONGEST_FINGERPRINT &&
  /^[0-9a-z]+$/.test(value)
    ? value
    : undefined;
