import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import Unit from '@civ-clone/core-unit/Unit';
import { defaultGame } from '@civ-clone/core-game/defaultGame';

type Transports = Pick<typeof defaultGame.transports, 'getByUnit' | 'hasUnit'>;

// The unit that has just stepped off what carried it, while the tiles it moved between are sent.
let leaving: Unit | null = null;

/** What carries `unit`, or `null` where it's aboard nothing. */
export const carrierOf = (
  unit: Unit,
  transports: Transports = defaultGame.transports
): Unit | null => {
  if (!transports.hasUnit(unit)) {
    return null;
  }

  // On more than one manifest would be the engine's bug: say nothing, rather than break the whole patch.
  try {
    return transports.getByUnit(unit).transport() as unknown as Unit;
  } catch {
    return null;
  }
};

/**
 * Sends (`send`) the tiles `unit` has just moved between. The engine says it's moved before it takes a unit that has
 *  left its ship off it, such as an aircraft taking off from a Carrier: it's sent as aboard nothing, or it wouldn't be
 *  drawn over the sea (#2379). One a ship carries moves after the ship, to where it is, and is still aboard.
 */
export const sendMoved = (
  unit: Unit,
  send: () => void,
  transports?: Transports
): void => {
  const carrier = carrierOf(unit, transports);

  leaving = carrier !== null && carrier.tile() !== unit.tile() ? unit : null;

  try {
    send();
  } finally {
    leaving = null;
  }
};

/** Whether `unit` is aboard something, as the maps are told. */
export const isAboard = (
  unit: Unit,
  transports: Transports = defaultGame.transports
): boolean => unit !== leaving && transports.hasUnit(unit);

/**
 * The id of the ship (or other transport) a unit is aboard, `null` where it's aboard nothing, so the maps show the ship
 *  at sea rather than a stronger unit it carries (#1962). Cargo a ship has woken to unload is still aboard, though no
 *  longer `Stowed`, so its `busy` can't say.
 */
export const aboard = (
  transports: typeof defaultGame.transports = defaultGame.transports
): AdditionalData =>
  new AdditionalData(Unit, 'aboard', (unit: Unit): string | null =>
    isAboard(unit, transports)
      ? carrierOf(unit, transports)?.id() ?? null
      : null
  );

export default aboard;
