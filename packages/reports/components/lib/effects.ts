// What an entry does (#1196), in words: each effect the rules describe is said by its `type`, from the translation
//  `Civilopedia.effect.<type>`, so a plugin's effect needs only its wording, and the page knows no rules. The string
//  fields pick the wording's context (`yield_percent` with `of: 'base'` is `Civilopedia.effect.yield_percent_base`),
//  and a negative `value` adds `_negative`, a `value` of 0 `_zero`. Only `_zero` falls back to the wording without
//  it ("Upkeep: 0 gold a turn"): a missing context is never read as another, so a negative value is never said as
//  a positive one, and an effect with no wording for its context is left out, and logged once. The fields that
//  qualify an effect (`needs`, `replaces`, `from`…) each add a clause of their own. An entry's kind may word a type its
//  own way (`Civilopedia.effect.promotion.unit_movement`): on a promotion's page, its moves are the unit's own, where a
//  Wonder's name the units they're for.
import {
  CivilopediaClass,
  CivilopediaEffect,
  CivilopediaEffectValue,
  CivilopediaKind,
  yieldEntryKey,
} from '@civ-clone/ui-protocol/civilopedia';
import { EntriesByKey, classLink } from './requirements';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import i18next, { t } from 'i18next';
import { escape } from '@civ-clone/ui-widgets/lib/html';

// The fields a clause says, in the order they're said. `scope` (where it acts: `player`, every city of its owner;
//  `continent`, its owner's cities on its continent; none, its own city) is said last, by its own wording.
export const clauses: string[] = [
  'per',
  'inCitiesWith',
  'needs',
  'with',
  'replaces',
  'notWith',
  'against',
  'except',
  'notFor',
  'from',
  'until',
  'below',
  'atLeast',
  // When a promotion's strength applies (core-unit-promotion's `promotionStrength`, its `describe`): the terrain the
  //  unit defends on (`on`, as core-unit-promotion's own example has it), or attacks onto, and whether it's in a city,
  //  or attacks one. Each of the last two only when `true`.
  'on',
  'attackingOnto',
  'inCity',
  'attackingCity',
];

const isClass = (value: CivilopediaEffectValue): value is CivilopediaClass =>
  value !== null &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  typeof (value as { class?: unknown }).class === 'string';

const list = (items: string[], key: string): string =>
  items.length < 2
    ? items.join('')
    : plainText(key, {
        items: items.slice(0, -1).join(', '),
        last: items[items.length - 1],
      });

// A class with no entry (a yield, a trait) by its own wording, under its save key or its class name, which differ for
//  some (`GoldYield`, `Gold`), and otherwise by its class name; a class with one, as a link to it.
const saidClass = (
  value: CivilopediaClass,
  entries: EntriesByKey,
  wording: string | null
): string =>
  value.entry !== false && entries.has(value.class)
    ? classLink(value.class, entries)
    : escape(
        t(
          [
            ...(wording === null
              ? []
              : [`${wording}.${value.class}`, `${wording}.${value.name}`]),
            `Civilopedia.class.${value.class}`,
            `Civilopedia.class.${value.name}`,
          ],
          {
            defaultValue: value.name,
          }
        )
      );

/**
 * A yield as words with its icon before them (#1936), as the city screen shows it: marked for the page to draw the
 *  icon of its group in (`drawYieldIcons`), as a plugin's text can mark a yield it names the same way.
 */
export const yieldNamed = (value: CivilopediaClass, html: string): string =>
  value.yield === undefined
    ? html
    : `<span class="civilopedia-yield" data-yield-icon="${escape(
        value.yield
      )}">${html}</span>`;

// A yield's entry (#1276): its own (Corruption's), or else its group's (Gold's, for an improvement's upkeep in gold), by
//  key, where the page has one. A plugin's yield with an entry of another kind too (Faith, as a concept) has one as well.
const yieldEntryOf = (
  value: CivilopediaClass,
  entries: EntriesByKey
): string | undefined =>
  value.yield === undefined
    ? undefined
    : [yieldEntryKey(value.name), yieldEntryKey(value.yield)].find((key) =>
        entries.has(key)
      );

// A field as words: a class as a link to its entry, a list of them as "a, b and c" (or "a or b", for what it needs
//  one of), a number or word as it is.
const said = (
  value: CivilopediaEffectValue,
  entries: EntriesByKey,
  listKey: string = 'Civilopedia.list',
  // Wording to try first for a class with no entry, where the field says it its own way: the `squares` an effect is
  //  on (`Civilopedia.square.Land`, "any land square", where the class alone says "land units").
  wording: string | null = null
): string | null => {
  if (value === null) {
    return null;
  }

  if (isClass(value)) {
    const yieldEntry = yieldEntryOf(value, entries),
      // A yield's words link to its yield entry alone: not to its class's own entry as well.
      words = saidClass(
        yieldEntry === undefined ? value : { ...value, entry: false },
        entries,
        wording
      );

    // A yield links to its own entry, or its group's (#1276), in the words it's said in here ("gold a turn").
    return yieldNamed(
      value,
      yieldEntry === undefined
        ? words
        : `<a href="#" class="civilopedia-link" data-key="${escape(
            yieldEntry
          )}">${words}</a>`
    );
  }

  if (Array.isArray(value)) {
    const items = value
      .map((item) => said(item, entries, 'Civilopedia.list', wording))
      .filter((item): item is string => item !== null && item !== '');

    return items.length === 0 ? null : list(items, listKey);
  }

  return typeof value === 'object' ? null : escape(String(value));
};

const warned = new Set<string>();

// The fields any wording may leave unsaid: whose effect it is (`subject`, the entry it's on), and its figure (`value`),
//  which a wording may say as `value`, `count` or `percent`, or not at all.
const unsaid = ['subject', 'value'];

// Each field already checked against each wording that says an effect with it (`warnDropped`), as `wording field`.
const checked = new Set<string>();

/**
 * Warns, once for each wording and field, of a field of `effect` that `wording` doesn't say and that no clause does
 *  (a plugin's `describe` field the page has no words for), which would otherwise be left out without a word: by
 *  field, as one wording says many effects (each promotion's strength), not all with the same fields. Told by saying
 *  the wording with a marker in place of each field.
 */
const warnDropped = (
  wording: string,
  effect: CivilopediaEffect,
  replace: { [field: string]: string },
  count: number | undefined
): void => {
  // A wording for nothing (`upkeep_zero`, "No upkeep") has nothing of it to say.
  if (wording.endsWith('_zero')) {
    return;
  }

  const fields = Object.keys(replace).filter(
      (field) =>
        !unsaid.includes(field) &&
        typeof effect[field] !== 'string' &&
        !checked.has(`${wording} ${field}`)
    ),
    marker = (field: string): string => `\u0000${field}\u0000`;

  if (fields.length === 0) {
    return;
  }

  fields.forEach((field) => checked.add(`${wording} ${field}`));

  const marked = plainText(wording, {
      replace: Object.fromEntries(
        fields.map((field) => [field, marker(field)])
      ),
      count,
    }),
    dropped = fields.filter((field) => !marked.includes(marker(field)));

  if (dropped.length > 0) {
    console.warn(
      `Civilopedia: the wording '${wording}' doesn't say ${dropped
        .map((field) => `'${field}'`)
        .join(', ')}, which no clause says either.`
    );
  }
};

/** An effect as one line of HTML, or `null` when there's no wording for its type. */
export const effectLine = (
  effect: CivilopediaEffect,
  entries: EntriesByKey,
  kind: CivilopediaKind | null = null
): string | null => {
  const value = typeof effect.value === 'number' ? effect.value : null,
    words = Object.entries(effect)
      .filter(
        ([field, fieldValue]) =>
          field !== 'type' &&
          field !== 'scope' &&
          typeof fieldValue === 'string'
      )
      .map(([, fieldValue]) => fieldValue as string),
    sign = value !== null && value < 0 ? ['negative'] : [],
    // An effect a tile improvement has on the `squares` it's on (#1272), worded from the improvement's side.
    base = `Civilopedia.effect.${
      effect.squares === undefined ? '' : 'squares.'
    }${[effect.type, ...words].join('_')}`,
    // The wording with its whole context first; without `_zero` only if there's none for 0.
    whole = [base, ...sign, ...(value === 0 ? ['zero'] : [])].join('_'),
    // A wording may say its scope itself (`veteran_units_scope_player`), and then it isn't said again.
    scopedKey =
      typeof effect.scope === 'string'
        ? `${whole}_scope_${effect.scope}`
        : undefined,
    plainKeys = [
      ...(scopedKey === undefined ? [] : [scopedKey]),
      whole,
      ...(value === 0 ? [base] : []),
    ],
    // The entry's kind's own wording of each first, where it has one.
    keys = [
      ...(kind === null
        ? []
        : plainKeys.map((key) =>
            key.replace(/^Civilopedia\.effect\./, `Civilopedia.effect.${kind}.`)
          )),
      ...plainKeys,
    ],
    count = value === null ? undefined : Math.abs(value);

  // A wording may exist only with its plural (`content_one`), so it's looked for as it would be said: the first there
  //  is, as `t` takes it.
  const wording = keys.find((key) => i18next.exists(key, { count }));

  if (wording === undefined) {
    if (!warned.has(whole)) {
      warned.add(whole);

      console.warn(`Civilopedia: no wording for the effect '${whole}'.`);
    }

    return null;
  }

  // The fields as interpolation values only, so none can be read as one of `t`'s own options (`ns`, `count`…).
  const replace = Object.fromEntries(
      Object.entries(effect)
        .filter(
          ([field]) =>
            field !== 'type' && field !== 'scope' && !clauses.includes(field)
        )
        .map(([field, fieldValue]) => [
          field,
          said(
            fieldValue,
            entries,
            'Civilopedia.list',
            field === 'squares' ? 'Civilopedia.square' : null
          ) ?? '',
        ])
    ),
    main = plainText(keys, {
      replace: {
        ...replace,
        ...(value === null
          ? {}
          : {
              value: Math.abs(value),
              count,
              percent: Math.round(Math.abs(value) * 100),
            }),
      },
      count,
    }),
    // A clause may say the scope with it ("in all your cities with a Temple", `clause.inCitiesWith_player`), and
    //  then the scope isn't said again.
    scoped = (field: string): string | undefined =>
      typeof effect.scope === 'string'
        ? [`Civilopedia.effect.clause.${field}_${effect.scope}`].find((key) =>
            i18next.exists(key)
          )
        : undefined,
    typed = (field: string): boolean =>
      i18next.exists(`Civilopedia.effect.clause.${field}_${effect.type}`),
    scopeSaid = clauses.some(
      (field) =>
        effect[field] !== undefined &&
        !typed(field) &&
        scoped(field) !== undefined
    ),
    qualified = clauses
      .map((field) => {
        // A clause that's a yes or no (`inCity`) is said only for yes.
        const targets = said(
          effect[field] === false ? null : effect[field] ?? null,
          entries,
          field === 'needs' ||
            field === 'notWith' ||
            field === 'inCitiesWith' ||
            field === 'on' ||
            field === 'attackingOnto'
            ? 'Civilopedia.list_or'
            : 'Civilopedia.list'
        );

        return targets === null
          ? null
          : plainText(
              // A type may word a clause its own way (`clause.notFor_defence_multiplier`), before its scope does.
              [`Civilopedia.effect.clause.${field}_${effect.type}`].find(
                (key) => i18next.exists(key)
              ) ??
                scoped(field) ??
                `Civilopedia.effect.clause.${field}`,
              {
                targets,
              }
            );
      })
      // A type whose own wording already says a clause words it as nothing (`clause.against_attack_multiplier`).
      .filter((clause): clause is string => clause !== null && clause !== ''),
    // A type may word its scope its own way (`scope.player_unit_movement`), or not at all (an empty wording).
    scopeKey =
      typeof effect.scope === 'string'
        ? [
            `Civilopedia.effect.scope.${effect.scope}_${effect.type}`,
            `Civilopedia.effect.scope.${effect.scope}`,
          ].find((key) => i18next.exists(key))
        : undefined;

  // A scope with no wording would read as the effect's own city, so it's said to be missing.
  if (typeof effect.scope === 'string' && scopeKey === undefined) {
    const missing = `Civilopedia.effect.scope.${effect.scope}`;

    if (!warned.has(missing)) {
      warned.add(missing);

      console.warn(`Civilopedia: no wording for the scope '${missing}'.`);
    }
  }

  warnDropped(wording, effect, replace, count);

  const scope =
    scopeSaid ||
    // The wording it's said with says its scope itself (`…_scope_player`, the kind's own or the plain one).
    (typeof effect.scope === 'string' &&
      wording.endsWith(`_scope_${effect.scope}`)) ||
    scopeKey === undefined ||
    t(scopeKey) === ''
      ? []
      : [t(scopeKey)];

  return [main, ...qualified, ...scope].join(', ');
};

// What a square gives, or what Pollution takes from it (#621), said before what it costs (#620); what a city pays for
//  an entry, said after what it does.
const first: string[] = [
    'terrain_yield',
    'improvement_yield',
    'improvement_yield_percent',
    'tile_yield_halved',
    'square_yield_percent',
    // What a tile improvement does for a defender (#1272), with what it gives.
    'square_defence_multiplier',
  ],
  last: string[] = ['upkeep'];

// What work on a terrain makes of it, then how long each job there takes (#1312): together, before the upkeep. Not a tile
//  improvement's own, on the tiles it's on, whose page is about the one job.
const work: string[] = ['converts_to', 'improvement_turns'];

// The yields in `first`'s order, the rest in the rules' order between them and the work and upkeep.
const rank = ({ type, squares }: CivilopediaEffect): number =>
  first.includes(type)
    ? first.indexOf(type) - first.length
    : last.includes(type)
    ? work.length + 1
    : squares === undefined
    ? work.indexOf(type) + 1
    : 0;

// The improvement a terrain's line is about, by its save key: its bonuses and its jobs are said in the same order
//  whichever rules they come from (#1312), which each game has in an order of its own.
const improvementOf = ({ type, squares, improvement }: CivilopediaEffect) =>
  squares === undefined &&
  (first.includes(type) || work.includes(type)) &&
  improvement !== undefined &&
  isClass(improvement)
    ? improvement.class
    : '';

const inOrder = (a: CivilopediaEffect, b: CivilopediaEffect): number => {
  const [one, other] = [improvementOf(a), improvementOf(b)];

  return rank(a) - rank(b) || (one < other ? -1 : one > other ? 1 : 0);
};

/**
 * An entry's effects, as lines of HTML, a tile's yields first, and the work done on it and its upkeep last. The same
 *  line from two rules (a rule set that describes what it takes the place of, alongside the rule it replaces) is said
 *  once.
 */
export const effectLines = (
  effects: CivilopediaEffect[],
  entries: EntriesByKey,
  kind: CivilopediaKind | null = null
): string[] =>
  Array.from(
    new Set(
      // `sort` is stable, so the rest keep the rules' order.
      [...effects]
        .sort(inOrder)
        // A Wonder's effect with no scope acts in its own city, which an improvement's plainly does but a Wonder's
        //  might not (#1318): said as the `city` scope, worded only for the types that act on a city.
        .map((effect) =>
          kind === 'wonder' && effect.scope === undefined
            ? { ...effect, scope: 'city' }
            : effect
        )
        .map((effect) => effectLine(effect, entries, kind))
        .filter((line): line is string => line !== null)
    )
  );
