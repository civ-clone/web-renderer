// A unit improvement's class chain (`__`) as the engine sends it for `Veteran`, a `Promotion` (base-unit-improvement-veteran
//  0.2), and for another promotion an add-on might add.
export const veteranChain = [
  'Veteran',
  'Promotion',
  'UnitImprovement',
  'DataObject',
];

export const promotionChain = (name: string): string[] => [
  name,
  'Promotion',
  'UnitImprovement',
  'DataObject',
];
