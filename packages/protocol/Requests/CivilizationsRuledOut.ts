import Request from '@civ-clone/core-data-client/Request';

/** The map a new game is set up to be played on, as the setup sends it to start the game (#2298). */
export type SetupMap = {
  topologyId: string;
  earth: boolean;
  width: number;
  height: number;
};

/** The map, and each seat's civilization (its class name), `null` for a seat that leaves it to chance. */
export type CivilizationsRuledOutQuery = {
  map: SetupMap;
  seats: (string | null)[];
};

/**
 * For each seat, the civilizations it can't have beside the other seats' (#2298): those the rules keep off the map
 *  with one of them, such as two whose starts on the Earth are too close. Empty for a seat when nothing is ruled out.
 */
export class CivilizationsRuledOut extends Request<
  [CivilizationsRuledOutQuery],
  string[][]
> {
  constructor(query: CivilizationsRuledOutQuery) {
    super('civilizationsRuledOut', query);
  }
}

export default CivilizationsRuledOut;
