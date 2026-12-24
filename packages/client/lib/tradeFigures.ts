// What the cities bring in and what their improvements cost, as the Trade report and the treasury's tooltip count it.

import {
  City,
  CityImprovementMaintenanceGold,
  Player,
} from '@civ-clone/ui-protocol/types';
import { getLabelForBuildableEntity } from '../components/lib/cityBuild';
import { goldIncome } from './empireTotals';
import { t } from 'i18next';
import { yieldTotals } from './yieldMap';

/** A turn's gold: before upkeep, the upkeep, as a cost (so not negative), and what's left, which can be negative. */
export interface GoldFigures {
  income: number;
  upkeep: number;
  left: number;
}

/** A city's gold a turn. */
export const cityGold = ({ yields }: Pick<City, 'yields'>): GoldFigures => {
  const [income, used, left] = yieldTotals(yields, 'Gold');

  // `0 - used`, not `-used`, which makes no upkeep -0 (#816).
  return { income, upkeep: 0 - used, left };
};

/** All the cities' gold a turn. */
export const totalGold = (cities: Pick<City, 'yields'>[]): GoldFigures =>
  cities.map(cityGold).reduce(
    (total, { income, upkeep, left }) => ({
      income: total.income + income,
      upkeep: total.upkeep + upkeep,
      left: total.left + left,
    }),
    { income: 0, upkeep: 0, left: 0 }
  );

/** A line of the treasury's gold a turn: what it's called, as text, and the figure. */
export interface TreasuryFigure {
  source: string;
  label: string;
  perTurn: number;
}

/**
 * The treasury's gold a turn in the parts the top bar's tooltip shows, ending with the net the bar shows, where any part
 *  is beyond the cities' own, as with Capitalization or agreements, which `totalGold` can't count (#2281). `null` where
 *  the cities' totals say it all.
 */
export const treasuryFigures = (player: Player): TreasuryFigure[] | null => {
  const income = goldIncome(player),
    elsewhere = income.filter(
      ({ source }) => !['income', 'upkeep'].includes(source)
    );

  if (elsewhere.length === 0) {
    return null;
  }

  const part = (name: string): number =>
      income
        .filter(({ source }) => source === name)
        .reduce((total, { value }) => total + value, 0),
    figure = (source: string, perTurn: number): TreasuryFigure => ({
      source,
      label: t(`PlayerDetails.Treasury.Breakdown.${source}`, {
        defaultValue: source,
        interpolation: { escapeValue: false },
      }),
      perTurn,
    });

  return [
    figure('income', part('income')),
    // As a cost, as the totals and the tooltip give it.
    figure('upkeep', 0 - part('upkeep')),
    ...elsewhere.map(({ source, value }) => figure(source, value)),
    figure(
      'net',
      income.reduce((total, { value }) => total + value, 0)
    ),
  ];
};

/** What a kind of improvement costs to keep. */
export interface MaintenanceRow {
  // Its class name.
  key: string;
  // What it's called, as text (#472).
  name: string;
  count: number;
  // The gold a turn for each, as the first city found pays it: no rules so far charge cities differently.
  cost: number;
  // And for them all, at that.
  total: number;
}

/** What each kind of improvement costs to keep, across the cities, in the order they're first found. */
export const maintenance = (
  cities: Pick<City, 'yields'>[]
): MaintenanceRow[] => {
  const rows = new Map<string, MaintenanceRow>();

  cities
    .flatMap(({ yields }) => yields)
    .filter(
      (cityYield): cityYield is CityImprovementMaintenanceGold =>
        cityYield._ === 'CityImprovementMaintenanceGold'
    )
    .forEach(({ cityImprovement, value }) => {
      const key = cityImprovement._,
        cost = rows.get(key)?.cost ?? Math.abs(value),
        count = (rows.get(key)?.count ?? 0) + 1;

      rows.set(key, {
        key,
        name: getLabelForBuildableEntity(cityImprovement),
        count,
        cost,
        total: count * cost,
      });
    });

  return [...rows.values()];
};
