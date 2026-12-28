import { Firepower, HitPoints } from '@civ-clone/core-unit/Yields';
import { BaseYield } from '@civ-clone/core-unit/Rules/Yield';
import Fuel from '@civ-clone/base-unit-fuel/lib/Fuel';
import { RuleRegistry } from '@civ-clone/core-rule/RuleRegistry';
import Unit from '@civ-clone/core-unit/Unit';
import Yield from '@civ-clone/core-yield/Yield';

const base = (
  UnitType: typeof Unit,
  unitYield: Yield,
  rules: RuleRegistry
): number | undefined => {
  rules.process(BaseYield, UnitType, unitYield);

  return unitYield.value() > 0 ? unitYield.value() : undefined;
};

/** A type's hit points, firepower and fuel, before anything modifies them. What it has none of is left out. */
export const unitTypeStats = (UnitType: typeof Unit, rules: RuleRegistry) => ({
  hitPoints: base(UnitType, new HitPoints(), rules),
  firepower: base(UnitType, new Firepower(), rules),
  fuel: base(UnitType, new Fuel(), rules),
});

export default unitTypeStats;
