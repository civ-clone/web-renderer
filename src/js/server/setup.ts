import type { Setup } from './Store';
import { topologyIds } from '@civ-clone/core-world/topologies';

// What may be asked of a new game, and within what: what isn't here can't be asked for, as an option is the engine's to
//  read, and a world too large is this server's memory.
const NUMBERS = new Map<string, [number, number]>([
    ['width', [20, 120]],
    ['height', [20, 80]],
  ]),
  NAMES = ['difficulty', 'topology'],
  DEFAULTS = { width: 80, height: 50, difficulty: 'Chieftain' },
  NAME = /^[\w-]{1,64}$/,
  MOST_PLAYERS = 7,
  // As a host's page has it: the most guests it takes.
  MOST_PEOPLE = 6;

const whole = (value: unknown, [least, most]: [number, number]): boolean =>
  Number.isInteger(value) &&
  (value as number) >= least &&
  (value as number) <= most;

/** The setup `asked` for, checked, or an error that says what is wrong with it. */
export const readSetup = (asked: unknown): Setup => {
  if (typeof asked !== 'object' || asked === null || Array.isArray(asked)) {
    throw new TypeError('A game is set up with { people, computers, … }.');
  }

  const {
    people,
    computers = 3,
    set,
    addOns,
    ...rest
  } = asked as {
    [name: string]: unknown;
  };

  if (!whole(people, [1, MOST_PEOPLE])) {
    throw new TypeError(`people: a whole number from 1 to ${MOST_PEOPLE}.`);
  }

  if (!whole(computers, [0, MOST_PLAYERS - (people as number)])) {
    throw new TypeError(
      `computers: a whole number, with no more than ${MOST_PLAYERS} players in all.`
    );
  }

  if ((people as number) + (computers as number) < 2) {
    throw new TypeError('A game takes two players or more.');
  }

  if (set !== undefined && (typeof set !== 'string' || !NAME.test(set))) {
    throw new TypeError('set: the name of a set of rules.');
  }

  if (
    addOns !== undefined &&
    (set === undefined ||
      !Array.isArray(addOns) ||
      addOns.length > 30 ||
      !addOns.every((id) => typeof id === 'string' && NAME.test(id)))
  ) {
    throw new TypeError('addOns: a list of add-ons, beside a set.');
  }

  Object.entries(rest).forEach(([name, value]): void => {
    const within = NUMBERS.get(name) ?? null;

    if (
      within !== null
        ? // Even, as a world of staggered rows has to be: said now, and not once everybody has come to play in it.
          !whole(value, within) || (value as number) % 2 !== 0
        : !NAMES.includes(name)
    ) {
      throw new TypeError(
        within === null
          ? `${name}: not something a game here is set up with.`
          : `${name}: an even number from ${within[0]} to ${within[1]}.`
      );
    }

    if (within === null && (typeof value !== 'string' || !NAME.test(value))) {
      throw new TypeError(`${name}: a name.`);
    }
  });

  // `topologyId` to the engine, which would start one it doesn't know only to stop.
  const { topology, ...options } = rest as { [name: string]: string | number };

  if (
    topology !== undefined &&
    !(topologyIds as readonly unknown[]).includes(topology)
  ) {
    throw new TypeError(`topology: one of ${topologyIds.join(', ')}.`);
  }

  return {
    people: people as number,
    computers: computers as number,
    ...(set === undefined ? {} : { set: set as string }),
    ...(addOns === undefined ? {} : { addOns: addOns as string[] }),
    options: {
      ...DEFAULTS,
      ...options,
      ...(topology === undefined ? {} : { topologyId: topology }),
    },
  };
};

export default readSetup;
