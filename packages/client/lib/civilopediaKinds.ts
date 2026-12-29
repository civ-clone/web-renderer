import { Registry } from '@civ-clone/ui-platform/lib/registry';
import { advanceName } from './advances';
import { leaderName } from './names';
import { t } from 'i18next';

/**
 * A kind of Civilopedia entry (#1821): where its section comes in the index, `order`, lowest first, and how an entry of
 *  it is named, `name`, from its class name. A game's plugin registers its own kinds, and names its entries in its own
 *  translations. A kind with no `name` names an entry `Civilopedia.name.<class name>`, or by its class name. The
 *  section's heading is `Civilopedia.section.<kind>`, and the line under an entry's name `Civilopedia.kind.<kind>`.
 */
export type CivilopediaKindEntry = {
  name?: (name: string) => string;
  order: number;
};

export const civilopediaKinds = new Registry<CivilopediaKindEntry>(
  'Civilopedia kind',
  (kind, id): void => {
    const { name, order } = (kind ?? {}) as Partial<CivilopediaKindEntry>;

    if (!/^[A-Za-z][A-Za-z0-9-]*$/.test(id)) {
      throw new TypeError(`${id} isn't a kind's name: it names a translation.`);
    }

    if (!Number.isFinite(order)) {
      throw new TypeError(`${id}'s order must be a number.`);
    }

    if (name !== undefined && typeof name !== 'function') {
      throw new TypeError(`${id}'s name must be a function.`);
    }
  }
);

// Civ1's order (advances, improvements, units, terrain), with what it showed elsewhere in between, each kind named from
//  the namespace the rest of the game names it from; then concepts.
(
  [
    ['advance', 10, (name) => advanceName(name)],
    // Under rules with ages (#1076).
    [
      'age',
      20,
      (name) => t(`Age.${name}.title`, { defaultValue: name, ns: 'science' }),
    ],
    [
      'improvement',
      30,
      (name) =>
        t(`Improvement.${name}.name`, { defaultValue: name, ns: 'city' }),
    ],
    [
      'wonder',
      40,
      (name) => t(`${name}.name`, { defaultValue: name, ns: 'wonder' }),
    ],
    [
      'unit',
      50,
      (name) => t(`${name}.name`, { defaultValue: name, ns: 'unit' }),
    ],
    [
      'government',
      60,
      (name) => t(`${name}.name`, { defaultValue: name, ns: 'government' }),
    ],
    [
      'spaceship',
      70,
      (name) => t(`${name}.name`, { defaultValue: name, ns: 'spaceship' }),
    ],
    [
      'tileImprovement',
      80,
      (name) =>
        t(`Improvement.${name}.name`, { defaultValue: name, ns: 'world' }),
    ],
    [
      'terrain',
      90,
      (name) => t(`${name}.name`, { defaultValue: name, ns: 'world' }),
    ],
    // The yields (#1276), by the words the effects say them in.
    [
      'yield',
      95,
      (name) => t(`Civilopedia.class.${name}`, { defaultValue: name }),
    ],
    // The leaders (#2361), as the setup names them.
    ['leader', 97, (name) => leaderName(name)],
    ['concept', 100, undefined],
  ] as [string, number, ((name: string) => string) | undefined][]
).forEach(([id, order, name]) =>
  civilopediaKinds.register(
    id,
    name === undefined ? { order } : { order, name }
  )
);

/** An entry's name, by its kind. */
export const kindName = (kind: string, name: string): string => {
  const named = civilopediaKinds.get(kind)?.name;

  return named === undefined
    ? t(`Civilopedia.name.${name}`, { defaultValue: name })
    : named(name);
};

/** The kinds' ids in the index's order. */
export const kindsInOrder = (): string[] =>
  civilopediaKinds
    .entries()
    .sort(([, a], [, b]) => a.order - b.order)
    .map(([id]) => id);

export default civilopediaKinds;
