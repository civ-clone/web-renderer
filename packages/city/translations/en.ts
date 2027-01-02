// The city package's own text (#825).
import i18next from 'i18next';
import yieldMark from '@civ-clone/ui-protocol/yieldMark';

i18next.addResources('en', 'default', {
  'City.heritage.title': 'Culture',
  'City.heritage.gathered': `{{gathered, number}} ${yieldMark(
    'Culture'
  )}culture gathered`,
  'City.heritage.next': `{{gathered, number}} ${yieldMark(
    'Culture'
  )}culture gathered: borders grow at {{next, number}}`,
  'City.heritage.foreigners_one': '{{count, number}} citizen of the {{nation}}',
  'City.heritage.foreigners_other':
    '{{count, number}} citizens of the {{nation}}',
  'City.heritage.foreigners_resisting_one':
    '{{count, number}} citizen of the {{nation}}, resisting',
  'City.heritage.foreigners_resisting_other':
    '{{count, number}} citizens of the {{nation}}, {{resisting, number}} resisting',
  'City.heritage.share': '{{percent, number}}% of it belongs to the {{nation}}',
  'City.heritage.unrest_one':
    'In unrest: it does nothing it’s told for another turn',
  'City.heritage.unrest_other':
    'In unrest: it does nothing it’s told for another {{count, number}} turns',
  'CitySquares.action-disabled': '{{- label}}: {{- reason}}',
  // A tile shown beyond the city's own (#1976), which it can't work: `held` says who holds it.
  'CitySquares.beyond': '{{- tile}}, {{- held}}. {{- yields}}',
  'CitySquares.city': '{{- square}}, the city. {{- yields}}',
  'CitySquares.held.city': 'held by this city',
  'CitySquares.held.none': 'held by no one',
  'CitySquares.held.rival': "held by {{- city}}, a rival's city",
  'CitySquares.held.rivalUnseen': "held by a rival's city you haven't found",
  'CitySquares.held.sibling': 'held by {{- city}}, another of your cities',
  'CitySquares.free': '{{- square}}, not worked. {{- yields}}',
  'CitySquares.label':
    "The city's tiles: arrow keys move, Enter works or frees a tile",
  // Where a plugin offers something to do with some of the city map's tiles (#1976).
  'CitySquares.label-with-actions':
    "The city's tiles: arrow keys move, Enter works or frees a tile, or does what it says it does",
  'CitySquares.no-yields': 'Yields nothing',
  'CitySquares.taken': '{{- square}}, worked by another city',
  'CitySquares.unusable': "{{- square}}, can't be worked. {{- yields}}",
  'CitySquares.unusable-because':
    "{{- square}}, can't be worked: {{- reason}}. {{- yields}}",
  'CitySquares.worked': '{{- square}}, worked. {{- yields}}',
  // A tile a plugin offers an action for (#1976), as a click on it does: what the tile is, then the action.
  'CitySquares.with-action': '{{- tile}}. {{- action}}',
  'CitySquares.yield': '{{- name}}: {{value, number}}',
  'City.CompleteProduction.body':
    'Do you want to rush building of {{- item}} for {{spendCost.value, number}} $t({{spendCost.resource._}}.name, { "defaultValue": "{{spendCost.resource._}}", "ns": "yield" })? You currently have {{treasury.value, number}} $t({{treasury.yield._}}.name, { "defaultValue": "{{treasury.yield._}}", "ns": "yield" }) available.',
  // For a build a rule holds back (#959): `held` says, of the item, that it can't be completed yet.
  'City.CompleteProduction.body_held':
    'Do you want to rush building of {{- item}} for {{spendCost.value, number}} $t({{spendCost.resource._}}.name, { "defaultValue": "{{spendCost.resource._}}", "ns": "yield" })? You currently have {{treasury.value, number}} $t({{treasury.yield._}}.name, { "defaultValue": "{{treasury.yield._}}", "ns": "yield" }) available. {{- held}}',
  'City.SellImprovement.body':
    'Do you want to sell your {{- item}} for {{saleValue.value, number}} $t({{saleValue.resource._}}.name, { "defaultValue": "{{saleValue.resource._}}", "ns": "yield" })?',
  'City.Progress.per-turn': '{{count, number(signDisplay: exceptZero)}} / turn',
  'City.Rename.label': 'The name of your city',
  'City.Rename.title': 'City name',
  'City.anarchy': `No taxes or ${yieldMark(
    'Research'
  )}research are collected during Anarchy.`,
  // Where taxes go on being collected, as under Civilization II's rules.
  'City.anarchy_taxed': `No ${yieldMark(
    'Research'
  )}research is done during Anarchy.`,
  'City.size': '{{size, number}}',
  'City.pollution':
    'Pollution {{count, number}}: this city may pollute the land around it',
  // The trade routes with what the city supplies and demands, under rules with supply and demand (Civ2's, #1087).
  'City.trade': 'Trade',
  'City.trade-supplies': 'Supplies',
  'City.trade-demands': 'Demands',
  // Goods already carried by a route or a unit, or a demand already met.
  'City.trade-taken': '({{goods}})',
  'City.trade-supply-taken': '{{goods}}: already being traded',
  'City.trade-demand-taken': '{{goods}}: already met by a trade route',
  'City.trade-routes': 'Trade routes',
  'City.trade-route': '{{city}}: +{{trade, number}}',
  // With what it carries, under rules that keep it (Civ2's, M2d part 2).
  'City.trade-route_goods': '{{city}} ({{goods}}): +{{trade, number}}',
  // One that sends food away in place of trade (Civ2, #1087).
  'City.trade-route_food': '{{city}} ({{goods}}): {{food, number}}',
  // A build that turns the city's shields into gold (Capitalization, M2c).
  'City.Build.gold-per-turn_one': `{{count, number}} ${yieldMark(
    'Gold'
  )}gold per turn`,
  'City.Build.gold-per-turn_other': `{{count, number}} ${yieldMark(
    'Gold'
  )}gold per turn`,
  'City.Yield.summary':
    '{{- yield}}: {{made, number}}, {{used, number}} used, {{spare, number}} spare',
  'City.Yield.summary_made': '{{- yield}}: {{made, number}}',
  'City.Yield.summary_short':
    '{{- yield}}: {{made, number}}, {{used, number}} used, {{short, number}} short',
  'ConfirmationWindow.Generic.title': 'Are you sure?',
  'FindCity.no-cities': "You don't know of any cities yet.",
  'FindCity.title': 'Find City',
  'ReportTable.CityStatus.size': 'Size',
  'Progress.data': '{{progress, number}} / {{total, number}}',
  'Progress.amount': '{{progress, number}}',
  'SquareTooltip.list': '{{items, list(type: unit)}}',
  // The production lock (#1815): the toggle's name, its tooltip off and on, and the marker beside the city's build.
  'City.Build.lock': 'Lock production',
  'City.Build.lock-title':
    'Lock production: when the city runs out of things to build, it starts the last thing it finished again, if it’s a unit it can still build, without asking',
  'City.Build.lock-title-on':
    'Production is locked: when the city runs out of things to build, it starts the last thing it finished again, if it’s a unit it can still build. Press to unlock it',
  'City.Build.lock-marker': 'Production locked',
  'City.Build.unavailable': 'Can’t build…',
  'City.Build.change': 'Change',
  'City.Build.choose': 'Choose',
  'City.Build.title': '{{- item}}',
  'City.SellImprovement.sell': 'Sell',
  'City.Growth.size': 'Size {{size, number}}',
  'City.exit': 'Exit',
  // Closes the screen, and what it was opened over, to the city on the map (#2272): as Find City says it.
  'City.show-on-map': 'Show on map',
  'City.next': 'Next city',
  'City.previous': 'Previous city',
  'City.rename': 'Rename',
  // What a city's people can be ordered to do. What each costs is the rules' own text, by their context.
  'City.people.title': 'People',
  'City.people.hurry_one': 'Finish this build with a citizen',
  'City.people.hurry_other':
    'Finish this build with {{count, number}} citizens',
  'City.people.hurry-title': 'Spend citizens',
  'City.people.draft': 'Draft a citizen ({{unit}})',
  'City.people.draft-title': 'Draft a citizen',
});
