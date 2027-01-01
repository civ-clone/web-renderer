// What the High Council says (#2122), as the worker sends it: the worker judges, and the page only words it.

/** The council's seats, in the order they speak. */
export const councilAdvisers = [
  'war',
  'people',
  'trade',
  'science',
  'diplomacy',
] as const;

export type CouncilAdviser = (typeof councilAdvisers)[number];

/**
 * One adviser's advice: one thing, by a stable name (`say`), with what the page needs to word it. `quiet` is for having
 *  nothing to ask for. A `city` is the id of one of the player's own, which the page holds; everything else is a class's
 *  name, as the reports send them, or a number.
 */
export type CouncilAdvice =
  // Somebody else's units, which the player can see, are near a city with too few defenders.
  | {
      adviser: 'war';
      say: 'threatened';
      city: string;
      // One of the units near, and whose: the strongest in attack.
      unit: string;
      civilization: string;
      attackers: number;
      defenders: number;
      wanted: number;
    }
  | { adviser: 'war'; say: 'undefended'; city: string; wanted: number }
  | { adviser: 'people'; say: 'disorder'; city: string; cities: number }
  // It would be in disorder with one more citizen, which it has the food for next turn.
  | { adviser: 'people'; say: 'unrest'; city: string }
  // It eats more than it has: next turn it loses a citizen, or a unit it feeds where the rules have one go first.
  | { adviser: 'people'; say: 'hungry'; city: string; short: number }
  | { adviser: 'people'; say: 'government'; government: string }
  | {
      adviser: 'trade';
      say: 'bankrupt';
      gold: number;
      // What the treasury loses a turn, and for how many it can.
      loss: number;
      turns: number;
    }
  | {
      adviser: 'trade';
      say: 'buy';
      city: string;
      item: string;
      cost: number;
      gold: number;
      // How many turns it would take unbought, or null where the city makes nothing toward it.
      turns: number | null;
    }
  // Nothing is being researched (`choose`), or something is, and this is for afterwards (`next`). `gives` are the units,
  //  improvements, Wonders and governments it's needed for.
  | {
      adviser: 'science';
      say: 'choose' | 'next';
      advance: string;
      gives: string[];
    }
  // A civilization above the player in the Power list: at war with them, or met and with no treaty.
  | { adviser: 'diplomacy'; say: 'war' | 'treaty'; civilization: string }
  | { adviser: CouncilAdviser; say: 'quiet' };

export type CouncilReport = CouncilAdvice[];
