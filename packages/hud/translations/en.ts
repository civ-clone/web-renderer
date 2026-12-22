// The HUD package's own text (#825).
import i18next from 'i18next';
import yieldMark from '@civ-clone/ui-protocol/yieldMark';

i18next.addResources('en', 'default', {
  // Civ2's Fundamentalism: research takes no more than half of each city's trade, whatever its rate (M2d).
  'Actions.AdjustTradeRates.limited': `Under this government, {{rate}} gets no more than {{limit}}% of each city’s ${yieldMark(
    'Trade'
  )}trade, however high its rate. The rest goes to taxes.`,
  // What the rates give, as the trade rates window shows it while they're moved (#1058).
  'Actions.AdjustTradeRates.Effect.cities_zero': 'None',
  'Actions.AdjustTradeRates.Effect.cities_one': '{{count, number}} city',
  'Actions.AdjustTradeRates.Effect.cities_other': '{{count, number}} cities',
  'Actions.AdjustTradeRates.Effect.disorder': 'In disorder',
  'Actions.AdjustTradeRates.Effect.gold': 'Gold',
  'Actions.AdjustTradeRates.Effect.per-turn':
    '{{perTurn, number(signDisplay: exceptZero)}} / turn',
  'Actions.AdjustTradeRates.Effect.research': 'Research',
  'Actions.AdjustTradeRates.Effect.was': '(was {{value, number}})',
  // Moves made after End Turn is sent, before it's answered (#1183).
  'Actions.AdjustTradeRates.held':
    'Ending your turn: these rates are applied only if it goes on.',
  // The tooltip over a city's banner on the map (#747).
  'CityBanner.grows': 'Grows to size {{size, number}}',
  'CityBanner.progress':
    '$t(Progress.data, { "progress": {{progress}}, "total": {{total}} }) · $t(Progress.turns, { "count": {{turns}} })',
  // A build a rule holds (#959): `held` says what it waits for in place of the turns once paid for, and that it can't
  //  be completed yet after them before.
  'CityBanner.held':
    '$t(Progress.data, { "progress": {{progress}}, "total": {{total}} }) · {{- held}}',
  'CityBanner.cannot-complete':
    '$t(Progress.data, { "progress": {{progress}}, "total": {{total}} }) · $t(Progress.turns, { "count": {{turns}} }) · {{- held}}',
  'CityBanner.starving':
    '$t(Progress.data, { "progress": {{progress}}, "total": {{total}} }) · $t(CitiesList.starving)',
  'CityWindow.nothing': 'Nothing in production',
  'ChoiceWindow.civilopedia': 'More in the Civilopedia',
  // The sidebar's list of cities (#700).
  'CitiesList.disorder': 'Civil disorder',
  'CitiesList.empty': 'No cities yet.',
  'CitiesList.no-build': 'Nothing to build',
  'CitiesList.show-all': 'Show all ({{count, number}})',
  'CitiesList.show-fewer': 'Show fewer',
  'CitiesList.starving': 'Starving',
  'GameDetails.difficulty': '{{difficulty}} level',
  'GameDetails.turn': '{{turn, number}}',
  'Observer.pause': 'Pause',
  'Observer.paused': 'Paused between turns',
  'Observer.play': 'Play',
  'Observer.player': '{{civilization}} ({{leader}})',
  'Observer.player_no-leader': '{{civilization}}',
  'Observer.title': 'Watching the game',
  'Observer.civilizations': 'As these civilizations see it',
  'Observer.view-as': 'See the game as',
  'Observer.whole-map': 'The whole map',
  'PlayerDetails.Government.body_anarchy': `{{government}} ($t(Progress.turns-left, { "count": {{turns}} }))`,
  'PlayerDetails.Government.body_choosing':
    '{{government}} (choose a new government)',
  'PlayerDetails.Government.body_settled': '{{government}}',
  'PlayerDetails.Government.revolution':
    '{{title}} ($t(Actions.Revolution.title))',
  'PlayerDetails.Age.title': 'Age',
  'PlayerDetails.Government.title': 'Government',
  'PlayerDetails.header': '{{leader}} of the {{nation}}',
  'PlayerDetails.opens': '{{title}} ({{opens}}, {{key}})',
  'PlayerDetails.Researching.Breakdown.per-turn': 'Per turn',
  'PlayerDetails.Researching.Breakdown.progress': 'Progress',
  'PlayerDetails.Researching.Breakdown.turns': 'Done in',
  'PlayerDetails.Researching.detail_notresearching': 'choose an advance',
  'PlayerDetails.Researching.detail_notresearching-anarchy':
    'no research during Anarchy',
  'PlayerDetails.Researching.detail_researching':
    '$t(Progress.turns, { "count": {{turns}} })',
  'PlayerDetails.Researching.detail_researching-anarchy':
    'no research during Anarchy',
  'PlayerDetails.Researching.progress': `$t(Progress.data, { "progress": {{progress}}, "total": {{cost}} }) ($t(Progress.per-turn, { "count": {{perTurn}} }))`,
  'PlayerDetails.Researching.title': 'Researching',
  'PlayerDetails.Researching.value_notresearching': 'Nothing',
  'PlayerDetails.Researching.value_researching': '{{researching}}',
  'PlayerDetails.TradeRates.rate': '{{name}} {{value, number}}%',
  'PlayerDetails.TradeRates.title':
    '$t(Actions.AdjustTradeRates.title) ({{key}})',
  // Civ2's cities building Capitalization, as civ2-city's `Income` names them.
  'PlayerDetails.Treasury.Breakdown.capitalization':
    '$t(city:Improvement.Capitalization.name)',
  'PlayerDetails.Treasury.Breakdown.income': 'Income',
  'PlayerDetails.Treasury.Breakdown.net': 'Net',
  'PlayerDetails.Treasury.Breakdown.treasury': 'In the treasury',
  'PlayerDetails.Treasury.Breakdown.upkeep': 'Upkeep',
  'PlayerDetails.Treasury.detail':
    '{{perTurn, number(signDisplay: exceptZero)}} / turn',
  'PlayerDetails.Treasury.detail_anarchy': 'no taxes during Anarchy',
  'PlayerDetails.Treasury.title': 'Treasury',
  'PlayerDetails.Treasury.value': '{{value, number}}',
  'PlayerDetails.Warming.title': 'Global warming',
  'PlayerDetails.Warming.value_0': 'Slight',
  'PlayerDetails.Warming.value_1': 'Rising',
  'PlayerDetails.Warming.value_2': 'High',
  'PlayerDetails.Warming.value_3': 'Imminent',
  'Progress.turns-left_one': '{{count, number}} turn left',
  'Progress.turns-left_other': '{{count, number}} turns left',
  // The sidebar's Power list (#701, #708).
  'PowerList.empty': 'No rankings yet.',
  'PowerList.power': '{{power, number}}',
  'PowerList.rank': '{{rank, number}}.',
  'PowerList.show-all': 'Show all ({{count, number}})',
  'PowerList.show-fewer': 'Show fewer',
  // An unmet civilization's row: the sidebar is too narrow for more.
  'PowerList.unknown': 'Unknown',
  'PowerList.you': '(you)',
  // The sidebar's sections, which can be collapsed (#697).
  'Sidebar.cities': 'Cities',
  'Sidebar.power': 'Power',
  'Sidebar.unit': 'Active Unit',
  'Sidebar.world': 'World',
  'SquareTooltip.city': 'City',
  'SquareTooltip.defence': 'Defense',
  'SquareTooltip.defence-bonus':
    '+{{bonus, number(style: percent; maximumFractionDigits: 0)}}',
  'SquareTooltip.improvements': 'Improvements',
  'SquareTooltip.movement-cost': 'Movement cost',
  'SquareTooltip.owner': 'Owner',
  'SquareTooltip.named': '{{- name}}: ',
  'SquareTooltip.value': '{{value, number}}',
  'SquareTooltip.worked-by': 'Worked by',
  'SquareTooltip.yields': 'Yields',
  // The active unit's square and stack, as both interfaces' unit details show them, and the wait between turns.
  'Generic.coordinates': '{{x, number}}, {{y, number}}',
  'Game.waiting': 'Waiting for the other civilizations…',
  // The game being saved, to load again on a new page with a theme's new art (#1118).
  'Game.carrying-over': 'Carrying the game over to a new page for the new art…',
  // Map art whose units and cities stack the other way, chosen when the game can't be carried over to a new page (#1118).
  'Game.art-next-load':
    'The new art’s units and cities are stacked as they should be from the next time the page loads.',
  'UnitDetails.home-city': 'Home city: {{city}} (opens the city)',
  // The pencil by a unit's name (#2301).
  'UnitDetails.rename': 'Rename {{unit}}',
  'UnitDetails.tile-units_one':
    '{{count, number}} other unit here (choose a unit)',
  'UnitDetails.tile-units_other':
    '{{count, number}} other units here (choose a unit)',
  'UnitSelectionWindow.title': 'Activate unit',
});
