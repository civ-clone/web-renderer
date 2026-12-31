// The personalities this browser's player has kept (civ-clone/web-renderer#2361), each a name and a code
//  (`personalityCode`), and the link that passes one to somebody else. Kept free of DOM imports so it can be tested in
//  Node.

export type KeptPersonality = { name: string; code: string };

export type PersonalityStorage = Pick<Storage, 'getItem' | 'setItem'>;

const storageKey = 'civ.personalities';

/** The longest name one is kept by. */
export const personalityNameLength = 40;

/** How many are kept: past this the oldest goes. */
export const keptPersonalitiesSize = 100;

// Longer than every scale at its longest name: what a link says is somebody else's, and may be anything.
const CODE_LENGTH = 500,
  CODE = /^[A-Za-z]+[+-]?\d{1,3}( [A-Za-z]+[+-]?\d{1,3})*$/;

const browserStorage = (): PersonalityStorage | null =>
  globalThis.localStorage ?? null;

/** A name as it's kept: on one line, without what isn't written, and no longer than `personalityNameLength`. */
export const cleanPersonalityName = (name: string): string =>
  [
    ...name
      .replace(/[\p{C}\s]+/gu, ' ')
      .replace(/ +/g, ' ')
      .trim(),
  ]
    .slice(0, personalityNameLength)
    .join('')
    .trim();

const isCode = (code: unknown): code is string =>
    typeof code === 'string' && code.length <= CODE_LENGTH && CODE.test(code),
  isKept = (entry: unknown): entry is KeptPersonality =>
    typeof entry === 'object' &&
    entry !== null &&
    typeof (entry as KeptPersonality).name === 'string' &&
    cleanPersonalityName((entry as KeptPersonality).name) ===
      (entry as KeptPersonality).name &&
    (entry as KeptPersonality).name !== '' &&
    isCode((entry as KeptPersonality).code),
  same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

// Oldest first, as they were kept.
const stored = (
  storage: () => PersonalityStorage | null
): KeptPersonality[] => {
  try {
    const kept: unknown = JSON.parse(storage()?.getItem(storageKey) ?? '[]');

    return Array.isArray(kept)
      ? kept.filter(isKept).map(({ name, code }) => ({ name, code }))
      : [];
  } catch {
    return [];
  }
};

const store = (
  kept: KeptPersonality[],
  storage: () => PersonalityStorage | null
): boolean => {
  try {
    const to = storage();

    to?.setItem(storageKey, JSON.stringify(kept));

    return to !== null;
  } catch {
    return false;
  }
};

/**
 * The personalities kept, by name. A browser that won't keep them, or that has something else under the key, has none.
 */
export const keptPersonalities = (
  storage: () => PersonalityStorage | null = browserStorage
): KeptPersonality[] =>
  stored(storage).sort((a, b) => a.name.localeCompare(b.name));

/**
 * Keeps `code` under `name`, in place of any already kept by that name in any case. Whether it was: not without a name
 *  or a code, nor where the browser won't keep it.
 */
export const keepPersonality = (
  name: string,
  code: string,
  storage: () => PersonalityStorage | null = browserStorage
): boolean => {
  const cleaned = cleanPersonalityName(name);

  return (
    cleaned !== '' &&
    isCode(code) &&
    store(
      [
        ...stored(storage).filter((kept) => !same(kept.name, cleaned)),
        { name: cleaned, code },
      ].slice(-keptPersonalitiesSize),
      storage
    )
  );
};

/** Keeps the one called `name` no longer. Whether the browser took it out. */
export const forgetPersonality = (
  name: string,
  storage: () => PersonalityStorage | null = browserStorage
): boolean =>
  store(
    stored(storage).filter((kept) => !same(kept.name, name)),
    storage
  );

/** A name for `wanted` that none is kept by: itself, or with the first number after it that's free. */
export const freePersonalityName = (
  wanted: string,
  storage: () => PersonalityStorage | null = browserStorage
): string => {
  const name = cleanPersonalityName(wanted),
    taken = stored(storage),
    free = (tried: string): boolean =>
      !taken.some((kept) => same(kept.name, tried));

  if (free(name)) {
    return name;
  }

  for (let number = 2; ; number++) {
    const suffix = ` ${number}`,
      tried = `${[...name]
        .slice(0, personalityNameLength - suffix.length)
        .join('')
        .trim()}${suffix}`;

    if (free(tried)) {
      return tried;
    }
  }
};

/**
 * The link that passes a personality on: `page` with every scale offered (`leadersAsked`), and the personality after
 *  the `#`, which isn't sent to the server.
 */
export const personalityLink = (
  page: string,
  { name, code }: KeptPersonality
): string =>
  `${page.split(/[?#]/)[0]}?leaders=1#${new URLSearchParams({
    personality: code,
    ...(name === '' ? {} : { name }),
  })}`;

/** The personality in a link, or in what follows its `#`: null where there's none, or it isn't one. */
export const personalityFromLink = (link: string): KeptPersonality | null => {
  const at = link.indexOf('#');

  if (at < 0) {
    return null;
  }

  const said = new URLSearchParams(link.slice(at + 1)),
    code = said.get('personality')?.trim() ?? '';

  return isCode(code)
    ? { name: cleanPersonalityName(said.get('name') ?? ''), code }
    : null;
};

export default keptPersonalities;
