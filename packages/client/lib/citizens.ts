// Which citizens the city screen draws, and with which sprites. Kept free of DOM
// imports so it can be tested in Node.

import { CitizenMood } from '@civ-clone/ui-protocol/types';
import { specialistFace, specialistIcons } from './specialists';
import { t } from 'i18next';

// Which citizens are drawn as women and which as men: a pattern taken from `seed` (a city's name), so the same city
//  always looks the same.
export const citizenMask = (seed: string): string =>
  (parseInt(seed.replace(/[^a-z]/gi, ''), 36) || 0).toString(2);

/**
 * The moods the engine sends for a city's workers; none under rules that don't send them.
 */
export const citizenMoods = (city: {
  citizens?: { moods: CitizenMood[] };
}): CitizenMood[] => city.citizens?.moods ?? [];

// Whether the `index`th citizen drawn for `seed` is a woman.
const isWoman = (seed: string, index: number): boolean => {
  const mask = citizenMask(seed);

  return mask[index % mask.length] === '0';
};

// The sprite for each mood, in order, with the face (woman or man) taken from the seed's mask.
export const citizenSprites = (moods: CitizenMood[], seed: string): string[] =>
  moods.map(
    (mood, index) => `city/people_${mood}_${isWoman(seed, index) ? 'f' : 'm'}`
  );

/**
 * The sprites to try for each mood, in order: the mood's own, then, for an angry citizen (Civ2's, M2c), the unhappy
 *  face, which the interface's art has where it has no angry one.
 */
export const citizenSpriteChoices = (
  moods: CitizenMood[],
  seed: string
): string[][] =>
  citizenSprites(moods, seed).map((sprite, index) =>
    moods[index] === 'angry'
      ? [sprite, sprite.replace('people_angry_', 'people_unhappy_')]
      : [sprite]
  );

/** Whether the citizen `index` along is a man, as a pack's own are drawn: in turn with women from the first, a man. */
export const isMan = (index: number, offset: number = 0): boolean =>
  (index + offset) % 2 === 0;

/**
 * A pack's own face for each mood (Civ2's people, M2c): `<mood>-<male|female>`, men and women in turn from the first
 *  citizen, a man, as Civ2 draws them, `offset` citizens along.
 */
export const peopleFaces = (
  moods: CitizenMood[],
  offset: number = 0
): string[] =>
  moods.map(
    (mood, index) => `${mood}-${isMan(index, offset) ? 'male' : 'female'}`
  );

/**
 * The sprites to try for each specialist, by its kind (`Entertainer`, a plugin's), carrying the seed's mask on after the
 * `workers` (#334): its icons (`specialistIcons`), a woman's first, as a woman's comes with the man's after it, for
 * assets imported before the women were added.
 */
export const specialistSprites = (
  kinds: string[],
  workers: number,
  seed: string
): string[][] =>
  kinds.map((kind, index) =>
    specialistIcons(kind, isWoman(seed, workers + index))
  );

/**
 * A pack's own face for each specialist (Civ2's people, M2c), by its kind, for the pack `pack`, or null for one it has
 *  none for: men and women in turn after the `workers`, as `peopleFaces` draws the workers.
 */
export const specialistPeopleFaces = (
  kinds: string[],
  pack: string,
  workers: number
): (string | null)[] =>
  kinds.map((kind, index) => specialistFace(kind, pack, isMan(index, workers)));

/**
 * A kind of specialist's name, `City.Specialist.<kind>`: for a plugin's with none in the player's language, its class's
 *  name in words ("Engineer Specialist" for `EngineerSpecialist`).
 */
export const specialistName = (kind: string): string =>
  t(`City.Specialist.${kind}`, {
    defaultValue: kind.replace(/([a-z0-9])([A-Z])/g, '$1 $2'),
  });

/** How many of a city's citizens are alike: in one mood, or one kind of specialist, by its type name. */
export type CitizenCount =
  | { mood: CitizenMood; count: number }
  | { specialist: string; count: number };

/**
 * A city's citizens, counted: the moods, happiest first, then the specialists, in the order given. Those with no one in
 *  them are left out.
 */
export const citizenCounts = (
  moods: CitizenMood[],
  specialists: string[]
): CitizenCount[] => {
  const count = <T>(list: T[], value: T): number =>
    list.filter((item) => item === value).length;

  return [
    ...(['happy', 'content', 'unhappy', 'angry'] as CitizenMood[])
      .filter((mood) => moods.includes(mood))
      .map((mood) => ({ mood, count: count(moods, mood) })),
    ...[...new Set(specialists)].map((specialist) => ({
      specialist,
      count: count(specialists, specialist),
    })),
  ];
};

/**
 * The citizens in words, for a screen reader, since they're otherwise only drawn as faces (#272): "3 happy, 2 content,
 * 1 unhappy, 1 Entertainer".
 */
export const citizenSummary = (
  moods: CitizenMood[],
  specialists: string[]
): string =>
  citizenCounts(moods, specialists)
    .map((counted) =>
      'mood' in counted
        ? t(`City.Citizens.${counted.mood}`, { count: counted.count })
        : t(`City.Citizens.Specialist.${counted.specialist}`, {
            count: counted.count,
            // A specialist from a plugin still reads as a number and its name.
            defaultValue: `${counted.count} ${specialistName(
              counted.specialist
            )}`,
          })
    )
    .join(t('City.Citizens.separator'));
