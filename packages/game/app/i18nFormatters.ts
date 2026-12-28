import { i18n } from 'i18next';

// i18next's own escaping, for a value it would have escaped itself.
const entities: { [character: string]: string } = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
    '/': '&#x2F;',
  },
  escapeHtml = (value: string): string =>
    value.replace(/[&<>"'\/]/g, (character) => entities[character]!);

// What a text's `number(…)` can ask for. `style` isn't a name any text's value has, but is only taken as one we use.
const numberOptions = [
    'maximumFractionDigits',
    'maximumSignificantDigits',
    'minimumFractionDigits',
    'minimumIntegerDigits',
    'minimumSignificantDigits',
    'signDisplay',
    'useGrouping',
  ],
  numberStyles = ['decimal', 'percent'],
  numberFormats = new Map<string, Intl.NumberFormat>();

// One format for each language and set of options, as making one is far slower than using it.
const numberFormat = (
  lng: string | undefined,
  options: { [name: string]: unknown }
): Intl.NumberFormat => {
  const asked = Object.fromEntries(
      [
        ...numberOptions,
        ...(numberStyles.includes(options.style as string) ? ['style'] : []),
      ]
        .filter((name) => options[name] !== undefined)
        .map((name) => [name, options[name]])
    ),
    key = JSON.stringify([lng, asked]),
    known = numberFormats.get(key);

  if (known !== undefined) {
    return known;
  }

  // A language can come with an underscore (`?lng=en_GB`), which `Intl` doesn't take; i18next's own formatter swaps it.
  const format = new Intl.NumberFormat(lng?.replace(/_/g, '-'), asked);

  numberFormats.set(key, format);

  return format;
};

// What `cityName` reads of a city given whole.
type CityLike = {
  name: string;
  originalPlayer?: { civilization?: { _: string } };
};

// What `unitName` reads of a unit: what it is, and its own name, which only its own player's units come with (#2301).
type UnitLike = { _: string; name?: string | null };

// Formatters the translations use, added once i18next is initialised (they live on its services). `capitalise`
//  upper-cases the first letter, for a value that opens a sentence: `.nation` carries its own article ("the Aztec
//  Empire"), which stays lower case anywhere else in a sentence (#359).
//
// `cityName` gives a city's name from its founder's list, `civilization` (#2), or the name as it is when the list
//  doesn't have it, as for a city its player has renamed. The name is part of the key, and since i18next 25.3.3 a
//  nested `$t(…)` doesn't match a key with an apostrophe in it, as "Xi'an" has, so the lookup is done here. It reads
//  the resources rather than calling `t()`, which would reset the interpolation this runs inside. The name it falls
//  back to is escaped as the call asks, as the nested lookup's `defaultValue` was. Given a whole city, it reads the
//  name and founder from it.
//
// `unitName` gives what a notice calls a unit (#2301): its kind's name, `Musketman`, or with a name of its own, `Musketman
//  Ada`, as `UnitLabel.in-sentence` puts them. Another player's unit never comes with a name, so is named by its kind.
//  It's given the whole unit, `{{unit, unitName}}`, and returns text, which i18next escapes as the call asks, so a name
//  needn't go through a nested `$t(…)`'s JSON options, which a quote in it would break (#855). It reads the resources,
//  as `cityName` does.
//
// `number` replaces i18next's own, which hands `Intl.NumberFormat` every value the text was given: one called `unit`
//  ("Knight"), as a text naming a unit and its price has, is an option of its own there, isn't one it knows, and threw,
//  so the number was left as it was, with no separators. This hands on only the options a text's format can ask for.
export const addFormatters = (i18nInstance: i18n): void => {
  i18nInstance.services.formatter?.add(
    'capitalise',
    (value: string, lng: string | undefined): string => {
      const [first = '', ...rest] = value;

      return first.toLocaleUpperCase(lng) + rest.join('');
    }
  );

  i18nInstance.services.formatter?.add(
    'number',
    (
      value: number,
      lng: string | undefined,
      options: { [name: string]: unknown }
    ): string => numberFormat(lng, options).format(value)
  );

  i18nInstance.services.formatter?.add(
    'cityName',
    (
      value: string | CityLike,
      lng: string | undefined,
      options: {
        civilization?: string;
        interpolation?: { escapeValue?: boolean };
      }
    ): string => {
      // A city, as a string names it, `{{- city, cityName}}`: its name never goes into a nested `$t(…)`'s options,
      //  which are JSON, and which a name with a quote or a backslash in it broke (#855).
      const [name, civilization] =
          typeof value === 'string'
            ? [value, options.civilization]
            : [value.name, value.originalPlayer?.civilization?._],
        key = `${civilization}.${name}.name`,
        languages: readonly string[] = lng
          ? i18nInstance.services.languageUtils.toResolveHierarchy(lng)
          : i18nInstance.languages;

      for (const language of languages) {
        const name = i18nInstance.getResource(language, 'city', key);

        if (typeof name === 'string') {
          return name;
        }
      }

      const escapeValue =
        options.interpolation?.escapeValue ??
        i18nInstance.options.interpolation?.escapeValue ??
        true;

      return escapeValue ? escapeHtml(name) : name;
    }
  );

  i18nInstance.services.formatter?.add(
    'unitName',
    (value: UnitLike | null | undefined, lng: string | undefined): string => {
      if (typeof value !== 'object' || value === null) {
        return '';
      }

      const languages: readonly string[] = lng
          ? i18nInstance.services.languageUtils.toResolveHierarchy(lng)
          : i18nInstance.languages,
        resource = (namespace: string, key: string): string | null => {
          for (const language of languages) {
            const text = i18nInstance.getResource(language, namespace, key);

            if (typeof text === 'string') {
              return text;
            }
          }

          return null;
        },
        kind = resource('unit', `${value._}.name`) ?? value._,
        // A name is the player's own text, so a `$t(` or `{{` in it is kept from reading as i18next's own: with one,
        //  i18next stops nesting the whole text, and the notice's other names would show as `$t(…)` too. A word joiner,
        //  which shows as nothing, goes between their characters.
        name =
          typeof value.name === 'string' && value.name !== ''
            ? value.name.replace(
                /\$t\(|\{\{/g,
                (found: string) => found.slice(0, 1) + '\u2060' + found.slice(1)
              )
            : null;

      if (name === null) {
        return kind;
      }

      // Replaced by a function, so a `$` in either name is kept as it is.
      return (
        resource('default', 'UnitLabel.in-sentence') ?? '{{unit}} {{name}}'
      ).replace(/\{\{(unit|name)\}\}/g, (_, part: string) =>
        part === 'unit' ? kind : name
      );
    }
  );
};

export default addFormatters;
