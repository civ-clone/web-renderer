// The name a person types for themself in a game played from more than one page (#162, #2128), as every page and the
//  worker read it. It is only ever a label: who somebody is, is their connection, never what their page says.
import { withoutTagCharacters } from '../yieldMark';

/** The most of a name that is kept. */
export const NAME_LENGTH = 32;

/**
 * `value` as a name to show: no tag or control characters, which would be invisible to everybody it reaches, runs of
 * space as one, and no longer than `NAME_LENGTH`. Empty where it is no name at all.
 */
export const cleanPlayerName = (value: unknown): string =>
  typeof value !== 'string'
    ? ''
    : [
        ...withoutTagCharacters(
          // No more than could ever be kept is read: what a page sends may be far longer.
          value.slice(0, NAME_LENGTH * 32)
        )
          // Any run of space, a line break or a tab among it, as one.
          .replace(/\s+/gu, ' ')
          // Control and formatting characters, and the marks that turn text round. The two joiners stay: they are
          //  part of how some scripts, and some emoji, are written.
          .replace(
            /(?![\u200C\u200D])[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}]/gu,
            ''
          )
          // Letters and symbols that are drawn as nothing.
          .replace(/[\u115F\u1160\u2800\u3164\uFFA0\u{1D159}]/gu, '')
          // No tall stack of accents on one letter, which draws over the rows beside it: six, more than names are
          //  written with, of the marks that take no room of their own. After what is drawn as nothing has gone, and
          //  through the joiners and the marks that do take room, none of which is sure to start a new letter.
          .replace(
            /((?:[\p{Mn}\p{Me}][\p{Mc}\u200C\u200D]*){6})[\p{Mn}\p{Me}][\p{M}\u200C\u200D]*/gu,
            '$1'
          )
          .trim(),
      ]
        .slice(0, NAME_LENGTH)
        .join('')
        .trim()
        // With nothing in it to read, such as joiners or accents alone, it is no name.
        .replace(/^[^\p{L}\p{N}\p{S}\p{P}]*$/u, '');

/**
 * Whether two names read as the same one: whatever their case, and however their letters are written, with the joiners
 * nobody sees left out. No name is nobody's.
 */
export const sameName = (one: string, other: string): boolean => {
  const read = (name: string): string =>
      cleanPlayerName(name)
        .replace(/[\u200C\u200D]/gu, '')
        .normalize('NFKC')
        // Up and then down, as some letters are only the same in capitals: "Groß" and "GROSS".
        .toUpperCase()
        .toLowerCase()
        .normalize('NFKC')
        // Again, as spaces with a joiner between them are now side by side.
        .replace(/\s+/gu, ' ')
        .trim(),
    name = read(one);

  return name !== '' && name === read(other);
};

/** The option the host's page sets to say what each person is called: not one of the engine's options. */
export const PLAYER_NAMES = 'playerNames';

/** The host's own name, and that of each page connected, by the name the host's page gives the connection. */
export type PlayerNames = {
  host: string;
  guests: { [id: string]: string };
};

/** `value` as the names it gives, each cleaned: whatever of it can't be read is nobody's name. */
export const playerNames = (value: unknown): PlayerNames => {
  const { host, guests } = (
      typeof value === 'object' && value !== null ? value : {}
    ) as { host?: unknown; guests?: unknown },
    named: [string, string][] =
      typeof guests === 'object' && guests !== null && !Array.isArray(guests)
        ? Object.entries(guests).map(([id, name]): [string, string] => [
            id,
            cleanPlayerName(name),
          ])
        : [];

  return {
    host: cleanPlayerName(host),
    // With no prototype, so that an id such as `constructor` names nothing but what the page said.
    guests: Object.assign(
      Object.create(null),
      Object.fromEntries(named.filter(([, name]) => name !== ''))
    ),
  };
};

export default cleanPlayerName;
