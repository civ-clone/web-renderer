import i18next from 'i18next';
import yieldMark from '@civ-clone/ui-protocol/yieldMark';

// What Civilization III's buildings, Wonders and units do that no other game's here say, for the Civilopedia
//  (`Civilopedia.effect.<type>`, by the rules' descriptions). Every game loads these, so each needs a key no other uses.

i18next.addResources('en', 'default', {
  // A city's buildings.
  'Civilopedia.effect.size_limit_fresh_water':
    'The city can grow past size {{value, number}} (one with fresh water beside it can without)',
  'Civilopedia.effect.tile_yield_trade':
    '+{{value}} {{yield}} on each worked tile that already has {{yield}}',
  'Civilopedia.effect.clause.on_tile_yield': '',
  'Civilopedia.effect.defence_multiplier_town':
    'Defense of the units in the city ×{{value}}, up to size 6',
  'Civilopedia.effect.bombard_defence_land':
    'Defends against bombardment from land with a strength of {{value}}',
  'Civilopedia.effect.bombard_defence_land_town':
    'Defends against bombardment from land with a strength of {{value}}, up to size 6',
  'Civilopedia.effect.bombard_defence_sea':
    'Defends against bombardment by ships with a strength of {{value}}',
  'Civilopedia.effect.shoots_aircraft':
    'May shoot down enemy aircraft that attack here, with a strength of {{value}}',
  'Civilopedia.effect.upgrades_here':
    'Lets {{unit}} be upgraded here, for gold',
  'Civilopedia.effect.airlifts':
    'Flies Workers and land units that can attack to any other city of yours that has one, and is where paratroopers take off',
  'Civilopedia.effect.less_corruption': 'Cuts corruption and waste in its city',
  'Civilopedia.effect.second_centre':
    'Works as a second Palace: corruption and waste are lower in the cities near it, or, under Communism, in all your cities',
  'Civilopedia.effect.resists_propaganda':
    'Makes its people harder to win over with propaganda',
  'Civilopedia.effect.war_weariness_percent':
    'Calms {{percent}}% of its citizens when they’re weary of war',
  'Civilopedia.effect.war_weariness_one':
    'Calms {{count}} citizen who’s weary of war',
  'Civilopedia.effect.war_weariness_other':
    'Calms {{count}} citizens who are weary of war',
  'Civilopedia.effect.luxury_trade':
    'Each luxury after the second makes more citizens happy',
  'Civilopedia.effect.trade_link_sea':
    'Links its city by sea with others that have one, to trade resources',
  'Civilopedia.effect.trade_link_air':
    'Links its city by air with others that have one, to trade resources',
  'Civilopedia.effect.grows_by_two':
    'Its city grows by 2 citizens at a time, rather than 1',
  // Wealth, before and after Economics.
  'Civilopedia.effect.wealth': `Never finishes: makes 1 {{into}} a turn for every {{value}} ${yieldMark(
    'Production'
  )}shields, for as long as the city works on it`,
  'Civilopedia.effect.clause.from_wealth': 'once you have {{targets}}',
  'Civilopedia.effect.clause.until_wealth': 'until you have {{targets}}',
  // Wonders, great and small.
  'Civilopedia.effect.one_each': 'Every civilization can build one of its own',
  'Civilopedia.effect.tourism': `Brings its city ${yieldMark(
    'Gold'
  )}gold from visitors once it’s 1,000 years old, and more as it ages`,
  'Civilopedia.effect.safe_at_sea':
    'None of your ships is lost in Sea (one that can’t go into Ocean still may be there)',
  'Civilopedia.effect.double_barbarians':
    'Your units fight barbarians at twice their strength',
  'Civilopedia.effect.halves_upgrades':
    'Halves what upgrading a unit costs you',
  'Civilopedia.effect.pays_trade_upkeep':
    'Pays the upkeep of your buildings for trade, such as Marketplaces, Banks and Harbors',
  'Civilopedia.effect.makes_unit_one': 'Gives you {{unit}}, every turn',
  'Civilopedia.effect.makes_unit_other':
    'Gives you {{unit}}, every {{count}} turns',
  'Civilopedia.effect.treasury_percent':
    'Adds {{percent}}% of your treasury to it each turn, in {{yield}}, up to 50',
  'Civilopedia.effect.diplomatic_victory':
    'Lets leaders be voted for, which can win the game by diplomacy',
  'Civilopedia.effect.nuclear_weapons': 'Lets nuclear weapons be built',
  'Civilopedia.effect.spaceship': 'Lets you build spaceship parts',
  'Civilopedia.effect.spies': 'Lets you plant spies with your rivals',
  'Civilopedia.effect.more_leaders':
    'Great leaders come more often from the battles your Elite units win',
  'Civilopedia.effect.makes_armies': 'Lets its city build armies',
  'Civilopedia.effect.stronger_armies':
    'The units in your armies add more to each other’s strength',
  'Civilopedia.effect.larger_armies': 'Your armies hold 4 units, rather than 3',
  'Civilopedia.effect.heals_in_enemy_land':
    'Your units heal in enemy territory',
  'Civilopedia.effect.missile_defence':
    'Stops {{percent}}% of the nuclear missiles fired at you',
  // Who fires on an enemy that passes: one shot a turn, for a hit point, and never the last.
  'Civilopedia.effect.zone_shot_unit':
    'Has a zone of control: may fire on an enemy it could attack that moves from one tile beside it to another, for 1 hit point',
  'Civilopedia.effect.zone_shot_fortress':
    'Land units that can attack have a zone of control here: they may fire on an enemy land unit that moves from one tile beside it to another, for 1 hit point',
  'Civilopedia.effect.zone_shot_guns':
    'May fire on an enemy ship that moves from one tile beside the city to another, for 1 hit point',
  'Civilopedia.effect.square_defence_multiplier_fortified':
    'Defense ×{{value}} for {{unit}} here, outside a city, and more when fortified',
  // An advance's, and a terrain's.
  'Civilopedia.effect.allows_specialist':
    'Lets citizens of your cities work as a {{specialist}}',
  'Civilopedia.class.CivilEngineer': 'civil engineer',
  'Civilopedia.class.Policeman': 'policeman',
  'Civilopedia.effect.converts_to_clearing': 'Cleared, it becomes {{terrain}}',
  'Civilopedia.class.Culture': 'Culture',
  // Units no city builds, which have no entry of their own.
  'Civilopedia.class.AncientCavalry': 'Ancient Cavalry',
  'Civilopedia.class.Crusader': 'a Crusader',
  // Units.
  'Civilopedia.effect.bombards':
    'Bombards with a strength of {{value}} (range: {{range}}, shots: {{rate}})',
  'Civilopedia.effect.bombards_in_defence':
    'Once a turn, fires first on whoever attacks another unit on its tile, with a strength of {{value}}',
  'Civilopedia.effect.unit.shoots_aircraft':
    'May shoot down aircraft that attack its tile, with a strength of {{value}}',
  'Civilopedia.effect.flies_missions':
    'Flies missions up to {{value}} tiles from its base',
  'Civilopedia.effect.drops':
    'Can drop up to {{value}} tiles from a city with an Airport',
  'Civilopedia.effect.lifts':
    'Takes units on foot up to {{value}} tiles from its base',
  'Civilopedia.effect.nuclear_strike':
    'Devastates a target up to {{value}} tiles away, and is used up',
  'Civilopedia.effect.nuclear_strike_world':
    'Devastates a target anywhere in the world, and is used up',
  'Civilopedia.effect.submerged':
    'Hidden at sea from other players, unless they run into it or have it in sight of a unit that finds submarines',
  'Civilopedia.effect.used_up': 'Is used up when it strikes',
  'Civilopedia.effect.extra_hit_points_one': '{{count}} more hit point',
  'Civilopedia.effect.extra_hit_points_other': '{{count}} more hit points',
  'Civilopedia.effect.takes_citizens_one':
    'Takes {{count}} citizen from the city that builds it',
  'Civilopedia.effect.takes_citizens_other':
    'Takes {{count}} citizens from the city that builds it',
  'Civilopedia.effect.unit_ability_blitz': 'Can attack more than once a turn',
  'Civilopedia.effect.unit_ability_allTerrainAsRoad':
    'Crosses any terrain as if by road',
  'Civilopedia.effect.unit_ability_amphibious': 'Can attack from aboard a ship',
  'Civilopedia.effect.unit_ability_wheeled':
    'Can’t enter Mountains, Jungle, Marsh or Volcanoes, but for by road or to a city',
  'Civilopedia.effect.unit_ability_radar': 'Sees 2 tiles away',
  'Civilopedia.effect.unit_ability_hiddenNationality':
    'Hides whose it is, so can attack units without a declaration of war',
  'Civilopedia.effect.unit_ability_enslaves':
    'Sometimes makes Workers of a land unit it beats, or a Privateer of a ship',
  'Civilopedia.effect.unit_ability_stealthAttack':
    'Can choose which unit in a stack to attack: a submarine, any ship, and an aircraft, most units',
  'Civilopedia.effect.unit_ability_lethalToLand':
    'Its bombardment can destroy land units',
  'Civilopedia.effect.unit_ability_lethalToSea':
    'Its bombardment can destroy ships',
  'Civilopedia.effect.unit_ability_sinksInSea':
    'May sink if it ends its turn in Sea',
  'Civilopedia.effect.unit_ability_sinksInOcean':
    'May sink if it ends its turn in Ocean',
  'Civilopedia.effect.unit_ability_draftable':
    'Can be drafted from a city’s people',
  'Civilopedia.effect.unit_ability_detectsInvisible': 'Finds submarines',
});

i18next.addResources('en-GB', 'default', {
  'Civilopedia.effect.defence_multiplier_town':
    'Defence of the units in the city ×{{value}}, up to size 6',
  'Civilopedia.effect.square_defence_multiplier_fortified':
    'Defence ×{{value}} for {{unit}} here, outside a city, and more when fortified',
  'Civilopedia.effect.one_each': 'Every civilisation can build one of its own',
  'Civilopedia.effect.pays_trade_upkeep':
    'Pays the upkeep of your buildings for trade, such as Marketplaces, Banks and Harbours',
});
