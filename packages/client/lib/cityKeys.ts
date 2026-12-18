import { City, Specialist } from '@civ-clone/ui-protocol/types';
import instanceOf from './instanceOf';
import { specialistForKey } from './specialists';

// What a key means while a city's screen is open, for an interface to read from the page its own way.

export type CityKeyCommand =
  | 'chooseProduction'
  | 'toggleAuto'
  | 'toggleLock'
  // Completes what's being built: what it costs is for the screen to show.
  | 'buy'
  | 'previous'
  | 'next'
  | 'close'
  | { changeSpecialist: Specialist };

export type CityKeyPress = {
  key: string;
  /** With Ctrl, Alt or Meta held. */
  modified: boolean;
  /** On a control of the screen's own, which Enter presses (#484). */
  onControl: boolean;
  /** In a field, where the arrows move the caret. */
  inField: boolean;
};

/**
 * Whether the city's production lock can be toggled (#1815): while it builds a unit, the only kind of item it can build
 *  again (read from the item's kind, as sent), or while it's locked, so a lock can always be undone.
 */
export const canToggleLock = (city: Pick<City, 'build'>): boolean =>
  city.build.locked === true ||
  instanceOf(city.build.building?.item ?? null, 'Unit');

/** What the key does, or null for one that isn't the screen's. A city that can't be changed (#58) only closes. */
export const cityKeyCommand = (
  { key, modified, onControl, inField }: CityKeyPress,
  city: Pick<City, 'build' | 'specialists'>,
  readOnly: boolean
): CityKeyCommand | null => {
  if (key === 'x' || key === 'X' || (key === 'Enter' && !onControl)) {
    return 'close';
  }

  if (readOnly) {
    return null;
  }

  switch (key) {
    case 'c':
    case 'C':
      return 'chooseProduction';

    // Auto on or off (#194).
    case 'a':
    case 'A':
      return 'toggleAuto';

    // The production lock on or off (#1815), for the unit the city is building.
    case 'l':
    case 'L':
      return canToggleLock(city) ? 'toggleLock' : null;

    case 'b':
    case 'B':
      return 'buy';

    // The previous or next city (#678).
    case 'ArrowLeft':
    case 'ArrowRight':
      return modified || inField
        ? null
        : key === 'ArrowLeft'
        ? 'previous'
        : 'next';
  }

  const specialist = modified
    ? null
    : specialistForKey(key, city.specialists ?? []);

  return specialist === null ? null : { changeSpecialist: specialist };
};
