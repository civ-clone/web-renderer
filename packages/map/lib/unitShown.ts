import { Unit } from '@civ-clone/ui-protocol/types';

/**
 * The unit a map draws for a tile's `units`: the active one, if it's there, or else the best defender, `atSea` (on
 *  water, not in a city) of those aboard nothing, so that it's the strongest ship, never a stronger unit it carries
 *  (#1962). None, at sea, if every one is aboard something: their ship has just moved on, and they're about to follow
 *  it (#2379). Only at sea, as a ship in port holds the units that were sleeping there, which defend it, and a unit
 *  that's just landed may still be sent as aboard till it's next sent.
 */
export const unitShown = (
  units: readonly Unit[],
  activeUnitId: string | null = null,
  atSea: boolean = false
): Unit | null => {
  const active = units.find((unit) => unit.id === activeUnitId);

  if (active !== undefined) {
    return active;
  }

  const candidates = atSea ? units.filter((unit) => !unit.aboard) : units;

  return (
    [...candidates].sort(
      (a, b) => (b.defence?.value ?? 0) - (a.defence?.value ?? 0)
    )[0] ?? null
  );
};

export default unitShown;
