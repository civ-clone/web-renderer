import i18next from 'i18next';
import { unitTypeName } from './names';

// What the help calls the unit that founds cities (#2353): `{{- settlers}}` in any of the page's words, which i18next
//  fills in wherever nothing else is given for it. Settlers, until a game's worker names another (`CityFounders`), and
//  again once that game is left.

const named = (unit: string): void => {
  const interpolation = (i18next.options.interpolation ??= {});

  interpolation.defaultVariables = {
    ...interpolation.defaultVariables,
    settlers: unitTypeName(unit),
  };
};

/** Has the help name `unit`, a unit's class, as what founds cities; Civilization's Settlers for `null`. */
export const setCityFounder = (unit: string | null): void =>
  named(unit ?? 'Settlers');

export default setCityFounder;
