// The kinds of specialist the city screen draws: the order it draws them in, which of them a number key refers to
//  (#107), and what each is drawn with. Kept free of DOM imports so it can be tested in Node.

import { Registry } from '@civ-clone/ui-platform/lib/registry';

/**
 * A pack's own face for a specialist (Civ2's people, M2c): what its `people` sprite's `{face}` is for it, or, where
 *  the pack has a man and a woman, both, each taken in turn as the pack's workers' faces are.
 */
export type SpecialistFace = string | { male: string; female: string };

/**
 * How the city screen draws a kind of specialist, by the engine's class name for it (`Entertainer`, a plugin's
 *  `EngineerSpecialist`):
 *  - `order`, where it's drawn among the city's specialists, lowest first, which is also the number key that picks it.
 *    The built-in ones are 10 (Entertainer), 20 (Tax collector) and 30 (Scientist); a kind with no entry comes last;
 *  - `icon`, the interface's sprite for it (`city/people_tax`, or one a plugin brings through `pluginArt`), and
 *    `womanIcon`, the one tried first for a woman, where there is one. Where the art has neither, it's drawn as an
 *    Entertainer;
 *  - `face`, a pack's own face for it (`SpecialistFace`) in any pack that has its own citizens, or `faces`, one for each
 *    such pack, by the pack's id, which comes before `face`. Without one, the pack's citizens' row draws it with
 *    `icon`.
 */
export type SpecialistKind = {
  order: number;
  icon: string;
  womanIcon?: string;
  face?: SpecialistFace;
  faces?: { [pack: string]: SpecialistFace };
};

const isSprite = (value: unknown): boolean =>
  typeof value === 'string' && value !== '';

const isFace = (face: unknown): boolean =>
  isSprite(face) ||
  (typeof face === 'object' &&
    face !== null &&
    isSprite((face as { male?: unknown }).male) &&
    isSprite((face as { female?: unknown }).female));

export const specialistKinds = new Registry<SpecialistKind>(
  'specialist kind',
  (kind, id): void => {
    const { order, icon, womanIcon, face, faces } = (kind ??
      {}) as Partial<SpecialistKind>;

    // The engine's name for the specialist's class, as it's sent.
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(id)) {
      throw new TypeError(`${id} isn't a specialist's class name.`);
    }

    if (!Number.isFinite(order)) {
      throw new TypeError(`${id}'s order must be a number.`);
    }

    if (!isSprite(icon) || (womanIcon !== undefined && !isSprite(womanIcon))) {
      throw new TypeError(`${id}'s icons must be sprites' names.`);
    }

    if (
      (face !== undefined && !isFace(face)) ||
      (faces !== undefined &&
        (typeof faces !== 'object' ||
          faces === null ||
          !Object.values(faces).every(isFace)))
    ) {
      throw new TypeError(
        `${id}'s faces must each be a face's name, or a man's and a woman's.`
      );
    }
  }
);

// The built-in ones, in the order they have always been drawn in.
(
  [
    ['Entertainer', 'luxury', 'entertainer'],
    ['TaxCollector', 'tax', 'tax-collector'],
    ['Scientist', 'science', 'scientist'],
  ] as [string, string, string][]
).forEach(([name, sprite, face], index) =>
  specialistKinds.register(name, {
    order: (index + 1) * 10,
    icon: `city/people_${sprite}`,
    womanIcon: `city/people_${sprite}_f`,
    face,
  })
);

const orderOf = (kind: string): number =>
  specialistKinds.get(kind)?.order ?? Infinity;

export const orderSpecialists = <Specialist extends { _: string }>(
  specialists: Specialist[]
): Specialist[] =>
  // Stable: those of one kind, or of kinds with no entry, stay in the order they came.
  [...specialists].sort((a, b) => {
    const [first, second] = [orderOf(a._), orderOf(b._)];

    return first === second ? 0 : first < second ? -1 : 1;
  });

// Keys 1–8 pick the 1st–8th specialist as drawn. Returns `null` for any other
// key, or when the city has fewer specialists than the number pressed.
export const specialistForKey = <Specialist extends { _: string }>(
  key: string,
  specialists: Specialist[]
): Specialist | null =>
  /^[1-8]$/.test(key)
    ? orderSpecialists(specialists)[parseInt(key, 10) - 1] ?? null
    : null;

/**
 * The interface's sprites to try for a specialist of `kind`, a woman or a man: its own (the woman's first, for a
 *  woman), then the Entertainer's, which a kind with no entry, or art without its icon, is drawn with.
 */
export const specialistIcons = (kind: string, woman: boolean): string[] => {
  const sprites = ({ icon, womanIcon }: SpecialistKind): string[] => [
    ...(woman && womanIcon !== undefined ? [womanIcon] : []),
    icon,
  ];

  return [
    ...new Set([
      ...(specialistKinds.has(kind) ? sprites(specialistKinds.get(kind)!) : []),
      ...sprites(specialistKinds.get('Entertainer')!),
    ]),
  ];
};

/**
 * The pack `pack`'s own face for a specialist of `kind` (`SpecialistKind.faces`, then `face`), as its `people`
 *  sprite's `{face}`: a man's where the face has both and `male`, otherwise a woman's. Null for a kind it has none
 *  for.
 */
export const specialistFace = (
  kind: string,
  pack: string,
  male: boolean
): string | null => {
  const entry = specialistKinds.get(kind),
    face =
      entry?.faces !== undefined &&
      Object.prototype.hasOwnProperty.call(entry.faces, pack)
        ? entry.faces[pack]
        : entry?.face;

  if (face === undefined) {
    return null;
  }

  return typeof face === 'string' ? face : male ? face.male : face.female;
};
