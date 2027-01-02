// The interface-classic package's own text (#825).
import i18next from 'i18next';

i18next.addResources('en', 'default', {
  // A unit menu row with what was worked out for it after the menu opened: Go to's turns (#2290).
  'UnitMenu.with-detail': '{{- label}} ({{- detail}})',
  'City.Build.build-item':
    '{{- item}} (Cost: {{cost, number}} / $t(Progress.turns, {"count": {{turns}} }))',
  'City.Build.build-unit':
    '{{- item}} {{attack, number}}/{{defence, number}}/{{movement, number}}/{{visibility, number}} (Cost: {{cost, number}} / $t(Progress.turns, {"count": {{turns}} }))',
  // An item a rule would hold (#970): `held` says so after its turns, or, `waiting`, for the build the city is already
  //  waiting on, paid for, in their place.
  'City.Build.build-item_held':
    '{{- item}} (Cost: {{cost, number}} / $t(Progress.turns, {"count": {{turns}} })) – {{- held}}',
  'City.Build.build-item_waiting':
    '{{- item}} (Cost: {{cost, number}} / {{- held}})',
  'City.Build.build-unit_held':
    '{{- item}} {{attack, number}}/{{defence, number}}/{{movement, number}}/{{visibility, number}} (Cost: {{cost, number}} / $t(Progress.turns, {"count": {{turns}} })) – {{- held}}',
  'City.Build.build-unit_waiting':
    '{{- item}} {{attack, number}}/{{defence, number}}/{{movement, number}}/{{visibility, number}} (Cost: {{cost, number}} / {{- held}})',
  // M2c: an item that turns shields into gold in place of completing (Capitalization), and one that a change to would
  //  lose shields (Civ2's change penalty).
  'City.Build.build-gold_one': '{{- item}} ({{count, number}} gold per turn)',
  'City.Build.build-gold_other': '{{- item}} ({{count, number}} gold per turn)',
  // A unit that carries others says how many.
  'City.Build.carries_one': '{{- label}} – carries {{count, number}} unit',
  'City.Build.carries_other': '{{- label}} – carries {{count, number}} units',
  'City.Build.change-loses_one':
    '{{- label}} – changing loses {{count, number}} shield',
  'City.Build.change-loses_other':
    '{{- label}} – changing loses {{count, number}} shields',
  'City.Build.group.improvement': 'City Improvements',
  'City.Build.group.project': 'Projects',
  'City.Build.group.spaceship': 'Spaceship Parts',
  'City.Build.group.unit': 'Units (A/D/M/V)',
  'City.Build.group.wonder': 'Wonders of the World',
  'CityStatus.growth':
    '$t(CityStatus.totals, { "free": {{free}}, "total": {{total}}, "context": "{{totals_context}}" }) ($t(Progress.turns, {"count": {{turns}} }))',
  'HappinessReport.breakdown': 'Breakdown',
  'HappinessReport.view-city': '$t(Generic.view-city)',
  'MainMenu.customize-world': '$t(CustomizeWorld.title)',
  'MainMenu.customise': 'Customize…',
  'MainMenu.earth': 'Earth',
  'MainMenu.hall-of-fame': '$t(HallOfFame.title)',
  'MainMenu.options': '$t(GameMenu.options)',
  'MainMenu.load-game': 'Load a Saved Game',
  'MainMenu.new-game': 'Start a New Game',
  'MainMenu.quit': 'Quit',
  'MainMenu.version': 'version: {{version}}',
  'IntelligenceReport.government': 'Government: {{government}}',
  'IntelligenceReport.leader': 'Leader: {{leader}}',
  'IntelligenceReport.their-embassy': 'They have an embassy with us.',
  'IntelligenceReport.treasury': 'Treasury: {{gold, number}}',
  'MilitaryReport.stats':
    '({{attack, number}}/{{defence, number}}/{{movement, number}}/{{visibility, number}})',
  'TopCitiesReport.row': '{{rank, number}}. {{city}} ({{civilization}})',
  // As Civ1 words them (#992): "Hoover Dam in Washington. (American)", "Hoover Dam (Destroyed)". The Wonders that
  //  take "The … of" ("The Pyramids of Thebes.") say so in their own translations, by the Wonder as the context:
  //  `WondersReport.wonder_Pyramids`, `WondersReport.place_Pyramids`.
  'WondersReport.wonder': '{{- wonder}}',
  'WondersReport.place': '{{- wonder}} in {{- city}}',
  'WondersReport.standing': '{{- place}}. ({{- civilization}})',
  // In a city you haven't seen: "The Pyramids. (Aztec)", the Wonder as `WondersReport.wonder` words it.
  'WondersReport.unseen': '{{- wonder}}. ({{- civilization}})',
  'WondersReport.destroyed': '{{- wonder}} (Destroyed)',
  'TradeReport.ImprovementList.cost': '{{- icon}} {{total, number}}',
  'TradeReport.ImprovementList.item': '{{count, number}} &times; {{name}}',
  'TradeReport.ImprovementList.income-title': 'Total income',
  'TradeReport.ImprovementList.income-value':
    '{{- icon}} $t(Progress.per-turn, { "count": {{count}} })',
  'TradeReport.ImprovementList.cost-title': 'Total cost',
  'TradeReport.ImprovementList.surplus-title': 'Total surplus',
  'Buildable.label-empty': `Nothing`,
  // This can include the resource being using to buy with via {{spendCost}} which allows support for `Faith`, etc used in later games.
  // 'City.Build.buy-with': 'Buy with $t({{spendCost.resource._}}.name, { "defaultValue": "{{spendCost.resource._}}", "ns": "yield" })',
  'City.Build.buy-with': 'Buy',
  'City.GarrisonedUnits.title': 'Garrisoned units',
  'City.Growth.title': 'Growth',
  'City.SupportedUnits.title': 'Supported units',
  'CityStatus.build_empty':
    '$t(CityStatus.totals, { "free": {{free}}, "total": {{total}}, "context": "{{totals_context}}" }) $t(Buildable.label-empty)',
  'CityStatus.build_nonempty':
    '$t(CityStatus.totals, { "free": {{free}}, "total": {{total}}, "context": "{{totals_context}}" }) {{buildable}} $t(Progress.data, { "progress": {{build.progress.value}}, "total": {{build.cost.value}} }) ($t(Progress.turns, { "count": {{turns}} }))',
  // A build a rule holds once paid for (#959): what it waits for in place of its turns.
  'CityStatus.build_held':
    '$t(CityStatus.totals, { "free": {{free}}, "total": {{total}}, "context": "{{totals_context}}" }) {{buildable}} $t(Progress.data, { "progress": {{build.progress.value}}, "total": {{build.cost.value}} }) ({{held}})',
  'CityStatus.totals_equal': '{{free, number}}',
  'CityStatus.totals_unequal': '{{free, number}} [{{total, number}}]',
  'GameOptions.theme-choice.civ1-classic': 'Civ1 classic',
  'IntelligenceReport.leader_traits': 'Leader: {{leader}} ({{traits}})',
  'IntelligenceReport.military_one': 'Military: {{count, number}} Unit.',
  'IntelligenceReport.military_other': 'Military: {{count, number}} Units.',
  'IntelligenceReport.relations-peace': 'We are at PEACE with them.',
  'IntelligenceReport.relations-status': 'Relations: {{- status}}.',
  'IntelligenceReport.relations-war': 'We are at WAR with them.',
  // Civ2's treaties beyond peace and war (M2d), and how they feel toward us.
  'IntelligenceReport.relations-alliance': 'We are ALLIED with them.',
  'IntelligenceReport.relations-ceasefire': 'We have a CEASEFIRE with them.',
  'IntelligenceReport.relations-contact': 'We have no treaty with them.',
  'IntelligenceReport.attitude': 'Their attitude toward us: {{- attitude}}.',
  'MilitaryReport.active_one': '{{count, number}} active',
  'MilitaryReport.active_other': '{{count, number}} active',
  'MilitaryReport.in-production_one': '{{count, number}} in production',
  'MilitaryReport.in-production_other': '{{count, number}} in production',
  'MilitaryReport.lost_one': '{{count, number}} lost',
  'MilitaryReport.lost_other': '{{count, number}} lost',
  // The active unit's card in the sidebar (#699).
  'UnitDetails.attack': 'A',
  // How many units it can carry.
  'UnitDetails.capacity': 'C',
  'UnitDetails.defence': 'D',
  // Civ2's firepower, fuel and hit points (M2b), shortened as attack and defense are, then the figures: the turns of
  //  fuel left of the range, and the hit points left of the most.
  'UnitDetails.firepower': 'FP',
  'UnitDetails.fuel': 'FU',
  'UnitDetails.fuel-value': '{{turnsLeft, number}}/{{range, number}}',
  'UnitDetails.hit-points': 'HP',
  'UnitDetails.hit-points-value': '{{current, number}}/{{max, number}}',
  'UnitDetails.moves':
    '{{remaining, number(minimumFractionDigits: 0; maximumFractionDigits: 2)}} / {{total, number}} moves',
  'UnitDetails.tile':
    '{{parts, list(type: unit)}} ($t(Generic.coordinates, { "x": {{x}}, "y": {{y}} }))',
  'UnitDetails.value': '{{value, number}}',
  'UnitDetails.visibility': 'V',
});
