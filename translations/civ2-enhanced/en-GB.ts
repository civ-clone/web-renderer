import i18next from 'i18next';

// civ2-enhanced's rule sets as en-GB has them where they differ from en (M2d, #1007).
i18next.addResources('en-GB', 'ruleset', {
  'civ2-enhanced.attitude-drift.name':
    'A computer player’s feelings towards you change a little each turn, from where they are',
  'civ2-enhanced.attitude-drift.description':
    'In the original, a slip in the game resets them each turn, so every computer player you’ve met stays as cold towards you as it can be, except in a turn when your units are inside its borders.',
  'civ2-enhanced.pollution-score.name':
    'Each civilisation’s score pays only for its own pollution',
  'civ2-enhanced.pollution-score.description':
    'In the original, every civilisation loses the same points for all the pollution in the world, except what lies around computer players’ cities.',
  'civ2-enhanced.ages.name':
    'Civilisations move through four ages as they learn',
  'civ2-enhanced.ages.description':
    'A civilisation enters a new age, from the Ancient Age through the Renaissance and the Industrial Age to the Modern Age, with the first advance it learns from a later era, and you are told when yours does. The original sorts advances into these four eras only to choose their pictures.',
  'civ2-enhanced.war-menu-met.name':
    'In talks, you can offer to declare war only on civilisations you’ve met',
  'civ2-enhanced.war-menu-met.description':
    'In the original, the favours you can offer include war on every other civilisation, even one you’ve never met.',
  'civ2-enhanced.pollution-in-every-city.name':
    'Every civilisation’s cities can cause pollution',
  'civ2-enhanced.pollution-in-every-city.description':
    'In the original, computer players’ cities never pollute, and pollution near them counts only half towards global warming.',
  'civ2-enhanced.civil-war-by-captor.description':
    'A civilisation with more than 4 cities that loses its capital to a weaker one, or to the Barbarians, splits in two: some of its cities break away as a new civilisation, with half the gold, and the two are at war. In the original, only a computer player’s empire splits, and usually only when it is stronger than you, whoever took the capital.',
  'civ2-enhanced.uprisings-in-every-city.name':
    'Barbarian uprisings can break out near any civilisation’s cities',
  'civ2-enhanced.contact-by-any-unit.description':
    'You first make contact with another civilisation when any of your units is next to one of its units or cities, an empty city included. Without this, it takes a unit next to one of theirs, and two computer players meet only on land.',
});
