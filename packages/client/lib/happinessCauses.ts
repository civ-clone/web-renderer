// Why a city's citizens are as they are, as the Happiness reports tell it: what made each change, or how they stand after
//  each of the rules' stages.

import {
  City,
  CitizenMood,
  CitizenStage,
  CityImprovementContent,
  MartialLaw,
  MilitaryUnhappiness,
  Unit,
} from '@civ-clone/ui-protocol/types';
import { citizenMoods } from './citizens';
import { getLabelForBuildableEntity } from '../components/lib/cityBuild';
import { reduceKnownYield } from './yieldMap';
import plainText from '@civ-clone/ui-platform/lib/plainText';
import { t } from 'i18next';

/** The moods a stage's counts come to (M2c): happy, content, unhappy, then angry, `workers` in all. */
export const stageMoods = (
  { happy, unhappy, angry }: CitizenStage,
  workers: number
): CitizenMood[] => {
  const angryShown = Math.min(angry, unhappy),
    unhappyShown = Math.min(unhappy, workers) - angryShown,
    happyShown = Math.min(happy, workers - unhappyShown - angryShown);

  return [
    ...new Array<CitizenMood>(happyShown).fill('happy'),
    ...new Array<CitizenMood>(
      Math.max(0, workers - happyShown - unhappyShown - angryShown)
    ).fill('content'),
    ...new Array<CitizenMood>(unhappyShown).fill('unhappy'),
    ...new Array<CitizenMood>(angryShown).fill('angry'),
  ];
};

/** One of the stages some rules work happiness out in: the citizens once it's been counted. */
export interface HappinessStage {
  key: string;
  // Text.
  label: string;
  moods: CitizenMood[];
}

/**
 * The stages, in the rules' order, or `null` for a city whose citizens aren't sent, or under rules that have none
 *  (Civ1), which have `happinessCauses` instead.
 */
export const happinessStages = (city: City): HappinessStage[] | null => {
  const stages = city.citizens?.stages;

  if (!stages || stages.length === 0) {
    return null;
  }

  const workers = citizenMoods(city).length;

  return stages.map((stage) => ({
    key: stage.name,
    label: t(`City.Happiness.stage.${stage.name}`, {
      defaultValue: stage.name,
    }),
    moods: stageMoods(stage, workers),
  }));
};

// A class name as words, for a reason nobody has named: `PopulationUnhappiness` as "Population unhappiness".
const classNameAsWords = (name: string): string => {
  // No lookbehind, which older browsers can't parse.
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .split(' ');

  return [
    words[0],
    ...words
      .slice(1)
      // An acronym keeps its capitals.
      .map((word) => (/^[A-Z0-9]+$/.test(word) ? word : word.toLowerCase())),
  ].join(' ');
};

/**
 * What a Happiness or Unhappiness yield the Happiness reports list as a cause is called, when the report has nothing
 *  better to draw for it (a building, a unit, the luxuries): `City.Happiness.reason.<class name>` from the
 *  translations, which a plugin adds for its own reasons, given the yield as `reason` to say more from, and
 *  its value as `count`, for plural forms (#1942); else the
 *  yield's own name (`<class name>.name` in `yield`); else its class name as words, never the class name as it is.
 */
export const happinessReasonLabel = (cityYield: {
  _: string;
  value?: unknown;
}): string =>
  plainText(`City.Happiness.reason.${cityYield._}`, {
    defaultValue: t(`${cityYield._}.name`, {
      defaultValue: classNameAsWords(cityYield._),
      ns: 'yield',
    }),
    reason: cityYield,
    ...(typeof cityYield.value === 'number' ? { count: cityYield.value } : {}),
  });

/** What changed some citizens' moods, for an interface to draw. */
export type HappinessReason =
  // An improvement, by its name, as text.
  | { kind: 'improvement'; label: string }
  // A unit keeping order.
  | { kind: 'martialLaw'; unit: Unit }
  // A unit away at war, which the city supports.
  | { kind: 'militaryUnhappiness'; unit: Unit }
  // The city's luxuries, and how many.
  | { kind: 'luxuries'; amount: number }
  // Anything else, a plugin's included, by its name, as text.
  | { kind: 'other'; label: string };

export interface HappinessCause {
  // The citizens once it's been counted.
  moods: CitizenMood[];
  reason: HappinessReason;
}

const happinessReason = (
  city: City,
  cityYield: { _: string }
): HappinessReason => {
  switch (cityYield._) {
    case 'CityImprovementContent':
      return {
        kind: 'improvement',
        label: getLabelForBuildableEntity(
          (cityYield as CityImprovementContent).cityImprovement
        ),
      };
    case 'MartialLaw':
      return { kind: 'martialLaw', unit: (cityYield as MartialLaw).unit };
    case 'MilitaryUnhappiness':
      return {
        kind: 'militaryUnhappiness',
        unit: (cityYield as MilitaryUnhappiness).unit,
      };
    case 'LuxuryHappiness':
      return {
        kind: 'luxuries',
        amount: reduceKnownYield(city.yields, 'Luxuries'),
      };
    default:
      return { kind: 'other', label: happinessReasonLabel(cityYield) };
  }
};

/** What made each change to the city's citizens, in the order they're counted. */
export const happinessCauses = (city: City): HappinessCause[] =>
  (city.citizens?.causes ?? []).map(({ moods, yield: cause }) => ({
    moods,
    reason: happinessReason(city, cause),
  }));
