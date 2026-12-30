import { topologyIds } from '@civ-clone/core-world/topologies';

/** What a new game was asked to be, checked for its shape alone: whether there is such a game is `settleSetup`'s to say. */
export type Asked = {
  /** How many people it is for, and how many computer players there are beside them: three, or what fits, unless said. */
  people: number;
  computers?: number;
  /** The rules, and the add-ons on top of them: New Game's usual ones where they aren't said. */
  set?: string;
  addOns?: string[];
  /** The grid, whether it is Earth, and the size: by its name, or by a width and a height. */
  topology?: string;
  earth: boolean;
  size?: string;
  width?: number;
  height?: number;
  difficulty?: string;
  /** How many city states there are: as many as New Game would have where it isn't said. */
  cityStates?: number;
  /** What is chosen about the land or the climate, by name: what there is to choose depends on the rules. */
  world: { [choice: string]: string | number };
  /** The map the link has a page start with, where its player has chosen neither. */
  map?: '2d' | '3d';
};

const NAME = /^[\w-]{1,64}$/,
  // As a host's page has it: the most guests it takes.
  MOST_PEOPLE = 6,
  // Far more than any map has room for: which map it is says how many.
  MOST_OTHERS = 40,
  MOST_ACROSS = 250,
  KNOWN = [
    'people',
    'computers',
    'set',
    'addOns',
    'topology',
    'earth',
    'size',
    'width',
    'height',
    'difficulty',
    'cityStates',
    'world',
    'map',
  ];

const isObject = (value: unknown): value is { [name: string]: unknown } =>
    typeof value === 'object' && value !== null && !Array.isArray(value),
  isName = (value: unknown): value is string =>
    typeof value === 'string' && NAME.test(value);

/** The setup `asked` for, or an error that says what is wrong with it. */
export const readSetup = (asked: unknown): Asked => {
  if (!isObject(asked)) {
    throw new TypeError('A game is set up with { people, computers, … }.');
  }

  const unknown = Object.keys(asked).find((name) => !KNOWN.includes(name));

  if (unknown !== undefined) {
    throw new TypeError(
      `${unknown}: not something a game here is set up with, which is ${KNOWN.join(
        ', '
      )}.`
    );
  }

  const whole = (
      name: string,
      least: number,
      most: number
    ): number | undefined => {
      const value = asked[name];

      if (value === undefined) {
        return undefined;
      }

      if (
        !Number.isInteger(value) ||
        (value as number) < least ||
        (value as number) > most
      ) {
        throw new TypeError(
          `${name}: a whole number from ${least} to ${most}.`
        );
      }

      return value as number;
    },
    named = (name: string): string | undefined => {
      const value = asked[name];

      if (value !== undefined && !isName(value)) {
        throw new TypeError(`${name}: a name.`);
      }

      return value as string | undefined;
    },
    people = whole('people', 1, MOST_PEOPLE),
    computers = whole('computers', 0, MOST_OTHERS),
    width = whole('width', 1, MOST_ACROSS),
    height = whole('height', 1, MOST_ACROSS),
    cityStates = whole('cityStates', 0, MOST_OTHERS),
    set = named('set'),
    size = named('size'),
    topology = named('topology'),
    difficulty = named('difficulty'),
    { addOns, earth = false, world = {}, map } = asked;

  if (people === undefined) {
    throw new TypeError(`people: a whole number from 1 to ${MOST_PEOPLE}.`);
  }

  if (people + (computers ?? 1) < 2) {
    throw new TypeError('A game takes two players or more.');
  }

  if (
    addOns !== undefined &&
    (!Array.isArray(addOns) || addOns.length > 30 || !addOns.every(isName))
  ) {
    throw new TypeError('addOns: a list of add-ons.');
  }

  if (
    topology !== undefined &&
    !(topologyIds as readonly string[]).includes(topology)
  ) {
    throw new TypeError(`topology: one of ${topologyIds.join(', ')}.`);
  }

  if (typeof earth !== 'boolean') {
    throw new TypeError('earth: true or false.');
  }

  if ((width === undefined) !== (height === undefined)) {
    throw new TypeError('width and height: both, or neither.');
  }

  if (width !== undefined && (size !== undefined || earth)) {
    throw new TypeError(
      earth
        ? 'width and height: not for Earth, which has a size instead.'
        : 'size: a name, or else a width and a height.'
    );
  }

  if (
    !isObject(world) ||
    Object.keys(world).length > 20 ||
    !Object.entries(world).every(
      ([choice, value]) =>
        isName(choice) &&
        (isName(value) || (typeof value === 'number' && Number.isFinite(value)))
    )
  ) {
    throw new TypeError('world: each choice about the world and its value.');
  }

  if (earth && Object.keys(world).length > 0) {
    throw new TypeError('world: not for Earth, whose land is its own.');
  }

  if (map !== undefined && map !== '2d' && map !== '3d') {
    throw new TypeError('map: 2d or 3d.');
  }

  return {
    people,
    earth,
    world: world as Asked['world'],
    ...(computers === undefined ? {} : { computers }),
    ...(set === undefined ? {} : { set }),
    ...(addOns === undefined ? {} : { addOns: addOns as string[] }),
    ...(topology === undefined ? {} : { topology }),
    ...(size === undefined ? {} : { size }),
    ...(width === undefined ? {} : { width, height }),
    ...(difficulty === undefined ? {} : { difficulty }),
    ...(cityStates === undefined ? {} : { cityStates }),
    ...(map === undefined ? {} : { map }),
  };
};

export default readSetup;
