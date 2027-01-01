// What the Civilopedia's effects (#1196) need wording for, as the page looks it up (`packages/reports/components/lib/
//  effects.ts`), checked against the en translations' source: each effect's wording, its scope's, and the name of each
//  class it names that has no entry of its own (a yield, a unit type, a trait), which would otherwise show its class
//  name ("GoldYield").

import { readFileSync } from 'fs';
import { join } from 'path';
import {
  CivilopediaEffectValue,
  CivilopediaEntry,
} from '@civ-clone/ui-protocol/civilopedia';
import { RequirementData } from '@civ-clone/ui-protocol/requirements';
import { clauses } from '@civ-clone/ui-reports/components/lib/effects';

// A rule set's own (`page-civ3/translations/effects`) after those every game has.
const translations = (more: string[] = []): string =>
  ['client/translations/en', 'reports/translations/en', ...more]
    .map((name) =>
      readFileSync(join(process.cwd(), 'packages', `${name}.ts`), 'utf8')
    )
    .join('\n');

const has = (source: string, key: string): boolean =>
  source.includes(`'${key}'`);

// Each effect's wording: its type and string fields, bar `scope`, and `_negative` below 0, under `squares.` for a tile
//  improvement's effect on the squares it's on (#1272). A plural or a `_zero` the page adds itself.
const effectKey = (effect: CivilopediaEntry['effects'][number]): string =>
  [
    `Civilopedia.effect.${effect.squares === undefined ? '' : 'squares.'}${
      effect.type
    }`,
    ...Object.entries(effect)
      .filter(
        ([field, value]) =>
          field !== 'type' && field !== 'scope' && typeof value === 'string'
      )
      .map(([, value]) => value),
    ...(typeof effect.value === 'number' && effect.value < 0
      ? ['negative']
      : []),
  ].join('_');

type Named = { class: string; name: string; entry?: boolean };

const classes = (value: CivilopediaEffectValue): Named[] => {
  if (value === null || typeof value !== 'object') {
    return [];
  }

  if (Array.isArray(value)) {
    return value.flatMap(classes);
  }

  return typeof value.class === 'string' && typeof value.name === 'string'
    ? [value as Named]
    : Object.values(value).flatMap(classes);
};

// The fields a clause says, apart from the wording (`clauses` in effects.ts), and the fields every wording may leave
//  unsaid: what the effect is (`type`), where it acts (`scope`, said by its own wording), its figure (`value`, said as
//  `value`, `count` or `percent`, or not at all) and whose effect it is (`subject`, the entry it's on).
const unsaid = ['type', 'scope', 'value', 'subject'];

// The placeholders the page fills in a wording besides an effect's own fields.
const filled = ['value', 'count', 'percent'];

// A wording's text, or each of its plurals', from the source, however it's split across lines.
const texts = (source: string, key: string): string[] =>
  [key, `${key}_one`, `${key}_other`].flatMap((name) => {
    const found = new RegExp(
      `'${name.replace(
        /[.*+?^${}()|[\]\\]/g,
        '\\$&'
      )}':\\s*(['"\`])([\\s\\S]*?)\\1`
    ).exec(source);

    return found === null ? [] : [found[2]!];
  });

/**
 * What `entries`' effects need wording for and have none, in en, by the keys the page would look up: the entry's kind's
 *  own wording first (`Civilopedia.effect.promotion.unit_movement`), then the plain one, each with its scope said in it
 *  first where it has one. `placeholders` lists a wording the page would pick that names a field the effect hasn't
 *  ("+1 move for your " where a promotion's moves have no `unit`), and `dropped` a field the effect has that neither
 *  its wording nor a clause says, which the page would leave out.
 */
export const missingWording = (
  entries: CivilopediaEntry[],
  more: string[] = []
): {
  effects: string[];
  scopes: string[];
  classes: string[];
  squares: string[];
  placeholders: string[];
  dropped: string[];
} => {
  const source = translations(more),
    keys = new Set(entries.map(({ key }) => key)),
    effects = entries.flatMap(({ effects }) => effects),
    unique = (items: string[]): string[] => Array.from(new Set(items)).sort(),
    worded = (key: string): boolean =>
      has(source, key) ||
      (has(source, `${key}_one`) && has(source, `${key}_other`)),
    // The wording the page would say each effect with, by the entry's kind, or its plain key where it has none.
    picked = entries.flatMap(({ kind, effects }) =>
      effects.map((effect) => {
        // A Wonder's effect with no scope is said as the `city` scope (`effectLines`); one of 0 by its `_zero` wording
        //  first, then without it.
        const whole = effectKey(effect),
          scope =
            kind === 'wonder' && effect.scope === undefined
              ? 'city'
              : effect.scope,
          said = effect.value === 0 ? `${whole}_zero` : whole,
          plain = [
            ...(typeof scope === 'string' ? [`${said}_scope_${scope}`] : []),
            said,
            ...(said === whole ? [] : [whole]),
          ],
          candidates = [
            ...plain.map((key) =>
              key.replace(
                /^Civilopedia\.effect\./,
                `Civilopedia.effect.${kind}.`
              )
            ),
            ...plain,
          ];

        return {
          effect,
          whole,
          key: candidates.find(worded) ?? null,
        };
      })
    ),
    named = (text: string): string[] =>
      Array.from(
        // `{{x}}`, `{{- x}}` or `{{x, format}}`.
        text.matchAll(/{{-?\s*(\w+)\s*(?:,[^}]*)?}}/g),
        ([, name]) => name!
      );

  return {
    effects: unique(
      picked.flatMap(({ whole, key }) => (key === null ? [whole] : []))
    ),
    scopes: unique(
      effects.flatMap(({ scope }) =>
        typeof scope === 'string' ? [`Civilopedia.effect.scope.${scope}`] : []
      )
    ).filter((key) => !has(source, key)),
    classes: unique(
      effects
        .flatMap((effect) =>
          Object.entries(effect)
            .filter(([field]) => field !== 'type' && field !== 'squares')
            .flatMap(([, value]) => classes(value))
        )
        .filter(({ class: key, entry }) => entry === false || !keys.has(key))
        .filter(
          ({ class: key, name }) =>
            !has(source, `Civilopedia.class.${key}`) &&
            !has(source, `Civilopedia.class.${name}`)
        )
        .map(({ class: key }) => key)
    ),
    // The squares an effect is on with no entry of their own (a base class, `Land`) are said as squares, not by the
    //  class's own wording, which can mean something else ("land units").
    squares: unique(
      effects
        .flatMap(({ squares }) => classes(squares ?? null))
        .filter(({ class: key, entry }) => entry === false || !keys.has(key))
        .filter(
          ({ class: key, name }) =>
            !has(source, `Civilopedia.square.${key}`) &&
            !has(source, `Civilopedia.square.${name}`)
        )
        .map(({ class: key }) => key)
    ),
    placeholders: unique(
      picked.flatMap(({ effect, key }) =>
        key === null
          ? []
          : texts(source, key)
              .flatMap(named)
              .filter(
                (name) =>
                  !filled.includes(name) &&
                  (effect as { [field: string]: unknown })[name] === undefined
              )
              .map((name) => `${key}: {{${name}}}`)
      )
    ),
    dropped: unique(
      picked.flatMap(({ effect, key }) => {
        // A wording for nothing (`upkeep_zero`, "No upkeep") has nothing of it to say, as the page has it.
        if (key === null || key.endsWith('_zero')) {
          return [];
        }

        const used = texts(source, key).flatMap(named);

        return Object.entries(effect)
          .filter(
            ([field, value]) =>
              !unsaid.includes(field) &&
              !clauses.includes(field) &&
              typeof value !== 'string' &&
              !used.includes(field)
          )
          .map(([field]) => `${key}: ${field}`);
      })
    ),
  };
};

/**
 * The conditions `requirements` name with no wording in en (#1317), by the keys `conditionText` looks up: the whole id,
 *  then the id without its package, `:` as `.`. Without either the page shows the id itself.
 */
export const missingConditions = (
  requirements: RequirementData[]
): string[] => {
  const source = translations();

  return Array.from(
    new Set(
      requirements.flatMap(({ targets }) =>
        targets.flatMap((target) =>
          'condition' in target ? [target.condition] : []
        )
      )
    )
  )
    .filter(
      (id) =>
        !has(source, `Civilopedia.condition.${id.replace(/:/g, '.')}`) &&
        !has(
          source,
          `Civilopedia.condition.${id
            .replace(/^[^:]*:/, '')
            .replace(/:/g, '.')}`
        )
    )
    .sort();
};

export default missingWording;
