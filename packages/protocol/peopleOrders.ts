/**
 * What a city's people can be ordered to do now, for its own player's city screen: how many of them it takes to finish
 *  what it builds, and the unit one of them would be drafted as, each `null` where it can't be ordered. And whether the
 *  city can be razed, or abandoned, under rules that have that.
 */
export type PeopleOrders = {
  hurry: number | null;
  draft: { _: string } | null;
  raze?: boolean;
  abandon?: boolean;
};
