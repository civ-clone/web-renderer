import i18next from 'i18next';

// The rule sets of the rules where Civilization II games can play differently from the original (M2d, #1007), by id
//  with `:` and `/` as `.`, as civ1-enhanced's are: each name says what happens with its box ticked, and its description
//  what the original game does instead.
i18next.addResources('en', 'ruleset', {
  'civ2-enhanced.name': 'Enhanced rules',
  'civ2-enhanced.description':
    'Rules where this game can play differently from the original Civilization II. One left unticked plays as it does without the enhanced rules.',
  'civ2-enhanced.attitude-drift.name':
    'A computer player’s feelings toward you change a little each turn, from where they are',
  'civ2-enhanced.attitude-drift.description':
    'In the original, a slip in the game resets them each turn, so every computer player you’ve met stays as cold toward you as it can be, except in a turn when your units are inside its borders.',
  'civ2-enhanced.border-intruders.name':
    'Every tile near a computer player’s city that your units stand on counts against you',
  'civ2-enhanced.border-intruders.description':
    'In the original, only the first such tile near each city counts.',
  'civ2-enhanced.treaty-breaking.name':
    'A computer player that breaks a treaty with you tells you so',
  'civ2-enhanced.treaty-breaking.description':
    'In the original, it breaks the treaty without a word.',
  'civ2-enhanced.fixed-research-costs.name':
    'Each advance has a fixed research cost',
  'civ2-enhanced.fixed-research-costs.description':
    'An advance costs more the more advances it needs, whichever others you have learnt, so racing ahead no longer makes later advances cheaper. Learning every advance costs about the same in total. In the original, each advance costs more for every advance you already know.',
  // #1076, #1077: the ages are Civilization II's four eras, named as civ1-enhanced's ages of the same name are
  //  (`Age.*` in `translations/civ1-enhanced/en.ts`), so they need no words of their own.
  'civ2-enhanced.ages.name':
    'Civilizations move through four ages as they learn',
  'civ2-enhanced.ages.description':
    'A civilization enters a new age, from the Ancient Age through the Renaissance and the Industrial Age to the Modern Age, with the first advance it learns from a later era, and you are told when yours does. The original sorts advances into these four eras only to choose their pictures.',
  'civ2-enhanced.research-cost-by-age.name':
    'Research costs rise with each age',
  'civ2-enhanced.research-cost-by-age.description':
    'Research costs half as much in the Ancient Age, rising with each age to about a sixth more in the Modern Age, so learning every advance costs about the same in total. Rushing ahead makes research dearer from then on, even for the advances you skipped. In the original, your age makes no difference to what research costs.',
});

// civ2-enhanced's barbarian and score rule sets (M2e, #1008), off to start with.
i18next.addResources('en', 'ruleset', {
  'civ2-enhanced.barbarian-uprisings.name':
    'Barbarian uprisings gather around the city they threaten, and you hear of one that fails',
  'civ2-enhanced.barbarian-uprisings.description':
    'In the original, an uprising’s site leans to the east, its size can come from a computer player’s city nearby, and one that finds nowhere to gather is dropped without a word.',
  'civ2-enhanced.barbarian-cities.name':
    'A barbarian city builds the fighters of its age',
  'civ2-enhanced.barbarian-cities.description':
    'In the original, a barbarian city starts on Legions, or Knights once anyone knows Explosives, however far the world has moved on.',
  'civ2-enhanced.pollution-score.name':
    'Each civilization’s score pays only for its own pollution',
  'civ2-enhanced.pollution-score.description':
    'In the original, every civilization loses the same points for all the pollution in the world, except what lies around computer players’ cities.',
});

// civ2-enhanced's spaceship rule set (M2e part 2, #1008), off to start with.
i18next.addResources('en', 'ruleset', {
  'civ2-enhanced.computer-launch-wait.name':
    'Above King, a computer player holds its spaceship back while a rival computer player’s ship would arrive first',
  'civ2-enhanced.computer-launch-wait.description':
    'In the original, a slip in the game compares the rival’s arrival with a ship that never flies, so no computer player ever waits.',
});

// civ2-enhanced's build sets (#1828), as civ1-enhanced's (#1813): the first off to start with, the second on.
i18next.addResources('en', 'ruleset', {
  'civ2-enhanced.new-cities-build-nothing.name':
    'A new city builds nothing until you choose',
  'civ2-enhanced.new-cities-build-nothing.description':
    'In the original, a city you found starts building the best defender it can.',
  'civ2-enhanced.units-dont-repeat.name':
    'A city that finishes a unit asks what to build next',
  'civ2-enhanced.units-dont-repeat.description':
    'In the original, a city keeps building the same unit, whatever it is, until you change it. Whichever you choose, you can have a city carry on by locking its production.',
  'civ2-enhanced.war-menu-met.name':
    'In talks, you can offer to declare war only on civilizations you’ve met',
  'civ2-enhanced.war-menu-met.description':
    'In the original, the favours you can offer include war on every other civilization, even one you’ve never met.',
});

// The sets civ1-enhanced has too, all on to start with. Each says what a game without it does, which isn't always what
//  the original did (#2422).
i18next.addResources('en', 'ruleset', {
  'civ2-enhanced.crowding-keeps-city-spacing.name':
    'Computer players settle no nearer than 4 tiles to your cities',
  'civ2-enhanced.crowding-keeps-city-spacing.description':
    'Above Chieftain, a computer player that knows fewer advances than you has its Settlers found cities up against yours, but no nearer than 4 tiles to any city. Without this, they settle as near as 2 tiles.',
  'civ2-enhanced.settlers-wait-for-size-two.name':
    'A city of size 1 waits until it is size 2 to complete Settlers or Engineers',
  'civ2-enhanced.settlers-wait-for-size-two.description':
    'Your only city still builds them at once, and stays at size 1. Without this, any other city of size 1 is lost when it completes them.',
  'civ2-enhanced.obsolete-builds.name':
    'A city stops building what it can no longer build',
  'civ2-enhanced.obsolete-builds.description':
    'You choose again, keeping the shields, when a discovery of yours makes the item obsolete, when you gain a Wonder that takes its place, or when the city loses an improvement the item needs. Without this, the city goes on and finishes it.',
  'civ2-enhanced.captured-city-build.name':
    'A city you capture stops building what it was, and you choose again',
  'civ2-enhanced.captured-city-build.description':
    'Without this, whoever captures a city goes on building what its last owner was.',
  'civ2-enhanced.coastal-wonders.name':
    'Only a coastal city can build the Colossus, the Lighthouse, Magellan’s Expedition or Darwin’s Voyage',
  'civ2-enhanced.coastal-wonders.description':
    'In the original, an inland city can build them too.',
  'civ2-enhanced.barbarian-leader-ransom.name':
    'A Barbarian leader killed with his escort pays his ransom',
  'civ2-enhanced.barbarian-leader-ransom.description':
    'In the original, he pays only when he is the unit that defends and loses.',
  'civ2-enhanced.talks-before-an-empty-city.name':
    'Talks before an empty city can be taken',
  'civ2-enhanced.talks-before-an-empty-city.description':
    'Any unit next to another player’s city with no units in it, ships and aircraft too, meets the city’s owner, so the two of you can talk before the city can be taken. This applies only when one of you is a person, you have no ceasefire, peace or alliance, and you have not talked in the last 16 turns.',
});

// The holes civ1-enhanced closes that Civilization II has too, all on to start with but computer players'
//  upkeep (#1670): computer players and people play by the same rules, a theft at random is even, and any unit makes
//  contact.
i18next.addResources('en', 'ruleset', {
  'civ2-enhanced.computer-players-pay-upkeep.name':
    'Computer players pay upkeep for their city improvements',
  'civ2-enhanced.computer-players-pay-upkeep.description':
    'A computer player pays each turn for the upkeep of its city improvements, as you do. In the original, computer players keep theirs for nothing.',
  'civ2-enhanced.pollution-in-every-city.name':
    'Every civilization’s cities can cause pollution',
  'civ2-enhanced.pollution-in-every-city.description':
    'In the original, computer players’ cities never pollute, and pollution near them counts only half toward global warming.',
  'civ2-enhanced.civil-war-by-captor.name':
    'Any empire can split in civil war, yours too',
  'civ2-enhanced.civil-war-by-captor.description':
    'A civilization with more than 4 cities that loses its capital to a weaker one, or to the Barbarians, splits in two: some of its cities break away as a new civilization, with half the gold, and the two are at war. In the original, only a computer player’s empire splits, and usually only when it is stronger than you, whoever took the capital.',
  'civ2-enhanced.uprisings-in-every-city.name':
    'Barbarian uprisings can break out near any civilization’s cities',
  'civ2-enhanced.uprisings-in-every-city.description':
    'In the original, they break out only near yours.',
  'civ2-enhanced.even-advance-stealing.name':
    'Every advance a Diplomat or Spy could steal at random is equally likely',
  'civ2-enhanced.even-advance-stealing.description':
    'In the original, they take the first advance they can from a random place in the list of advances, so some are likelier than others. In a space race, an advance the spaceship needs still comes first.',
  'civ2-enhanced.contact-by-any-unit.name': 'Any unit makes contact',
  'civ2-enhanced.contact-by-any-unit.description':
    'You first make contact with another civilization when any of your units is next to one of its units or cities, an empty city included. Without this, it takes a unit next to one of theirs, and two computer players meet only on land.',
});

// What a build one of its rules holds back says, as civ1-enhanced's.
i18next.addResources('en', 'default', {
  'City.Build.Held.waiting.civ2-enhanced.city.hold.settlers-until-size-two':
    'Waiting until the city is size 2',
  'City.Build.Held.cannot-complete.civ2-enhanced.city.hold.settlers-until-size-two':
    'Can’t be completed until the city is size 2',
  'City.Build.Held.purchase.civ2-enhanced.city.hold.settlers-until-size-two':
    '{{- item}} can’t be completed until the city is size 2.',
});
