// What a personality costs to build (civ-clone/web-renderer#2361), as a character's traits are bought: a fixed number of
//  points, spent on how far each of its scales stands from the middle. Kept free of DOM imports so it can be tested in
//  Node.

/**
 * The points there are to spend: three scales at their ends, as far as the original leaders stand out.
 */
export const personalityBudget = 27;

/**
 * What each step away from the middle costs, the first to the last. Each costs as much as the one before or more, so
 *  standing out a little on many scales is cheaper than standing at the end of a few. Both ways cost the same: a
 *  friendly leader isn't a weaker one.
 */
export const personalityStepCosts = [1, 1, 2, 2, 3];

/** What a scale `steps` steps from the middle costs, either way. */
export const placeCost = (steps: number): number =>
  personalityStepCosts
    .slice(0, Math.round(Math.abs(steps)))
    .reduce((total, cost) => total + cost, 0);

/** What `places` (from -1 to 1) cost together. A scale left to its leader has none there, and costs nothing. */
export const personalityCost = (places: { [scale: string]: number }): number =>
  Object.values(places).reduce(
    (total, place) => total + placeCost(place * personalityStepCosts.length),
    0
  );

/**
 * How far towards `wanted` steps on `scale` the points reach, beside the other `places`: `wanted` itself where there
 *  are enough. One already past what there is can still come back towards the middle.
 */
export const affordableSteps = (
  places: { [scale: string]: number },
  scale: string,
  wanted: number
): number => {
  const { [scale]: was, ...others } = places,
    most = Math.max(
      personalityBudget - personalityCost(others),
      personalityCost({ [scale]: was ?? 0 })
    );

  let steps = Math.abs(wanted);

  while (placeCost(steps) > most) {
    steps--;
  }

  // `|| 0`: the middle is never `-0`.
  return Math.sign(wanted) * steps || 0;
};

const storageKey = 'civ.personality-limit';

/** Whether this browser's player holds every personality to the points there are: not until they ask. */
export const pointsLimited = (
  storage: () => Pick<Storage, 'getItem'> | null = () =>
    globalThis.localStorage ?? null
): boolean => {
  try {
    return storage()?.getItem(storageKey) === 'true';
  } catch {
    return false;
  }
};

/** Holds them to it, or no longer. Whether the browser kept that. */
export const limitPoints = (
  limited: boolean,
  storage: () => Pick<Storage, 'setItem'> | null = () =>
    globalThis.localStorage ?? null
): boolean => {
  try {
    const to = storage();

    to?.setItem(storageKey, String(limited));

    return to !== null;
  } catch {
    return false;
  }
};

export default personalityCost;
