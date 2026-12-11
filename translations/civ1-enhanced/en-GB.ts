import i18next from 'i18next';

// British spellings of `en.ts`'s rule set names and descriptions (#954). SDI Defence is named as in
//  `translations/civ1-city-improvement/en-GB.ts`.
i18next.addResources('en-GB', 'ruleset', {
  'civ1-enhanced.pollution-in-every-city.name':
    'Every civilisation’s cities can cause pollution',
  'civ1-enhanced.barbarian-city-builds.name':
    'Barbarian cities build any attacking land unit that at least two civilisations can build',
  'civ1-enhanced.barbarian-uprisings.name':
    'Any civilisation’s cities can set off a Barbarian uprising',
  'civ1-enhanced.sdi-defense-spares-cities.name':
    'SDI Defence spares its city from a nuclear attack',
  'civ1-enhanced.sdi-defense-spares-cities.description':
    'In the original, SDI Defence only saves the units inside, and the city is still halved.',
  'civ1-enhanced.ages.name':
    'Civilisations move through eight ages as they learn',
  'civ1-enhanced.ages.description':
    'A civilisation enters a new age, from the Ancient Age to the Space Age, with the first advance it learns from a later research tier, and you are told when yours does. The original has no ages.',
  'civ1-enhanced.contact-by-any-unit.description':
    'You make contact with another civilisation when any of your units is next to one of its units or cities, an empty city included, ships and aircraft too. In the original, only a land unit on land makes contact, and only with a unit on land that isn’t an aircraft.',
  'civ1-enhanced.talks-by-any-unit.description':
    'Any of your units next to another civilisation’s unit meets its leader, and the two of you may talk, as often as the rules allow: ships and aircraft too, and whoever is next to them, at sea or in the air. In the original, only a land unit on land meets anyone, and only a unit on land that isn’t an aircraft.',
  'civ1-enhanced.research-cost-by-age.description':
    'Research costs half as much in the Ancient Age, rising with each age to three times in the Space Age, and a civilisation’s costs rise once it is in the Renaissance if the leader is ahead of schedule. Rushing ahead makes research dearer from then on, even for the advances you skipped. In the original, research costs double from 1 AD, and rise for everyone from then on if the leader is ahead of schedule.',
  'civ1-enhanced.starting-advances-count.name':
    'Advances a civilisation starts with count',
  'civ1-enhanced.starting-advances-count.description':
    'Every advance a civilisation knows, including those it starts the game with or inherits when it comes back, counts towards its power ranking, its chance of pollution and how far the leading civilisation is ahead of the game’s schedule, which makes research dearer for everyone, and, unless each advance has a fixed research cost, towards the cost of its next one. In the original, only the advances gained once the game is under way count, so those a civilisation starts with don’t make its research dearer.',
  // #125
  'civ1-enhanced.civil-war-by-captor.description':
    'A civilisation with more than 4 cities that loses its capital to a weaker one splits in two: its farthest cities break away as a new civilisation, with half the gold, and the two are at war. In the original, only a computer player’s empire splits, and only when it is stronger than you, whoever took the capital.',
  // #1646
  'civ1-enhanced.random-starting-advances.name':
    'Civilisations start with up to three random advances',
  'civ1-enhanced.random-starting-advances.description':
    'Every civilisation starts the game knowing up to three advances, picked at random. In the original, nobody does: each start is rated by its land, its continent and how near its neighbours are, and a civilisation on a poorer start than the best is given a second Settlers, advances, or both to make up for it.',
});
