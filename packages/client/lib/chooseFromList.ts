// The title and body of the window that asks the player to choose from a list the engine sends. Kept free of DOM
//  imports so it can be tested in Node.

import { sayingFor } from './choiceSayings';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';

// A key with no title of its own gets the default title, not the default body (#268).
export const chooseFromListTitle = (key: string, data: unknown): string =>
  sayingFor(
    key,
    (saying) => saying.title(data),
    () =>
      t(`ChooseFromList.${key}.title`, {
        data,
        defaultValue: t('ChooseFromList.default.title'),
      })
  );

// Set as text by every interface, so a name in it isn't escaped (#2222).
export const chooseFromListBody = (key: string, data: unknown): string =>
  sayingFor(
    key,
    (saying) => saying.body(data),
    () =>
      plainText(`ChooseFromList.${key}.body`, {
        data,
        defaultValue: t('ChooseFromList.default.body'),
      })
  );

// A choice with no label of its own shows its class name. A choice that is a plain value, such as the yes or no of
//  Civ2's Palace escape (M2c, `capture-city.palace-escape`), has a label for each value, and shows the value without.
//  None of the others (`null`, as a vote for nobody) has a label of its own beside theirs, which `choice.null` couldn't be.
export const chooseFromListChoice = (
  key: string,
  value: unknown,
  data?: unknown
): string =>
  sayingFor(
    key,
    (saying) => saying.choice(value, data),
    () => usualChoice(key, value)
  );

const usualChoice = (key: string, value: unknown): string =>
  value === null
    ? t(`ChooseFromList.${key}.none`, {
        defaultValue: t('ChooseFromList.default.none'),
      })
    : typeof value === 'object'
    ? t(`ChooseFromList.${key}.choice`, {
        value,
        defaultValue: (value as { _?: string })._,
      })
    : t(`ChooseFromList.${key}.choice.${String(value)}`, {
        defaultValue: String(value),
      });
