import { TOptions, t } from 'i18next';

/**
 * The player's language for `key`, as `t` gives it, to be shown as text (#2183): a text node, an attribute, or words for
 *  another text. `t` escapes the values put into it for HTML, which would show a name with `&` or `'` in it as `&amp;`
 *  or `&#39;` there (#704). Use `t` for what goes into markup, unless the
 *  values are markup themselves, or escaped already.
 */
export const plainText = (
  key: string | string[],
  options: TOptions = {}
): string => t(key, { ...options, interpolation: { escapeValue: false } });

export default plainText;
