import { Seat } from './seats';

// What a scenario is to the page before a game of it exists (#2353): a rule set New Game doesn't offer, whose seats
//  are fixed. The plugin that declares the set says it (`civ-clone.set.scenario` in its `package.json`), the build
//  carries it, and the worker tells the page with the set (`PluginSetOption.scenario`). Free of anything the page or
//  the worker alone has, so each uses it as it is, and a suite sends what the page sends.

/**
 * Why a game ended whose scenario couldn't place its opening (#2370): `@civ-clone/core-scenario`'s `REFUSED_REASON`,
 *  as a game's result names it. Such a game never began, so it has no score and nothing to keep playing, and the page
 *  says so and goes back to the menu.
 */
export const SCENARIO_REFUSED = 'scenario-refused';

/** One participant of a scenario, by class name, as a seat of the `seats` option names them. */
export type ScenarioSeat = {
  civilization: string;
  /** The leader it has: one of that civilization's. Left to the rules where it isn't given. */
  leader?: string;
  /** Whether a person may play it. The rest are always the computer's. */
  choosable: boolean;
};

export type ScenarioDescription = {
  /** Every seat, in the order the game seats them: a game of it has exactly these, one a person's at most. */
  seats: ScenarioSeat[];
  /** The grid its map is on, for the art to be readied before the game starts: square where it isn't given. */
  topologyId?: string;
  /**
   * Whether the Scenarios menu has it, as it does unless this is false: one only played as a chapter of a campaign
   *  (`campaign.ts`).
   */
  listed?: boolean;
};

/** The seats a person may choose from. */
export const choosableSeats = ({
  seats,
}: ScenarioDescription): ScenarioSeat[] =>
  seats.filter(({ choosable }) => choosable);

/**
 * The `seats` option for a game of `scenario` played as `playAs` (a civilization's class name): every seat of the
 *  scenario, in its order, that one a person's and the others the computer's. With `playAs` null every seat is the
 *  computer's, as a watched game's are. Throws for a seat a person may not choose, or one the scenario hasn't.
 */
export const scenarioSeats = (
  scenario: ScenarioDescription,
  playAs: string | null
): Seat[] => {
  if (
    playAs !== null &&
    !choosableSeats(scenario).some(
      ({ civilization }) => civilization === playAs
    )
  ) {
    throw new TypeError(
      `${JSON.stringify(
        playAs
      )} isn't a seat of this scenario a person may play.`
    );
  }

  return scenario.seats.map(
    ({ civilization, leader }): Seat => ({
      kind: civilization === playAs ? 'human' : 'computer',
      civilization,
      ...(leader === undefined ? {} : { leader }),
    })
  );
};

/**
 * Everything the page sets for a new game of `scenario` (`setOptions`): its seats, the level and every rule set as it
 *  starts. Nothing the scenario fixes itself is said: the size of its map, its grid and edges, how many play.
 */
export const scenarioOptions = (
  scenario: ScenarioDescription,
  playAs: string | null,
  difficulty: string
): { difficulty: string; ruleSets: []; seats: Seat[] } => ({
  difficulty,
  ruleSets: [],
  seats: scenarioSeats(scenario, playAs),
});

/**
 * `value` as a scenario's description, or what is wrong with it, said as the rest of "the set x has `scenario` …".
 *  The build checks each declaration with this (`tools/lib/pluginSets.js` has the same rules, for a build without
 *  TypeScript), and the worker anything it is handed.
 */
export const isScenarioDescription = (
  value: unknown
): value is ScenarioDescription => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const { seats, topologyId, listed } = value as {
    seats?: unknown;
    topologyId?: unknown;
    listed?: unknown;
  };

  return (
    Array.isArray(seats) &&
    seats.length > 0 &&
    seats.every(
      (seat) =>
        seat !== null &&
        typeof seat === 'object' &&
        typeof seat.civilization === 'string' &&
        seat.civilization !== '' &&
        (seat.leader === undefined ||
          (typeof seat.leader === 'string' && seat.leader !== '')) &&
        typeof seat.choosable === 'boolean'
    ) &&
    new Set(seats.map(({ civilization }) => civilization)).size ===
      seats.length &&
    (topologyId === undefined ||
      (typeof topologyId === 'string' && topologyId !== '')) &&
    (listed === undefined || typeof listed === 'boolean')
  );
};
