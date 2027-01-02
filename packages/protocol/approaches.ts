// What a computer player's leader comes to the player with of its own accord, under rules where they do (Civilization IV's),
//  as `OfferTold.said`.

/** One thing that's given or asked for: an advance, a civic, a religion or a civilization by name, or so much gold. */
export type ApproachItem = {
  kind: string;
  name?: string;
  amount?: number;
  /** How many turns of Anarchy it would bring whoever takes it up. */
  anarchy?: number;
};

export type ApproachTold = {
  why: string;
  gives: ApproachItem[];
  wants: ApproachItem[];
};
