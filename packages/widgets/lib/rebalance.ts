// Rates that come to 100 between them, as one is moved (#1058, #2177): what the others have to be, with nothing drawn.

/** One of the rates, as it stands. */
export type Share = {
  value: number;
  /** The most it may be. */
  max: number;
  /** Held where it is, while the rates can come to 100 without moving it. */
  locked: boolean;
};

// Adds `amount` (or takes it, if it's negative) across the shares at `indexes` in equal parts, each kept within 0 and
//  its maximum, and returns what none of them had room for.
const spread = (
  values: number[],
  shares: Share[],
  indexes: number[],
  amount: number
): number => {
  let remaining = amount;

  while (remaining !== 0) {
    const room = indexes.filter((index) =>
      remaining > 0 ? values[index]! < shares[index]!.max : values[index]! > 0
    );

    if (room.length === 0) {
      break;
    }

    const chunk = Math.ceil(Math.abs(remaining) / room.length);

    room.forEach((index) => {
      const before = values[index]!,
        wanted =
          before + Math.sign(remaining) * Math.min(chunk, Math.abs(remaining));

      values[index] = Math.min(Math.max(wanted, 0), shares[index]!.max);
      remaining -= values[index]! - before;
    });
  }

  return remaining;
};

/**
 * The values that bring `shares` to 100 once the one at `moved` has been set to its new value, in the same order.
 *
 * The difference is shared between the others that aren't locked. What they can't take goes back to the one moved, and
 *  failing that to the locked ones: one whose value changes here has to be unlocked, so that what's shown is what's
 *  held. Only maximums that come to less than 100 between them leave the total short.
 */
export const rebalance = (shares: Share[], moved: number): number[] => {
  const values = shares.map(({ value }) => value),
    others = shares.map((share, index) => index).filter((i) => i !== moved),
    unlocked = others.filter((index) => !shares[index]!.locked),
    locked = others.filter((index) => shares[index]!.locked);

  [unlocked, [moved], locked].reduce(
    (remaining, indexes) => spread(values, shares, indexes, remaining),
    100 - values.reduce((total, value) => total + value, 0)
  );

  return values;
};

export default rebalance;
