// What the worker tells the page of how a player governs, under rules with civics and state religions: plain data, by the
//  rules' own names.

/** One thing a civic does, and how much of it. */
export type ToldEffect = { does: string; amount: number };

export type ToldCivic = {
  name: string;
  effects: ToldEffect[];
  /** What it costs, or would, each turn. */
  upkeep: number;
  /** The advance to be learned first, for one the player may not have yet. */
  needs: string | null;
  isNow: boolean;
  isOffered: boolean;
};

/** Whether there can be a change, and if not for how long. */
export type ToldChange = {
  /** Whether an order of the player's would be heard now. */
  isOnTurn: boolean;
  /** Turns of Anarchy there are yet. */
  anarchy: number;
  /** Turns until the player can change again. */
  settling: number;
  /** Turns of Anarchy that what's asked about would bring. */
  cost: number;
};

export type ToldCivics = ToldChange & {
  kinds: { name: string; civics: ToldCivic[] }[];
};

export type ToldReligions = ToldChange & {
  /** Whether the player's civics have a state religion at all. */
  isAllowed: boolean;
  now: string | null;
  /** Whether they could go back to having none. */
  mayHaveNone: boolean;
  /** Those in the player's cities, and in how many of them. */
  religions: {
    id: string;
    name: string;
    cities: number;
    isOffered: boolean;
  }[];
};
