// What the rules' own world generator lets a new game choose about its world (Civ2's climate, say), as the worker says
//  it (`WorldSizes`): which of each choice's values was picked, and what the engine is told. Rules that offer none
//  (Civ1's) have the page's own numbers for the land instead.

import {
  WorldChoiceOption,
  WorldSizesAnswer,
} from '@civ-clone/ui-protocol/Requests/WorldSizes';

/** The value picked of each choice, by their keys. One left out is random. */
export type WorldChoicesPicked = { [choice: string]: string };

/** The choices the rules offer, in their order: none from rules that leave the land to the page. */
export const offeredWorldChoices = (
  answer: WorldSizesAnswer | null | undefined
): WorldChoiceOption[] => answer?.choices ?? [];

/** Those of `picked` that are among `choices`: what's kept from before may be another game's, or a value since gone. */
export const usableWorldChoices = (
  choices: WorldChoiceOption[],
  picked: WorldChoicesPicked = {}
): WorldChoicesPicked =>
  Object.fromEntries(
    choices
      .filter(({ key, values }) =>
        values.some((value) => value.key === picked[key])
      )
      .map(({ key }) => [key, picked[key]!])
  );

/**
 * The engine options that make `picked` so. Every one of `choices` is among them, one that's random as null, which is
 *  the same to the engine as never set: the worker may still have what a game before this one was given.
 */
export const worldChoiceOptions = (
  choices: WorldChoiceOption[],
  picked: WorldChoicesPicked = {}
): { [option: string]: boolean | number | string | null } =>
  Object.fromEntries(
    choices.map(({ key, values }) => [
      key,
      values.find((value) => value.key === picked[key])?.value ?? null,
    ])
  );
