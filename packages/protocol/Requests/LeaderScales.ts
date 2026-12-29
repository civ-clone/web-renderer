import Request from '@civ-clone/core-data-client/Request';
import { SeatPersonality } from '../lib/seats';

/** A seat being set up: its leader by class name, or null while that's left to chance, and the places it's been given. */
export type LeaderScalesQuery = {
  leader: string | null;
  personality: SeatPersonality;
};

/**
 * The scales a computer seat can be given a place on (civ-clone/web-renderer#2361), by class name, in the order to
 *  offer them; and, asked of a seat, where it would stand on each were that one left alone: where its leader does, or
 *  where the scales that one follows put it, the seat's other places among them. `follows` says which scales each one
 *  follows while it's left alone, by class name, for those that follow any: a setup lists it under the first.
 */
export type LeaderScalesAnswer = {
  scales: string[];
  unset: { [scale: string]: number };
  follows?: { [scale: string]: string[] };
};

export class LeaderScales extends Request<
  [LeaderScalesQuery | null],
  LeaderScalesAnswer
> {
  constructor(query: LeaderScalesQuery | null = null) {
    super('leaderScales', query);
  }
}

export default LeaderScales;
