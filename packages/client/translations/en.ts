// The client package's own text (#825).
import i18next from 'i18next';
import yieldMark from '@civ-clone/ui-protocol/yieldMark';

i18next.addResources('en', 'default', {
  // How one civilization feels toward another under Civ2's rules (M2d, #1007), warmest first: nine bands, in our own
  //  words.
  'Attitude.0': 'Adoring',
  'Attitude.1': 'Admiring',
  'Attitude.2': 'Friendly',
  'Attitude.3': 'Well disposed',
  'Attitude.4': 'Indifferent',
  'Attitude.5': 'Guarded',
  'Attitude.6': 'Suspicious',
  'Attitude.7': 'Resentful',
  'Attitude.8': 'Furious',
  // A civilization's reputation under Civ2's rules, best first, in our own words.
  'Reputation.0': 'Impeccable',
  'Reputation.1': 'Trusted',
  'Reputation.2': 'Reliable',
  'Reputation.3': 'Doubtful',
  'Reputation.4': 'Unreliable',
  'Reputation.5': 'Untrustworthy',
  'Reputation.6': 'Treacherous',
  'Reputation.7': 'Notorious',
  // A leader with the title their government gives them (Civ2): "Chairman Mao".
  'Generic.leader-titled': '{{- title}} {{- leader}}',
  'ChooseFromList.capture-city.steal-advance.body':
    'Choose an advance to acquire from {{- data, cityName}}:',
  'ChooseFromList.capture-city.steal-advance.choice':
    '$t({{value._}}.name, { "defaultValue": "{{value._}}", "ns": "science" })',
  'ChooseFromList.capture-city.steal-advance.title': 'Acquire an advance',
  // Civ2's Palace escape (M2c): our capital was taken, and the Palace can be moved to another city at a price.
  'ChooseFromList.capture-city.palace-escape.body': `Our capital has been captured! Move the Palace to {{- data.city, cityName}} for {{data.cost, number}} ${yieldMark(
    'Gold'
  )}gold?`,
  'ChooseFromList.capture-city.palace-escape.choice.false': 'No, let it go',
  'ChooseFromList.capture-city.palace-escape.choice.true':
    'Yes, move the Palace',
  'ChooseFromList.capture-city.palace-escape.title': 'Capital captured',
  // Civ2's offer of a revolution when an advance makes a government available (M2d): not now first, as it costs
  //  nothing.
  'ChooseFromList.government.revolution-offer.body':
    'Our people have learned of $t({{data.government}}.name, { "defaultValue": "{{data.government}}", "ns": "government" }). Shall we start a revolution to adopt it? We will be in Anarchy until it can be chosen.',
  'ChooseFromList.government.revolution-offer.choice.false': 'Not now',
  'ChooseFromList.government.revolution-offer.choice.true':
    'Yes, start a revolution',
  'ChooseFromList.government.revolution-offer.title': 'Revolution?',
  // Civ2's chance to answer an espionage incident under a treaty (M2d part 2): letting it pass first, as it changes
  //  nothing.
  'ChooseFromList.diplomacy.incident-offer.body':
    'Agents of the $t(Generic.civilization-name.plural, { "civilization": "{{data.player.civilization._}}", "ns": "default" }) have been caught at work against us, for all our treaty. Shall we declare war on them?',
  'ChooseFromList.diplomacy.incident-offer.choice.false': 'Let it pass',
  'ChooseFromList.diplomacy.incident-offer.choice.true': 'Declare war',
  'ChooseFromList.diplomacy.incident-offer.title': 'Incident',
  'ChooseFromList.diplomacy.incident-offer-alliance.body':
    'Agents of our allies, the $t(Generic.civilization-name.plural, { "civilization": "{{data.player.civilization._}}", "ns": "default" }), have been caught at work against us. Shall we end our alliance?',
  'ChooseFromList.diplomacy.incident-offer-alliance.choice.false':
    'Let it pass',
  'ChooseFromList.diplomacy.incident-offer-alliance.choice.true':
    'End the alliance',
  'ChooseFromList.diplomacy.incident-offer-alliance.title': 'Incident',
  'ChooseFromList.choose-civilization.body': '',
  'ChooseFromList.choose-civilization.choice':
    '$t(Generic.civilization-name.name, { "civilization": "{{value._}}", "ns": "default" })',
  'ChooseFromList.choose-civilization.random': 'Random',
  'ChooseFromList.choose-civilization.title': 'Choose your civilization',
  'ChooseFromList.choose-difficulty.body':
    'This game was saved before there were difficulty levels. Which level should it be played at?',
  'ChooseFromList.choose-difficulty.title': 'Difficulty level',
  'ChooseFromList.choose-leader.body': '',
  'ChooseFromList.choose-leader.choice':
    '$t(Generic.leader-name, { "leader": "{{value._}}", "ns": "default" })',
  'ChooseFromList.choose-leader.title': 'Choose your leader',
  'ChooseFromList.default.body': 'Please choose from the following options:',
  'ChooseFromList.default.title': 'Choose an option',
  'ChooseFromList.diplomacy.exchange-knowledge.body':
    'Please choose from the advances that $t({{data.proposal.by.civilization._}}.nation, { "defaultValue": "{{data.proposal.by.civilization._}}", "ns": "civilization" }) has discovered:',
  'ChooseFromList.diplomacy.exchange-knowledge.choice':
    '$t({{value._}}.name, { "defaultValue": "{{value._}}", "ns": "science" })',
  'ChooseFromList.diplomacy.exchange-knowledge.title': 'Exchanging Knowledge',
  'ChooseFromList.negotiation.next-step.title':
    'Negotiation between $t(Generic.civilization-name.nation, { "civilization": "{{data.players.0.civilization._}}", "ns": "default" }) and $t(Generic.civilization-name.nation, { "civilization": "{{data.players.1.civilization._}}", "ns": "default" })',
  'City.Build.auto': 'Auto',
  'City.Build.auto-stop': 'Stop Auto',
  // Civ2's other two ways to put a city on Auto (M2c).
  'City.Build.auto-improvements': 'Auto: improvements only',
  'City.Build.auto-units': 'Auto: units only',
  'City.Build.buy': 'Buy',
  // Why the production picker has opened (#716).
  'City.Build.cleared.cancelled': 'Production cancelled: {{- item}}',
  'City.Build.cleared.captured': 'City captured',
  'City.Build.cleared.completed': 'Production complete: {{- item}}',
  'City.Build.cleared.created': 'City founded',
  'City.Build.cleared.unavailable': '{{- item}} can no longer be built',
  // A build held back by a rule (#959), for a rule without a sentence of its own: those are in its package's
  //  translations, keyed by its id with `:` and `/` as `.` after the kind (`City.Build.Held.waiting.<id>`). `waiting` is
  //  in place of the turns once it is paid for; `cannot-complete` beside them before; `purchase` ends the Buy
  //  confirmation, about the item.
  'City.Build.Held.waiting': 'Waiting',
  'City.Build.Held.cannot-complete': 'Can’t be completed yet',
  'City.Build.Held.purchase': '{{- item}} can’t be completed yet.',
  'City.Build.nothing': 'Nothing',
  'City.Build.stored_one': `{{count, number}} ${yieldMark(
    'Production'
  )}shield kept for the next item`,
  'City.Build.stored_other': `{{count, number}} ${yieldMark(
    'Production'
  )}shields kept for the next item`,
  // In place of the turns to a growth the rules won't allow (#781): an improvement whose name needs an article has its
  //  own sentence.
  'City.Growth.needs': 'Needs {{improvement}}',
  'City.Growth.needs-Aqueduct': 'Needs an Aqueduct',
  'City.Citizens.happy_one': '{{count, number}} happy',
  'City.Citizens.happy_other': '{{count, number}} happy',
  'City.Citizens.content_one': '{{count, number}} content',
  'City.Citizens.content_other': '{{count, number}} content',
  'City.Citizens.unhappy_one': '{{count, number}} unhappy',
  'City.Citizens.unhappy_other': '{{count, number}} unhappy',
  // Civ2's angry citizens (M2c).
  'City.Citizens.angry_one': '{{count, number}} angry',
  'City.Citizens.angry_other': '{{count, number}} angry',
  'City.Citizens.Specialist.Entertainer_one': '{{count, number}} Entertainer',
  'City.Citizens.Specialist.Entertainer_other':
    '{{count, number}} Entertainers',
  'City.Citizens.Specialist.Scientist_one': '{{count, number}} Scientist',
  'City.Citizens.Specialist.Scientist_other': '{{count, number}} Scientists',
  'City.Citizens.Specialist.TaxCollector_one':
    '{{count, number}} Tax collector',
  'City.Citizens.Specialist.TaxCollector_other':
    '{{count, number}} Tax collectors',
  'City.Citizens.separator': ', ',
  'City.Specialist.Entertainer': 'Entertainer',
  'City.Specialist.Scientist': 'Scientist',
  'City.Specialist.TaxCollector': 'Tax collector',
  'CustomizeWorld.area-range':
    'From {{min, number}} to {{max, number}} squares in all.',
  'CustomizeWorld.build': 'Build',
  'CustomizeWorld.even-height': 'This map grid needs an even height.',
  'CustomizeWorld.height-range':
    'From {{min, number}} to {{max, number}} squares down.',
  'CustomizeWorld.max-coverage': 'Max coverage',
  'CustomizeWorld.players': 'Players',
  'CustomizeWorld.title': 'Customize world',
  'CustomizeWorld.whole-number': 'A whole number, 1 or more.',
  'CustomizeWorld.width-range':
    'From {{min, number}} to {{max, number}} squares across.',
  'DifficultyWindow.level': '{{level}}',
  'DifficultyWindow.level_easiest': '{{level}} (easiest)',
  'DifficultyWindow.level_toughest': '{{level}} (toughest)',
  'GameSetup.custom': 'Custom ({{width}} × {{height}})',
  'GameSetup.earth': 'Earth, {{size}}',
  'Negotiation.you': 'You',
  // The lists the menu of talks you lead opens (Civ2's, M2d), and the way back from one.
  'Negotiation.group.favour': 'Ask a favor…',
  'Negotiation.group.gift': 'Offer a gift…',
  'Negotiation.back': 'Back',
  'NewGameWindow.civilizations_one': '1 civilization',
  'NewGameWindow.civilizations_other': '{{count}} civilizations',
  'NewGameWindow.WorldSize.tiny': 'Tiny ({{width}} × {{height}})',
  'NewGameWindow.WorldSize.small': 'Small ({{width}} × {{height}})',
  'NewGameWindow.WorldSize.normal': 'Normal ({{width}} × {{height}})',
  'NewGameWindow.WorldSize.large': 'Large ({{width}} × {{height}})',
  'NewGameWindow.WorldSize.huge': 'Huge ({{width}} × {{height}})',
  'ReportTable.view-city': 'View {{city}}',
  // Why the research picker has opened (#726).
  'Actions.ChooseResearch.cleared.acquired':
    '{{- advance}} was acquired before its research finished',
  'Actions.ChooseResearch.cleared.completed':
    'Research complete: {{- advance}}',
  // The year and an amount a turn, as the HUD, the reports and the meeting window all show them.
  'GameDetails.year_bce': '{{year, number(useGrouping: false)}} BCE',
  'GameDetails.year_ce': '{{year, number(useGrouping: false)}} CE',
  'Progress.per-turn': '{{count, number}} / turn',
});
