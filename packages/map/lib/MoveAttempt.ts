import { Coordinate, Unit } from '@civ-clone/ui-protocol/types';

/** How far towards its tile a unit trying a step is drawn, as a fraction of the way. */
export const attemptReach = 0.25;
/** How long it takes to get there, and to settle back once the step is refused, in milliseconds. */
export const attemptOut = 90;
export const attemptBack = 160;

/** A unit drawn part of the way from its tile to another, `reach` of the way. */
export type DrawnAttempt = {
  unit: Unit;
  from: Coordinate;
  to: Coordinate;
  reach: number;
};

/**
 * A step the rules may refuse (#968), as the map shows it: the unit nudges towards the tile and waits there for the
 *  answer. Made, it's drawn where it went; refused, it settles back, having always got as far as the nudge, however
 *  quick the answer.
 */
export class MoveAttempt {
  readonly unit: Unit;
  readonly from: Coordinate;
  readonly to: Coordinate;
  #refusedAt: number | null = null;
  #startedAt: number;

  constructor(unit: Unit, to: Coordinate, now: number) {
    // Where it stands now: an update refills the unit in place (#327).
    const { x, y } = unit.tile;

    this.unit = unit;
    this.from = { x, y };
    this.to = to;
    this.#startedAt = now;
  }

  refuse(now: number): void {
    this.#refusedAt = Math.max(now, this.#startedAt + attemptOut);
  }

  /** Whether the unit is as far as it goes, and stays there until the step is answered. */
  held(now: number): boolean {
    return this.#refusedAt === null && now >= this.#startedAt + attemptOut;
  }

  /** Whether the unit is back on its tile, the step refused. */
  over(now: number): boolean {
    return this.#refusedAt !== null && now >= this.#refusedAt + attemptBack;
  }

  /** The unit as it's drawn at `now`. */
  drawn(now: number): DrawnAttempt {
    const { unit, from, to } = this,
      out = Math.min(1, Math.max(0, now - this.#startedAt) / attemptOut),
      back =
        this.#refusedAt === null
          ? 0
          : Math.min(1, Math.max(0, now - this.#refusedAt) / attemptBack);

    return { unit, from, to, reach: attemptReach * out * (1 - back) };
  }
}

export default MoveAttempt;
