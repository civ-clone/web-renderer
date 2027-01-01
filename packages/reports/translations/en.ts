// The reports package's own text (#825).
import i18next from 'i18next';
import yieldMark from '@civ-clone/ui-protocol/yieldMark';

i18next.addResources('en', 'default', {
  'CityBuildUnavailable.title': 'What {{- city, cityName}} can’t build',
  'CityBuildUnavailable.none': 'There is nothing this city can’t build.',
  'CityBuildUnavailable.other': 'Not available in this city',
  // The High Council (#2122): five advisers, each with one thing to ask for, why, and a button to where it's done. They
  //  speak for themselves, to the player.
  'Council.title': 'High Council',
  'Council.watching':
    'The council advises only those who are playing, and you’re watching.',
  'Council.wait': 'The council is gathering…',
  'Council.act.city': 'Go to {{- city}}',
  'Council.act.rates': 'Trade rates',
  'Council.act.read': 'Read about {{- name}}',
  'Council.act.research': 'Choose research',
  'Council.act.revolution': 'Start a revolution',
  'Council.war.name': 'Brannoch Vale',
  'Council.war.office': 'Marshal',
  'Council.war.quiet': 'Our cities are well enough guarded. I ask for nothing.',
  'Council.war.threatened.advice': 'Send more defenders to {{- city}}.',
  'Council.war.threatened.why_one':
    'I can see a {{- unit}} of the {{- civilization}} close by. I count {{defenders, number}} defending, and want {{wanted, number}}.',
  'Council.war.threatened.why_other':
    'I can see {{count, number}} units of the {{- civilization}} close by, a {{- unit}} among them. I count {{defenders, number}} defending, and want {{wanted, number}}.',
  'Council.war.undefended.advice': 'Put a defender in {{- city}}.',
  'Council.war.undefended.why':
    'It stands empty. Anyone who walks up to it can take it.',
  'Council.people.name': 'Ilse Maren',
  'Council.people.office': 'Steward',
  'Council.people.quiet': 'The people are fed and content.',
  'Council.people.disorder.advice': 'Calm {{- city}}.',
  'Council.people.disorder.why_one':
    'It’s in disorder, and does nothing for us until it’s settled.',
  'Council.people.disorder.why_other':
    'It’s the largest of {{count, number}} cities in disorder. They do nothing for us until they’re settled.',
  'Council.people.hungry.advice': 'Find more food for {{- city}}.',
  'Council.people.hungry.why':
    'It eats {{short, number}} more food than it makes each turn, and its store won’t cover the next. We’ll lose a citizen, or a unit it feeds.',
  'Council.people.unrest.advice': 'See to {{- city}} before it grows.',
  'Council.people.unrest.why':
    'It grows next turn, and one more citizen will be enough to bring disorder.',
  'Council.people.government.advice': 'Consider changing to {{- government}}.',
  'Council.people.government.why':
    'It would suit us better than how we’re ruled now, once the change is over.',
  'Council.trade.name': 'Oswin Pell',
  'Council.trade.office': 'Treasurer',
  'Council.trade.quiet': 'The treasury is sound. Nothing needs buying today.',
  'Council.trade.bankrupt.advice': 'Raise taxes, or spend less on upkeep.',
  'Council.trade.bankrupt.why_zero':
    'We lose {{loss, number}} gold a turn and have {{gold, number}}. It won’t last another turn.',
  'Council.trade.bankrupt.why_one':
    'We lose {{loss, number}} gold a turn and have {{gold, number}}. That lasts one turn.',
  'Council.trade.bankrupt.why_other':
    'We lose {{loss, number}} gold a turn and have {{gold, number}}. That lasts {{count, number}} turns.',
  'Council.trade.buy.advice': 'Buy the {{- item}} in {{- city}}.',
  'Council.trade.buy.why_one':
    'It costs {{cost, number}} of our {{gold, number}} gold, and saves waiting {{count, number}} turn.',
  'Council.trade.buy.why_other':
    'It costs {{cost, number}} of our {{gold, number}} gold, and saves waiting {{count, number}} turns.',
  'Council.trade.buy.why_never_one':
    'It costs {{cost, number}} of our {{gold, number}} gold, and the city is making nothing toward it.',
  'Council.trade.buy.why_never_other':
    'It costs {{cost, number}} of our {{gold, number}} gold, and the city is making nothing toward it.',
  'Council.science.name': 'Tamsin Vey',
  'Council.science.office': 'Scholar',
  'Council.science.quiet': 'Our scholars have all they need.',
  'Council.science.choose.advice': 'Set our scholars to {{- advance}}.',
  'Council.science.choose.why': 'They’re studying nothing at all.',
  'Council.science.choose.why_gives':
    'They’re studying nothing at all, and it would give us {{- gives, list}}.',
  'Council.science.next.advice': 'I’d like us to study {{- advance}} soon.',
  'Council.science.next.why': 'It opens the way to more.',
  'Council.science.next.why_gives': 'It would give us {{- gives, list}}.',
  'Council.diplomacy.name': 'Corin Ashdale',
  'Council.diplomacy.office': 'Envoy',
  'Council.diplomacy.quiet': 'No one stronger than us troubles me today.',
  'Council.diplomacy.war.advice': 'Make peace with the {{- civilization}}.',
  'Council.diplomacy.war.why':
    'We’re at war with them, and they’re more powerful than we are.',
  'Council.diplomacy.treaty.advice':
    'Seek a treaty with the {{- civilization}}.',
  'Council.diplomacy.treaty.why':
    'They’re more powerful than we are, and nothing binds them to peace with us.',
  'Civilopedia.title': 'Civilopedia',
  'Civilopedia.back': 'Back',
  // The title of a name that opens its entry, as a city's improvement does on the city screen (#1232), naming it (#1957).
  'Civilopedia.open-entry': 'Open the Civilopedia entry for {{- name}}',
  'Civilopedia.choose': 'Choose an entry from the list.',
  // In a game, an entry says what applies to you now; this shows every case, then back again (#1310).
  'Civilopedia.every-case': 'Show every case',
  'Civilopedia.what-applies': 'Show what applies to you',
  'Civilopedia.cost': 'Cost: {{cost, number}}',
  'Civilopedia.failed': 'The Civilopedia couldn’t be loaded.',
  'Civilopedia.heading.advances': 'Advances of this age',
  'Civilopedia.heading.age': 'Age',
  'Civilopedia.heading.changed-by': 'Changed by',
  'Civilopedia.heading.effects': 'What it does',
  'Civilopedia.heading.goes-here': 'Can be built here',
  'Civilopedia.heading.links': 'See also',
  'Civilopedia.heading.personality': 'Usual personality as a computer player',
  // A leader's page (#2361): who they lead, and where they stand on each scale, in the words of the scale's ends.
  'Civilopedia.leader.leads': 'Leads the {{civilization}}.',
  'Civilopedia.leader.place': '{{scale}}: {{stands}}',
  'Civilopedia.leader.middle': 'neither {{low}} nor {{high}}',
  'Civilopedia.leader.leaning': 'somewhat {{end}}',
  'Civilopedia.heading.subject': 'Requirements',
  'Civilopedia.heading.target': 'Leads to',
  'Civilopedia.list': '{{items}} and {{last}}',
  'Civilopedia.list_or': '{{items}} or {{last}}',
  // What an entry does (#1196), one wording per effect type a rule describes, with its context from the effect's
  //  words (`of`, `source`…), `_negative` for a value below 0 and `_zero` for 0 (which alone falls back to the wording
  //  without it). `value` and `count` are the size of the number, `percent` that as a percentage.
  'Civilopedia.effect.yield_percent_base':
    '+{{percent}}% of the city’s base {{yield}}',
  'Civilopedia.effect.yield_percent_total': '+{{percent}}% {{yield}}',
  'Civilopedia.effect.yield_percent_total_negative': '−{{percent}}% {{yield}}',
  'Civilopedia.effect.content_one': 'Makes {{count}} unhappy citizen content',
  'Civilopedia.effect.content_other':
    'Makes {{count}} unhappy citizens content',
  'Civilopedia.effect.content_more_one':
    'Makes {{count}} more unhappy citizen content',
  'Civilopedia.effect.content_more_other':
    'Makes {{count}} more unhappy citizens content',
  'Civilopedia.effect.defence_multiplier':
    'Defense of the units in the city ×{{value}}',
  'Civilopedia.effect.unit_improvement': 'Units built here are {{improvement}}',
  'Civilopedia.effect.size_limit':
    'The city can grow past size {{value, number}}',
  'Civilopedia.effect.growth_store': `Keeps {{percent}}% of the ${yieldMark(
    'Food'
  )}food when the city grows`,
  'Civilopedia.effect.pollution_divisor': `Pollution from ${yieldMark(
    'Production'
  )}shields ÷{{value}} (only the city’s best divisor counts)`,
  'Civilopedia.effect.pollution_source_removed_population':
    'The city’s people no longer cause pollution',
  'Civilopedia.effect.protects_from_nuclear_attack_units':
    'Units in the city survive a nuclear attack',
  'Civilopedia.effect.protects_from_nuclear_attack_size':
    'The city loses no people to a nuclear attack',
  'Civilopedia.effect.upkeep': 'Upkeep: {{value, number}} {{yield}} a turn',
  'Civilopedia.effect.upkeep_zero': 'No upkeep',
  'Civilopedia.effect.capital':
    'Your cities’ {{yield}} grows with their distance from it',
  'Civilopedia.effect.clause.per': 'for each {{targets}}',
  'Civilopedia.effect.clause.inCitiesWith': 'in cities with a {{targets}}',
  'Civilopedia.effect.clause.inCitiesWith_player':
    'in all your cities with a {{targets}}',
  'Civilopedia.effect.clause.needs': 'with {{targets}}',
  'Civilopedia.effect.clause.with': 'with {{targets}}',
  'Civilopedia.effect.clause.replaces': 'in place of {{targets}}',
  'Civilopedia.effect.clause.notWith': 'doesn’t stack with {{targets}}',
  'Civilopedia.effect.clause.against': 'against {{targets}}',
  'Civilopedia.effect.clause.except': 'except against {{targets}}',
  'Civilopedia.effect.clause.notFor': 'not for {{targets}}',
  'Civilopedia.effect.clause.notFor_defence_multiplier':
    'except when {{targets}} defend',
  'Civilopedia.effect.clause.from': 'from {{targets}}',
  'Civilopedia.effect.clause.until': 'until {{targets}}',
  'Civilopedia.effect.scope.player': 'in all your cities',
  'Civilopedia.effect.scope.continent': 'in your cities on the same continent',
  'Civilopedia.effect.scope.world': 'for every civilization',
  // A Wonder's effect with no scope acts in its own city (#1318), said for the types that act on a city; the rest act
  //  for its owner, which their wording says.
  'Civilopedia.effect.scope.city': '',
  'Civilopedia.effect.scope.city_content': 'in its city',
  'Civilopedia.effect.scope.city_happy': 'in its city',
  'Civilopedia.effect.scope.city_tile_yield': 'in its city',
  'Civilopedia.effect.scope.city_yield_percent': 'in its city',
  // Civilization II's (#1196).
  'Civilopedia.effect.content_fewer_one':
    'Makes {{count}} fewer unhappy citizen content',
  'Civilopedia.effect.content_fewer_other':
    'Makes {{count}} fewer unhappy citizens content',
  'Civilopedia.effect.happy_more_one':
    'Makes {{count}} more content citizen happy',
  'Civilopedia.effect.happy_more_other':
    'Makes {{count}} more content citizens happy',
  'Civilopedia.effect.protects_from_defeat_size':
    'The city loses no people when a defender is beaten',
  'Civilopedia.effect.protects_from_nuclear_attack_area':
    'Stops nuclear attacks within {{radius}} squares',
  'Civilopedia.effect.pollution_source_removed_production': `The city’s ${yieldMark(
    'Production'
  )}shields no longer cause pollution`,
  'Civilopedia.effect.tile_yield_land_producing':
    '+{{value}} {{yield}} on each worked land square that already has {{yield}}',
  'Civilopedia.effect.tile_yield_ocean':
    '+{{value}} {{yield}} on each worked ocean square',
  'Civilopedia.effect.tile_yield': '+{{value}} {{yield}} on each worked square',
  'Civilopedia.effect.tile_yield_percent_farmland':
    '+{{percent}}% {{yield}} on Farmland and the city’s own square',
  'Civilopedia.effect.tile_yield_percent_roads':
    '+{{percent}}% {{yield}} on squares with a road or railroad, and the city’s own square',
  'Civilopedia.effect.acts_as': 'Has the effect of {{improvement}}',
  'Civilopedia.effect.veteran_units':
    'New military {{unit}} built here are veterans',
  'Civilopedia.effect.veteran_units_scope_player':
    'New military {{unit}} built in any of your cities are veterans',
  'Civilopedia.effect.heals': 'Fully repairs {{unit}} here',
  'Civilopedia.effect.airlift':
    'Lets {{unit}} fly between two cities that both have one',
  'Civilopedia.effect.content_multiplier': 'Content citizens ×{{value}}',
  'Civilopedia.effect.clause.inCitiesWith_content_multiplier':
    'from each {{targets}}',
  'Civilopedia.effect.tithe': `Each citizen it makes content pays a tithe of ${yieldMark(
    'Gold'
  )}gold`,
  'Civilopedia.effect.converts': 'Turns the city’s {{yield}} into {{into}}',
  'Civilopedia.effect.meltdown': 'Can melt down while the city is in disorder',
  // Barracks as v474.05 has them (#1281): every one goes, unrefunded, at each discovery, and can be built again.
  'Civilopedia.effect.lost_on_discovery':
    'Lost in all your cities, with no refund, when you discover {{advance}}; can be built again',
  'Civilopedia.effect.pays_upkeep_one': `Pays the upkeep of every building that costs {{count}} ${yieldMark(
    'Gold'
  )}gold`,
  'Civilopedia.effect.pays_upkeep_other': `Pays the upkeep of every building that costs {{count}} ${yieldMark(
    'Gold'
  )}gold`,
  'Civilopedia.effect.promotion_chance':
    'Every unit that wins a battle becomes a veteran',
  'Civilopedia.effect.unit_upgrade':
    'Upgrades each of your units by one step whenever you gain an advance, and when it’s built or captured',
  'Civilopedia.effect.anarchy_turns_one':
    'Changing government takes only {{count}} turn of Anarchy',
  'Civilopedia.effect.anarchy_turns_other':
    'Changing government takes only {{count}} turns of Anarchy',
  'Civilopedia.effect.embassy_with_all':
    'Gives you an embassy with every civilization',
  'Civilopedia.effect.reveals_map': 'Reveals the whole map',
  'Civilopedia.effect.enables': 'Lets {{what}} be built',
  // Where a type's own wording already says it (or its scope would read oddly), it says nothing more.
  'Civilopedia.effect.scope.player_promotion_chance': '',
  'Civilopedia.effect.scope.player_unit_upgrade': '',
  // The Wonders' effects (#1196).
  'Civilopedia.effect.content_all': 'Makes every unhappy citizen content',
  'Civilopedia.effect.tile_yield_producing':
    '+{{value}} {{yield}} on each worked square that already has {{yield}}',
  'Civilopedia.effect.happy_one': 'Makes {{count}} content citizen happy',
  'Civilopedia.effect.happy_other': 'Makes {{count}} content citizens happy',
  'Civilopedia.effect.military_unhappiness_one':
    'Each unit that causes unhappiness makes {{count}} fewer citizen unhappy',
  'Civilopedia.effect.military_unhappiness_other':
    'Each unit that causes unhappiness makes {{count}} fewer citizens unhappy',
  'Civilopedia.effect.unit_movement_one': '+{{count}} move for your {{unit}}',
  'Civilopedia.effect.unit_movement_other':
    '+{{count}} moves for your {{unit}}',
  // A unit's effect is already all of its owner's units.
  'Civilopedia.effect.scope.player_unit_movement': '',
  // A promotion's (core-unit-promotion, #2057), on its own page: a share of the unit type's own attack or defence, always
  //  or when its clauses say (on Hills or Forest, against ships, in a city), and moves that are the unit's own.
  'Civilopedia.effect.promotion_yield_base': '+{{percent}}% {{yield}}',
  'Civilopedia.effect.promotion_yield_base_negative': '−{{percent}}% {{yield}}',
  'Civilopedia.effect.promotion_strength_base': '+{{percent}}% {{yield}}',
  'Civilopedia.effect.promotion_strength_base_negative':
    '−{{percent}}% {{yield}}',
  'Civilopedia.effect.promotion.unit_movement_one': '+{{count}} move',
  'Civilopedia.effect.promotion.unit_movement_other': '+{{count}} moves',
  'Civilopedia.effect.promotion_heal_one':
    'This unit, and your units on its tile, heal {{count}} more step a turn',
  'Civilopedia.effect.promotion_heal_other':
    'This unit, and your units on its tile, heal {{count}} more steps a turn',
  'Civilopedia.effect.clause.on': 'on {{targets}}',
  'Civilopedia.effect.clause.attackingOnto': 'onto {{targets}}',
  'Civilopedia.effect.clause.inCity': 'in a city',
  'Civilopedia.effect.clause.attackingCity': 'against a city',
  // A game's healing (base-unit-healing): said on the page of whatever it's described for.
  'Civilopedia.effect.heals_units':
    'Damaged units recover hit points on turns they don’t move',
  'Civilopedia.effect.any_government':
    'You can choose any government, without its advance',
  'Civilopedia.effect.no_anarchy':
    'Changing government needs no period of Anarchy',
  'Civilopedia.effect.pacifies':
    'Every other leader offers you peace when you meet',
  'Civilopedia.effect.shared_advances_one':
    'Gives you any advance that {{count}} other civilization knows',
  'Civilopedia.effect.shared_advances_other':
    'Gives you any advance that {{count}} other civilizations know',
  'Civilopedia.effect.free_advances_one': 'Gives you {{count}} free advance',
  'Civilopedia.effect.free_advances_other': 'Gives you {{count}} free advances',
  // Civ2's Philosophy (#2437).
  'Civilopedia.effect.first_discovery_advances_one':
    'The first civilization to discover it gets {{count}} free advance',
  'Civilopedia.effect.first_discovery_advances_other':
    'The first civilization to discover it gets {{count}} free advances',
  // The Civilization II effects #1196 left out (#1291).
  'Civilopedia.effect.barbarian_attack':
    'Barbarians attack the city with their strength ×{{value}}',
  'Civilopedia.effect.barbarian_attack_scope_player':
    'Barbarians attack your units with their strength ×{{value}}',
  'Civilopedia.effect.barbarian_defender_rerolls':
    'When barbarians attack the city, its defender rolls again on each round it loses',
  'Civilopedia.effect.attack_multiplier_barbarians':
    'Your units attack barbarian defenders at ×{{value}}',
  'Civilopedia.effect.clause.against_attack_multiplier': '',
  'Civilopedia.effect.civil_war':
    'If its city is captured, the empire may split in a civil war',
  'Civilopedia.effect.relocates':
    'Building it in another city moves your capital there',
  'Civilopedia.effect.free_in_first_city': 'Your first city has one free',
  'Civilopedia.effect.palace_escape':
    'If its city is captured, you may pay {{value, number}} {{yield}} to move it to another city',
  // Always lost, or, with a chance, lost that often.
  'Civilopedia.effect.lost_on_capture': 'Lost when the city is captured',
  'Civilopedia.effect.lost_on_capture_other':
    'Lost {{percent}}% of the time when the city is conquered',
  'Civilopedia.effect.lost_on_capture_founder':
    'Lost when the city is captured, unless by the civilization that founded it',
  'Civilopedia.effect.lost_on_capture_founder_other':
    'Lost {{percent}}% of the time when the city is conquered, unless by the civilization that founded it',
  'Civilopedia.effect.incite_distance':
    'Makes the city dearer for an enemy to incite: its distance from your capital counts ÷{{value}}',
  'Civilopedia.effect.trade_route_link_both':
    'Trade routes to a city that also has one earn at least as much as by road',
  'Civilopedia.effect.trade_route_link_own':
    'The city’s trade routes earn as though their road link were {{value}} step better',
  'Civilopedia.effect.sold_on': `Every one you have is sold, for its cost in ${yieldMark(
    'Gold'
  )}gold`,
  'Civilopedia.effect.clause.with_sold_on': 'when you discover {{targets}}',
  'Civilopedia.effect.clause.below': 'below {{targets}} difficulty',
  'Civilopedia.effect.clause.atLeast': 'at {{targets}} difficulty and above',
  'Civilopedia.effect.global_warming_fewer':
    'Each city with one lowers the risk of global warming',
  'Civilopedia.effect.pollution_step_population_one':
    'The city’s people cause pollution {{count}} step lower',
  'Civilopedia.effect.pollution_step_population_other':
    'The city’s people cause pollution {{count}} steps lower',
  // An advance's, in all its player's cities (#1343).
  'Civilopedia.effect.pollution_step_population_scope_player_one':
    'In all your cities, people who cause pollution cause it {{count}} step lower',
  'Civilopedia.effect.pollution_step_population_scope_player_other':
    'In all your cities, people who cause pollution cause it {{count}} steps lower',
  'Civilopedia.effect.protects_from_lost_at_sea_units':
    'No {{unit}} of yours is ever lost at sea',
  'Civilopedia.effect.heals_nearby':
    'Damaged {{unit}} within {{radius}} squares, for which this is the nearest city, recover {{value}} tenths of their hit points a turn more, rather than 1',
  'Civilopedia.effect.repairs_allies':
    'An ally’s land unit that moves against the city is repaired {{value}} tenths of its hit points, rather than 1, and stays outside',
  'Civilopedia.effect.talks_peace':
    'Computer leaders always accept your offers of peace',
  'Civilopedia.effect.talks_no_tribute':
    'Computer leaders rarely make aggressive demands for tribute',
  'Civilopedia.effect.talks_attitude':
    'Computer leaders are {{value}} points warmer to you in talks',
  'Civilopedia.effect.tribute_demand_more':
    'A computer player that owns it demands more tribute',
  'Civilopedia.effect.shared_maps':
    'Lets you exchange maps without an alliance',
  'Civilopedia.effect.talks_patience_one':
    'Computer leaders hear {{count}} more of your proposals before ending talks',
  'Civilopedia.effect.talks_patience_other':
    'Computer leaders hear {{count}} more of your proposals before ending talks',
  'Civilopedia.effect.reputation_spared_one':
    'Breaking a treaty costs you {{count}} point less reputation',
  'Civilopedia.effect.reputation_spared_other':
    'Breaking a treaty costs you {{count}} points less reputation',
  'Civilopedia.effect.reputation_recovery':
    'Your reputation recovers more often, and all the way',
  'Civilopedia.effect.attitude_drift':
    'Computer leaders’ attitude to you warms a little each turn',
  'Civilopedia.effect.reputation_halved':
    'Repairs half the damage to your reputation the first time you own it',
  'Civilopedia.effect.attitude_improved':
    'Every other leader’s attitude to you improves by {{value}} points the first time you own it',
  'Civilopedia.effect.vendettas_end':
    'Every vendetta against you ends the first time you own it',
  'Civilopedia.effect.reputation_recovers':
    'Every civilization’s reputation recovers halfway when it’s built, to {{value}} at worst',
  'Civilopedia.effect.scope.world_reputation_recovers': '',
  // What a terrain gives and costs (#620).
  'Civilopedia.effect.terrain_yield': 'Each square gives {{value}} {{yield}}',
  'Civilopedia.effect.improvement_yield':
    '+{{value}} {{yield}} with {{improvement}}',
  'Civilopedia.effect.improvement_yield_negative':
    '−{{value}} {{yield}} with {{improvement}}',
  'Civilopedia.effect.improvement_yield_percent':
    '+{{percent}}% {{yield}} with {{improvement}}, rounded down',
  'Civilopedia.effect.movement_cost_one': 'Costs {{count}} move to enter',
  'Civilopedia.effect.movement_cost_other': 'Costs {{count}} moves to enter',
  // Water's, which only ships enter (#1312).
  'Civilopedia.effect.movement_cost_water_one':
    'Costs ships {{count}} move to enter',
  'Civilopedia.effect.movement_cost_water_other':
    'Costs ships {{count}} moves to enter',
  'Civilopedia.effect.defence_bonus':
    'Units defending here: defense ×{{value}}',
  'Civilopedia.effect.converts_to': '{{improvement}} turns it into {{terrain}}',
  'Civilopedia.effect.improvement_turns_one':
    '{{improvement}} here: {{count}} turn of {{unit}} work',
  'Civilopedia.effect.improvement_turns_other':
    '{{improvement}} here: {{count}} turns of {{unit}} work',
  // The same, on a tile improvement's own page, for the squares it's on (#1272).
  'Civilopedia.effect.squares.improvement_yield':
    '+{{value}} {{yield}} on {{squares}}',
  'Civilopedia.effect.squares.improvement_yield_negative':
    '−{{value}} {{yield}} on {{squares}}',
  'Civilopedia.effect.squares.improvement_yield_percent':
    '+{{percent}}% {{yield}} on {{squares}}, rounded down',
  'Civilopedia.effect.squares.improvement_turns_one':
    '{{count}} turn of {{unit}} work on {{squares}}',
  'Civilopedia.effect.squares.improvement_turns_other':
    '{{count}} turns of {{unit}} work on {{squares}}',
  'Civilopedia.effect.squares.converts_to':
    'On {{squares}}, turns the square into {{terrain}} instead',
  'Civilopedia.square.Land': 'any land square',
  'Civilopedia.square.Water': 'any water square',
  // What a tile improvement does beyond its squares' yields (#1272), and what Pollution does (#621).
  'Civilopedia.effect.route_squares_one':
    'Land units move {{count}} square along it for each move',
  'Civilopedia.effect.route_squares_other':
    'Land units move {{count}} squares along it for each move',
  'Civilopedia.effect.route_free': 'Land units move along it for free',
  // Civ1 v474.05's railroad: free from it onto a road too (#1339).
  'Civilopedia.effect.route_free_road':
    'Land units move along it for free, and from it onto a road',
  'Civilopedia.effect.removal_turns_one':
    '{{unit}} clean it up in {{count}} turn',
  'Civilopedia.effect.removal_turns_other':
    '{{unit}} clean it up in {{count}} turns',
  'Civilopedia.effect.tile_yield_halved':
    'Halves the {{yield}} of its square, rounded up',
  // The pages still empty after #1272 (#621): what Future Technology needs, and what leads to Anarchy.
  'Civilopedia.effect.needs_every_other_advance':
    'Can be discovered once every other advance is known, and again and again after that',
  'Civilopedia.effect.anarchy_follows_chosen':
    'Follows a revolution, for {{min}} to {{max}} turns',
  'Civilopedia.effect.anarchy_follows_civil-disorder':
    'Follows civil disorder that brings down a Democracy, for {{min}} to {{max}} turns',
  // Only a city's pollution above this risks it (#1339).
  'Civilopedia.effect.pollution_tolerance': `A city risks it only when its ${yieldMark(
    'Production'
  )}shields and people together cause more than {{value}} pollution: the city screen shows only what’s beyond that`,
  // Civilization II's Solar Plant takes that allowance away with the pollution from shields.
  'Civilopedia.effect.pollution_tolerance_removed':
    'In its city there’s no allowance of {{value}}: any pollution from the city’s people risks Pollution',
  // What else Civilization II's Fortress and Airbase do (#1343).
  'Civilopedia.effect.spares_stack':
    'When a unit defending here loses, the other units here survive',
  'Civilopedia.effect.no_bomber_cover':
    'A stack with a bomber here loses the cover that keeps all but fighters from attacking it',
  'Civilopedia.effect.paradrop_from': 'Paratroopers can drop from here',
  'Civilopedia.effect.no_wear': 'A {{unit}} here doesn’t wear down',
  'Civilopedia.effect.not_away':
    'Your {{unit}} on it within {{radius}} squares of one of your cities don’t count as away, so cause no unhappiness',
  // Civilization II's tile improvements (#1272).
  'Civilopedia.effect.square_defence_multiplier':
    'Defense ×{{value}} for {{unit}} here, outside a city, in place of being fortified',
  'Civilopedia.effect.square_yield_percent':
    '+{{percent}}% {{yield}} on its square, rounded down',
  'Civilopedia.effect.heals_resting':
    'Damaged units resting here recover {{value}} tenths of their hit points a turn, rather than 1',
  'Civilopedia.effect.refuels': 'Refuels {{unit}} here',
  'Civilopedia.effect.build_turns_one': '{{count}} turn of {{unit}} work',
  'Civilopedia.effect.build_turns_other': '{{count}} turns of {{unit}} work',
  'Civilopedia.effect.caused_by_production': `Cities cause it from their ${yieldMark(
    'Production'
  )}shields`,
  'Civilopedia.effect.caused_by_population':
    'Cities cause it from their citizens',
  // Citizens pollute only with these advances, each adding to it (civ1-city-improvement's `pollutingAdvances`).
  'Civilopedia.effect.clause.with_caused_by':
    'for each of {{targets}} you know',
  'Civilopedia.loading': 'Loading…',
  'Civilopedia.nothing-known': 'Nothing more is known about this yet.',
  'Civilopedia.stats':
    'Attack: {{attack, number}} · Defense: {{defense, number}} · Moves: {{movement, number}}',
  'Civilopedia.stat.capacity_one': 'Can carry {{count, number}} unit',
  'Civilopedia.stat.capacity_other': 'Can carry {{count, number}} units',
  // Civ2's: a whole unit's hit points, what it takes from the other side each round it wins, and how many turns an
  //  aircraft can end away from a city, an airbase or a carrier.
  'Civilopedia.stat.hitPoints_one': 'Hit points: {{count, number}}',
  'Civilopedia.stat.hitPoints_other': 'Hit points: {{count, number}}',
  'Civilopedia.stat.firepower_one': 'Firepower: {{count, number}}',
  'Civilopedia.stat.firepower_other': 'Firepower: {{count, number}}',
  'Civilopedia.stat.fuel_one': 'Fuel: {{count, number}} turn',
  'Civilopedia.stat.fuel_other': 'Fuel: {{count, number}} turns',
  'Civilopedia.where': 'Can be built on {{terrains}}',
  'Civilopedia.section.advance': 'Civilization Advances',
  'Civilopedia.section.age': 'Ages',
  'Civilopedia.section.improvement': 'City Improvements',
  'Civilopedia.section.wonder': 'Wonders of the World',
  'Civilopedia.section.unit': 'Units',
  'Civilopedia.section.government': 'Governments',
  'Civilopedia.section.spaceship': 'Spaceship Parts',
  'Civilopedia.section.tileImprovement': 'Tile Improvements',
  'Civilopedia.section.terrain': 'Terrain Types',
  'Civilopedia.section.yield': 'Yields',
  'Civilopedia.section.leader': 'Leaders',
  'Civilopedia.section.concept': 'Concepts',
  'Civilopedia.kind.advance': 'Civilization Advance',
  'Civilopedia.kind.age': 'Age',
  'Civilopedia.kind.improvement': 'City Improvement',
  'Civilopedia.kind.wonder': 'Wonder of the World',
  'Civilopedia.kind.unit': 'Unit',
  'Civilopedia.kind.government': 'Government',
  'Civilopedia.kind.spaceship': 'Spaceship Part',
  'Civilopedia.kind.tileImprovement': 'Tile Improvement',
  'Civilopedia.kind.terrain': 'Terrain Type',
  'Civilopedia.kind.yield': 'Yield',
  'Civilopedia.kind.leader': 'Leader',
  'Civilopedia.kind.concept': 'Concept',
  'Civilopedia.subject.requires': 'Needs {{targets}}',
  'Civilopedia.subject.requires_any': 'Needs one of {{targets}}',
  'Civilopedia.subject.excludedBy': 'Can’t be built alongside {{targets}}',
  'Civilopedia.subject.excludedBy_any':
    'Can’t be built alongside any of {{targets}}',
  'Civilopedia.subject.obsoletedBy': 'Obsolete with {{targets}}',
  'Civilopedia.subject.obsoletedBy_any': 'Obsolete with any of {{targets}}',
  'Civilopedia.subject.replacedBy': 'Replaced by {{targets}}',
  'Civilopedia.subject.replacedBy_any': 'Replaced by one of {{targets}}',
  'Civilopedia.subject.enhancedBy': 'Works better with {{targets}}',
  'Civilopedia.subject.enhancedBy_any': 'Works better with any of {{targets}}',
  'Civilopedia.target.requires': 'Allows {{subject}}',
  'Civilopedia.target.excludedBy': 'Rules out {{subject}}',
  'Civilopedia.target.obsoletedBy': 'Makes {{subject}} obsolete',
  'Civilopedia.target.replacedBy': 'Replaces {{subject}}',
  'Civilopedia.target.enhancedBy': 'Makes {{subject}} work better',
  'Civilopedia.world.requires': '{{line}}, built by any civilization',
  'Civilopedia.world.obsoletedBy': '{{line}}, once any civilization has it',
  'Civilopedia.world.other': '{{line}}, for any civilization',
  // A condition a rule decides, by its name without the rule set's prefix, so every rule set that has one shares its
  //  wording (#1051). One rule set's own wording goes under its full id (`civ1-unit.coastal-city`), which comes first.
  'Civilopedia.condition.coastal-city': 'a coastal city',
  'Civilopedia.condition.water-nearby': 'water nearby',
  'Civilopedia.condition.not-in-city': 'a city that hasn’t built one already',
  'Civilopedia.condition.mountains-or-river-nearby':
    'Mountains or a River next to the city',
  // The Hydro Plant's site with the enhanced rule on (#954), which counts the city's own square.
  'Civilopedia.condition.mountains-or-river-on-or-nearby':
    'Mountains or a River on or next to the city',
  // Civilization II's: parts are built only for a ship that hasn't launched, and only in the years AD (#1317).
  'Civilopedia.condition.civ2-spaceship.city/build/not-launched/condition':
    'a spaceship that hasn’t been launched, in the years AD',
  'Civilopedia.condition.unlaunched-spaceship':
    'a spaceship that hasn’t been launched',
  // Where Civilization II's tile improvements can go.
  'Civilopedia.condition.irrigation-source':
    'water, a River or Irrigation on or next to the square',
  'Civilopedia.condition.river': 'a River on the square',
  'Civilopedia.condition.no-river': 'a square without a River',
  'Civilopedia.condition.no-fortress': 'a square without a Fortress',
  'Civilopedia.condition.no-city': 'a square without a city',
  'ScienceReport.progress_notresearching': '',
  'ScienceReport.progress_researching':
    '$t(Progress.body, { "progress": {{progress}}, "total": {{total}}, "turns": {{turns }} })',
  'ScienceReport.researching_notresearching': 'Researching nothing',
  'ScienceReport.researching_researching': 'Researching {{researching}}',
  'ScienceReport.title': 'Player research',
  'CivilizationScoreReport.term.citizens': 'Citizens',
  'CivilizationScoreReport.term.citizens.detail': `2 for each happy citizen, 1 for each content one, counted at 40% ${yieldMark(
    'Luxuries'
  )}luxuries`,
  'CivilizationScoreReport.term.future-technology': 'Future Technology',
  'CivilizationScoreReport.term.future-technology.detail':
    '5 for each Future Technology',
  'CivilizationScoreReport.term.peace': 'Peace',
  'CivilizationScoreReport.term.peace.detail':
    '3 for each turn of world peace, up to 100',
  'CivilizationScoreReport.term.pollution': 'Pollution',
  'CivilizationScoreReport.term.pollution.detail':
    '−10 for each polluted tile in the world',
  'CivilizationScoreReport.term.spaceship': 'Spaceship',
  'CivilizationScoreReport.term.spaceship.detail':
    'Once it lands: half its colonists (in tens of thousands) × its chance of success',
  'CivilizationScoreReport.term.wonders': 'Wonders',
  'CivilizationScoreReport.term.wonders.detail': '20 for each Wonder',
  'CivilizationScoreReport.bonus': 'Conquest bonus',
  'CivilizationScoreReport.bonus.detail':
    'Conquering the world: 400, 2 for each turn before turn 550 and 100 for each opponent. It counts when it beats the rest.',
  'CivilizationScoreReport.scoring-complete': 'Scoring completed',
  'CivilizationScoreReport.title': 'Civilization Score',
  'CivilizationScoreReport.total': 'Total',
  'GameOver.keep-playing': 'Keep playing',
  // The game has ended with people in it who are away: each is sent a file of it.
  'GameOver.pass-on.why':
    'The other players see how the game ended from a file. Download each of theirs and send it to them: they open it with Load Game.',
  'GameOver.pass-on.download': 'Download the game for {{- name}}',
  // Your civilization is destroyed, and the others play on.
  'GameOver.keep-watching': 'Keep watching',
  'GameOver.main-menu': 'Main menu',
  'GameOver.score': 'Civilization Score: {{score, number}}',
  'HallOfFame.column.civilization': 'Civilization',
  'HallOfFame.column.difficulty': 'Level',
  'HallOfFame.column.ending': 'Ending',
  'HallOfFame.column.rating': 'Rating',
  'HallOfFame.column.score': 'Score',
  'HallOfFame.column.year': 'Year',
  'HallOfFame.empty': 'No games yet. Finish a game to see it here.',
  'HallOfFame.leader': '{{leader}} of the {{nation}}',
  'HallOfFame.rating': '{{rating}}%',
  'HallOfFame.reason.conquest': 'Conquered the world',
  'HallOfFame.reason.date': 'Reigned to the end',
  'HallOfFame.reason.retired': 'Retired',
  'HallOfFame.reason.spaceship': 'A spaceship landed',
  'HallOfFame.title': 'Hall of Fame',
  'Progress.body':
    'Progress $t(Progress.data, { "progress": {{progress}}, "total": {{total}} }) ($t(Progress.turns, {"count": {{turns}} }))',
  'CityStatus.title': 'City details',
  'HappinessReport.title': 'Happiness report',
  'IntelligenceReport.at-peace': 'At PEACE with {{nation}}.',
  'IntelligenceReport.at-war': 'At WAR with {{nation}}.',
  // Civ2's treaties beyond peace and war (M2d), and a civilization's reputation.
  'IntelligenceReport.at-alliance': 'ALLIED with {{nation}}.',
  'IntelligenceReport.at-ceasefire': 'At CEASEFIRE with {{nation}}.',
  'IntelligenceReport.at-contact': 'No treaty with {{nation}}.',
  'IntelligenceReport.age': 'Age: {{- age}}',
  'IntelligenceReport.reputation': 'Reputation: {{- reputation}}',
  // Opens talks with them, where the rules let you (Civ2's).
  'IntelligenceReport.talks': 'Send an emissary',
  // A war that has only just begun (Civilization III).
  'IntelligenceReport.too-soon':
    'They will not talk so soon after the war began. Try again in a few turns.',
  // Already escaped by `Generic.city-name`.
  'IntelligenceReport.capital': 'Capital: {{- city}}',
  'IntelligenceReport.empty': 'We have not met any other civilizations yet.',
  'IntelligenceReport.foreign-affairs': 'Foreign Affairs:',
  'IntelligenceReport.no-capital': 'Capital: none',
  'IntelligenceReport.no-embassy': 'No embassy established.',
  'IntelligenceReport.no-foreign-affairs':
    'No contact with other civilizations.',
  'IntelligenceReport.no-technologies': 'None.',
  'IntelligenceReport.subject': 'Subject: the {{nation}}',
  'IntelligenceReport.technologies': 'Technologies:',
  'IntelligenceReport.the': 'the {{nation}}',
  'IntelligenceReport.title': 'Intelligence Report',
  'IntelligenceReport.trait.Aggressive': 'Aggressive',
  'IntelligenceReport.trait.Civilized': 'Civilized',
  'IntelligenceReport.trait.Expansionist': 'Expansionistic',
  'IntelligenceReport.trait.Friendly': 'Friendly',
  'IntelligenceReport.trait.Militaristic': 'Militaristic',
  'IntelligenceReport.trait.Perfectionist': 'Perfectionist',
  'IntelligenceReport.unknown': 'Unknown',
  'MilitaryReport.losses': 'Military Losses',
  'MilitaryReport.no-losses': 'We have lost no units.',
  'MilitaryReport.no-units': 'We have no units.',
  'MilitaryReport.status': 'Military Status',
  'MilitaryReport.title': 'Military Report',
  // Each of our units, in the new interface's report (#1074).
  'MilitaryReport.units': 'Units',
  'TopCitiesReport.empty': 'No cities have been founded yet.',
  'TopCitiesReport.title': 'Top Cities in the World',
  'WondersReport.empty': 'No Wonders of the World have been built yet.',
  'WondersReport.title': 'Wonders of the World',
  'TradeReport.anarchy':
    'No taxes are collected and no upkeep is paid during Anarchy.',
  'TradeReport.title': 'Trade report',
});
