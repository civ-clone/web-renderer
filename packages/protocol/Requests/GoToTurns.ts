import Request from '@civ-clone/core-data-client/Request';

// What a unit and the tile it might go to are, for `GoToTurns`.
export interface GoToTurnsAsked {
  unit: string;
  tile: string;
}

// About how many turns a GoTo would take (#2290): `turns` is the turns the unit would move on, 1 when it gets there
//  this turn, or `null` when there's a route but no estimate of it. `route` is `false` when there's no route.
export interface GoToTurnsAnswer {
  route: boolean;
  turns: number | null;
}

// Asked when the unit menu opens on a distant tile, for its Go to row, never with the actions: it searches for a route
//  (#307).
export class GoToTurns extends Request<[GoToTurnsAsked], GoToTurnsAnswer> {
  constructor(unit: string, tile: string) {
    super('goToTurns', { unit, tile });
  }
}

export default GoToTurns;
