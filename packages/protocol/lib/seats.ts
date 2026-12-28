import { withoutTagCharacters } from '../yieldMark';

/** The choice that leaves a civilization or leader to be drawn as the game starts, or asked for (#2350). */
export const RANDOM = 'random';

export type SeatKind = 'human' | 'computer';

/**
 * A seat in a game being set up (#604): who plays it, and what was chosen for it before the game starts. The
 * `seats` option is a list of these, in player order.
 */
export type Seat = {
  kind: SeatKind;
  // A civilization's class name, or `random` (the default).
  civilization?: string;
  // One of that civilization's leaders, by class name, or `random` (the default).
  leader?: string;
  // A computer seat's AI client, by class name, from the AI client registry; the host's default when left out.
  ai?: string;
  // A human seat's name, for the hand-over and notifications once there can be several (#161).
  name?: string;
  // A human seat played from another page (#162): who is connected there, as the host's page names them.
  remote?: string;
  // A human seat whose player isn't at this page or connected to it (#2128): the game stops at their turn, to be passed
  //  on to them. The worker's own to say, never the page's.
  away?: boolean;
  // The human seat played at the page itself, as a save is loaded with others played from somewhere else (#2128): the
  //  page's to say then, as the file may be one of theirs to open. Read of no other seat list.
  here?: boolean;
  // A computer seat that plays as a city state (#2299): it holds a single city. Its civilization is one of the game's city
  //  states or any other, and one of its city states when left to chance.
  cityState?: true;
  // That city state's type, which says what it gives its friends, by class name, or `random` (the default).
  cityStateType?: string;
  // Where a computer seat's player stands on each scale it's given (civ-clone/web-renderer#2361), by the scale's class
  //  name, from -1 to 1: `{ AggressionScale: 0.5 }`. On a scale left out, it stands where its leader does, or
  //  where the scale that one follows puts it.
  personality?: SeatPersonality;
};

/** A seat's own places, by scale: see `Seat.personality`. */
export type SeatPersonality = { [scale: string]: number };

const isSeatPersonality = (value: unknown): value is SeatPersonality =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every(
    (place: unknown): boolean =>
      typeof place === 'number' && place >= -1 && place <= 1
  );

const KINDS: SeatKind[] = ['human', 'computer'];

export const isSeat = (value: unknown): value is Seat =>
  typeof value === 'object' &&
  value !== null &&
  KINDS.includes((value as Seat).kind) &&
  ['civilization', 'leader', 'ai', 'name', 'remote', 'cityStateType'].every(
    (key: string): boolean =>
      (value as Record<string, unknown>)[key] === undefined ||
      typeof (value as Record<string, unknown>)[key] === 'string'
  ) &&
  ((value as Seat).here === undefined ||
    typeof (value as Seat).here === 'boolean') &&
  ((value as Seat).cityState === undefined ||
    ((value as Seat).cityState === true &&
      (value as Seat).kind === 'computer')) &&
  ((value as Seat).cityStateType === undefined ||
    (value as Seat).cityState === true) &&
  ((value as Seat).personality === undefined ||
    ((value as Seat).kind === 'computer' &&
      isSeatPersonality((value as Seat).personality)));

/**
 * `seat` without what only the worker says of it (`away`), and with the names a person typed for it (theirs, and who is connected for it) kept free of tag characters, as
 *  they never mark a yield (#1995), whole or in part: invisible, and seen by every player.
 */
export const cleanSeat = ({ away, ...seat }: Seat): Seat => ({
  ...seat,
  ...(seat.name === undefined ? {} : { name: withoutTagCharacters(seat.name) }),
  ...(seat.remote === undefined
    ? {}
    : { remote: withoutTagCharacters(seat.remote) }),
});

/**
 * The seats a game starts with: the `seats` option as given, or, without one, the `players` count as one human seat
 * followed by computer seats, which is how every game was set up before #604. A game can have no human seat.
 *
 * With `players`, `cityStates` city states follow them (#2299), all left to chance. A list of seats has its own.
 */
export const seatsFromOptions = (
  seats: unknown,
  players: unknown,
  cityStates: number = 0
): Seat[] => {
  if (seats !== undefined && seats !== null) {
    if (!Array.isArray(seats) || seats.length === 0 || !seats.every(isSeat)) {
      throw new TypeError(
        "The 'seats' option must be a list of at least one { kind: 'human' | 'computer', … }."
      );
    }

    return seats.map(cleanSeat);
  }

  const count = parseInt(String(players), 10);

  if (!(count > 0)) {
    throw new TypeError(
      `The 'players' option must be a positive number, not '${players}'.`
    );
  }

  return [
    ...new Array(count).fill(0).map(
      (value: 0, index: number): Seat => ({
        kind: index === 0 ? 'human' : 'computer',
      })
    ),
    ...new Array(cityStates)
      .fill(0)
      .map((): Seat => ({ kind: 'computer', cityState: true })),
  ];
};
