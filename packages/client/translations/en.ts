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
  // What a unit has from where it stands in a scenario's battle, beside what it is doing and has earned.
  'BattleStanding.led':
    'Leadership +{{share, number(style: percent; maximumFractionDigits: 0)}}',
  'BattleStanding.sheltered':
    '{{formation}} +{{share, number(style: percent; maximumFractionDigits: 0)}} defence',
  // The treasury's parts, which the top bar's tooltip and the Trade report name (#2281).
  // Civ2's cities building Capitalization, as civ2-city's `Income` names them.
  'PlayerDetails.Treasury.Breakdown.capitalization':
    '$t(city:Improvement.Capitalization.name)',
  'PlayerDetails.Treasury.Breakdown.income': 'Income',
  'PlayerDetails.Treasury.Breakdown.net': 'Net',
  'PlayerDetails.Treasury.Breakdown.treasury': 'In the treasury',
  'PlayerDetails.Treasury.Breakdown.upkeep': 'Upkeep',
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
  // What a Caravan or Freight just built carries (Civ2, #1087): what its city supplies, or food.
  'ChooseFromList.city.trade-goods.body':
    'What should the new {{data.unit, unitName}} from {{- data.city, cityName}} carry?',
  'ChooseFromList.city.trade-goods.title': 'Goods to trade',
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
  'ChooseFromList.default.none': 'None of these',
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
    'From {{min, number}} to {{max, number}} tiles in all.',
  'CustomizeWorld.build': 'Build',
  'CustomizeWorld.even-height': 'This map grid needs an even height.',
  'CustomizeWorld.height-range':
    'From {{min, number}} to {{max, number}} tiles down.',
  'CustomizeWorld.max-coverage': 'Max coverage',
  'CustomizeWorld.players': 'Players',
  'CustomizeWorld.title': 'Customize world',
  'CustomizeWorld.whole-number': 'A whole number, 1 or more.',
  'CustomizeWorld.width-range':
    'From {{min, number}} to {{max, number}} tiles across.',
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
  // The named parts of a game's map (#2124), by whichever plugin defines them. Each landmark's own words are its
  //  plugin's, by its id: `Landmarks.<id>.name`, and where the patterns here don't suit it `.named` (its name as it
  //  stands in a sentence, "Lake Tai" rather than "the Lake Tai") and `.found` (the whole sentence).
  'Landmarks.found': 'You have found {{named}}.',
  'Landmarks.found-several_one':
    'You have found {{first}}, {{second}} and one more.',
  'Landmarks.found-several_other':
    'You have found {{first}}, {{second}} and {{count, number}} more.',
  'Landmarks.found-several.title_one': '{{count, number}} landmark found',
  'Landmarks.found-several.title_other': '{{count, number}} landmarks found',
  'Landmarks.list': '{{names, list(type: unit)}}',
  'Landmarks.named': 'the {{name}}',
  'Landmarks.part-of': 'Part of',
  // What the player has been set to do (#2124), by whichever plugin sets it: the report, and the top bar's line. Each
  //  objective's own words are its plugin's, by its id: `Objectives.<id>.title`, `.story`, `.completed` and `.failed`.
  'ObjectivesReport.all-done': 'Every objective is done.',
  'ObjectivesReport.cities-between': ', ',
  'ObjectivesReport.cities-label_one': 'City',
  'ObjectivesReport.cities-label_other': 'Cities',
  'ObjectivesReport.completed': 'Completed',
  'ObjectivesReport.failed': 'Failed',
  'ObjectivesReport.gold': '{{gold, number}} gold',
  'ObjectivesReport.hidden_one': 'One more step follows.',
  'ObjectivesReport.hidden_other': '{{count, number}} more steps follow.',
  // What an objective of several parts lists, each with a tick once it's done.
  'ObjectivesReport.part-cities_one':
    '{{current, number}}/{{count, number}} city',
  'ObjectivesReport.part-cities_other':
    '{{current, number}}/{{count, number}} cities',
  'ObjectivesReport.part-gold': '{{current, number}}/{{target, number}} gold',
  // `hold` for one that asks for cities to be kept until then.
  'ObjectivesReport.part-year': 'Wait until {{year}}',
  'ObjectivesReport.part-year_hold': 'Hold until {{year}}',
  'ObjectivesReport.none': 'There are no objectives.',
  'ObjectivesReport.progress': '{{current, number}} of {{target, number}}',
  'ObjectivesReport.progress-label': 'Progress',
  'ObjectivesReport.reward': 'Reward: {{gold, number}} gold.',
  'ObjectivesReport.reward-label': 'Reward',
  'ObjectivesReport.stat': 'Objective',
  'ObjectivesReport.title': 'Objectives',
  // Over an objective's own words, where its notice is told as a story.
  'ObjectivesReport.told-completed': 'Objective completed',
  'ObjectivesReport.told-failed': 'Objective failed',
  'ObjectivesReport.told-story': 'New objective',
  // War declared from the Intelligence Report.
  'DeclareWar.label': 'Declare war',
  'DeclareWar.text':
    'We will be at war with the {{nation}} at once. They and their friends will hold it against us.',
  'DeclareWar.title': 'Declare war?',
  // Offers between people (#1835), each kind by its term's name.
  'Offers.accept': 'Accept',
  'Offers.answer': 'Answer',
  'Offers.breaks_one':
    'If the {{nation}} accept {{offered}}, it breaks our agreement with the {{nations}}. Send the offer?',
  'Offers.breaks_other':
    'If the {{nation}} accept {{offered}}, it breaks our agreements with the {{nations}}. Send the offer?',
  'Offers.cancel': 'Cancel',
  'Offers.change-deal': 'Change this offer…',
  'Offers.decline': 'Decline',
  'Offers.lapses':
    'If you don’t answer, the offer lapses at the end of your turn.',
  'Offers.later': 'Later',
  'Offers.made': 'We have offered the {{nation}} {{offered}}.',
  'Offers.make': 'Offer {{offered}}',
  'Offers.make-deal': 'Offer a deal…',
  'Offers.put': 'The {{nation}} offer us {{offered}}',
  'Offers.send': 'Send it',
  'Offers.title': 'An offer',
  'Offers.withdraw': 'Withdraw offer',
  // How a campaign's chapter ended, over the campaign's own words for it, or these where it has none.
  'Campaigns.campaign': 'Campaign',
  'Campaigns.finished':
    'That was the last chapter. You have finished {{campaign}}.',
  'Campaigns.lost': 'Chapter lost',
  'Campaigns.lost-body': 'The chapter is lost.',
  'Campaigns.next-chapter': 'Next chapter',
  'Campaigns.retire-confirm':
    'Retiring ends the game now, and loses this chapter. You can try it again from the start.',
  'Campaigns.try-again': 'Try again',
  'Campaigns.won': 'Chapter won',
  'Campaigns.won-body': 'The chapter is won.',
  // The year and an amount a turn, as the HUD, the reports and the meeting window all show them.
  // The two turns of a year, in a game with two turns to the year: `year` is the year as it is said above.
  'GameDetails.half-year_early': 'Early {{year}}',
  'GameDetails.half-year_late': 'Late {{year}}',
  // A day, in a game whose turns are shorter than a month, and the time of it, where they're shorter than a day.
  'GameDetails.date_bce':
    '{{day}} {{month}} {{year, number(useGrouping: false)}} BCE',
  'GameDetails.date_ce':
    '{{day}} {{month}} {{year, number(useGrouping: false)}}',
  'GameDetails.date-time': '{{date}}, {{time}}',
  'GameDetails.time': '{{hours}}:{{minutes}}',
  'GameDetails.month.1': 'January',
  'GameDetails.month.2': 'February',
  'GameDetails.month.3': 'March',
  'GameDetails.month.4': 'April',
  'GameDetails.month.5': 'May',
  'GameDetails.month.6': 'June',
  'GameDetails.month.7': 'July',
  'GameDetails.month.8': 'August',
  'GameDetails.month.9': 'September',
  'GameDetails.month.10': 'October',
  'GameDetails.month.11': 'November',
  'GameDetails.month.12': 'December',
  'GameDetails.year_bce': '{{year, number(useGrouping: false)}} BCE',
  'GameDetails.year_ce': '{{year, number(useGrouping: false)}} CE',
  'Progress.per-turn': '{{count, number}} / turn',
  'Actions.ShowOnMap.label': 'Show on map',
  'City.Specialist.change': 'Change {{- specialist}}',
  // Civ2's stages of happiness (M2c), each a row of the city's citizens as the stage leaves them.
  'City.Happiness.stage.base': 'To begin with',
  'City.Happiness.stage.luxuries': 'Luxuries',
  'City.Happiness.stage.buildings': 'Buildings',
  'City.Happiness.stage.units': 'Martial law and units',
  'City.Happiness.stage.wonders': 'Wonders',
  'Progress.turns_one': '{{count, number}} turn',
  'Progress.turns_other': '{{count, number}} turns',
  'Progress.turns_zero': 'Never',
  'City.Build.auto-marker': 'Auto',
  'Loading.preparing': 'Getting ready…',
  'Loading.world': 'Building the world…',
  'ChoiceWindow.ChooseFromList.capture-city.palace-escape.primary':
    '{{- choice}}',
  'ChoiceWindow.ChooseFromList.capture-city.steal-advance.primary':
    'Acquire {{- choice}}',
  'ChoiceWindow.ChooseFromList.city.trade-goods.primary': 'Carry {{- choice}}',
  'ChoiceWindow.ChooseFromList.choose-civilization.primary':
    'Play as the {{- choice}}',
  'ChoiceWindow.ChooseFromList.choose-civilization.random':
    'Play as a random civilization',
  'ChoiceWindow.ChooseFromList.choose-leader.primary': 'Play as {{- choice}}',
  'ChoiceWindow.ChooseFromList.diplomacy.exchange-knowledge.primary':
    'Take {{- choice}}',
  'ChoiceWindow.ChooseFromList.choose-difficulty.primary':
    'Play at {{- choice}} level',
  'GameMenu.city-status': 'City Status',
  'GameMenu.find-city': 'Find City',
  'GameMenu.happiness-report': 'Happiness Report',
  'GameMenu.intelligence-report': 'Intelligence Report',
  'GameMenu.load-game': 'Load Game',
  'GameMenu.load-game-confirm':
    'Loading a saved game will end the game in progress. Any unsaved progress will be lost.',
  'GameMenu.military-report': 'Military Report',
  'GameMenu.options': 'Options',
  'GameMenu.quit': 'Quit',
  'GameMenu.quit-confirm':
    'Quitting will end the game in progress and return to the main menu. Any unsaved progress will be lost.',
  'GameMenu.retire': 'Retire',
  'GameMenu.retire-confirm':
    'Retiring ends the game now, and you see your Civilization Score. You can keep playing afterwards, but nothing more is scored.',
  'GameMenu.save-game': 'Save Game',
  // A game passed on to the person whose turn it is (#2128), named for them. `{{- name}}`: a file's name, not markup.
  'GameMenu.pass-on-name': 'For {{- name}}, turn {{turn}}, {{date}}',
  'GameMenu.save-name': 'The {{- player}}, turn {{turn}}, {{date}}',
  'GameMenu.science-report': 'Science Report',
  'GameMenu.top-cities': 'Top Cities in the World',
  'GameMenu.civilization-score': 'Civilization Score',
  'GameMenu.spaceship': 'Spaceship',
  'GameMenu.civilopedia': 'Civilopedia',
  'GameMenu.trade-report': 'Trade Report',
  'GameMenu.wonders-report': 'Wonders of the World',
  'HowToPlay.title': 'How to play',
  // Why a city can't work a tile, after "can't be worked:" (`landNotHeld`).
  'City.tile.held-by': 'inside the borders of the {{nation}}',
  'City.tile.held-by-unmet':
    'inside the borders of a civilization you haven’t met',
  'City.tile.outside-borders': 'outside the city’s borders',
  'Civilopedia.text.Palace':
    'A civilization has only one Palace: building it in another city moves it there.',
  // What each yield is (#1276), by its entry's key: no more than every rule set agrees on. Its Changed by list says the
  //  rest.
  'Civilopedia.text.Yield-Food':
    'What feeds a city’s people, and lets the city grow.',
  'Civilopedia.text.Yield-Production':
    'What a city builds its units, improvements and Wonders with.',
  'Civilopedia.text.Yield-Trade': `What a city’s tiles bring in, for your rates to split into ${yieldMark(
    'Gold'
  )}Gold, ${yieldMark('Luxuries')}Luxuries and ${yieldMark(
    'Research'
  )}Science.`,
  'Civilopedia.text.Yield-Corruption': `The share of a city’s ${yieldMark(
    'Trade'
  )}trade that’s lost before your rates split it.`,
  'Civilopedia.text.Yield-Waste': `The share of a city’s ${yieldMark(
    'Production'
  )}production that’s lost before it builds with it.`,
  'Civilopedia.text.Yield-Gold': 'What fills your treasury.',
  'Civilopedia.text.Yield-Luxuries':
    'What makes a city’s people content, and then happy.',
  'Civilopedia.text.Yield-Research': 'What goes towards your next advance.',
  'Civilopedia.class.CityImprovement': 'city improvements',
  // The yields and traits effects name (#1196).
  'Civilopedia.class.CityImprovementMaintenanceGold': 'gold',
  'Civilopedia.class.Corruption': 'Corruption',
  'Civilopedia.class.Gold': 'Gold',
  'Civilopedia.class.Luxuries': 'Luxuries',
  'Civilopedia.class.Production': 'Production',
  'Civilopedia.class.Research': 'Science',
  'Civilopedia.class.Trade': 'Trade',
  'Civilopedia.class.Food': 'Food',
  'Civilopedia.class.Veteran': 'Veterans',
  'Civilopedia.class.IgnoresFortifications': 'units that ignore City Walls',
  'Civilopedia.class.Naval': 'ships',
  'Civilopedia.class.Land': 'land units',
  'Civilopedia.class.Air': 'aircraft',
  'Civilopedia.class.SingleUse': 'missiles',
  'Civilopedia.class.CoastBound': 'ships that must stay by the coast',
  'Civilopedia.class.Waste': 'Waste',
  'Civilopedia.class.Part': 'spaceship parts',
  // The difficulty a rule changes at: Civilization II's (#1291), and the original game's Barracks (#174).
  'Civilopedia.class.Prince': 'Prince',
  'Civilopedia.class.Emperor': 'Emperor',
  // A terrain's work that is no tile improvement (#620), by the order that does it (#1312).
  'Civilopedia.class.TransformTerrain': 'Transforming the terrain',
  'Civilopedia.class.ClearForest': 'Clearing the forest by irrigation',
  'Civilopedia.class.ClearJungle': 'Clearing the jungle by irrigation',
  'Civilopedia.class.ClearSwamp': 'Draining the swamp by irrigation',
  'Civilopedia.class.PlantForest': 'Planting a forest by mining',
  'GameOver.conquest.body':
    'The {{nation}} have conquered the entire world. All hail {{leader}} the Conqueror!',
  'GameOver.conquest.title': 'Game over',
  'GameOver.date.body':
    'The reign of {{leader}} of the {{nation}} ends in {{year}}, after six thousand glorious years.',
  'GameOver.date.title': 'Game over',
  'GameOver.destroyed.body':
    'Archaeologists of a later age uncover the ruins of the {{nation}}, whose greatest discovery was {{discovery}}. One day, {{leader}} will return.',
  // A scenario whose opening couldn't be placed (#2370), where its own package doesn't say it
  //  (`GameOver.scenario-refused`).
  'ScenarioRefused.title': 'The scenario could not be set up',
  'ScenarioRefused.body':
    'Its opening position could not be placed, so this game cannot be played.',
  // An ending with no words of its own (#2353): a scenario's, whose package may give `GameOver.<reason>.title` and
  //  `.body` (with `leader`, `nation`, `year` and `winner`).
  'GameOver.ended.title': 'The game has ended',
  'GameOver.ended.body':
    'The game ends in {{year}}, with {{leader}} leading the {{nation}}.',
  'GameOver.ended.body_no-leader': 'The game ends in {{year}}.',
  'GameOver.destroyed.title': 'Your civilization is destroyed',
  // After the ending's own words, where other people are still playing (#2347).
  'GameOver.goes-on.others': 'The game goes on for the other players.',
  // The game ending later, for somebody destroyed before: the last of the others has been destroyed too.
  'GameOver.after-yours.destroyed':
    'Your civilization was destroyed, and now the last of the other players has been too: the game has ended.',
  // Or it ended some other way.
  'GameOver.after-yours.ended':
    'Your civilization was destroyed, and the game has now ended for the other players too.',
  // Somebody away from the game whose name and civilization aren't known here.
  'GameOver.pass-on.unknown': 'Player {{number}}',
  // And where they are joined to this page's game.
  'GameOver.goes-on.hosting':
    'The game goes on for the other players, who are joined to it at this page: leaving for the main menu takes it from them.',
  'GameOver.destroyed.body_none':
    'Archaeologists of a later age uncover the ruins of the {{nation}}. One day, {{leader}} will return.',
  'GameOver.rating':
    'Sire, your Civilization Rating of {{rating}}% exceeds even that of {{famousLeader}}!',
  'GameOver.rating_none': 'Sire, your Civilization Rating is {{rating}}%.',
  // Under rules that rank by titles (Civ2's, M2e): `title` is one of the rule set's (`RatingTitle.*`).
  'GameOver.rating_title':
    'Sire, your Civilization Rating of {{rating}}% ranks you alongside {{title}}.',
  'GameOver.retired.body': '{{leader}} of the {{nation}} retires in {{year}}.',
  'GameOver.retired.title': 'Retired',
  'GameOver.spaceship.title': 'Alpha Centauri',
  'GameOver.spaceship.body_known':
    'The {{winner}} have reached Alpha Centauri first. The stars will have to wait for the {{nation}}.',
  'GameOver.spaceship.body_unknown':
    'A civilization we have never met has reached Alpha Centauri first. The stars will have to wait for the {{nation}}.',
  'GameOver.spaceship.body_you':
    'Our colonists have landed on Alpha Centauri! The name of {{leader}} of the {{nation}} will live forever.',
  'FamousLeader.CharlesDeGaulle': 'Charles de Gaulle',
  'FamousLeader.Cleopatra': 'Cleopatra',
  'FamousLeader.DanQuayle': 'Dan Quayle',
  'FamousLeader.EmperorAugustus': 'Emperor Augustus',
  'FamousLeader.EricTheRed': 'Eric the Red',
  'FamousLeader.FerdinandMarcos': 'Ferdinand Marcos',
  'FamousLeader.FranklinRoosevelt': 'Franklin Roosevelt',
  'FamousLeader.KaiserWilhelm': 'Kaiser Wilhelm',
  'FamousLeader.KingCharlemagne': 'King Charlemagne',
  'FamousLeader.LouisXVI': 'Louis XVI',
  'FamousLeader.Nero': 'Emperor Nero',
  'FamousLeader.NevilleChamberlain': 'Neville Chamberlain',
  'FamousLeader.OttoVonBismarck': 'Otto von Bismarck',
  'FamousLeader.ShogunTokugawa': 'Shogun Tokugawa',
  'FamousLeader.SimonBolivar': 'Simón Bolívar',
  'FamousLeader.SolomonTheWise': 'Solomon the Wise',
  'FamousLeader.SulaymanTheMagnificent': 'Sulayman the Magnificent',
  'FamousLeader.ThomasJefferson': 'Thomas Jefferson',
  'FamousLeader.VladimirLenin': 'Vladimir Lenin',
  'FamousLeader.WinstonChurchill': 'Winston Churchill',
  'TopCitiesReport.unknown-city': 'Unknown city',
  'Generic.no': 'No',
  'Generic.yes': 'Yes',
  'Actions.AdjustTradeRates.title': 'Adjust trade rates',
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
    'Overthrow your government? Your civilization will fall into Anarchy for a few turns before you can choose a new one.',
  // Then what the Wonder that shortens Anarchy would do, under rules with one (#2439), or, for a player it works for, one
  //  of the two questions after these in its place.
  'Actions.Revolution.wonder-none': 'With the {{wonder}} there would be none.',
  'Actions.Revolution.wonder-turns_one':
    'With the {{wonder}} it would last only {{count}} turn.',
  'Actions.Revolution.wonder-turns_other':
    'With the {{wonder}} it would last only {{count}} turns.',
  'Actions.Revolution.active-none':
    'Overthrow your government? As you have the {{wonder}}, you can choose a new one at once, with no Anarchy.',
  'Actions.Revolution.active-turns_one':
    'Overthrow your government? As you have the {{wonder}}, your civilization will be in Anarchy for only {{count}} turn before you can choose a new one.',
  'Actions.Revolution.active-turns_other':
    'Overthrow your government? As you have the {{wonder}}, your civilization will be in Anarchy for only {{count}} turns before you can choose a new one.',
  'Actions.Revolution.confirm': 'Revolution!',
  'Actions.Revolution.rechoose-confirm': 'Choose again',
  'Actions.Revolution.rechoose':
    'Choose your government again? You chose it this turn, so you can change your mind at once, with no Anarchy.',
  'Actions.Revolution.title': 'Revolution',
  'Actions.ShowCity.label': '$t(Generic.view-city)',
  'Actions.Spaceship.arrives-in': 'Arrives in',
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
  'ChoiceWindow.Research.research': 'Research {{- advance}}',
  'ChoiceWindow.turns': 'Turns',
  'PlayerDetails.Yield.detail':
    '{{perTurn, number(signDisplay: exceptZero)}} / turn',
  'PlayerDetails.Yield.value': '{{value, number}}',
  'Diplomat.arrives': '{{nation}} {{unit}} arrives in {{- city}}',
  'Diplomat.peace-treaty': 'We have signed a peace treaty with the {{nation}}!',
  'Diplomat.break-treaty': 'Break treaty',
  // The same where two are at peace from the day they meet, so that it may break nothing they signed (Civ3).
  'Diplomat.peace-treaty_standing-peace':
    'We are at peace with the {{nation}}. This will start a war with them.',
  'Diplomat.break-treaty_standing-peace': 'Go to war',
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
  // Disbanding in a city that gets something for it (Civ2, #2438).
  'Disband.title': 'Disband this unit?',
  'Disband.body_one': `{{unit}} will be gone for good, and {{- city}} will get {{count, number}} ${yieldMark(
    'Production'
  )}shield towards what it builds.`,
  'Disband.body_other': `{{unit}} will be gone for good, and {{- city}} will get {{count, number}} ${yieldMark(
    'Production'
  )}shields towards what it builds.`,
  'Disband.disband': 'Disband',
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
  // Where a long-range order goes (M2b): a city for an airlift, a tile on the map for a paradrop.
  'DistantOrder.city.title': '{{action}} to which city?',
  'DistantOrder.square.prompt':
    '{{action}}: click a tile on the map. Tiles out of reach are ignored.',
  // Beside Go to in the unit menu, for a far tile there's no way to (#2290). Where there is, the turns it would take
  //  (`Progress.turns`).
  'DistantOrder.no-route': 'No route',
  // An order for a square beside the unit (#166), as a plugin's Spread religion: what moving that way would do, and,
  //  given from its button or key where it's offered for more than one, which square.
  'NeighbourOrder.arrives-city': 'What will your {{- unit}} do at {{- city}}?',
  'NeighbourOrder.arrives': 'What will your {{- unit}} do here?',
  'NeighbourOrder.nothing': 'Nothing for now',
  'NeighbourOrder.where': '{{action}}: where?',
  'NeighbourOrder.there': '{{place}}: {{action}}',
  'NeighbourOrder.square': 'The tile at {{x}}, {{y}}',
  // Attacking with less than a full move left, which the engine makes at reduced strength, as Civ1 and Civ2 ask.
  'PartialMoveAttack.title': 'Attack with part of a move?',
  'PartialMoveAttack.body':
    'Your {{unit}} has only part of a move left, so it will attack at reduced strength.',
  'PartialMoveAttack.attack': 'Attack',
  // A Republic or Democracy choosing to break a peace treaty (#133).
  'Senate.overruled': 'Overruled by the Senate. Action canceled.',
  'Senate.title': 'The Senate',
  'SneakAttack.title': 'Sneak attack?',
  'SneakAttack.title_standing-peace': 'At peace',
  'SneakAttack.body': `Are you sure you want to attack {{nation}}? (This will terminate your current peace treaty)`,
  // The same under a ceasefire (Civ2's rules, #2439).
  'SneakAttack.body_ceasefire': `Are you sure you want to attack {{nation}}? (This will break your ceasefire)`,
  // The same under a peace nobody need have signed (Civ3's rules).
  'SneakAttack.body_standing-peace':
    'We are at peace with {{nation}}. Attacking them will start a war. Attack anyway?',
  // Attacking a player you've met and aren't at war with, but have no treaty with (Civ2, #1007).
  'UndeclaredAttack.title': 'Attack without war?',
  'UndeclaredAttack.body': `You are not at war with {{nation}}. Attacking them will start one. Attack anyway?`,
  // Moving onto, or pillaging, a treaty partner's land (#287).
  'Treaty.title': 'Peace treaty',
  'Treaty.title_standing-peace': 'At peace',
  'TradeRoute.keep-moving': 'Keep moving',
  'TradeRoute.will-you': 'Will you?',
  // Where cities supply and demand goods (Civ2, #1087): whether this one wants what the unit carries.
  'TradeRoute.will-you_wanted': '{{city}} wants our {{goods}}. Will you?',
  'TradeRoute.will-you_unwanted':
    '{{city}} has no demand for our {{goods}}. Will you?',
  // What a Caravan carries, on its card and in a list of units (Civ2, #1087).
  'UnitGoods.carrying': 'Carrying {{goods}}',
  'UnitGoods.city-and-goods': '{{city}}, carrying {{goods}}',
  // A unit's name, then its state, in the stack window and the active unit's card (#694).
  'UnitLabel.label': '{{unit}}',
  'UnitLabel.label_state': '{{unit}} ({{states, list(type: unit)}})',
  // A unit's own name (#2301), with its kind: `Ada, Great Scientist`.
  'UnitLabel.named': '{{name}}, {{unit}}',
  // A unit with a name of its own, as a notice names it in a sentence (#2301): `Our Musketman Ada was lost at sea.`
  'UnitLabel.in-sentence': '{{unit}} {{name}}',
  // The box a unit is named in (#2301).
  'UnitName.title': 'Unit name',
  'UnitName.label': 'A name for your {{unit}}, or none',
  // More than one promotion, in place of their names.
  'UnitLabel.promotions_one': '{{count, number}} promotion',
  'UnitLabel.promotions_other': '{{count, number}} promotions',
});
