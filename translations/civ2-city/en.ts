import i18next from 'i18next';

// Civilization II's trade (M2d part 2, #1007), in our own words. The goods a Caravan or Freight carries are civ2-city's
//  sixteen keys (`lib/tradeRoutes`); the eight Civilization has too keep the words they have (`ui-protocol`), and these
//  are the other eight's.
i18next.addResources('en', 'default', {
  'TradeRoute.goods.Hides': 'Leather',
  'TradeRoute.goods.Wool': 'Fleece',
  'TradeRoute.goods.Beads': 'Trinkets',
  'TradeRoute.goods.Cloth': 'Linen',
  'TradeRoute.goods.Coal': 'Fuel',
  'TradeRoute.goods.Gold': 'Bullion',
  'TradeRoute.goods.Oil': 'Petroleum',
  'TradeRoute.goods.Uranium': 'Fissile ore',
});

// What a Caravan or Freight just built can carry (#1087): the goods, or food, by the words they have everywhere.
i18next.addResources(
  'en',
  'default',
  Object.fromEntries(
    [
      'Hides',
      'Wool',
      'Beads',
      'Cloth',
      'Salt',
      'Coal',
      'Copper',
      'Dye',
      'Wine',
      'Silk',
      'Silver',
      'Spice',
      'Gems',
      'Gold',
      'Oil',
      'Uranium',
      'Food',
    ].map((goods) => [
      `ChooseFromList.city.trade-goods.choice.${goods}`,
      `$t(TradeRoute.goods.${goods})`,
    ])
  )
);

// A delivery pays its bonus in gold and as much again in research (`ui-rules-civ2`'s notice, in place of the shared
//  one).
i18next.addResources('en', 'notification', {
  'Unit.trade-route-delivered.title': 'Trade route established',
  'Unit.trade-route-delivered.body': `Our traders from {{- home, cityName}} have sold their $t(TradeRoute.goods.{{goods}}, { "defaultValue": "{{goods}}", "ns": "default" }) in {{- city, cityName}}, earning {{bonus, number}} gold and as much again in research.`,
  // Where the city demanded them (#1087).
  'Unit.trade-route-delivered.in-demand.title': 'Trade route established',
  'Unit.trade-route-delivered.in-demand.body': `Our traders from {{- home, cityName}} have sold their $t(TradeRoute.goods.{{goods}}, { "defaultValue": "{{goods}}", "ns": "default" }) in {{- city, cityName}}, where it was in demand, earning {{bonus, number}} gold and as much again in research.`,
  'Unit.trade-route-delivered.food.title': 'Food delivered',
  'Unit.trade-route-delivered.food.body': `Our traders from {{- home, cityName}} have brought {{food, number}} food to {{- city, cityName}}.`,
  // Told to the city's owner, with what the city sends back.
  'Unit.trade-route-received.title': 'Traders arrive',
  'Unit.trade-route-received.body': `Traders of the $t(Generic.civilization-name.plural, { "civilization": "{{player.civilization._}}", "ns": "default" }) from {{- home, cityName}} have brought $t(TradeRoute.goods.{{goods}}, { "defaultValue": "{{goods}}", "ns": "default" }) to {{- city, cityName}}.`,
  'Unit.trade-route-received.returned.title': 'Traders arrive',
  'Unit.trade-route-received.returned.body': `Traders of the $t(Generic.civilization-name.plural, { "civilization": "{{player.civilization._}}", "ns": "default" }) from {{- home, cityName}} have brought $t(TradeRoute.goods.{{goods}}, { "defaultValue": "{{goods}}", "ns": "default" }) to {{- city, cityName}}. It sends them $t(TradeRoute.goods.{{returned}}, { "defaultValue": "{{returned}}", "ns": "default" }) in return.`,
  'City.food-route-ended.title': 'Food storage exhausted!',
  'City.food-route-ended.body': `{{- city, cityName}} has run out of food, and can no longer send any to {{- partner, cityName}}.`,
});
