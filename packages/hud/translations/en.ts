// The HUD package's own text (#825).
import i18next from 'i18next';
import yieldMark from '@civ-clone/ui-protocol/yieldMark';

i18next.addResources('en', 'default', {
  'Generic.no': 'No',
  'Generic.yes': 'Yes',
  'Actions.AdjustTradeRates.title': 'Adjust trade rates',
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
  'Actions.ChooseGovernment.body':
    'Your revolution is over. Which government would you like?',
  'Actions.ChooseGovernment.title': 'Choose government',
  'Actions.ChooseResearch.body':
    'Which advance would you like to research next?',
  'Actions.ChooseResearch.choice':
    '{{- advance}} ($t(Progress.turns, { "count": {{turns}} }))',
  'Actions.ChooseResearch.title': 'Choose research',
  'Actions.CityBuild.title': 'Choose production in {{- city, cityName}}',
  'Actions.CityBuildSelectionWindow.title':
    'What would you like to build in {{- city, cityName}}?',
  'Actions.CivilDisorder.body':
    'Civil disorder in {{- city, cityName}}, mayor flees in panic!',
  'Actions.CivilDisorder.title': 'Civil disorder in {{- city, cityName}}!',
  'Actions.EndTurn.title': 'End turn',
  'Actions.Revolution.body':
    'Overthrow your government? Your civilization will fall into Anarchy for a few turns before you can choose a new one, unless you have the Pyramids.',
  'Actions.Revolution.confirm': 'Revolution!',
  'Actions.Revolution.rechoose-confirm': 'Choose again',
  'Actions.Revolution.rechoose':
    'Choose your government again? You chose it this turn, so you can change your mind at once, with no Anarchy.',
  'Actions.Revolution.title': 'Revolution',
  'Actions.ShowCity.label': '$t(Generic.view-city)',
  'Actions.Spaceship.chance-of-success': 'Chance of success',
  'Actions.Spaceship.energy': 'Energy',
  'Actions.Spaceship.flight-time': 'Flight time',
  'Actions.Spaceship.fuel': 'Fuel',
  'Actions.Spaceship.has-launched': 'Launched?',
  'Actions.Spaceship.inactive-part': '({{inactiveParts, number}} inactive)',
  'Actions.Spaceship.launch': 'Launch',
  'Actions.Spaceship.launched': 'Launched',
  'Actions.Spaceship.life-support': 'Life Support',
  'Actions.Spaceship.mass': 'Mass',
  'Actions.Spaceship.population': 'Population',
  'Actions.Spaceship.spaceship-name':
    '$t(Generic.civilization-name.name, { "civilization": "{{player.civilization._}}", "ns": "default" }) spaceship',
  'Actions.Spaceship.title': 'View spaceship',
  'ChoiceWindow.Government.adopt': 'Adopt {{- government}}',
  'ChoiceWindow.Research.cost': 'Cost in bulbs',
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
  'ChoiceWindow.Research.research': 'Research {{- advance}}',
  'ChoiceWindow.civilopedia': 'More in the Civilopedia',
  'ChoiceWindow.turns': 'Turns',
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
  'PlayerDetails.Treasury.Breakdown.income': 'Income',
  'PlayerDetails.Treasury.Breakdown.net': 'Net',
  'PlayerDetails.Treasury.Breakdown.treasury': 'In the treasury',
  'PlayerDetails.Treasury.Breakdown.upkeep': 'Upkeep',
  'PlayerDetails.Treasury.detail':
    '{{perTurn, number(signDisplay: exceptZero)}} / turn',
  'PlayerDetails.Treasury.detail_anarchy': 'no taxes during Anarchy',
  'PlayerDetails.Treasury.title': 'Treasury',
  'PlayerDetails.Treasury.value': '{{value, number}}',
  'PlayerDetails.Yield.detail':
    '{{perTurn, number(signDisplay: exceptZero)}} / turn',
  'PlayerDetails.Yield.value': '{{value, number}}',
  'PlayerDetails.Warming.title': 'Global warming',
  'PlayerDetails.Warming.value_0': 'Slight',
  'PlayerDetails.Warming.value_1': 'Rising',
  'PlayerDetails.Warming.value_2': 'High',
  'PlayerDetails.Warming.value_3': 'Imminent',
  'Progress.turns-left_one': '{{count, number}} turn left',
  'Progress.turns-left_other': '{{count, number}} turns left',
  'Diplomat.arrives': '{{nation}} {{unit}} arrives in {{- city}}',
  'Diplomat.peace-treaty': 'We have signed a peace treaty with the {{nation}}!',
  'Diplomat.break-treaty': 'Break treaty',
  'Diplomat.cancel-action': 'Cancel action',
  'Diplomat.incite.title': 'Incite a Revolt',
  'Diplomat.incite.body': `Dissidents in {{- city}} will revolt for {{cost, number}} ${yieldMark(
    'Gold'
  )}coins.`,
  'Diplomat.incite.forget': 'Forget it',
  'Diplomat.incite.incite': 'Incite revolt',
  'Diplomat.incite.subvert': `Subvert city for {{cost, number}} ${yieldMark(
    'Gold'
  )}coins`,
  // What inciting at each price does to a treaty, under rules that say (Civ2's, M2d part 2).
  'Diplomat.incite.treaty-ends':
    'At this price the revolt will be traced to us: there will be an incident, and war.',
  'Diplomat.incite.treaty-kept':
    'Paying double keeps our treaty, though they will hold it against us.',
  // A mission under a treaty that breaks nothing unless its agent is lost (Civ2's, M2d part 2).
  'Diplomat.treaty-mission.title': 'Mission under a treaty',
  'Diplomat.treaty-mission.body':
    'We have a treaty with the {{nation}}. The mission itself breaks nothing, but if our agent is lost, the incident could cost us the treaty.',
  'Diplomat.treaty-mission.go-ahead': 'Go ahead',
  'Diplomat.treaty-mission.certain':
    'We have a treaty with the {{nation}}. Our Diplomat will not come back from this mission, and the incident that follows will most likely cost us the treaty.',
  'Diplomat.treaty-mission.scandal':
    'Our Senate may bring the government down over it.',
  // Planting a nuclear device (Civ2, M2d part 2).
  'Diplomat.plant-device.title': 'Plant a nuclear device?',
  'Diplomat.plant-device.body':
    'Our Spy will set off a nuclear device in {{- city}}.',
  'Diplomat.plant-device.may-be-found':
    'If the world finds out who planted it, every civilization in contact with us will declare war on us.',
  'Diplomat.plant-device.go-ahead': 'Set it off',
  'Diplomat.bribe.title': 'Bribe',
  'Diplomat.bribe.body': `{{nation}} {{unit}} will desert for {{cost, number}} ${yieldMark(
    'Gold'
  )}coins. Our treasury currently contains {{gold, number}} ${yieldMark(
    'Gold'
  )}coins.`,
  'Diplomat.bribe.bribe': 'Bribe unit',
  // A Spy's arrival beside another player's unit (M2b).
  'Spy.arrives-unit':
    '{{nation}} {{unit}} reaches the {{targetNation}} {{target}}',
  'Spy.bribe-unit': 'Bribe unit',
  'Spy.sabotage-unit': 'Sabotage unit',
  // What a Spy's theft or sabotage is aimed at (Civ2, M2d part 2): one at random, or what the city is building.
  'Spy.target.random': 'Whatever we can find (at random)',
  'Spy.target.production': 'What the city is building',
  // An order that offers a choice, such as what to pillage (M2b).
  'ChooseTarget.title': '{{action}}: which one?',
  // Where a long-range order goes (M2b): a city for an airlift, a square on the map for a paradrop.
  'DistantOrder.city.title': '{{action}} to which city?',
  'DistantOrder.square.prompt':
    '{{action}}: click the square to go to. Squares out of reach are ignored.',
  // An order for a square beside the unit (#166), as a plugin's Spread religion: what moving that way would do, and,
  //  given from its button or key where it's offered for more than one, which square.
  'NeighbourOrder.arrives-city': 'What will your {{- unit}} do at {{- city}}?',
  'NeighbourOrder.arrives': 'What will your {{- unit}} do here?',
  'NeighbourOrder.nothing': 'Nothing for now',
  'NeighbourOrder.where': '{{- action}}: where?',
  'NeighbourOrder.square': 'The square at {{x}}, {{y}}',
  // The sidebar's Power list (#701, #708).
  'PowerList.empty': 'No rankings yet.',
  'PowerList.power': '{{power, number}}',
  // Attacking with less than a full move left, which the engine makes at reduced strength, as Civ1 and Civ2 ask.
  'PartialMoveAttack.title': 'Attack with part of a move?',
  'PartialMoveAttack.body':
    'Your {{unit}} has only part of a move left, so it will attack at reduced strength.',
  'PartialMoveAttack.attack': 'Attack',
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
  // A Republic or Democracy choosing to break a peace treaty (#133).
  'Senate.overruled': 'Overruled by the Senate. Action canceled.',
  'Senate.title': 'The Senate',
  'SneakAttack.title': 'Sneak attack?',
  'SneakAttack.body': `Are you sure you want to attack {{nation}}? (This will terminate your current peace treaty)`,
  // Attacking a player you've met and aren't at war with, but have no treaty with (Civ2, #1007).
  'UndeclaredAttack.title': 'Attack without war?',
  'UndeclaredAttack.body': `You are not at war with {{nation}}. Attacking them will start one. Attack anyway?`,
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
  // Moving onto, or pillaging, a treaty partner's land (#287).
  'Treaty.title': 'Peace treaty',
  'TradeRoute.keep-moving': 'Keep moving',
  'TradeRoute.will-you': 'Will you?',
  // A unit's name, then its state, in the stack window and the active unit's card (#694).
  'UnitLabel.label': '{{unit}}',
  'UnitLabel.label_state': '{{unit}} ({{states, list(type: unit)}})',
  // More than one promotion, in place of their names.
  'UnitLabel.promotions_one': '{{count, number}} promotion',
  'UnitLabel.promotions_other': '{{count, number}} promotions',
  // The active unit's square and stack, as both interfaces' unit details show them, and the wait between turns.
  'Generic.coordinates': '{{x, number}}, {{y, number}}',
  'Game.waiting': 'Waiting for the other civilizations…',
  // The game being saved, to load again on a new page with a theme's new art (#1118).
  'Game.carrying-over': 'Carrying the game over to a new page for the new art…',
  // Map art whose units and cities stack the other way, chosen when the game can't be carried over to a new page (#1118).
  'Game.art-next-load':
    'The new art’s units and cities are stacked as they should be from the next time the page loads.',
  'UnitDetails.home-city': 'Home city: {{city}} (opens the city)',
  'UnitDetails.tile-units_one':
    '{{count, number}} other unit here (choose a unit)',
  'UnitDetails.tile-units_other':
    '{{count, number}} other units here (choose a unit)',
  'UnitSelectionWindow.title': 'Activate unit',
});
