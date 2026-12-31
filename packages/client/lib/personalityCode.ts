/**
 * A computer seat's personality as a line of text (civ-clone/web-renderer#2361), to copy from one setup into another or
 *  pass to someone: each scale it has a place of its own on, by name, and how many steps it stands from the middle, as
 *  `Aggression+3 Militarism-2`. A scale left to its leader isn't written, and one set to the middle is, as `+0`.
 */

const SUFFIX = /Scale$/i;

/** `places` (from -1 to 1) as a code, for the `scales` offered in their order, at `steps` steps to each end. */
export const personalityCode = (
  places: { [scale: string]: number },
  scales: string[],
  steps: number
): string =>
  scales
    .filter((scale) => places[scale] !== undefined)
    .map((scale) => {
      // `|| 0`: the middle is `+0`, never `-0`.
      const at = Math.round(places[scale]! * steps) || 0;

      return `${scale.replace(SUFFIX, '')}${at < 0 ? '-' : '+'}${Math.abs(at)}`;
    })
    .join(' ');

/**
 * What a code says: a place for each of the `scales` it names, and the parts of it that name none of them or aren't a
 *  scale and a number of steps. Names go by any case, with or without `Scale`; steps beyond an end stop at it; a scale
 *  named twice takes the later.
 */
export const personalityFromCode = (
  code: string,
  scales: string[],
  steps: number
): { places: { [scale: string]: number }; unknown: string[] } => {
  const byName = new Map(
      scales.map((scale) => [scale.replace(SUFFIX, '').toLowerCase(), scale])
    ),
    places: { [scale: string]: number } = {},
    unknown: string[] = [];

  code
    .split(/[\s,;]+/)
    .filter((part) => part !== '')
    .forEach((part) => {
      const [, name, sign, count] =
          part.match(/^([A-Za-z]+?)(?:Scale)?:?([+-]?)(\d{1,3})$/i) ?? [],
        scale = name === undefined ? undefined : byName.get(name.toLowerCase());

      if (scale === undefined) {
        unknown.push(part);

        return;
      }

      const at = Math.min(steps, Number(count)) * (sign === '-' ? -1 : 1);

      places[scale] = at / steps || 0;
    });

  return { places, unknown };
};

/** Whether two codes put a seat at the same places, however each is written: in another order, or past the last step. */
export const sameCode = (
  a: string,
  b: string,
  scales: string[],
  steps: number
): boolean => {
  const [first, second] = [a, b].map((code) => {
    const { places, unknown } = personalityFromCode(code, scales, steps);

    return unknown.length > 0 ? null : personalityCode(places, scales, steps);
  });

  return first !== null && first === second;
};

export default personalityCode;
