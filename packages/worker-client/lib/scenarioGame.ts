// Whether the game this worker plays is a scenario's (#2353): one whose rule set says it is one
//  (`civ-clone.set.scenario`). `Game` says so as it fixes the set, for a new game and a loaded one alike, and one
//  worker plays one set. A scenario's ending has its score, but no rating and so no place in the Hall of Fame: the
//  rating measures a whole game of Civilization against its famous leaders, which a scenario isn't.

let scenario = false;

/** Says whether the set this worker has fixed is a scenario. */
export const setScenarioGame = (is: boolean): void => {
  scenario = is;
};

export const isScenarioGame = (): boolean => scenario;
