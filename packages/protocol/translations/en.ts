// The protocol package's own text (#825).
import i18next from 'i18next';
import yieldMark from '../yieldMark';

i18next.addResources('en', 'default', {
  'Generic.height': 'Height',
  // `cityName` looks the name up on the founder's list (`i18nFormatters`).
  'Generic.city-name': '{{- name, cityName}}',
  'Generic.civilization-name.name':
    '$t({{- civilization}}.name, { "defaultValue": "{{player.civilization._}}", "ns": "civilization" })',
  'Generic.civilization-name.nation':
    '$t({{- civilization}}.nation, { "defaultValue": "{{- civilization}}", "ns": "civilization" })',
  'Generic.civilization-name.plural':
    '$t({{- civilization}}.plural, { "defaultValue": "{{player.civilization._}}", "ns": "civilization" })',
  // For a nation that opens a sentence: `.nation` carries its own article ("the Aztec Empire"), lower case for
  //  anywhere else in a sentence (#359).
  'Generic.civilization-name.nation-start':
    '$t(Generic.civilization-name.nation, capitalise)',
  'Generic.leader-name':
    '$t(Leader.{{- leader}}.name, { "defaultValue": "{{player.civilization.leader._}}", "ns": "civilization" })',
  'Generic.view-city': 'View {{- city, cityName}}',
  'Generic.unknown-civilization': 'an unknown civilization',
  'Generic.unknown-civilization-start':
    '$t(Generic.unknown-civilization, capitalise)',
  'Generic.width': 'Width',
  'Game.progress.passed-on':
    'The game has gone to somebody who is away, as a file. It goes on when the host has it back.',
  'Game.progress.waiting':
    'The game is waiting for a player whose connection has gone. It goes on when they are back.',
  'Game.progress.player':
    'The $t({{civilization}}.plural, { "defaultValue": "{{civilization}}", "ns": "civilization" }) are moving…',
  'Game.progress.turn': 'Turn {{turn, number}}',
  'Game.progress.unmet-player': 'An unknown civilization is moving…',
  'Notification.title': 'Notification',
  // What an offer between people is of, in a sentence (#1835).
  'Offers.kind.PeaceTerm': 'peace',
  'SavedGame.autosave-failed': 'This turn could not be autosaved: {{- error}}',
  'Diplomat.establish-embassy': 'Establish Embassy',
  'Diplomat.investigate-city': 'Investigate City',
  'Diplomat.steal-technology': 'Steal Technology',
  'Diplomat.industrial-sabotage': 'Industrial Sabotage',
  'Diplomat.incite-revolt': 'Incite a Revolt',
  'Diplomat.meet-with-leader': 'Meet with Leader',
  // A Spy's, under Civ2's rules (M2d part 2).
  'Diplomat.poison-water': 'Poison the Water Supply',
  'Diplomat.plant-nuclear-device': 'Plant a Nuclear Device',
  'TradeRoute.goods.Food': 'Food',
  'TradeRoute.goods.Silk': 'Silk',
  'TradeRoute.goods.Silver': 'Silver',
  'TradeRoute.goods.Wine': 'Wine',
  'TradeRoute.goods.Copper': 'Copper',
  'TradeRoute.goods.Gems': 'Gems',
  'TradeRoute.goods.Dye': 'Dye',
  'TradeRoute.goods.Salt': 'Salt',
  'TradeRoute.goods.Spice': 'Spice',
});

i18next.addResources('en', 'notification', {
  Title: '$t(Notification.title, { "ns": "default" })',
  'City.building-complete.unit.body':
    '{{- cityBuild.city, cityName}} has completed work on $t({{build._}}.name, { "defaultValue": "{{build._}}", "ns": "unit" })!',
  'City.building-complete.unit.title': 'Building complete!',
  // A unit that isn't a military one, finished and started again (#1826).
  'City.building-complete.unit-again.body':
    '{{- cityBuild.city, cityName}} has completed work on $t({{build._}}.name, { "defaultValue": "{{build._}}", "ns": "unit" }), and carries on building another.',
  'City.building-complete.unit-again.title': 'Building complete!',
  'City.building-complete.city-improvement.body':
    '{{- cityBuild.city, cityName}} has completed work on $t(Improvement.{{build._}}.name, { "defaultValue": "{{build._}}", "ns": "city" })!',
  'City.building-complete.city-improvement.title': 'Building complete!',
  'City.building-complete.wonder.body':
    '{{- cityBuild.city, cityName}} has completed work on $t({{build._}}.name, { "defaultValue": "{{build._}}", "ns": "wonder" })!',
  'City.building-complete.wonder.title': 'Building complete!',
  'City.building-complete.spaceship-part.body':
    '{{- cityBuild.city, cityName}} has completed work on $t({{build._}}.name, { "defaultValue": "{{build._}}", "ns": "spaceship" })!',
  'City.building-complete.spaceship-part.title': 'Building complete!',
  // An item the city's queue dropped, as it could no longer build it (#774), by kind, as completions are.
  'City.queue-dropped.unit.body':
    '{{- city, cityName}} can no longer build $t({{item._}}.name, { "defaultValue": "{{item._}}", "ns": "unit" }), so it was dropped from the queue$t(City.queue-dropped.more, { "count": {{more}} }).',
  'City.queue-dropped.city-improvement.body':
    '{{- city, cityName}} can no longer build $t(Improvement.{{item._}}.name, { "defaultValue": "{{item._}}", "ns": "city" }), so it was dropped from the queue$t(City.queue-dropped.more, { "count": {{more}} }).',
  'City.queue-dropped.wonder.body':
    '{{- city, cityName}} can no longer build $t({{item._}}.name, { "defaultValue": "{{item._}}", "ns": "wonder" }), so it was dropped from the queue$t(City.queue-dropped.more, { "count": {{more}} }).',
  'City.queue-dropped.spaceship-part.body':
    '{{- city, cityName}} can no longer build $t({{item._}}.name, { "defaultValue": "{{item._}}", "ns": "spaceship" }), so it was dropped from the queue$t(City.queue-dropped.more, { "count": {{more}} }).',
  'City.queue-dropped.other.body':
    '{{- city, cityName}} can no longer build part of its queue, so it was dropped$t(City.queue-dropped.more, { "count": {{more}} }).',
  'City.queue-dropped.more_zero': '',
  'City.queue-dropped.more_one': ', with {{count, number}} more',
  'City.queue-dropped.more_other': ', with {{count, number}} more',
  'City.queue-dropped.unit.title': 'Dropped from the queue',
  'City.queue-dropped.city-improvement.title': 'Dropped from the queue',
  'City.queue-dropped.wonder.title': 'Dropped from the queue',
  'City.queue-dropped.spaceship-part.title': 'Dropped from the queue',
  'City.queue-dropped.other.title': 'Dropped from the queue',
  // An item the player chose that the city didn't take (#2025), by why and by kind, as completions are: it builds one of
  //  it and has it under way or queued, or it can't build it now.
  'City.build-refused.queued.unit.body': `{{- city, cityName}} is already building $t({{item._}}.name, { "defaultValue": "{{item._}}", "ns": "unit" }) or has it queued, so nothing was added.`,
  'City.build-refused.queued.unit.title': 'Already queued',
  'City.build-refused.queued.city-improvement.body': `{{- city, cityName}} is already building $t(Improvement.{{item._}}.name, { "defaultValue": "{{item._}}", "ns": "city" }) or has it queued, so nothing was added.`,
  'City.build-refused.queued.city-improvement.title': 'Already queued',
  'City.build-refused.queued.wonder.body': `{{- city, cityName}} is already building $t({{item._}}.name, { "defaultValue": "{{item._}}", "ns": "wonder" }) or has it queued, so nothing was added.`,
  'City.build-refused.queued.wonder.title': 'Already queued',
  'City.build-refused.queued.spaceship-part.body': `{{- city, cityName}} is already building $t({{item._}}.name, { "defaultValue": "{{item._}}", "ns": "spaceship" }) or has it queued, so nothing was added.`,
  'City.build-refused.queued.spaceship-part.title': 'Already queued',
  'City.build-refused.queued.other.body': `{{- city, cityName}} is already building that or has it queued, so nothing was added.`,
  'City.build-refused.queued.other.title': 'Already queued',
  'City.build-refused.unavailable.unit.body': `{{- city, cityName}} can't build $t({{item._}}.name, { "defaultValue": "{{item._}}", "ns": "unit" }) now, so nothing was changed.`,
  'City.build-refused.unavailable.unit.title': 'Not available',
  'City.build-refused.unavailable.city-improvement.body': `{{- city, cityName}} can't build $t(Improvement.{{item._}}.name, { "defaultValue": "{{item._}}", "ns": "city" }) now, so nothing was changed.`,
  'City.build-refused.unavailable.city-improvement.title': 'Not available',
  'City.build-refused.unavailable.wonder.body': `{{- city, cityName}} can't build $t({{item._}}.name, { "defaultValue": "{{item._}}", "ns": "wonder" }) now, so nothing was changed.`,
  'City.build-refused.unavailable.wonder.title': 'Not available',
  'City.build-refused.unavailable.spaceship-part.body': `{{- city, cityName}} can't build $t({{item._}}.name, { "defaultValue": "{{item._}}", "ns": "spaceship" }) now, so nothing was changed.`,
  'City.build-refused.unavailable.spaceship-part.title': 'Not available',
  'City.build-refused.unavailable.other.body': `{{- city, cityName}} can't build that now, so nothing was changed.`,
  'City.build-refused.unavailable.other.title': 'Not available',
  // A build paid for and waiting, as rules hold it (#970), by kind: `reason` is what it waits for, in the city screen's
  //  words for a build waiting now, worded by the page from the ids of the rules (`heldNoticeData`).
  'City.building-held.unit.body':
    'Production of $t({{item._}}.name, { "defaultValue": "{{item._}}", "ns": "unit" }) in {{- city, cityName}} is paid for. {{- reason}}.',
  'City.building-held.unit.title': 'Production waiting',
  'City.building-held.city-improvement.body':
    'Production of $t(Improvement.{{item._}}.name, { "defaultValue": "{{item._}}", "ns": "city" }) in {{- city, cityName}} is paid for. {{- reason}}.',
  'City.building-held.city-improvement.title': 'Production waiting',
  'City.building-held.wonder.body':
    'Production of $t({{item._}}.name, { "defaultValue": "{{item._}}", "ns": "wonder" }) in {{- city, cityName}} is paid for. {{- reason}}.',
  'City.building-held.wonder.title': 'Production waiting',
  'City.building-held.spaceship-part.body':
    'Production of $t({{item._}}.name, { "defaultValue": "{{item._}}", "ns": "spaceship" }) in {{- city, cityName}} is paid for. {{- reason}}.',
  'City.building-held.spaceship-part.title': 'Production waiting',
  'City.building-held.other.body':
    'Production in {{- city, cityName}} is paid for. {{- reason}}.',
  'City.building-held.other.title': 'Production waiting',
  // A unit gone obsolete while a city was building it, and the one it builds instead with the same shields (#2422).
  'City.building-replaced.body':
    '{{- city, cityName}} is building $t({{replacement._}}.name, { "defaultValue": "{{replacement._}}", "ns": "unit" }) now that $t({{item._}}.name, { "defaultValue": "{{item._}}", "ns": "unit" }) is obsolete.',
  'City.building-replaced.title': 'Production changed',
  'City.building-complete.other.body':
    '{{- cityBuild.city, cityName}} has completed work on $t(Improvement.{{build._}}.name, { "defaultValue": "{{build._}}", "ns": "city" })!',
  'City.building-complete.other.title': 'Building complete!',
  'City.captured-by-us.body':
    'We have captured {{- city, cityName}} from $t({{originalPlayer.civilization._}}.nation, { "defaultValue": "{{originalPlayer.civilization._}}", "ns": "civilization" })',
  'City.captured-by-us.title': 'City captured!',
  'City.captured-from-us.body':
    'Our city {{- city, cityName}} has been captured by $t(Generic.civilization-name.nation, { "civilization": "{{capturingPlayer.civilization._}}", "ns": "default" })!',
  'City.captured-from-us.title': 'City captured!',
  'City.given-by-us.body':
    'Our city {{- city, cityName}} now belongs to $t({{player.civilization._}}.nation, { "defaultValue": "{{player.civilization._}}", "ns": "civilization" }).',
  'City.given-by-us.title': 'City handed over',
  'City.given-to-us.body':
    '{{- city, cityName}} is ours, given by $t({{previousPlayer.civilization._}}.nation, { "defaultValue": "{{previousPlayer.civilization._}}", "ns": "civilization" }).',
  'City.given-to-us.title': 'A new city',
  'City.abandoned.body':
    '{{- city, cityName}} has been abandoned as its {{- settlers}} set out.',
  'City.abandoned.title': 'City abandoned!',
  'City.destroyed.body': `{{- city, cityName}} has been destroyed!`,
  'City.destroyed.title': 'City destroyed!',
  'City.destroyed-by.body':
    'Our city {{- city, cityName}} has been destroyed by $t(Generic.civilization-name.nation, { "civilization": "{{player.civilization._}}", "ns": "default" })!',
  'City.destroyed-by.title': 'City destroyed!',
  'City.civil-disorder.body': `Civil disorder in {{- city, cityName}}. Mayor flees in panic!`,
  'City.civil-disorder.title': 'Civil disorder',
  // M2c's (#1007): a celebrating city that grows (Civ2's rapture growth), a captured city's plunder and Partisans, a
  //  Nuclear Plant's meltdown.
  'City.celebration-growth.body': `{{- city, cityName}} celebrates, and grows!`,
  'City.celebration-growth.title': 'City grows',
  'City.plundered.body': `{{amount, number}} ${yieldMark(
    'Gold'
  )}gold was plundered from our treasury when {{- city, cityName}} was captured.`,
  'City.plundered.title': 'Treasury plundered',
  'City.plundered-by-us.body': `We plundered {{amount, number}} ${yieldMark(
    'Gold'
  )}gold when we captured {{- city, cityName}}.`,
  'City.plundered-by-us.title': 'Gold plundered',
  // A city incited to revolt, which isn't captured (#1612).
  'City.plundered-in-revolt.body': `{{amount, number}} ${yieldMark(
    'Gold'
  )}gold was taken from our treasury when {{- city, cityName}} revolted.`,
  'City.plundered-in-revolt.title': 'Treasury plundered',
  'City.plundered-by-us-in-revolt.body': `We took {{amount, number}} ${yieldMark(
    'Gold'
  )}gold from their treasury when {{- city, cityName}} revolted.`,
  'City.plundered-by-us-in-revolt.title': 'Gold plundered',
  'City.partisans.body': `Partisans rise up around {{- city, cityName}} to resist its capture!`,
  'City.partisans.title': 'Partisans',
  'City.partisans-against-us.body': `Partisans rise up around {{- city, cityName}} to resist our capture of it!`,
  'City.partisans-against-us.title': 'Partisans',
  'City.nuclear-meltdown.body': `The Nuclear Plant in {{- city, cityName}} has melted down in the civil disorder! The land around it is contaminated.`,
  'City.nuclear-meltdown.title': 'Nuclear meltdown!',
  // Civ1's city disasters (#150): in a city of ours, and the headline of one in a city we've seen.
  'City.disaster.Earthquake.body': `An earthquake has struck {{- city, cityName}}, destroying the $t(Improvement.{{cityImprovement._}}.name, { "defaultValue": "{{cityImprovement._}}", "ns": "city" })!`,
  'City.disaster.Earthquake.title': 'Earthquake!',
  'City.disaster.Plague.body': `Plague has broken out in {{- city, cityName}}, and its population falls by {{lost, number}}. An Aqueduct would keep it out.`,
  'City.disaster.Plague.title': 'Plague!',
  'City.disaster.Flood.body': `The river has flooded {{- city, cityName}}, and its population falls by {{lost, number}}. City Walls would hold the water back.`,
  'City.disaster.Flood.title': 'Flood!',
  'City.disaster.Volcano.body': `A volcano has erupted near {{- city, cityName}}, and its population falls by {{lost, number}}. The citizens want a Temple to appease the gods.`,
  'City.disaster.Volcano.title': 'Volcano erupts!',
  'City.disaster.Famine.body': `Famine in {{- city, cityName}}! The ${yieldMark(
    'Food'
  )}food store is gone, and its population falls by {{lost, number}}. The citizens demand a Granary.`,
  'City.disaster.Famine.title': 'Famine!',
  'City.disaster.Fire.body': `Fire has swept through {{- city, cityName}}, destroying the $t(Improvement.{{cityImprovement._}}.name, { "defaultValue": "{{cityImprovement._}}", "ns": "city" })! An Aqueduct would have put it out.`,
  'City.disaster.Fire.title': 'Fire!',
  'City.disaster.Pirates.body': `Pirates have raided {{- city, cityName}}, carrying off its ${yieldMark(
    'Food'
  )}food and its ${yieldMark(
    'Production'
  )}production. Barracks would keep them away.`,
  'City.disaster.Pirates.title': 'Pirates!',
  'City.disaster.Discontent.riot.body': `Rioting in {{- city, cityName}}! The ${yieldMark(
    'Food'
  )}food store and ${yieldMark(
    'Production'
  )}production are lost. The citizens demand a $t(Improvement.{{demand._}}.name, { "defaultValue": "{{demand._}}", "ns": "city" }).`,
  'City.disaster.Discontent.riot.title': 'Riots!',
  'City.disaster.Discontent.riot.taxes.body': `Rioting in {{- city, cityName}}! The ${yieldMark(
    'Food'
  )}food store and ${yieldMark(
    'Production'
  )}production are lost. The citizens demand lower taxes.`,
  'City.disaster.Discontent.riot.taxes.title': 'Riots!',
  'City.disaster.Discontent.corruption.body': `Corruption in {{- city, cityName}}! The ${yieldMark(
    'Food'
  )}food store and ${yieldMark(
    'Production'
  )}production are lost. The citizens demand a $t(Improvement.{{demand._}}.name, { "defaultValue": "{{demand._}}", "ns": "city" }).`,
  'City.disaster.Discontent.corruption.title': 'Corruption!',
  'City.disaster.Discontent.corruption.taxes.body': `Corruption in {{- city, cityName}}! The ${yieldMark(
    'Food'
  )}food store and ${yieldMark(
    'Production'
  )}production are lost. The citizens demand lower taxes.`,
  'City.disaster.Discontent.corruption.taxes.title': 'Corruption!',
  'City.disaster.Discontent.scandal.body': `Scandal in {{- city, cityName}}! The ${yieldMark(
    'Food'
  )}food store and ${yieldMark(
    'Production'
  )}production are lost. The citizens demand a $t(Improvement.{{demand._}}.name, { "defaultValue": "{{demand._}}", "ns": "city" }).`,
  'City.disaster.Discontent.scandal.title': 'Scandal!',
  'City.disaster.Discontent.scandal.taxes.body': `Scandal in {{- city, cityName}}! The ${yieldMark(
    'Food'
  )}food store and ${yieldMark(
    'Production'
  )}production are lost. The citizens demand lower taxes.`,
  'City.disaster.Discontent.scandal.taxes.title': 'Scandal!',
  'City.disaster.Defection.body': `Residents of {{- city, cityName}} admire the prosperity of {{- admired, cityName}}.`,
  'City.disaster.Defection.title': 'Unrest!',
  'City.disaster.Defection.unseen.body': `Residents of {{- city, cityName}} admire the prosperity of a city we have never seen.`,
  'City.disaster.Defection.unseen.title': 'Unrest!',
  'City.disaster.seen.Earthquake.body': `Earthquake in {{- city, cityName}}!`,
  'City.disaster.seen.Earthquake.title': 'Earthquake',
  'City.disaster.seen.Plague.body': `Plague in {{- city, cityName}}!`,
  'City.disaster.seen.Plague.title': 'Plague',
  'City.disaster.seen.Flood.body': `Flood in {{- city, cityName}}!`,
  'City.disaster.seen.Flood.title': 'Flood',
  'City.disaster.seen.Volcano.body': `Volcano erupts near {{- city, cityName}}!`,
  'City.disaster.seen.Volcano.title': 'Volcano',
  'City.disaster.seen.Famine.body': `Famine in {{- city, cityName}}!`,
  'City.disaster.seen.Famine.title': 'Famine',
  'City.disaster.seen.Fire.body': `Fire in {{- city, cityName}}!`,
  'City.disaster.seen.Fire.title': 'Fire',
  'City.disaster.seen.Pirates.body': `Pirates raid {{- city, cityName}}!`,
  'City.disaster.seen.Pirates.title': 'Pirates',
  'City.disaster.seen.Defection.body': `Residents of {{- city, cityName}} admire the prosperity of {{- admired, cityName}}.`,
  'City.disaster.seen.Defection.title': 'Unrest',
  'City.disaster.seen.Defection.unseen.body': `Residents of {{- city, cityName}} admire the prosperity of a city we have never seen.`,
  'City.disaster.seen.Defection.unseen.title': 'Unrest',
  'City.disaster.seen.riot.body': `Rioting in {{- city, cityName}}!`,
  'City.disaster.seen.riot.title': 'Riots',
  'City.disaster.seen.corruption.body': `Corruption in {{- city, cityName}}!`,
  'City.disaster.seen.corruption.title': 'Corruption',
  'City.disaster.seen.scandal.body': `Scandal in {{- city, cityName}}!`,
  'City.disaster.seen.scandal.title': 'Scandal',
  'City.leader-celebration.body': `Leader celebration in {{- city, cityName}}!`,
  'City.leader-celebration.title': 'Leader celebration',
  'City.leader-celebration-ended.body': `Leader celebration canceled in {{- city, cityName}}!`,
  'City.leader-celebration-ended.title': 'Leader celebration',
  'City.order-restored.body': `Order restored in {{- city, cityName}}.`,
  'City.order-restored.title': 'Order restored!',
  'City.polluted.body': `Pollution near {{- city, cityName}}.`,
  'City.polluted.title': 'Pollution!',
  'City.sdi-protected.body': `SDI protects {{- city, cityName}}.`,
  'City.sdi-protected.title': 'SDI Defense',
  'City.unit-unsupported.body': `{{- city, cityName}} cannot support {{unit, unitName}}.`,
  'City.unit-unsupported.title': 'Unit not supported!',
  'City.improvement-unsupported.body': `{{- city, cityName}} cannot support $t(Improvement.{{cityImprovement._}}.name, { "defaultValue": "{{cityImprovement._}}", "ns": "city" }).`,
  'City.improvement-unsupported.title': 'Improvement not supported!',
  // A city that lost a citizen as its defender lost (M2b).
  'City.shrink-defender-lost.body': `{{- city, cityName}} lost population when its defender was defeated.`,
  'City.shrink-defender-lost.title': 'Population lost',
  'City.food-storage-exhausted.body': `${yieldMark(
    'Food'
  )}Food storage exhausted in {{- city, cityName}}! Famine feared.`,
  'City.food-storage-exhausted.title': 'Food storage exhausted!',
  'City.food-storage-exhausted.unit-lost.body': `${yieldMark(
    'Food'
  )}Food storage exhausted in {{- city, cityName}}! {{unit, unitName}} lost.`,
  'City.food-storage-exhausted.unit-lost.title': 'Food storage exhausted!',
  'CityImprovement.obsolete.body':
    'Development of $t({{advance._}}.name, { "defaultValue": "{{advance._}}", "ns": "science" }) makes existing $t(Improvement.{{improvement}}.name, { "defaultValue": "{{improvement}}", "ns": "city" }) obsolete.',
  'CityImprovement.obsolete.title': 'Improvement obsolete',
  'GoodyHut.action-performed.Advance.body':
    'You have discovered scrolls of ancient wisdom...',
  'GoodyHut.action-performed.Advance.title': 'Exploration',
  'GoodyHut.action-performed.Barbarians.body':
    'You have unleashed a horde of barbarians!',
  'GoodyHut.action-performed.Barbarians.title': 'Exploration',
  'GoodyHut.action-performed.City.body':
    'You have discovered an advanced tribe...',
  'GoodyHut.action-performed.City.title': 'Exploration',
  // `amount` is the hut's gold: always 50 in Civilization, 25, 50 or 100, and later twice that, in Civilization II.
  'GoodyHut.action-performed.Gold.body': `You have discovered valuable treasure worth {{amount, number}} ${yieldMark(
    'Gold'
  )}Gold.`,
  'GoodyHut.action-performed.Gold.title': 'Exploration',
  // Civilization II's: a tribe that can't found a city joins you as a unit.
  'GoodyHut.action-performed.Nomads.body':
    'Nomads from the hut have joined your civilization.',
  'GoodyHut.action-performed.Nomads.title': 'Exploration',
  'GoodyHut.action-performed.Unit.body':
    'You have discovered a friendly tribe of skilled mercenaries...',
  'GoodyHut.action-performed.Unit.title': 'Exploration',
  // Talks the player asked for from the Foreign Advisor that the rules no longer allow (M2d).
  'Talks.refused.body':
    'Our emissary cannot reach $t(Generic.civilization-name.nation, { "civilization": "{{player.civilization._}}", "ns": "default" }) now.',
  'Talks.refused.title': 'No talks',
  // A war that has only just begun (Civilization III).
  'Talks.too-soon.body':
    '$t(Generic.civilization-name.nation, { "civilization": "{{player.civilization._}}", "ns": "default" }) will not talk so soon after the war began. Try again in a few turns.',
  'Talks.too-soon.title': 'No talks',
  // A named part of the map found (#2124): the words are the page's, from the landmark's name.
  'Landmark.found.body': '{{text}}',
  'Landmark.found.title': '{{title}}',
  // An objective done, one failed and one now to do (#2124): the words are the objective's own, from its plugin.
  'Objective.active.body': '{{text}}',
  'Objective.active.title': 'New objective: {{title}}',
  'Objective.completed.body': '{{text}}',
  'Objective.completed.title': 'Objective completed: {{title}}',
  'Objective.failed.body': '{{text}}',
  'Objective.failed.title': 'Objective failed: {{title}}',
  // What became of an offer to another person (#1835), and of one to us.
  'Offers.accepted.body':
    '$t(Generic.civilization-name.nation-start, { "civilization": "{{player.civilization._}}", "ns": "default" }) accepted our offer of {{offered}}.',
  'Offers.accepted.title': 'Offer accepted',
  'Offers.bound.body':
    'The Senate has accepted the offer of {{offered}} from $t(Generic.civilization-name.nation, { "civilization": "{{player.civilization._}}", "ns": "default" }).',
  'Offers.bound.title': 'Senate accepts',
  'Offers.bound-lapsed.body':
    'The Senate would have accepted the offer of {{offered}} from $t(Generic.civilization-name.nation, { "civilization": "{{player.civilization._}}", "ns": "default" }), but it can no longer be made.',
  'Offers.bound-lapsed.title': 'Offer lapsed',
  'Offers.declined.body':
    '$t(Generic.civilization-name.nation-start, { "civilization": "{{player.civilization._}}", "ns": "default" }) declined our offer of {{offered}}.',
  'Offers.declined.title': 'Offer declined',
  'Offers.lapsed.body':
    'Our offer of {{offered}} to $t(Generic.civilization-name.nation, { "civilization": "{{player.civilization._}}", "ns": "default" }) has lapsed.',
  'Offers.lapsed.title': 'Offer lapsed',
  'Offers.refused.body':
    'That cannot be offered to $t(Generic.civilization-name.nation, { "civilization": "{{player.civilization._}}", "ns": "default" }) now.',
  'Offers.refused.title': 'No offer',
  'Offers.too-late.body':
    'The offer from $t(Generic.civilization-name.nation, { "civilization": "{{player.civilization._}}", "ns": "default" }) can no longer be accepted.',
  'Offers.too-late.title': 'Offer lapsed',
  'Player.declaration-broken.body':
    'We have broken our $t(Declaration.{{declaration._}}, { "defaultValue": "{{declaration._}}", "ns": "diplomacy" }) with $t(Generic.civilization-name.nation, { "civilization": "{{enemy.civilization._}}", "ns": "default" }).',
  'Player.declaration-broken.title': 'Treaty broken',
  'Player.declaration-expired.body':
    'Our $t(Declaration.{{declaration._}}, { "defaultValue": "{{declaration._}}", "ns": "diplomacy" }) with $t(Generic.civilization-name.nation, { "civilization": "{{enemy.civilization._}}", "ns": "default" }) has been canceled!',
  'Player.declaration-expired.title':
    'Sneak attack by $t(Generic.civilization-name.nation, { "civilization": "{{enemy.civilization._}}", "ns": "default" })!',
  // The first battle after a peace a computer player only pretended to keep (#2283), as Civ1 says it: `player` is the
  //  attacker.
  'Player.sneak-attacked.body':
    'Sneak attack by $t(Generic.civilization-name.name, { "civilization": "{{player.civilization._}}", "ns": "default" }) forces!',
  'Player.sneak-attacked.title': 'Sneak attack!',
  'Player.defeated.by.body':
    '$t(Generic.civilization-name.nation-start, { "civilization": "{{defeatedPlayer.civilization._}}", "ns": "default" }) has been defeated by $t(Generic.civilization-name.nation, { "civilization": "{{player.civilization._}}", "ns": "default" })!',
  'Player.defeated.by.title': 'Defeated!',
  'Player.defeated.unknown.body':
    '$t(Generic.civilization-name.nation-start, { "civilization": "{{defeatedPlayer.civilization._}}", "ns": "default" }) defeated!',
  'Player.defeated.unknown.title': 'Defeated!',
  'Player.defeated.unmet.body':
    'News reaches us that $t(Generic.unknown-civilization, { "ns": "default" }) has been defeated!',
  'Player.defeated.unmet.title': 'Defeated!',
  'Player.defeated.unmet-by.body':
    '$t(Generic.unknown-civilization-start, { "ns": "default" }) has been defeated by $t(Generic.civilization-name.nation, { "civilization": "{{player.civilization._}}", "ns": "default" })!',
  'Player.defeated.unmet-by.title': 'Defeated!',
  'Barbarians.landing.body':
    'Barbarian raiding party lands near {{- city, cityName}}! Citizens are alarmed.',
  'Barbarians.landing.title': 'Barbarians!',
  'Barbarians.ransom.body': `Barbarian leader captured! {{amount, number}} ${yieldMark(
    'Gold'
  )}Gold ransom paid.`,
  'Barbarians.ransom.title': 'Ransom',
  'Barbarians.uprising.body':
    'Travelers report: Barbarian uprising near {{- city, cityName}}!',
  'Barbarians.uprising.title': 'Barbarian uprising',
  'Barbarians.uprising.guerrilla.body':
    'Travelers report: Guerrilla uprising near {{- city, cityName}}!',
  'Barbarians.uprising.guerrilla.title': 'Guerrilla uprising',
  'Player.respawned.body':
    'Where $t(Generic.civilization-name.nation, { "civilization": "{{defeatedPlayer.civilization._}}", "ns": "default" }) once stood, a new civilization has arisen.',
  'Player.respawned.title': 'A new civilization',
  'Player.respawned.unmet.body':
    'Travelers tell of a new civilization arising in a distant land.',
  'Player.respawned.unmet.title': 'A new civilization',
  // Another civilization's government, told where we have an embassy with it (#1840).
  'Player.government-changed.body':
    '$t(Generic.civilization-name.name, { "civilization": "{{player.civilization._}}", "ns": "default" }) government changed to $t({{government._}}.name, { "defaultValue": "{{government._}}", "ns": "government" })!',
  'Player.government-changed.title': 'New government',
  'Player.government-collapsed.body': `Civil disorder in {{- city, cityName}} has brought down your Democracy! Your civilization falls into Anarchy.`,
  'Player.government-collapsed.title': 'Government falls!',
  'Player.government-collapsed.pyramids.body': `Civil disorder in {{- city, cityName}} has brought down your Democracy! Thanks to the Pyramids, you can choose a new government straight away.`,
  'Player.government-collapsed.pyramids.title': 'Government falls!',
  'Player.government-overthrown.body':
    'The $t(Generic.civilization-name.name, { "civilization": "{{player.civilization._}}", "ns": "default" }) government has been overthrown!',
  'Player.government-overthrown.title': 'Government overthrown!',
  'Player.research-complete.body':
    'You have discovered the secrets of $t({{advance._}}.name, { "defaultValue": "{{advance._}}", "ns": "science", "context": "numbered", "number": {{number}} })!',
  'Player.research-complete.title': 'Advance discovered!',
  'Player.age-reached.body':
    'We have entered $t(Age.{{age}}.name, { "defaultValue": "{{age}}", "ns": "science" })!',
  'Player.age-reached.title': 'A new age!',
  'Player.spaceship-landed.body': 'Our spaceship has landed on Alpha Centauri!',
  'Player.spaceship-landed.title': 'Spaceship landed',
  'Spaceship.part-built.body':
    'Component added to $t(Generic.civilization-name.nation, { "civilization": "{{player.civilization._}}", "ns": "default" }) spaceship.',
  'Spaceship.part-built.title': 'Spaceship built',
  'Spaceship.part-built.unmet.body':
    'Component added to the spaceship of $t(Generic.unknown-civilization, { "ns": "default" }).',
  'Spaceship.part-built.unmet.title': 'Spaceship built',
  'Spaceship.cancelled.body':
    '$t(Generic.civilization-name.name, { "civilization": "{{player.civilization._}}", "ns": "default" }) spaceship construction canceled.',
  'Spaceship.cancelled.title': 'Spaceship canceled',
  'Spaceship.returned.body':
    '$t(Generic.civilization-name.name, { "civilization": "{{player.civilization._}}", "ns": "default" }) spaceship returns to Earth.',
  'Spaceship.returned.title': 'Spaceship returns',
  'Game.retirement-warning.body':
    '$t(Generic.leader-name, { "leader": "{{player.civilization.leader._}}", "ns": "default" }) plans to retire in 20 years.',
  'Game.retirement-warning.title': 'Retirement',
  'Diplomat.advance-stolen.body': `$t({{thief.civilization._}}.plural, { "defaultValue": "{{thief.civilization._}}", "ns": "civilization" }) steal $t({{advance}}.name, { "defaultValue": "{{advance}}", "ns": "science" }).`,
  'Diplomat.advance-stolen.title': 'Technology stolen!',
  'Diplomat.no-technology-found.body': `No new technology found in {{- city, cityName}}.`,
  'Diplomat.no-technology-found.title': 'Nothing to steal',
  'Diplomat.incited.body': `$t({{originalPlayer.civilization._}}.plural, { "defaultValue": "{{originalPlayer.civilization._}}", "ns": "civilization" }) rebel! Civil War in {{- city, cityName}}. $t({{inciter.civilization._}}.name, { "defaultValue": "{{inciter.civilization._}}", "ns": "civilization" }) influence suspected.`,
  'Diplomat.incited.title': 'Civil war!',
  // To the barbarians (#1712).
  'Diplomat.incited.independence.body': `{{- city, cityName}} has declared independence!`,
  'Diplomat.incited.independence.title': 'Independence declared!',
  'Diplomat.sabotaged.improvement.body': `$t(Improvement.{{improvement}}.name, { "defaultValue": "{{improvement}}", "ns": "city" }) destroyed in {{- city, cityName}}.`,
  'Diplomat.sabotaged.improvement.title': 'Industrial sabotage!',
  'Diplomat.sabotaged.production.body': `${yieldMark(
    'Production'
  )}Production sabotaged in {{- city, cityName}}.`,
  'Diplomat.sabotaged.production.title': 'Industrial sabotage!',
  'Diplomat.sabotaged.production.unit.body': `$t({{build._}}.name, { "defaultValue": "{{build._}}", "ns": "unit" }) ${yieldMark(
    'Production'
  )}production sabotaged in {{- city, cityName}}.`,
  'Diplomat.sabotaged.production.unit.title': 'Industrial sabotage!',
  'Diplomat.sabotaged.production.city-improvement.body': `$t(Improvement.{{build._}}.name, { "defaultValue": "{{build._}}", "ns": "city" }) ${yieldMark(
    'Production'
  )}production sabotaged in {{- city, cityName}}.`,
  'Diplomat.sabotaged.production.city-improvement.title':
    'Industrial sabotage!',
  'Diplomat.sabotaged.production.wonder.body': `$t({{build._}}.name, { "defaultValue": "{{build._}}", "ns": "wonder" }) ${yieldMark(
    'Production'
  )}production sabotaged in {{- city, cityName}}.`,
  'Diplomat.sabotaged.production.wonder.title': 'Industrial sabotage!',
  'Diplomat.sabotaged.production.spaceship-part.body': `$t({{build._}}.name, { "defaultValue": "{{build._}}", "ns": "spaceship" }) ${yieldMark(
    'Production'
  )}production sabotaged in {{- city, cityName}}.`,
  'Diplomat.sabotaged.production.spaceship-part.title': 'Industrial sabotage!',
  'Diplomat.unit-bribed.body': `$t({{previousOwner.civilization._}}.name, { "defaultValue": "{{previousOwner.civilization._}}", "ns": "civilization" }) $t({{unit}}.name, { "defaultValue": "{{unit}}", "ns": "unit" }) unit bribed by $t({{briber.civilization._}}.plural, { "defaultValue": "{{briber.civilization._}}", "ns": "civilization" })!`,
  'Diplomat.unit-bribed.title': 'Unit bribed!',
  // A unit of ours lost defending against an attack (#2283), by whom only once met (#59).
  'Unit.defeated.body': `$t(Generic.civilization-name.name, { "civilization": "{{player.civilization._}}", "ns": "default" }) $t({{by._}}.name, { "defaultValue": "{{by._}}", "ns": "unit" }) defeated our {{unit, unitName}}.`,
  'Unit.defeated.title': 'Unit lost',
  // With the citizen the city lost with it (#2288).
  'Unit.defeated.shrunk.body': `$t(Generic.civilization-name.name, { "civilization": "{{player.civilization._}}", "ns": "default" }) $t({{by._}}.name, { "defaultValue": "{{by._}}", "ns": "unit" }) defeated our {{unit, unitName}}; {{- city, cityName}} lost population.`,
  'Unit.defeated.shrunk.title': 'Unit and population lost',
  'Unit.defeated.unmet.body': `Enemy $t({{by._}}.name, { "defaultValue": "{{by._}}", "ns": "unit" }) defeated our {{unit, unitName}}.`,
  'Unit.defeated.unmet.title': 'Unit lost',
  'Unit.defeated.unmet.shrunk.body': `Enemy $t({{by._}}.name, { "defaultValue": "{{by._}}", "ns": "unit" }) defeated our {{unit, unitName}}; {{- city, cityName}} lost population.`,
  'Unit.defeated.unmet.shrunk.title': 'Unit and population lost',
  // M2b's (#1007): an airlift shot down, by a player met or not (#59), a missile defense's stop told to the missile's
  //  player and to everyone else, and a unit promoted after a win.
  'Unit.airlift-shot-down.body': `Our {{unit, unitName}} was shot down by $t(Generic.civilization-name.nation, { "civilization": "{{player.civilization._}}", "ns": "default" }) while being airlifted.`,
  'Unit.airlift-shot-down.title': 'Airlift shot down!',
  'Unit.airlift-shot-down.unmet.body': `Our {{unit, unitName}} was shot down while being airlifted.`,
  'Unit.airlift-shot-down.unmet.title': 'Airlift shot down!',
  // An order to go somewhere the unit can't get to (#1235).
  'Unit.no-route.body': `Our {{unit, unitName}} can't find a way to that tile from here.`,
  'Unit.no-route.title': 'No route',
  'Unit.nuclear-stopped.body':
    'A nuclear attack by $t(Generic.civilization-name.nation, { "civilization": "{{player.civilization._}}", "ns": "default" }) was stopped by SDI Defense.',
  'Unit.nuclear-stopped.title': 'Nuclear attack stopped',
  'Unit.nuclear-stopped.ours.body': `Our {{unit, unitName}} was stopped by SDI Defense and lost.`,
  'Unit.nuclear-stopped.ours.title': 'Nuclear attack stopped',
  'Unit.promoted.body': `Our {{unit, unitName}} has been promoted to veteran.`,
  'Unit.promoted.title': 'Promoted to veteran',
  'Unit.lost-at-sea.body': `Our {{unit, unitName}} was lost at sea.`,
  'Unit.lost-at-sea.title': 'Unit lost at sea!',
  'Unit.trade-route-established.body': `$t(TradeRoute.goods.{{goods}}, { "defaultValue": "{{goods}}", "ns": "default" }) caravan from {{- home, cityName}} arrives in {{- city, cityName}}. The goods sold for {{bonus, number}} ${yieldMark(
    'Gold'
  )}coins.`,
  'Unit.trade-route-established.title': 'Trade route established',
  'Unit.nuclear-attack.body':
    'Nuclear weapons have been used by $t(Generic.civilization-name.nation, { "civilization": "{{player.civilization._}}", "ns": "default" })!',
  'Unit.nuclear-attack.title': 'Nuclear attack!',
  'Unit.out-of-fuel.body': `Our {{unit, unitName}} ran out of fuel and crashed.`,
  'Unit.out-of-fuel.title': 'Out of fuel!',
  // M2c's (#1007): units upgraded in place, one notice for each old type.
  'Unit.upgraded.body': `Our $t({{from._}}.name, { "defaultValue": "{{from._}}", "ns": "unit" }) units have been upgraded to $t({{to._}}.name, { "defaultValue": "{{to._}}", "ns": "unit" }).`,
  'Unit.upgraded.title': 'Units upgraded',
  'Unit.upgraded.wonder.body': `$t({{wonder._}}.name, { "defaultValue": "{{wonder._}}", "ns": "wonder" }) has upgraded our $t({{from._}}.name, { "defaultValue": "{{from._}}", "ns": "unit" }) units to $t({{to._}}.name, { "defaultValue": "{{to._}}", "ns": "unit" }).`,
  'Unit.upgraded.wonder.title': 'Units upgraded',
  // Units lost or taken out of battle, by rules that have it happen.
  'Units.captured.title': 'Captured',
  'Units.captured.body':
    'With nobody to defend them, we have captured the enemy’s {{unit, unitName}}.',
  'Units.captured.many.title': 'Captured',
  'Units.captured.many.body':
    'With nobody to defend them, we have captured {{count, number}} enemy units.',
  'Units.captured.theirs.title': 'Captured',
  'Units.captured.theirs.body': `An enemy $t({{by._}}.name, { "defaultValue": "{{by._}}", "ns": "unit" }) has captured our {{unit, unitName}}, who had nobody to defend them.`,
  'Units.captured.theirs.many.title': 'Captured',
  'Units.captured.theirs.many.body': `With nobody to defend them, {{count, number}} of our units have been captured by an enemy $t({{by._}}.name, { "defaultValue": "{{by._}}", "ns": "unit" }).`,
  'Units.overrun.title': 'Destroyed',
  'Units.overrun.body':
    'With nobody to defend it, we have destroyed the enemy’s {{unit, unitName}}.',
  'Units.overrun.many.title': 'Destroyed',
  'Units.overrun.many.body':
    'With nobody to defend them, we have destroyed {{count, number}} enemy units.',
  'Units.overrun.theirs.title': 'Destroyed',
  'Units.overrun.theirs.body': `An enemy $t({{by._}}.name, { "defaultValue": "{{by._}}", "ns": "unit" }) has destroyed our {{unit, unitName}}, which had nobody to defend it.`,
  'Units.overrun.theirs.many.title': 'Destroyed',
  'Units.overrun.theirs.many.body': `With nobody to defend them, {{count, number}} of our units have been destroyed by an enemy $t({{by._}}.name, { "defaultValue": "{{by._}}", "ns": "unit" }).`,
  'Units.unpaid.title': 'Unit disbanded',
  'Units.unpaid.body':
    'We could not pay for all of our units, and have lost one: {{gone, unitName}}.',
  'Units.withdrawn.title': 'Our units have left',
  'Units.withdrawn.body':
    'Our units have left the land of the $t(Generic.civilization-name.plural, { "civilization": "{{player.civilization._}}", "ns": "default" }).',
  'Wonder.building-complete.other-player.known.body':
    '{{- city, cityName}} has completed work on $t({{build._}}.name, { "defaultValue": "{{build._}}", "ns": "wonder" })!',
  'Wonder.building-complete.other-player.known.title': 'Wonder completed',
  'Wonder.building-complete.other-player.unknown.body':
    'A far away city has completed work on $t({{build._}}.name, { "defaultValue": "{{build._}}", "ns": "wonder" })!',
  'Wonder.building-complete.other-player.unknown.title': 'Wonder completed',
  'Wonder.obsolete.body':
    '$t({{wonder._}}.name, { "defaultValue": "{{wonder._}}", "ns": "wonder" }) in {{- city, cityName}} is now obsolete.',
  'Wonder.obsolete.title': 'Wonder obsolete',
  // M2c's (#1007): a Wonder that shows every player the whole map, ours, a met player's or an unmet one's.
  'Wonder.apollo-revealed.body':
    '$t(Generic.civilization-name.nation, { "civilization": "{{player.civilization._}}", "ns": "default" }) $t({{wonder._}}.name, { "defaultValue": "{{wonder._}}", "ns": "wonder" }) has revealed the whole world to every civilization.',
  'Wonder.apollo-revealed.title': 'The world revealed',
  'Wonder.apollo-revealed.ours.body':
    'Our $t({{wonder._}}.name, { "defaultValue": "{{wonder._}}", "ns": "wonder" }) in {{- city, cityName}} has revealed the whole world to every civilization.',
  'Wonder.apollo-revealed.ours.title': 'The world revealed',
  'Wonder.apollo-revealed.unmet.body':
    'A far away civilization’s $t({{wonder._}}.name, { "defaultValue": "{{wonder._}}", "ns": "wonder" }) has revealed the whole world to every civilization.',
  'Wonder.apollo-revealed.unmet.title': 'The world revealed',
  // A computer player's Wonder a turn from finished (Civ2, #2440), by a met player or an unmet one.
  'Wonder.almost-built.body':
    'The $t({{player.civilization._}}.plural, { "defaultValue": "{{player.civilization._}}", "ns": "civilization" }) have nearly finished work on $t({{wonder}}.name, { "defaultValue": "{{wonder}}", "ns": "wonder" })!',
  'Wonder.almost-built.title': 'Wonder nearly finished',
  'Wonder.almost-built.unmet.body':
    'A far away civilization has nearly finished work on $t({{wonder}}.name, { "defaultValue": "{{wonder}}", "ns": "wonder" })!',
  'Wonder.almost-built.unmet.title': 'Wonder nearly finished',
});

// A civil war (base-civil-war), in our own words, for every rule set that has one (#125, M2e #1008): told to the
//  civilization that split, with how many cities left it, and to everyone who has met it. Rebels not yet met aren't
//  named (#59).
const the = (path: string): string =>
  `the $t(Generic.civilization-name.plural, { "civilization": "{{${path}.civilization._}}", "ns": "default" })`;

i18next.addResources('en', 'notification', {
  'Player.civil-war-ours.title': 'Civil war!',
  'Player.civil-war-ours.body_one': `Our capital has fallen and the empire is torn apart: a city has broken away to join ${the(
    'rebels'
  )}.`,
  'Player.civil-war-ours.body_other': `Our capital has fallen and the empire is torn apart: {{count, number}} cities have broken away to join ${the(
    'rebels'
  )}.`,
  'Player.civil-war-ours.unmet.title': 'Civil war!',
  'Player.civil-war-ours.unmet.body_one':
    'Our capital has fallen and the empire is torn apart: a city has broken away under a new flag.',
  'Player.civil-war-ours.unmet.body_other':
    'Our capital has fallen and the empire is torn apart: {{count, number}} cities have broken away under a new flag.',
  'Player.civil-war.title': 'Civil war',
  'Player.civil-war.body': `With their capital lost, ${the(
    'loser'
  )} have split in civil war, and ${the('rebels')} rise from the ruins.`,
  'Player.civil-war.unmet.title': 'Civil war',
  'Player.civil-war.unmet.body': `With their capital lost, ${the(
    'loser'
  )} have split in civil war, and a new civilization rises from the ruins.`,
});
